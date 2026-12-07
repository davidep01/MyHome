import type { HassEntity } from 'home-assistant-js-websocket'
import { targetEntityIds } from '../lib/commandState'
import { useEntityStore } from '../store/entities'

/**
 * Home Assistant simulato del laboratorio: risponde ai comandi sulle entità
 * `simi_lab_` dopo una latenza realistica, così si vedono ottimismo, conferma
 * e (con `failNext`) il rollback visibile. Non apre alcuna connessione.
 */

const LATENCY_MS = 450
let failNext = false

export function labFailNextCommand(): void {
  failNext = true
}

/** Uscita dal laboratorio: nessun errore simulato resta armato. */
export function labResetSandbox(): void {
  failNext = false
}

const TOGGLE: Record<string, [string, string]> = {
  light: ['on', 'off'], switch: ['on', 'off'], fan: ['on', 'off'], automation: ['on', 'off'],
  humidifier: ['on', 'off'], input_boolean: ['on', 'off'],
}

function nextState(entity: HassEntity, domain: string, service: string, data: Record<string, unknown>): Partial<HassEntity> | null {
  const attrs = { ...entity.attributes }
  switch (service) {
    case 'turn_on':
      if (typeof data.brightness_pct === 'number') attrs.brightness = Math.round(data.brightness_pct * 2.55)
      if (typeof data.brightness === 'number') attrs.brightness = data.brightness
      if (typeof data.percentage === 'number') attrs.percentage = data.percentage
      if (domain === 'light' && attrs.brightness === undefined) attrs.brightness = 255
      return { state: domain === 'climate' ? 'heat' : 'on', attributes: attrs }
    case 'turn_off':
      return { state: 'off', attributes: attrs }
    case 'toggle': {
      const pair = TOGGLE[domain]
      return pair ? { state: entity.state === pair[0] ? pair[1] : pair[0], attributes: attrs } : null
    }
    case 'set_percentage':
      attrs.percentage = data.percentage
      return { state: Number(data.percentage) > 0 ? 'on' : 'off', attributes: attrs }
    case 'set_temperature':
      attrs.temperature = data.temperature
      return { attributes: attrs }
    case 'set_hvac_mode':
      return { state: String(data.hvac_mode), attributes: { ...attrs, hvac_action: data.hvac_mode === 'off' ? 'off' : attrs.hvac_action } }
    case 'lock': return { state: 'locked' }
    case 'unlock': return { state: 'unlocked' }
    case 'open_cover': return { state: 'open', attributes: { ...attrs, current_position: 100 } }
    case 'close_cover': return { state: 'closed', attributes: { ...attrs, current_position: 0 } }
    case 'set_cover_position':
      return { state: Number(data.position) > 0 ? 'open' : 'closed', attributes: { ...attrs, current_position: data.position } }
    case 'media_play': return { state: 'playing' }
    case 'media_pause': return { state: 'paused' }
    case 'media_play_pause': return { state: entity.state === 'playing' ? 'paused' : 'playing' }
    case 'media_stop': return { state: 'idle' }
    case 'volume_set': return { attributes: { ...attrs, volume_level: data.volume_level } }
    case 'volume_mute': return { attributes: { ...attrs, is_volume_muted: data.is_volume_muted } }
    case 'alarm_disarm': return { state: 'disarmed' }
    case 'alarm_arm_away': return { state: 'armed_away' }
    case 'alarm_arm_home': return { state: 'armed_home' }
    case 'start': return { state: 'cleaning' }
    case 'pause': return { state: 'paused' }
    case 'return_to_base': return { state: 'returning' }
    default:
      // Scene, script, avanti/indietro: accettati senza cambiare stato.
      return {}
  }
}

export async function labServiceSandbox(domain: string, service: string, serviceData: Record<string, unknown> = {}): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, LATENCY_MS))
  if (failNext) {
    failNext = false
    throw new Error('Simulazione: Home Assistant ha rifiutato il comando')
  }
  const store = useEntityStore.getState()
  const changed: HassEntity[] = []
  for (const id of targetEntityIds(serviceData)) {
    const entity = store.entities[id]
    if (!entity) continue
    const patch = nextState(entity, domain, service, serviceData)
    if (!patch) continue
    const at = new Date().toISOString()
    changed.push({
      ...entity,
      ...patch,
      attributes: patch.attributes ?? entity.attributes,
      last_updated: at,
      last_changed: patch.state && patch.state !== entity.state ? at : entity.last_changed,
    })
  }
  if (changed.length) store.applyEntityDelta(changed, [])
}
