import { listKioskDevices, type KioskDeviceStatus } from './kiosk-fleet.js'

/**
 * Stato dell'app Apple TV per la regia e per Home Assistant (§ tvOS).
 *
 * Due fonti, nessuna nuova infrastruttura:
 * - l'app stessa, che manda l'heartbeat della flotta kiosk con versione,
 *   build e scadenza della firma lette dal proprio profilo di provisioning;
 * - tvsign (add-on sul Raspberry), interrogato solo sui suoi endpoint
 *   pubblici e documentati: `/api/livez` (versione, sempre 200 se vivo) e
 *   `/api/health` (200 tutto bene, 503 con il NUMERO di problemi; i dettagli
 *   richiederebbero la sessione admin di tvsign e qui non servono).
 */

export interface TvsignStatus {
  configured: boolean
  reachable: boolean
  /** true = `/api/health` 200: nessuna app scaduta o in errore vicino alla scadenza, sessione Apple valida. */
  ok: boolean | null
  problems: number | null
  version: string | null
  checkedAt: string | null
  error?: string
}

export interface TvosDeviceView {
  deviceId: string
  name?: string
  online: boolean
  lastSeenAt: string
  appVersion?: string
  appBuild?: string
  osVersion?: string
  model?: string
  connection?: 'stream' | 'poll'
  signatureExpiresAt?: string
  /** Emissione del profilo installato: l'ultimo rinnovo (o deploy) andato davvero a buon fine. */
  signedAt?: string
  /** Ore alla scadenza della firma (negative = già scaduta), arrotondate a 0,1. */
  hoursToExpiry: number | null
}

export interface TvosStatus {
  generatedAt: string
  /** Dispositivo Apple TV visto più di recente, o null se non ne è mai comparso uno. */
  appleTv: TvosDeviceView | null
  devices: TvosDeviceView[]
  tvsign: TvsignStatus
}

export function tvosDeviceView(device: KioskDeviceStatus, now = Date.now()): TvosDeviceView {
  const expiry = device.signatureExpiresAt ? Date.parse(device.signatureExpiresAt) : NaN
  return {
    deviceId: device.deviceId,
    ...(device.name ? { name: device.name } : {}),
    online: device.online,
    lastSeenAt: device.lastSeenAt,
    ...(device.appVersion ? { appVersion: device.appVersion } : {}),
    ...(device.appBuild ? { appBuild: device.appBuild } : {}),
    ...(device.osVersion ? { osVersion: device.osVersion } : {}),
    ...(device.model ? { model: device.model } : {}),
    ...(device.connection ? { connection: device.connection } : {}),
    ...(device.signatureExpiresAt ? { signatureExpiresAt: device.signatureExpiresAt } : {}),
    ...(device.signedAt ? { signedAt: device.signedAt } : {}),
    hoursToExpiry: Number.isFinite(expiry) ? Math.round((expiry - now) / 360_000) / 10 : null,
  }
}

/** Indirizzo di tvsign: `MYHOME_TVSIGN_URL` (l'add-on lo imposta dalle sue opzioni). Vuoto = non configurato. */
export function tvsignBaseUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = env.MYHOME_TVSIGN_URL?.trim()
  if (!raw) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (url.username || url.password) return null
    return url.origin
  } catch {
    return null
  }
}

const PROBE_TTL_MS = 30_000
const PROBE_TIMEOUT_MS = 4_000
let cached: { at: number; base: string; status: TvsignStatus } | null = null

type Fetcher = (url: string, init: RequestInit) => Promise<Response>

/** Interroga tvsign (cache 30s: Home Assistant e la regia possono chiedere spesso). */
export async function probeTvsign(
  base = tvsignBaseUrl(),
  now = Date.now(),
  fetcher: Fetcher = fetch,
): Promise<TvsignStatus> {
  if (!base) return { configured: false, reachable: false, ok: null, problems: null, version: null, checkedAt: null }
  if (cached && cached.base === base && now - cached.at < PROBE_TTL_MS) return cached.status
  const get = (path: string) => fetcher(`${base}${path}`, {
    signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    headers: { Accept: 'application/json' },
    redirect: 'manual',
  })
  let status: TvsignStatus
  try {
    const live = await get('/api/livez')
    const liveBody = live.ok ? await live.json().catch(() => null) as { version?: unknown } | null : null
    const health = await get('/api/health')
    const body = await health.json().catch(() => null) as { ok?: unknown; count?: unknown } | null
    status = {
      configured: true,
      reachable: live.ok,
      ok: health.status === 200 ? true : health.status === 503 ? false : null,
      problems: typeof body?.count === 'number' ? body.count : null,
      version: typeof liveBody?.version === 'string' ? liveBody.version.slice(0, 32) : null,
      checkedAt: new Date(now).toISOString(),
      ...(health.status !== 200 && health.status !== 503 ? { error: `HTTP ${health.status}` } : {}),
    }
  } catch (error) {
    status = {
      configured: true,
      reachable: false,
      ok: null,
      problems: null,
      version: null,
      checkedAt: new Date(now).toISOString(),
      error: error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'non raggiungibile',
    }
  }
  cached = { at: now, base, status }
  return status
}

export function resetTvsignProbe(): void {
  cached = null
}

export async function tvosStatus(now = Date.now(), probe: () => Promise<TvsignStatus> = () => probeTvsign()): Promise<TvosStatus> {
  const devices = listKioskDevices(now)
    .filter((device) => device.platform === 'tvos')
    .map((device) => tvosDeviceView(device, now))
  return {
    generatedAt: new Date(now).toISOString(),
    appleTv: devices[0] ?? null,
    devices,
    tvsign: await probe(),
  }
}
