import type { HassEntity } from 'home-assistant-js-websocket'
import type { AppConfig, DeviceOverride, DoorbellDevice, EntityType, HomeViewConfig, FaceConfig, EntityGroup, LinkedCalendarEvent } from '../../api/backend'
import type { HAArea, HADevice, HAEntityReg } from '../../api/ha-registry'
import { bentoCardSize, bentoLayout } from '../../lib/bentoHome'
import { recordUsage, usageScore, type UsageMap } from '../../lib/cardUsage'
import { describeEntityCard, entityName, type EntityCardModel } from '../../lib/entityCard'
import { dashboardExcludedEntityIds, duplicateSwitchProxyEntityIds } from '../../lib/entityCuration'
import { resolveAreaId } from '../../lib/areaInference'
import { composeLiveHome, noteLiveChanges, pruneChangedAt, type BentoOrderMemory, type HomeChip } from '../../lib/homeComposition'
import { availabilityLabel } from '../../lib/cardAvailability'
import { roomSummary } from '../../lib/roomSummary'
import { plural } from '../../lib/plural'
import { widgetTones } from '../../components/widgets/utils/getRingColorScale'
import { buildRoomsOverview, type RoomOverview } from '../../lib/roomsOverview'
import { resolveShortcutAction, shortcutRequiresHold } from '../../lib/actionShortcuts'
import { stateLabel } from '../../components/widgets/utils/stateLabel'
import { formatExact } from '../../components/widgets/utils/formatWidgetValue'
import { normalizeDoorbells } from '../../lib/doorbell'
import { doorbellTriggered } from '../../lib/doorbellTransitions'
import { selectDashboardCameraIds } from '../../lib/dashboardSelection'
import { buildNowPlaying, nowPlayingWhere, pickNowPlaying, type NowPlaying } from '../../lib/nowPlaying'
import {
  allocateLiveSlots, cameraBudget, cameraFeedLabel, cameraFeedReduce, cameraLiveCapability, snapshotTime,
  type CameraContext, type CameraFeedEvent, type CameraFeedState, type CameraSlotCandidate,
} from '../../lib/cameraFeed'
import { artworkPendingUrl, artworkReduce, type ArtworkEvent, type ArtworkState } from '../../lib/artworkLoader'
import { activeFaces, faceLayout } from '../../lib/homeView/faces'
import { groupFavoritesBySection } from '../../lib/homeView/favorites'
import { seedHomeView } from '../../lib/homeView/seed'
import { buildModularWidgets } from '../../lib/homeView/modularWidgets'
import { isPersonalEntity, isGuestModeActive } from '../../lib/guestMode'
import type { HeroPriority } from '../../lib/composer'
import { buildCategories } from '../../lib/homeView/categories'
import { buildAdesso } from '../../lib/homeView/adesso'
import { usualNow } from '../../lib/cardUsage'
import { getCameraPreviewEntityId, isCameraPreviewAvailable } from '../../api/ha-rest'

/**
 * Kernel S.I.M.I. per l'app Apple TV.
 *
 * tvOS non ha WebKit, quindi l'app non può caricare il kiosk: lo ridisegna in
 * SwiftUI. Le REGOLE però non vengono riscritte in Swift: questo file espone
 * lo stesso codice TypeScript del kiosk (composizione della home, stanze,
 * testi e stati delle card, azioni primarie) e `scripts/build-tvos-kernel.mjs`
 * lo impacchetta in un unico IIFE che l'app esegue con JavaScriptCore.
 *
 * Contratto: input e output sono JSON (stringhe) — il ponte Swift↔JS resta
 * banale e versionato da {@link KERNEL_API_VERSION}. Lo stato fra due calcoli
 * (ordine stabilizzato, cambi visti dal vivo) vive qui dentro, nella stessa
 * JSContext, esattamente come nei ref di `useComposedHome`.
 */
export const KERNEL_API_VERSION = 2

export interface TvRegistry {
  areas: HAArea[]
  devices: HADevice[]
  entities: HAEntityReg[]
}

export interface TvHomeInput {
  entities: Record<string, HassEntity>
  deviceOverrides?: Record<string, DeviceOverride>
  hiddenEntities?: string[]
  /** Campanelli della config: le loro videocamere entrano nella tendina come sul kiosk. */
  doorbells?: DoorbellDevice[]
  registry?: TvRegistry | null
  usage?: UsageMap
  lastInteractionAt?: number
  /** Player scelto dall'utente nel selettore «In riproduzione» (se ancora attivo vince). */
  selectedPlayerId?: string
  /** Ultimo player comandato dal telecomando: a parità di stato vince. */
  lastCommandedPlayerId?: string
  nowMs: number
  connected: boolean
  homeView?: HomeViewConfig
  groups?: EntityGroup[]
  deviceId?: string
  guestMode?: boolean
  weather?: { temp: number; description: string; city?: string }
  calendar?: { events: LinkedCalendarEvent[] }
  photos?: { photos: { url: string }[] }
}

export type TvCardSize = 'S' | 'M' | 'L' | 'XL'

