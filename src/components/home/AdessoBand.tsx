import { homeActivityIds } from '../../lib/homeView/activities'
import { useSharedNow } from '../../hooks/useSharedNow'
import { buildAdesso } from '../../lib/homeView/adesso'
import { readUsage, usualNow } from '../../lib/cardUsage'
import type { ComposedHomeView } from '../../lib/homeComposition'
import { isDashboardCardEntity } from '../../lib/entityVisibility'
import { useEntityStore } from '../../store/entities'
import { useUIStore } from '../../store/ui'
import { displayName } from '../../lib/displayName'
import type { DeviceOverride } from '../../api/backend'
import { isPersonalEntity } from '../../lib/guestMode'
import { useGuestMode } from '../../hooks/useGuestMode'

/** Fascia informativa: le palesate non entrano mai fra i preferiti. */
export function AdessoBand({ composed, overrides, hidden = [] }: { composed: ComposedHomeView; overrides?: Record<string, DeviceOverride>; hidden?: string[] }) {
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
  return <section aria-label="Adesso" className="hv-adesso">
    <h2 className="hv-home-heading">Adesso</h2>
    <div className="hv-adesso-items">{items.map((item) => <button type="button" className="hv-adesso-item" key={item.key} disabled={!item.entityId}
      onClick={() => item.entityId && useUIStore.getState().setSelectedEntity(item.entityId)}>
      <span>{item.entityId ? overrides?.[item.entityId]?.label ?? displayName(entities[item.entityId]) : item.group?.label ?? 'Attenzione'}</span>
      <small>{item.reason}</small>
    </button>)}</div>
  </section>
}
