import { getHAConfig } from '../lib/ha-config.js'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { db } from '../db/client.js'
import type { HomeViewConfig, HomeWidget } from '../db/types.js'
import { emitConfigChange } from '../lib/configEvents.js'
import { recordHomeRevision } from '../lib/home-revisions.js'
import { recordCriticalAction } from '../lib/audit-log.js'
import { getHAEntityState } from '../lib/ha-stream.js'
import {
  changedHomeViewFields, homeViewEquals, kioskViolation, parseDeviceHeader, validateHomeView,
} from '../lib/home-view.js'
import { isKnownKioskDevice } from '../lib/kiosk-fleet.js'
import { ensureKioskFleetLoaded } from '../lib/kiosk-fleet-store.js'
import { createRateWindow } from '../lib/rate-window.js'
import { authRole } from '../lib/security.js'
import {
  HOME_COLS,
  HOME_DASHBOARD_ID,
  HOME_SIZE_WH,
  mergeHomeConfig,
  normalizeHomePositions,
  parseHomeWidgets,
  tabletHomeLayout,
  type HomePosition,
} from '../lib/home-layout.js'

type LayoutEnv = { Variables: { role: 'admin' | 'kiosk' | null } }
export const layoutRouter = new Hono<LayoutEnv>()

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function int(value: unknown): number | null {
  return Number.isInteger(value) ? value as number : null
}

function validatePatch(body: unknown, currentWidgets: HomeWidget[], currentVersion: number) {
  if (!isObject(body)) return { ok: false as const, error: 'Payload non valido' }

  const allowedTopLevel = new Set(['layoutVersion', 'widgets', 'items', 'order'])
  const forbiddenTopLevel = Object.keys(body).filter((key) => !allowedTopLevel.has(key))
  if (forbiddenTopLevel.length) {
    return { ok: false as const, error: `Campi non consentiti: ${forbiddenTopLevel.join(', ')}` }
  }

  if (body.layoutVersion !== currentVersion) {
    return { ok: false as const, conflict: true as const, error: 'Layout modificato da un altro dispositivo' }
  }

  // A widget-manager save (add/remove/resize) sends the full new widget set;
  // a plain reorder omits it and keeps the current one. Either way, items and
  // order below are validated against `widgets`.
  let nextWidgets: HomeWidget[] | undefined
  if (body.widgets !== undefined) {
    const parsed = parseHomeWidgets(body.widgets)
    if (!parsed) return { ok: false as const, error: 'Elenco widget non valido' }
    nextWidgets = parsed
  }
  const widgets = nextWidgets ?? currentWidgets

  if (!isObject(body.items)) return { ok: false as const, error: 'items mancante o non valido' }

  const widgetById = new Map(widgets.map((widget) => [widget.id, widget]))
  const nextItems: Record<string, HomePosition> = {}
  for (const [id, value] of Object.entries(body.items)) {
    const widget = widgetById.get(id)
    if (!widget) return { ok: false as const, error: `Widget non consentito: ${id}` }
    if (!isObject(value)) return { ok: false as const, error: `Posizione non valida: ${id}` }

    const keys = Object.keys(value)
    const badKeys = keys.filter((key) => !['x', 'y', 'w', 'h'].includes(key))
    if (badKeys.length) return { ok: false as const, error: `Campi posizione non consentiti su ${id}` }

    const x = int(value.x)
    const y = int(value.y)
    const w = int(value.w)
    const h = int(value.h)
    const wh = HOME_SIZE_WH[widget.size]
    if (x === null || y === null || w === null || h === null) {
      return { ok: false as const, error: `Coordinate non valide: ${id}` }
    }
    if (x < 0 || y < 0 || x + wh.w > HOME_COLS || w !== wh.w || h !== wh.h) {
      return { ok: false as const, error: `Dimensione o posizione non consentita: ${id}` }
    }
    nextItems[id] = { x, y, w, h }
  }

  let order: string[] | undefined
  if (body.order !== undefined) {
    if (!Array.isArray(body.order) || !body.order.every((id) => typeof id === 'string')) {
      return { ok: false as const, error: 'order non valido' }
    }
    const seen = new Set<string>()
    for (const id of body.order) {
      if (!widgetById.has(id)) return { ok: false as const, error: `Widget non consentito in order: ${id}` }
      if (seen.has(id)) return { ok: false as const, error: `Widget duplicato in order: ${id}` }
      seen.add(id)
    }
    order = [...body.order, ...widgets.map((widget) => widget.id).filter((id) => !seen.has(id))]
  }

  return { ok: true as const, widgets: nextWidgets, items: normalizeHomePositions(widgets, nextItems), order }
}

