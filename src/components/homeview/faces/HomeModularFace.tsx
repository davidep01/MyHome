import { useMemo, type CSSProperties } from 'react'
import { useGuestMode } from '../../../hooks/useGuestMode'
import { isPersonalEntity } from '../../../lib/guestMode'
import { useComposedHome } from '../../../hooks/useComposedHome'
import { useDashboardEntityCuration } from '../../../hooks/useDashboardEntityCuration'
import { useTabletLayout } from '../../../hooks/useTabletLayout'
import { readUsage, usualNow } from '../../../lib/cardUsage'
import { isDashboardCardEntity } from '../../../lib/entityVisibility'
import type { HassEntities } from 'home-assistant-js-websocket'
import { buildAdesso, type AdessoItem } from '../../../lib/homeView/adesso'
import { faceLayout, type SizeClass } from '../../../lib/homeView/faces'
import { surfacedLabel } from '../../../lib/surfacedLabel'
import { useEntityStore } from '../../../store/entities'
import { GroupCard } from '../../widgets/GroupCard'
import { EntityCard } from '../../widgets/WidgetGrid'
import { resolveEnabledCardSize } from '../../widgets/utils/getWidgetSizeConfig'
import { WidgetErrorBoundary } from '../../home/widgets/WidgetErrorBoundary'
import { makeRoomEntity } from '../../home/layers/makeRoomEntity'
import { useDimThrottle } from '../useDimThrottle'
import { modularCells } from '../modularModel'
import type { FaceRenderProps } from './types'

const nowMs = () => Date.now()
const USUAL_LIMIT = 2

/** Layout L dove c'è altezza (nessun ritaglio); sul 1024×600 e per i media (elenco player) il layout M, con la scala tipografica grande del quadrante. */
function cellVisualSize(id: string, cls: SizeClass): 'L' | 'M' {
  return cls === 'short' || id.startsWith('media_player.') ? 'M' : 'L'
}

/** Etichetta reale: «In riproduzione» per i player che suonano, poi «Acceso 3 min fa» e simili, infine il motivo. */
function attentionLabel(item: AdessoItem, entities: HassEntities): string {
  const entity = item.entityId ? entities[item.entityId] : undefined
  if (entity?.entity_id.startsWith('media_player.') && entity.state === 'playing') return 'In riproduzione'
  return surfacedLabel(item.surfaced, item.entityId, entity?.last_changed, nowMs()) ?? item.reason
}

/**
 * Quadrante Home Modular (ADR §3, §4.1): in alto la fascia ATTENZIONE (sicurezza
 * P0, palesate, «di solito a quest'ora», max 4 con `buildAdesso`), sotto i
 * preferiti `slots` (≤ 6 celle) come tessere comandabili con un tocco. Le tessere
 * sono le card esistenti (EntityCard → WidgetCardFactory): ottimismo, rollback e
 * stati comando restano quelli della pipeline. Geometria: `faceLayout` sulla bento.
 */
export function HomeModularFace({ face, density, dim, sizeClass, favorites }: FaceRenderProps) {
  const { data: layout } = useTabletLayout('home')
  const guest = useGuestMode()
  const overrides = layout?.deviceOverrides
  const entities = useEntityStore((s) => s.entities)
  const hydrated = useEntityStore((s) => s.hydrated)
  const composed = useComposedHome({
    hiddenEntities: layout?.hiddenEntities,
    favorites,
    deviceOverrides: overrides,
    excludedEntities: useDashboardEntityCuration(),
  })

  const grid = faceLayout(sizeClass, 'homeModular')
  const cells = useMemo(
    () => modularCells(face.slots, favorites, grid.cols, (id) => !layout?.hiddenEntities?.includes(id) && (!guest || !isPersonalEntity(entities[id] ?? id)) && (!hydrated || Boolean(entities[id]))),
    [face.slots, favorites, grid.cols, hydrated, entities, guest, layout?.hiddenEntities],
  )

  const liveAttention = useMemo(() => {
    const exclude = new Set([...cells.map((c) => c.id), ...(layout?.hiddenEntities ?? [])])
    if (guest) for (const entity of Object.values(entities)) if (isPersonalEntity(entity)) exclude.add(entity.entity_id)
    // Lo stesso brano su un altro player non va ripetuto se un preferito lo mostra già.
    const titles = new Set(cells.map((c) => entities[c.id]).filter((e) => e?.entity_id.startsWith('media_player.') && e.state === 'playing').map((e) => String(e.attributes?.media_title ?? '')).filter(Boolean))
    for (const e of Object.values(entities)) {
      if (e.entity_id.startsWith('media_player.') && e.state === 'playing' && titles.has(String(e.attributes?.media_title ?? ''))) exclude.add(e.entity_id)
    }
    return buildAdesso({
      hero: composed.hero,
      surfaced: composed.surfaced ?? composed.hero.filter((slot) => slot.surfaced),
      usual: guest ? [] : usualNow(readUsage(), nowMs(), { limit: USUAL_LIMIT })
        .filter((u) => entities[u.entityId] && isDashboardCardEntity(u.entityId, overrides)),
      exclude,
    })
  }, [composed.hero, composed.surfaced, cells, layout?.hiddenEntities, entities, overrides, guest])
  // In dim la fascia si aggiorna al massimo una volta al minuto.
  const attention = useDimThrottle(liveAttention, dim).filter((item) => !guest || (item.kind !== 'usual' && (!item.entityId || !isPersonalEntity(entities[item.entityId] ?? item.entityId))))

  return (
    <div className="hv-face hv-modular" data-density={density}>
      {attention.length > 0 && (
        <section className="hv-attention" aria-label="Richiedono attenzione" style={{ '--hv-attention-n': attention.length } as CSSProperties}>
          {attention.map((item) => (
            <div key={item.key} className="hv-attention-item" data-kind={item.kind}>
              <p className="hv-attention-label">{attentionLabel(item, entities)}</p>
              <div className="hv-attention-card">
                <WidgetErrorBoundary>
                  {item.group
                    ? <GroupCard group={{ id: item.key, label: item.group.label, entityIds: item.group.entityIds, type: 'light' }} size="S" className="h-full" />
                    : item.entityId ? <EntityCard entity={makeRoomEntity(item.entityId, entities, overrides)} size="S" /> : null}
                </WidgetErrorBoundary>
              </div>
            </div>
          ))}
        </section>
      )}
      {cells.length > 0 ? (
        <section
          className="kiosk-bento hv-modular-grid"
          aria-label="Preferiti"
          data-cols={grid.cols}
          style={{ '--bento-cols': grid.cols, '--bento-rows': grid.rows } as CSSProperties}
        >
          {cells.map((cell) => (
            <div key={cell.id} className="hv-modular-cell" style={{ gridColumn: `span ${cell.colSpan} / span ${cell.colSpan}` }}>
              <WidgetErrorBoundary>
                <EntityCard entity={makeRoomEntity(cell.id, entities, overrides)} size={resolveEnabledCardSize(cellVisualSize(cell.id, sizeClass), overrides?.[cell.id])} />
              </WidgetErrorBoundary>
            </div>
          ))}
        </section>
      ) : attention.length === 0 && (
        <p className="hv-modular-empty" role="status">Nessun dispositivo in questo quadrante. Scegli i preferiti dalla Casa.</p>
      )}
    </div>
  )
}
