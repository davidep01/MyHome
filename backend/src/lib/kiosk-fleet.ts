import { randomUUID } from 'node:crypto'
/**
 * Registro della flotta kiosk (§4.5): ogni tablet manda un heartbeat periodico
 * con il proprio stato (batteria, schermo, luminosità, pagina); la regia lo
 * legge da /api/kiosk/devices. Lo stato vivo resta in memoria; l'IDENTITÀ dei
 * tablet conosciuti (id, nome, ultimo contatto) viene invece ricordata da
 * `kiosk-fleet-store.ts`. Prima si dava per scontato che un tablet tornasse
 * entro 60s dal riavvio: il 2026-11-27 non è tornato per 30 ore e la regia
 * mostrava un elenco vuoto, indistinguibile da "nessun tablet".
 */

export interface KioskHeartbeat {
  deviceId: string
  name?: string
  battery?: number
  charging?: boolean
  screenOn?: boolean
  brightness?: number
  screensaver?: boolean
  page?: string
  memoryMb?: number
  fully?: 'available' | 'unavailable' | 'blocked'
  nativeAudio?: boolean
  audioChannel?: 'initializing' | 'ready' | 'needs-interaction' | 'error'
  audioPlaying?: boolean
  /** Piattaforma del client: kiosk web (Fully/browser) o app nativa Apple TV. */
  platform?: KioskPlatform
  /** App nativa: versione marketing e numero di build (CFBundleShortVersionString / CFBundleVersion). */
  appVersion?: string
  appBuild?: string
  /** Sistema operativo e modello del dispositivo (es. "tvOS 27.2.1", "AppleTV14,1"). */
  osVersion?: string
  model?: string
  /**
   * App Apple TV firmata con un Apple ID gratuito: scadenza del profilo di
   * provisioning letta dall'app stessa (ISO). È ciò che tvsign deve rinnovare
   * prima che l'app smetta di aprirsi.
   */
  signatureExpiresAt?: string
  /** Quando quel profilo è stato emesso (CreationDate): l'ultima firma, cioè l'ultimo rinnovo o deploy. */
  signedAt?: string
  /** Canale dati in uso sul client ('stream' SSE o 'poll' di ripiego). */
  connection?: 'stream' | 'poll'
}

export const KIOSK_PLATFORMS = ['web', 'tvos'] as const
export type KioskPlatform = typeof KIOSK_PLATFORMS[number]

/**
 * Esito dell'ultimo comando remoto. Serve perché l'invio è un broadcast SSE:
 * il server sa di averlo trasmesso, non che qualcuno l'abbia eseguito. Senza
 * questo la regia dichiarava "Comando inviato" anche quando sul tablet non
 * poteva succedere nulla.
 */
export interface KioskCommandResult {
  commandId: string
  status: 'pending' | 'accepted' | 'completed' | 'failed'
  command: string
  ok: boolean
  /** Perché non è stato eseguito ('no-bridge' | 'unsupported'). */
  reason?: string
  at: string
}

export interface KioskDeviceStatus extends KioskHeartbeat {
  lastSeenAt: string
  online: boolean
  lastCommand?: KioskCommandResult
}

export const KIOSK_ONLINE_WINDOW_MS = 150_000
const MAX_DEVICES = 20
export const DEVICE_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,79}$/i

interface StoredDevice extends KioskHeartbeat {
  lastSeen: number
  lastCommand?: KioskCommandResult
}

const devices = new Map<string, StoredDevice>()
const pendingCommands = new Map<string, { command: string; targets: Set<string>; expires: number }>()

export function issueKioskCommand(input: KioskCommand, now = Date.now()): string | null {
  for (const [id, item] of pendingCommands) if (item.expires <= now) pendingCommands.delete(id)
  const targets = input.target === 'all' ? [...devices.keys()] : devices.has(input.target) ? [input.target] : []
  if (!targets.length || pendingCommands.size >= 100) return null
  const commandId = randomUUID()
  pendingCommands.set(commandId, { command: input.command, targets: new Set(targets), expires: now + 90_000 })
  for (const target of targets) devices.get(target)!.lastCommand = {
    commandId, command: input.command, status: 'pending', ok: false, at: new Date(now).toISOString(),
  }
  return commandId
}

