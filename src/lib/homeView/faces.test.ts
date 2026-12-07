import { describe, expect, it } from 'vitest'
import type { HomeViewConfig } from '../../api/backend'
import { activeFaces, faceLayout, sizeClass, startFaceIndex } from './faces'

describe('sizeClass', () => {
  it('viewport di riferimento', () => {
    expect(sizeClass(1280, 800)).toBe('wide')
    expect(sizeClass(1024, 600)).toBe('short')
    expect(sizeClass(800, 1280)).toBe('tall')
  })
  it('casi di confine espliciti', () => {
    expect(sizeClass(1280, 600)).toBe('short')
    expect(sizeClass(1024, 768)).toBe('wide')
    expect(sizeClass(1100, 699)).toBe('short')
    expect(sizeClass(700, 700)).toBe('wide')
    expect(sizeClass(0, 0)).toBe('wide')
  })
})

describe('faceLayout (tabella §3)', () => {
  it('Home Modular 3×2 / 2×3', () => {
    expect(faceLayout('wide', 'homeModular', 6)).toEqual({ cols: 3, rows: 2 })
    expect(faceLayout('short', 'homeModular', 3)).toEqual({ cols: 3, rows: 2 })
    expect(faceLayout('tall', 'homeModular', 6)).toEqual({ cols: 2, rows: 3 })
  })
  it('Modular sempre 2×2', () => {
    for (const c of ['wide', 'short', 'tall'] as const) expect(faceLayout(c, 'modular', 4)).toEqual({ cols: 2, rows: 2 })
  })
  it('Videocamere 1 · 2×2 · 3×2 · 3×3, 2×3 in tall', () => {
    expect(faceLayout('wide', 'homeCamera', 1)).toEqual({ cols: 1, rows: 1 })
    expect(faceLayout('wide', 'homeCamera', 4)).toEqual({ cols: 2, rows: 2 })
    expect(faceLayout('wide', 'homeCamera', 6)).toEqual({ cols: 3, rows: 2 })
    expect(faceLayout('tall', 'homeCamera', 6)).toEqual({ cols: 2, rows: 3 })
    expect(faceLayout('tall', 'homeCamera', 9)).toEqual({ cols: 3, rows: 3 })
    expect(faceLayout('short', 'homeCamera', 12)).toEqual({ cols: 3, rows: 3 })
  })
  it('orologio, meteo, agenda, cornice 1×1', () => {
    for (const k of ['clock', 'weather', 'calendar', 'photos'] as const) expect(faceLayout('wide', k)).toEqual({ cols: 1, rows: 1 })
  })
})

describe('activeFaces', () => {
  const config: HomeViewConfig = {
    favorites: [],
    faces: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'].map((id) => ({ id, kind: 'clock' as const })),
    devices: { cucina: { faceIds: ['c', 'zzz', 'a', 'c'], startFaceId: 'a' }, vuoto: { faceIds: ['nope'] } },
  }
  it('ripiego globale, max 8', () => {
    expect(activeFaces(config, 'sala').map((f) => f.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
    expect(activeFaces(config).length).toBe(8)
    expect(activeFaces(config, 'vuoto').length).toBe(8)
  })
  it('preferenza per dispositivo: ordine, sconosciuti e doppi scartati', () => {
    const faces = activeFaces(config, 'cucina')
    expect(faces.map((f) => f.id)).toEqual(['c', 'a'])
    expect(startFaceIndex(config, 'cucina', faces)).toBe(1)
    expect(startFaceIndex(config, 'sala', faces)).toBe(0)
  })
  it('senza config nessun quadrante', () => {
    expect(activeFaces(undefined, 'x')).toEqual([])
  })
})