export interface TvCard extends EntityCardModel {
  entityId: string
  areaName?: string
  /** Azione del tasto Select del telecomando, se il dominio ne ha una diretta. */
  primary?: { domain: string; service: string; hold: boolean }
  /** «Non raggiungibile da 3 h» / «Stato sconosciuto»: assente se il dato è valido. */
  availabilityText?: string
}

/** Stanza per la TV: `summary` è il riassunto parlante condiviso col kiosk («2 luci · 21°»). */
export type TvRoom = RoomOverview & { summary?: string }

export interface TvHeroSlot {
  key: string
  entityId?: string
  priority: HeroPriority
  reason: string
  span: number
  size: TvCardSize
  card?: TvCard
}

export interface TvHomeOutput {
  apiVersion: number
  hero: TvHeroSlot[]
  surfaced?: TvHeroSlot[]
  /** `lines`: indici di `hero` riga per riga, già impaginati come `grid-auto-flow: dense`. */
  layout: { cols: number; rows: number; lines: number[][] }
  alerts: HomeChip[]
  quiet: boolean
  rooms: TvRoom[]
  /** Videocamere della tendina (stessa scelta di `CameraMonitoringRow`): mai fra le card. */
  cameras: string[]
  /**
   * Le stesse videocamere, descritte per la home TV (anteprima, capacità live
   * su AVPlayer, stanza). Campo aggiuntivo: un'app che non lo conosce lo ignora.
   */
  cameraTiles?: TvCameraTile[]
  /** «In riproduzione»: player attivi (il primo è quello mostrato) — `nowPlaying.ts`. */
  nowPlaying?: TvNowPlayingSet
  /** «In casa»: 0–5 informazioni utili adesso (aperture, luci, scena serale…). */
  homeInfo?: TvHomeInfo[]
}

export interface TvCameraTile {
  entityId: string
  /** Entità da chiedere a `camera-proxy` (Ring `*_live_view` → `*_snapshot`). */
  previewEntityId: string
  /** La companion snapshot di Ring può esistere prima della prima immagine. */
  previewAvailable: boolean
  name: string
  room?: string
  unavailable: boolean
  /** AVPlayer può mostrare video vero (HLS); false = solo «Istantanea hh:mm». */
  liveCapable: boolean
  webRtcOnly: boolean
  /** Istante dell'ultima immagine dichiarato dall'entità d'anteprima (ms). */
  snapshotAt?: number
}

export type TvNowPlaying = NowPlaying & { where: string }

export interface TvNowPlayingSet {
  active: TvNowPlaying[]
  primary?: TvNowPlaying
}

export type TvHomeInfoKind = 'alert' | 'openings' | 'lights' | 'scene' | 'category'

export interface TvHomeInfo {
  /** Chiave stabile (focus e animazioni non saltano a ogni ricomposizione). */
  key: string
  kind: TvHomeInfoKind
  /** Chiave d'icona condivisa (`CardIcon`). */
  icon: string
  title: string
  detail?: string
  severity: 'danger' | 'warn' | 'info' | 'neutral'
  /** Colore funzionale della categoria (`var(--token)`, stessi toni delle card del kiosk). */
  accentColor?: string
  /** La categoria sta facendo qualcosa (luci accese, clima in funzione). */
  active?: boolean
  entityIds: string[]
  /** Azione proposta: parte solo se l'utente la sceglie. */
  action?: { label: string; domain: string; service: string; entityIds: string[] }
}

export interface TvCameraBadge {
  label: string
  /** true SOLO dopo un avanzamento verificato del flusso. */
  live: boolean
  tone: 'live' | 'snapshot' | 'connecting' | 'lost' | 'paused'
  /** Seconda riga: «Connessione…», «Non disponibile» sotto un'istantanea. */
  detail?: string
}

/** Sul televisore la tendina ha più spazio del tablet (3). */
const TV_CAMERA_LIMIT = 9

/** Domini che sul telecomando si comandano con un click: gli altri aprono il dettaglio. */
const CLICK_DOMAINS = new Set(['light', 'switch', 'input_boolean', 'fan', 'humidifier', 'scene', 'script', 'button', 'input_button', 'automation'])

interface KernelMemory {
  previous: Record<string, HassEntity>
  changedAt: Map<string, number>
  order: BentoOrderMemory
}

const memory: KernelMemory = { previous: {}, changedAt: new Map(), order: { ids: [], at: 0 } }

function areaResolver(registry: TvRegistry | null | undefined, entities: Record<string, HassEntity>, overrides?: Record<string, DeviceOverride>) {
  const areas = [...(registry?.areas ?? [])].sort((a, b) => a.name.localeCompare(b.name))
  const deviceArea = new Map((registry?.devices ?? []).map((d) => [d.id, d.area_id]))
  const entityArea = new Map<string, string>()
  for (const e of registry?.entities ?? []) {
    const areaId = e.area_id ?? (e.device_id ? deviceArea.get(e.device_id) ?? null : null)
    if (areaId) entityArea.set(e.entity_id, areaId)
  }
  const nameById = new Map(areas.map((a) => [a.area_id, a.name]))
  const cache = new Map<string, string | undefined>()
  const areaIdOf = (entityId: string) => {
    if (!registry) return undefined
    if (cache.has(entityId)) return cache.get(entityId)
    const resolved = resolveAreaId({ entity: entities[entityId], areas, registryAreaId: entityArea.get(entityId), manualAreaId: overrides?.[entityId]?.areaId })
    cache.set(entityId, resolved)
    return resolved
  }
  return {
    areas,
    ready: Boolean(registry),
    areaIdOf,
    areaNameOf: (entityId: string) => {
      const id = areaIdOf(entityId)
      return id ? nameById.get(id) : undefined
    },
  }
}

