import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { House, LayoutGrid, SlidersHorizontal } from 'lucide-react'
import '../../styles/hv-shell.css'
import '../../styles/hv-faces.css'
import '../../styles/hv-tile-modes.css'
import { useGuestMode } from '../../hooks/useGuestMode'
import { useTileAppearance } from '../../hooks/useTileAppearance'
import { CustomizeSheet } from './customize/CustomizeSheet'
import type { FaceConfig, HomeFavorite, KioskSettings } from '../../api/backend'
import { LayeredHome } from '../home/LayeredHome'
import { InHomeViewShellContext } from './homeViewContext'
import { useKioskPresence, usePresenceDensity } from '../../hooks/useKioskPresence'
import { useTabletLayout } from '../../hooks/useTabletLayout'
import { getKioskDeviceId } from '../../lib/kioskDevice'
import { activeFaces, startFaceIndex, type SizeClass } from '../../lib/homeView/faces'
import { useHomeViewStore } from '../../store/homeView'
import { useUIStore } from '../../store/ui'
import { cn } from '../../lib/utils'
import { ControlSheet } from './ControlSheet'
import { CleanScreenOverlay } from './CleanScreenOverlay'
import { CLEAN_SCREEN_MS, controlsLabel } from './controlCenterModel'
import { useNotifications } from '../../hooks/useNotifications'
import { EdgeGestures } from './EdgeGestures'
import { FaceActivityBar } from './FaceActivityBar'
import { FaceCarousel } from './FaceCarousel'
import { FACE_RENDERERS, renderableFaces } from './faceRegistry'
import { SWIPE_BUTTON_LABELS, type EdgeSwipe } from './gestures'
import { PageDots } from './PageDots'
import { useHomeViewConfig } from './useHomeViewConfig'
import { useFaceAvailability } from './useFaceAvailability'
import { WakeShield } from './WakeShield'

const NO_FAVORITES: HomeFavorite[] = []

interface HomeViewShellProps {
  wakeEntityId?: string
  settings?: KioskSettings['screensaver']
  /** Allerta critica o camera a schermo pieno: forza `near` e toglie lo scudo. */
  forceWake?: boolean
}

/**
 * Radice del kiosk (ADR HomeView §1.1). Quattro superfici, una per volta:
 *   Quadranti (radice) ↔ Casa (`LayeredHome`, invariata: la sua evoluzione è WP7)
 *   ↔ Centro di controllo (sheet a destra) ↔ Dettaglio (`GlassSheet`, montato da KioskShell).
 * Ogni gesto ha un pulsante equivalente sempre visibile (HIG gestures.md: nessun
 * gesto è l'unico modo di fare qualcosa). Presenza e risveglio: `useKioskPresence`.
 */
