import { useMemo, type CSSProperties } from 'react'
import type { DeviceOverride, EntityGroup, HomeFavorite } from '../../api/backend'
import { useAreaIndex } from '../../hooks/useAreaIndex'
import { groupFavoritesBySection, OTHER_SECTION } from '../../lib/homeView/favorites'
import { useEntityStore } from '../../store/entities'
import { EntityCard } from '../widgets/WidgetGrid'
import { GroupCard } from '../widgets/GroupCard'
import { WidgetErrorBoundary } from './widgets/WidgetErrorBoundary'
import { listCardNames, makeRoomEntity } from './layers/makeRoomEntity'
import '../../styles/hv-home.css'

/** Le taglie e l'ordine appartengono all'utente: nessun delta HA sposta le tessere. */
export function FavoritesSections({ favorites, sectionOrder, overrides, groups = [], onlyArea }: {
  favorites: readonly HomeFavorite[]
  sectionOrder?: readonly string[]
  overrides?: Record<string, DeviceOverride>
  groups?: EntityGroup[]
  onlyArea?: string
}) {
  const entities = useEntityStore((s) => s.entities)
  const { areaIdOf, areas } = useAreaIndex(overrides)
  const sections = useMemo(() => groupFavoritesBySection(favorites,
    (id) => areaIdOf(id.startsWith('group:') ? groups.find((g) => `group:${g.id}` === id)?.entityIds[0] ?? id : id),
    4, sectionOrder), [favorites, areaIdOf, groups, sectionOrder])
  const names = listCardNames(favorites.map((f) => f.id), entities, overrides)
  return <div className="hv-favorites-sections">
    {sections.filter((section) => !onlyArea || section.areaId === onlyArea).map((section) => <section key={section.areaId} aria-label={areas.find((a) => a.area_id === section.areaId)?.name ?? 'Altri preferiti'}>
      <h2 className="hv-home-heading">{section.areaId === OTHER_SECTION ? 'Altri preferiti' : areas.find((a) => a.area_id === section.areaId)?.name ?? section.areaId}</h2>
      <div className="kiosk-bento hv-favorites-grid" data-cols="4">
        {section.favorites.map(({ favorite, colSpan, rowSpan }) => {
          const group = favorite.id.startsWith('group:') ? groups.find((g) => `group:${g.id}` === favorite.id) : undefined
          return <div key={favorite.id} className="hv-favorite" data-row-span={rowSpan} style={{ gridColumn: `span ${colSpan}`, gridRow: `span ${rowSpan}` } as CSSProperties}>
            <WidgetErrorBoundary>
              {group ? <GroupCard group={group} size={favorite.size} className="h-full" />
                : favorite.id.startsWith('group:') ? <p className="hv-home-empty">Gruppo non disponibile</p>
                  : <EntityCard entity={makeRoomEntity(favorite.id, entities, overrides, undefined, names)} size={favorite.size} />}
            </WidgetErrorBoundary>
          </div>
        })}
      </div>
    </section>)}
  </div>
}
