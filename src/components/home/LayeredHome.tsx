import { performEntityAction } from '../../lib/entityActions'
import { computeInsights } from '../../lib/insights'
import { useAreaIndex } from '../../hooks/useAreaIndex'
import { useScenes } from '../../hooks/useScenes'
import { useMemo, useState, type ReactNode } from 'react'
import { StatusHeader } from './layers/StatusHeader'
import { FavoritesSections } from './FavoritesSections'
import { FavoritesEditor } from './FavoritesEditor'
import { AdessoChips } from './AdessoChips'
import { CategoryChips } from './categories/CategoryChips'
import { CategoryView } from './categories/CategoryView'
import { buildCategories, type CategoryId } from '../../lib/homeView/categories'
import { useHomeViewConfig } from '../homeview/useHomeViewConfig'
import { useGuestMode } from '../../hooks/useGuestMode'
import { isPersonalEntity } from '../../lib/guestMode'
import { RoomsRow, type RoomTarget } from './layers/RoomsRow'
import { EntitySheet } from './layers/EntitySheet'
import { TimelineSheet } from './layers/TimelineSheet'
import { SpacesCatalog } from './layers/SpacesCatalog'
import { AnimatedCard } from '../anim/AnimatedCard'
import { WeatherWidget } from '../weather/WeatherWidget'
import { SceneRow } from '../layout/SceneRow'
import { EnergyCard } from './layers/EnergyCard'
import { DuskLayer } from './layers/DuskLayer'
import { useComposedHome, type HomeChip } from '../../hooks/useComposedHome'
import { useTabletLayout } from '../../hooks/useTabletLayout'
import { useHaptic } from '../../hooks/useHaptic'
import { callService } from '../../api/ha-websocket'
import { useUIStore } from '../../store/ui'
import { useActionFeedback } from '../../hooks/useActionFeedback'
import { useEntityStore } from '../../store/entities'
import { cn } from '../../lib/utils'
import { selectDashboardCameraIds } from '../../lib/dashboardSelection'
import { useRoomsOverview } from '../../hooks/useRoomsOverview'
import { CameraMonitoringRow } from './layers/CameraMonitoringRow'
import { RoomDashboard } from './layers/RoomDashboard'
import { useCameraRowVisibility } from '../../hooks/useCameraRowVisibility'
import { useDashboardEntityCuration } from '../../hooks/useDashboardEntityCuration'
import { isDashboardCardEntity } from '../../lib/entityVisibility'

/**
 * Home a geometria fissa: quattro regioni, righe `auto | auto | 1fr | auto`.
 *   1. Header — ora/data, stato e Centro di controllo (altezza fissa).
 *   2. Striscia — categorie, poi «Adesso»; scorre in orizzontale, altezza fissa.
 *   3. Principale — l'unica regione che scorre: preferiti (o stanza/categoria attiva).
 *   4. Stanze — seleziona una dashboard kiosk dedicata, non un popup.
 * Niente di dinamico sta sopra i preferiti: toccare una tessera non sposta nulla.
 */
