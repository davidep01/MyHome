import { randomBytes } from 'node:crypto'
import { configEvents } from './configEvents.js'
import { getHABaseUrl, getHAConfig, currentHAGeneration } from './ha-config.js'
import { closeHaWs, getHaWsState, startEntityFeed, stopEntityFeed } from './ha-ws.js'
import { advertisedArtworkSources } from './ha-media.js'
import { recordBridgeDown, recordBridgeUp, recordServiceError } from './service-health.js'

/**
 * Backend-held Home Assistant state stream.
 *
 * Primary path: ONE WebSocket to HA (`subscribe_entities`, see ha-ws.ts) pushes
 * deltas with near-zero latency; this module fans them out to every connected
 * client over SSE. The HA token never leaves the server.
 *
 * Fallback path: the original server-side poll of `/api/states`. It kicks in
 * automatically while the WS is down (HA restarting, old Node without native
 * WebSocket, `MYHOME_HA_STREAM=poll` to force it) and stops as soon as the WS
 * recovers — the snapshot map is shared, so the handover emits clean deltas.
 *
 * Events carry a monotonic id and recent deltas are kept in a ring buffer, so
 * an SSE client reconnecting with `Last-Event-ID` resumes without a snapshot.
 *
 * Everything runs only while at least one client is subscribed.
 */

export interface HaEntityLike {
  entity_id: string
  state: string
  attributes?: Record<string, unknown>
  last_changed?: string
  last_updated?: string
  context?: unknown
}

export type AlarmTestScenario = 'intrusion' | 'siren' | 'smoke'

export interface ActiveAlarmTest {
  id: string
  scenario: AlarmTestScenario
  startedAt: string
  expiresAt: string
}

export type AlarmTestStreamEvent =
  | ({ type: 'alarm-test'; active: true; serverNow: string } & ActiveAlarmTest)
  | { type: 'alarm-test'; active: false; id?: string; serverNow: string }

export type HaStreamEvent = (
  | { type: 'snapshot'; entities: HaEntityLike[] }
  | { type: 'status'; connected: boolean; message?: string }
  | { type: 'delta'; changed: HaEntityLike[]; removed: string[] }
  | { type: 'error'; message: string }
  /** Prova campanello (Funzioni → Campanelli → Prova): suona su TUTTI i client. */
  | { type: 'doorbell-test'; doorbellId: string }
  /** Comando dalla regia a un tablet (§4.5/§12): ricarica, schermo, TTS… */
  | { type: 'kiosk-command'; commandId: string; target: string; command: string; value?: number | string }
  /** Simulazione emergenza coordinata dal server su tutti i kiosk. */
  | AlarmTestStreamEvent
) & { haGeneration?: string }

type Subscriber = (event: HaStreamEvent, id: number) => void

function boundedMilliseconds(value: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback
}

const POLL_MS = boundedMilliseconds(process.env.MYHOME_HA_POLL_MS, 1_500, 500, 60_000)
const POLL_TIMEOUT_MS = boundedMilliseconds(process.env.MYHOME_HA_POLL_TIMEOUT_MS, 8_000, 1_000, 30_000)
const ENERGY_REFRESH_MS = boundedMilliseconds(process.env.MYHOME_ENERGY_REFRESH_MS, 5_000, 3_000, 60_000)
const FORCE_POLL = process.env.MYHOME_HA_STREAM === 'poll'
/** How long we give the WS to come up before starting the poll fallback. */
const WS_GRACE_MS = 3000
const RING_MAX = 400
const FAST_ENERGY_ENTITY_IDS = [
  'sensor.chargesplit_domus_actual_house_consumption',
  'sensor.chargesplit_domus_car_charging_power',
] as const

const subscribers = new Set<Subscriber>()
let snapshot = new Map<string, HaEntityLike>()
let snapshotKnown = false
let connectionStatus: Extract<HaStreamEvent, { type: 'status' }> | null = null

let mode: 'idle' | 'ws' | 'poll' = 'idle'
let feedStarted = false
let pollTimer: ReturnType<typeof setInterval> | null = null
let polling = false
let wsGraceTimer: ReturnType<typeof setTimeout> | null = null
let energyRefreshTimer: ReturnType<typeof setInterval> | null = null
let energyRefreshing = false
let connectionGeneration = 0
let pollAttemptId = 0

