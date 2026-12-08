import { describe, expect, it } from 'vitest'
import type { DeviceOverride } from '../../api/backend'
import { favoriteSizeFor, seedHomeView } from './seed'

const ov = (...ids: string[]): Record<string, DeviceOverride> => Object.fromEntries(ids.map((id) => [id, { enabled: true }]))

describe('seedHomeView', () => {
  it("preferiti = entità attive nell'ordine appreso, il resto in coda", () => {
    const overrides = ov('light.a', 'light.b', 'light.c', 'camera.x')
    const seed = seedHomeView({
      entityIds: ['light.a', 'light.b', 'light.c', 'light.off', 'camera.x'],
      deviceOverrides: overrides,
      learnedOrder: ['light.c', 'light.off', 'light.a'],
    })
    expect(seed.favorites.map((f) => f.id)).toEqual(['light.c', 'light.a', 'light.b'])
  })

  it('taglia: override cardSize > span attuale > S', () => {
    const overrides: Record<string, DeviceOverride> = {
      'light.a': { enabled: true, cardSize: 'XS' }, 'light.b': { enabled: true, cardSize: 'M' },
      'light.c': { enabled: true, cardSize: 'XL' }, 'light.d': { enabled: true }, 'light.e': { enabled: true },
    }
    const seed = seedHomeView({
      entityIds: Object.keys(overrides), deviceOverrides: overrides, learnedOrder: [],
      currentSpanOf: (id) => (id === 'light.d' ? 2 : undefined),
    })
    expect(Object.fromEntries(seed.favorites.map((f) => [f.id, f.size]))).toEqual({
      'light.a': 'S', 'light.b': 'M', 'light.c': 'L', 'light.d': 'M', 'light.e': 'S',
    })
    expect(favoriteSizeFor('light.x', undefined)).toBe('S')
  })

  it("hero 'always' in testa, gruppi inclusi", () => {
    const overrides: Record<string, DeviceOverride> = { ...ov('light.a', 'light.b'), 'light.b': { enabled: true, hero: 'always' } }
    const seed = seedHomeView({ entityIds: ['light.a', 'light.b'], groupIds: ['g1'], deviceOverrides: overrides, learnedOrder: ['light.a', 'group:g1'] })
    expect(seed.favorites.map((f) => f.id)).toEqual(['light.b', 'light.a', 'group:g1'])
  })

  it('nessun quadrante: la casa è una sola, `faces` resta vuoto per compatibilità', () => {
    const overrides = ov(...Array.from({ length: 8 }, (_, i) => `light.l${i}`))
    const seed = seedHomeView({ entityIds: Object.keys(overrides), deviceOverrides: overrides, learnedOrder: [] })
    expect(seed.faces).toEqual([])
    expect(seed.favorites).toHaveLength(8)
  })
})
