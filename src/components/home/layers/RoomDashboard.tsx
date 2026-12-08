import type { DeviceOverride } from '../../../api/backend'
import type { RoomOverview } from '../../../hooks/useRoomsOverview'
import { selectDashboardCameraIds, selectRoomDashboardIds } from '../../../lib/dashboardSelection'
import { useEntityStore } from '../../../store/entities'
import { CameraMonitoringRow } from './CameraMonitoringRow'
import { FavoritesSections } from '../FavoritesSections'
import { useGuestMode } from '../../../hooks/useGuestMode'
import { isPersonalEntity } from '../../../lib/guestMode'

/** Dashboard kiosk di una stanza: stessa grammatica della Home, dati limitati all'area. */
export function RoomDashboard({
  room,
  overrides,
  cameraStreamsEnabled = false,
  camerasSuspended = false,
}: {
  room: RoomOverview
  overrides?: Record<string, DeviceOverride>
  /** Le camere Ring vengono montate soltanto dopo il comando esplicito in status bar. */
  cameraStreamsEnabled?: boolean
  /** Notte: fila montata con lo stesso ingombro, senza flussi. */
  camerasSuspended?: boolean
}) {
  const entities = useEntityStore((state) => state.entities)
  const cameraIds = selectDashboardCameraIds(entities, {
    allowedEntityIds: room.entityIds,
    overrides,
    limit: 3,
  })
  const guest = useGuestMode()
  const deviceIds = selectRoomDashboardIds(room.entityIds, entities, overrides, Number.MAX_SAFE_INTEGER)
    .filter((id) => !guest || !isPersonalEntity(entities[id] ?? id))
  const hasCameras = !guest && cameraStreamsEnabled && cameraIds.length > 0
  return <section className="hv-home-content">
    <h2 className="hv-home-heading">{room.title}</h2>
    {hasCameras && <CameraMonitoringRow entityIds={cameraIds} overrides={overrides} suspended={camerasSuspended} />}
    {deviceIds.length > 0 ? <FavoritesSections favorites={deviceIds.map((id) => ({ id, size: 'M' }))} overrides={overrides} />
      : !hasCameras && <p className="hv-home-empty">Nessun dispositivo disponibile in questa stanza</p>}
  </section>
}