/** Card completa per un'entità: descrizione condivisa + azione del telecomando. */
export function describeTvCard(entity: HassEntity | undefined, entityId: string, override?: DeviceOverride, areaName?: string, nowMs?: number): TvCard {
  const card = describeEntityCard(entity, { entityId, label: override?.label, type: override?.type as EntityType | undefined })
  const domain = entityId.split('.')[0]
  // Stessa risoluzione dominio→servizio (e obbligo di hold) delle azioni rapide del kiosk.
  const shortcut = { id: entityId, label: card.title, entityId }
  const resolved = CLICK_DOMAINS.has(domain) ? resolveShortcutAction(shortcut) : null
  // Cancello/portone a impulso (K08): mai un toggle, sempre pressione prolungata,
  // qualunque sia il dominio reale (un relè `switch` non è in HOLD_DOMAINS).
  const momentary = card.interaction === 'momentary-hold' && resolved
    ? { ...resolved, service: domain === 'button' || domain === 'input_button' ? 'press' : 'turn_on', hold: true }
    : null
  const availabilityText = nowMs === undefined ? null : availabilityLabel(card, nowMs)
  return {
    ...card,
    entityId,
    ...(availabilityText ? { availabilityText } : {}),
    ...(areaName ? { areaName } : {}),
    ...(momentary ? { primary: momentary } : resolved ? { primary: { ...resolved, hold: shortcutRequiresHold(shortcut) } } : {}),
  }
}

/**
 * Righe della griglia bento come le dispone il CSS del kiosk
 * (`grid-auto-flow: dense`): ogni riga prende, nell'ordine, ogni tessera che ci
 * sta ancora. SwiftUI non ha un equivalente: l'app riceve le righe già fatte.
 */
export function packBentoRows(spans: number[], cols: number): number[][] {
  const width = Math.max(1, cols)
  const pending = spans.map((span, index) => ({ index, span: Math.min(Math.max(1, span), width) }))
  const lines: number[][] = []
  while (pending.length) {
    let room = width
    const line: number[] = []
    for (let i = 0; i < pending.length && room > 0;) {
      if (pending[i].span <= room) {
        room -= pending[i].span
        line.push(pending[i].index)
        pending.splice(i, 1)
      } else i += 1
    }
    lines.push(line)
  }
  return lines
}

// ── Videocamere, «In riproduzione», «In casa» (home TV a sezioni) ──────────────

/** Videocamere della home TV: anteprima corretta e capacità live di AVPlayer. */
export function describeTvCameras(
  ids: readonly string[],
  entities: Record<string, HassEntity>,
  overrides?: Record<string, DeviceOverride>,
  areaNameOf?: (entityId: string) => string | undefined,
): TvCameraTile[] {
  return ids.map((entityId): TvCameraTile => {
    const entity = entities[entityId]
    const attrs = (entity?.attributes ?? {}) as Record<string, unknown>
    // Stessa regola del kiosk: Ring `*_live_view` è solo WebRTC, la foto sta in `*_snapshot`.
    const previewEntityId = getCameraPreviewEntityId(entityId)
    const preview = entities[previewEntityId]
    const capability = cameraLiveCapability('tv', {
      entityId,
      ...(typeof attrs.supported_features === 'number' ? { supportedFeatures: attrs.supported_features } : {}),
    })
    const snapshotAt = snapshotTime(preview?.attributes?.timestamp)
    const room = areaNameOf?.(entityId)
    const card = describeEntityCard(entity, { entityId, label: overrides?.[entityId]?.label })
    return {
      entityId,
      previewEntityId,
      previewAvailable: isCameraPreviewAvailable(entityId, previewEntityId, preview?.attributes as Record<string, unknown> | undefined),
      name: card.title,
      ...(room ? { room } : {}),
      unavailable: !entity || entity.state === 'unavailable',
      liveCapable: capability.liveCapable,
      webRtcOnly: capability.webRtcOnly,
      ...(snapshotAt !== null ? { snapshotAt } : {}),
    }
  })
}

