import { describe, expect, it } from 'vitest'
import { ARTWORK_SLOW_MS, ARTWORK_TIMEOUT_MS, artworkInitialState, artworkPendingUrl, artworkReduce, type ArtworkState } from './artworkLoader'

const content = (state: ArtworkState, contentKey: string, sources: string[], now = 0) =>
  artworkReduce(state, { type: 'content', contentKey, sources, now })

describe('artworkLoader', () => {
  it('mostra la cover dopo il caricamento', () => {
    let s = content(artworkInitialState(), 'a', ['u1'])
    expect(s.phase).toBe('loading')
    expect(artworkPendingUrl(s)).toBe('u1')
    s = artworkReduce(s, { type: 'loaded', contentKey: 'a', url: 'u1' })
    expect(s).toMatchObject({ phase: 'shown', shownUrl: 'u1' })
  })

  it('al cambio contenuto la vecchia immagine sparisce subito', () => {
    let s = artworkReduce(content(artworkInitialState(), 'a', ['u1']), { type: 'loaded', contentKey: 'a', url: 'u1' })
    s = content(s, 'b', ['u2'], 100)
    expect(s.shownUrl).toBeNull()
    expect(s.phase).toBe('loading')
  })

  it('scarta le risposte tardive del contenuto precedente', () => {
    let s = content(artworkInitialState(), 'a', ['u1'])
    s = content(s, 'b', ['u2'], 50)
    const late = artworkReduce(s, { type: 'loaded', contentKey: 'a', url: 'u1' })
    expect(late).toBe(s)
    expect(artworkReduce(s, { type: 'failed', contentKey: 'a', url: 'u1', now: 60 })).toBe(s)
    // stessa chiave ma URL non in corso: scartata
    expect(artworkReduce(s, { type: 'loaded', contentKey: 'b', url: 'u1' })).toBe(s)
  })

  it('segnaposto lento, timeout e sorgente successiva, poi none', () => {
    let s = content(artworkInitialState(), 'a', ['u1', 'u2'], 0)
    s = artworkReduce(s, { type: 'tick', now: ARTWORK_SLOW_MS })
    expect(s.slow).toBe(true)
    s = artworkReduce(s, { type: 'tick', now: ARTWORK_TIMEOUT_MS })
    expect(artworkPendingUrl(s)).toBe('u2')
    expect(s.slow).toBe(false)
    s = artworkReduce(s, { type: 'failed', contentKey: 'a', url: 'u2', now: ARTWORK_TIMEOUT_MS + 5 })
    expect(s).toMatchObject({ phase: 'none', shownUrl: null })
  })

  it('stesso contenuto: nessun ricaricamento e sorgenti tardive caricate', () => {
    let s = content(artworkInitialState(), 'a', [])
    expect(s.phase).toBe('none')
    s = content(s, 'a', ['u1'], 10)
    expect(s.phase).toBe('loading')
    s = artworkReduce(s, { type: 'loaded', contentKey: 'a', url: 'u1' })
    expect(content(s, 'a', ['u1'], 99999)).toBe(s)
    expect(content(s, 'a', ['u1', 'u2'], 99999).shownUrl).toBe('u1')
  })
})
