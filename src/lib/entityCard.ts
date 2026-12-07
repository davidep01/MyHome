import type { HassEntity } from 'home-assistant-js-websocket'
import { climateAction, temperatureValue } from './climateState'
import type { EntityType } from '../api/backend'
import { DOMAIN_TYPE } from './domainTypes'
import { airQualityTone, batteryTone, securityTone, temperatureTone, widgetTones } from '../components/widgets/utils/getRingColorScale'
import { formatExact, numericState } from '../components/widgets/utils/formatWidgetValue'
import { stateLabel } from '../components/widgets/utils/stateLabel'
import type { WidgetCardStatus } from '../components/widgets/types'
import { isArmed } from './alarm'
import { resolveMediaArtwork } from './mediaArtwork'
import { displayName } from './displayName'

/**
 * Descrizione PURA di una card entità: famiglia, riga di stato in italiano,
 * valore, colore funzionale (come token `var(--…)`) e chiave d'icona. Nessuna
 * dipendenza da React: la usano il kiosk (via `mapEntityToWidgetCard`, che
 * risolve l'icona nel componente animato) e l'app Apple TV, che esegue questo
 * stesso codice in JavaScriptCore (`src/platform/tvos/kernel.ts`). Una sola
 * fonte per testi e stati: niente traduzioni duplicate in Swift.
 */

/** Chiavi d'icona: nomi dei componenti del kiosk (lucide o animati). */
export const CARD_ICON_KEYS = [
  'Activity',
  'Battery',
  'BatteryFull',
  'BatteryLow',
  'BatteryMedium',
  'CircleArrowUp',
  'Columns2',
  'DoorClosed',
  'DoorOpen',
  'Fence',
  'Gauge',
  'Home',
  'ListChecks',
  'ScrollText',
  'Siren',
  'Sun',
  'Timer',
  'ToggleRight',
  'UserRound',
  'Warehouse',
  'Wifi',
  'AnimBell',
  'AnimBlinds',
  'AnimBlindsMoving',
  'AnimBot',
  'AnimCamera',
  'AnimCloudSun',
  'AnimDroplet',
  'AnimEqualizer',
  'AnimFan',
  'AnimFlame',
  'AnimLightbulb',
  'AnimLock',
  'AnimMist',
  'AnimPower',
  'AnimRadar',
  'AnimShield',
  'AnimSnowflake',
  'AnimSparkles',
  'AnimSpeaker',
  'AnimThermometer',
  'AnimTv',
  'AnimWind',
  'AnimZap',
] as const
export type CardIconKey = typeof CARD_ICON_KEYS[number]

/** Ciò che serve sapere dell'entità configurata: id, etichetta e tipo scelti nel wizard. */
export interface CardSubject {
  entityId: string
  label?: string
  type?: EntityType
  /** Stanza in cui la card è mostrata: il suo nome viene tolto dal titolo (K09). */
  roomName?: string
}

export type WidgetFamily =
  | 'light'
  | 'switch'
  | 'smartPlug'
  | 'climate'
  | 'thermostat'
  | 'fan'
  | 'cover'
  | 'curtain'
  | 'gate'
  | 'garage'
  | 'lock'
  | 'alarm'
  | 'motion'
  | 'presence'
  | 'doorWindow'
  | 'temperature'
  | 'humidity'
  | 'airQuality'
  | 'smokeGasCo'
  | 'waterLeak'
  | 'battery'
  | 'weather'
  | 'calendar'
  | 'news'
  | 'camera'
  | 'doorbell'
  | 'energy'
  | 'solar'
  | 'water'
  | 'irrigation'
  | 'pool'
  | 'vacuum'
  | 'mower'
  | 'humidifier'
  | 'update'
  | 'media'
  | 'speaker'
  | 'tv'
  | 'scene'
  | 'automation'
  | 'script'
  | 'timer'
  | 'reminder'
  | 'network'
  | 'system'
  | 'roomSummary'
  | 'generic'

/**
 * Il contratto della card a due zone: il colore vive in `accentColor`
 * (icona + stato significativo), lo stato è UNA riga leggibile, il valore
 * grande esiste solo per le card-misura. Niente gradienti, niente ring.
 */