let eventSeq = 0
/**
 * Epoca di avvio: `eventSeq` riparte da 0 a ogni processo, quindi gli id degli
 * eventi sono `<bootId>:<seq>`. Casuale, mai derivata da token, URL o orario.
 */
const bootId = randomBytes(4).toString('hex')
const EVENT_ID_PATTERN = /^[0-9a-f]{8}:\d{1,15}$/
let lastEventAt: string | null = null
/** Recent deltas only — a snapshot resets it (older deltas become irrelevant). */
let ring: { id: number; event: HaStreamEvent }[] = []
let activeAlarmTest: ActiveAlarmTest | null = null
let alarmTestTimer: ReturnType<typeof setTimeout> | null = null

/** Id SSE di un evento della sequenza. */
export function formatStreamEventId(seq: number): string {
  return `${bootId}:${seq}`
}

/**
 * Interpreta `Last-Event-ID`. Solo un id della stessa epoca è riprendibile;
 * assente, malformato, troppo lungo, numerico vecchio o di altra epoca →
 * `undefined` (snapshot completo, il comportamento sicuro).
 */
export function parseResumeEventId(header: string | undefined | null): number | undefined {
  if (!header || header.length > 32 || !EVENT_ID_PATTERN.test(header)) return undefined
  const [epoch, seq] = header.split(':')
  if (epoch !== bootId) return undefined
  const value = Number(seq)
  return Number.isSafeInteger(value) ? value : undefined
}

function broadcast(event: HaStreamEvent, id: number): void {
  for (const sub of subscribers) {
    try { sub(event, id) } catch { /* a broken subscriber must not stop the loop */ }
  }
}

function pushEvent(event: HaStreamEvent): void {
  event = { ...event, haGeneration: currentHAGeneration() }
  if (event.type === 'snapshot' || event.type === 'delta') {
    connectionStatus = { type: 'status', connected: true }
  } else if (event.type === 'error') {
    connectionStatus = { type: 'status', connected: false, message: event.message }
  }
  eventSeq += 1
  lastEventAt = new Date().toISOString()
  if (event.type === 'delta') {
    ring.push({ id: eventSeq, event })
    if (ring.length > RING_MAX) ring = ring.slice(ring.length - RING_MAX)
  } else if (event.type === 'snapshot') {
    ring = []
  }
  broadcast(event, eventSeq)
}

/**
 * Suonata di prova: viaggia sul canale dati esistente (lo stream HA, l'unico
 * accessibile anche dal tablet) come evento one-shot — fuori dal ring buffer,
 * una prova non deve ri-suonare dopo una riconnessione.
 */
export function broadcastDoorbellTest(doorbellId: string): void {
  eventSeq += 1
  broadcast({ type: 'doorbell-test', doorbellId }, eventSeq)
}

/**
 * Comando remoto per i tablet: stesso canale one-shot della prova campanello
 * (fuori dal ring buffer — un comando non deve rieseguirsi a una riconnessione).
 */
export function broadcastKioskCommand(target: string, command: string, value: number | string | undefined, commandId: string): void {
  eventSeq += 1
  broadcast({ type: 'kiosk-command', commandId, target, command, ...(value !== undefined ? { value } : {}) }, eventSeq)
}

function activeAlarmTestEvent(test: ActiveAlarmTest): AlarmTestStreamEvent {
  return { type: 'alarm-test', active: true, ...test, serverNow: new Date().toISOString() }
}

/** Starts (or replaces) the shared emergency simulation for every kiosk. */
export function startSharedAlarmTest(scenario: AlarmTestScenario, durationMs = 20_000): ActiveAlarmTest {
  if (alarmTestTimer) clearTimeout(alarmTestTimer)
  const now = Date.now()
  const test: ActiveAlarmTest = {
    id: `alarm-test-${now}-${Math.random().toString(36).slice(2, 8)}`,
    scenario,
    startedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + durationMs).toISOString(),
  }
  activeAlarmTest = test
  eventSeq += 1
  broadcast(activeAlarmTestEvent(test), eventSeq)
  alarmTestTimer = setTimeout(() => stopSharedAlarmTest(test.id), durationMs)
  return test
}

