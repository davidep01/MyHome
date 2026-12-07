import type { EntityType, RoomEntity } from '../../api/backend'
import { WidgetCardFactory } from './WidgetCardFactory'
import { widgetVisualSizeFromSpan } from './utils/getWidgetSizeConfig'
import type { WidgetVisualSize } from './types'

/** Bento footprint per device type: { c: columns, r: rows } in grid units. */
const SPAN: Record<EntityType, { c: number; r: number }> = {
  camera: { c: 2, r: 3 },
  media: { c: 2, r: 2 },
  climate: { c: 2, r: 2 },
  alarm: { c: 2, r: 2 },
  vacuum: { c: 1, r: 2 },
  light: { c: 1, r: 2 },
  lock: { c: 1, r: 2 },
  cover: { c: 1, r: 2 },
  fan: { c: 1, r: 2 },
  number: { c: 1, r: 2 },
  select: { c: 1, r: 1 },
  switch: { c: 1, r: 1 },
  scene: { c: 1, r: 1 },
  button: { c: 1, r: 1 },
  siren: { c: 1, r: 1 },
  sensor: { c: 1, r: 1 },
  binary_sensor: { c: 1, r: 1 },
  security: { c: 1, r: 1 },
  automation: { c: 1, r: 1 },
  script: { c: 1, r: 1 },
  person: { c: 1, r: 1 },
  device_tracker: { c: 1, r: 1 },
  weather: { c: 2, r: 2 },
  water_heater: { c: 2, r: 2 },
  valve: { c: 1, r: 1 },
}

function visualSizeForEntity(entity: RoomEntity): WidgetVisualSize {
  return widgetVisualSizeFromSpan(SPAN[entity.type] ?? { c: 1, r: 1 })
}

/** Renders the right card for a single entity. */
export function EntityCard({
  entity,
  size,
  preview = false,
}: {
  entity: RoomEntity
  size?: WidgetVisualSize
  /** Disabilita azioni e apertura dettaglio nelle anteprime del backend. */
  preview?: boolean
}) {
  return <WidgetCardFactory entity={entity} size={size ?? visualSizeForEntity(entity)} className="h-full" isEditing={preview} />
}
