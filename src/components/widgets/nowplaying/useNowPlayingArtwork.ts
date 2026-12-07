import { useEffect, useMemo, useReducer, useState, type SyntheticEvent } from 'react'
import { haApi } from '../../../api/backend'
import { artworkInitialState, artworkPendingUrl, artworkReduce } from '../../../lib/artworkLoader'
import { artworkAmbient, artworkShape, dominantFromPixels, type ArtworkAmbient, type ArtworkShape } from '../../../lib/artworkPalette'
import { mediaContentKey, mediaContentRevision, mediaCoverSources } from '../../../lib/mediaArtwork'

export interface ArtworkSample {
  shape: ArtworkShape
  ambient?: ArtworkAmbient
}

// Campioni per URL già risolto (proxy + revisione): un contenuto riascoltato
// non ricampiona e non ricalcola il colore. Limite fisso: memoria costante.
const samples = new Map<string, ArtworkSample>()
const MAX_SAMPLES = 48

function remember(url: string, sample: ArtworkSample) {
  samples.set(url, sample)
  if (samples.size > MAX_SAMPLES) samples.delete(samples.keys().next().value!)
}

/** Forma e colore dall'immagine GIÀ caricata (stessa origine: canvas non contaminato). */
function sampleImage(img: HTMLImageElement): ArtworkSample {
  const shape = artworkShape(img.naturalWidth, img.naturalHeight)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 12
    canvas.height = 12
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return { shape }
    ctx.drawImage(img, 0, 0, 12, 12)
    const dominant = dominantFromPixels(ctx.getImageData(0, 0, 12, 12).data)
    return dominant ? { shape, ambient: artworkAmbient(dominant) } : { shape }
  } catch {
    return { shape }
  }
}

export interface NowPlayingArtworkView {
  /** URL (già via proxy) dell'immagine da mostrare; undefined = ripiego. */
  src?: string
  /** URL in caricamento, da montare nascosto con `onLoad`/`onError`. */
  pendingSrc?: string
  /** Il caricamento è lento: il ripiego può mostrarlo. */
  slow: boolean
  sample?: ArtworkSample
  onLoad: (event: SyntheticEvent<HTMLImageElement>) => void
  onError: () => void
}

/**
 * Copertina «In riproduzione»: riusa la macchina a stati pura `artworkLoader`
 * (niente cover del contenuto precedente, risposte tardive scartate, timeout
 * con sorgente successiva) e aggiunge forma reale e colore ambientale.
 * L'icona dell'app non è mai usata come copertina (`mediaCoverSources`).
 */
export function useNowPlayingArtwork(entityId: string, attributes?: Record<string, unknown>): NowPlayingArtworkView {
  const contentKey = useMemo(() => mediaContentKey(entityId, attributes), [entityId, attributes])
  const sourcesKey = useMemo(() => mediaCoverSources(attributes).join('\n'), [attributes])
  const revision = useMemo(() => mediaContentRevision(contentKey), [contentKey])
  const [state, dispatch] = useReducer(artworkReduce, undefined, artworkInitialState)
  const [, bump] = useState(0)

  useEffect(() => {
    dispatch({ type: 'content', contentKey, sources: sourcesKey ? sourcesKey.split('\n') : [], now: Date.now() })
  }, [contentKey, sourcesKey])

  useEffect(() => {
    if (state.phase !== 'loading') return
    const timer = window.setInterval(() => dispatch({ type: 'tick', now: Date.now() }), 250)
    return () => clearInterval(timer)
  }, [state.phase, state.contentKey, state.index])

  // Derivato in render: nessun fotogramma con la cover del contenuto precedente.
  const current = state.contentKey === contentKey
  const shown = current ? state.shownUrl : null
  const pending = current ? artworkPendingUrl(state) : null
  const proxied = (url: string | null) => url ? haApi.imageUrl(url, entityId, revision) : undefined
  const src = proxied(shown)
  const pendingSrc = proxied(pending)

  const onLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    if (!pending || !pendingSrc) return
    if (!samples.has(pendingSrc)) {
      remember(pendingSrc, sampleImage(event.currentTarget))
      bump((n) => n + 1)
    }
    dispatch({ type: 'loaded', contentKey, url: pending })
  }

  const onError = () => {
    if (pending) dispatch({ type: 'failed', contentKey, url: pending, now: Date.now() })
  }

  const sample = src ? samples.get(src) : undefined
  return { src, pendingSrc, slow: current && state.slow && !shown, sample, onLoad, onError }
}