layoutRouter.get('/:dashboardId', async (c) => {
  const dashboardId = c.req.param('dashboardId')
  if (dashboardId !== HOME_DASHBOARD_ID) return c.json({ error: 'Dashboard non trovata' }, 404)
  const { config } = await db.read()
  return c.json({ ...tabletHomeLayout(config), haGeneration: (await getHAConfig()).generation })
})

/** 30 scritture al minuto per tablet: un client difettoso non deve inondare disco e revisioni. */
const kioskWrites = createRateWindow(30, 60_000)
export const resetKioskWriteLimit = () => kioskWrites.reset()
const MAX_LAYOUT_BODY_BYTES = 64 * 1024

const KIOSK_DENIED = 'Il tablet può modificare solo preferiti, ordine delle sezioni, quadranti e le preferenze del proprio schermo'

/**
 * Scrittura di `homeView` (schema 4). Admin: tutto. Kiosk (D2): solo `favorites`,
 * `sectionOrder`, `faces` e `devices[<proprio deviceId>]`; mai in modalità ospiti.
 * Il ruolo viene solo dalla sessione (o, con login spento, dall'hint di contesto
 * già usato ovunque); il deviceId dichiarato dal tablet (`X-MyHome-Device`) non
 * conferisce nulla oltre alla propria voce `devices`.
 */
async function putHomeView(c: Context, body: Record<string, unknown>, role: 'admin' | 'kiosk') {
  const extra = Object.keys(body).filter((key) => key !== 'homeView' && key !== 'layoutVersion')
  if (role === 'kiosk' && (extra.length || !('homeView' in body))) return c.json({ error: KIOSK_DENIED }, 403)
  if (extra.length) {
    return c.json({ error: `Campi non consentiti: ${extra.join(', ')}` }, 400)
  }
  const deviceId = role === 'kiosk' ? parseDeviceHeader(c.req.header('X-MyHome-Device')) : null
  if (role === 'kiosk') {
    ensureKioskFleetLoaded()
    // Solo un tablet già visto dalla flotta può avere una voce propria (l'id è dichiarato dal client).
    if (deviceId && !isKnownKioskDevice(deviceId)) {
      return c.json({ error: 'Tablet sconosciuto: attendi il primo collegamento' }, 403)
    }
  }
  const { config } = await db.read()
  if (role === 'kiosk' && guestModeActive(config.kiosk?.guestModeEntityId)) {
    return c.json({ error: 'Modalità ospiti attiva: la Home View non si modifica da questo schermo' }, 403)
  }
  const current = tabletHomeLayout(config)
  const requestedFaces = isObject(body.homeView) && Array.isArray(body.homeView.faces) ? body.homeView.faces : []
  const requestedIds = new Set(requestedFaces.filter(isObject).map((face) => face.id))
  const removedFaceIds = new Set(config.home?.homeView?.faces.filter((face) => !requestedIds.has(face.id)).map((face) => face.id))
  const parsed = validateHomeView(body.homeView, { isKnownDevice: isKnownKioskDevice, removedFaceIds })
  if (!parsed.ok) return c.json({ error: parsed.error, current }, 400)
  if (!Number.isInteger(body.layoutVersion)) return c.json({ error: 'layoutVersion obbligatorio', current }, 400)

  type Failure = { status: 403 | 409; error: string }
  let failure: Failure | null = null
  let failureCurrent = current
  let changed: string[] = []
  let unchanged = false
  const ok = await db.write((store) => {
    const latest = tabletHomeLayout(store.config)
    if (role === 'kiosk' && guestModeActive(store.config.kiosk?.guestModeEntityId)) {
      failure = { status: 403, error: 'Modalità ospiti attiva: la Home View non si modifica da questo schermo' }
    } else if (body.layoutVersion !== latest.layoutVersion) {
      failure = { status: 409, error: 'Layout modificato da un altro dispositivo' }
    } else if (role === 'kiosk') {
      const violation = kioskViolation(store.config.home?.homeView, parsed.value, deviceId, parsed.prunedDevices)
      if (violation) failure = { status: 403, error: violation }
    }
    if (failure) { failureCurrent = latest; return }
    if (homeViewEquals(store.config.home?.homeView, parsed.value)) { unchanged = true; return }
    changed = changedHomeViewFields(store.config.home?.homeView, parsed.value, deviceId)
    const previousHome = store.config.home
    const updatedBy = !previousHome?.homeView ? 'migration' : role === 'kiosk' ? 'tablet' : 'desktop'
    store.config.home = mergeHomeConfig(store.config.home, { homeView: parsed.value as HomeViewConfig }, updatedBy)
    recordHomeRevision(store, previousHome, store.config.home, { source: 'edit', createdBy: updatedBy })
  })
  if (!ok) return c.json({ error: 'Layout non salvabile in questo deploy' }, 409)
  if (failure) {
    const f = failure as Failure
    return c.json({ error: f.error, current: failureCurrent }, f.status)
  }
  // Audit (solo nomi dei campi, mai valori): il tablet scrive, quindi si ricorda chi e cosa.
  if (unchanged) return c.json({ ...tabletHomeLayout((await db.read()).config), haGeneration: (await getHAConfig()).generation })
  if (role === 'kiosk' && changed.length) recordCriticalAction('kiosk', 'homeview', 'update', changed)

  emitConfigChange()
  const updated = await db.read()
  return c.json({ ...tabletHomeLayout(updated.config), haGeneration: (await getHAConfig()).generation })
}

