import { useEffect, useRef } from 'react'
import { createSwipeTracker, NO_INSETS, type EdgeSwipe, type Insets } from './gestures'

function readInsets(probe: HTMLElement | null): Insets {
  if (!probe) return NO_INSETS
  const style = getComputedStyle(probe)
  const px = (value: string) => Number.parseFloat(value) || 0
  return { top: px(style.paddingTop), right: px(style.paddingRight), bottom: px(style.paddingBottom), left: px(style.paddingLeft) }
}

/**
 * Gesti di bordo: swipe su dalla fascia inferiore rientrata → Casa; swipe giù
 * dall'angolo in alto a destra → Centro di controllo. Nessun elemento a schermo
 * (gli ascoltatori sono sulla finestra, così non coprono pallini e pulsanti);
 * l'unico nodo è una sonda invisibile che risolve `env(safe-area-inset-*)` in px.
 * Ogni gesto ha il suo pulsante visibile (vedi `SWIPE_BUTTON_LABELS`).
 */
export function EdgeGestures({ onSwipe, enabled }: { onSwipe: (swipe: EdgeSwipe) => void; enabled: Record<EdgeSwipe, boolean> }) {
  const probeRef = useRef<HTMLDivElement>(null)
  const handlerRef = useRef({ onSwipe, enabled })
  useEffect(() => { handlerRef.current = { onSwipe, enabled } })

  useEffect(() => {
    let insets = NO_INSETS
    const tracker = createSwipeTracker(() => ({ viewport: { width: window.innerWidth, height: window.innerHeight }, insets }))
    const onDown = (event: PointerEvent) => {
      if (!event.isPrimary) return
      insets = readInsets(probeRef.current)
      tracker.down(event.clientX, event.clientY)
    }
    const onMove = (event: PointerEvent) => {
      if (!event.isPrimary) return
      const swipe = tracker.move(event.clientX, event.clientY)
      if (swipe && handlerRef.current.enabled[swipe]) handlerRef.current.onSwipe(swipe)
    }
    const end = () => tracker.cancel()
    window.addEventListener('pointerdown', onDown, { passive: true })
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerup', end, { passive: true })
    window.addEventListener('pointercancel', end, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
    }
  }, [])

  return <div ref={probeRef} aria-hidden="true" className="hv-safe-probe" />
}
