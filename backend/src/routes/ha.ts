import { monitoredMjpegStream } from '../lib/mjpeg-stream.js'
import { Hono } from 'hono'
import { recordManualResultFromProxy } from '../home-ai/index.js'
import { streamSSE } from 'hono/streaming'
import { getHABaseUrl, getHAConfig } from '../lib/ha-config.js'
import { adminOnly, authRole } from '../lib/security.js'
import { broadcastDoorbellTest, formatStreamEventId, isKnownHAImageSource, parseResumeEventId, subscribeHaConfigPing, subscribeHaStream } from '../lib/ha-stream.js'
import { haWsCommand } from '../lib/ha-ws.js'
import { normalizeHAHlsPath, normalizeHAHlsStreamUrl, normalizeHAMediaPath } from '../lib/ha-paths.js'
import { OutboundRequestError, fetchWithLimits } from '../lib/request-safety.js'
import { cacheHARegistry, getCachedHARegistry, type RegistryPayload } from '../lib/ha-registry-cache.js'
import { ByteLru } from '../lib/lru.js'
import { CameraSnapshotCache } from '../lib/camera-snapshot-cache.js'
import { isCriticalAction, recordCriticalAction } from '../lib/audit-log.js'
import { advertisedArtworkSources } from '../lib/ha-media.js'
import { recordServiceError } from '../lib/service-health.js'
import {
  addWebRtcCandidate,
  closeWebRtcSession,
  hasWebRtcSession,
  listenWebRtcSession,
  startWebRtcSession,
} from '../lib/ha-webrtc.js'

export const haRouter = new Hono()

const SERVICE_ALLOWLIST: Record<string, Set<string>> = {
  homeassistant: new Set(['turn_on', 'turn_off', 'toggle', 'update_entity']),
  light: new Set(['turn_on', 'turn_off', 'toggle']),
  switch: new Set(['turn_on', 'turn_off', 'toggle']),
  input_boolean: new Set(['turn_on', 'turn_off', 'toggle']),
  cover: new Set(['open_cover', 'close_cover', 'stop_cover', 'set_cover_position', 'set_cover_tilt_position']),
  climate: new Set(['turn_on', 'turn_off', 'set_temperature', 'set_hvac_mode', 'set_fan_mode', 'set_swing_mode', 'set_swing_horizontal_mode', 'set_humidity', 'set_preset_mode']),
  fan: new Set(['turn_on', 'turn_off', 'toggle', 'set_percentage', 'set_preset_mode', 'oscillate', 'set_direction']),
  lock: new Set(['lock', 'unlock', 'open']),
  alarm_control_panel: new Set([
    'alarm_arm_home', 'alarm_arm_away', 'alarm_arm_night', 'alarm_arm_vacation',
    'alarm_arm_custom_bypass', 'alarm_disarm',
  ]),
  media_player: new Set([
    'turn_on', 'turn_off', 'media_play', 'media_pause', 'media_play_pause',
    'media_previous_track', 'media_next_track', 'media_stop', 'volume_set',
    'volume_mute', 'select_source', 'media_seek', 'shuffle_set', 'repeat_set',
  ]),
  scene: new Set(['turn_on']),
  script: new Set(['turn_on']),
  button: new Set(['press']),
  input_button: new Set(['press']),
  timer: new Set(['start', 'pause', 'cancel']),
  siren: new Set(['turn_on', 'turn_off', 'toggle']),
  number: new Set(['set_value']),
  input_number: new Set(['set_value']),
  select: new Set(['select_option']),
  input_select: new Set(['select_option']),
  vacuum: new Set(['start', 'pause', 'stop', 'return_to_base', 'locate', 'set_fan_speed']),
  remote: new Set(['turn_on', 'turn_off', 'toggle', 'send_command']),
  valve: new Set(['open_valve', 'close_valve', 'set_valve_position', 'stop_valve']),
  water_heater: new Set(['turn_on', 'turn_off', 'set_temperature', 'set_operation_mode']),
  humidifier: new Set(['turn_on', 'turn_off', 'toggle', 'set_humidity', 'set_mode']),
  lawn_mower: new Set(['start_mowing', 'pause', 'dock']),
  automation: new Set(['turn_on', 'turn_off', 'toggle']),
  persistent_notification: new Set(['dismiss']),
  // Aggiornamento dell'add-on dalla regia (§4.4): forzare il ricontrollo e
  // installare. Solo admin — vedi canCallService.
  update: new Set(['install']),
}

