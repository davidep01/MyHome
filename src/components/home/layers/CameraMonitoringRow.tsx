import type { CSSProperties } from 'react'
import type { DeviceOverride } from '../../../api/backend'
import { useEntityStore } from '../../../store/entities'
import { EntityCard } from '../../widgets/WidgetGrid'
import { WidgetErrorBoundary } from '../widgets/WidgetErrorBoundary'
import { makeRoomEntity } from './makeRoomEntity'
import { displayName } from '../../../lib/displayName'
import { CameraBudgetContext, useCameraBudget, useCameraVisibility } from '../../../hooks/useCameraBudget'

const CAMERA_SLOTS = 3

/** Prima fila invariabile della Home: solo le camere scelte, mai un placeholder "non configurata". */
export function CameraMonitoringRow({
  entityIds,
  overrides,
  compact = false,
  suspended = false,
}: {
  entityIds: string[]
  overrides?: Record<string, DeviceOverride>
  /** Variante ribassata usata dalla fila globale; le camere di stanza restano ampie. */
  compact?: boolean
  /**
   * Notte: nessun flusso né istantanea, ma la fila resta montata con lo stesso
   * ingombro. Smontarla farebbe saltare la griglia sotto al primo tocco di risveglio.
   */
  suspended?: boolean
}) {
  const entities = useEntityStore((state) => state.entities)
  const slots = entityIds.slice(0, CAMERA_SLOTS)
  // Budget flussi: solo alcune camere in video vero, le altre «Istantanea hh:mm».
  const { visible, observe } = useCameraVisibility()
  const liveSlots = useCameraBudget(suspended ? [] : slots, { visible })

  return (
    <CameraBudgetContext.Provider value={liveSlots}>
    <section
      className={`camera-monitoring-row grid h-full min-h-0 overflow-x-auto overscroll-contain ${compact ? 'camera-monitoring-row--compact gap-2.5' : 'gap-3.5'}`}
      style={{ gridTemplateColumns: `repeat(${Math.max(1, slots.length)}, minmax(min(260px, 100%), 1fr))` }}
      aria-label="Monitoraggio video"
    >
      {slots.length === 0 && <p className="glass flex min-h-36 items-center justify-center rounded-[var(--radius-card)] p-4 text-sm text-[var(--ink-secondary)]">Nessuna videocamera selezionata</p>}
      {slots.map((entityId, index) => (
        <div
          key={entityId}
          ref={observe(entityId)}
          className="card-enter h-full min-w-0"
          style={{ '--enter-i': index } as CSSProperties}
        >
          {suspended ? (
            <div className="glass flex h-full min-h-0 flex-col justify-end rounded-[var(--radius-card)] p-4">
              <p className="truncate text-[15px] font-semibold text-[var(--ink)]">{overrides?.[entityId]?.label ?? displayName(entities[entityId])}</p>
              <p className="text-[13px] text-[var(--ink-secondary)]">Sospesa per la notte</p>
            </div>
          ) : (
            <WidgetErrorBoundary>
              <EntityCard entity={makeRoomEntity(entityId, entities, overrides)} size={compact ? 'S' : 'M'} />
            </WidgetErrorBoundary>
          )}
        </div>
      ))}
    </section>
    </CameraBudgetContext.Provider>
  )
}
