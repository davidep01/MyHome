/** Finestra scorrevole per chiave (es. deviceId): `limit` richieste ogni `windowMs`. */
export function createRateWindow(limit: number, windowMs: number) {
  const hits = new Map<string, number[]>()
  return {
    /** `null` se consentita (e conteggiata), altrimenti i secondi di attesa. */
    take(key: string, now = Date.now()): number | null {
      if (hits.size > 1_000) for (const [k, list] of hits) if (list.every((t) => now - t >= windowMs)) hits.delete(k)
      const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
      if (recent.length >= limit) {
        hits.set(key, recent)
        return Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000))
      }
      recent.push(now)
      hits.set(key, recent)
      return null
    },
    reset(): void { hits.clear() },
  }
}