function canCallService(role: 'admin' | 'kiosk', domain: string, service: string) {
  if (domain === 'persistent_notification' && role !== 'admin') return false
  // Aggiornare il servizio o forzare un ricontrollo non è un gesto da tablet.
  if (domain === 'update' && role !== 'admin') return false
  if (domain === 'homeassistant' && service === 'update_entity' && role !== 'admin') return false
  if (!Object.hasOwn(SERVICE_ALLOWLIST, domain)) return false
  return SERVICE_ALLOWLIST[domain]?.has(service) ?? false
}

const ENTITY_ID = /^[a-z0-9_]+\.[a-z0-9_]+$/
const SAFE_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif'])
const MAX_PROXY_IMAGE_BYTES = 5 * 1_024 * 1_024
const WEBRTC_SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const IMAGE_REVISION = /^[a-z0-9_-]{1,64}$/i

// Cache media (§16): copertine/artwork esterni riusati da tutti i client —
// N kiosk non diventano N fetch verso l'esterno, con memoria prevedibile.
const externalImageCache = new ByteLru({ maxEntries: 120, maxTotalBytes: 24 * 1_024 * 1_024, ttlMs: 6 * 60 * 60 * 1_000 })

const cameraSnapshots = new CameraSnapshotCache()

function imageCacheKey(source: string, revision?: string): string {
  return revision ? `${source}\u0000${revision}` : source
}

function validNotificationDismissPayload(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return Object.keys(record).every((key) => key === 'notification_id')
    && typeof record.notification_id === 'string'
    && /^[a-z0-9][a-z0-9_-]{0,254}$/i.test(record.notification_id)
}

function validServicePayload(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  if (['target', 'area_id', 'device_id', 'floor_id', 'label_id', '__proto__', 'constructor', 'prototype']
    .some((key) => Object.hasOwn(record, key))) return false
  const entityIds = record.entity_id
  if (entityIds === undefined) return false
  const ids = Array.isArray(entityIds) ? entityIds : [entityIds]
  return ids.length >= 1 && ids.length <= 100 && ids.every((id) => typeof id === 'string' && ENTITY_ID.test(id))
}

async function proxyHA(path: string, init?: RequestInit) {
  const { haToken, haUrl, valid } = await getHAConfig()
  if (!valid || !haUrl) {
    return new Response(JSON.stringify({ error: 'URL Home Assistant non valido' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    })
  }
  if (!haToken) {
    return new Response(JSON.stringify({ error: 'Home Assistant token missing' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  try {
    const res = await fetch(`${haUrl.replace(/\/$/, '')}${path}`, {
      ...init,
      signal: init?.signal ?? AbortSignal.timeout(20_000),
      headers: {
        Authorization: `Bearer ${haToken}`,
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    })
    return res
  } catch {
    return new Response(JSON.stringify({
      error: 'Home Assistant non raggiungibile',
    }), {
      status: 502,
      headers: { 'Content-Type': 'application/json' },
    })
  }
}

function forwardResponse(res: Response) {
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers: {
      'Content-Type': res.headers.get('Content-Type') ?? 'application/octet-stream',
      'Cache-Control': res.headers.get('Cache-Control') ?? 'no-store',
    },
  })
}

function imageContentType(response: Response): string | null {
  const value = response.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase() ?? ''
  return SAFE_IMAGE_TYPES.has(value) ? value : null
}

/** Legge il corpo fino a `max` byte; null se lo supera o è vuoto. */
async function readCapped(response: Response, max: number): Promise<Uint8Array | null> {
  const declared = Number(response.headers.get('Content-Length'))
  if (Number.isFinite(declared) && declared > max) {
    await response.body?.cancel().catch(() => undefined)
    return null
  }
  if (!response.body) return null
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > max) { await reader.cancel().catch(() => undefined); return null }
    chunks.push(value)
  }
  if (total === 0) return null
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.byteLength }
  return out
}

function imageResponse(body: BodyInit | null, contentType: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=300',
    },
  })
}

haRouter.get('/health', async (c) => {
  const { haToken } = await getHAConfig()

  if (!haToken) {
    return c.json({ ok: false, error: 'Home Assistant token missing' }, 400)
  }

  try {
    const res = await fetch(`${await getHABaseUrl()}/api/`, {
      headers: { Authorization: `Bearer ${haToken}` },
      signal: AbortSignal.timeout(5_000),
    })
    const body = await res.text()
    return c.json({
      ok: res.ok,
      status: res.status,
      message: body.slice(0, 200),
    }, res.ok ? 200 : 502)
  } catch {
    return c.json({
      ok: false,
      error: 'Home Assistant non raggiungibile',
    }, 502)
  }
})

