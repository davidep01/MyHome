import { useMemo, type CSSProperties } from 'react'
import { useQuery } from '@tanstack/react-query'
import { haRegistry } from '../../../api/ha-registry'
import { useTabletLayout } from '../../../hooks/useTabletLayout'
import { selectDashboardCameraIds } from '../../../lib/dashboardSelection'
import { CAMERA_FACE_MAX, faceLayout } from '../../../lib/homeView/faces'
import { useEntityStore } from '../../../store/entities'
import { useUIStore } from '../../../store/ui'
import { CameraStream } from '../../widgets/CameraStream'
import { entityName } from '../../widgets/utils/mapEntityToWidgetCard'
import { WidgetErrorBoundary } from '../../home/widgets/WidgetErrorBoundary'
import type { FaceRenderProps } from './types'

/** In `dim` niente video: solo istantanee, al massimo una al minuto. */
const DIM_SNAPSHOT_MS = 60_000

function CameraTile({ entityId, active, dim, onDemand, index }: {
  entityId: string
  active: boolean
  dim: boolean
  onDemand: boolean
  index: number
}) {
  const entity = useEntityStore((s) => s.entities[entityId])
  const open = useUIStore((s) => s.setFullscreenCamera)
  const name = entityName(entity)
  return (
    <div className="hv-cam-tile" data-camera={entityId}>
      {!onDemand && <WidgetErrorBoundary>
        <CameraStream
          entityId={entityId}
          fit="cover"
          badge
          muted
          className="h-full w-full"
          suspended={!active}
          inView={active}
          liveAllowed={false}
          snapshotDelayMs={index * 350}
          snapshotIntervalMs={dim ? DIM_SNAPSHOT_MS : 15_000}
        />
      </WidgetErrorBoundary>}
      <span className="hv-cam-scrim" aria-hidden="true" />
      <span className="hv-cam-name">{name}{onDemand ? " · Apri per vedere" : ""}</span>
      <button type="button" className="hv-cam-open" aria-label={`Apri ${name} a schermo intero`} onClick={() => open(entityId)} />
    </div>
  )
}

/** Istantanee sfalsate in griglia. Il video si apre soltanto su richiesta. */
export function HomeCameraFace({ face, dim, active, sizeClass }: FaceRenderProps) {
  const { data: layout } = useTabletLayout('home')
  const entities = useEntityStore((s) => s.entities)
  const connected = useEntityStore((s) => s.connected)
  const registry = useQuery({ queryKey: ['camera-integrations'], queryFn: haRegistry.entities, enabled: active && connected, staleTime: 300_000 })
  const ring = useMemo(() => new Set(registry.data?.filter((item) => item.platform === 'ring').map((item) => item.entity_id)), [registry.data])
  const ids = useMemo(() => {
    const listed = face.cameraIds ?? []
    const picked = listed.length > 0
      ? listed
      : selectDashboardCameraIds(entities, { overrides: layout?.deviceOverrides, hiddenEntities: layout?.hiddenEntities, limit: CAMERA_FACE_MAX })
    return picked.filter((id) => !layout?.hiddenEntities?.includes(id) && Boolean(entities[id])).slice(0, CAMERA_FACE_MAX)
  }, [face.cameraIds, entities, layout?.deviceOverrides, layout?.hiddenEntities])
  const grid = faceLayout(sizeClass, 'homeCamera', ids.length)
  const shown = useMemo(() => ids.slice(0, grid.cols * grid.rows), [ids, grid.cols, grid.rows])
  if (shown.length === 0) return null
  return (
    <div className="hv-face hv-face-cameras" role="group" aria-label="Videocamere">
        <div className="hv-cam-grid" style={{ '--hv-cam-cols': grid.cols, '--hv-cam-rows': grid.rows } as CSSProperties}>
          {shown.map((id, index) => <CameraTile key={id} entityId={id} active={active} dim={dim} index={index} onDemand={!registry.isFetched || ring.has(id) || entities[id]?.attributes?.battery_powered === true} />)}
        </div>
    </div>
  )
}
