import type { HassEntities, HassEntity } from 'home-assistant-js-websocket'
import { useEntityStore } from '../store/entities'
import { useDoorbellEvents } from '../store/doorbellEvents'
import { alarmTestNeedsSync, useAlarmTestStore } from '../store/alarmTest'
import { alarmApi, ApiError, haApi, kioskApi, type AlarmTestRemoteState } from './backend'
import { executeKioskCommand, forgetKioskRestart, getKioskDeviceId, rememberKioskRestart } from '../lib/kioskDevice'
import { reportManualIntent, reportManualResult } from '../lib/manualTelemetry'
import { commandKey, targetEntityIds } from '../lib/commandState'
import { setCommandTimeoutHandler, useCommandStore } from '../store/commands'
import { useFullyKioskStore } from '../store/fullyKiosk'

/**
 * Live Home Assistant data for every client (kiosk AND desktop).
 *
 * The browser never holds the HA token: the backend keeps the only
 * authenticated connection to HA (WebSocket push with poll fallback, see
 * backend/src/lib/ha-stream.ts) and fans out deltas over SSE. Service calls
 * always go through the backend proxy.
 *
 * Fallback chain here: SSE stream → REST poll via the backend proxy.
 * Set localStorage `myhome.haStream` to `off` to force the poll path.
 */

type HaStreamEvent = (
  | { type: 'snapshot'; entities: HassEntity[] }
  | { type: 'status'; connected: boolean; message?: string }
  | { type: 'delta'; changed: HassEntity[]; removed: string[] }
  | { type: 'error'; message: string }
  // Ping di cambio config (solo TV): il web ha già /api/config/stream, qui si ignora.
  | { type: 'config' }
  | { type: 'doorbell-test'; doorbellId: string }
  | { type: 'kiosk-command'; commandId: string; target: string; command: string; value?: number | string }
  | ({ type: 'alarm-test' } & AlarmTestRemoteState)
) & { haGeneration?: string }

const PROXY_POLL_MS = 4000
const ALARM_TEST_SYNC_MS = 1_500
/** Delta coalescing window: many SSE frames → one store update. */
const FLUSH_MS = 50

let eventSource: EventSource | null = null
let proxyPollTimer: ReturnType<typeof setInterval> | null = null
let proxyPollInFlight: Promise<void> | null = null
let proxyPollAbort: AbortController | null = null
let streamWatchdog: ReturnType<typeof setTimeout> | null = null
let streamInitialTimer: ReturnType<typeof setTimeout> | null = null
let streamRetryTimer: ReturnType<typeof setTimeout> | null = null
let manuallyClosed = false
let lastStreamFrameAt = 0
let streamNeedsResync = false
let alarmSyncTimer: ReturnType<typeof setInterval> | null = null
let alarmSyncInFlight: Promise<void> | null = null

// ── Delta coalescing ─────────────────────────────────────────────────────────
// The WS-backed stream can push several frames per second on a busy HA; batch
// them so the store re-notifies subscribers at most once per window.

let pendingChanged = new Map<string, HassEntity>()
let pendingRemoved = new Set<string>()
let flushTimer: ReturnType<typeof setTimeout> | null = null

function flushDeltas(): void {
  flushTimer = null
  if (pendingChanged.size === 0 && pendingRemoved.size === 0) return
  const changed = [...pendingChanged.values()]
  const removed = [...pendingRemoved]
  pendingChanged = new Map()
  pendingRemoved = new Set()
  useEntityStore.getState().applyEntityDelta(changed, removed)
}

function resetDeltaBuffer(): void {
  if (flushTimer) clearTimeout(flushTimer)
  flushTimer = null
  pendingChanged = new Map()
  pendingRemoved = new Set()
}