/** Stops the current simulation and synchronizes dismissal across clients. */
export function stopSharedAlarmTest(expectedId?: string): boolean {
  if (!activeAlarmTest || (expectedId && activeAlarmTest.id !== expectedId)) return false
  const stoppedId = activeAlarmTest.id
  activeAlarmTest = null
  if (alarmTestTimer) clearTimeout(alarmTestTimer)
  alarmTestTimer = null
  eventSeq += 1
  broadcast({ type: 'alarm-test', active: false, id: stoppedId, serverNow: new Date().toISOString() }, eventSeq)
  return true
}

export function getSharedAlarmTest(): ({ active: true; serverNow: string } & ActiveAlarmTest) | { active: false; serverNow: string } {
  if (!activeAlarmTest) return { active: false, serverNow: new Date().toISOString() }
  if (Date.parse(activeAlarmTest.expiresAt) <= Date.now()) {
    stopSharedAlarmTest(activeAlarmTest.id)
    return { active: false, serverNow: new Date().toISOString() }
  }
  return { active: true, ...activeAlarmTest, serverNow: new Date().toISOString() }
}

// ── Poll fallback (the original loop, unchanged in spirit) ──────────────────

export async function fetchHAStatesWithTimeout(
  baseUrl: string,
  token: string,
  timeoutMs = POLL_TIMEOUT_MS,
  fetchImpl: typeof fetch = fetch,
): Promise<HaEntityLike[]> {
  const res = await fetchImpl(`${baseUrl.replace(/\/$/, '')}/api/states`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!res.ok) throw new Error(`Home Assistant states returned ${res.status}`)
  const body = await res.json() as unknown
  if (!Array.isArray(body)) throw new Error('Home Assistant states response invalid')
  return body as HaEntityLike[]
}

async function fetchStates(): Promise<HaEntityLike[]> {
  const { haToken } = await getHAConfig()
  if (!haToken) throw new Error('Home Assistant token missing')
  return fetchHAStatesWithTimeout(await getHABaseUrl(), haToken)
}

export async function requestHAEntityRefresh(
  baseUrl: string,
  token: string,
  entityIds: readonly string[],
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const response = await fetchImpl(`${baseUrl.replace(/\/$/, '')}/api/services/homeassistant/update_entity`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ entity_id: entityIds }),
    signal: AbortSignal.timeout(Math.min(8_000, Math.max(2_000, ENERGY_REFRESH_MS - 500))),
  })
  if (!response.ok) throw new Error(`Home Assistant update_entity returned ${response.status}`)
  await response.body?.cancel().catch(() => undefined)
}

async function refreshEnergyEntities(): Promise<void> {
  if (energyRefreshing || subscribers.size === 0) return
  energyRefreshing = true
  try {
    const { haToken } = await getHAConfig()
    if (!haToken) return
    await requestHAEntityRefresh(await getHABaseUrl(), haToken, FAST_ENERGY_ENTITY_IDS)
  } catch {
    // Best effort: the normal HA coordinator remains the fallback source.
  } finally {
    energyRefreshing = false
  }
}

function startEnergyRefresh(): void {
  if (energyRefreshTimer || process.env.NODE_ENV === 'test') return
  void refreshEnergyEntities()
  energyRefreshTimer = setInterval(() => { void refreshEnergyEntities() }, ENERGY_REFRESH_MS)
}

function stopEnergyRefresh(): void {
  if (energyRefreshTimer) clearInterval(energyRefreshTimer)
  energyRefreshTimer = null
}

async function poll(): Promise<void> {
  if (polling) return
  polling = true
  const attemptId = ++pollAttemptId
  const generation = connectionGeneration
  try {
    const states = await fetchStates()
    if (generation !== connectionGeneration || attemptId !== pollAttemptId || mode !== 'poll') return
    recordBridgeUp()
    const next = new Map(states.map((entity) => [entity.entity_id, entity]))

    const changed: HaEntityLike[] = []
    for (const [id, entity] of next) {
      const prev = snapshot.get(id)
      if (!prev || prev.last_updated !== entity.last_updated || prev.state !== entity.state) {
        changed.push(entity)
      }
    }
    const removed: string[] = []
    for (const id of snapshot.keys()) if (!next.has(id)) removed.push(id)

    const firstSnapshot = !snapshotKnown
    snapshot = next
    snapshotKnown = true
    // A successful poll also restores connectivity when the house was quiet
    // throughout the outage (or the first snapshot is empty).
    if (firstSnapshot) pushEvent({ type: 'snapshot', entities: states })
    else if (changed.length || removed.length || !connectionStatus?.connected) pushEvent({ type: 'delta', changed, removed })
  } catch (error) {
    if (generation === connectionGeneration && attemptId === pollAttemptId && mode === 'poll') {
      const message = error instanceof Error ? error.message : 'Home Assistant unreachable'
      recordBridgeDown(message)
      recordServiceError('stream', message)
      pushEvent({ type: 'error', message })
    }
  } finally {
    if (attemptId === pollAttemptId) polling = false
  }
}