/** Player attivi (nascosti ed esclusi in HA a parte): il primo è quello mostrato. */
export function describeTvNowPlaying(
  entities: Record<string, HassEntity>,
  options: { hidden?: ReadonlySet<string>; excluded?: ReadonlySet<string>; overrides?: Record<string, DeviceOverride>; areaNameOf?: (entityId: string) => string | undefined; selectedId?: string; lastCommandedId?: string },
): TvNowPlayingSet {
  const candidates = Object.values(entities).filter((entity) => entity.entity_id.startsWith('media_player.')
    && !options.hidden?.has(entity.entity_id)
    && !options.excluded?.has(entity.entity_id)
    && options.overrides?.[entity.entity_id]?.enabled !== false)
  const set = buildNowPlaying(candidates as unknown as Iterable<{ entity_id: string; state: string; attributes?: Record<string, unknown> }>, {
    ...(options.areaNameOf ? { roomOf: options.areaNameOf } : {}),
    ...(options.lastCommandedId ? { lastCommandedId: options.lastCommandedId } : {}),
  })
  const shown = pickNowPlaying(set, options.selectedId)
  const withWhere = (item: NowPlaying): TvNowPlaying => ({ ...item, where: nowPlayingWhere(item) })
  // Il player scelto va in testa: la tile mostra sempre `active[0]` = `primary`.
  const active = shown ? [shown, ...set.active.filter((item) => item.playerId !== shown.playerId)] : set.active
  return { active: active.map(withWhere), ...(shown ? { primary: withWhere(shown) } : {}) }
}

const OPENING_CLASSES = new Set(['door', 'window', 'garage_door', 'opening', 'gate'])
/** Scene «da sera» riconoscibili dal nome, se l'uso appreso non ne indica una. */
const EVENING_SCENE = /\b(sera|serata|notte|buonanotte|cena|relax|film|cinema|tv)\b/i
export const TV_HOME_INFO_MAX = 5
const TV_HOME_INFO_MIN = 3

function listNames(names: string[], max = 3): string {
  const shown = names.slice(0, max).join(', ')
  return names.length > max ? `${shown} e altre ${names.length - max}` : shown
}

export interface TvHomeInfoInput {
  entities: Record<string, HassEntity>
  overrides?: Record<string, DeviceOverride>
  hidden?: ReadonlySet<string>
  alerts: HomeChip[]
  usage?: UsageMap
  nowMs: number
}

/**
 * «In casa»: poche righe leggibili dal divano, solo con dati che esistono.
 * Riusa avvisi e suggerimenti del composer (`computeInsights`), categorie
 * (`buildCategories`) e «di solito a quest'ora» (`buildAdesso` + `usualNow`).
 * Non comanda nulla: le azioni partono solo se l'utente le sceglie.
 */
export function buildTvHomeInfo(input: TvHomeInfoInput): TvHomeInfo[] {
  const { entities, overrides } = input
  const name = (id: string) => describeEntityCard(entities[id], { entityId: id, label: overrides?.[id]?.label, type: overrides?.[id]?.type as EntityType | undefined }).title
  const items: TvHomeInfo[] = []
  const covered = new Set<string>()

  for (const chip of input.alerts) {
    chip.entityIds.forEach((id) => covered.add(id))
    items.push({
      key: `alert:${chip.id}`,
      kind: 'alert',
      icon: chip.severity === 'danger' ? 'Siren' : 'AnimShield',
      title: chip.label,
      severity: chip.severity,
      entityIds: chip.entityIds,
      ...(chip.action ? { action: chip.action } : {}),
    })
  }

  const categories = buildCategories(entities as Record<string, { entity_id: string; state: string; attributes?: Record<string, unknown> }>, overrides)
  const security = categories.find((c) => c.id === 'security')
  const openings = (security?.entityIds ?? []).filter((id) => {
    const entity = entities[id]
    return id.startsWith('binary_sensor.') && entity?.state === 'on'
      && OPENING_CLASSES.has(String(entity.attributes?.device_class ?? '')) && !covered.has(id) && !input.hidden?.has(id)
  })
  if (openings.length) {
    items.push({
      key: 'openings',
      kind: 'openings',
      icon: 'DoorOpen',
      title: openings.length === 1 ? `${name(openings[0])}: aperta` : plural(openings.length, 'apertura aperta', 'aperture aperte'),
      ...(openings.length > 1 ? { detail: listNames(openings.map(name)) } : {}),
      severity: 'warn',
      entityIds: openings,
    })
  }

  const lights = categories.find((c) => c.id === 'lights')
  const lightsOn = (lights?.entityIds ?? []).filter((id) => entities[id]?.state === 'on' && !input.hidden?.has(id))
  if (lightsOn.length) {
    items.push({
      key: 'lights',
      kind: 'lights',
      icon: 'AnimLightbulb',
      title: lightsOn.length === 1 ? `${name(lightsOn[0])}: accesa` : `${plural(lightsOn.length, 'luce accesa', 'luci accese')}`,
      ...(lightsOn.length > 1 ? { detail: listNames(lightsOn.map(name)) } : {}),
      severity: 'info',
      accentColor: widgetTones.light.color,
      active: true,
      entityIds: lightsOn,
      action: { label: lightsOn.length === 1 ? 'Spegni' : 'Spegni tutte', domain: 'homeassistant', service: 'turn_off', entityIds: lightsOn },
    })
  }

  // Scena: prima ciò che di solito si usa a quest'ora, poi una scena «da sera» dopo le 18.
  const isScene = (id: string) => id.startsWith('scene.') || id.startsWith('script.')
  const usual = buildAdesso({ usual: usualNow(input.usage ?? {}, input.nowMs), ...(input.hidden ? { exclude: input.hidden } : {}), max: 10 })
    .find((item) => item.kind === 'usual' && item.entityId && isScene(item.entityId) && entities[item.entityId])
  const hour = new Date(input.nowMs).getHours()
  const evening = hour >= 18 && hour <= 23
    ? Object.keys(entities).filter((id) => id.startsWith('scene.') && overrides?.[id]?.enabled === true && !input.hidden?.has(id))
      .sort().find((id) => EVENING_SCENE.test(`${id.replace(/[._]/g, ' ')} ${name(id)}`))
    : undefined
  const sceneId = usual?.entityId ?? evening
  if (sceneId) {
    const domain = sceneId.split('.')[0]
    items.push({
      key: `scene:${sceneId}`,
      kind: 'scene',
      icon: 'AnimSparkles',
      title: name(sceneId),
      detail: usual ? usual.reason : 'Scena serale',
      severity: 'neutral',
      entityIds: [sceneId],
      action: { label: 'Attiva', domain, service: 'turn_on', entityIds: [sceneId] },
    })
  }

  // Riempitivo onesto: i riassunti delle categorie attivate, mai inventati.
  const CATEGORY_ICON: Record<string, string> = { climate: 'AnimThermometer', security: 'AnimShield', water: 'AnimDroplet', energy: 'AnimZap' }
  for (const category of categories) {
    if (items.length >= TV_HOME_INFO_MIN) break
    if (!CATEGORY_ICON[category.id]) continue
    const active = category.activeCount > 0
    const cooling = category.entityIds.some((id) => {
      const entity = entities[id]
      return entity?.attributes?.hvac_action === 'cooling' || entity?.state === 'cool'
    })
    const tone = category.id === 'climate' ? (cooling ? widgetTones.cool : widgetTones.heat)
      : category.id === 'water' ? widgetTones.water
        : category.id === 'energy' ? widgetTones.energy
          : widgetTones.ok
    items.push({
      ...(active || category.id === 'security' ? { accentColor: tone.color } : {}),
      active,
      key: `category:${category.id}`,
      kind: 'category',
      icon: CATEGORY_ICON[category.id],
      title: category.label,
      detail: category.summary,
      severity: 'neutral',
      entityIds: category.entityIds,
    })
  }
  return items.slice(0, TV_HOME_INFO_MAX)
}