export function HomeViewShell({ wakeEntityId, settings, forceWake = false }: HomeViewShellProps) {
  const { data: layout } = useTabletLayout('home')
  const config = useHomeViewConfig(layout, true)
  const deviceId = useMemo(() => getKioskDeviceId(), [])
  const guest = useGuestMode()
  const { appearance, tint, night } = useTileAppearance(config, deviceId)
  const [customizeOpen, setCustomizeOpen] = useState(false)
  const configured = useMemo(() => activeFaces(config, deviceId).filter((face) =>
    (!guest || !['photos', 'calendar', 'homeCamera'].includes(face.kind)) && (!night || !['photos', 'homeCamera'].includes(face.kind))), [config, deviceId, guest, night])
  const available = useFaceAvailability(configured)
  const faces = useMemo(() => renderableFaces(configured, available), [configured, available])
  const initialConfigLoaded = useRef(false)
  const startIndex = useMemo(() => startFaceIndex(config, deviceId, faces), [config, deviceId, faces])

  useKioskPresence({
    wakeEntityId,
    settings,
    nearSeconds: config?.nearSeconds,
    returnToFaceSeconds: config?.returnToFaceSeconds,
    forceWake,
  })
  const density = usePresenceDensity()
  const mode = useHomeViewStore((s) => s.presence.mode)
  const surface = useHomeViewStore((s) => s.presence.surface)
  const storedIndex = useHomeViewStore((s) => s.faceIndex)
  const controlOpen = useHomeViewStore((s) => s.controlOpen)
  const returnedAt = useHomeViewStore((s) => s.returnedAt)
  const selectedEntityId = useUIStore((s) => s.selectedEntityId)
  const setSelectedEntity = useUIStore((s) => s.setSelectedEntity)
  const notificationCount = useNotifications().length
  const [cleanUntil, setCleanUntil] = useState<number | null>(null)
  const startClean = useCallback(() => setCleanUntil(Date.now() + CLEAN_SCREEN_MS), [])
  const endClean = useCallback(() => setCleanUntil(null), [])
  const faceIndex = Math.min(storedIndex, faces.length - 1)

  useEffect(() => { useHomeViewStore.getState().setStartFaceIndex(startIndex) }, [startIndex])
  useEffect(() => {
    if (!config || initialConfigLoaded.current) return
    initialConfigLoaded.current = true
    useHomeViewStore.getState().setFaceIndex(startIndex)
  }, [config, startIndex])

  // Ritorno automatico al quadrante (o `dim`): dettagli e sheet si chiudono.
  const seenReturn = useRef(returnedAt)
  useEffect(() => {
    if (returnedAt === seenReturn.current) return
    seenReturn.current = returnedAt
    setSelectedEntity(null)
  }, [returnedAt, setSelectedEntity])

  // Una sola superficie modale per volta (HIG sheets.md): il dettaglio chiude il Centro.
  useEffect(() => {
    if (selectedEntityId && controlOpen) useHomeViewStore.getState().setControlOpen(false)
  }, [selectedEntityId, controlOpen])

  const goHome = useCallback(() => { useHomeViewStore.getState().navigate('home') }, [])
  const goFaces = useCallback(() => { useHomeViewStore.getState().navigate('face') }, [])
  const openControl = useCallback(() => {
    setSelectedEntity(null)
    useHomeViewStore.getState().setControlOpen(true)
  }, [setSelectedEntity])
  const closeControl = useCallback(() => { useHomeViewStore.getState().setControlOpen(false) }, [])
  const setFaceIndex = useCallback((index: number) => { useHomeViewStore.getState().setFaceIndex(index) }, [])

  const modalOpen = controlOpen || (customizeOpen && !guest) || Boolean(selectedEntityId)
  const onSwipe = useCallback((swipe: EdgeSwipe) => { if (swipe === 'home') goHome(); else openControl() }, [goHome, openControl])

  // Esc = indietro dalla Casa, se non c'è un dialogo aperto (i dialoghi gestiscono Esc da soli).
  useEffect(() => {
    if (surface !== 'home') return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (modalOpen || document.querySelector('[role="dialog"][aria-modal="true"]')) return
      goFaces()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [surface, modalOpen, goFaces])

  const renderFace = useCallback((face: FaceConfig, ctx: { active: boolean; sizeClass: SizeClass }) => {
    const Face = FACE_RENDERERS[face.kind]
    return Face ? <Face face={face} density={density} dim={mode === 'dim'} active={ctx.active} sizeClass={ctx.sizeClass} favorites={config?.favorites ?? NO_FAVORITES} /> : null
  }, [density, mode, config?.favorites])

  return (
    <div className="hv-root" data-surface={surface} data-presence={mode} data-density={density} data-tile-appearance={appearance} data-tint={tint}>
      {layout?.source === 'cache' && (
        <div role="status" className="hv-banner">Configurazione locale · server temporaneamente non raggiungibile</div>
      )}

      {surface === 'face' ? (
        <section className={cn('hv-surface hv-surface-faces', mode === 'dim' && 'kiosk-burnin-shift')} aria-label="Quadranti" data-render-mode={night ? 'night' : undefined}>
          {layout?.deviceOverrides && <FaceActivityBar />}
          <FaceCarousel faces={faces} index={faceIndex} onIndexChange={setFaceIndex} renderFace={renderFace} keyboard={!modalOpen} />
          <div className="hv-bottombar">
            <PageDots faces={faces} index={faceIndex} onSelect={setFaceIndex} />
            <button type="button" className="hv-pill" aria-label={`Apri la ${SWIPE_BUTTON_LABELS.home}`} onClick={goHome}>
              <House size={20} aria-hidden="true" />
              <span>{SWIPE_BUTTON_LABELS.home}</span>
            </button>
          </div>
        </section>
      ) : (
        <section className="hv-surface hv-surface-home" aria-label="Casa">
          <InHomeViewShellContext.Provider value>
            <LayeredHome />
          </InHomeViewShellContext.Provider>
        </section>
      )}

      <div className="hv-topbar">
        {surface === 'home' ? (
          <button type="button" className="hv-pill" aria-label="Torna ai quadranti" onClick={goFaces}>
            <LayoutGrid size={20} aria-hidden="true" />
            <span>{SWIPE_BUTTON_LABELS.faces}</span>
          </button>
        ) : <span aria-hidden="true" />}
        <button type="button" className="hv-icon-button" aria-label={controlsLabel(notificationCount)} aria-expanded={controlOpen} onClick={openControl}>
          <SlidersHorizontal size={22} aria-hidden="true" />
          {notificationCount > 0 && <span className="hv-badge" aria-hidden="true">{notificationCount > 9 ? '9+' : notificationCount}</span>}
        </button>
      </div>

      <ControlSheet open={controlOpen} onClose={closeControl} onCleanScreen={startClean} onCustomize={guest ? undefined : () => { closeControl(); setCustomizeOpen(true) }} />
      {customizeOpen && !guest && <CustomizeSheet open onClose={() => setCustomizeOpen(false)} />}
      {cleanUntil !== null && <CleanScreenOverlay until={cleanUntil} onDone={endClean} />}
      <EdgeGestures
        onSwipe={onSwipe}
        enabled={{ home: surface === 'face' && !modalOpen, control: !modalOpen }}
      />
      <WakeShield active={mode !== 'near'} onWake={() => useHomeViewStore.getState().send({ type: 'touch', at: Date.now() })} />
    </div>
  )
}