function applyStreamEvent(event: HaStreamEvent): void {
  const store = useEntityStore.getState()
  if (event.haGeneration && event.haGeneration !== store.sourceGeneration) {
    resetDeltaBuffer()
    store.setSourceGeneration(event.haGeneration)
    if (useEntityStore.getState().sourceGeneration !== event.haGeneration) return
  }
  if (event.type === 'snapshot') {
    resetDeltaBuffer()
    const next: HassEntities = {}
    for (const entity of event.entities) next[entity.entity_id] = entity
    store.setEntities(next)
    store.setConnectionStatus('connected')
  } else if (event.type === 'delta') {
    for (const entity of event.changed) {
      pendingChanged.set(entity.entity_id, entity)
      pendingRemoved.delete(entity.entity_id)
    }
    for (const id of event.removed) {
      pendingRemoved.add(id)
      pendingChanged.delete(id)
    }
    if (!flushTimer) flushTimer = setTimeout(flushDeltas, FLUSH_MS)
    store.setConnectionStatus('connected')
  } else if (event.type === 'status') {
    store.setConnectionStatus(event.connected ? 'connected' : 'error', event.message)
  } else if (event.type === 'error') {
    store.setConnectionStatus('error', event.message)
  } else if (event.type === 'doorbell-test') {
    // Prova dal pannello desktop: ogni client connesso suona (tablet incluso).
    useDoorbellEvents.getState().triggerTest(event.doorbellId)
  } else if (event.type === 'alarm-test') {
    useAlarmTestStore.getState().sync(event)
  } else if (event.type === 'kiosk-command') {
    // Comando dalla regia (§4.5/§12): lo esegue solo il tablet bersaglio.
    void (async () => {
      const isKiosk = document.documentElement.classList.contains('kiosk-mode')
      if (!isKiosk) return
      const deviceId = getKioskDeviceId()
      if (event.target !== 'all' && event.target !== deviceId) return
      if (event.command === 'reload' || event.command === 'restart') {
        await kioskApi.ack({ deviceId, commandId: event.commandId, command: event.command, ok: true, status: 'accepted' })
        rememberKioskRestart(event.commandId, event.command)
      }
      const outcome = await executeKioskCommand(
        event.command as Parameters<typeof executeKioskCommand>[0],
        event.value,
      )
      // L'invio è un broadcast: senza questo riscontro la regia non saprebbe
      // mai se il comando è stato davvero eseguito.
      if (outcome.ok && (event.command === 'reload' || event.command === 'restart')) return
      if (!outcome.ok && (event.command === 'reload' || event.command === 'restart')) forgetKioskRestart()
      void kioskApi.ack({
        commandId: event.commandId,
        deviceId,
        command: event.command,
        ok: outcome.ok,
        ...(outcome.ok ? {} : { reason: outcome.reason }),
      }).catch(() => {})
    })().catch(() => {})
  }
}

// ── REST poll fallback (via backend proxy) ───────────────────────────────────

function pollAlarmTest(): Promise<void> {
  if (alarmSyncInFlight) return alarmSyncInFlight
  const task = alarmApi.testStatus()
    .then((remote) => {
      const store = useAlarmTestStore.getState()
      if (alarmTestNeedsSync(store.testId, remote)) store.sync(remote)
    })
    .catch(() => {})
    .finally(() => {
      if (alarmSyncInFlight === task) alarmSyncInFlight = null
    })
  alarmSyncInFlight = task
  return task
}

function startAlarmTestSync(): void {
  if (alarmSyncTimer) return
  void pollAlarmTest()
  alarmSyncTimer = setInterval(() => { void pollAlarmTest() }, ALARM_TEST_SYNC_MS)
}

function stopAlarmTestSync(): void {
  if (alarmSyncTimer) clearInterval(alarmSyncTimer)
  alarmSyncTimer = null
}

function pollProxyStates(): Promise<void> {
  if (proxyPollInFlight) return proxyPollInFlight
  const controller = new AbortController()
  const generation = useEntityStore.getState().sourceGeneration
  proxyPollAbort = controller
  const task = (async () => {
    try {
      const states = await haApi.states(controller.signal) as HassEntity[]
      if (controller.signal.aborted || generation !== useEntityStore.getState().sourceGeneration) return
      const next = states.reduce<HassEntities>((acc, entity) => {
        acc[entity.entity_id] = entity
        return acc
      }, {})
      useEntityStore.getState().setEntities(next)
      useEntityStore.getState().setConnectionStatus('connected')
    } catch (error) {
      if (controller.signal.aborted) return
      const message = error instanceof Error ? error.message : 'Home Assistant non raggiungibile'
      useEntityStore.getState().setConnectionStatus('error', message)
    }
  })().finally(() => {
    if (proxyPollAbort === controller) proxyPollAbort = null
    if (proxyPollInFlight === task) proxyPollInFlight = null
  })
  proxyPollInFlight = task
  return task
}