// Live entity stream (SSE). The backend holds ONE feed to HA (WebSocket push,
// poll as automatic fallback — see ha-stream.ts) and fans out deltas to every
// client; the HA token stays server-side. Events carry a monotonic id
// (`<bootId>:<seq>`): an
// EventSource reconnect sends `Last-Event-ID` and resumes from the missed
// deltas instead of paying a full snapshot.
haRouter.get('/stream', (c) => {
  c.header('Cache-Control', 'no-cache, no-transform')
  c.header('X-Accel-Buffering', 'no')
  // Id `<bootId>:<seq>`: l'header di un'altra epoca o malformato dà snapshot.
  const sinceId = parseResumeEventId(c.req.header('Last-Event-ID'))
  return streamSSE(c, async (stream) => {
    let closed = false
    const queue: { data: string; id: number | null }[] = []
    let wake: (() => void) | null = null

    const unsubscribe = subscribeHaStream((event, id) => {
      if (queue.length >= 256) {
        // End the slow connection. EventSource reconnects with Last-Event-ID,
        // so the bounded HA replay buffer can deliver the missing deltas.
        closed = true
        wake?.()
        return
      }
      queue.push({ data: JSON.stringify(event), id })
      wake?.()
    }, sinceId)
    // Solo ping, payload esatto e senza id: non entra nel ring né è riprendibile.
    const unsubscribeConfig = subscribeHaConfigPing(() => {
      if (queue.length >= 256) { closed = true; wake?.(); return }
      queue.push({ data: '{"type":"config"}', id: null })
      wake?.()
    })
    stream.onAbort(() => { closed = true; unsubscribe(); unsubscribeConfig(); wake?.() })

    await stream.writeSSE({ event: 'ready', data: 'ok' })
    try {
      while (!closed) {
        const next = queue.shift()
        if (next) {
          await stream.writeSSE({
            event: 'states',
            data: next.data,
            ...(next.id === null ? {} : { id: formatStreamEventId(next.id) }),
          })
          continue
        }
        // Sleep until the next event, with a 20s heartbeat to keep proxies/WebViews alive.
        await new Promise<void>((resolve) => {
          const t = setTimeout(resolve, 20_000)
          wake = () => { clearTimeout(t); wake = null; resolve() }
        })
        if (!closed && queue.length === 0) await stream.writeSSE({ event: 'ping', data: '' })
      }
    } finally {
      unsubscribe()
      unsubscribeConfig()
    }
  })
})

// ── HA registries (areas/devices/entities) — proxied over the backend WS so no
// client ever needs its own authenticated socket. Cached briefly: the registry
// changes rarely but is read by every dashboard boot.
const REGISTRY_TTL_MS = 60_000

haRouter.get('/registry', async (c) => {
  const cached = getCachedHARegistry(REGISTRY_TTL_MS)
  if (cached) return c.json(cached)
  try {
    const [areas, devices, entities] = await Promise.all([
      haWsCommand<unknown[]>({ type: 'config/area_registry/list' }),
      haWsCommand<unknown[]>({ type: 'config/device_registry/list' }),
      haWsCommand<unknown[]>({ type: 'config/entity_registry/list' }),
    ])
    const data: RegistryPayload = { areas, devices, entities }
    cacheHARegistry(data)
    return c.json(data)
  } catch {
    return c.json({ error: 'Registry Home Assistant non raggiungibile' }, 502)
  }
})

// Signed HLS playlist URL for a camera (WS `camera/stream`). The returned path
// is HA-relative; the client plays it through the same-origin /api/ha/hls proxy.
haRouter.get('/camera-hls-url/:entityId', async (c) => {
  const entityId = c.req.param('entityId')
  if (!ENTITY_ID.test(entityId) || !entityId.startsWith('camera.')) return c.json({ error: 'Videocamera non valida' }, 400)
  try {
    const result = await haWsCommand<{ url?: string }>(
      { type: 'camera/stream', entity_id: entityId, format: 'hls' },
      15_000,
    )
    const url = normalizeHAHlsStreamUrl(result?.url, await getHABaseUrl())
    if (!url) {
      return c.json({ error: 'Stream HLS non disponibile' }, 502)
    }
    return c.json({ url })
  } catch {
    return c.json({ error: 'Stream HLS non disponibile' }, 502)
  }
})

