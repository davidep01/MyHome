/**
 * Gesti di bordo del kiosk (ADR HomeView §1.1) — PURI, nessun DOM.
 *
 * Gli swipe si riconoscono solo se partono da una fascia RIENTRATA di 16–64 px dal
 * bordo (più le safe-area): così non si scontrano con i gesti di sistema Android /
 * Fully (HIG gestures.md: i gesti di sistema hanno la precedenza, mai inventarne
 * di nascosti). Ogni gesto ha un pulsante visibile equivalente: vedi
 * {@link SWIPE_BUTTON_LABELS}.
 */

export type EdgeSwipe = 'home' | 'control'

/** Bordo fisico: un tocco che parte qui è del sistema operativo, non nostro. */
export const EDGE_PHYSICAL_PX = 16
/** Profondità massima della fascia utile dal bordo inferiore. */
export const EDGE_BAND_MAX_PX = 64
/** Profondità della fascia in alto a destra da cui parte il Centro di controllo. */
export const TOP_BAND_MAX_PX = 112
/** Frazione di larghezza da cui inizia «in alto a destra». */
export const TOP_RIGHT_FROM = 0.6
/** Spostamento minimo (px) per riconoscere lo swipe. */
export const SWIPE_MIN_PX = 48
/** Quanto lo spostamento verticale deve prevalere su quello orizzontale. */
export const SWIPE_DOMINANCE = 1.5

/** Etichette dei pulsanti equivalenti: stesse stringhe nei pulsanti e nei test. */
export const SWIPE_BUTTON_LABELS = {
  home: 'Casa',
  control: 'Controlli',
  faces: 'Quadranti',
} as const

export interface Insets { top: number; right: number; bottom: number; left: number }
export interface Viewport { width: number; height: number }
export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 }

type Zone = 'bottom' | 'topRight'

/** Da dove parte il tocco: fascia inferiore, quadrante in alto a destra, oppure nessuno (centro o bordo fisico). */
export function startZone(x: number, y: number, viewport: Viewport, insets: Insets = NO_INSETS): Zone | null {
  const { width, height } = viewport
  if (!(width > 0) || !(height > 0)) return null
  const fromLeft = x - insets.left
  const fromRight = width - x - insets.right
  const fromTop = y - insets.top
  const fromBottom = height - y - insets.bottom
  if (fromLeft < EDGE_PHYSICAL_PX || fromRight < EDGE_PHYSICAL_PX || fromTop < EDGE_PHYSICAL_PX || fromBottom < EDGE_PHYSICAL_PX) return null
  if (fromBottom <= EDGE_BAND_MAX_PX) return 'bottom'
  if (x >= width * TOP_RIGHT_FROM && fromTop <= TOP_BAND_MAX_PX) return 'topRight'
  return null
}

export interface SwipeTracker {
  down(x: number, y: number): void
  /** Restituisce lo swipe appena riconosciuto (una sola volta per gesto) oppure null. */
  move(x: number, y: number): EdgeSwipe | null
  cancel(): void
}

/**
 * Riconosce lo swipe già durante il movimento (non al rilascio): su Android il
 * browser può emettere `pointercancel` appena prende il controllo del gesto.
 */
export function createSwipeTracker(env: () => { viewport: Viewport; insets?: Insets }): SwipeTracker {
  let start: { x: number; y: number; zone: Zone } | null = null
  return {
    down(x, y) {
      const { viewport, insets } = env()
      const zone = startZone(x, y, viewport, insets)
      start = zone ? { x, y, zone } : null
    },
    move(x, y) {
      if (!start) return null
      const dx = x - start.x
      const dy = y - start.y
      // Il movimento orizzontale è del carosello: lo swipe di bordo si annulla.
      if (Math.abs(dx) > SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy)) { start = null; return null }
      if (Math.abs(dy) < SWIPE_MIN_PX || Math.abs(dy) < Math.abs(dx) * SWIPE_DOMINANCE) return null
      const result: EdgeSwipe | null = start.zone === 'bottom' && dy < 0 ? 'home' : start.zone === 'topRight' && dy > 0 ? 'control' : null
      if (result) start = null
      return result
    },
    cancel() { start = null },
  }
}
