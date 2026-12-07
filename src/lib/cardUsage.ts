/**
 * Uso delle card: la home impara cosa tocchi davvero.
 *
 * Ogni tocco (comando o apertura del dettaglio) vale 1 punto che decade con
 * un'emivita di 7 giorni: le abitudini recenti contano più di quelle vecchie,
 * e una card dimenticata scivola indietro da sola senza bisogno di "reset".
 * Il punteggio è uno solo per entità — `{ score, at }` — quindi il costo è
 * costante a prescindere da quante volte la tocchi.
 *
 * Conservato per tablet (`localStorage`): ogni tablet impara le abitudini di
 * chi gli sta davanti. Se lo storage non c'è, la home funziona uguale e
 * semplicemente non impara.
 */

export interface UsageEntry {
  score: number
  /** Epoch ms dell'ultimo tocco. */
  at: number
  /**
   * 24 contatori orari (ora locale 0–23), decaduti con la stessa emivita del
   * punteggio e riferiti all'istante `at`. Opzionale: i dati salvati prima
   * della v2.2.130 non li hanno e restano validi.
   */
  hours?: number[]
}

export type UsageMap = Record<string, UsageEntry>

const STORAGE_KEY = 'myhome.cardUsage'
const HALF_LIFE_MS = 7 * 24 * 60 * 60 * 1000
const MAX_ENTRIES = 300

/** Punteggio di un'entità all'istante `nowMs`, già decaduto. */
export function usageScore(entry: UsageEntry | undefined, nowMs: number): number {
  if (!entry || !(entry.score > 0)) return 0
  const age = Math.max(0, nowMs - entry.at)
  return entry.score * Math.pow(0.5, age / HALF_LIFE_MS)
}

function validHours(hours: unknown): hours is number[] {
  return Array.isArray(hours) && hours.length === 24 && hours.every((v) => Number.isFinite(v) && v >= 0)
}

/** Contatori orari già decaduti all'istante `nowMs` (24 zeri se mancano). */
export function hourlyUsage(entry: UsageEntry | undefined, nowMs: number): number[] {
  if (!entry || !validHours(entry.hours)) return new Array<number>(24).fill(0)
  const factor = Math.pow(0.5, Math.max(0, nowMs - entry.at) / HALF_LIFE_MS)
  return entry.hours.map((v) => v * factor)
}

/** Un tocco in più: decade il vecchio punteggio e aggiunge 1. Puro. */
export function recordUsage(map: UsageMap, entityId: string, nowMs: number): UsageMap {
  const hours = hourlyUsage(map[entityId], nowMs)
  hours[new Date(nowMs).getHours()] += 1
  const next: UsageMap = { ...map, [entityId]: { score: usageScore(map[entityId], nowMs) + 1, at: nowMs, hours } }
  const ids = Object.keys(next)
  if (ids.length <= MAX_ENTRIES) return next
  // Oltre il tetto si dimenticano le entità meno usate.
  ids.sort((a, b) => usageScore(next[a], nowMs) - usageScore(next[b], nowMs))
  for (const id of ids.slice(0, ids.length - MAX_ENTRIES)) delete next[id]
  return next
}

function isUsageMap(value: unknown): value is UsageMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return Object.values(value).every((entry) => entry && typeof entry === 'object'
    && Number.isFinite((entry as UsageEntry).score) && Number.isFinite((entry as UsageEntry).at))
}

/** Evidenza minima (tocchi decaduti nella fascia) sotto cui «di solito a quest'ora» non propone nulla. */
export const USUAL_MIN_EVIDENCE = 3
/** Quota minima dell'uso totale che deve cadere nella fascia oraria corrente (±1 ora). */
export const USUAL_MIN_SHARE = 0.4

export interface UsualSuggestion {
  entityId: string
  /** Tocchi decaduti nella fascia (ora corrente + ½ per le due adiacenti). */
  evidence: number
  /** Quota dell'uso totale che cade in questa fascia, 0–1. */
  share: number
}

/**
 * Entità che di solito si toccano a quest'ora, dalla più probabile. Puro: ora
 * locale di `nowMs`, nessuno storage. La soglia di evidenza evita di suggerire rumore.
 */
export function usualNow(
  entries: UsageMap,
  nowMs: number,
  opts: { minEvidence?: number; minShare?: number; limit?: number } = {},
): UsualSuggestion[] {
  const minEvidence = opts.minEvidence ?? USUAL_MIN_EVIDENCE
  const minShare = opts.minShare ?? USUAL_MIN_SHARE
  const hour = new Date(nowMs).getHours()
  const out: UsualSuggestion[] = []
  for (const [entityId, entry] of Object.entries(entries)) {
    if (!validHours(entry?.hours)) continue
    const hours = hourlyUsage(entry, nowMs)
    const total = hours.reduce((sum, v) => sum + v, 0)
    if (!(total > 0)) continue
    const evidence = hours[hour] + 0.5 * (hours[(hour + 23) % 24] + hours[(hour + 1) % 24])
    const share = evidence / total
    if (evidence >= minEvidence && share >= minShare) out.push({ entityId, evidence, share })
  }
  out.sort((a, b) => b.evidence - a.evidence || a.entityId.localeCompare(b.entityId))
  return opts.limit ? out.slice(0, opts.limit) : out
}

let memory: UsageMap | null = null
let lastInteractionAt = 0

export function readUsage(): UsageMap {
  if (memory) return memory
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    memory = isUsageMap(parsed) ? parsed : {}
  } catch {
    memory = {}
  }
  return memory
}

/** Registra un tocco su una card. Chiamato dalle card stesse, mai in anteprima. */
export function noteCardUsage(entityId: string, nowMs = Date.now()): void {
  lastInteractionAt = nowMs
  memory = recordUsage(readUsage(), entityId, nowMs)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(memory))
  } catch {
    // Storage pieno o bloccato: si impara solo per questa sessione.
  }
}

/** Ultimo tocco su una card qualsiasi: la home non si riordina mentre la usi. */
export function lastCardInteractionAt(): number {
  return lastInteractionAt
}
