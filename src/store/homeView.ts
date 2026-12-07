import { create } from 'zustand'
import {
  DEFAULT_PRESENCE_CONFIG,
  initialPresence,
  presenceReducer,
  type PresenceConfig,
  type PresenceEvent,
  type PresenceState,
  type PresenceSurface,
} from '../lib/kioskPresence'

/**
 * Stato della shell HomeView del kiosk (ADR §1.1–1.2): presenza (reducer puro di
 * `lib/kioskPresence`), quadrante corrente e Centro di controllo. La superficie
 * Quadranti/Casa vive nella presenza, così il ritorno al quadrante per timeout è
 * una sola transizione. Il Dettaglio resta in `useUIStore.selectedEntityId`.
 */
interface HomeViewStore {
  presence: PresenceState
  config: PresenceConfig
  faceIndex: number
  /** Quadrante iniziale: a lui si torna in `dim` e dopo `returnToFaceSeconds`. */
  startFaceIndex: number
  controlOpen: boolean
  /** Incrementa quando la shell torna da sola al quadrante: chiude dettagli e sheet. */
  returnedAt: number
  send: (event: PresenceEvent) => void
  setConfig: (config: PresenceConfig) => void
  setStartFaceIndex: (index: number) => void
  setFaceIndex: (index: number) => void
  setControlOpen: (open: boolean) => void
  navigate: (surface: PresenceSurface, at?: number) => void
  reset: (at?: number) => void
}

export const useHomeViewStore = create<HomeViewStore>((set, get) => ({
  presence: initialPresence(Date.now()),
  config: DEFAULT_PRESENCE_CONFIG,
  faceIndex: 0,
  startFaceIndex: 0,
  controlOpen: false,
  returnedAt: 0,
  send: (event) => {
    const { presence: prev, config } = get()
    const next = presenceReducer(prev, event, config)
    if (next === prev) return
    const returned = (event.type === 'tick' && prev.surface === 'home' && next.surface === 'face')
      || (next.mode === 'dim' && prev.mode !== 'dim')
    if (returned) {
      set((state) => ({ presence: next, faceIndex: state.startFaceIndex, controlOpen: false, returnedAt: state.returnedAt + 1 }))
    } else set({ presence: next })
  },
  setConfig: (config) => set({ config }),
  setStartFaceIndex: (startFaceIndex) => set({ startFaceIndex }),
  setFaceIndex: (faceIndex) => set({ faceIndex }),
  setControlOpen: (controlOpen) => set({ controlOpen }),
  navigate: (surface, at = Date.now()) => get().send({ type: 'navigate', at, surface }),
  reset: (at = Date.now()) => set((state) => ({ presence: initialPresence(at), faceIndex: state.startFaceIndex, controlOpen: false })),
}))
