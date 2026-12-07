import type { DeviceOverride } from '../../api/backend'
import { countsAsLightFor } from '../domainTypes'
import { isCameraEntity, isConfiguredEntity } from '../entityVisibility'
import { plural } from '../plural'

/**
 * Categorie della Casa (Clima · Luci · Sicurezza · Energia · Acqua · Videocamere),
 * PURE (ADR HomeView §1.3). Una categoria esiste solo se c'è almeno un
 * dispositivo attivato nel wizard (`enabled`), mai in base a ciò che HA espone.
 */

export type CategoryId = 'climate' | 'lights' | 'security' | 'energy' | 'water' | 'cameras'

export const CATEGORY_ORDER: readonly CategoryId[] = ['climate', 'lights', 'security', 'energy', 'water', 'cameras']

export const CATEGORY_LABEL: Readonly<Record<CategoryId, string>> = {
  climate: 'Clima',
  lights: 'Luci',
  security: 'Sicurezza',
  energy: 'Energia',
  water: 'Acqua',
  cameras: 'Videocamere',
}

export interface CategoryEntity {
  entity_id: string
  state: string
  attributes?: Record<string, unknown>
}

export interface CategorySummary {
  id: CategoryId
  label: string
  /** Dispositivi attivati nella categoria. */
  entityIds: string[]
  /** Quanti stanno facendo qualcosa (accese, in funzione, aperte…). */
  activeCount: number
  /** «3 accese», «Tutto spento»… */
  summary: string
}

const SECURITY_CLASSES = new Set(['smoke', 'gas', 'carbon_monoxide', 'door', 'window', 'garage_door', 'opening', 'motion', 'tamper', 'safety'])
const WATER_CLASSES = new Set(['water', 'moisture'])
const ENERGY_CLASSES = new Set(['power', 'energy', 'current', 'voltage'])

/** Categoria di un'entità (null = non appartiene a nessuna). Le luci contano anche per i relè classificati «luce». */
export function categoryOf(entity: CategoryEntity, overrides?: Record<string, DeviceOverride>): CategoryId | null {
  const id = entity.entity_id
  const domain = id.split('.')[0]
  if (isCameraEntity(id)) return 'cameras'
  if (countsAsLightFor(id, overrides)) return 'lights'
  const deviceClass = String(entity.attributes?.device_class ?? '')
  switch (domain) {
    case 'climate': case 'fan': case 'humidifier': return 'climate'
    case 'alarm_control_panel': case 'lock': case 'siren': return 'security'
    case 'valve': case 'water_heater': return 'water'
    case 'binary_sensor':
      if (WATER_CLASSES.has(deviceClass)) return 'water'
      return SECURITY_CLASSES.has(deviceClass) ? 'security' : null
    case 'sensor':
      if (WATER_CLASSES.has(deviceClass)) return 'water'
      return ENERGY_CLASSES.has(deviceClass) ? 'energy' : null
    default: return null
  }
}

const OFF_STATES = new Set(['off', 'idle', 'standby', 'closed', 'locked', 'disarmed', 'unavailable', 'unknown', 'not_home', 'clear'])

function isActive(entity: CategoryEntity, id: CategoryId): boolean {
  const state = entity.state
  if (id === 'security') {
    if (entity.entity_id.startsWith('lock.')) return state === 'unlocked' || state === 'open' || state === 'jammed'
    if (entity.entity_id.startsWith('alarm_control_panel.')) return state === 'triggered' || state === 'pending'
    return state === 'on' || state === 'triggered'
  }
  return !OFF_STATES.has(state)
}

function summaryOf(id: CategoryId, entities: CategoryEntity[], active: number): string {
  const unavailable = entities.filter((e) => e.state === 'unavailable' || e.state === 'unknown').length
  if (id !== 'cameras' && unavailable === entities.length) return 'Stato non disponibile'
  if (id !== 'cameras' && id !== 'energy' && active === 0 && unavailable > 0) return plural(unavailable, 'stato non disponibile', 'stati non disponibili')
  switch (id) {
    case 'lights': return active > 0 ? plural(active, 'accesa', 'accese') : 'Tutto spento'
    case 'climate': return active > 0 ? plural(active, 'attivo', 'attivi') : 'Tutto spento'
    case 'security': return active > 0 ? plural(active, 'da controllare', 'da controllare') : 'Tutto a posto'
    case 'water': return active > 0 ? plural(active, 'attivo', 'attivi') : 'Tutto chiuso'
    case 'cameras': return plural(entities.length, 'videocamera', 'videocamere')
    case 'energy': {
      let watts = 0
      let any = false
      for (const entity of entities) {
        if (entity.attributes?.device_class !== 'power') continue
        const value = Number(entity.state)
        if (!Number.isFinite(value)) continue
        any = true
        watts += entity.attributes?.unit_of_measurement === 'kW' ? value * 1000 : value
      }
      if (!any) return plural(entities.length, 'misura', 'misure')
      return watts >= 1000 ? `${(watts / 1000).toFixed(1).replace('.', ',')} kW` : `${Math.round(watts)} W`
    }
  }
}

/** Categorie presenti, nell'ordine fisso di {@link CATEGORY_ORDER}, ciascuna col suo riassunto. */
export function buildCategories(
  entities: Record<string, CategoryEntity>,
  overrides?: Record<string, DeviceOverride>,
): CategorySummary[] {
  const buckets = new Map<CategoryId, CategoryEntity[]>()
  for (const entity of Object.values(entities)) {
    if (!isConfiguredEntity(entity.entity_id, overrides)) continue
    const id = categoryOf(entity, overrides)
    if (!id) continue
    const list = buckets.get(id) ?? []
    list.push(entity)
    buckets.set(id, list)
  }
  return CATEGORY_ORDER.filter((id) => buckets.has(id)).map((id) => {
    const list = buckets.get(id) ?? []
    const active = id === 'cameras' || id === 'energy' ? 0 : list.filter((entity) => isActive(entity, id)).length
    return { id, label: CATEGORY_LABEL[id], entityIds: list.map((e) => e.entity_id), activeCount: active, summary: summaryOf(id, list, active) }
  })
}