export async function connectHAProxy(): Promise<void> {
  manuallyClosed = false
  startWakeResync()
  startAlarmTestSync()
  if (proxyPollTimer) return
  useEntityStore.getState().setConnectionStatus('connecting')
  proxyPollTimer = setInterval(() => {
    pollProxyStates().catch(() => {})
  }, PROXY_POLL_MS)
  await pollProxyStates()
}

export function disconnectHAProxy() {
  if (proxyPollTimer) {
    clearInterval(proxyPollTimer)
    proxyPollTimer = null
  }
  proxyPollAbort?.abort()
  proxyPollAbort = null
  proxyPollInFlight = null
  useEntityStore.getState().setConnectionStatus('disconnected')
}

// ── Primary connection: backend SSE stream ───────────────────────────────────

/**
 * Subscribes to the backend SSE entity stream. Falls back automatically to
 * REST polling if EventSource is unsupported, disabled, or the stream never
 * delivers data (e.g. a buffering WebView). EventSource reconnects on its own
 * and resumes from `Last-Event-ID`, so brief drops don't cost a snapshot.
 */
export async function connectHAStream(): Promise<void> {
  manuallyClosed = false
  let disabled = false
  try { disabled = localStorage.getItem('myhome.haStream') === 'off' } catch { /* optional storage */ }
  if (typeof EventSource === 'undefined' || disabled) {
    await connectHAProxy()
    return
  }
  startWakeResync()
  if (eventSource) return
  if (streamRetryTimer) clearTimeout(streamRetryTimer)
  streamRetryTimer = null
  if (!proxyPollTimer) useEntityStore.getState().setConnectionStatus('connecting')

  const es = new EventSource('/api/ha/stream')
  eventSource = es
  const toPoll = () => {
    if (eventSource !== es || manuallyClosed) return
    es.close()
    eventSource = null
    if (streamWatchdog) clearTimeout(streamWatchdog)
    if (streamInitialTimer) clearTimeout(streamInitialTimer)
    streamWatchdog = streamInitialTimer = null
    resetDeltaBuffer()
    void connectHAProxy()
    streamRetryTimer = setTimeout(() => { void connectHAStream() }, 15_000)
  }
  const watch = (timeout = 35_000) => {
    lastStreamFrameAt = Date.now()
    if (streamWatchdog) clearTimeout(streamWatchdog)
    streamWatchdog = setTimeout(toPoll, timeout)
  }
  streamInitialTimer = setTimeout(toPoll, 6000)
  es.addEventListener('ready', () => {
    if (eventSource !== es) return
    watch()
    // Riconnessione dopo un errore: oltre al resume/snapshot del server, uno
    // snapshot REST garantisce che nessuno stato vecchio o ottimistico resti.
    if (streamNeedsResync) { streamNeedsResync = false; void resyncFromSource() }
  })
  es.addEventListener('ping', () => {
    if (eventSource === es) watch()
  })
  es.addEventListener('states', (event) => {
    if (eventSource !== es || manuallyClosed) return
    try {
      const parsed = JSON.parse((event as MessageEvent).data) as HaStreamEvent
      if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') return
      if (['snapshot', 'delta', 'status', 'error'].includes(parsed.type)) {
        if (streamInitialTimer) clearTimeout(streamInitialTimer)
        streamInitialTimer = null
        if (proxyPollTimer) disconnectHAProxy()
        watch()
      }
      if (parsed.type === 'alarm-test') stopAlarmTestSync()
      applyStreamEvent(parsed)
    } catch { /* malformed frames must not count as healthy data */ }
  })
  es.onerror = () => {
    if (eventSource !== es || manuallyClosed) return
    useEntityStore.getState().setConnectionStatus('connecting')
    streamNeedsResync = true
    startAlarmTestSync()
    watch(6000)
  }
}

