import { afterEach, describe, expect, it } from 'vitest'
import type { HassEntity } from 'home-assistant-js-websocket'
import { MyHomeKernel, buildTvHomeInfo, composeHomeView, describeTvCard, detectDoorbellRings, packBentoRows, resetKernel, tvCameraBadge } from './kernel'
import { mapEntityToWidgetCard } from '../../components/widgets/utils/mapEntityToWidgetCard'

function entity(entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity {
  return { entity_id, state, attributes, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } } as HassEntity
}

const NOW = Date.parse('2026-12-05T12:00:00Z')

describe('kernel Apple TV', () => {
  afterEach(() => resetKernel())

  it('compone la stessa home del kiosk: solo il configurato, con taglie bento', () => {
    const out = composeHomeView({
      entities: {
        'light.salotto': entity('light.salotto', 'on', { friendly_name: 'Luce salotto', brightness: 255 }),
        'switch.forno': entity('switch.forno', 'off', { friendly_name: 'Forno' }),
        'light.cantina': entity('light.cantina', 'off', { friendly_name: 'Cantina' }),
      },
      deviceOverrides: { 'light.salotto': { enabled: true }, 'switch.forno': { enabled: true } },
      nowMs: NOW,
      connected: true,
    })
    expect(out.hero.map((slot) => slot.entityId)).toEqual(['light.salotto', 'switch.forno'])
    expect(out.layout).toEqual({ cols: 1, rows: 2, lines: [[0], [1]] })
    expect(out.hero[0].card).toMatchObject({ title: 'Luce salotto', state: 'Accesa · 100%', icon: 'AnimLightbulb', primary: { domain: 'light', service: 'toggle', hold: false } })
  })

  it('la card è identica a quella del kiosk, a parte l’icona', () => {
    const e = entity('climate.studio', 'heat', { friendly_name: 'Studio', current_temperature: 19.5, temperature: 21, hvac_action: 'heating' })
    const tv = describeTvCard(e, 'climate.studio')
    const kiosk: Partial<ReturnType<typeof mapEntityToWidgetCard>> = { ...mapEntityToWidgetCard(e, { id: 'climate.studio', roomId: 'x', entityId: 'climate.studio', label: '', type: 'climate', sortOrder: 0 }) }
    delete kiosk.Icon // l'icona sulla TV è un SF Symbol, non un componente React
    expect(tv).toMatchObject(kiosk)
    expect(tv.state).toBe('Riscalda · stanza 19,5°')
    // Il clima si regola nel dettaglio: nessuna azione diretta sul tasto Select.
    expect(tv.primary).toBeUndefined()
  })

  it('le serrature non hanno mai un click diretto', () => {
    expect(describeTvCard(entity('lock.porta', 'locked'), 'lock.porta').primary).toBeUndefined()
  })

  it('un cancello a impulso su relè richiede la pressione prolungata, mai un toggle', () => {
    const card = describeTvCard(entity('switch.cancello', 'off', { friendly_name: 'Cancello' }), 'switch.cancello', { type: 'lock' })
    expect(card.interaction).toBe('momentary-hold')
    expect(card.primary).toEqual({ domain: 'switch', service: 'turn_on', hold: true })
    const button = describeTvCard(entity('button.portone', 'unknown', { friendly_name: 'Portone' }), 'button.portone', { type: 'lock' })
    expect(button.primary).toMatchObject({ domain: 'button', service: 'press', hold: true })
  })

  it('una card non raggiungibile porta il testo di disponibilità; una valida no', () => {
    const since = new Date(NOW - 3 * 3600_000).toISOString()
    const dead = { ...entity('light.bagno', 'unavailable', { friendly_name: 'Bagno' }), last_changed: since }
    const out = composeHomeView({
      entities: { 'light.bagno': dead, 'light.salotto': entity('light.salotto', 'on', { friendly_name: 'Salotto' }) },
      deviceOverrides: { 'light.bagno': { enabled: true }, 'light.salotto': { enabled: true } },
      nowMs: NOW,
      connected: true,
    })
    const by = (id: string) => out.hero.find((slot) => slot.entityId === id)?.card
    expect(by('light.bagno')?.availabilityText).toMatch(/^Non raggiungibile/)
    expect(by('light.salotto')?.availabilityText).toBeUndefined()
    expect(describeTvCard(dead, 'light.bagno', undefined, undefined, NOW).availabilityText).toBe(by('light.bagno')?.availabilityText)
    expect(describeTvCard(dead, 'light.bagno').availabilityText).toBeUndefined()
  })

  it('le stanze espongono il riassunto parlante', () => {
    const out = composeHomeView({
      entities: { 'light.salotto': entity('light.salotto', 'on', { friendly_name: 'Luce' }) },
      deviceOverrides: { 'light.salotto': { enabled: true } },
      registry: { areas: [{ area_id: 'soggiorno', name: 'Soggiorno' }], devices: [], entities: [{ entity_id: 'light.salotto', area_id: 'soggiorno', device_id: null, hidden_by: null, platform: 'hue' }] },
      nowMs: NOW,
      connected: true,
    })
    expect(out.rooms[0].summary).toBe('1 luce')
  })

  it('una luce non configurata che si accende dal vivo si palesa', () => {
    const base = { deviceOverrides: { 'switch.forno': { enabled: true } }, connected: true }
    composeHomeView({ ...base, nowMs: NOW, entities: { 'switch.forno': entity('switch.forno', 'off'), 'light.cucina': entity('light.cucina', 'off', { friendly_name: 'Cucina' }) } })
    const out = composeHomeView({ ...base, nowMs: NOW + 1000, entities: { 'switch.forno': entity('switch.forno', 'off'), 'light.cucina': entity('light.cucina', 'on', { friendly_name: 'Cucina' }) } })
    expect(out.hero.find((slot) => slot.entityId === 'light.cucina')?.reason).toBe('Appena acceso')
  })

  it('raggruppa le stanze dal registry HA', () => {
    const out = composeHomeView({
      entities: { 'light.salotto': entity('light.salotto', 'on', { friendly_name: 'Luce' }) },
      deviceOverrides: { 'light.salotto': { enabled: true } },
      registry: { areas: [{ area_id: 'soggiorno', name: 'Soggiorno' }], devices: [], entities: [{ entity_id: 'light.salotto', area_id: 'soggiorno', device_id: null, hidden_by: null, platform: 'hue' }] },
      nowMs: NOW,
      connected: true,
    })
    expect(out.rooms).toMatchObject([{ key: 'soggiorno', title: 'Soggiorno', lightsOn: 1, activity: 'light' }])
    expect(out.hero[0].card?.areaName).toBe('Soggiorno')
  })

  it('il campanello suona solo su una transizione recente, mai alla prima osservazione', () => {
    const doorbells = [{ id: 'porta', name: 'Ingresso', entityId: 'binary_sensor.porta', cameraEntityId: 'camera.porta' }]
    const at = new Date(NOW).toISOString()
    const ringing = { ...entity('binary_sensor.porta', 'on'), last_changed: at }
    expect(detectDoorbellRings({ doorbells, nowMs: NOW, entities: { 'binary_sensor.porta': ringing } })).toEqual([])
    detectDoorbellRings({ doorbells, nowMs: NOW, entities: { 'binary_sensor.porta': entity('binary_sensor.porta', 'off') } })
    expect(detectDoorbellRings({ doorbells, nowMs: NOW + 500, entities: { 'binary_sensor.porta': ringing } }))
      .toEqual([{ id: 'porta', name: 'Ingresso', entityId: 'binary_sensor.porta', cameraEntityId: 'camera.porta' }])
  })

  it('impagina le righe come grid-auto-flow: dense, senza buchi', () => {
    expect(packBentoRows([2, 1, 1, 1, 1], 3)).toEqual([[0, 1], [2, 3, 4]])
    // Due tessere doppie su tre colonne: la seconda non ci sta, una singola riempie il buco.
    expect(packBentoRows([2, 2, 1, 1, 1, 1, 1], 3)).toEqual([[0, 2], [1, 3], [4, 5, 6]])
    expect(packBentoRows([], 4)).toEqual([])
  })

  it('le videocamere vanno nella tendina, mai fra le card', () => {
    const out = composeHomeView({
      entities: {
        'camera.ingresso': entity('camera.ingresso', 'idle'),
        'camera.garage': entity('camera.garage', 'idle'),
        'camera.porta': entity('camera.porta', 'idle'),
      },
      deviceOverrides: { 'camera.ingresso': { enabled: true } },
      doorbells: [{ id: 'p', name: 'Porta', entityId: 'binary_sensor.porta', cameraEntityId: 'camera.porta' }],
      nowMs: NOW,
      connected: true,
    })
    expect(out.hero).toEqual([])
    expect(out.cameras).toEqual(['camera.porta', 'camera.ingresso'])
  })

  it('camere della home: anteprima Ring mappata sulla snapshot, solo-WebRTC mai live sulla TV', () => {
    const out = composeHomeView({
      entities: {
        'camera.porta_live_view': entity('camera.porta_live_view', 'idle', { friendly_name: 'Porta Live view' }),
        'camera.porta_snapshot': entity('camera.porta_snapshot', 'idle', { timestamp: '2026-12-05T11:58:00Z' }),
        'camera.giardino': entity('camera.giardino', 'streaming', { friendly_name: 'Giardino', supported_features: 2 }),
        'camera.box': entity('camera.box', 'idle', { friendly_name: 'Box', supported_features: 0 }),
      },
      deviceOverrides: { 'camera.porta_live_view': { enabled: true }, 'camera.giardino': { enabled: true }, 'camera.box': { enabled: true } },
      nowMs: NOW,
      connected: true,
    })
    const tile = (id: string) => out.cameraTiles?.find((t) => t.entityId === id)
    expect(tile('camera.porta_live_view')).toMatchObject({ previewEntityId: 'camera.porta_snapshot', previewAvailable: true, liveCapable: false, webRtcOnly: true, snapshotAt: Date.parse('2026-12-05T11:58:00Z') })
    expect(tile('camera.giardino')).toMatchObject({ previewEntityId: 'camera.giardino', liveCapable: true, name: 'Giardino' })
    expect(tile('camera.box')?.liveCapable).toBe(false)
    expect(out.cameraTiles?.map((t) => t.entityId)).toEqual(out.cameras)
  })

  it('in riproduzione: serie con episodio, musica e scelta del player', () => {
    const entities = {
      'media_player.salotto': entity('media_player.salotto', 'playing', { friendly_name: 'TV Salotto', media_content_type: 'tvshow', media_title: 'Il ritorno', media_series_title: 'La Serie', media_season: 2, media_episode: 5, entity_picture: '/api/media_player_proxy/media_player.salotto?token=x' }),
      'media_player.cucina': entity('media_player.cucina', 'paused', { friendly_name: 'Cucina', media_content_type: 'music', media_title: 'Brano', media_artist: 'Artista' }),
      'media_player.nascosto': entity('media_player.nascosto', 'playing', { friendly_name: 'Nascosto', media_title: 'X' }),
    }
    const base = { entities, hiddenEntities: ['media_player.nascosto'], nowMs: NOW, connected: true }
    const out = composeHomeView(base)
    expect(out.nowPlaying?.active.map((p) => p.playerId)).toEqual(['media_player.salotto', 'media_player.cucina'])
    expect(out.nowPlaying?.primary).toMatchObject({ kind: 'episode', title: 'Il ritorno', subtitle: 'La Serie', episodeLabel: 'S2 · E5', where: 'TV Salotto', artwork: { kind: 'poster' } })
    const chosen = composeHomeView({ ...base, selectedPlayerId: 'media_player.cucina' })
    expect(chosen.nowPlaying?.primary).toMatchObject({ playerId: 'media_player.cucina', kind: 'music', subtitle: 'Artista' })
    expect(chosen.nowPlaying?.active[0].playerId).toBe('media_player.cucina')
    // Selezione non più attiva: torna il primo per regola.
    expect(composeHomeView({ ...base, selectedPlayerId: 'media_player.spento' }).nowPlaying?.primary?.playerId).toBe('media_player.salotto')
  })

  it('in casa: aperture, luci accese e scena serale, solo dal configurato', () => {
    const evening = new Date(NOW); evening.setHours(20, 30, 0, 0)
    const info = buildTvHomeInfo({
      entities: {
        'binary_sensor.porta': entity('binary_sensor.porta', 'on', { friendly_name: 'Porta ingresso', device_class: 'door' }),
        'binary_sensor.finestra': entity('binary_sensor.finestra', 'off', { friendly_name: 'Finestra', device_class: 'window' }),
        'light.a': entity('light.a', 'on', { friendly_name: 'Lampada' }),
        'light.b': entity('light.b', 'on', { friendly_name: 'Faretti' }),
        'light.nonconf': entity('light.nonconf', 'on', { friendly_name: 'Altra' }),
        'scene.serata_film': entity('scene.serata_film', 'scening', { friendly_name: 'Serata film' }),
      },
      overrides: { 'binary_sensor.porta': { enabled: true }, 'binary_sensor.finestra': { enabled: true }, 'light.a': { enabled: true }, 'light.b': { enabled: true }, 'scene.serata_film': { enabled: true } },
      alerts: [],
      nowMs: evening.getTime(),
    })
    expect(info.map((i) => i.kind)).toEqual(['openings', 'lights', 'scene'])
    expect(info[0]).toMatchObject({ title: 'Porta ingresso: aperta', entityIds: ['binary_sensor.porta'] })
    expect(info[1]).toMatchObject({ title: '2 luci accese', entityIds: ['light.a', 'light.b'], action: { service: 'turn_off' }, accentColor: 'var(--offline-amber)', active: true })
    expect(info[2]).toMatchObject({ title: 'Serata film', detail: 'Scena serale', action: { domain: 'scene', service: 'turn_on' } })
    expect(info.length).toBeLessThanOrEqual(5)
  })

  it('in casa: il clima attivo porta il colore del clima, non il grigio spento', () => {
    const info = buildTvHomeInfo({
      entities: { 'climate.sala': entity('climate.sala', 'heat', { friendly_name: 'Sala', hvac_action: 'heating' }) },
      overrides: { 'climate.sala': { enabled: true } },
      alerts: [],
      nowMs: NOW,
    })
    expect(info.find((i) => i.key === 'category:climate')).toMatchObject({ detail: '1 attivo', active: true, accentColor: 'var(--alert-orange)' })
  })

  it('badge camera: «In diretta» solo con avanzamento, fermo immagine = «Istantanea hh:mm»', () => {
    const at = new Date(NOW); at.setHours(14, 32, 0, 0)
    expect(tvCameraBadge({ kind: 'live', transport: 'hls', since: 1, lastAdvanceAt: 2 }, null)).toEqual({ label: 'In diretta', live: true, tone: 'live' })
    expect(tvCameraBadge({ kind: 'connecting', since: 1 }, at.getTime())).toMatchObject({ label: 'Istantanea 14:32', live: false, detail: 'Connessione…' })
    expect(tvCameraBadge({ kind: 'connecting', since: 1 }, null)).toMatchObject({ label: 'Connessione…', live: false })
    expect(tvCameraBadge({ kind: 'lost', since: 1, retryAt: 2, attempts: 1 }, null)).toMatchObject({ label: 'Non disponibile', live: false })
    expect(tvCameraBadge({ kind: 'snapshot', at: at.getTime() }, null).label).toBe('Istantanea 14:32')
  })

  it('ponte JSON: flusso camera, budget e copertina passano dal kernel', () => {
    const live = JSON.parse(MyHomeKernel.cameraFeedReduce(JSON.stringify({ kind: 'connecting', since: 0 }), JSON.stringify({ type: 'advance', transport: 'hls', now: 5 })))
    expect(live.kind).toBe('live')
    const cap = { liveCapable: true, transports: ['hls'], webRtcOnly: false }
    const slots = JSON.parse(MyHomeKernel.allocateLiveSlots(JSON.stringify(['a', 'b', 'c', 'd'].map((entityId) => ({ entityId, visible: entityId !== 'b', capability: cap }))), 'grid'))
    expect(slots).toEqual(['a', 'c', 'd'])
    const loading = MyHomeKernel.artworkReduce(JSON.stringify({ contentKey: null, sources: [], index: 0, phase: 'none', shownUrl: null, startedAt: 0, slow: false }), JSON.stringify({ type: 'content', contentKey: 'k1', sources: ['/a.jpg'], now: 0 }))
    expect(MyHomeKernel.artworkPendingUrl(loading)).toBe('/a.jpg')
    // Risposta tardiva del contenuto precedente: scartata.
    const changed = MyHomeKernel.artworkReduce(loading, JSON.stringify({ type: 'content', contentKey: 'k2', sources: [], now: 1 }))
    const late = JSON.parse(MyHomeKernel.artworkReduce(changed, JSON.stringify({ type: 'loaded', contentKey: 'k1', url: '/a.jpg' })))
    expect(late).toMatchObject({ contentKey: 'k2', shownUrl: null, phase: 'none' })
  })
})


