import { describe, expect, it } from 'vitest'
import { mediaCardStatus } from './utils/mediaCardStatus'
import { formatMediaTime, mediaPositionAt } from './utils/mediaProgress'

describe('media card live metadata', () => {
  it('advances playing progress from the pushed HA timestamp', () => {
    expect(mediaPositionAt({
      position: 10,
      duration: 120,
      updatedAt: '2026-07-19T12:00:00.000Z',
      playing: true,
    }, Date.parse('2026-07-19T12:00:05.000Z'))).toBe(15)
  })

  it('clamps playback and formats long live streams', () => {
    expect(mediaPositionAt({ position: 118, duration: 120, updatedAt: '2026-07-19T12:00:00.000Z', playing: true }, Date.parse('2026-07-19T12:00:10.000Z'))).toBe(120)
    expect(formatMediaTime(46_803)).toBe('13:00:03')
  })
})

describe('media card status', () => {
  it('senza brano lo stato compare una sola volta', () => {
    expect(mediaCardStatus('idle', {})).toEqual({ title: 'Nessuna riproduzione', showStatus: false })
    expect(mediaCardStatus('off', {})).toEqual({ title: 'Spento', showStatus: false })
  })
  it('con brano il titolo e la riga di stato sono distinti', () => {
    expect(mediaCardStatus('playing', { media_title: 'Brano' })).toEqual({ title: 'Brano', showStatus: true })
  })
})

describe('media card lines', () => {
  it('episodio, stanza e dispositivo in righe distinte', async () => {
    const { mediaCardLines } = await import('./utils/mediaCardStatus')
    const lines = mediaCardLines({
      entity_id: 'media_player.tv', state: 'playing',
      attributes: { media_content_type: 'tvshow', media_title: 'Pilot', media_series_title: 'Serie', media_season: 2, media_episode: 5 },
    }, 'TV', 'Soggiorno')
    expect(lines).toMatchObject({ title: 'Pilot', detail: 'Serie', episode: 'S2 · E5', where: 'Soggiorno · TV', idle: false })
  })
  it('senza riproduzione resta lo stato nel titolo', async () => {
    const { mediaCardLines } = await import('./utils/mediaCardStatus')
    expect(mediaCardLines({ entity_id: 'media_player.tv', state: 'off', attributes: {} }, 'TV')).toMatchObject({ title: 'Spento', where: 'TV', idle: true })
  })
})
