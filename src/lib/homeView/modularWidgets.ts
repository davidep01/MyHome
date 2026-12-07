import type { HassEntities } from 'home-assistant-js-websocket'
import type { LinkedCalendarEvent, ModularWidget } from '../../api/backend'
import { formatExact } from '../../components/widgets/utils/formatWidgetValue'
import { buildNowPlaying } from '../nowPlaying'
import { HOUSE_CONSUMPTION_ID, formatHousePower } from '../statusBarEnergy'
import { timerRemaining } from '../timerPresentation'
import { dateKeyForLocalDate, isWasteCollectionSensor, wastePickups, wastePickupDateLabel } from '../wasteCollection'

export interface ModularWidgetModel {
  id: ModularWidget
  label: string
  value: string
  detail?: string
  entityId?: string
}
export interface ModularWidgetInput {
  widgets?: readonly ModularWidget[]
  entities: HassEntities
  now: number
  guest?: boolean
  weather?: { temp: number; description: string; city?: string }
  events?: readonly LinkedCalendarEvent[]
}

/** Quattro informazioni reali, senza sfondo. Un dato assente resta esplicitamente indisponibile. */
export function buildModularWidgets({ widgets = ['clock', 'weather', 'energy', 'media'], entities, now, guest, weather, events }: ModularWidgetInput): ModularWidgetModel[] {
  const date = new Date(now)
  const all = Object.values(entities)
  return widgets.slice(0, 4).filter((widget) => !guest || widget !== 'calendar').map((id) => {
    const empty = (label: string): ModularWidgetModel => ({ id, label, value: 'Non disponibile' })
    switch (id) {
      case 'clock': return { id, label: 'Orologio', value: date.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }), detail: date.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }) }
      case 'weather': return weather ? { id, label: weather.city ?? 'Meteo', value: `${formatExact(weather.temp)}°`, detail: weather.description } : empty('Meteo')
      case 'calendar': {
        const event = events?.find((item) => Date.parse(item.end) > now)
        return event ? { id, label: 'Agenda', value: event.title, detail: new Date(event.start).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' }) } : { id, label: 'Agenda', value: 'Nessun appuntamento' }
      }
      case 'energy': {
        const entity = entities[HOUSE_CONSUMPTION_ID] ?? all.find((item) => item.attributes.device_class === 'power')
        const value = formatHousePower(entity)
        return entity && value ? { id, label: 'Energia', value, detail: String(entity.attributes.friendly_name ?? 'Potenza attuale'), entityId: entity.entity_id } : empty('Energia')
      }
      case 'media': {
        const player = buildNowPlaying(entities).primary
        return player ? { id, label: player.state === 'paused' ? 'In pausa' : 'In riproduzione', value: player.title, detail: player.subtitle ?? player.name, entityId: player.playerId } : { id, label: 'Media', value: 'Nessuna riproduzione' }
      }
      case 'timer': {
        const entity = all.find((item) => item.entity_id.startsWith('timer.') && ['active', 'paused'].includes(item.state))
        const remaining = timerRemaining(entity, now)
        return entity && remaining ? { id, label: entity.state === 'paused' ? 'Timer in pausa' : 'Timer', value: remaining, detail: String(entity.attributes.friendly_name ?? 'Timer'), entityId: entity.entity_id } : { id, label: 'Timer', value: 'Nessun timer attivo' }
      }
      case 'waste': {
        const entity = all.find(isWasteCollectionSensor)
        const pickup = wastePickups(entity?.attributes, dateKeyForLocalDate(date), 1)[0]
        return entity && pickup ? { id, label: 'Rifiuti', value: pickup.items.map((item) => item.label).join(' · '), detail: wastePickupDateLabel(pickup), entityId: entity.entity_id } : empty('Rifiuti')
      }
      default: {
        const entity = entities[id.slice('sensor:'.length)]
        if (!entity) return empty('Sensore')
        const label = String(entity.attributes.friendly_name ?? entity.entity_id)
        return { id, label, value: ['unknown', 'unavailable'].includes(entity.state) ? 'Non disponibile' : `${formatExact(entity.state)}${entity.attributes.unit_of_measurement ? ` ${entity.attributes.unit_of_measurement}` : ''}`, entityId: entity.entity_id }
      }
    }
  })
}
