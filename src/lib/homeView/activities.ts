import type { HassEntities } from 'home-assistant-js-websocket'

const MAX_AGE_MS = 8 * 60 * 60_000
const RUNNING: Readonly<Record<string, readonly string[]>> = {
  vacuum: ['cleaning', 'returning'], lawn_mower: ['mowing', 'returning'], timer: ['active'],
  media_player: ['playing'],
}

/** Attività con un inizio noto e recente. Gli stati macchina sono quelli di HA. */
export function homeActivityIds(entities: HassEntities, now: number): string[] {
  return Object.values(entities).filter(({ entity_id, state, last_changed, attributes }) => {
    const age = now - Date.parse(last_changed)
    if (!Number.isFinite(age) || age < 0 || age > MAX_AGE_MS) return false
    const [domain] = entity_id.split('.')
    const activityClass = String(attributes.device_class ?? '')
    return RUNNING[domain]?.includes(state)
      || (['charging', 'running', 'washing', 'drying'].includes(state) && ['sensor', 'binary_sensor', 'switch'].includes(domain))
      || (state === 'on' && ['battery_charging', 'running'].includes(activityClass))
  }).sort((a, b) => Date.parse(b.last_changed) - Date.parse(a.last_changed) || a.entity_id.localeCompare(b.entity_id)).map((entity) => entity.entity_id)
}
