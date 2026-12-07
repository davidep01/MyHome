import { describe, expect, it } from 'vitest'
import { buildNowPlaying, episodeLabel, nowPlayingControls, nowPlayingKind, nowPlayingWhere, pickNowPlaying } from './nowPlaying'
import { mediaContentKey, mediaCoverSources } from './mediaArtwork'

const music = {
  entity_id: 'media_player.sala',
  state: 'playing',
  attributes: {
    friendly_name: 'Speaker', media_content_type: 'music', media_title: 'Brano', media_artist: 'Artista',
    media_album_name: 'Album', entity_picture: '/api/media_player_proxy/media_player.sala?token=a',
    media_position: 30, media_duration: 200, media_position_updated_at: '2026-12-07T10:00:00Z',
    supported_features: 1 | 2 | 4 | 8 | 16 | 32 | 16384,
  },
}
const show = {
  entity_id: 'media_player.tv',
  state: 'paused',
  attributes: {
    friendly_name: 'TV', media_content_type: 'tvshow', media_title: 'Pilot', media_series_title: 'Serie',
    media_season: 2, media_episode: 5, app_name: 'Streaming', app_icon: 'https://x.test/icon.png',
    entity_picture: 'https://x.test/poster.jpg',
  },
}
const channel = {
  entity_id: 'media_player.salotto',
  state: 'playing',
  attributes: { friendly_name: 'Salotto', media_content_type: 'channel', media_channel: 'Rai 1', media_title: 'Telegiornale' },
}

describe('nowPlaying', () => {
  it('descrive musica, serie e canale', () => {
    const { active } = buildNowPlaying([music, show, channel], { roomOf: (id) => (id.endsWith('sala') ? 'Soggiorno' : undefined) })
    const m = active.find((p) => p.playerId === music.entity_id)!
    expect(m).toMatchObject({ kind: 'music', title: 'Brano', subtitle: 'Artista · Album', room: 'Soggiorno' })
    expect(m.artwork).toMatchObject({ kind: 'cover', sources: ['/api/media_player_proxy/media_player.sala?token=a'] })
    expect(m.progress).toMatchObject({ position: 30, duration: 200, playing: true })
    const s = active.find((p) => p.playerId === show.entity_id)!
    expect(s).toMatchObject({ kind: 'episode', title: 'Pilot', subtitle: 'Serie', episodeLabel: 'S2 · E5', state: 'paused' })
    expect(s.artwork?.kind).toBe('poster')
    const c = active.find((p) => p.playerId === channel.entity_id)!
    expect(c).toMatchObject({ kind: 'channel', channel: 'Rai 1', program: 'Telegiornale', subtitle: 'Rai 1' })
  })

  it("l'icona dell'app non è mai copertina", () => {
    const s = buildNowPlaying([{ ...show, attributes: { ...show.attributes, entity_picture: undefined } }]).active[0]
    expect(s.artwork).toBeUndefined()
    expect(s.appIcon).toBe('https://x.test/icon.png')
    expect(mediaCoverSources({ app_icon: 'https://x.test/i.png' })).toEqual([])
  })

  it('ordina: in riproduzione, ultimo comandato, stanza; ignora i player fermi', () => {
    const idle = { entity_id: 'media_player.off', state: 'off', attributes: {} }
    const set = buildNowPlaying([show, idle, channel, music], { lastCommandedId: 'media_player.sala' })
    expect(set.active.map((p) => p.playerId)).toEqual(['media_player.sala', 'media_player.salotto', 'media_player.tv'])
    expect(set.primary?.playerId).toBe('media_player.sala')
    expect(pickNowPlaying(set, 'media_player.tv')?.playerId).toBe('media_player.tv')
    expect(pickNowPlaying(set, 'media_player.gone')?.playerId).toBe('media_player.sala')
    const byRoom = buildNowPlaying([music, channel], { roomOf: (id) => (id === channel.entity_id ? 'Salotto' : 'Altro'), preferredRoom: 'Salotto' })
    expect(byRoom.primary?.playerId).toBe(channel.entity_id)
  })

  it('i controlli vengono da supported_features', () => {
    expect(nowPlayingControls(music.attributes)).toEqual({ play: true, pause: true, stop: false, next: true, prev: true, seek: true, volume: true, mute: true })
    expect(nowPlayingControls({})).toMatchObject({ play: true, pause: true, next: false, seek: false, volume: false })
    expect(nowPlayingControls({ supported_features: 16384 })).toMatchObject({ play: true, pause: false })
  })

  it('classifica il tipo e le etichette episodio', () => {
    expect(nowPlayingKind({ media_content_type: 'movie' })).toBe('movie')
    expect(nowPlayingKind({ media_series_title: 'X' })).toBe('episode')
    expect(nowPlayingKind({ media_channel: 'X' })).toBe('channel')
    expect(nowPlayingKind({})).toBe('other')
    expect(episodeLabel({ media_season: 1 })).toBe('S1')
    expect(episodeLabel({ media_episode: '7' })).toBe('E7')
    expect(episodeLabel({})).toBeUndefined()
  })

  it('contentKey cambia col contenuto ma non con URL, posizione o volume', () => {
    const a = mediaContentKey('p', { media_title: 'A', entity_picture: '/x?token=1', media_position: 1 })
    expect(mediaContentKey('p', { media_title: 'A', entity_picture: '/x?token=2', media_position: 90 })).toBe(a)
    expect(mediaContentKey('p', { media_title: 'B' })).not.toBe(a)
    expect(mediaContentKey('q', { media_title: 'A' })).not.toBe(a)
  })

  it('stanza e dispositivo in una riga', () => {
    const p = buildNowPlaying([music], { roomOf: () => 'Soggiorno' }).active[0]
    expect(nowPlayingWhere(p)).toBe('Soggiorno · Speaker')
  })
})

describe('nowPlayingFormat', () => {
  const play = (attributes: Record<string, unknown>) =>
    buildNowPlaying([{ entity_id: 'media_player.x', state: 'playing', attributes: { media_title: 'T', ...attributes } }]).primary!

  it('distingue brani, podcast, radio e video', () => {
    expect(play({ media_content_type: 'music', media_artist: 'A', media_duration: 200 }).format).toBe('song')
    expect(play({ media_content_type: 'podcast' }).format).toBe('podcast')
    expect(play({ media_content_type: 'music', media_artist: 'In diretta', app_name: 'TuneIn' }).format).toBe('radio')
    expect(play({ media_content_type: 'music', source: 'Radio' }).format).toBe('radio')
    // L'artista non decide: «Radiohead» o «Live» senza durata restano brani.
    expect(play({ media_content_type: 'music', media_artist: 'Radiohead' }).format).toBe('song')
    expect(play({ media_content_type: 'music', media_artist: 'Live' }).format).toBe('song')
    expect(play({ media_content_type: 'video', entity_picture: '/x.jpg' }).format).toBe('video')
    expect(play({ app_name: 'YouTube', entity_picture: '/x.jpg' }).format).toBe('video')
    expect(play({ media_series_title: 'S', media_season: 1 }).format).toBe('episode')
  })

  it('i video usano la proporzione del fotogramma, non della locandina', () => {
    expect(play({ media_content_type: 'video', entity_picture: '/x.jpg' }).artwork?.kind).toBe('frame')
    expect(play({ media_content_type: 'movie', entity_picture: '/x.jpg' }).artwork?.kind).toBe('poster')
  })
})
