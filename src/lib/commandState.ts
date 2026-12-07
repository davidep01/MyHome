/**
 * Ciclo di vita di un comando verso Home Assistant — logica PURA (nessun I/O,
 * nessun timer: l'orchestrazione sta in src/store/commands.ts).
 *
 *   idle ──begin──▶ sent ──(stato reale coerente)──▶ confirmed ──(1,5 s)──▶ idle
 *                     │
 *                     └──(errore HTTP | 10 s dall'ack senza conferma)──▶ failed ──(6 s)──▶ idle
 *
 * `sent` = richiesta partita; `acked` diventa true quando il proxy backend
 * risponde 2xx (= «ricevuto»). La conferma arriva solo dallo stato REALE
 * (stream SSE/poll): l'ottimismo non tocca `last_updated`, quindi non conta.
 */
import type { HassEntity } from 'home-assistant-js-websocket'

export type CommandPhase = 'idle' | 'sent' | 'confirmed' | 'failed'

export const CONFIRM_TIMEOUT_MS = 10_000
export const CONFIRMED_HOLD_MS = 1_500
export const FAILED_HOLD_MS = 6_000
export const NO_RESPONSE_MESSAGE = 'Nessuna risposta dal dispositivo'

export interface CommandRecord {
  phase: Exclude<CommandPhase, 'idle'>
  /** Istante dell'ultima transizione di fase. */
  since: number
  error?: string
  /** Chiave di dedup (entità+servizio+dati). */
  key: string
  /** Stato atteso dopo il comando, se deducibile dal servizio. */
  expected: string[] | null
  /** `last_updated` reale al momento dell'invio. */
  baselineUpdated: string | undefined
  acked: boolean
  ackedAt?: number
}

export interface CommandView {
  phase: CommandPhase
  since: number
  error?: string
}

export const IDLE_VIEW: CommandView = { phase: 'idle', since: 0 }

/** Chiave stabile (ordine delle chiavi irrilevante) per riconoscere richieste identiche. */
export function commandKey(domain: string, service: string, data?: Record<string, unknown>): string {
  return `${domain}.${service}|${stableStringify(data ?? {})}`
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>
    return `{${Object.keys(obj).sort().map(k => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/** Entità bersaglio di una chiamata servizio (`entity_id` stringa, lista o CSV). */
export function targetEntityIds(data?: Record<string, unknown>): string[] {
  const raw = data?.entity_id
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : []
  return [...new Set(list.filter((v): v is string => typeof v === 'string').map(v => v.trim()).filter(Boolean))]
}

const EXPECTED: Record<string, string[]> = {
  turn_on: ['on'], turn_off: ['off'],
  lock: ['locked', 'locking'], unlock: ['unlocked', 'unlocking', 'open', 'opening'],
  open_cover: ['open', 'opening'], close_cover: ['closed', 'closing'],
  media_play: ['playing'], media_pause: ['paused'], media_stop: ['idle', 'off', 'paused'],
  alarm_disarm: ['disarmed'],
  start: ['cleaning'], pause: ['paused'], return_to_base: ['returning', 'docked'],
}

/** Stato atteso per un servizio; `null` = qualunque aggiornamento reale conferma (toggle, set_*). */
export function expectedStatesFor(service: string): string[] | null {
  return EXPECTED[service] ?? null
}

export function beginCommand(now: number, key: string, expected: string[] | null, baseline: HassEntity | undefined): CommandRecord {
  return { phase: 'sent', since: now, key, expected, baselineUpdated: baseline?.last_updated, acked: false }
}

export function ackCommand(rec: CommandRecord, now: number): CommandRecord {
  return rec.phase === 'sent' && !rec.acked ? { ...rec, acked: true, ackedAt: now } : rec
}

export function failCommand(rec: CommandRecord, now: number, error: string): CommandRecord {
  return { ...rec, phase: 'failed', since: now, error }
}

function confirm(rec: CommandRecord, now: number): CommandRecord {
  return { ...rec, phase: 'confirmed', since: now, error: undefined }
}

/** Nuovo stato reale dell'entità osservato mentre il comando è `sent`. */
export function observeEntity(rec: CommandRecord, entity: HassEntity | undefined, now: number): CommandRecord {
  if (rec.phase !== 'sent' || !entity) return rec
  if (entity.state === 'unavailable') return failCommand(rec, now, 'Dispositivo non disponibile')
  if (entity.last_updated === rec.baselineUpdated) return rec // ancora ottimismo/stato vecchio
  if (rec.expected && !rec.expected.includes(entity.state)) return rec // aggiornamento non pertinente
  return confirm(rec, now)
}

/** Avanzamento temporale: timeout di conferma e rientro a idle. `null` = record da eliminare. */
export function tickCommand(rec: CommandRecord, entity: HassEntity | undefined, now: number): CommandRecord | null {
  if (rec.phase === 'confirmed') return now - rec.since >= CONFIRMED_HOLD_MS ? null : rec
  if (rec.phase === 'failed') return now - rec.since >= FAILED_HOLD_MS ? null : rec
  if (!rec.acked || rec.ackedAt === undefined || now - rec.ackedAt < CONFIRM_TIMEOUT_MS) return rec
  // Già nello stato voluto: HA non emette un cambiamento, ma il comando è riuscito.
  if (entity && rec.expected?.includes(entity.state)) return confirm(rec, now)
  return failCommand(rec, now, NO_RESPONSE_MESSAGE)
}

export function toView(rec: CommandRecord | undefined): CommandView {
  return rec ? { phase: rec.phase, since: rec.since, ...(rec.error ? { error: rec.error } : {}) } : IDLE_VIEW
}