// Native WebRTC signaling for cameras such as the official Ring integration.
// SDP and ICE travel through this authenticated same-origin bridge; the media
// remains a direct browser-to-Ring WebRTC stream, exactly as in HA's frontend.
haRouter.get('/camera-capabilities/:entityId', async (c) => {
  const entityId = c.req.param('entityId')
  if (!ENTITY_ID.test(entityId) || !entityId.startsWith('camera.')) return c.json({ error: 'Videocamera non valida' }, 400)
  try {
    const result = await haWsCommand<{ frontend_stream_types?: unknown }>({
      type: 'camera/capabilities',
      entity_id: entityId,
    })
    const frontendStreamTypes = Array.isArray(result?.frontend_stream_types)
      ? result.frontend_stream_types.filter((value): value is 'web_rtc' | 'hls' => value === 'web_rtc' || value === 'hls')
      : []
    return c.json({ frontend_stream_types: frontendStreamTypes })
  } catch {
    return c.json({ error: 'Capacità videocamera non disponibili' }, 502)
  }
})

haRouter.get('/camera-webrtc-config/:entityId', async (c) => {
  const entityId = c.req.param('entityId')
  if (!ENTITY_ID.test(entityId) || !entityId.startsWith('camera.')) return c.json({ error: 'Videocamera non valida' }, 400)
  try {
    const result = await haWsCommand<{ configuration?: unknown; dataChannel?: unknown }>({
      type: 'camera/webrtc/get_client_config',
      entity_id: entityId,
    })
    const configuration = result?.configuration && typeof result.configuration === 'object' && !Array.isArray(result.configuration)
      ? result.configuration
      : {}
    const dataChannel = typeof result?.dataChannel === 'string' && result.dataChannel.length <= 128
      ? result.dataChannel
      : undefined
    return c.json({ configuration, ...(dataChannel ? { dataChannel } : {}) })
  } catch {
    return c.json({ error: 'Configurazione WebRTC non disponibile' }, 502)
  }
})

haRouter.post('/camera-webrtc-offer/:entityId', async (c) => {
  const entityId = c.req.param('entityId')
  if (!ENTITY_ID.test(entityId) || !entityId.startsWith('camera.')) return c.json({ error: 'Videocamera non valida' }, 400)
  const body = await c.req.json<{ offer?: unknown }>().catch(() => null)
  if (!body || typeof body.offer !== 'string' || body.offer.length < 20 || body.offer.length > 512_000) {
    return c.json({ error: 'Offerta WebRTC non valida' }, 400)
  }
  try {
    const sessionId = await startWebRtcSession(entityId, body.offer)
    return c.json({ sessionId })
  } catch {
    return c.json({ error: 'Sessione WebRTC non disponibile' }, 502)
  }
})

haRouter.get('/camera-webrtc-events/:sessionId', (c) => {
  const sessionId = c.req.param('sessionId')
  if (!WEBRTC_SESSION_ID.test(sessionId) || !hasWebRtcSession(sessionId)) {
    return c.json({ error: 'Sessione WebRTC non valida' }, 404)
  }
  c.header('X-Accel-Buffering', 'no')
  c.header('Content-Type', 'text/event-stream')
  return streamSSE(c, async (stream) => {
    let closed = false
    let wake: (() => void) | null = null
    const queue: unknown[] = []
    const unlisten = listenWebRtcSession(sessionId, (event) => {
      queue.push(event)
      wake?.()
      wake = null
    })
    if (!unlisten) return
    stream.onAbort(() => { closed = true; unlisten(); wake?.() })
    try {
    await stream.writeSSE({ event: 'ready', data: 'ok' })
    while (!closed && hasWebRtcSession(sessionId)) {
      while (!closed && queue.length) {
        await stream.writeSSE({ event: 'signal', data: JSON.stringify(queue.shift()) })
      }
      if (closed) break
      let ping = false
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => { ping = true; wake = null; resolve() }, 15_000)
        wake = () => { clearTimeout(timer); resolve() }
      })
      wake = null
      if (ping && !closed && queue.length === 0) await stream.writeSSE({ event: 'ping', data: '' })
    }
    } finally { unlisten() }
  })
})

