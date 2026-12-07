import { describe, expect, it } from 'vitest'
import {
  CAMERA_NEGOTIATION_MS, CAMERA_RETRY_BASE_MS, CAMERA_STALL_MS, allocateLiveSlots, cameraBudget, cameraFeedIsLive,
  cameraFeedLabel, cameraFeedReduce, cameraLiveCapability, snapshotTime, type CameraFeedState,
} from './cameraFeed'

const reduce = cameraFeedReduce

describe('cameraFeed — transizioni', () => {
  it('connecting -> live solo con avanzamento verificato; «In diretta» solo allora', () => {
    let s: CameraFeedState = reduce({ kind: 'paused' }, { type: 'start', now: 0 })
    expect(cameraFeedIsLive(s)).toBe(false)
    s = reduce(s, { type: 'advance', transport: 'hls', now: 500 })
    expect(cameraFeedIsLive(s)).toBe(true)
    expect(cameraFeedLabel(s)).toBe('In diretta')
  })

  it('live -> lost per stallo, poi riprova con backoff', () => {
    let s = reduce({ kind: 'connecting', since: 0 }, { type: 'advance', transport: 'hls', now: 0 })
    expect(reduce(s, { type: 'tick', now: CAMERA_STALL_MS - 1 })).toBe(s)
    s = reduce(s, { type: 'tick', now: CAMERA_STALL_MS })
    expect(s).toMatchObject({ kind: 'lost', attempts: 1, retryAt: CAMERA_STALL_MS + CAMERA_RETRY_BASE_MS })
    s = reduce(s, { type: 'tick', now: CAMERA_STALL_MS + CAMERA_RETRY_BASE_MS })
    expect(s.kind).toBe('connecting')
    const again = reduce(reduce({ kind: 'lost', since: 0, retryAt: 1, attempts: 1 }, { type: 'failure', now: 5 }), { type: 'failure', now: 6 })
    expect(again).toMatchObject({ kind: 'lost', attempts: 3, since: 0 })
    expect((again as { retryAt: number }).retryAt).toBe(6 + CAMERA_RETRY_BASE_MS * 4)
  })

  it('negoziazione scaduta -> lost; lo snapshot arrivato dopo prevale su lost ma non sul live', () => {
    let s = reduce({ kind: 'connecting', since: 0 }, { type: 'tick', now: CAMERA_NEGOTIATION_MS })
    expect(s.kind).toBe('lost')
    s = reduce(s, { type: 'snapshot', at: 1_000 })
    expect(s).toMatchObject({ kind: 'snapshot', at: 1_000 })
    const live = reduce({ kind: 'connecting', since: 0 }, { type: 'advance', transport: 'webrtc', now: 1 })
    expect(reduce(live, { type: 'snapshot', at: 5 })).toBe(live)
  })

  it('pausa ovunque; da fermo nessun evento tranne start', () => {
    const live = reduce({ kind: 'connecting', since: 0 }, { type: 'advance', transport: 'hls', now: 1 })
    const paused = reduce(live, { type: 'pause' })
    expect(paused.kind).toBe('paused')
    expect(reduce(paused, { type: 'advance', transport: 'hls', now: 2 })).toBe(paused)
    expect(reduce(paused, { type: 'failure', now: 2 })).toBe(paused)
  })

  it('etichette in italiano', () => {
    const at = new Date(2026, 11, 7, 9, 5).getTime()
    expect(cameraFeedLabel({ kind: 'snapshot', at })).toBe('Istantanea 09:05')
    expect(cameraFeedLabel({ kind: 'snapshot', at: null })).toBe('Istantanea')
    expect(cameraFeedLabel({ kind: 'lost', since: 0, retryAt: 1, attempts: 1 })).toBe('Segnale perso')
  })

  it('snapshotTime da ISO, secondi o fallback', () => {
    expect(snapshotTime('2026-12-07T10:00:00Z')).toBe(Date.parse('2026-12-07T10:00:00Z'))
    expect(snapshotTime(1_800_000_000)).toBe(1_800_000_000_000)
    expect(snapshotTime(undefined, 7)).toBe(7)
  })
})