function startPolling(): void {
  if (pollTimer) return
  mode = 'poll'
  void poll() // prime immediately
  pollTimer = setInterval(() => { void poll() }, POLL_MS)
}

function stopPolling(): void {
  if (pollTimer) clearInterval(pollTimer)
  pollTimer = null
}

// ── WS-first feed ────────────────────────────────────────────────────────────

function ensureFeed(): void {
  if (subscribers.size === 0) return
  startEnergyRefresh()
  if (FORCE_POLL) {
    startPolling()
    return
  }
  if (feedStarted) return
  feedStarted = true

  startEntityFeed({
    onSnapshot: (entities) => {
      if (wsGraceTimer) { clearTimeout(wsGraceTimer); wsGraceTimer = null }
      stopPolling()
      // A REST request may already be in flight. Invalidate its attempt before
      // publishing the fresher WS snapshot so its late response cannot win.
      pollAttemptId += 1
      polling = false
      mode = 'ws'
      snapshot = new Map(entities.map((entity) => [entity.entity_id, entity]))
      snapshotKnown = true
      pushEvent({ type: 'snapshot', entities })
    },
    onDelta: (changed, removed) => {
      for (const entity of changed) snapshot.set(entity.entity_id, entity)
      for (const id of removed) snapshot.delete(id)
      pushEvent({ type: 'delta', changed, removed })
    },
    onDown: (reason) => {
      recordBridgeDown(reason)
      recordServiceError('stream', `Ponte dati caduto: ${reason}`)
      // The WS layer keeps retrying with backoff; meanwhile clients must not
      // starve — fall back to the poll loop until the next onSnapshot.
      if (subscribers.size > 0) startPolling()
    },
  })

  // No snapshot within the grace window (HA slow, WS blocked, …) → poll now.
  wsGraceTimer = setTimeout(() => {
    wsGraceTimer = null
    if (mode !== 'ws' && subscribers.size > 0) startPolling()
  }, WS_GRACE_MS)
}

function teardownIfIdle(): void {
  if (subscribers.size > 0) return
  connectionGeneration += 1
  pollAttemptId += 1
  polling = false
  stopPolling()
  stopEnergyRefresh()
  if (wsGraceTimer) { clearTimeout(wsGraceTimer); wsGraceTimer = null }
  if (feedStarted) {
    stopEntityFeed()
    feedStarted = false
  }
  mode = 'idle'
  snapshot = new Map()
  snapshotKnown = false
  connectionStatus = null
  ring = []
}

/**
 * Drops every value tied to the previous HA URL/token and reconnects the live
 * feed without disconnecting browser SSE subscribers. In-flight polls are
 * generation-gated, so a late response from the old house cannot repopulate
 * the snapshot after this reset.
 */
export function invalidateHAConnection(): void {
  connectionGeneration += 1
  pollAttemptId += 1
  stopPolling()
  stopEnergyRefresh()
  polling = false
  if (wsGraceTimer) { clearTimeout(wsGraceTimer); wsGraceTimer = null }
  if (feedStarted) stopEntityFeed()
  closeHaWs()
  feedStarted = false
  mode = 'idle'
  snapshot = new Map()
  snapshotKnown = false
  ring = []

  if (subscribers.size > 0) {
    pushEvent({ type: 'snapshot', entities: [] })
    connectionStatus = null
    ensureFeed()
  } else {
    connectionStatus = null
  }
}

