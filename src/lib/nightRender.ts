import type { HomeViewConfig } from '../api/backend'
import type { PresenceMode, PresenceSurface } from './kioskPresence'

/** Isteresi, senza ripiego sull'orologio: un sensore assente non attiva la notte. */
export function nightByLux(previous: boolean, lux: number | null): boolean {
  if (lux === null || !Number.isFinite(lux) || lux < 0) return false
  return previous ? lux <= 25 : lux < 10
}

export function nightRendering(enabled: HomeViewConfig['night'], darkRoom: boolean, mode: PresenceMode, surface: PresenceSurface): boolean {
  return enabled !== 'off' && darkRoom && surface === 'face' && (mode === 'far' || mode === 'dim')
}