/** `on` sull'input_boolean ospiti. Stato sconosciuto (feed HA assente) = non attiva: è cortesia di privacy, non una protezione. */
function guestModeActive(entityId: string | undefined): boolean {
  return Boolean(entityId) && getHAEntityState(entityId as string) === 'on'
}

// Il ruolo si legge PRIMA di bodyLimit, che sostituisce la Request e farebbe perdere la chiave del WeakMap.
layoutRouter.put('/:dashboardId', async (c, next) => {
  c.set('role', authRole(c.req.raw))
  await next()
}, bodyLimit({
  maxSize: MAX_LAYOUT_BODY_BYTES,
  onError: (c) => c.json({ error: 'Richiesta troppo grande' }, 413),
}), async (c) => {
  const dashboardId = c.req.param('dashboardId')
  if (dashboardId !== HOME_DASHBOARD_ID) return c.json({ error: 'Dashboard non trovata' }, 404)

  const role = c.get('role')
  if (role !== 'admin' && role !== 'kiosk') return c.json({ error: 'Permessi insufficienti' }, 403)
  if (role === 'kiosk') {
    const key = parseDeviceHeader(c.req.header('X-MyHome-Device')) ?? 'anonymous'
    const retryAfter = kioskWrites.take(key)
    if (retryAfter !== null) {
      c.header('Retry-After', String(retryAfter))
      return c.json({ error: 'Troppe modifiche ravvicinate: riprova tra poco' }, 429)
    }
  }

  const body = await c.req.json().catch(() => null)
  if (isObject(body) && ('homeView' in body || role === 'kiosk')) return putHomeView(c, body, role)
  // Compatibilità con i client schema 3 durante la migrazione della singola installazione.
  if (role !== 'admin') return c.json({ error: 'Permessi amministratore richiesti' }, 403)

  const { config } = await db.read()
  const current = tabletHomeLayout(config)
  if (current.homeView) return c.json({ error: 'Griglia precedente dismessa: usa HomeView', current }, 409)
  const validation = validatePatch(body, current.widgets, current.layoutVersion)
  if (!validation.ok) {
    const status = validation.conflict ? 409 : 400
    return c.json({ error: validation.error, current }, status)
  }

  let atomicFailure: ReturnType<typeof validatePatch> | null = null
  let failureCurrent = current
  const ok = await db.write((store) => {
    const latest = tabletHomeLayout(store.config)
    const atomicValidation = latest.homeView ? { ok: false as const, conflict: true as const, error: 'Griglia precedente dismessa: usa HomeView' } : validatePatch(body, latest.widgets, latest.layoutVersion)
    if (!atomicValidation.ok) {
      atomicFailure = atomicValidation
      failureCurrent = latest
      return
    }
    const previousHome = store.config.home
    store.config.home = mergeHomeConfig(store.config.home, {
      ...(atomicValidation.widgets ? { widgets: atomicValidation.widgets } : {}),
      positions: atomicValidation.items,
      order: atomicValidation.order ?? (atomicValidation.widgets ? undefined : latest.layout.order),
      layoutVersion: latest.layoutVersion + 1,
    }, 'tablet')
    recordHomeRevision(store, previousHome, store.config.home, { source: 'edit', createdBy: 'tablet' })
  })
  if (!ok) return c.json({ error: 'Layout non salvabile in questo deploy' }, 409)
  if (atomicFailure) {
    const failure = atomicFailure as Exclude<ReturnType<typeof validatePatch>, { ok: true }>
    return c.json({ error: failure.error, current: failureCurrent }, 'conflict' in failure && failure.conflict ? 409 : 400)
  }

  emitConfigChange()
  const updated = await db.read()
  return c.json({ ...tabletHomeLayout(updated.config), haGeneration: (await getHAConfig()).generation })
})