/**
 * Badge della tile camera. «In diretta» SOLO con avanzamento verificato; un
 * fermo immagine è sempre «Istantanea hh:mm» (mai spacciato per diretta).
 */
export function tvCameraBadge(state: CameraFeedState, snapshotAt: number | null): TvCameraBadge {
  const still = snapshotAt !== null ? cameraFeedLabel({ kind: 'snapshot', at: snapshotAt }) : null
  switch (state.kind) {
    case 'live': return { label: cameraFeedLabel(state), live: true, tone: 'live' }
    case 'snapshot': return { label: cameraFeedLabel(state.at === null && snapshotAt !== null ? { kind: 'snapshot', at: snapshotAt } : state), live: false, tone: 'snapshot' }
    case 'connecting': return still ? { label: still, live: false, tone: 'snapshot', detail: 'Connessione…' } : { label: 'Connessione…', live: false, tone: 'connecting' }
    case 'lost': return still ? { label: still, live: false, tone: 'lost', detail: 'Non disponibile' } : { label: 'Non disponibile', live: false, tone: 'lost' }
    case 'paused': return still ? { label: still, live: false, tone: 'snapshot' } : { label: 'In pausa', live: false, tone: 'paused' }
  }
}

/** Quali camere possono avere il live adesso sulla TV (budget `cameraBudget('tv')`). */
export function allocateTvLiveSlots(candidates: readonly CameraSlotCandidate[], context: CameraContext): string[] {
  return allocateLiveSlots(candidates, context, cameraBudget('tv'))
}