export interface EntityCardModel {
  family: WidgetFamily
  type: EntityType | string
  /** Chiave dell'icona: il kiosk la risolve in un componente animato, l'app Apple TV in un SF Symbol. */
  icon: CardIconKey
  title: string
  status: WidgetCardStatus
  accentColor: string
  isActive: boolean
  isUnavailable: boolean
  /**
   * Perché la card è muta, quando lo è: `'unavailable'` = HA non raggiunge il
   * dispositivo; `'unknown'` = HA non conosce il valore (es. dopo un riavvio).
   * Assente = dato valido. Testo con `availabilityLabel` (cardAvailability.ts).
   * Non esiste uno stato "dato vecchio" per i sensori: HA aggiorna
   * `last_updated` solo al cambio di valore, un valore fermo può essere vero.
   */
  availability?: 'unavailable' | 'unknown'
  /** ISO `last_changed` del passaggio a unavailable: «Non raggiungibile da 3 h». */
  unavailableSince?: string
  /**
   * Contratto di interazione (K08), opzionale e retro-compatibile:
   * - `'toggle'`: tap = accendi/spegni (switch, input_boolean, luci, ventole).
   * - `'momentary-hold'`: azione a impulso (cancello/portone su switch o button
   *   con categoria lock): MAI toggle, tap non fa nulla, pressione prolungata
   *   (come le serrature) invia l'impulso; `actionLabel` è il verbo da mostrare
   *   («Apri»). Il servizio HA resta quello del dominio reale (switch.turn_on,
   *   button.press, …), mai quello della famiglia.
   * Assente = comportamento storico della famiglia.
   */
  interaction?: 'toggle' | 'momentary-hold'
  /** Verbo dell'azione momentanea («Apri»); presente con `momentary-hold`. */
  actionLabel?: string
  /** Riga di stato ("Accesa · 80%", "Riscalda · stanza 19,8°"). */
  state: string
  /** true = la riga di stato usa accentColor (caldo/freddo/allarme), non l'inchiostro muto. */
  stateAccent?: boolean
  /** Valore grande per le card-misura (sensori, clima, meteo). */
  value?: string
  unit?: string
  /** 0..100 per lo slider inline (luminosità, velocità, umidità target). */
  percent?: number
  /** Percorso `entity_picture` (copertina media): il factory lo proxa. */
  artwork?: string
  /** Progresso della riproduzione, per la barra sottile della card media. */
  mediaProgress?: {
    /** secondi già riprodotti al momento di `updatedAt` */
    position: number
    /** durata totale in secondi */
    duration: number
    /** ISO: quando HA ha misurato `position` (per l'avanzamento locale) */
    updatedAt?: string
    playing: boolean
  }
}

/** Nome pubblico di un'entità: mai l'entity_id grezzo in UI. */
export function entityName(entity?: HassEntity | null, fallback?: string, context: { entityId?: string; roomName?: string } = {}) {
  return displayName(entity, { label: fallback, entityId: context.entityId, roomName: context.roomName })
}

function domainOf(entityId: string) {
  return entityId.split('.')[0]
}

function typeOf(entityId: string, override?: EntityType): EntityType | string {
  if (override) return override
  return DOMAIN_TYPE[domainOf(entityId)] ?? domainOf(entityId)
}

function hasAny(text: string, words: string[]) {
  const lower = text.toLowerCase()
  return words.some((word) => lower.includes(word))
}

/** Porta, finestra e basculante hanno glifi distinti; la porta mostra anche se è aperta. */
function openingIcon(deviceClass: string, text: string, open: boolean): CardIconKey {
  const dc = deviceClass.toLowerCase()
  if (dc === 'window' || hasAny(text, ['finestra', 'window'])) return 'Columns2'
  if (dc === 'garage_door' || hasAny(text, ['garage', 'basculante'])) return 'Warehouse'
  return open ? 'DoorOpen' : 'DoorClosed'
}

function powerValue(entity?: HassEntity | null): number | undefined {
  return numericState(entity?.attributes?.current_power_w)
    ?? numericState(entity?.attributes?.wattage)
    ?? numericState(entity?.attributes?.power)
    ?? (String(entity?.attributes?.unit_of_measurement ?? '').toLowerCase() === 'w' ? numericState(entity?.state) : undefined)
}

/** Produzione fotovoltaica: «solar», «fotovoltaico», «pv» come parola (non «pvc»). */
const SOLAR_RE = /solar|fotovoltaic|(^|[\s._-])pv([\s._-]|$)/