export function recordKioskHeartbeat(heartbeat: KioskHeartbeat, now = Date.now()): boolean {
  if (!DEVICE_ID_PATTERN.test(heartbeat.deviceId)) return false
  if (!devices.has(heartbeat.deviceId) && devices.size >= MAX_DEVICES) {
    // Fa spazio scartando il dispositivo più stantio: una flotta domestica
    // reale non arriva mai a 20, ma un client difettoso non deve saturare.
    let stalest: string | null = null
    let stalestSeen = Infinity
    for (const [id, device] of devices) {
      if (device.lastSeen < stalestSeen) { stalest = id; stalestSeen = device.lastSeen }
    }
    if (stalest) devices.delete(stalest)
  }
  // L'heartbeat non deve cancellare l'esito dell'ultimo comando.
  const previous = devices.get(heartbeat.deviceId)
  devices.set(heartbeat.deviceId, { ...heartbeat, lastSeen: now, lastCommand: previous?.lastCommand })
  return true
}

/** Riscontro dal tablet: eseguito, oppure perché no. */
export function recordKioskCommandResult(
  deviceId: string,
  result: { commandId: string; command: string; ok: boolean; reason?: string; status?: 'accepted' | 'completed' },
  now = Date.now(),
): boolean {
  const device = devices.get(deviceId)
  const pending = pendingCommands.get(result.commandId)
  if (!device || !pending || pending.expires <= now || pending.command !== result.command
    || !pending.targets.has(deviceId) || device.lastCommand?.commandId !== result.commandId) return false
  if (device.lastCommand.status === 'completed' || device.lastCommand.status === 'failed') return false
  device.lastCommand = {
    commandId: result.commandId,
    status: result.ok ? result.status ?? 'completed' : 'failed',
    command: result.command.slice(0, 40),
    ok: result.ok,
    ...(result.reason ? { reason: result.reason.slice(0, 40) } : {}),
    at: new Date(now).toISOString(),
  }
  return true
}

export function listKioskDevices(now = Date.now()): KioskDeviceStatus[] {
  return [...devices.values()]
    .sort((a, b) => b.lastSeen - a.lastSeen)
    .map(({ lastSeen, ...device }) => ({
      ...device,
      lastSeenAt: new Date(lastSeen).toISOString(),
      online: now - lastSeen < KIOSK_ONLINE_WINDOW_MS,
    }))
}

/**
 * Ciò che sopravvive a un riavvio: chi è il dispositivo, quando l'abbiamo
 * sentito e — per l'Apple TV — quale build aveva e quando scade la sua firma.
 * Quest'ultima va ricordata proprio quando l'app smette di rispondere: un'app
 * scaduta non manda più heartbeat, e "scaduta il …" è la diagnosi.
 */
export interface PersistedKioskDevice {
  deviceId: string
  name?: string
  lastSeen: number
  platform?: KioskPlatform
  appVersion?: string
  appBuild?: string
  signatureExpiresAt?: string
  signedAt?: string
}

/** Un tablet sparito da più di 30 giorni non è "offline": è stato dismesso. */
export const KIOSK_FORGET_AFTER_MS = 30 * 24 * 60 * 60_000

export function persistableKioskFleet(): PersistedKioskDevice[] {
  return [...devices.values()].map(({ deviceId, name, lastSeen, platform, appVersion, appBuild, signatureExpiresAt, signedAt }) => ({
    deviceId,
    ...(name ? { name } : {}),
    lastSeen,
    ...(platform ? { platform } : {}),
    ...(appVersion ? { appVersion } : {}),
    ...(appBuild ? { appBuild } : {}),
    ...(signatureExpiresAt ? { signatureExpiresAt } : {}),
    ...(signedAt ? { signedAt } : {}),
  }))
}

/**
 * Ricarica i tablet conosciuti dopo un riavvio. Non sovrascrive un tablet che
 * ha già mandato un heartbeat in questa vita del servizio; scarta voci
 * malformate, future o più vecchie di {@link KIOSK_FORGET_AFTER_MS}.
 */
