import { create } from 'zustand'
import {
  DEFAULT_PRESENCE_CONFIG,
  initialPresence,
  presenceReducer,
  type PresenceConfig,
  type PresenceEvent,
  type PresenceState,
} from '../lib/kioskPresence'

/**
 * Stato della shell HomeView del kiosk: presenza (reducer puro di `lib/kioskPresence`)
 * e Centro di controllo. La Casa è l'unica superficie: la schermata si azzera SOLO
 * quando entra in `dim` (nessuno sta usando lo schermo), mai in `near`/`far`.
 * Il Dettaglio resta in `useUIStore.selectedEntityId`.
 */
interface HomeViewStore {
  presence: PresenceState
  config: PresenceConfig
  controlOpen: boolean
  /** Incrementa a ogni ingresso in `dim`: chiude dettaglio, Centro, stanza/categoria e riporta lo scroll in cima. */
  resetAt: number
  send: (event: PresenceEvent) => void
  setConfig: (config: PresenceConfig) => void
  setControlOpen: (open: boolean) => void
  reset: (at?: number) => void
}

export const useHomeViewStore = create<HomeViewStore>((set, get) => ({
  presence: initialPresence(Date.now()),
  config: DEFAULT_PRESENCE_CONFIG,
  controlOpen: false,
  resetAt: 0,
  send: (event) => {
    const { presence: prev, config } = get()
    const next = presenceReducer(prev, event, config)
    if (next === prev) return
    if (next.mode === 'dim' && prev.mode !== 'dim') {
      set((state) => ({ presence: next, controlOpen: false, resetAt: state.resetAt + 1 }))
    } else set({ presence: next })
  },
  setConfig: (config) => set({ config }),
  setControlOpen: (controlOpen) => set({ controlOpen }),
  reset: (at = Date.now()) => set({ presence: initialPresence(at), controlOpen: false }),
}))