export function disconnectHAStream() {
  manuallyClosed = true
  stopWakeResync()
  if (streamWatchdog) clearTimeout(streamWatchdog)
  if (streamInitialTimer) clearTimeout(streamInitialTimer)
  if (streamRetryTimer) clearTimeout(streamRetryTimer)
  streamWatchdog = streamInitialTimer = streamRetryTimer = null
  stopAlarmTestSync()
  resetDeltaBuffer()
  if (eventSource) { eventSource.close(); eventSource = null }
  disconnectHAProxy()
}

export function isHAManuallyClosed(): boolean {
  return manuallyClosed
}

// ── Riallineo alla sorgente ──────────────────────────────────────────────────

/** Oltre questo silenzio dello stream (ping ogni ~15 s) lo consideriamo morto dopo un sonno. */
const STREAM_STALE_MS = 40_000
const RESYNC_MIN_GAP_MS = 1_000
let resyncInFlight: Promise<void> | null = null
let lastResyncAt = 0

/**
 * Snapshot completo dalla sorgente (REST via proxy backend). Sostituisce lo
 * stato locale, quindi annulla gli ottimismi scaduti e gli stati vecchi; le
 * entità con un comando ancora in attesa (`sent`) mantengono l'ottimismo
 * finché non scade, per non far lampeggiare la UI.
 */
export function resyncFromSource(force = false): Promise<void> {
  if (resyncInFlight) return resyncInFlight
  if (!force && Date.now() - lastResyncAt < RESYNC_MIN_GAP_MS) return Promise.resolve()
  const generation = useEntityStore.getState().sourceGeneration
  const task = (async () => {
    try {
      const states = await haApi.states() as HassEntity[]
      lastResyncAt = Date.now()
      if (manuallyClosed || generation !== useEntityStore.getState().sourceGeneration) return
      const current = useEntityStore.getState().entities
      const records = useCommandStore.getState().records
      const next: HassEntities = {}
      for (const entity of states) next[entity.entity_id] = entity
      resetDeltaBuffer()
      useEntityStore.getState().setEntities(next)
      // Il realEntities è ora la sorgente; ri-applica solo l'ottimismo dei comandi in volo.
      const keep = Object.entries(records).filter(([id, rec]) => rec.phase === 'sent' && current[id] && next[id])
      if (keep.length) useEntityStore.setState(st => ({ entities: { ...st.entities, ...Object.fromEntries(keep.map(([id]) => [id, current[id]])) } }))
      useCommandStore.getState().evaluate()
    } catch { /* il prossimo evento/poll riallinea comunque */ }
  })().finally(() => { resyncInFlight = null })
  resyncInFlight = task
  return task
}

function reconnectStreamIfStale(): void {
  if (!eventSource || manuallyClosed) return
  if (Date.now() - lastStreamFrameAt < STREAM_STALE_MS) return
  // Connessione morta durante il sonno: una nuova EventSource non porta
  // Last-Event-ID, quindi il server invia uno snapshot completo.
  eventSource.close()
  eventSource = null
  if (streamWatchdog) clearTimeout(streamWatchdog)
  if (streamInitialTimer) clearTimeout(streamInitialTimer)
  streamWatchdog = streamInitialTimer = null
  void connectHAStream()
}

function onWake(): void {
  if (manuallyClosed) return
  reconnectStreamIfStale()
  void resyncFromSource()
}

let wakeCleanup: (() => void) | null = null
function startWakeResync(): void {
  if (wakeCleanup || typeof document === 'undefined') return
  const onVisible = () => { if (document.visibilityState === 'visible') onWake() }
  document.addEventListener('visibilitychange', onVisible)
  // `wakeKiosk` e il bridge Fully portano screenOn a true: stesso risveglio.
  const unsubscribe = useFullyKioskStore.subscribe((s, p) => { if (s.screenOn === true && p.screenOn !== true) onWake() })
  setCommandTimeoutHandler(() => { void resyncFromSource(true) })
  wakeCleanup = () => {
    document.removeEventListener('visibilitychange', onVisible)
    unsubscribe()
    setCommandTimeoutHandler(null)
  }
}
function stopWakeResync(): void {
  wakeCleanup?.()
  wakeCleanup = null
}