export function LayeredHome({ headerTrailing, night = false }: {
  /** Estremità destra dell'header (nella shell: il Centro di controllo). */
  headerTrailing?: ReactNode
  /** Resa notturna: niente videocamere, foto o video. */
  night?: boolean
}) {
  const { data: layout } = useTabletLayout('home')
  const homeView = useHomeViewConfig(layout)
  const guest = useGuestMode()
  const [editorOpen, setEditorOpen] = useState(false)
  const [categoryId, setCategoryId] = useState<CategoryId | null>(null)
  const { areaIdOf } = useAreaIndex(layout?.deviceOverrides)
  const curationExcluded = useDashboardEntityCuration()
  const composed = useComposedHome({
    favorites: homeView?.favorites ?? [],
    hiddenEntities: layout?.hiddenEntities,
    deviceOverrides: layout?.deviceOverrides,
    excludedEntities: curationExcluded,
  })
  const setSelectedEntity = useUIStore((s) => s.setSelectedEntity)
  const { medium } = useHaptic()
  const { actionFailed } = useActionFeedback()
  const entities = useEntityStore((state) => state.entities)
  const { rooms } = useRoomsOverview({
    hiddenEntities: layout?.hiddenEntities,
    overrides: layout?.deviceOverrides,
  })
  const visibleEntities = useMemo(() => Object.fromEntries(Object.entries(entities).filter(([id, entity]) => !layout?.hiddenEntities?.includes(id) && (!guest || !isPersonalEntity(entity)))), [entities, guest, layout?.hiddenEntities])
  const categories = buildCategories(visibleEntities, layout?.deviceOverrides).filter((c) => !guest || c.id !== 'cameras')
  const category = categories.find((c) => c.id === categoryId)
  const groups = guest ? layout?.groups.filter((group) => group.entityIds.every((id) => !isPersonalEntity(entities[id] ?? id))) : layout?.groups
  const favorites = (homeView?.favorites ?? []).filter(({ id }) => id.startsWith('group:')
    ? groups?.some((group) => `group:${group.id}` === id)
    : !layout?.hiddenEntities?.includes(id) && !curationExcluded.has(id) && isDashboardCardEntity(id, layout?.deviceOverrides)
      && layout?.deviceOverrides[id]?.hero !== 'never' && (!guest || !isPersonalEntity(entities[id] ?? id)))
  // La notte sospende i flussi ma non smonta la fila: nessun salto al risveglio.
  const camerasAllowed = !guest
  const [alertSheet, setAlertSheet] = useState<RoomTarget | null>(null)
  const [activeRoomKey, setActiveRoomKey] = useState<string | null>(null)
  const [timelineOpen, setTimelineOpen] = useState(false)
  const [spacesOpen, setSpacesOpen] = useState(false)
  const { cameraRowVisible, toggleCameraRow } = useCameraRowVisibility()
  const activeRoom = rooms.find((room) => room.key === activeRoomKey) ?? null
  // Opt-in: con zero dispositivi scelti la home non è "rotta", è da configurare. Lo diciamo.
  const nothingConfigured = Boolean(layout) && !Object.keys(layout?.deviceOverrides ?? {})
    .some((id) => isDashboardCardEntity(id, layout?.deviceOverrides))
  const preferredCameraIds = useMemo(
    () => (layout?.doorbells ?? [])
      .filter((doorbell) => doorbell.active !== false && doorbell.cameraEntityId)
      .map((doorbell) => doorbell.cameraEntityId!),
    [layout?.doorbells],
  )
  const cameraIds = useMemo(() => selectDashboardCameraIds(entities, {
    hiddenEntities: layout?.hiddenEntities,
    overrides: layout?.deviceOverrides,
    preferredEntityIds: preferredCameraIds,
    limit: 3,
  }), [entities, layout?.hiddenEntities, layout?.deviceOverrides, preferredCameraIds])

  const openAlert = (chip: HomeChip) => {
    if (chip.entityIds.length === 1) setSelectedEntity(chip.entityIds[0])
    else if (chip.entityIds.length > 1) setAlertSheet({ key: chip.id, title: chip.label, entityIds: chip.entityIds })
  }

  const openRoom = (room: RoomTarget) => {
    setCategoryId(null)
    setActiveRoomKey(room.key)
    setSpacesOpen(false)
  }

  // Il tap sul bottone-azione del suggerimento È la conferma (mai auto-esecuzione).
  const runAlertAction = async (chip: HomeChip) => {
    if (!chip.action) return
    const state = useEntityStore.getState()
    if (!state.connected || !state.hydrated) throw new Error('Dati Home Assistant non disponibili')
    const current = computeInsights(Object.values(state.entities), { areaIdOf, nowMs: Date.now() }).find((insight) => insight.id === chip.id)
    if (!current?.action || JSON.stringify(current.action) !== JSON.stringify(chip.action)) throw new Error('Il suggerimento non è più attuale')
    medium()
    try {
      const action = current.action!
      await Promise.all(action.entityIds.map((id) => {
        const previous = useEntityStore.getState().entities[id]
        return performEntityAction(id, () => useEntityStore.getState().setOptimisticState(id, 'off', { hvac_action: 'off' }),
          () => callService(action.domain, action.service, { entity_id: id }),
          () => { if (previous) useEntityStore.getState().patchEntity(id, previous) })
      }))
    } catch (error) {
      actionFailed()
      throw error
    }
  }

  return (
    <div className="relative isolate h-full overflow-hidden">
      {!night && <DuskLayer />}
      <div
        className="relative z-[1] mx-auto grid h-full w-full max-w-[1440px] grid-cols-[minmax(0,1fr)] grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-[clamp(10px,1.8vh,20px)] overflow-hidden"
        style={{
          paddingTop: 'calc(clamp(10px, 2vh, 20px) + env(safe-area-inset-top))',
          paddingRight: 'calc(clamp(16px, 2vw, 28px) + env(safe-area-inset-right))',
          paddingBottom: 'calc(clamp(10px, 2vh, 20px) + env(safe-area-inset-bottom))',
          paddingLeft: 'calc(clamp(16px, 2vw, 28px) + env(safe-area-inset-left))',
        }}
      >
        <StatusHeader
          userName={guest ? undefined : layout?.userName}
          contextTitle={activeRoom?.title}
          alerts={composed.alerts}
          onAlertTap={openAlert}
          onAlertAction={runAlertAction}
          onClockTap={guest ? undefined : () => setTimelineOpen(true)}
          cameraRowVisible={camerasAllowed && cameraRowVisible}
          trailing={headerTrailing}
          onCameraRowToggle={!camerasAllowed ? undefined : () => {
            if (!cameraRowVisible) setActiveRoomKey(null)
            toggleCameraRow()
          }}
        />

        <nav className="hv-strip" aria-label="Categorie e adesso">
          <div className="hv-strip-scroll">
            <CategoryChips categories={categories} onSelect={(c) => { setActiveRoomKey(null); setCategoryId(c.id) }} />
            <AdessoChips composed={composed} overrides={layout?.deviceOverrides} hidden={layout?.hiddenEntities} />
          </div>
          {!guest && <button type="button" className="hv-home-button hv-strip-edit" onClick={() => setEditorOpen(true)}>Modifica</button>}
        </nav>

        <main className="hv-main">
          {category ? <CategoryView category={category} overrides={layout?.deviceOverrides} onClose={() => setCategoryId(null)} camerasSuspended={night} /> : activeRoom ? (
            <RoomDashboard
              room={activeRoom}
              overrides={layout?.deviceOverrides}
              cameraStreamsEnabled={camerasAllowed && cameraRowVisible}
              camerasSuspended={night}
            />
          ) : (
            <div className="hv-home-content">
              {nothingConfigured && <EmptyHomeHint />}
              {camerasAllowed && cameraRowVisible && <CameraMonitoringRow entityIds={cameraIds} overrides={layout?.deviceOverrides} compact suspended={night} />}
              {favorites.length ? <FavoritesSections favorites={favorites} sectionOrder={homeView?.sectionOrder} overrides={layout?.deviceOverrides} groups={groups} />
                : <div><p className="hv-home-empty">Nessun preferito. Scegli i dispositivi con «Modifica».</p><QuietSection /></div>}
            </div>
          )}
        </main>

        <RoomsRow
          hiddenEntities={layout?.hiddenEntities}
          overrides={layout?.deviceOverrides}
          onOpen={openRoom}
          onZoomOut={() => setSpacesOpen(true)}
          activeRoomKey={activeRoom?.key}
          onHome={() => { setActiveRoomKey(null); setCategoryId(null) }}
        />

        {/* Zoom-out: il tap su una stanza chiude il catalogo e apre la relativa
            dashboard kiosk nello stesso canvas della Home. */}
        <SpacesCatalog
          open={spacesOpen}
          hiddenEntities={layout?.hiddenEntities}
          overrides={layout?.deviceOverrides}
          onClose={() => setSpacesOpen(false)}
          onOpenRoom={openRoom}
        />
        <EntitySheet target={alertSheet} overrides={layout?.deviceOverrides} onClose={() => setAlertSheet(null)} />
        {!guest && <TimelineSheet open={timelineOpen} onClose={() => setTimelineOpen(false)} />}
        {!guest && <FavoritesEditor open={editorOpen} onClose={() => setEditorOpen(false)} />}

      </div>
    </div>
  )
}