describe('HomeView v2 Apple TV', () => {
  afterEach(() => resetKernel())
  const entities = {
    'light.a': entity('light.a', 'off', { friendly_name: 'Luce A' }),
    'light.b': entity('light.b', 'on', { friendly_name: 'Luce B' }),
    'person.davide': entity('person.davide', 'home', { friendly_name: 'Davide' }),
    'camera.sala': entity('camera.sala', 'idle', { supported_features: 2 }),
  }
  const overrides = Object.fromEntries(Object.keys(entities).map((id) => [id, { enabled: true }]))
  it('preferiti stabili, sezioni e span L seguono la stessa geometria bento', () => {
    const homeView = { favorites: [{ id: 'light.b', size: 'L' as const }, { id: 'light.a', size: 'S' as const }], faces: [] }
    const input = { entities, deviceOverrides: overrides, homeView, nowMs: NOW, connected: true }
    const first = composeHomeView(input)
    expect(first.apiVersion).toBe(2)
    expect(first.sections[0].items.map((item) => [item.entityId, item.col, item.row, item.span, item.rowSpan]))
      .toEqual([['light.b', 0, 0, 2, 2], ['light.a', 2, 0, 1, 1]])
    const next = composeHomeView({ ...input, nowMs: NOW + 100_000, usage: {}, entities: { ...entities, 'light.a': entity('light.a', 'on') } })
    expect(next.sections[0].items.map((item) => item.key)).toEqual(first.sections[0].items.map((item) => item.key))
  })
  it('ospiti: niente persone, camere o suggerimenti personali', () => {
    const out = composeHomeView({ entities, deviceOverrides: overrides, guestMode: true, nowMs: NOW, connected: true,
      homeView: { favorites: [{ id: 'person.davide', size: 'S' }, { id: 'light.a', size: 'S' }],
        faces: [{ id: 'p', kind: 'photos' }, { id: 'c', kind: 'homeCamera' }, { id: 'a', kind: 'calendar' }] } })
    expect(out.sections.flatMap((section) => section.items.map((item) => item.entityId))).toEqual(['light.a'])
    expect(out.cameras).toEqual([])
    expect(JSON.stringify(out)).not.toContain('person.davide')
  })
  it('preferenze per dispositivo e gruppi: stessa fonte della casa', () => {
    const out = composeHomeView({ entities, deviceOverrides: overrides, deviceId: 'tv', nowMs: NOW, connected: true,
      groups: [{ id: 'salotto', label: 'Salotto', entityIds: ['light.a', 'light.b'] }],
      homeView: { favorites: [{ id: 'group:salotto', size: 'M' }], faces: [{ id: 'home', kind: 'homeModular' }, { id: 'clock', kind: 'clock' }],
        appearance: 'clear', devices: { tv: { faceIds: ['clock'], appearance: 'tinted', tint: 'sage' } } } })
    expect(out.appearance).toEqual({ mode: 'tinted', tint: 'sage' })
    expect(out.sections[0].items[0].card).toMatchObject({ title: 'Salotto', state: '1 acceso' })
    expect(out.sections[0].items[0].card?.primary).toBeUndefined()
  })
  it('i quadranti salvati nei dati legacy non producono più nulla: la TV ha solo la home', () => {
    const out = composeHomeView({ entities, deviceOverrides: overrides, nowMs: NOW, connected: true,
      homeView: { favorites: [{ id: 'light.a', size: 'S' }], faces: [{ id: 'm', kind: 'modular', widgets: ['clock', 'weather'] }, { id: 'c', kind: 'clock' }] } })
    expect(out).not.toHaveProperty('faces')
    expect(out.sections[0].items.map((item) => item.entityId)).toEqual(['light.a'])
  })
  it('un preferito la cui entità manca resta al suo posto, non disponibile, e le vicine non si spostano', () => {
    const homeView = { favorites: [{ id: 'light.b', size: 'M' as const }, { id: 'light.sparita', size: 'S' as const }, { id: 'light.a', size: 'S' as const }], faces: [] }
    const withAll = composeHomeView({ entities: { ...entities, 'light.sparita': entity('light.sparita', 'on') }, deviceOverrides: overrides, homeView, nowMs: NOW, connected: true })
    const missing = composeHomeView({ entities, deviceOverrides: overrides, homeView, nowMs: NOW, connected: true })
    const place = (out: typeof withAll) => out.sections.flatMap((section) => section.items.map((item) => [item.entityId, item.col, item.row]))
    expect(place(missing)).toEqual(place(withAll))
    const gone = missing.sections.flatMap((section) => section.items).find((item) => item.entityId === 'light.sparita')
    expect(gone?.card?.isActive).toBe(false)
    expect(gone?.card?.availabilityText).toBeTruthy()
  })
  it('un preferito nascosto dall’utente esce, uno solo assente no', () => {
    const out = composeHomeView({ entities, deviceOverrides: overrides, hiddenEntities: ['light.a'], nowMs: NOW, connected: true,
      homeView: { favorites: [{ id: 'light.a', size: 'S' }, { id: 'light.sparita', size: 'S' }], faces: [] } })
    expect(out.sections.flatMap((section) => section.items.map((item) => item.entityId))).toEqual(['light.sparita'])
  })
  it('ospiti: un preferito personale assente non ricompare come tessera non disponibile', () => {
    const out = composeHomeView({ entities: {}, deviceOverrides: overrides, guestMode: true, nowMs: NOW, connected: true,
      homeView: { favorites: [{ id: 'person.ospite', size: 'S' }, { id: 'camera.ingresso', size: 'S' }], faces: [] } })
    expect(out.sections.flatMap((section) => section.items)).toEqual([])
  })
  it('sulla TV ogni avviso di sicurezza è una voce apribile, anche oltre il tetto di quattro', () => {
    // Anche sirene non configurate: la sicurezza non dipende dall'opt-in.
    const sirens = Object.fromEntries(Array.from({ length: 8 }, (_, k) => [`siren.s${k}`, entity(`siren.s${k}`, 'on')]))
    const smoke = Object.fromEntries(['a', 'b'].map((x) => [`binary_sensor.fumo_${x}`, entity(`binary_sensor.fumo_${x}`, 'on', { device_class: 'smoke' })]))
    const out = composeHomeView({ entities: { ...sirens, ...smoke, 'light.sala': entity('light.sala', 'on') },
      deviceOverrides: { 'light.sala': { enabled: true } }, nowMs: NOW, connected: true, homeView: { favorites: [], faces: [] } })
    expect(out.adesso.map((slot) => slot.entityId).sort()).toEqual([...Object.keys(sirens), ...Object.keys(smoke)].sort())
    expect(out.adesso.every((slot) => slot.card?.entityId === slot.entityId && slot.priority === 0)).toBe(true)
    expect(out.adesso.some((slot) => slot.key === 'safety:more')).toBe(false)
  })
  it('sulla TV con pochi avvisi il tetto di quattro vale per il resto', () => {
    const smoke = { 'binary_sensor.fumo': entity('binary_sensor.fumo', 'on', { device_class: 'smoke' }) }
    const lights = Object.fromEntries(Array.from({ length: 6 }, (_, k) => [`light.l${k}`, entity(`light.l${k}`, 'on')]))
    const out = composeHomeView({ entities: { ...smoke, ...lights }, deviceOverrides: Object.fromEntries(Object.keys(lights).map((id) => [id, { enabled: true }])),
      nowMs: NOW, connected: true, usage: {}, homeView: { favorites: [], faces: [] } })
    expect(out.adesso.length).toBeLessThanOrEqual(4)
    expect(out.adesso[0].entityId).toBe('binary_sensor.fumo')
  })
  it('con le stanze: un preferito sparito resta nella sua sezione e la vicina non avanza', () => {
    const registry = { areas: [{ area_id: 'sala', name: 'Sala' }, { area_id: 'cucina', name: 'Cucina' }], devices: [], entities: [] } as unknown as Parameters<typeof composeHomeView>[0]['registry']
    const rooms = {
      'light.sala_lampada': entity('light.sala_lampada', 'on', { friendly_name: 'Lampada Sala' }),
      'light.sala_faretti': entity('light.sala_faretti', 'off', { friendly_name: 'Faretti Sala' }),
      'light.cucina': entity('light.cucina', 'off', { friendly_name: 'Luce Cucina' }),
    }
    // La stanza è stata ricordata dal kiosk mentre l'entità c'era (useFavoriteAreaMemory).
    const homeView = { favorites: [{ id: 'light.sala_lampada', size: 'S' as const, areaId: 'sala' }, { id: 'light.sala_faretti', size: 'S' as const, areaId: 'sala' },
      { id: 'light.cucina', size: 'S' as const, areaId: 'cucina' }], faces: [] }
    const before = composeHomeView({ entities: rooms, registry, homeView, nowMs: NOW, connected: true })
    const { 'light.sala_lampada': _gone, ...rest } = rooms
    void _gone
    const after = composeHomeView({ entities: rest, registry, homeView, nowMs: NOW, connected: true })
    const place = (out: typeof before) => out.sections.flatMap((section) => section.items.map((item) => [section.id, item.entityId, item.col, item.row]))
    expect(place(before)).toEqual([['sala', 'light.sala_lampada', 0, 0], ['sala', 'light.sala_faretti', 1, 0], ['cucina', 'light.cucina', 0, 0]])
    expect(place(after)).toEqual(place(before))
    expect(after.sections[0].title).toBe('Sala')
  })
})
