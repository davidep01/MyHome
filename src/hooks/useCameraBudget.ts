import { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useEntityStore } from '../store/entities'
import {
  allocateLiveSlots,
  cameraBudget,
  cameraLiveCapability,
  type CameraBudget,
  type CameraContext,
  type CameraPlatform,
} from '../lib/cameraFeed'

/**
 * Camere a cui il budget concede il video vero. `null` = nessun limite imposto
 * (CameraStream fuori da una fila con budget, es. schermo intero o campanello).
 */
export const CameraBudgetContext = createContext<ReadonlySet<string> | null>(null)

/**
 * Budget dei flussi live per la fila di camere: tablet 2 in griglia (ipotesi da
 * misurare), le solo-WebRTC (Ring live_view) mai in griglia, le altre in
 * istantanea. Le camere fuori vista le sospende `CameraStream` da sé.
 */
export function useCameraBudget(
  entityIds: readonly string[],
  options: {
    platform?: CameraPlatform
    context?: CameraContext
    budget?: Partial<CameraBudget>
    /** Camere effettivamente in vista (`useCameraVisibility`): le altre non occupano uno slot live. */
    visible?: ReadonlySet<string>
  } = {},
): ReadonlySet<string> {
  const { platform = 'tablet', context = 'grid', budget, visible } = options
  const features = useEntityStore(useShallow((state) => entityIds.map((id) => state.entities[id]?.attributes?.supported_features)))
  const key = entityIds.join('|')
  const gridBudget = budget?.grid
  const fullscreenBudget = budget?.fullscreen
  return useMemo(() => {
    const candidates = entityIds.map((entityId, index) => ({
      entityId,
      visible: visible ? visible.has(entityId) : true,
      capability: cameraLiveCapability(platform, {
        entityId,
        supportedFeatures: typeof features[index] === 'number' ? features[index] as number : undefined,
      }),
    }))
    const limits = cameraBudget(platform, { grid: gridBudget, fullscreen: fullscreenBudget })
    return new Set(allocateLiveSlots(candidates, context, limits))
    // `entityIds` è rappresentato da `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, features, platform, context, gridBudget, fullscreenBudget, visible])
}

/** Insieme aggiornato dopo un cambio di visibilità (nuovo oggetto solo se cambia davvero). */
export function withVisibility(previous: ReadonlySet<string>, entityId: string, visible: boolean): ReadonlySet<string> {
  if (previous.has(entityId) === visible) return previous
  const next = new Set(previous)
  if (visible) next.add(entityId); else next.delete(entityId)
  return next
}

/**
 * Quali tessere sono davvero in vista (IntersectionObserver condiviso). `observe(id)`
 * restituisce il ref callback da mettere sul contenitore della camera. Con `enabled`
 * false (fila non in primo piano o sospesa) nessuna camera risulta in vista.
 */
export function useCameraVisibility(enabled = true): {
  visible: ReadonlySet<string>
  observe: (entityId: string) => (element: Element | null) => void
} {
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set())
  const observer = useRef<IntersectionObserver | null>(null)
  const ids = useRef(new Map<Element, string>())
  const refs = useRef(new Map<string, (element: Element | null) => void>())

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((entries) => {
      setSeen((previous) => entries.reduce((acc, entry) => {
        const id = ids.current.get(entry.target)
        return id ? withVisibility(acc, id, entry.isIntersecting) : acc
      }, previous))
    }, { rootMargin: '0px', threshold: 0.2 })
    observer.current = io
    for (const element of ids.current.keys()) io.observe(element)
    return () => { io.disconnect(); observer.current = null }
  }, [])

  const observe = useCallback((entityId: string) => {
    let ref = refs.current.get(entityId)
    if (!ref) {
      let current: Element | null = null
      ref = (element: Element | null) => {
        if (current) { observer.current?.unobserve(current); ids.current.delete(current) }
        current = element
        if (element) {
          ids.current.set(element, entityId)
          // Senza IntersectionObserver (test, browser vecchi) si assume in vista.
          if (typeof IntersectionObserver === 'undefined') setSeen((previous) => withVisibility(previous, entityId, true))
          else observer.current?.observe(element)
        } else setSeen((previous) => withVisibility(previous, entityId, false))
      }
      refs.current.set(entityId, ref)
    }
    return ref
  }, [])

  const none = useMemo<ReadonlySet<string>>(() => new Set(), [])
  return { visible: enabled ? seen : none, observe }
}