/** Home senza dispositivi scelti: il passo successivo, non uno schermo misteriosamente vuoto. */
function EmptyHomeHint() {
  return (
    <div role="status" className="glass glass-border mx-2 rounded-[18px] px-5 py-4">
      <p className="text-[17px] font-semibold text-[var(--ink)]">Nessun dispositivo scelto per il tablet</p>
      <p className="mt-1 text-[15px] text-[var(--ink-secondary)]">
        Dalla regia apri Entità e premi «Configura dispositivo»: le card compariranno qui. Intanto vedi solo ciò che si accende.
      </p>
    </div>
  )
}

/** Quiete: niente in corso — Momenti (scene), meteo esteso ed energia (se c'è). */
function QuietSection() {
  const hasScenes = useScenes().length > 0
  const hasEnergy = useEntityStore((state) => Object.values(state.entities).some((entity) =>
    entity.attributes?.device_class === 'power'
    && entity.state !== 'unavailable'
    && Number.isFinite(Number.parseFloat(entity.state))))

  return (
    <section className="grid h-full min-h-0 auto-rows-min grid-cols-1 gap-3.5 overflow-y-auto overscroll-contain p-2 sm:grid-cols-2 xl:grid-cols-3">
      <AnimatedCard
        depth
        ambient="drift"
        index={1}
        ambientColor="rgba(41,151,255,0.19)"
        noPadding
        className={cn('min-h-0 sm:col-span-2', hasEnergy ? 'xl:col-span-2' : 'xl:col-span-3')}
      >
        <div className="h-full overflow-hidden p-[14px]"><WeatherWidget /></div>
      </AnimatedCard>
      {hasEnergy && <div className="min-w-0 sm:col-span-2 xl:col-span-1 [&>*]:h-full">
        <EnergyCard />
      </div>}
      {hasScenes && <AnimatedCard depth ambient="drift" ambientColor="rgba(99,102,241,0.16)" index={3} className="flex min-h-0 items-center overflow-hidden sm:col-span-2 sm:min-w-0 xl:col-span-3">
        <SceneRow />
      </AnimatedCard>}
    </section>
  )
}
