import { useMemo } from 'react'
import { useAreaIndex } from './useAreaIndex'
import { useEntityStore } from '../store/entities'
import type { DeviceOverride } from '../api/backend'
import { buildRoomsOverview, type RoomOverview } from '../lib/roomsOverview'

export { summarizeRoom, type RoomActivity, type RoomOverview } from '../lib/roomsOverview'

/**
 * Vista per-stanza della casa: la regola vive in `lib/roomsOverview.ts` (pura,
 * condivisa con l'app Apple TV); qui solo store e indice aree del browser.
 */
export function useRoomsOverview(cfg?: {
  hiddenEntities?: string[]
  overrides?: Record<string, DeviceOverride>
}): { rooms: RoomOverview[]; ready: boolean } {
  const entities = useEntityStore((s) => s.entities)
  const overrides = cfg?.overrides
  const { areas, areaIdOf, ready } = useAreaIndex(overrides)
  const rooms = useMemo(
    () => buildRoomsOverview(entities, overrides, areas, areaIdOf, ready),
    [entities, areas, areaIdOf, ready, overrides],
  )
  return { rooms, ready }
}