/** Compone la home dell'Apple TV. Stessa regola del kiosk: vedi `composeLiveHome`. */
function composeTvBase(input: TvHomeInput): TvHomeOutput {
  const { entities, deviceOverrides } = input
  noteLiveChanges(memory.changedAt, memory.previous, entities, input.nowMs)
  memory.previous = entities
  pruneChangedAt(memory.changedAt, input.nowMs)

  const areas = areaResolver(input.registry, entities, deviceOverrides)
  const excluded = new Set<string>([
    ...dashboardExcludedEntityIds(input.registry?.entities ?? []),
    ...duplicateSwitchProxyEntityIds(entities),
  ])
  const { view, order } = composeLiveHome({
    entities,
    connected: input.connected,
    hydrated: input.connected,
    deviceOverrides,
    hidden: new Set(input.hiddenEntities ?? []),
    excluded,
    areaNameOf: areas.areaNameOf,
    areaIdOf: areas.areaIdOf,
    nowMs: input.nowMs,
    usage: input.usage ?? {},
    lastInteractionAt: input.lastInteractionAt ?? 0,
    changedAt: memory.changedAt,
    previousOrder: memory.order,
    favorites: input.homeView?.favorites,
  })
  memory.order = order
  const hidden = new Set(input.hiddenEntities ?? [])

  const layout = bentoLayout(view.hero.length)
  const cameras = selectDashboardCameraIds(entities, {
    hiddenEntities: input.hiddenEntities,
    overrides: deviceOverrides,
    preferredEntityIds: (input.doorbells ?? [])
      .filter((bell) => bell.active !== false && bell.cameraEntityId)
      .map((bell) => bell.cameraEntityId!),
    limit: TV_CAMERA_LIMIT,
  })
  const hero = view.hero.map((slot, index): TvHeroSlot => {
    const span = layout.spans[index] ?? 1
    const id = slot.entityId
    return {
      key: slot.key,
      ...(id ? { entityId: id } : {}),
      priority: slot.priority,
      reason: slot.reason,
      span,
      size: bentoCardSize(span, layout),
      ...(id ? { card: describeTvCard(entities[id], id, deviceOverrides?.[id], areas.areaNameOf(id), input.nowMs) } : {}),
    }
  })
  return {
    apiVersion: KERNEL_API_VERSION,
    hero,
    surfaced: view.surfaced?.map((slot): TvHeroSlot => ({ key: slot.key, entityId: slot.entityId, priority: slot.priority,
      reason: slot.reason, span: 1, size: 'S', ...(slot.entityId ? { card: describeTvCard(entities[slot.entityId], slot.entityId, deviceOverrides?.[slot.entityId], areas.areaNameOf(slot.entityId), input.nowMs) } : {}) })),
    layout: { cols: layout.cols, rows: layout.rows, lines: packBentoRows(hero.map((slot) => slot.span), layout.cols) },
    alerts: view.alerts,
    quiet: view.quiet,
    rooms: buildRoomsOverview(entities, deviceOverrides, areas.areas, areas.areaIdOf, areas.ready)
      .map((room): TvRoom => ({ ...room, summary: roomSummary(room) })),
    cameras,
    cameraTiles: describeTvCameras(cameras, entities, deviceOverrides, areas.areaNameOf),
    nowPlaying: describeTvNowPlaying(entities, {
      hidden,
      excluded,
      overrides: deviceOverrides,
      areaNameOf: areas.areaNameOf,
      ...(input.selectedPlayerId ? { selectedId: input.selectedPlayerId } : {}),
      ...(input.lastCommandedPlayerId ? { lastCommandedId: input.lastCommandedPlayerId } : {}),
    }),
    homeInfo: buildTvHomeInfo({ entities, overrides: deviceOverrides, hidden, alerts: view.alerts, usage: input.usage, nowMs: input.nowMs }),
  }
}

/** API v2: le regole HomeView restano TypeScript, Swift disegna soltanto. */
export interface TvFavoriteSection {
  id: string
  title: string
  cols: number
  rows: number
  items: (TvHeroSlot & { row: number; col: number; rowSpan: number })[]
}
export interface TvFaceModel {
  id: string
  kind: FaceConfig['kind']
  style?: string
  title: string
  cols: number
  rows: number
  slots: TvHeroSlot[]
  cameraIds: string[]
  widgets: { id: string; title: string; value: string; entityId?: string }[]
  photoUrl?: string
}
export interface TvHomeViewOutput extends TvHomeOutput {
  sections: TvFavoriteSection[]
  adesso: TvHeroSlot[]
  categories: ReturnType<typeof buildCategories>
  faces: TvFaceModel[]
  appearance: { mode: string; tint: string }
  guestMode: boolean
  scenes: TvCard[]
}

