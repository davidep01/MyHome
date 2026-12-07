/** Intestazione di giorno per le liste cronologiche: «Oggi», «Ieri» o data estesa (es. «lun 5 dic»). */
export function dayLabel(whenMs: number, nowMs: number): string {
  const startOf = (ms: number) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d }
  const diff = Math.round((startOf(nowMs).getTime() - startOf(whenMs).getTime()) / 86_400_000)
  if (diff <= 0) return 'Oggi'
  if (diff === 1) return 'Ieri'
  return new Date(whenMs).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' })
}