export function restoreKioskFleet(entries: unknown, now = Date.now()): number {
  if (!Array.isArray(entries)) return 0
  let restored = 0
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue
    const { deviceId, name, lastSeen, platform, appVersion, appBuild, signatureExpiresAt, signedAt } = entry as Record<string, unknown>
    if (typeof deviceId !== 'string' || !DEVICE_ID_PATTERN.test(deviceId) || devices.has(deviceId)) continue
    if (typeof lastSeen !== 'number' || !Number.isFinite(lastSeen) || lastSeen > now || now - lastSeen > KIOSK_FORGET_AFTER_MS) continue
    if (devices.size >= MAX_DEVICES) break
    devices.set(deviceId, {
      deviceId,
      ...(typeof name === 'string' && name.trim() ? { name: name.trim().slice(0, 60) } : {}),
      lastSeen,
      ...(platform === 'web' || platform === 'tvos' ? { platform } : {}),
      ...(isVersionLabel(appVersion) ? { appVersion } : {}),
      ...(isVersionLabel(appBuild) ? { appBuild } : {}),
      ...(parseSignatureExpiry(signatureExpiresAt, now) ? { signatureExpiresAt: parseSignatureExpiry(signatureExpiresAt, now) } : {}),
      ...(parseSignedAt(signedAt, now) ? { signedAt: parseSignedAt(signedAt, now) } : {}),
    })
    restored += 1
  }
  return restored
}

/** Versione o build di un'app: cifre, punti, trattini e lettere, al massimo 32 caratteri. */
export function isVersionLabel(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9A-Za-z][0-9A-Za-z.+-]{0,31}$/.test(value)
}

/**
 * Scadenza della firma riportata dall'app: data ISO plausibile (non oltre un
 * anno nel futuro, non più vecchia di 30 giorni). Normalizzata in ISO UTC.
 */
export function parseSignatureExpiry(value: unknown, now = Date.now()): string | undefined {
  if (typeof value !== 'string' || value.length > 40) return undefined
  const at = Date.parse(value)
  if (!Number.isFinite(at) || at > now + 400 * 24 * 60 * 60_000 || at < now - KIOSK_FORGET_AFTER_MS) return undefined
  return new Date(at).toISOString()
}

/**
 * Data di emissione del profilo riportata dall'app: nel passato (tolleranza di
 * un'ora per gli orologi), non più vecchia di 30 giorni. Normalizzata in ISO UTC.
 */
export function parseSignedAt(value: unknown, now = Date.now()): string | undefined {
  if (typeof value !== 'string' || value.length > 40) return undefined
  const at = Date.parse(value)
  if (!Number.isFinite(at) || at > now + 60 * 60_000 || at < now - KIOSK_FORGET_AFTER_MS) return undefined
  return new Date(at).toISOString()
}

export function resetKioskFleet(): void {
  devices.clear()
  pendingCommands.clear()
}

// ── Comandi remoti (§4.5/§12) ────────────────────────────────────────────────

export const KIOSK_COMMANDS = ['reload', 'screenOn', 'screenOff', 'brightness', 'say', 'screensaverStart', 'screensaverStop', 'audioTest', 'restart'] as const
export type KioskCommandName = typeof KIOSK_COMMANDS[number]

export interface KioskCommand {
  target: string
  command: KioskCommandName
  value?: number | string
}

/** Valida e normalizza un comando dalla regia; null se malformato. */
export function parseKioskCommand(input: unknown): KioskCommand | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const record = input as Record<string, unknown>
  if (!Object.keys(record).every((key) => ['target', 'command', 'value'].includes(key))) return null
  const target = record.target
  const command = record.command
  if (typeof target !== 'string' || (target !== 'all' && !DEVICE_ID_PATTERN.test(target))) return null
  if (typeof command !== 'string' || !(KIOSK_COMMANDS as readonly string[]).includes(command)) return null

  if (command === 'brightness') {
    const value = record.value
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 255) return null
    return { target, command, value }
  }
  if (command === 'say') {
    const value = record.value
    if (typeof value !== 'string') return null
    const text = value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim()
    if (!text || text.length > 200) return null
    return { target, command, value: text }
  }
  if (record.value !== undefined) return null
  return { target, command: command as KioskCommandName }
}

/** Il tablet si è collegato (heartbeat) di recente: id noto alla flotta e visto negli ultimi 30 giorni. */
export function isKnownKioskDevice(deviceId: string, now = Date.now()): boolean {
  const device = devices.get(deviceId)
  return Boolean(device) && now - (device as StoredDevice).lastSeen <= KIOSK_FORGET_AFTER_MS
}