function sensorFamily(entity?: HassEntity | null): WidgetFamily {
  const dc = String(entity?.attributes?.device_class ?? '').toLowerCase()
  const unit = String(entity?.attributes?.unit_of_measurement ?? '').toLowerCase()
  const id = entity?.entity_id ?? ''
  if (dc === 'temperature') return 'temperature'
  if (dc === 'humidity') return 'humidity'
  if (dc === 'battery') return 'battery'
  if (SOLAR_RE.test(`${id} ${entity?.attributes?.friendly_name ?? ''}`.toLowerCase())) return 'solar'
  if (dc === 'power' || dc === 'energy' || ['w', 'kw', 'kwh'].includes(unit)) return 'energy'
  if (dc === 'water' || hasAny(id, ['water', 'acqua', 'flow', 'pressure'])) return 'water'
  if (hasAny(`${dc} ${id}`, ['co2', 'pm25', 'pm2_5', 'voc', 'aqi', 'air_quality'])) return 'airQuality'
  if (hasAny(id, ['solar', 'pv', 'fotovoltaico'])) return 'solar'
  if (hasAny(id, ['pool', 'piscina', 'ph', 'salt', 'cloro'])) return 'pool'
  if (hasAny(id, ['network', 'wifi', 'latency', 'ping'])) return 'network'
  return 'generic'
}

function binaryFamily(entity?: HassEntity | null): WidgetFamily {
  const dc = String(entity?.attributes?.device_class ?? '').toLowerCase()
  const id = entity?.entity_id ?? ''
  if (['motion', 'occupancy', 'moving'].includes(dc)) return dc === 'motion' ? 'motion' : 'presence'
  if (['presence'].includes(dc)) return 'presence'
  if (['door', 'window', 'garage_door', 'opening'].includes(dc)) return 'doorWindow'
  if (dc === 'moisture' || hasAny(id, ['leak', 'perdita', 'flood'])) return 'waterLeak'
  if (['smoke', 'gas', 'carbon_monoxide'].includes(dc) || hasAny(id, ['smoke', 'gas', 'co_'])) return 'smokeGasCo'
  if (dc === 'problem') return 'system'
  return 'generic'
}

function coverFamily(entity?: HassEntity | null): WidgetFamily {
  const dc = String(entity?.attributes?.device_class ?? '').toLowerCase()
  const text = `${entity?.entity_id ?? ''} ${entity?.attributes?.friendly_name ?? ''}`.toLowerCase()
  if (dc === 'garage' || hasAny(text, ['garage'])) return 'garage'
  if (dc === 'gate' || hasAny(text, ['gate', 'cancello'])) return 'gate'
  if (dc === 'curtain' || hasAny(text, ['curtain', 'tenda'])) return 'curtain'
  return 'cover'
}

function mediaFamily(entity?: HassEntity | null): WidgetFamily {
  const dc = String(entity?.attributes?.device_class ?? '').toLowerCase()
  const text = `${entity?.entity_id ?? ''} ${entity?.attributes?.friendly_name ?? ''}`.toLowerCase()
  if (dc === 'tv' || hasAny(text, ['tv', 'televisore'])) return 'tv'
  if (dc === 'speaker' || hasAny(text, ['speaker', 'sonos', 'audio'])) return 'speaker'
  return 'media'
}

/**
 * K08 — per switch/input_boolean la categoria scelta nel wizard decide la
 * card: luce, ventilatore, presa, cancello a impulso. Senza categoria
 * specifica resta il comportamento storico (presa se misura la potenza).
 */
function relayFamily(type: EntityType | string, entity?: HassEntity | null): WidgetFamily {
  if (type === 'light') return 'light'
  if (type === 'fan') return 'fan'
  if (type === 'lock') return 'gate'
  return powerValue(entity) !== undefined ? 'smartPlug' : 'switch'
}

