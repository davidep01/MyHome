import type { DeviceOverride, EntityType } from '../api/backend'

/** HA domain → dashboard card type. Domains not listed are ignored (infra/system). */
export const DOMAIN_TYPE: Record<string, EntityType> = {
  light: 'light',
  switch: 'switch',
  input_boolean: 'switch',
  fan: 'fan',
  climate: 'climate',
  cover: 'cover',
  lock: 'lock',
  vacuum: 'vacuum',
  camera: 'camera',
  media_player: 'media',
  scene: 'scene',
  script: 'script',
  automation: 'automation',
  alarm_control_panel: 'alarm',
  siren: 'siren',
  number: 'number',
  input_number: 'number',
  select: 'select',
  input_select: 'select',
  button: 'button',
  input_button: 'button',
  remote: 'button',
  binary_sensor: 'binary_sensor',
  sensor: 'sensor',
  person: 'person',
  device_tracker: 'device_tracker',
  weather: 'weather',
  water_heater: 'water_heater',
  valve: 'valve',
  // Domini HA recenti: riusano EntityType semanticamente affini (footprint e
  // azioni compatibili); il design per-famiglia vive in mapEntityToWidgetCard.
  humidifier: 'fan',
  lawn_mower: 'vacuum',
  air_quality: 'sensor',
}

/** Domini HA che pilotano un relè: la categoria del wizard può farli apparire luci. */
const RELAY_DOMAINS = ['switch', 'input_boolean']

/** true se l'entità conta come luce: dominio `light` o relè classificato «luce» (K08). */
export function countsAsLight(entityId: string, type?: EntityType | string): boolean {
  const domain = entityId.split('.')[0]
  return domain === 'light' || (RELAY_DOMAINS.includes(domain) && type === 'light')
}

/** Come sopra, leggendo la categoria dall'override del dispositivo. */
export function countsAsLightFor(entityId: string, overrides?: Record<string, DeviceOverride>): boolean {
  return countsAsLight(entityId, overrides?.[entityId]?.type)
}

/**
 * Raggruppa gli id «luce» per dominio HA REALE: lo spegnimento di gruppo
 * chiama `light.turn_off` per le luci e `switch.turn_off`/`input_boolean.turn_off`
 * per i relè-luce (il servizio segue il dominio, non la categoria).
 */
export function lightTurnOffCalls(entityIds: string[]): { domain: string; entityIds: string[] }[] {
  const byDomain = new Map<string, string[]>()
  for (const id of entityIds) {
    const domain = id.split('.')[0]
    byDomain.set(domain, [...(byDomain.get(domain) ?? []), id])
  }
  return [...byDomain].map(([domain, ids]) => ({ domain, entityIds: ids }))
}
