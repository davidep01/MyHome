import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PRESENCE_CONFIG, firstTouchWakesOnly, initialPresence, presenceConfig, presenceDensity, presenceReducer,
  type PresenceEvent, type PresenceState,
} from './kioskPresence'

const S = 1000
const run = (state: PresenceState, ...events: PresenceEvent[]) => events.reduce((s, e) => presenceReducer(s, e), state)

describe('kioskPresence', () => {
  it('soglie di default: 45 / 180 / 120', () => {
    expect(DEFAULT_PRESENCE_CONFIG).toEqual({ nearSeconds: 45, idleSeconds: 180, returnToFaceSeconds: 120 })
    expect(presenceConfig({ nearSeconds: -1, idleSeconds: 60 })).toEqual({ nearSeconds: 45, idleSeconds: 60, returnToFaceSeconds: 120 })
  })

  it('near → far a 45 s → dim a 180 s, un passo per tick', () => {
    let s = initialPresence(0)
    s = run(s, { type: 'tick', at: 44 * S })
    expect(s.mode).toBe('near')
    s = run(s, { type: 'tick', at: 45 * S })
    expect(s.mode).toBe('far')
    s = run(s, { type: 'tick', at: 179 * S })
    expect(s.mode).toBe('far')
    s = run(s, { type: 'tick', at: 180 * S })
    expect(s.mode).toBe('dim')
  })

  it('presenza HA ancora accesa trattiene in far', () => {
    let s = run(initialPresence(0), { type: 'tick', at: 50 * S })
    s = run(s, { type: 'tick', at: 500 * S, presenceHeld: true })
    expect(s.mode).toBe('far')
    s = run(s, { type: 'tick', at: 501 * S })
    expect(s.mode).toBe('dim')
  })

  it('primo tocco = solo sveglia in far/dim/off, agisce in near', () => {
    const near = initialPresence(0)
    expect(firstTouchWakesOnly(near)).toBe(false)
    const far = run(near, { type: 'tick', at: 60 * S })
    const dim = run(far, { type: 'tick', at: 200 * S })
    const off = run(near, { type: 'screenOff', at: 1 })
    for (const s of [far, dim, off]) expect(firstTouchWakesOnly(s)).toBe(true)
    const woken = run(dim, { type: 'touch', at: 300 * S })
    expect(woken.mode).toBe('near')
    expect(firstTouchWakesOnly(woken)).toBe(false)
    expect(presenceDensity(dim)).toBe('far')
    expect(presenceDensity(woken)).toBe('near')
  })

  it('segnali di prossimità e forceWake riportano a near; la presenza non finge un tocco', () => {
    const far = run(initialPresence(0), { type: 'tick', at: 60 * S })
    for (const type of ['presenceRise', 'fullyMotion'] as const) {
      const s = run(far, { type: type, at: 100 * S })
      expect(s.mode).toBe('near')
      expect(s.lastTouchAt).toBe(0)
    }
    expect(run(far, { type: 'forceWake', at: 100 * S }).mode).toBe('near')
    // il segnale in near allunga la finestra near
    const sig = run(initialPresence(0), { type: 'fullyMotion', at: 40 * S }, { type: 'tick', at: 80 * S })
    expect(sig.mode).toBe('near')
  })

  it('off resta off ai tick; screenOn torna near', () => {
    const off = run(initialPresence(0), { type: 'screenOff', at: 1 }, { type: 'tick', at: 999 * S })
    expect(off.mode).toBe('off')
    expect(run(off, { type: 'screenOn', at: 1000 * S }).mode).toBe('near')
  })

  it('dalla Casa si torna al quadrante dopo 120 s e in dim', () => {
    let s = run(initialPresence(0), { type: 'navigate', at: 0, surface: 'home' })
    s = run(s, { type: 'tick', at: 119 * S, presenceHeld: true })
    expect(s.surface).toBe('home')
    s = run(s, { type: 'tick', at: 120 * S })
    expect(s.surface).toBe('face')
    let d = run(initialPresence(0), { type: 'navigate', at: 0, surface: 'home' })
    d = run(d, { type: 'tick', at: 1 * S }, { type: 'touch', at: 2 * S }, { type: 'navigate', at: 2 * S, surface: 'home' })
    expect(d.surface).toBe('home')
  })
})
