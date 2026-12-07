import { useClock } from '../../hooks/useClock'
import { useSharedNow } from '../../hooks/useSharedNow'
import { useTabletLayout } from '../../hooks/useTabletLayout'
import { isConfiguredEntity } from '../../lib/entityVisibility'
import { homeActivityIds } from '../../lib/homeView/activities'
import { useEntityStore } from '../../store/entities'
import { entityName } from '../../lib/entityCard'

export function FaceActivityBar() {
  const { time } = useClock()
  const now = useSharedNow()
  const entities = useEntityStore((s) => s.entities)
  const { data: layout } = useTabletLayout()
  const overrides = layout?.deviceOverrides
  const ids = homeActivityIds(entities, now).filter((id) => !id.startsWith('media_player.') && isConfiguredEntity(id, overrides) && !layout?.hiddenEntities?.includes(id)).slice(0, 2)
  return <div className="hv-face-activities" aria-label="Ora e attività in corso">
    <time>{time}</time>
    {ids.map((id) => <span key={id} title={`In corso dalle ${new Date(entities[id].last_changed).toLocaleTimeString('it-IT', {hour:'2-digit', minute:'2-digit'})}`}>
      {entityName(entities[id], overrides?.[id]?.label)} · In corso
    </span>)}
  </div>
}