export function composeHomeView(input: TvHomeInput): TvHomeViewOutput {
  const guest = input.guestMode === true
  const hidden = new Set(input.hiddenEntities ?? [])
  const entities = Object.fromEntries(Object.entries(input.entities).filter(([id]) => !hidden.has(id)
    && !(guest && (isPersonalEntity(input.entities[id]) || id.startsWith('camera.')))))
  const base = composeTvBase({ ...input, entities, doorbells: guest ? [] : input.doorbells })
  const areas = areaResolver(input.registry, entities, input.deviceOverrides)
  const config = input.homeView ?? seedHomeView({ entityIds: Object.keys(entities), deviceOverrides: input.deviceOverrides,
    groupIds: input.groups?.map((group) => group.id),
    learnedOrder: base.hero.flatMap((s) => s.entityId ? [s.entityId] : []), cameraIds: base.cameras })
  const groups = new Map((input.groups ?? []).map((group) => [`group:${group.id}`, group]))
  const groupMembers = (id: string) => (groups.get(id)?.entityIds ?? []).filter((member) => entities[member])
  const exists = (id: string) => Boolean(entities[id]) || groupMembers(id).length > 0
  const describe = (id: string) => {
    const group = groups.get(id)
    if (!group) return describeTvCard(entities[id], id, input.deviceOverrides?.[id], areas.areaNameOf(id), input.nowMs)
    const members = groupMembers(id)
    const active = members.filter((member) => entities[member].state === 'on').length
    const first = members[0]
    const card = describeTvCard(entities[first], first, input.deviceOverrides?.[first], areas.areaNameOf(first), input.nowMs)
    return { ...card, entityId: id, title: group.label, primary: undefined, isActive: active > 0,
      state: active > 0 ? plural(active, 'acceso', 'accesi') : 'Tutto spento', value: undefined, unit: undefined, percent: undefined }
  }
  const cardSlot = (id: string, size = 'S', reason = 'Preferito'): TvHeroSlot => ({ key: id, entityId: id,
    priority: 4, reason, span: size === 'S' ? 1 : 2, size: size as TvCardSize,
    card: describe(id) })
  const validFavorites = config.favorites.filter((f) => exists(f.id) && !hidden.has(f.id))
  const sections = groupFavoritesBySection(validFavorites, (id) => areas.areaIdOf(groupMembers(id)[0] ?? id), 4, config.sectionOrder).map((section): TvFavoriteSection => {
    // Dense bento con span di riga: nessuna riga artificiale in Swift.
    const occupied = new Set<string>()
    let rows = 0
    const items = section.favorites.map(({ favorite, colSpan, rowSpan }) => {
      let row = 0
      let col: number
      search: for (; ; row += 1) {
        for (col = 0; col <= 4 - colSpan; col += 1) {
          let free = true
          for (let y = row; y < row + rowSpan; y += 1) for (let x = col; x < col + colSpan; x += 1) if (occupied.has(`${x}:${y}`)) free = false
          if (free) break search
        }
      }
      for (let y = row; y < row + rowSpan; y += 1) for (let x = col; x < col + colSpan; x += 1) occupied.add(`${x}:${y}`)
      rows = Math.max(rows, row + rowSpan)
      return { ...cardSlot(favorite.id, favorite.size), row, col, rowSpan }
    })
    return { id: section.areaId, title: areas.areas.find((a) => a.area_id === section.areaId)?.name ?? 'Altri dispositivi', cols: 4, rows, items }
  })
  const suggestionExcluded = new Set([...hidden, ...Object.keys(entities).filter((id) => input.deviceOverrides?.[id]?.hero === 'never' || input.deviceOverrides?.[id]?.enabled === false)])
  const adesso = buildAdesso({ hero: base.hero, surfaced: (base.surfaced ?? []).map((s) => ({ ...s, surfaced: 'on' as const })),
    usual: guest ? [] : usualNow(input.usage ?? {}, input.nowMs), exclude: suggestionExcluded })
    .flatMap((item) => item.entityId && entities[item.entityId] ? [cardSlot(item.entityId, 'S', item.reason)] : [])
  const titles: Record<FaceConfig['kind'], string> = { homeModular: 'Casa', modular: 'Modular', clock: 'Orologio', photos: 'Cornice', weather: 'Meteo', calendar: 'Agenda', homeCamera: 'Videocamere' }
  const faces = activeFaces(config, input.deviceId).flatMap((face): TvFaceModel[] => {
    if (guest && ['photos', 'calendar', 'homeCamera'].includes(face.kind)) return []
    if (face.kind === 'weather' && !input.weather) return []
    if (face.kind === 'calendar' && !input.calendar?.events.length) return []
    if (face.kind === 'photos' && !input.photos?.photos.length) return []
    const ids = (face.slots ?? validFavorites.map((f) => f.id)).filter(exists).slice(0, 6)
    const cameraIds = (face.cameraIds ?? base.cameras).filter((id) => base.cameras.includes(id))
    const grid = faceLayout('wide', face.kind, face.kind === 'homeCamera' ? cameraIds.length : ids.length)
    const widgetIds = face.kind === 'modular' ? (face.widgets ?? ['clock', 'weather', 'media', 'energy']).slice(0, 4)
      : face.kind === 'weather' ? ['weather'] : face.kind === 'calendar' ? ['calendar'] : []
    return [{ id: face.id, kind: face.kind, style: face.style, title: titles[face.kind], ...grid,
      slots: face.kind === 'homeModular' ? ids.map((id) => cardSlot(id)) : [], cameraIds,
      widgets: buildModularWidgets({ widgets: widgetIds as FaceConfig['widgets'], entities, now: input.nowMs, guest,
        weather: input.weather, events: input.calendar?.events }).map((widget) => ({ id: widget.id, title: widget.label,
          value: [widget.value, widget.detail].filter(Boolean).join(' · '), ...(widget.entityId ? { entityId: widget.entityId } : {}) })),
      ...(face.kind === 'photos' ? { photoUrl: input.photos?.photos[Math.floor(input.nowMs / 60_000) % (input.photos?.photos.length || 1)]?.url } : {}) }]
  })
  if (!faces.length) faces.push({ id: 'guest-clock', kind: 'clock', title: 'Orologio', cols: 1, rows: 1, slots: [], cameraIds: [], widgets: [] })
  const prefs = input.deviceId ? config.devices?.[input.deviceId] : undefined
  return { ...base, sections, adesso, categories: buildCategories(entities, input.deviceOverrides), faces,
    guestMode: guest, appearance: { mode: prefs?.appearance ?? config.appearance ?? 'auto', tint: prefs?.tint ?? config.tint ?? 'blue' },
    scenes: Object.values(entities).filter((e) => /^(scene|script)\./.test(e.entity_id) && input.deviceOverrides?.[e.entity_id]?.enabled === true)
      .map((e) => describeTvCard(e, e.entity_id, input.deviceOverrides?.[e.entity_id], areas.areaNameOf(e.entity_id), input.nowMs)) }
}

