import { useEffect, useRef, useState } from 'react'
import { lastCardInteractionAt, readUsage } from '../lib/cardUsage'
import {
  composeLiveHome, noteLiveChanges, pruneChangedAt,
  type BentoOrderMemory, type ComposedHomeView,
} from '../lib/homeComposition'
import { useEntityStore } from '../store/entities'
import { useAreaIndex } from './useAreaIndex'
import type { DeviceOverride, HomeFavorite } from '../api/backend'

export type { ComposedHomeView, HomeChip } from '../lib/homeComposition'

export interface KioskCurationConfig {
  /**
   * Nascoste esplicitamente dall'utente. Con l'opt-in non decidono le card
   * configurate, ma escludono sempre le card che si palesano: "nascondi" è una
   * scelta che vale anche quando il dispositivo si accende.
   */
  favorites?: readonly HomeFavorite[]
  hiddenEntities?: string[]
  deviceOverrides?: Record<string, DeviceOverride>
  /** Escluse dal registry di HA (nascoste, disattivate, diagnostiche) e relè duplicati: non si palesano mai. */
  excludedEntities?: Set<string>
}

const TICK_MS = 1000
const IDLE: ComposedHomeView = { hero: [], alerts: [], quiet: true }

/**
 * Composizione live della home bento. La regola vive in
 * `lib/homeComposition.ts` (pura, condivisa con l'app Apple TV); questo hook
 * aggiunge solo ciò che è del browser: lo store delle entità, il tick a 1Hz che
 * fa maturare le scadenze, la memoria dell'ordine e dei cambi visti dal vivo.
 * Il setState avviene solo se cambia qualcosa.
 */
export function useComposedHome(cfg?: KioskCurationConfig): ComposedHomeView {
  const { areaNameOf, areaIdOf } = useAreaIndex(cfg?.deviceOverrides)
  const [view, setView] = useState<ComposedHomeView>(IDLE)

  const signatureRef = useRef('')
  const orderRef = useRef<BentoOrderMemory>({ ids: [], at: 0 })
  /** entityId → istante in cui il tablet ha visto cambiare lo stato. */
  const changedAtRef = useRef(new Map<string, number>())
  // In un ref: la curation cambia identità a ogni delta e non deve riavviare l'effetto.
  const excludedRef = useRef<Set<string> | undefined>(cfg?.excludedEntities)
  useEffect(() => { excludedRef.current = cfg?.excludedEntities }, [cfg?.excludedEntities])

  const favorites = cfg?.favorites
  const deviceOverrides = cfg?.deviceOverrides
  const hiddenKey = (cfg?.hiddenEntities ?? []).join('\n')

  useEffect(() => {
    const hidden = new Set(hiddenKey ? hiddenKey.split('\n') : [])
    const compute = () => {
      const { entities, connected, hydrated } = useEntityStore.getState()
      const nowMs = Date.now()
      pruneChangedAt(changedAtRef.current, nowMs)
      const { view: next, order } = composeLiveHome({
        entities,
        connected,
        hydrated,
        deviceOverrides,
        favorites,
        hidden,
        excluded: excludedRef.current,
        areaNameOf,
        areaIdOf,
        nowMs,
        usage: readUsage(),
        lastInteractionAt: lastCardInteractionAt(),
        changedAt: changedAtRef.current,
        previousOrder: orderRef.current,
      })
      orderRef.current = order
      const signature = JSON.stringify(next)
      if (signature === signatureRef.current) return
      signatureRef.current = signature
      setView(next)
    }

    compute()
    const unsubscribe = useEntityStore.subscribe((state, previous) => {
      if (state.entities !== previous.entities) noteLiveChanges(changedAtRef.current, previous.entities, state.entities, Date.now())
      if (state.entities !== previous.entities || state.connected !== previous.connected) compute()
    })
    const id = setInterval(compute, TICK_MS)
    return () => {
      unsubscribe()
      clearInterval(id)
    }
  }, [areaNameOf, areaIdOf, deviceOverrides, hiddenKey, favorites])

  return view
}