describe('cameraFeed — backoff e avanzamento continuo', () => {
  it('il backoff cresce 12→24→48→60 s attraverso connecting e si azzera dopo un live', () => {
    let s: CameraFeedState = { kind: 'connecting', since: 0, attempts: 0 }
    const delays: number[] = []
    let now = 0
    for (let i = 0; i < 5; i += 1) {
      now += CAMERA_NEGOTIATION_MS
      s = reduce(s, { type: 'tick', now })
      if (s.kind !== 'lost') throw new Error('atteso lost')
      delays.push(s.retryAt - now)
      now = s.retryAt
      s = reduce(s, { type: 'tick', now })
      expect(s.kind).toBe('connecting')
    }
    expect(delays).toEqual([12_000, 24_000, 48_000, 60_000, 60_000])
    const live = reduce(s, { type: 'advance', transport: 'hls', now })
    const lost = reduce(live, { type: 'tick', now: now + CAMERA_STALL_MS })
    expect(lost).toMatchObject({ kind: 'lost', attempts: 1 })
  })

  it('failure in connecting continua il backoff invece di ripartire da 12 s', () => {
    const first = reduce({ kind: 'connecting', since: 0, attempts: 2 }, { type: 'failure', now: 100 })
    expect(first).toMatchObject({ kind: 'lost', attempts: 3, retryAt: 100 + 48_000 })
  })

  it('advance periodici (MJPEG che continua ad arrivare) tengono la camera in live', () => {
    let s: CameraFeedState = reduce({ kind: 'connecting', since: 0 }, { type: 'advance', transport: 'mjpeg', now: 0 })
    for (let t = 2_000; t <= 60_000; t += 2_000) {
      s = reduce(s, { type: 'advance', transport: 'mjpeg', now: t })
      s = reduce(s, { type: 'tick', now: t })
    }
    expect(s.kind).toBe('live')
  })

  it('il jitter allunga la ripresa fino al 25%', () => {
    const s = reduce({ kind: 'connecting', since: 0 }, { type: 'failure', now: 0, jitter: 1 })
    expect(s).toMatchObject({ kind: 'lost', retryAt: 15_000 })
  })
})

describe('cameraFeed — capacità e budget', () => {
  it('senza bit STREAM nessun video (MJPEG non è live)', () => {
    const cap = cameraLiveCapability('tablet', { entityId: 'camera.a', supportedFeatures: 0 })
    expect(cap).toEqual({ liveCapable: false, transports: [], webRtcOnly: false })
  })

  it('solo-WebRTC: live sul tablet ma non sulla TV', () => {
    const tablet = cameraLiveCapability('tablet', { entityId: 'camera.x_live_view', supportedFeatures: 2 })
    expect(tablet).toMatchObject({ liveCapable: true, transports: ['webrtc'], webRtcOnly: true })
    const tv = cameraLiveCapability('tv', { entityId: 'camera.x_live_view', supportedFeatures: 2 })
    expect(tv).toMatchObject({ liveCapable: false, webRtcOnly: true })
  })

  it('HLS: tablet con tutti i trasporti, TV solo HLS', () => {
    expect(cameraLiveCapability('tablet', { entityId: 'camera.b', supportedFeatures: 2, streamTypes: ['hls', 'web_rtc'] }).transports).toEqual(['webrtc', 'hls', 'mjpeg'])
    expect(cameraLiveCapability('tv', { entityId: 'camera.b', supportedFeatures: 2, streamTypes: ['hls'] }).transports).toEqual(['hls'])
  })

  it('budget di default e override', () => {
    expect(cameraBudget('tablet')).toEqual({ grid: 2, fullscreen: 1 })
    expect(cameraBudget('tv')).toEqual({ grid: 3, fullscreen: 1 })
    expect(cameraBudget('tv', { grid: 1 })).toEqual({ grid: 1, fullscreen: 1 })
  })

  it('assegna gli slot: solo in vista, priorità, niente Ring in griglia', () => {
    const hls = cameraLiveCapability('tablet', { entityId: 'camera.h', supportedFeatures: 2, streamTypes: ['hls'] })
    const ring = cameraLiveCapability('tablet', { entityId: 'camera.r_live_view', supportedFeatures: 2 })
    const list = [
      { entityId: 'camera.a', visible: true, capability: hls },
      { entityId: 'camera.out', visible: false, capability: hls },
      { entityId: 'camera.ring', visible: true, capability: ring },
      { entityId: 'camera.b', visible: true, priority: 5, capability: hls },
      { entityId: 'camera.c', visible: true, capability: hls },
    ]
    const budget = cameraBudget('tablet')
    expect(allocateLiveSlots(list, 'grid', budget)).toEqual(['camera.b', 'camera.a'])
    expect(allocateLiveSlots(list, 'fullscreen', budget)).toEqual(['camera.b'])
    expect(allocateLiveSlots([list[2]], 'fullscreen', budget)).toEqual(['camera.ring'])
  })
})
