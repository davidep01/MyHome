import { composeHome, type AlertChip, type ComposerEntity, type HeroSlot } from './composer'
import { isEntityActive, normalizeEntityName, rankBentoEntities, settleBentoOrder, SURFACE_RECENT_MS, surfacedEntityIds } from './bentoHome'
import { usageScore, type UsageMap } from './cardUsage'
import { entityName } from './entityCard'
import { isRenderableDomain } from '../components/home/layers/makeRoomEntity'
import { computeInsights, type InsightAction } from './insights'
import { isDashboardCardEntity } from './entityVisibility'
import type { DeviceOverride, HomeFavorite } from '../api/backend'

/**
 * Composizione della home dinamica — PURA. È il cuore di `useComposedHome`
 * (kiosk) ed è lo stesso codice che l'app Apple TV esegue in JavaScriptCore
 * (`src/platform/tvos/kernel.ts`): una sola regola per "cosa compare, in che
 * ordine, con che taglia", su ogni schermo di casa.
 *
 * Lo stato che deve sopravvivere fra un calcolo e l'altro (ordine stabilizzato,
 * istanti in cui il client ha VISTO cambiare uno stato) entra ed esce come
 * dato: nessun ref, nessuno store, nessun `localStorage` qui dentro.
 */

/** Chip dell'header: anomalia del composer o suggerimento con azione proposta. */
export type HomeChip = AlertChip & { action?: InsightAction }

export interface ComposedHomeView {
  hero: HeroSlot[]
  /**
   * Card che si palesano, SOLO con i preferiti (Home View): escono dalla griglia
   * e alimentano la fascia Adesso. Senza preferiti restano dentro `hero`, con `surfaced`.
   */
  surfaced?: HeroSlot[]
  alerts: HomeChip[]
  quiet: boolean
}

/** La home si riordina solo dopo 90s senza tocchi, e al massimo una volta al minuto. */
export const SETTLE_AFTER_MS = 90_000
export const MIN_REORDER_INTERVAL_MS = 60_000

export interface BentoOrderMemory {
  ids: string[]
  at: number
}

export interface LiveHomeInput {
  entities: Record<string, ComposerEntity>
  connected: boolean
  hydrated?: boolean
  deviceOverrides?: Record<string, DeviceOverride>
  /** Nascoste esplicitamente dall'utente: non si palesano mai. */
  hidden: ReadonlySet<string>
  /** Escluse dal registry HA (nascoste, disattivate, diagnostiche) e relè duplicati. */
  excluded?: ReadonlySet<string>
  areaNameOf: (entityId: string) => string | undefined
  areaIdOf: (entityId: string) => string | undefined
  nowMs: number
  /** Uso appreso su QUESTO schermo (`cardUsage`). */
  usage: UsageMap
  /** Ultimo tocco su una card qualsiasi: la home non si riordina mentre la usi. */
  lastInteractionAt: number
  /** entityId → istante in cui il client ha visto cambiare lo stato (già potato a {@link SURFACE_RECENT_MS}). */
  changedAt: ReadonlyMap<string, number>
  previousOrder: BentoOrderMemory
  /**
   * Preferiti della Home View. Se presenti (almeno uno) l'ordine della griglia è
   * quello dei preferiti e NON cambia più con l'uso; assenti = comportamento legacy.
   */
  favorites?: readonly HomeFavorite[]
}

export interface LiveHomeResult {
  view: ComposedHomeView
  order: BentoOrderMemory
}

/** Toglie dalla mappa i cambi più vecchi della finestra delle card che si palesano. */
export function pruneChangedAt(changedAt: Map<string, number>, nowMs: number): void {
  for (const [id, at] of changedAt) if (nowMs - at > SURFACE_RECENT_MS) changedAt.delete(id)
}

/**
 * Registra le transizioni viste dal vivo fra due snapshot. Il primo snapshot
 * (previous vuoto) non è un "cambio": un riavvio di HA non fa comparire tutto.
 */
export function noteLiveChanges(
  changedAt: Map<string, number>,
  previous: Record<string, ComposerEntity>,
  next: Record<string, ComposerEntity>,
  atMs: number,
): void {
  if (Object.keys(previous).length === 0) return
  for (const [id, entity] of Object.entries(next)) {
    const old = previous[id]
    if (old && old !== entity && old.state !== entity.state) changedAt.set(id, atMs)
  }
}

/**
 * TUTTI i dispositivi scelti nel wizard, preceduti dalle P0 di sicurezza del
 * composer (visibili anche su dispositivi non configurati), più le card che si
 * PALESANO (`surfacedEntityIds`). Ordine per `rankBentoEntities` — uso
 * appreso, attività in corso, categoria — stabilizzato da `settleBentoOrder`.
 */
