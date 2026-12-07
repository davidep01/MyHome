import type { RoomOverview } from './roomsOverview'
import { plural } from './plural'

/**
 * Riassunto parlante di una stanza («2 luci · 21°», «Musica», «Tutto spento»).
 * PURO: condiviso fra chip del kiosk e fila Stanze dell'Apple TV.
 * Al massimo due fatti di attività, poi la temperatura se nota.
 */
export function roomSummary(room: Pick<RoomOverview, 'lightsOn' | 'fansOn' | 'heating' | 'cooling' | 'vacuumBusy' | 'mediaTitle' | 'temperature'>): string {
  const facts: string[] = []
  if (room.mediaTitle) facts.push('Musica')
  if (room.heating) facts.push('Riscaldamento')
  if (room.cooling) facts.push('Raffrescamento')
  if (room.lightsOn > 0) facts.push(plural(room.lightsOn, 'luce', 'luci'))
  if (room.fansOn > 0) facts.push(room.fansOn === 1 ? 'Ventola' : plural(room.fansOn, 'ventola', 'ventole'))
  if (room.vacuumBusy) facts.push('Pulizia')
  const parts = facts.slice(0, 2)
  if (parts.length === 0) parts.push('Tutto spento')
  if (room.temperature !== null && Number.isFinite(room.temperature)) parts.push(`${Math.round(room.temperature)}°`)
  return parts.join(' · ')
}
