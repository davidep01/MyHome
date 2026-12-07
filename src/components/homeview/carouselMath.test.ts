import { describe, expect, it } from 'vitest'
import { mountedIndices, snapIndex } from './carouselMath'

describe('carosello: matematica', () => {
  it('monta al massimo 3 pagine: corrente e vicini', () => {
    expect(mountedIndices(4, 8)).toEqual([3, 4, 5])
    expect(mountedIndices(0, 8)).toEqual([0, 1])
    expect(mountedIndices(7, 8)).toEqual([6, 7])
    expect(mountedIndices(0, 1)).toEqual([0])
    for (let i = 0; i < 8; i += 1) expect(mountedIndices(i, 8).length).toBeLessThanOrEqual(3)
  })

  it('snap: oltre il 20% di larghezza o con colpo veloce cambia pagina, altrimenti resta', () => {
    const base = { index: 1, width: 1000, count: 3, velocityX: 0 }
    expect(snapIndex({ ...base, offsetX: -250 })).toBe(2)
    expect(snapIndex({ ...base, offsetX: 250 })).toBe(0)
    expect(snapIndex({ ...base, offsetX: -100 })).toBe(1)
    expect(snapIndex({ ...base, offsetX: -60, velocityX: -900 })).toBe(2)
    expect(snapIndex({ ...base, offsetX: -10, velocityX: -900 })).toBe(1)
  })

  it('snap: mai fuori dai limiti, un solo quadrante non si muove', () => {
    expect(snapIndex({ index: 0, offsetX: 600, velocityX: 0, width: 1000, count: 3 })).toBe(0)
    expect(snapIndex({ index: 2, offsetX: -600, velocityX: 0, width: 1000, count: 3 })).toBe(2)
    expect(snapIndex({ index: 0, offsetX: -600, velocityX: -900, width: 1000, count: 1 })).toBe(0)
  })
})