export function composeLiveHome(input: LiveHomeInput): LiveHomeResult {
  const { entities, deviceOverrides, nowMs } = input
  const all = Object.values(entities)
  // Il composer riceve TUTTE le entità: decide lui cosa diventa card (solo il
  // configurato) e cosa resta comunque visibile (le P0 di sicurezza, il
  // riepilogo offline). Filtrare qui spegnerebbe gli allarmi sui dispositivi
  // non ancora configurati.
  const raw = composeHome(all, {
    areaNameOf: input.areaNameOf,
    heroOf: (id) => deviceOverrides?.[id]?.hero,
    showWhenActive: (id) => deviceOverrides?.[id]?.showWhenActive === true,
    isConfigured: (id) => isDashboardCardEntity(id, deviceOverrides),
    now: new Date(nowMs),
  })
  const safety = raw.hero.filter((slot) => slot.priority === 0)
  const safetyIds = new Set(safety.map((slot) => slot.entityId))
  const usageOf = (id: string) => usageScore(input.usage[id], nowMs)
  const activeOf = (id: string) => isEntityActive(entities[id])
  const configured = Object.keys(entities).filter((id) =>
    isDashboardCardEntity(id, deviceOverrides)
    && isRenderableDomain(id)
    && deviceOverrides?.[id]?.hero !== 'never'
    && !safetyIds.has(id))
  const surfaced = surfacedEntityIds(all, {
    nowMs,
    isConfigured: (id) => isDashboardCardEntity(id, deviceOverrides),
    isExcluded: (id) => Boolean(input.excluded?.has(id)) || safetyIds.has(id) || !isRenderableDomain(id) || deviceOverrides?.[id]?.hero === 'never',
    changedAt: (id) => input.changedAt.get(id),
    isHidden: (id) => input.hidden.has(id),
    configuredNames: new Set(configured.flatMap((id) => [entities[id]?.attributes?.friendly_name, deviceOverrides?.[id]?.label]).filter(Boolean).map(normalizeEntityName)),
  })
  const surfacedSet = new Set(surfaced)
  const surfacedSlot = (id: string): HeroSlot => {
    const kind = activeOf(id) ? 'on' as const : 'changed' as const
    return { key: id, entityId: id, priority: 4, surfaced: kind, reason: kind === 'on' ? 'Appena acceso' : 'Cambiato da poco' }
  }
  const favoriteIds = (input.favorites ?? []).map((favorite) => favorite.id)
  let hero: HeroSlot[]
  let surfacedSlots: HeroSlot[] | undefined
  let order: BentoOrderMemory
  if (input.favorites !== undefined) {
    // Home View: l'ordine è dei preferiti e non si tocca mai; l'uso non conta.
    // Le palesate non entrano nella griglia: vanno solo nella fascia Adesso.
    const seen = new Set<string>()
    const favorites = favoriteIds.filter((id) => {
      if (seen.has(id) || safetyIds.has(id)) return false
      seen.add(id)
      return id.startsWith('group:') || Boolean(entities[id])
    })
    hero = [
      ...safety,
      ...favorites.map((id): HeroSlot => ({
        key: id,
        ...(id.startsWith('group:') ? {} : { entityId: id }),
        priority: 4,
        reason: activeOf(id) ? 'In funzione' : 'Preferito',
      })),
    ]
    surfacedSlots = surfaced.filter((id) => !seen.has(id)).map(surfacedSlot)
    order = input.previousOrder
  } else {
    // Configurate e di passaggio nello stesso ordine per peso: un dispositivo appena acceso pesa come due tocchi.
    const nameOf = (id: string) => entityName(entities[id] as Parameters<typeof entityName>[0], deviceOverrides?.[id]?.label)
    const weighted = rankBentoEntities([...configured, ...surfaced], { nameOf, usageOf, activeOf })
    const canReorder = nowMs - input.lastInteractionAt >= SETTLE_AFTER_MS
      && nowMs - input.previousOrder.at >= MIN_REORDER_INTERVAL_MS
    const ordered = settleBentoOrder(input.previousOrder.ids, weighted, canReorder)
    order = ordered.join() !== input.previousOrder.ids.join() ? { ids: ordered, at: nowMs } : input.previousOrder
    hero = [
      ...safety,
      ...ordered.map((id): HeroSlot => {
        const surfacedKind = surfacedSet.has(id) ? (activeOf(id) ? 'on' as const : 'changed' as const) : undefined
        return {
          key: id,
          entityId: id,
          priority: 4,
          ...(surfacedKind ? { surfaced: surfacedKind } : {}),
          reason: surfacedKind === 'on' ? 'Appena acceso' : surfacedKind === 'changed' ? 'Cambiato da poco'
            : usageOf(id) >= 1 ? 'Usata spesso' : activeOf(id) ? 'In funzione' : 'Configurato',
        }
      }),
    ]
  }
  const insights = input.connected && input.hydrated !== false ? computeInsights(
    all.filter((e) => isDashboardCardEntity(e.entity_id, deviceOverrides)),
    { areaIdOf: input.areaIdOf, nowMs },
  ) : []
  return { view: { hero, ...(surfacedSlots ? { surfaced: surfacedSlots } : {}), alerts: [...raw.alerts, ...insights], quiet: hero.length === 0 && !(surfacedSlots?.length) }, order }
}