export interface TvDoorbellInput {
  doorbells?: DoorbellDevice[]
  entities: Record<string, HassEntity>
  nowMs: number
}

export interface TvDoorbellRing {
  id: string
  name: string
  entityId: string
  cameraEntityId?: string
}

/** Ultimo stato visto per ogni entità-campanello: una suonata è una TRANSIZIONE. */
const doorbellPrevious = new Map<string, string | undefined>()

/**
 * Suonate del campanello fra la chiamata precedente e questa. Stessa regola del
 * kiosk (`doorbellTriggered`): `event.*` con timestamp nuovo e recente, oppure
 * `binary_sensor` che entra in uno stato attivo. La prima osservazione non suona.
 */
export function detectDoorbellRings(input: TvDoorbellInput): TvDoorbellRing[] {
  const rings: TvDoorbellRing[] = []
  for (const bell of normalizeDoorbells({ doorbells: input.doorbells ?? [] } as AppConfig)) {
    const entity = input.entities[bell.entityId]
    const state = entity?.state
    const seen = doorbellPrevious.has(bell.entityId)
    const previous = doorbellPrevious.get(bell.entityId)
    doorbellPrevious.set(bell.entityId, state)
    if (!seen) continue
    if (doorbellTriggered(bell.entityId, previous, state, entity?.last_changed, input.nowMs)) {
      rings.push({ id: bell.id, name: bell.name, entityId: bell.entityId, ...(bell.cameraEntityId ? { cameraEntityId: bell.cameraEntityId } : {}) })
    }
  }
  return rings
}

/** Dimentica la memoria (cambio di server o di casa). */
export function resetKernel(): void {
  memory.previous = {}
  memory.changedAt = new Map()
  memory.order = { ids: [], at: 0 }
  doorbellPrevious.clear()
}

// ── Ponte JSON per JavaScriptCore ───────────────────────────────────────────

function parse<T>(json: string): T {
  return JSON.parse(json) as T
}

/** API globale esposta come `globalThis.MyHomeKernel` nel bundle IIFE. */
export const MyHomeKernel = {
  apiVersion: KERNEL_API_VERSION,
  guestMode: (id: string, entitiesJson: string): boolean => isGuestModeActive(id, parse<Record<string, HassEntity>>(entitiesJson)),
  describeCamera: (id: string, entitiesJson: string): string => JSON.stringify(describeTvCameras([id], parse<Record<string, HassEntity>>(entitiesJson))[0]),
  personalEntity: (entityJson: string): boolean => isPersonalEntity(parse<HassEntity>(entityJson)),
  composeHomeView: (inputJson: string): string => JSON.stringify(composeHomeView(parse<TvHomeInput>(inputJson))),
  describeCard: (entityJson: string, entityId: string, overrideJson: string, nowMs?: number): string =>
    JSON.stringify(describeTvCard(
      parse<HassEntity | null>(entityJson) ?? undefined,
      entityId,
      parse<DeviceOverride | null>(overrideJson) ?? undefined,
      undefined,
      typeof nowMs === 'number' ? nowMs : undefined,
    )),
  recordUsage: (usageJson: string, entityId: string, nowMs: number): string =>
    JSON.stringify(recordUsage(parse<UsageMap>(usageJson) ?? {}, entityId, nowMs)),
  usageScore: (usageJson: string, entityId: string, nowMs: number): number =>
    usageScore((parse<UsageMap>(usageJson) ?? {})[entityId], nowMs),
  detectDoorbellRings: (inputJson: string): string => JSON.stringify(detectDoorbellRings(parse<TvDoorbellInput>(inputJson))),
  stateLabel: (state: string): string => stateLabel(state),
  formatExact: (value: number, source: string): string => formatExact(value, source),
  entityName: (entityJson: string, fallback: string): string =>
    entityName(parse<HassEntity | null>(entityJson) ?? undefined, fallback || undefined),
  /** Transizione del flusso di una camera (`cameraFeed.ts`): stato e evento in JSON. */
  cameraFeedReduce: (stateJson: string, eventJson: string): string =>
    JSON.stringify(cameraFeedReduce(parse<CameraFeedState>(stateJson), parse<CameraFeedEvent>(eventJson))),
  cameraBadge: (stateJson: string, snapshotAt: number | null): string =>
    JSON.stringify(tvCameraBadge(parse<CameraFeedState>(stateJson), typeof snapshotAt === 'number' && Number.isFinite(snapshotAt) ? snapshotAt : null)),
  allocateLiveSlots: (candidatesJson: string, context: string): string =>
    JSON.stringify(allocateTvLiveSlots(parse<CameraSlotCandidate[]>(candidatesJson), context === 'fullscreen' ? 'fullscreen' : 'grid')),
  /** Copertina «In riproduzione» (`artworkLoader.ts`): stato e evento in JSON. */
  artworkReduce: (stateJson: string, eventJson: string): string =>
    JSON.stringify(artworkReduce(parse<ArtworkState>(stateJson), parse<ArtworkEvent>(eventJson))),
  artworkPendingUrl: (stateJson: string): string | null => artworkPendingUrl(parse<ArtworkState>(stateJson)),
  reset: resetKernel,
}
