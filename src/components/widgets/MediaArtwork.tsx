import { useEffect, useMemo, useReducer, type ElementType } from 'react'
import { haApi } from '../../api/backend'
import { artworkInitialState, artworkPendingUrl, artworkReduce } from '../../lib/artworkLoader'
import { nowPlayingKind } from '../../lib/nowPlaying'
import { mediaContentKey, mediaContentRevision, mediaCoverSources } from '../../lib/mediaArtwork'

/**
 * Copertina «In riproduzione». Al cambio di contenuto la vecchia immagine sparisce
 * SUBITO (segnaposto con icona); le risposte tardive del contenuto precedente sono
 * scartate dalla macchina a stati `artworkLoader`; nessun refresh periodico.
 * L'icona dell'app non è mai usata come copertina.
 */
export function MediaArtwork({ entityId, attributes, title, Icon }: {
  entityId: string
  attributes?: Record<string, unknown>
  /** Titolo corrente (testo alternativo dell'immagine). */
  title: string
  Icon: ElementType
  /** Non più usato: la cover non si rinfresca a tempo. Resta per compatibilità con i chiamanti. */
  playing?: boolean
}) {
  const contentKey = useMemo(() => mediaContentKey(entityId, attributes), [entityId, attributes])
  const sources = useMemo(() => mediaCoverSources(attributes), [attributes])
  const sourcesKey = sources.join('\n')
  const revision = useMemo(() => mediaContentRevision(contentKey), [contentKey])
  const kind = nowPlayingKind(attributes ?? {})
  const ratio = kind === 'movie' || kind === 'episode' ? '2 / 3' : kind === 'channel' ? '16 / 9' : '1'
  const [state, dispatch] = useReducer(artworkReduce, undefined, artworkInitialState)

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
  const shownUrl = current ? state.shownUrl : null
  const pendingUrl = current ? artworkPendingUrl(state) : null
  const slow = current && state.slow && !shownUrl

  return <div className="media-card-artwork absolute inset-0" data-media-cover-style data-media-cover-source={shownUrl ? 'provided' : 'missing'}>
    <div className="media-card-cover-frame" style={{ ['--media-cover-ratio' as string]: ratio }}>
      <div className="media-card-cover-art">
        {shownUrl
          ? <img src={haApi.imageUrl(shownUrl, entityId, revision)} alt={`Copertina: ${title}`} className="media-card-cover-image" />
          : <div className="media-card-cover-placeholder" aria-label="Copertina non disponibile"><Icon aria-hidden="true" /></div>}
        {pendingUrl && (
          <img
            key={`${contentKey}\n${pendingUrl}`}
            src={haApi.imageUrl(pendingUrl, entityId, revision)}
            alt=""
            aria-hidden="true"
            className="media-card-cover-image media-card-cover-loading"
            onLoad={() => dispatch({ type: 'loaded', contentKey, url: pendingUrl })}
            onError={() => dispatch({ type: 'failed', contentKey, url: pendingUrl, now: Date.now() })}
          />
        )}
        {slow && <span className="media-card-cover-slow" aria-hidden="true" />}
      </div>
    </div>
  </div>
}