haRouter.post('/camera-webrtc-candidate/:sessionId', async (c) => {
  const sessionId = c.req.param('sessionId')
  if (!WEBRTC_SESSION_ID.test(sessionId)) return c.json({ error: 'Sessione WebRTC non valida' }, 404)
  const body = await c.req.json<{ candidate?: unknown }>().catch(() => null)
  if (!body?.candidate || typeof body.candidate !== 'object' || Array.isArray(body.candidate)) {
    return c.json({ error: 'Candidato ICE non valido' }, 400)
  }
  const rawCandidate = body.candidate as Record<string, unknown>
  if (typeof rawCandidate.candidate !== 'string' || rawCandidate.candidate.length > 8_192
    || (rawCandidate.sdpMid !== undefined && (typeof rawCandidate.sdpMid !== 'string' || rawCandidate.sdpMid.length > 128))
    || (rawCandidate.sdpMLineIndex !== undefined && (!Number.isInteger(rawCandidate.sdpMLineIndex) || Number(rawCandidate.sdpMLineIndex) < 0))
    || (rawCandidate.usernameFragment !== undefined && (typeof rawCandidate.usernameFragment !== 'string' || rawCandidate.usernameFragment.length > 256))) {
    return c.json({ error: 'Candidato ICE non valido' }, 400)
  }
  const candidate: Record<string, unknown> = { candidate: rawCandidate.candidate }
  if (rawCandidate.sdpMid !== undefined) candidate.sdpMid = rawCandidate.sdpMid
  if (rawCandidate.sdpMLineIndex !== undefined) candidate.sdpMLineIndex = rawCandidate.sdpMLineIndex
  if (rawCandidate.usernameFragment !== undefined) candidate.usernameFragment = rawCandidate.usernameFragment
  try {
    if (!await addWebRtcCandidate(sessionId, candidate)) return c.json({ error: 'Sessione WebRTC non valida' }, 404)
    return c.json({ ok: true })
  } catch {
    return c.json({ error: 'Candidato ICE rifiutato' }, 502)
  }
})

haRouter.delete('/camera-webrtc-session/:sessionId', (c) => {
  const sessionId = c.req.param('sessionId')
  if (!WEBRTC_SESSION_ID.test(sessionId) || !closeWebRtcSession(sessionId)) {
    return c.json({ error: 'Sessione WebRTC non valida' }, 404)
  }
  return c.json({ ok: true })
})

haRouter.get('/states', async () => {
  const res = await proxyHA('/api/states')
  return forwardResponse(res)
})

haRouter.get('/states/:entityId', async (c) => {
  const entityId = c.req.param('entityId')
  if (!ENTITY_ID.test(entityId)) return c.json({ error: 'Entità non valida' }, 400)
  const res = await proxyHA(`/api/states/${encodeURIComponent(entityId)}`)
  return forwardResponse(res)
})

haRouter.post('/services/:domain/:service', async (c) => {
  const domain = c.req.param('domain')
  const service = c.req.param('service')
  const role = authRole(c.req.raw)
  if (!role || !canCallService(role, domain, service)) {
    return c.json({ error: 'Servizio non consentito da MyHome' }, 403)
  }
  const rawBody = await c.req.text()
  if (rawBody.length > 32_768) return c.json({ error: 'Richiesta troppo grande' }, 413)
  const parsed = (() => {
    try { return rawBody ? JSON.parse(rawBody) as unknown : {} }
    catch { return null }
  })()
  const notificationDismiss = role === 'admin' && domain === 'persistent_notification' && service === 'dismiss'
  if (notificationDismiss ? !validNotificationDismissPayload(parsed) : !validServicePayload(parsed)) {
    return c.json({ error: 'Dati servizio non validi' }, 400)
  }
  const res = await proxyHA(`/api/services/${encodeURIComponent(domain)}/${encodeURIComponent(service)}`, {
    method: 'POST',
    body: JSON.stringify(parsed),
  })
  // HOME AI CORE: solo l'esito del gesto manuale, in parallelo e senza
  // ritardare, ripetere o reinviare il comando (telemetria best effort).
  recordManualResultFromProxy(c.req.header('X-MyHome-Operation'), res)
  // Log amministrativo (§3): le azioni che aprono/disarmano restano tracciate.
  if (res.ok && isCriticalAction(domain, service)) {
    const target = (parsed as Record<string, unknown>).entity_id
    const entityIds = (Array.isArray(target) ? target : [target]).filter((id): id is string => typeof id === 'string')
    recordCriticalAction(role, domain, service, entityIds)
  }
  // Un comando rifiutato da HA è la cosa che l'operatore cerca per prima quando
  // "il pulsante non fa niente": senza questa riga restava invisibile al server.
  if (!res.ok) {
    const target = (parsed as Record<string, unknown>).entity_id
    const label = Array.isArray(target) ? target.join(', ') : typeof target === 'string' ? target : '—'
    recordServiceError('ha', `${domain}.${service} ${res.status >= 500 ? 'esito non confermato' : 'rifiutato da Home Assistant'} (${res.status}) su ${label}`)
  }
  return forwardResponse(res)
})

