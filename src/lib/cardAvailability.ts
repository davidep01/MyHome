import type { EntityCardModel } from './entityCard'

/**
 * Testo dello stato di disponibilità di una card — PURO, condiviso con l'app
 * Apple TV. `null` = dato valido, nessuna etichetta.
 * «Non raggiungibile da 3 h» dice all'utente che il problema è il dispositivo
 * (o la sua integrazione) e da quanto; «Stato sconosciuto» che HA non ha il
 * valore, ma il dispositivo può funzionare.
 */
export function availabilityLabel(
  model: Pick<EntityCardModel, 'availability' | 'unavailableSince'>,
  nowMs: number,
): string | null {
  if (model.availability === 'unknown') return 'Stato sconosciuto'
  if (model.availability !== 'unavailable') return null
  const since = model.unavailableSince ? Date.parse(model.unavailableSince) : Number.NaN
  if (!Number.isFinite(since)) return 'Non raggiungibile'
  const min = Math.floor(Math.max(0, nowMs - since) / 60_000)
  if (min < 1) return 'Non raggiungibile'
  if (min < 60) return `Non raggiungibile da ${min} min`
  const h = Math.floor(min / 60)
  if (h < 48) return `Non raggiungibile da ${h} h`
  return `Non raggiungibile da ${Math.floor(h / 24)} giorni`
}