// ── Actions ──────────────────────────────────────────────────────────────────

/**
 * Calls an HA service through the backend proxy (the only action path: the
 * token stays server-side and the tablet allowlist applies uniformly).
 */
const inFlightCalls = new Map<string, Promise<void>>()

/**
 * Regola di dedup: una richiesta IDENTICA (servizio+dati) già in volo non
 * riparte: il secondo tocco riceve la stessa promessa → una sola fetch.
 * Un comando DIVERSO sulla stessa entità durante il volo è respinto più in
 * alto da `performEntityAction` (CommandBusyError), così un doppio tocco su un
 * toggle non produce mai due toggle opposti.
 */
export function callService(
  domain: string,
  service: string,
  serviceData?: Record<string, unknown>,
): Promise<void> {
  const key = commandKey(domain, service, serviceData)
  const existing = inFlightCalls.get(key)
  if (existing) return existing
  const task = sendService(domain, service, serviceData, key).finally(() => { inFlightCalls.delete(key) })
  inFlightCalls.set(key, task)
  return task
}

/**
 * Laboratorio widget (`/lab`): i comandi verso entità simulate (`*.simi_lab_*`)
 * sono risolti in locale dal gestore registrato e non raggiungono MAI il
 * backend né Home Assistant. Un comando che mescola entità reali e simulate
 * viene rifiutato: il laboratorio non può comandare la casa.
 */
export const LAB_ENTITY_MARKER = '.simi_lab_'
export type ServiceSandbox = (domain: string, service: string, serviceData?: Record<string, unknown>) => Promise<void>
let serviceSandbox: ServiceSandbox | null = null
export function setServiceSandbox(handler: ServiceSandbox | null): void {
  serviceSandbox = handler
}
export function isLabEntityId(entityId: string): boolean {
  return entityId.includes(LAB_ENTITY_MARKER)
}

async function sendService(
  domain: string,
  service: string,
  serviceData: Record<string, unknown> | undefined,
  key: string,
): Promise<void> {
  const commands = useCommandStore.getState()
  const requested = targetEntityIds(serviceData)
  if (requested.some(isLabEntityId)) {
    // Solo le tessere simulate vedono lo stato del comando: un comando misto non sporca quelle reali.
    const targets = requested.filter(id => isLabEntityId(id) && useEntityStore.getState().entities[id])
    for (const id of targets) commands.begin(id, key, service)
    try {
      if (!serviceSandbox || !requested.every(isLabEntityId)) throw new Error('Comando simulato non consentito')
      const sandbox = serviceSandbox
      await sandbox(domain, service, serviceData)
      for (const id of targets) useCommandStore.getState().ack(id, key)
    } catch (error) {
      for (const id of targets) useCommandStore.getState().fail(id, key, error instanceof Error ? error.message : 'Comando non eseguito')
      throw error
    }
    return
  }
  const targets = requested.filter(id => useEntityStore.getState().entities[id])
  for (const id of targets) commands.begin(id, key, service)
  // HOME AI CORE osserva il gesto su un canale separato: il comando parte
  // comunque, identico, anche se la telemetria non è disponibile.
  const operationId = reportManualIntent(domain, service, serviceData)
  try {
    await haApi.service(domain, service, serviceData, operationId)
    if (operationId) reportManualResult(operationId, 'accepted')
    for (const id of targets) useCommandStore.getState().ack(id, key)
  } catch (error) {
    if (operationId) {
      const status = error instanceof ApiError ? error.status : undefined
      reportManualResult(operationId, status && status < 500 ? 'failed' : 'unknown', status)
    }
    const message = error instanceof ApiError && error.status >= 500 ? 'Home Assistant non risponde' : error instanceof Error && error.message ? error.message : 'Comando non eseguito · riprova'
    for (const id of targets) useCommandStore.getState().fail(id, key, message)
    throw error
  }
}
