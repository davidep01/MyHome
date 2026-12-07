/**
 * Cache degli snapshot camera con coalescenza (§ camere e media).
 *
 * Più client (kiosk, desktop, Apple TV) e più riquadri chiedono lo stesso
 * fotogramma: HA — e con lui le camere a batteria tipo Ring — riceve al più
 * UNA richiesta per entità ogni `ttlMs`, e le richieste concorrenti condividono
 * la stessa fetch in corso. Gli errori non si memorizzano; se HA fallisce si
 * serve l'ultimo fotogramma noto (con il suo vero `at`) per un tempo limitato.
 */

export interface SnapshotFetchResult {
  ok: boolean
  status: number
  bytes?: Uint8Array
  contentType?: string
}

export interface SnapshotEntry {
  bytes: Uint8Array
  contentType: string
  /** Istante (ms epoch) in cui il fotogramma è stato letto da HA. */
  at: number
}

export type SnapshotOutcome = { ok: true; entry: SnapshotEntry } | { ok: false; status: number }

export interface SnapshotCacheOptions {
  ttlMs?: number
  /** Per quanto un fotogramma scaduto può sostituire un errore di HA. */
  staleMs?: number
  maxEntries?: number
  now?: () => number
}

export const SNAPSHOT_TTL_MS = 10_000
export const SNAPSHOT_STALE_MS = 60_000
export const SNAPSHOT_MAX_BYTES = 5 * 1_024 * 1_024

export class CameraSnapshotCache {
  private readonly entries = new Map<string, SnapshotEntry>()
  private readonly inflight = new Map<string, Promise<SnapshotOutcome>>()
  private readonly ttlMs: number
  private readonly staleMs: number
  private readonly maxEntries: number
  private readonly now: () => number

  constructor(options: SnapshotCacheOptions = {}) {
    this.ttlMs = options.ttlMs ?? SNAPSHOT_TTL_MS
    this.staleMs = options.staleMs ?? SNAPSHOT_STALE_MS
    this.maxEntries = options.maxEntries ?? 32
    this.now = options.now ?? Date.now
  }

  get(entityId: string, fetcher: () => Promise<SnapshotFetchResult>): Promise<SnapshotOutcome> {
    const cached = this.entries.get(entityId)
    if (cached && this.now() - cached.at < this.ttlMs) return Promise.resolve({ ok: true, entry: cached })
    const running = this.inflight.get(entityId)
    if (running) return running
    const task = this.load(entityId, fetcher).finally(() => this.inflight.delete(entityId))
    this.inflight.set(entityId, task)
    return task
  }

  private async load(entityId: string, fetcher: () => Promise<SnapshotFetchResult>): Promise<SnapshotOutcome> {
    let result: SnapshotFetchResult
    try {
      result = await fetcher()
    } catch {
      result = { ok: false, status: 502 }
    }
    if (result.ok && result.bytes && result.bytes.byteLength > 0 && result.bytes.byteLength <= SNAPSHOT_MAX_BYTES && result.contentType) {
      const entry: SnapshotEntry = { bytes: result.bytes, contentType: result.contentType, at: this.now() }
      this.entries.delete(entityId)
      this.entries.set(entityId, entry)
      while (this.entries.size > this.maxEntries) {
        const oldest = this.entries.keys().next().value
        if (oldest === undefined) break
        this.entries.delete(oldest)
      }
      return { ok: true, entry }
    }
    const stale = this.entries.get(entityId)
    if (stale && this.now() - stale.at < this.staleMs) return { ok: true, entry: stale }
    this.entries.delete(entityId)
    return { ok: false, status: result.ok ? 502 : result.status || 502 }
  }

  clear(): void {
    this.entries.clear()
  }
}
