import { describe, expect, it } from 'vitest'
import { AMBIENT_MIN_CONTRAST, artworkAmbient, artworkShape, contrastRatio, dominantFromPixels } from './artworkPalette'

describe('artworkAmbient', () => {
  it.each([
    ['bianco', [255, 255, 255]],
    ['giallo acceso', [250, 220, 40]],
    ['rosso puro', [255, 0, 0]],
    ['nero', [0, 0, 0]],
    ['blu notte', [12, 31, 58]],
  ] as const)('garantisce il contrasto del testo bianco su %s', (_name, rgb) => {
    const ambient = artworkAmbient(rgb)
    expect(contrastRatio([255, 255, 255], ambient.rgb)).toBeGreaterThanOrEqual(AMBIENT_MIN_CONTRAST)
    expect(ambient.contrast).toBeGreaterThanOrEqual(AMBIENT_MIN_CONTRAST)
    expect(ambient.surface).toMatch(/^rgb\(\d+ \d+ \d+\)$/)
  })

  it('mantiene la tinta dominante', () => {
    const [r, g, b] = artworkAmbient([200, 40, 40]).rgb
    expect(r).toBeGreaterThan(g)
    expect(r).toBeGreaterThan(b)
  })

  it('non schiarisce un colore già scuro', () => {
    const ambient = artworkAmbient([20, 20, 30])
    expect(ambient.rgb[2]).toBeLessThanOrEqual(30)
  })
})

describe('artworkShape', () => {
  it('riconosce copertine, locandine e fotogrammi', () => {
    expect(artworkShape(600, 600)).toBe('square')
    expect(artworkShape(600, 900)).toBe('portrait')
    expect(artworkShape(1280, 720)).toBe('landscape')
    expect(artworkShape(0, 0)).toBe('square')
  })
})

describe('dominantFromPixels', () => {
  it('pesa i pixel saturi più del fondo grigio e ignora i trasparenti', () => {
    const gray = [128, 128, 128, 255]
    const red = [220, 30, 30, 255]
    const clear = [0, 255, 0, 0]
    const sample = [...gray, ...gray, ...gray, ...red, ...clear]
    const [r, g] = dominantFromPixels(sample)!
    expect(r).toBeGreaterThan(g + 40)
    expect(dominantFromPixels([...clear])).toBeNull()
  })
})
