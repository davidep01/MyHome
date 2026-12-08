import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import '../../styles/hv-shell.css'
import '../../styles/hv-tile-modes.css'
import { useGuestMode } from '../../hooks/useGuestMode'
import { useTileAppearance } from '../../hooks/useTileAppearance'
import { CustomizeSheet } from './customize/CustomizeSheet'
import type { KioskSettings } from '../../api/backend'
import { LayeredHome } from '../home/LayeredHome'
import { InHomeViewShellContext } from './homeViewContext'
import { useKioskPresence, usePresenceDensity } from '../../hooks/useKioskPresence'
import { useTabletLayout } from '../../hooks/useTabletLayout'
import { getKioskDeviceId } from '../../lib/kioskDevice'
import { useHomeViewStore } from '../../store/homeView'
import { useUIStore } from '../../store/ui'
import { cn } from '../../lib/utils'
import { ControlSheet } from './ControlSheet'
import { CleanScreenOverlay } from './CleanScreenOverlay'
import { CLEAN_SCREEN_MS, controlsLabel } from './controlCenterModel'
import { useNotifications } from '../../hooks/useNotifications'
import { useHomeViewConfig } from './useHomeViewConfig'
import { useFavoriteAreaMemory } from './useFavoriteAreaMemory'
import { WakeShield } from './WakeShield'

interface HomeViewShellProps {
  wakeEntityId?: string
  settings?: KioskSettings['screensaver']
  /** Allerta critica o camera a schermo pieno: forza `near` e toglie lo scudo. */
  forceWake?: boolean
}

/**
 * Radice del kiosk: una sola Casa a geometria fissa (`LayeredHome`), più il Centro
 * di controllo (sheet a destra) e il Dettaglio (`GlassSheet`, montato da KioskShell).
 * La schermata non cambia da sola mentre la si usa: si azzera soltanto quando entra
 * in `dim` (`resetAt`). Presenza e risveglio: `useKioskPresence`.
 */
export function HomeViewShell({ wakeEntityId, settings, forceWake = false }: HomeViewShellProps) {
  const { data: layout } = useTabletLayout('home')
  const config = useHomeViewConfig(layout, true)
  const deviceId = useMemo(() => getKioskDeviceId(), [])
  const guest = useGuestMode()
  useFavoriteAreaMemory(layout, guest)
  const { appearance, tint, night } = useTileAppearance(config, deviceId)
  // Il foglio «Aspetto» vale solo per l'azzeramento in cui è stato aperto: in `dim` si chiude da solo.
  const [customizeAt, setCustomizeAt] = useState<number | null>(null)

  useKioskPresence({
    wakeEntityId,
    settings,
    nearSeconds: config?.nearSeconds,
    forceWake,
  })
  const density = usePresenceDensity()
  const mode = useHomeViewStore((s) => s.presence.mode)
  const controlOpen = useHomeViewStore((s) => s.controlOpen)
  const resetAt = useHomeViewStore((s) => s.resetAt)
  const selectedEntityId = useUIStore((s) => s.selectedEntityId)
  const setSelectedEntity = useUIStore((s) => s.setSelectedEntity)
  const notificationCount = useNotifications().length
  const [cleanUntil, setCleanUntil] = useState<number | null>(null)
  const startClean = useCallback(() => setCleanUntil(Date.now() + CLEAN_SCREEN_MS), [])
  const endClean = useCallback(() => setCleanUntil(null), [])
  const customizeOpen = customizeAt === resetAt && !guest

  // Ingresso in `dim`: nessuno sta usando lo schermo, il dettaglio aperto si chiude.
  const seenReset = useRef(resetAt)
  useEffect(() => {
    if (resetAt === seenReset.current) return
    seenReset.current = resetAt
    setSelectedEntity(null)
  }, [resetAt, setSelectedEntity])

  // Una sola superficie modale per volta (HIG sheets.md): il dettaglio chiude il Centro.
  useEffect(() => {
    if (selectedEntityId && controlOpen) useHomeViewStore.getState().setControlOpen(false)
  }, [selectedEntityId, controlOpen])

  const openControl = useCallback(() => {
    setSelectedEntity(null)
    useHomeViewStore.getState().setControlOpen(true)
  }, [setSelectedEntity])
  const closeControl = useCallback(() => { useHomeViewStore.getState().setControlOpen(false) }, [])

  const controlButton = (
    <button type="button" className="hv-icon-button" aria-label={controlsLabel(notificationCount)} aria-expanded={controlOpen} onClick={openControl}>
      <SlidersHorizontal size={22} aria-hidden="true" />
      {notificationCount > 0 && <span className="hv-badge" aria-hidden="true">{notificationCount > 9 ? '9+' : notificationCount}</span>}
    </button>
  )

  return (
    <div className="hv-root" data-presence={mode} data-density={density} data-tile-appearance={appearance} data-tint={tint}>
      {layout?.source === 'cache' && (
        <div role="status" className="hv-banner">Configurazione locale · server temporaneamente non raggiungibile</div>
      )}

      <section className={cn('hv-surface hv-surface-home', mode === 'dim' && 'kiosk-burnin-shift')} aria-label="Casa" data-render-mode={night ? 'night' : undefined}>
        <InHomeViewShellContext.Provider value>
          <LayeredHome key={resetAt} headerTrailing={controlButton} night={night} />
        </InHomeViewShellContext.Provider>
      </section>

      <ControlSheet open={controlOpen} onClose={closeControl} onCleanScreen={startClean} onCustomize={guest ? undefined : () => { closeControl(); setCustomizeAt(resetAt) }} />
      {customizeOpen && <CustomizeSheet open onClose={() => setCustomizeAt(null)} />}
      {cleanUntil !== null && <CleanScreenOverlay until={cleanUntil} onDone={endClean} />}
      <WakeShield active={mode !== 'near'} onWake={() => useHomeViewStore.getState().send({ type: 'touch', at: Date.now() })} />
    </div>
  )
}
