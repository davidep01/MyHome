import type { HassEntities, HassEntity } from 'home-assistant-js-websocket'

/** Regole pure condivise da kiosk e kernel tvOS. Non è un confine di autenticazione. */
export function isGuestModeActive(entityId: string | undefined, entities: HassEntities): boolean {
  return Boolean(entityId) && entities[entityId!]?.state === 'on'
}

export function isPersonalEntity(entity: string | Pick<HassEntity, 'entity_id' | 'attributes'>): boolean {
  const domain = (typeof entity === 'string' ? entity : entity.entity_id).split('.')[0]
  return ['person', 'device_tracker', 'calendar', 'persistent_notification'].includes(domain)
    || (typeof entity !== 'string' && ['presence', 'occupancy'].includes(String(entity.attributes.device_class ?? '')))
}

/** L'hold è gestito dalla superficie; la conferma arriva soltanto dopo l'hold. */
export function guestCommandNeedsConfirmation(domain: string, service: string): boolean {
  return domain === 'lock'
    || (domain === 'alarm_control_panel' && service === 'alarm_disarm')
    || (domain === 'cover' && ['open_cover', 'close_cover', 'set_cover_position', 'toggle'].includes(service))
}