// Prova campanello dal pannello desktop: rimbalza sullo stream HA, così suona
// su OGNI client connesso (tablet a muro incluso) senza toccare Home Assistant.
haRouter.post('/doorbell-test', adminOnly, async (c) => {
  const body = await c.req.json<{ doorbellId?: string }>().catch(() => null)
  if (!body?.doorbellId || !/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(body.doorbellId)) return c.json({ error: 'doorbellId non valido' }, 400)
  broadcastDoorbellTest(body.doorbellId)
  return c.json({ ok: true })
})

haRouter.get('/camera-proxy/:entityId', async (c) => {
  const entityId = c.req.param('entityId')
  if (!ENTITY_ID.test(entityId) || !entityId.startsWith('camera.')) return c.json({ error: 'Videocamera non valida' }, 400)
  // Un solo fotogramma ogni 10 s per entità, condiviso fra tutti i client:
  // HA (e le camere a batteria) non vedono più il polling di ogni riquadro.
  const outcome = await cameraSnapshots.get(entityId, async () => {
    const res = await proxyHA(`/api/camera_proxy/${encodeURIComponent(entityId)}`)
    const contentType = imageContentType(res)
    if (!res.ok || !contentType) {
      await res.body?.cancel().catch(() => undefined)
      return { ok: false, status: res.ok ? 502 : res.status }
    }
    const bytes = await readCapped(res, MAX_PROXY_IMAGE_BYTES)
    return bytes ? { ok: true, status: 200, bytes, contentType } : { ok: false, status: 502 }
  })
  if (!outcome.ok) return c.json({ error: 'Fotogramma videocamera non disponibile' }, outcome.status === 404 ? 404 : 502)
  const { entry } = outcome
  const body = new ArrayBuffer(entry.bytes.byteLength)
  new Uint8Array(body).set(entry.bytes)
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': entry.contentType,
      'X-Content-Type-Options': 'nosniff',
      // Mai cache nel client: la freschezza la decide il server (10 s).
      'Cache-Control': 'no-store',
      'X-Snapshot-At': new Date(entry.at).toISOString(),
    },
  })
})