/** Luminanza relativa WCAG di un colore sRGB 0..255. */
function luminance(r: number, g: number, b: number) {
  const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/** Temperatura colore (K) → RGB approssimato (Tanner Helland). */
function kelvinToRgb(kelvin: number): [number, number, number] {
  const t = Math.min(Math.max(kelvin, 1000), 40000) / 100
  const clamp = (n: number) => Math.min(255, Math.max(0, Math.round(n)))
  const r = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307
  return [clamp(r), clamp(g), clamp(b)]
}

/**
 * Colore dell'icona di una luce accesa: rgb_color o color_temp quando HA li
 * espone, altrimenti `undefined` (= tono luce unico). Il colore è scurito
 * quanto basta per restare ≥3:1 sulla superficie chiara della tessera accesa
 * (#f2f2f7), anche in dark; i bianchi quasi neutri non tingono nulla.
 */
export function lightIconColor(attributes?: Record<string, unknown>): string | undefined {
  if (!attributes) return undefined
  let rgb: [number, number, number] | undefined
  const raw = attributes.rgb_color
  if (Array.isArray(raw) && raw.length >= 3 && raw.slice(0, 3).every((n) => typeof n === 'number' && Number.isFinite(n))) {
    rgb = [raw[0], raw[1], raw[2]].map((n) => Math.min(255, Math.max(0, Math.round(n as number)))) as [number, number, number]
  } else {
    const kelvin = numericState(attributes.color_temp_kelvin)
    const mireds = numericState(attributes.color_temp)
    const k = kelvin ?? (mireds && mireds > 0 ? 1_000_000 / mireds : undefined)
    if (k !== undefined) rgb = kelvinToRgb(k)
  }
  if (!rgb) return undefined
  const max = Math.max(...rgb)
  const min = Math.min(...rgb)
  if (max === 0 || (max - min) / max < 0.3) return undefined
  let [r, g, b] = rgb
  // 0.26 = luminanza massima per 3:1 su #f2f2f7
  for (let i = 0; i < 24 && luminance(r, g, b) > 0.26; i++) { r *= 0.93; g *= 0.93; b *= 0.93 }
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`
}

/** Formatta un numero per la riga di stato/valore: i decimali di HA, mai arrotondati. */
function fmt(n: number, source?: unknown): string {
  return formatExact(n, source ?? n)
}

const STATELESS_DOMAINS = new Set(['button', 'input_button', 'scene'])

export function describeEntityCard(entity: HassEntity | null | undefined, roomEntity: CardSubject): EntityCardModel {
  const entityId = roomEntity.entityId
  const domain = domainOf(entityId)
  const type = typeOf(entityId, roomEntity.type)
  const deviceClass = String(entity?.attributes?.device_class ?? '')
  const title = entityName(entity, roomEntity.label, { entityId, roomName: roomEntity.roomName })
  // button/input_button/scene non hanno uno stato: HA vi scrive l'ora dell'ultimo uso, `unknown` se mai usati.
  const stateless = STATELESS_DOMAINS.has(domain)
  const unavailable = !entity || entity.state === 'unavailable' || (entity.state === 'unknown' && !stateless)
  const rawState = entity?.state ?? 'unavailable'
  const text = `${entityId} ${title} ${deviceClass}`

  let family: WidgetFamily =
    domain === 'light' ? 'light'
    : domain === 'switch' || domain === 'input_boolean' ? relayFamily(type, entity)
    : domain === 'climate' ? 'climate'
    : domain === 'fan' ? 'fan'
    : domain === 'cover' ? coverFamily(entity)
    : domain === 'lock' ? 'lock'
    : domain === 'alarm_control_panel' ? 'alarm'
    : domain === 'binary_sensor' ? binaryFamily(entity)
    : domain === 'sensor' ? sensorFamily(entity)
    : domain === 'weather' ? 'weather'
    : domain === 'calendar' ? 'calendar'
    : domain === 'camera' ? 'camera'
    : domain === 'media_player' ? mediaFamily(entity)
    : domain === 'vacuum' ? 'vacuum'
    : domain === 'lawn_mower' ? 'mower'
    : domain === 'humidifier' ? 'humidifier'
    : domain === 'update' ? 'update'
    : domain === 'air_quality' ? 'airQuality'
    : domain === 'scene' ? 'scene'
    : domain === 'automation' ? 'automation'
    : domain === 'script' ? 'script'
    : domain === 'timer' ? 'timer'
    : domain === 'person' || domain === 'device_tracker' ? 'presence'
    : domain === 'siren' ? 'alarm'
    : domain === 'button' || domain === 'input_button' ? (type === 'lock' ? 'gate' : 'script')
    : domain === 'remote' ? 'script'
    : domain === 'valve' ? 'water'
    : domain === 'water_heater' ? 'thermostat'
    : 'generic'

  if (type === 'security') family = 'system'

  const on = ['on', 'open', 'opening', 'playing', 'cleaning', 'heat', 'cool', 'auto', 'dry', 'fan_only', 'home'].includes(rawState)
  const power = powerValue(entity)
  const value = numericState(entity?.state)
  const battery = numericState(entity?.attributes?.battery_level) ?? (family === 'battery' ? value : undefined)
  const position = numericState(entity?.attributes?.current_position)
  const brightness = numericState(entity?.attributes?.brightness)
  const brightnessPct = brightness !== undefined ? Math.round((brightness / 255) * 100) : on ? 100 : 0
  const availability = !entity || entity.state === 'unavailable' ? 'unavailable' as const : entity.state === 'unknown' && !stateless ? 'unknown' as const : undefined
  const base = {
    family, type, title, isUnavailable: unavailable,
    ...(availability ? { availability } : {}),
    ...(availability === 'unavailable' && entity?.last_changed ? { unavailableSince: entity.last_changed } : {}),
  }

  if (domain === 'valve') {
    return { ...base, icon: 'AnimDroplet', status: rawState === 'closed' ? 'closed' : rawState === 'opening' ? 'opening' : rawState === 'closing' ? 'closing' : 'open',
      accentColor: widgetTones.water.color, isActive: on, state: stateLabel(rawState), stateAccent: on }
  }

  // Cancello/portone a impulso: switch o button classificato «serratura».
  // Azione momentanea con pressione prolungata, mai un toggle «Spento».
  if (family === 'gate' && ['switch', 'input_boolean', 'button', 'input_button'].includes(domain)) {
    return {
      ...base, icon: 'Fence',
      status: unavailable ? 'unavailable' : 'idle',
      accentColor: widgetTones.cool.color,
      isActive: false,
      interaction: 'momentary-hold',
      actionLabel: 'Apri',
      state: unavailable ? stateLabel(rawState) : 'Apri · tieni premuto',
    }
  }

  switch (family) {
    case 'light':
      return {
        ...base, icon: 'AnimLightbulb',
        status: on ? 'on' : 'off',
        accentColor: on ? (lightIconColor(entity?.attributes) ?? widgetTones.light.color) : widgetTones.neutral.color,
        isActive: on,
        ...(domain === 'switch' || domain === 'input_boolean' ? { interaction: 'toggle' as const } : {}),
        state: on ? (brightness !== undefined ? `Accesa · ${brightnessPct}%` : 'Accesa') : 'Spenta',
        percent: on && brightness !== undefined ? brightnessPct : undefined,
      }
    case 'smartPlug':
    case 'switch':
      return {
        ...base, icon: family === 'smartPlug' ? 'AnimZap' : 'AnimPower',
        status: on ? 'on' : 'off',
        accentColor: family === 'smartPlug' ? widgetTones.energy.color : widgetTones.ok.color,
        isActive: on,
        interaction: 'toggle',
        state: on ? (power !== undefined ? `Acceso · ${fmt(power)} W` : 'Acceso') : 'Spento',
      }
    case 'climate':
    case 'thermostat': {
      const current = numericState(entity?.attributes?.current_temperature)
      const target = numericState(entity?.attributes?.temperature)
      const action = climateAction(rawState, entity?.attributes)
      const acting = action === 'heating' || action === 'cooling'
      const tone = action === 'heating' ? widgetTones.heat : action === 'cooling' ? widgetTones.cool : temperatureTone(target ?? current)
      const room = current !== undefined ? `stanza ${fmt(current)}°` : undefined
      const verb = action === 'heating' ? 'Riscalda' : action === 'cooling' ? 'Raffresca' : rawState === 'off' ? 'Spento' : action === 'idle' ? 'In pausa' : stateLabel(rawState)
      return {
        ...base, icon: action === 'cooling' ? 'AnimSnowflake' : action === 'heating' ? 'AnimFlame' : 'AnimThermometer',
        status: action === 'cooling' ? 'cooling' : action === 'heating' ? 'heating' : rawState === 'off' ? 'off' : 'idle',
        accentColor: tone.color,
        isActive: rawState !== 'off' && !unavailable,
        state: room ? `${verb} · ${room}` : verb,
        stateAccent: acting,
        value: target !== undefined ? fmt(target) : current !== undefined ? fmt(current) : '--',
        unit: '°',
      }
    }
    case 'fan': {
      const speed = numericState(entity?.attributes?.percentage)
      return {
        ...base, icon: 'AnimFan',
        status: on ? 'fan' : 'off',
        accentColor: widgetTones.cool.color,
        isActive: on,
        ...(domain === 'switch' || domain === 'input_boolean' ? { interaction: 'toggle' as const } : {}),
        state: on ? speed === undefined ? 'Acceso' : `Acceso · ${Math.round(speed)}%` : 'Spento',
        percent: on && speed !== undefined ? Math.round(speed) : undefined,
      }
    }
    case 'cover':
    case 'curtain':
    case 'gate':
    case 'garage': {
      const moving = rawState === 'opening' || rawState === 'closing'
      const pos = position ?? (rawState === 'open' ? 100 : 0)
      const icon = family === 'gate' ? 'Fence' : family === 'garage' ? 'Warehouse' : moving ? 'AnimBlindsMoving' : 'AnimBlinds'
      const open = pos > 0 && !moving
      return {
        ...base, icon,
        status: rawState === 'closed' ? 'closed' : rawState === 'closing' ? 'closing' : rawState === 'opening' ? 'opening' : 'open',
        accentColor: widgetTones.cool.color,
        isActive: open || moving,
        state: moving ? `${stateLabel(rawState)}…`
          : rawState === 'closed' || pos === 0 ? 'Chiusa'
          : pos >= 100 ? 'Aperta' : `Aperta · ${Math.round(pos)}%`,
      }
    }
    case 'lock': {
      const unlocked = rawState === 'unlocked'
      const moving = rawState === 'locking' || rawState === 'unlocking'
      const tone = rawState === 'jammed' ? widgetTones.critical : moving ? widgetTones.warning : rawState === 'locked' ? widgetTones.neutral : securityTone(!unlocked && !unavailable, unlocked)
      return {
        ...base, icon: 'AnimLock',
        status: rawState === 'jammed' ? 'error' : unlocked ? 'unlocked' : rawState === 'locked' ? 'locked' : 'warning',
        accentColor: tone.color,
        isActive: unlocked,
        // Chiusa = stato sicuro leggibile ma NEUTRO: il verde non diventa la norma.
        state: rawState === 'locked' ? 'Chiusa' : stateLabel(rawState),
        stateAccent: unlocked || moving || rawState === 'jammed',
      }
    }
    case 'alarm':
    case 'smokeGasCo':
    case 'waterLeak': {
      const critical = ['triggered', 'on', 'problem'].includes(rawState)
      const tone = critical ? widgetTones.critical : widgetTones.ok
      const siren = domain === 'siren'
      // Sotto-tipo del sensore di pericolo: il testo dice cosa succede (mai «Spento»).
      const hazard = family === 'waterLeak' ? 'leak'
        : family === 'smokeGasCo'
          ? (deviceClass === 'carbon_monoxide' || /(^|[._])co([._]|$)/.test(entityId) ? 'co' : deviceClass === 'gas' || hasAny(entityId, ['gas']) ? 'gas' : 'smoke')
          : 'alarm'
      const hazardTexts = {
        smoke: ['Fumo rilevato', 'Nessun fumo'],
        gas: ['Gas rilevato', 'Nessun gas'],
        co: ['CO rilevato', 'Nessun CO'],
        leak: ["Perdita d'acqua", 'Nessuna perdita'],
      } as const
      const icon: CardIconKey = siren ? 'Siren' : hazard === 'leak' ? 'AnimDroplet' : hazard === 'smoke' ? 'AnimFlame' : hazard === 'gas' || hazard === 'co' ? 'AnimWind' : 'AnimShield'
      return {
        ...base, icon,
        status: critical ? 'triggered' : isArmed(rawState) ? 'armed' : rawState === 'disarmed' ? 'disarmed' : 'clear',
        accentColor: tone.color,
        isActive: critical,
        state: hazard !== 'alarm' && !unavailable ? hazardTexts[hazard][critical ? 0 : 1]
          : critical ? (siren ? 'Sirena attiva' : 'Allarme!') : siren ? 'Sirena disattivata' : stateLabel(rawState),
        stateAccent: critical,
      }
    }
    case 'system': {
      const problem = ['on', 'problem', 'error', 'triggered'].includes(rawState)
      const tone = problem ? widgetTones.warning : widgetTones.ok
      return {
        ...base, icon: 'AnimShield',
        status: problem ? 'warning' : 'clear',
        accentColor: tone.color,
        isActive: problem,
        state: problem ? 'Problema rilevato' : 'Nessun problema',
        stateAccent: problem,
      }
    }
    case 'motion':
    case 'presence':
    case 'doorWindow': {
      const active = rawState === 'on' || rawState === 'home' || rawState === 'open'
      const tone = family === 'doorWindow' ? securityTone(!active, active) : active ? widgetTones.cool : widgetTones.ok
      return {
        ...base, icon: family === 'presence' ? 'UserRound' : family === 'doorWindow' ? openingIcon(deviceClass, text, active) : 'Activity',
        status: active ? 'detected' : 'clear',
        accentColor: tone.color,
        isActive: active,
        state: family === 'doorWindow' ? (active ? 'Aperta' : 'Chiusa')
          : family === 'presence' ? (active ? 'In casa' : 'Fuori casa')
          : active ? 'Movimento rilevato' : 'Nessun movimento',
        stateAccent: family === 'doorWindow' && active,
      }
    }
    case 'temperature':
    case 'humidity':
    case 'airQuality':
    case 'battery':
    case 'energy':
    case 'solar':
    case 'water':
    case 'pool':
    case 'network': {
      const number = family === 'battery' ? battery ?? value : value
      const tone =
        family === 'battery' ? batteryTone(number)
        : family === 'airQuality' ? airQualityTone(number, deviceClass)
        : family === 'temperature' ? temperatureTone(number, String(entity?.attributes?.unit_of_measurement ?? ''))
        : family === 'humidity' || family === 'water' || family === 'pool' ? widgetTones.water
        : family === 'network' ? widgetTones.cool
        : widgetTones.energy
      const unit = (entity?.attributes?.unit_of_measurement as string | undefined) ?? (family === 'humidity' ? '%' : undefined)
      return {
        ...base,
        icon: family === 'battery' ? (number === undefined || number > 60 ? 'BatteryFull' : number > 20 ? 'BatteryMedium' : 'BatteryLow') : family === 'solar' ? 'Sun' : family === 'humidity' || family === 'water' || family === 'pool' ? 'AnimDroplet' : family === 'energy' ? 'AnimZap' : family === 'airQuality' ? 'AnimWind' : family === 'network' ? 'Wifi' : 'AnimThermometer',
        status: family === 'battery' && (number ?? 100) < 20 ? 'lowBattery' : 'active',
        accentColor: tone.color,
        // I sensori sono passivi: icona quieta, mai "accesa".
        isActive: false,
        state: family === 'battery' && number !== undefined && number < 20 ? 'Batteria scarica' : '',
        stateAccent: family === 'battery' && number !== undefined && number < 20,
        value: number !== undefined ? fmt(number, number === value ? entity?.state : undefined) : '--',
        unit,
      }
    }
    case 'weather':
      return {
        ...base, icon: 'AnimCloudSun',
        status: 'active',
        accentColor: hasAny(rawState, ['rain', 'pouring']) ? widgetTones.cool.color : widgetTones.light.color,
        isActive: !unavailable,
        state: stateLabel(rawState),
        value: temperatureValue(entity?.attributes?.temperature, entity?.attributes?.temperature_unit ?? '°C')?.value !== undefined ? fmt(temperatureValue(entity?.attributes?.temperature, entity?.attributes?.temperature_unit ?? '°C')!.value) : '--',
        unit: String(entity?.attributes?.temperature_unit ?? '°C'),
      }
    case 'camera':
    case 'doorbell':
      return {
        ...base, icon: family === 'doorbell' ? 'AnimBell' : 'AnimCamera',
        status: unavailable ? 'offline' : 'active',
        accentColor: widgetTones.cool.color,
        isActive: !unavailable,
        state: unavailable ? 'Offline' : 'Live',
      }
    case 'media':
    case 'speaker':
    case 'tv': {
      const playing = rawState === 'playing'
      const paused = rawState === 'paused'
      const mediaTitle = entity?.attributes?.media_title as string | undefined
      const artist = (entity?.attributes?.media_artist
        ?? entity?.attributes?.media_series_title
        ?? entity?.attributes?.app_name) as string | undefined
      const picture = resolveMediaArtwork(entity?.attributes)
      const position = numericState(entity?.attributes?.media_position)
      const duration = numericState(entity?.attributes?.media_duration)
      const nowLine = mediaTitle
        ? (artist && artist !== mediaTitle ? `${mediaTitle} · ${artist}` : mediaTitle)
        : 'In riproduzione'
      return {
        ...base, icon: family === 'tv' ? 'AnimTv' : family === 'speaker' ? 'AnimSpeaker' : 'AnimEqualizer',
        status: playing ? 'active' : 'idle',
        accentColor: widgetTones.media.color,
        isActive: playing,
        state: playing ? nowLine
          : paused ? (mediaTitle ? `In pausa · ${mediaTitle}` : 'In pausa')
          : rawState === 'off' ? 'Spenta' : stateLabel(rawState),
        // Apple TV conserva spesso la locandina o l'icona dell'app anche in
        // idle/standby: è comunque informazione viva e non va nascosta.
        ...(picture ? { artwork: picture } : {}),
        ...(position !== undefined && duration !== undefined && duration > 0 && (playing || paused)
          ? {
              mediaProgress: {
                position,
                duration,
                updatedAt: entity?.attributes?.media_position_updated_at as string | undefined,
                playing,
              },
            }
          : {}),
      }
    }
    case 'vacuum':
    case 'mower': {
      const working = rawState === 'cleaning' || rawState === 'mowing'
      const batteryNote = battery !== undefined ? ` · ${Math.round(battery)}%` : ''
      return {
        ...base, icon: 'AnimBot',
        status: working ? 'active' : rawState === 'error' ? 'error' : 'idle',
        accentColor: rawState === 'error' ? widgetTones.critical.color : widgetTones.ok.color,
        isActive: working,
        state: `${stateLabel(rawState)}${batteryNote}`,
        stateAccent: rawState === 'error',
      }
    }
    case 'humidifier': {
      const targetHumidity = numericState(entity?.attributes?.humidity)
      return {
        ...base, icon: 'AnimMist',
        status: on ? 'on' : 'off',
        accentColor: widgetTones.water.color,
        isActive: on,
        state: on ? (targetHumidity !== undefined ? `Acceso · target ${Math.round(targetHumidity)}%` : 'Acceso') : 'Spento',
        percent: on && targetHumidity !== undefined ? Math.round(targetHumidity) : undefined,
      }
    }
    case 'update': {
      const updateAvailable = rawState === 'on'
      const tone = updateAvailable ? widgetTones.warning : widgetTones.ok
      return {
        ...base, icon: 'CircleArrowUp',
        status: updateAvailable ? 'warning' : 'active',
        accentColor: tone.color,
        isActive: updateAvailable,
        state: updateAvailable ? 'Aggiornamento disponibile' : 'Aggiornato',
        stateAccent: updateAvailable,
      }
    }
    case 'scene':
    case 'script':
    case 'automation':
    case 'timer':
      return {
        ...base, icon: family === 'timer' ? 'Timer' : family === 'automation' ? 'ListChecks' : family === 'script' ? 'ScrollText' : 'AnimSparkles',
        status: rawState === 'on' || rawState === 'active' ? 'active' : 'idle',
        accentColor: widgetTones.media.color,
        isActive: rawState === 'on' || rawState === 'active',
        state: family === 'timer' ? stateLabel(rawState)
          : family === 'automation' ? (rawState === 'on' ? 'Attiva' : 'Disattivata')
          : family === 'script' ? 'Script' : 'Scena',
      }
    default: {
      const unit = entity?.attributes?.unit_of_measurement as string | undefined
      const numeric = value !== undefined
      return {
        family: hasAny(text, ['news']) ? 'news' : 'generic',
        type, title,
        icon: domain === 'select' || domain === 'input_select' ? 'ListChecks' : domain === 'number' || domain === 'input_number' ? 'Gauge' : domain === 'siren' ? 'Siren' : domain === 'valve' ? 'AnimDroplet' : 'ToggleRight',
        status: unavailable ? 'unavailable' : 'active',
        accentColor: widgetTones.neutral.color,
        isActive: false,
        isUnavailable: unavailable,
        state: numeric ? '' : stateLabel(rawState),
        value: numeric ? fmt(value, entity?.state) : undefined,
        unit: numeric ? unit : undefined,
      }
    }
  }
}
