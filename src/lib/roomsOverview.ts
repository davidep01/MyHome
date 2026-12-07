import type { HassEntity } from 'home-assistant-js-websocket'
import { climateAction, temperatureValue } from './climateState'
import { isRenderableDomain } from '../components/home/layers/makeRoomEntity'
import { isDashboardCardEntity } from './entityVisibility'
import type { DeviceOverride } from '../api/backend'
import type { HAArea } from '../api/ha-registry'
import { isPresenceEntity } from './dashboardSelection'
import { countsAsLight } from './domainTypes'

/**
 * Vista per-stanza — PURA: entità configurate raggruppate per area con i
 * conteggi live. Condivisa fra kiosk (`useRoomsOverview`) e app Apple TV
 * (kernel JavaScriptCore).
 */

/** Ordine di presentazione dei domini dentro una stanza. */
const DOMAIN_ORDER = ['light', 'switch', 'input_boolean', 'fan', 'humidifier', 'climate', 'cover', 'valve', 'lock', 'media_player', 'camera', 'vacuum', 'lawn_mower', 'scene', 'script', 'sensor', 'binary_sensor']

function domainRank(entityId: string): number {
  const i = DOMAIN_ORDER.indexOf(entityId.split('.')[0])
  return i === -1 ? DOMAIN_ORDER.length : i
}

/** Cosa sta "facendo" la stanza adesso — alimenta chip e catalogo Spazi. */
export type RoomActivity = 'media' | 'heating' | 'cooling' | 'light' | 'fan' | 'vacuum' | null

export interface RoomOverview {
  key: string
  title: string
  entityIds: string[]
  /** Dispositivi attivi (on/playing/cleaning/heat/cool). */
  active: number
  lightsOn: number
  fansOn: number
  coversOpen: number
  unlocked: number
  heating: boolean
  cooling: boolean
  vacuumBusy: boolean
  /** Titolo del media in riproduzione (o nome del player). */
  mediaTitle: string | null
  /** Prima temperatura ambiente disponibile (sensore o clima). */
  temperature: number | null
  temperatureUnit?: string
  /** Attività dominante, per l'icona animata della stanza. */
  activity: RoomActivity
}

function isActive(e: HassEntity): boolean {
  if (e.entity_id.startsWith('climate.')) return ['heating', 'cooling', 'drying', 'fan', 'defrosting'].includes(climateAction(e.state, e.attributes))
  return e.state === 'on' || e.state === 'playing' || e.state === 'cleaning' || e.state === 'heat' || e.state === 'cool'
}

/**
 * `typeOf` = categoria scelta nel wizard per l'entità: i relè (switch,
 * input_boolean) classificati «luce» contano in `lightsOn` come le luci (K08).
 */
export function summarizeRoom(key: string, title: string, list: HassEntity[], typeOf?: (entityId: string) => string | undefined): RoomOverview {
  let lightsOn = 0
  let fansOn = 0
  let coversOpen = 0
  let unlocked = 0
  let heating = false
  let cooling = false
  let vacuumBusy = false
  let mediaTitle: string | null = null
  let temperature: number | null = null
  let temperatureUnit: string | undefined
  let active = 0

  for (const e of list) {
    const domain = e.entity_id.split('.')[0]
    if (isActive(e)) active += 1
    if (countsAsLight(e.entity_id, typeOf?.(e.entity_id)) && e.state === 'on') lightsOn += 1
    if (domain === 'fan' && e.state === 'on') fansOn += 1
    if (domain === 'cover' && e.state === 'open') coversOpen += 1
    if (domain === 'lock' && e.state === 'unlocked') unlocked += 1
    if (domain === 'vacuum' && e.state === 'cleaning') vacuumBusy = true
    if (domain === 'lawn_mower' && e.state === 'mowing') vacuumBusy = true
    if (domain === 'climate') {
      const action = climateAction(e.state, e.attributes)
      if (action === 'heating') heating = true
      if (action === 'cooling') cooling = true
      const current = temperatureValue(e.attributes?.current_temperature, e.attributes?.temperature_unit ?? e.attributes?.unit_of_measurement)
      if (temperature === null && current) { temperature = current.value; temperatureUnit = current.unit }
    }
    if (domain === 'media_player' && e.state === 'playing' && !mediaTitle) {
      mediaTitle = (e.attributes?.media_title as string | undefined)
        ?? (e.attributes?.friendly_name as string | undefined)
        ?? 'In riproduzione'
    }
    if (domain === 'sensor' && temperature === null
      && String(e.attributes?.device_class ?? '') === 'temperature') {
      const current = temperatureValue(e.state, e.attributes?.unit_of_measurement)
      if (current) { temperature = current.value; temperatureUnit = current.unit }
    }
  }

  const activity: RoomActivity =
    mediaTitle ? 'media'
    : heating ? 'heating'
    : cooling ? 'cooling'
    : lightsOn > 0 ? 'light'
    : fansOn > 0 ? 'fan'
    : vacuumBusy ? 'vacuum'
    : null

  const entityIds = list.map((e) => e.entity_id).sort((a, b) => domainRank(a) - domainRank(b) || a.localeCompare(b))
  return { key, title, entityIds, active, lightsOn, fansOn, coversOpen, unlocked, heating, cooling, vacuumBusy, mediaTitle, temperature, temperatureUnit, activity }
}

/**
 * Entità visibili raggruppate per area HA con i conteggi live di ciò che è
 * attivo. UNICA fonte per le chip Stanze, il catalogo Spazi e la fila Stanze
 * dell'Apple TV (stesso filtro opt-in della home).
 */
export function buildRoomsOverview(
  entities: Record<string, HassEntity>,
  overrides: Record<string, DeviceOverride> | undefined,
  areas: HAArea[],
  areaIdOf: (entityId: string) => string | undefined,
  ready: boolean,
): RoomOverview[] {
  // Opt-in: una stanza contiene solo ciò che è stato configurato nel wizard.
  const visible = Object.values(entities).filter((e) =>
    isDashboardCardEntity(e.entity_id, overrides)
    && !isPresenceEntity(e)
    && isRenderableDomain(e.entity_id))

  const typeOf = (id: string) => overrides?.[id]?.type
  const byArea = new Map<string, HassEntity[]>()
  const orphan: HassEntity[] = []
  for (const e of visible) {
    const areaId = areaIdOf(e.entity_id)
    if (areaId) {
      const bucket = byArea.get(areaId)
      if (bucket) bucket.push(e)
      else byArea.set(areaId, [e])
    } else {
      orphan.push(e)
    }
  }

  const list = areas
    .filter((a) => byArea.has(a.area_id))
    .map((a) => summarizeRoom(a.area_id, a.name, byArea.get(a.area_id)!, typeOf))

  if (!ready || list.length === 0) {
    // Registry non disponibile o nessuna area: tutto in una voce sola.
    return visible.length ? [summarizeRoom('all', 'Tutti i dispositivi', visible, typeOf)] : []
  }
  if (orphan.length) list.push(summarizeRoom('other', 'Altro', orphan, typeOf))
  return list
}