// Live MJPEG stream (continuous multipart) — usable directly as an <img> src.
// The default 20s proxy timeout would abort a healthy live feed mid-stream:
// only the connection setup is bounded here, then the stream runs until the
// client (or HA) closes it.
haRouter.get('/camera-stream/:entityId', async (c) => {
  const entityId = c.req.param('entityId')
  if (!ENTITY_ID.test(entityId) || !entityId.startsWith('camera.')) return c.json({ error: 'Videocamera non valida' }, 400)
  const abort = new AbortController()
  const clientSignal = c.req.raw.signal
  const onAbort = () => abort.abort(clientSignal.reason)
  if (clientSignal.aborted) onAbort()
  else clientSignal.addEventListener('abort', onAbort, { once: true })
  const connectTimeout = setTimeout(() => abort.abort(), 15_000)
  const cleanup = () => { clearTimeout(connectTimeout); clientSignal.removeEventListener('abort', onAbort) }
  try {
    const res = await proxyHA(`/api/camera_proxy_stream/${encodeURIComponent(entityId)}`, { signal: abort.signal })
    clearTimeout(connectTimeout)
    if (!res.body) { cleanup(); return new Response(null, { status: res.status }) }
    if (abort.signal.aborted) { await res.body.cancel(); cleanup(); return new Response(null, { status: 499 }) }
    if (res.ok && !res.headers.get('Content-Type')?.toLowerCase().startsWith('multipart/x-mixed-replace')) {
      await res.body.cancel(); cleanup()
      return c.json({ error: 'La videocamera non fornisce un flusso MJPEG live' }, 502)
    }
    const body = monitoredMjpegStream(res.body, abort, cleanup)
    return new Response(body, {
      status: res.status,
      headers: {
        'Content-Type': res.headers.get('Content-Type') ?? 'multipart/x-mixed-replace',
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) { cleanup(); throw error }
})

// HLS proxy — serves HA's /api/hls/* through the same origin so the browser's
// player (hls.js) avoids cross-origin/CORS blocks. Path is preserved so the
// playlist's relative segment URLs resolve back through this same route.
haRouter.get('/hls/:rest{.*}', async (c) => {
  const rest = normalizeHAHlsPath(c.req.param('rest'))
  if (!rest) {
    return c.json({ error: 'Percorso HLS non valido' }, 400)
  }
  const search = new URL(c.req.url).search
  const res = await proxyHA(`/api/hls/${rest}${search}`)
  return forwardResponse(res)
})

haRouter.get('/media', async (c) => {
  const path = normalizeHAMediaPath(c.req.query('path'))
  if (!path) {
    return c.json({ error: 'Percorso media non valido' }, 400)
  }
  const res = await proxyHA(path)
  return forwardResponse(res)
})

// Same-origin artwork proxy. Relative/same-HA images use the authenticated HA
// bridge; external artwork is HTTPS-only, DNS checked before every redirect,
// capped, timed out and restricted to inert raster formats. This lets CSP keep
// img-src 'self' without breaking RSS thumbnails or media-player cover art.
haRouter.get('/image', async (c) => {
  const source = c.req.query('url')
  const sourceEntityId = c.req.query('entity')
  const revision = c.req.query('revision')
  if (!source || source.length > 2_048) return c.json({ error: 'URL immagine non valido' }, 400)
  if (sourceEntityId !== undefined && !ENTITY_ID.test(sourceEntityId)) {
    return c.json({ error: 'Entità immagine non valida' }, 400)
  }
  if (revision !== undefined && !IMAGE_REVISION.test(revision)) {
    return c.json({ error: 'Revisione immagine non valida' }, 400)
  }

  const ha = await getHAConfig()
  if (!ha.valid || !ha.haUrl) return c.json({ error: 'URL Home Assistant non valido' }, 503)

  let internalPath: string | null = null
  if (source.startsWith('/')) {
    internalPath = normalizeHAMediaPath(source)
    if (!internalPath) return c.json({ error: 'Percorso immagine Home Assistant non valido' }, 400)
  } else {
    try {
      const sourceUrl = new URL(source)
      if (sourceUrl.origin === new URL(ha.haUrl).origin) {
        internalPath = normalizeHAMediaPath(`${sourceUrl.pathname}${sourceUrl.search}`)
        if (!internalPath) return c.json({ error: 'Percorso immagine Home Assistant non valido' }, 400)
      }
    } catch {
      return c.json({ error: 'URL immagine non valido' }, 400)
    }
  }

  if (internalPath) {
    // Con una revisione (contenuto) i byte sono condivisi fra tutti i client:
    // una cover = una fetch verso HA, indipendentemente dal numero di kiosk.
    const internalKey = revision ? imageCacheKey(`ha:${internalPath}`, revision) : null
    const hit = internalKey ? externalImageCache.get(internalKey) : null
    if (hit) {
      const body = new ArrayBuffer(hit.bytes.byteLength)
      new Uint8Array(body).set(hit.bytes)
      return imageResponse(body, hit.contentType)
    }
    const response = await proxyHA(internalPath, { headers: { Accept: 'image/jpeg,image/png,image/gif,image/webp,image/avif' } })
    const contentType = imageContentType(response)
    if (!response.ok || !contentType) {
      await response.body?.cancel().catch(() => undefined)
      return c.json({ error: 'Immagine Home Assistant non disponibile' }, 502)
    }
    const bytes = await readCapped(response, MAX_PROXY_IMAGE_BYTES)
    if (!bytes) return c.json({ error: 'Immagine Home Assistant non valida o troppo grande' }, 502)
    if (internalKey) externalImageCache.set(internalKey, { bytes, contentType })
    const body = new ArrayBuffer(bytes.byteLength)
    new Uint8Array(body).set(bytes)
    return imageResponse(body, contentType)
  }

  // Do not expose a general-purpose authenticated URL fetcher. A public cover
  // is accepted only if it is the exact entity_picture advertised by the
  // current HA snapshot; RSS thumbnails use their own opaque-key endpoint.
  if (!isKnownHAImageSource(source)) {
    // In REST-only fallback there may be no active SSE subscriber and thus no
    // server snapshot. Revalidate the exact entity_picture against HA instead
    // of either breaking artwork or turning this route into an open proxy.
    if (!sourceEntityId) return c.json({ error: 'Immagine non associata allo stato Home Assistant' }, 403)
    const stateResponse = await proxyHA(`/api/states/${encodeURIComponent(sourceEntityId)}`)
    if (!stateResponse.ok) {
      await stateResponse.body?.cancel().catch(() => undefined)
      return c.json({ error: 'Entità immagine non disponibile' }, 403)
    }
    const currentState = await stateResponse.json().catch(() => null) as { attributes?: Record<string, unknown> } | null
    if (!advertisedArtworkSources(currentState?.attributes).includes(source)) {
      return c.json({ error: 'Immagine non associata allo stato Home Assistant' }, 403)
    }
  }

  // Apple TV e altre integrazioni possono mantenere identico l'URL pur
  // cambiando i byte della cover. La revisione deriva dal delta media push:
  // tutti i kiosk la condividono, ma una nuova traccia non eredita byte stale.
  const cacheKey = imageCacheKey(source, revision)
  const cached = externalImageCache.get(cacheKey)
  if (cached) {
    const body = new ArrayBuffer(cached.bytes.byteLength)
    new Uint8Array(body).set(cached.bytes)
    return imageResponse(body, cached.contentType)
  }

  try {
    const { response, bytes } = await fetchWithLimits(
      source,
      { method: 'GET', headers: { Accept: 'image/jpeg,image/png,image/gif,image/webp,image/avif' } },
      {
        timeoutMs: 8_000,
        maxBytes: MAX_PROXY_IMAGE_BYTES,
        maxRedirects: 3,
        requirePublicHttps: true,
      },
    )
    const contentType = imageContentType(response)
    if (!response.ok || !contentType || bytes.byteLength === 0) {
      return c.json({ error: 'Immagine esterna non disponibile' }, 502)
    }
    externalImageCache.set(cacheKey, { bytes, contentType })
    const body = new ArrayBuffer(bytes.byteLength)
    new Uint8Array(body).set(bytes)
    return imageResponse(body, contentType)
  } catch (error) {
    if (error instanceof OutboundRequestError && error.reason === 'unsafe_url') {
      return c.json({ error: 'Destinazione immagine non consentita' }, 400)
    }
    if (error instanceof OutboundRequestError && error.reason === 'timeout') {
      return c.json({ error: 'L’immagine non ha risposto in tempo' }, 504)
    }
    return c.json({ error: 'Immagine esterna non disponibile' }, 502)
  }
})

export const haImageInternals = { imageCacheKey, validRevision: (value: string) => IMAGE_REVISION.test(value) }

// Timeline di casa: logbook HA filtrato server-side alle classi significative
// (presenze, allarme, serrature, automazioni) — il resto è rumore per il muro.
const LOGBOOK_DOMAINS = new Set(['person', 'alarm_control_panel', 'lock', 'automation'])

haRouter.get('/logbook', async (c) => {
  const { haToken } = await getHAConfig()
  if (!haToken) return c.json({ error: 'Home Assistant token missing' }, 400)

  const hoursParam = Number(c.req.query('hours') ?? '24')
  const hours = Number.isFinite(hoursParam) ? Math.min(Math.max(hoursParam, 1), 72) : 24
  const start = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString()

  try {
    const res = await fetch(`${await getHABaseUrl()}/api/logbook/${start}`, {
      headers: { Authorization: `Bearer ${haToken}` },
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) return c.json({ error: `Home Assistant logbook returned ${res.status}` }, 502)
    const parsed = await res.json() as unknown
    if (!Array.isArray(parsed)) return c.json({ error: 'Risposta logbook non valida' }, 502)
    const body = parsed as { entity_id?: string; name?: string; state?: string; when?: string; message?: string }[]
    const filtered = body
      .filter((item) => item.entity_id && LOGBOOK_DOMAINS.has(item.entity_id.split('.')[0]))
      .slice(-200)
    return c.json(filtered)
  } catch {
    return c.json({
      error: 'Logbook Home Assistant non raggiungibile',
    }, 502)
  }
})

haRouter.get('/history/:entityId', async (c) => {
  const { haToken } = await getHAConfig()
  const entityId = c.req.param('entityId')
  if (!ENTITY_ID.test(entityId)) return c.json({ error: 'Entità non valida' }, 400)
  const hoursParam = Number(c.req.query('hours') ?? '1')
  const hours = Number.isFinite(hoursParam) ? Math.min(Math.max(hoursParam, 1), 168) : 1

  if (!haToken) {
    return c.json({ error: 'Home Assistant token missing' }, 400)
  }

  const start = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString()
  const url = new URL(`${await getHABaseUrl()}/api/history/period/${start}`)
  url.searchParams.set('filter_entity_id', entityId)
  url.searchParams.set('minimal_response', 'true')

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${haToken}` },
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) {
      return c.json({ error: `Home Assistant history returned ${res.status}` }, 502)
    }
    const body = await res.json() as unknown[][]
    return c.json(body[0] ?? [])
  } catch {
    return c.json({
      error: 'Cronologia Home Assistant non raggiungibile',
    }, 502)
  }
})
