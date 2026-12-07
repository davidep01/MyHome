/**
 * Etichetta visibile delle card che si PALESANO (K13): dice perché la card è
 * comparsa. Il preferito/configurato non ha etichetta (restituisce null).
 * Legge il campo strutturato `HeroSlot.surfaced`, mai il testo del motivo.
 */
export function agoLabel(changedMs: number | undefined, nowMs: number): string {
  if (!changedMs || !Number.isFinite(changedMs)) return 'da poco'
  const min = Math.floor(Math.max(0, nowMs - changedMs) / 60_000)
  if (min < 1) return 'ora'
  if (min < 60) return `${min} min fa`
  return `${Math.floor(min / 60)} h fa`
}

export function surfacedLabel(surfaced: 'on' | 'changed' | undefined, entityId: string | undefined, lastChanged: string | undefined, nowMs: number): string | null {
  if (!surfaced) return null
  const ago = agoLabel(lastChanged ? Date.parse(lastChanged) : undefined, nowMs)
  const domain = entityId?.split('.')[0]
  if (surfaced === 'changed') return `Cambiato ${ago}`
  if (domain === 'cover' || domain === 'lock' || domain === 'binary_sensor' || domain === 'valve') return `Aperta ${ago}`
  return `${domain === 'light' ? 'Accesa' : 'Acceso'} ${ago}`
}
