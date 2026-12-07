import { describe, expect, it } from 'vitest'
import { nightByLux, nightRendering } from './nightRender'

describe('notte HomeView', () => {
  it('isteresi <10 / >25, nessuna notte senza sensore', () => {
    expect(nightByLux(false, 9)).toBe(true)
    expect(nightByLux(false, 10)).toBe(false)
    expect(nightByLux(true, 25)).toBe(true)
    expect(nightByLux(true, 26)).toBe(false)
    for (const lux of [null, NaN, -1]) expect(nightByLux(true, lux)).toBe(false)
  })
  it('si applica solo ai quadranti lontano; il primo tocco ripristina la resa normale', () => {
    expect(nightRendering('auto', true, 'far', 'face')).toBe(true)
    expect(nightRendering('auto', true, 'dim', 'face')).toBe(true)
    expect(nightRendering('auto', true, 'near', 'face')).toBe(false)
    expect(nightRendering('auto', true, 'far', 'home')).toBe(false)
    expect(nightRendering('off', true, 'far', 'face')).toBe(false)
  })
})
