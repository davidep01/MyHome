import { describe, expect, it } from 'vitest'
import type { DeviceOverride } from '../api/backend'
import type { ComposerEntity } from './composer'
import { composeLiveHome, type BentoOrderMemory, type LiveHomeInput } from './homeComposition'

const NOW = Date.UTC(2026, 11, 7, 12, 0, 0)
const light = (n: number, state = 'off'): ComposerEntity => ({ entity_id: `light.l${n}`, state, attributes: { friendly_name: `Luce ${n}` } }) as ComposerEntity

function build(count: number, extra: Partial<LiveHomeInput> = {}, states: Record<number, string> = {}) {
  const entities: Record<string, ComposerEntity> = {}
  const deviceOverrides: Record<string, DeviceOverride> = {}
  for (let i = 0; i < count; i++) {
    const e = light(i, states[i] ?? 'off')
    entities[e.entity_id] = e
    deviceOverrides[e.entity_id] = { enabled: true }
  }
  const input: LiveHomeInput = {
    entities, connected: true, deviceOverrides, hidden: new Set(), areaNameOf: () => undefined, areaIdOf: () => undefined,
    nowMs: NOW, usage: {}, lastInteractionAt: 0, changedAt: new Map(), previousOrder: { ids: [], at: 0 }, ...extra,
  }
  return input
}

describe('composeLiveHome con i preferiti', () => {
  const favorites = [4, 2, 0, 3, 1].map((n) => ({ id: `light.l${n}`, size: 'S' as const }))
  const ids = (hero: { entityId?: string }[]) => hero.map((s) => s.entityId)

  it("l'ordine è quello dei preferiti e non cambia per 1000 delta simulati", () => {
    let order: BentoOrderMemory = { ids: [], at: 0 }
    const first = composeLiveHome(build(5, { favorites }))
    const expected = ids(first.view.hero)
    expect(expected).toEqual(favorites.map((f) => f.id))
    let seed = 1
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let step = 0; step < 1000; step++) {
      const states: Record<number, string> = {}
      for (let i = 0; i < 5; i++) states[i] = rnd() > 0.5 ? 'on' : 'off'
      const usage = { [`light.l${Math.floor(rnd() * 5)}`]: { score: rnd() * 50, at: NOW } }
      const out = composeLiveHome(build(5, {
        favorites, nowMs: NOW + step * 120_000, usage, previousOrder: order, lastInteractionAt: 0,
      }, states))
      order = out.order
      expect(ids(out.view.hero)).toEqual(expected)
    }
  })

  it("le palesate escono dalla griglia e vanno solo in `surfaced`", () => {
    const input = build(3, { favorites: [{ id: 'light.l0', size: 'S' }] })
    const extra = { entity_id: 'light.nuova', state: 'on', attributes: { friendly_name: 'Nuova' } } as ComposerEntity
    input.entities[extra.entity_id] = extra
    input.changedAt = new Map([[extra.entity_id, NOW - 1000]])
    const out = composeLiveHome(input)
    expect(ids(out.view.hero)).toEqual(['light.l0'])
    expect(out.view.surfaced?.map((s) => [s.entityId, s.surfaced])).toEqual([['light.nuova', 'on']])
  })

  it('senza preferiti resta il comportamento attuale (palesate dentro hero con `surfaced`)', () => {
    const input = build(2)
    const extra = { entity_id: 'light.nuova', state: 'on', attributes: { friendly_name: 'Nuova' } } as ComposerEntity
    input.entities[extra.entity_id] = extra
    input.changedAt = new Map([[extra.entity_id, NOW - 1000]])
    const out = composeLiveHome(input)
    expect(out.view.surfaced).toBeUndefined()
    expect(out.view.hero.find((s) => s.entityId === 'light.nuova')?.surfaced).toBe('on')
    expect(out.view.hero).toHaveLength(3)
  })

  it('i preferiti non più presenti in HA non producono tessere', () => {
    const out = composeLiveHome(build(2, { favorites: [{ id: 'light.l1', size: 'S' }, { id: 'light.sparita', size: 'M' }] }))
    expect(ids(out.view.hero)).toEqual(['light.l1'])
  })
})
