/**
 * In `dim` i quadranti si aggiornano al massimo una volta al minuto (ADR §1.2).
 * `startMinuteRefresh` applica subito il valore corrente, poi uno per intervallo.
 */
export const DIM_REFRESH_MS = 60_000

export function startMinuteRefresh<T>(read: () => T, apply: (value: T) => void, intervalMs = DIM_REFRESH_MS): () => void {
  const first = setTimeout(() => apply(read()), 0)
  const timer = setInterval(() => apply(read()), intervalMs)
  return () => { clearTimeout(first); clearInterval(timer) }
}