/**
 * Register a subscriber.
 * - With `sinceId` (SSE `Last-Event-ID`) and an intact ring → replay only the
 *   missed deltas.
 * - Otherwise a late joiner with a populated snapshot gets it immediately; the
 *   very first subscriber is primed by the WS snapshot (or the first poll).
 * Returns an unsubscribe function.
 */
export function subscribeHaStream(sub: Subscriber, sinceId?: number): () => void {
  subscribers.add(sub)

  const canResume = sinceId !== undefined
    && sinceId <= eventSeq
    && (ring.length === 0 ? sinceId === eventSeq : sinceId >= ring[0].id - 1)
  if (canResume) {
    for (const entry of ring) if (entry.id > sinceId) sub(entry.event, entry.id)
  } else if (snapshotKnown) {
    sub({ type: 'snapshot', entities: [...snapshot.values()], haGeneration: currentHAGeneration() }, eventSeq)
  }
  // Resume can have zero deltas. Report the actual bridge health explicitly,
  // including failure after a cached snapshot, without replaying commands.
  if (connectionStatus) sub(connectionStatus, eventSeq)

  const alarmTest = getSharedAlarmTest()
  sub({ type: 'alarm-test', ...alarmTest }, eventSeq)

  ensureFeed()
  return () => {
    subscribers.delete(sub)
    teardownIfIdle()
  }
}

// Cambio di config: solo un ping `{"type":"config"}` a ogni client connesso.
// Nessun contenuto, nessun id, fuori dal ring (non riprendibile né rigiocato).
// Canale separato dai subscriber dello stream: i lettori interni (HOME AI CORE)
// non lo ricevono.
const configListeners = new Set<() => void>()
configEvents.on('change', () => {
  for (const listener of configListeners) {
    try { listener() } catch { /* un listener rotto non ferma gli altri */ }
  }
})

/** Ping `config` per i client SSE; ritorna la funzione di annullamento. */
export function subscribeHaConfigPing(listener: () => void): () => void {
  configListeners.add(listener)
  return () => { configListeners.delete(listener) }
}

/** Live bridge diagnostics — consumed by /api/system/status (regia). */
export function getStreamStats() {
  return {
    mode,
    wsState: getHaWsState(),
    subscribers: subscribers.size,
    entities: snapshot.size,
    pollMs: POLL_MS,
    energyRefreshMs: ENERGY_REFRESH_MS,
    lastEventId: eventSeq,
    lastEventAt,
  }
}

/** Public artwork may be proxied only after HA itself advertised the exact URL. */
export function isKnownHAImageSource(source: string): boolean {
  if (!source || source.length > 2_048) return false
  for (const entity of snapshot.values()) {
    if (advertisedArtworkSources(entity.attributes).includes(source)) return true
  }
  return false
}

const DOORBELL_ACTIVE_STATES = new Set(['on', 'ringing', 'detected', 'pressed'])

/**
 * Returns a stable key only for a very recent, server-observed doorbell event.
 * It is the trust token for privacy-sensitive Vision calls: a kiosk session
 * cannot manufacture it, and every client observing the same ring gets the
 * same key for provider deduplication.
 */
export function recentDoorbellActivityKey(entityId: string, maxAgeMs = 30_000): string | null {
  const entity = snapshot.get(entityId)
  if (!entity) return null
  const eventEntity = entityId.startsWith('event.')
  if (!eventEntity && !DOORBELL_ACTIVE_STATES.has(entity.state)) return null
  const timestamps = [entity.last_changed, entity.last_updated]
    .map((value) => value ? Date.parse(value) : Number.NaN)
    .filter(Number.isFinite)
  if (timestamps.length === 0) return null
  const changedAt = Math.max(...timestamps)
  const age = Date.now() - changedAt
  if (age < -5_000 || age > maxAgeMs) return null
  const contextId = typeof entity.context === 'object' && entity.context !== null
    ? (entity.context as { id?: unknown }).id
    : undefined
  const eventKey = typeof contextId === 'string' && contextId ? contextId : new Date(changedAt).toISOString()
  return `${entityId}:${eventKey}`
}

/**
 * Stato corrente di un'entità dal feed condiviso, `null` se il feed non lo
 * conosce (HA irraggiungibile o snapshot non ancora arrivato).
 */
export function getHAEntityState(entityId: string): string | null {
  return snapshot.get(entityId)?.state ?? null
}
