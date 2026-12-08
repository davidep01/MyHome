import { homeActivityIds } from '../../lib/homeView/activities'
import { useSharedNow } from '../../hooks/useSharedNow'
import { buildAdesso, SAFETY_MORE_KEY } from '../../lib/homeView/adesso'
import { readUsage, usualNow } from '../../lib/cardUsage'
import type { ComposedHomeView } from '../../lib/homeComposition'
import { isDashboardCardEntity } from '../../lib/entityVisibility'
import { useEntityStore } from '../../store/entities'
import { useUIStore } from '../../store/ui'
import { useHomeViewStore } from '../../store/homeView'
import { displayName } from '../../lib/displayName'
import type { DeviceOverride } from '../../api/backend'
import { isPersonalEntity } from '../../lib/guestMode'
import { useGuestMode } from '../../hooks/useGuestMode'

/**
 * Voci dinamiche «Adesso» (palesate, attività, «di solito a quest'ora»): chip a
 * larghezza fissa che stanno in coda alla striscia, dopo il separatore. Non
 * occupano mai spazio sopra i preferiti: la griglia non si sposta quando compaiono.
 */
export function AdessoChips({ composed, overrides, hidden = [] }: { composed: ComposedHomeView; overrides?: Record<string, DeviceOverride>; hidden?: string[] }) {
  const entities = useEntityStore((s) => s.entities)
  const guest = useGuestMode()
  const now = useSharedNow()
  const items = buildAdesso({
    hero: composed.hero,
    surfaced: composed.surfaced ?? composed.hero.filter((s) => s.surfaced),
    activityEntityIds: homeActivityIds(entities, now).filter((id) => isDashboardCardEntity(id, overrides)),
    usual: guest ? [] : usualNow(readUsage(), now).filter((s) => isDashboardCardEntity(s.entityId, overrides)),
    exclude: new Set([...hidden, ...Object.keys(entities).filter((id) => overrides?.[id]?.hero === 'never' || (guest && isPersonalEntity(entities[id] ?? id)))]),
  })
  if (!items.length) return null
  return <>
    <span className="hv-strip-label">Adesso</span>
    {items.map((item) => <button type="button" className="hv-chip hv-chip-adesso" key={item.key} disabled={!item.entityId && item.key !== SAFETY_MORE_KEY}
      onClick={() => {
        if (item.entityId) { useUIStore.getState().setSelectedEntity(item.entityId); return }
        // Voce riassuntiva («Altri N avvisi»): gli avvisi stanno nel Centro di controllo.
        if (item.key !== SAFETY_MORE_KEY) return
        useUIStore.getState().setSelectedEntity(null)
        useHomeViewStore.getState().setControlOpen(true)
      }}>
      <span>{item.key === SAFETY_MORE_KEY ? 'Avvisi' : item.entityId ? overrides?.[item.entityId]?.label ?? displayName(entities[item.entityId]) : item.group?.label ?? 'Attenzione'}</span>
      <small>{item.reason}</small>
    </button>)}
  </>
}
