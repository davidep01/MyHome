import { describe, expect, it } from 'vitest'
import { hourlyUsage, recordUsage, usageScore, usualNow, type UsageMap } from './cardUsage'

const DAY = 24 * 60 * 60 * 1000

describe('cardUsage', () => {
  it('ogni tocco vale 1 e i tocchi si sommano', () => {
    let map = recordUsage({}, 'light.sala', 0)
    map = recordUsage(map, 'light.sala', 0)
    expect(usageScore(map['light.sala'], 0)).toBe(2)
  })

  it("dimezza dopo 7 giorni: le abitudini recenti contano di più", () => {
    const map = recordUsage({}, 'light.sala', 0)
    expect(usageScore(map['light.sala'], 7 * DAY)).toBeCloseTo(0.5)
    expect(usageScore(undefined, 0)).toBe(0)
  })

  it('oltre il tetto dimentica le entità meno usate', () => {
    let map = {}
    for (let i = 0; i < 305; i++) map = recordUsage(map, `light.l${i}`, i)
    expect(Object.keys(map)).toHaveLength(300)
    expect(map).not.toHaveProperty('light.l0')
  })
})

describe('cardUsage — ore e usualNow', () => {
  const at = (day: number, hour: number) => new Date(2026, 0, day, hour, 0, 0).getTime()

  it('dati vecchi senza ore restano validi e non suggeriscono nulla', () => {
    const legacy = { 'light.sala': { score: 5, at: 0 } }
    expect(usageScore(legacy['light.sala'], 0)).toBe(5)
    expect(usualNow(legacy, at(10, 8))).toEqual([])
    const next = recordUsage(legacy, 'light.sala', at(10, 8))
    expect(next['light.sala'].hours).toHaveLength(24)
  })

  it('le ore decadono con la stessa emivita del punteggio', () => {
    const map = recordUsage({}, 'light.cucina', at(1, 8))
    const h = hourlyUsage(map['light.cucina'], at(8, 8))
    expect(h[8]).toBeCloseTo(0.5, 1)
  })

  it("propone solo con evidenza sufficiente a quest'ora", () => {
    let map: UsageMap = {}
    for (let d = 1; d <= 4; d++) map = recordUsage(map, 'light.cucina', at(d, 8))
    map = recordUsage(map, 'light.rumore', at(3, 8))
    for (let d = 1; d <= 6; d++) map = recordUsage(map, 'light.sera', at(d, 21))
    const now = at(5, 8)
    expect(usualNow(map, now).map((s) => s.entityId)).toEqual(['light.cucina'])
    expect(usualNow(map, at(5, 21)).map((s) => s.entityId)).toEqual(['light.sera'])
    expect(usualNow(map, at(5, 14))).toEqual([])
  })
})
