/**
 * Macchina a stati della copertina «In riproduzione». Modulo PURO (niente DOM
 * né timer: il chiamante inoltra gli eventi e un `tick`), quindi gira anche in
 * JavaScriptCore sull'Apple TV.
 *
 * Regole:
 * - al cambio di `contentKey` la vecchia immagine sparisce SUBITO (segnaposto);
 * - ogni risposta (caricata o fallita) vale solo per il contenuto e l'URL che
 *   la hanno richiesta: quelle tardive del contenuto precedente sono scartate;
 * - se la nuova immagine tarda, il segnaposto resta (`slow`); dopo il timeout
 *   si passa alla sorgente successiva e, finite le sorgenti, a `none`;
 * - stesso `contentKey` = nessun ricaricamento (niente refresh periodico).
 */

export const ARTWORK_SLOW_MS = 600
export const ARTWORK_TIMEOUT_MS = 10_000

export type ArtworkPhase = 'none' | 'loading' | 'shown'

export interface ArtworkState {
  contentKey: string | null
  sources: string[]
  /** Indice della sorgente in corso di caricamento. */
  index: number
  phase: ArtworkPhase
  /** URL attualmente visibile; null = segnaposto. */
  shownUrl: string | null
  startedAt: number
  /** Il caricamento supera ARTWORK_SLOW_MS: il segnaposto può mostrare un indicatore. */
  slow: boolean
}

export type ArtworkEvent =
  | { type: 'content'; contentKey: string; sources: readonly string[]; now: number }
  | { type: 'loaded'; contentKey: string; url: string }
  | { type: 'failed'; contentKey: string; url: string; now: number }
  | { type: 'tick'; now: number }

export function artworkInitialState(): ArtworkState {
  return { contentKey: null, sources: [], index: 0, phase: 'none', shownUrl: null, startedAt: 0, slow: false }
}

/** URL da richiedere adesso (non ancora mostrato), se c'è. */
export function artworkPendingUrl(state: ArtworkState): string | null {
  return state.phase === 'loading' ? (state.sources[state.index] ?? null) : null
}

function advance(state: ArtworkState, now: number): ArtworkState {
  const index = state.index + 1
  return index < state.sources.length
    ? { ...state, index, phase: 'loading', startedAt: now, slow: false }
    : { ...state, index, phase: state.shownUrl ? 'shown' : 'none', slow: false }
}

export function artworkReduce(state: ArtworkState, event: ArtworkEvent): ArtworkState {
  switch (event.type) {
    case 'content': {
      const sources = [...new Set(event.sources)]
      if (event.contentKey !== state.contentKey) {
        return {
          contentKey: event.contentKey,
          sources,
          index: 0,
          phase: sources.length ? 'loading' : 'none',
          shownUrl: null,
          startedAt: event.now,
          slow: false,
        }
      }
      const same = sources.length === state.sources.length && sources.every((source, i) => source === state.sources[i])
      if (same) return state
      // Stesso contenuto, sorgenti arrivate/cambiate dopo (attributi in ritardo):
      // la cover già visibile resta se è ancora fra le sorgenti.
      const keep = state.shownUrl && sources.includes(state.shownUrl) ? state.shownUrl : null
      if (keep) return { ...state, sources, index: sources.indexOf(keep) }
      return { ...state, sources, index: 0, phase: sources.length ? 'loading' : 'none', shownUrl: null, startedAt: event.now, slow: false }
    }
    case 'loaded': {
      if (event.contentKey !== state.contentKey || artworkPendingUrl(state) !== event.url) return state
      return { ...state, phase: 'shown', shownUrl: event.url, slow: false }
    }
    case 'failed': {
      if (event.contentKey !== state.contentKey || artworkPendingUrl(state) !== event.url) return state
      return advance(state, event.now)
    }
    case 'tick': {
      if (state.phase !== 'loading') return state
      const elapsed = event.now - state.startedAt
      if (elapsed >= ARTWORK_TIMEOUT_MS) return advance(state, event.now)
      if (elapsed >= ARTWORK_SLOW_MS && !state.slow) return { ...state, slow: true }
      return state
    }
  }
}
