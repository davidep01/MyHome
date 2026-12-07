import type { HassEntities } from 'home-assistant-js-websocket'
import type { DeviceOverride, EntityType, RoomEntity } from '../../../api/backend'
import { DOMAIN_TYPE } from '../../../lib/domainTypes'
import { disambiguateNames, displayName } from '../../../lib/displayName'

/**
 * Costruisce il RoomEntity che WidgetCardFactory si aspetta, partendo da un
 * bare entity_id e rispettando gli override admin (nome, tipo, icona).
 * Versione non-hook di useRoomEntity (HomeWidgetView), riusata dagli strati.
 */
export function makeRoomEntity(
  entityId: string,
  entities: HassEntities,
  overrides?: Record<string, DeviceOverride>,
  roomName?: string,
  /** Nomi già resi univoci per la lista (`listCardNames`): precedono la pulizia singola. */
  names?: Map<string, string>,
): RoomEntity {
  const e = entities[entityId]
  const ov = overrides?.[entityId]
  const domain = entityId.split('.')[0]
  const type = (ov?.type as EntityType | undefined) ?? DOMAIN_TYPE[domain] ?? 'sensor'
  return {
    id: entityId,
    roomId: 'auto',
    entityId,
    // K09: mai l'object id grezzo; con `roomName` il luogo non si ripete nel nome.
    label: names?.get(entityId) ?? displayName(e, { entityId, label: ov?.label, roomName }),
    type,
    sortOrder: 0,
    icon: ov?.icon,
  }
}

/** true se il dominio ha una card renderizzabile in dashboard. */
export function isRenderableDomain(entityId: string): boolean {
  return Boolean(DOMAIN_TYPE[entityId.split('.')[0]])
}

/**
 * Nomi univoci per le card di UNA lista (Casa, stanza): la pulizia del nome non
 * può rendere due dispositivi indistinguibili (D4, `disambiguateNames`).
 */
export function listCardNames(
  entityIds: string[],
  entities: HassEntities,
  overrides?: Record<string, DeviceOverride>,
  roomName?: string,
): Map<string, string> {
  return disambiguateNames(entityIds.map((entityId) => ({
    id: entityId,
    entity: entities[entityId],
    context: { entityId, label: overrides?.[entityId]?.label, roomName },
  })))
}
