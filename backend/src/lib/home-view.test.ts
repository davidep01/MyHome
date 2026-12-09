import { describe, expect, it } from 'vitest'
import type { HomeViewConfig } from '../db/types.js'
import { kioskViolation, parseDeviceHeader, validateHomeView } from './home-view.js'

const base = (): HomeViewConfig => ({
  favorites: [{ id: 'light.cucina', size: 'S' }, { id: 'group:soggiorno', size: 'L' }],
  faces: [{ id: 'f1', kind: 'homeModular', slots: ['light.cucina'] }, { id: 'f2', kind: 'clock', style: 'digital' }],
})

const bad = (patch: Record<string, unknown>) => validateHomeView({ ...base(), ...patch })

describe('validateHomeView', () => {
  it('accetta una configurazione valida e scarta i campi sconosciuti', () => {
    const r = validateHomeView({ ...base(), extra: 1, favorites: [{ id: 'light.a', size: 'M', junk: true }], faces: [], nearSeconds: 30, tint: 'sage', devices: { 'tab-1': { appearance: 'tinted', foo: 1 } } })
    expect(r).toEqual({ ok: true, value: { favorites: [{ id: 'light.a', size: 'M' }], faces: [], nearSeconds: 30, tint: 'sage', devices: { 'tab-1': { appearance: 'tinted' } } }, prunedDevices: [] })
  })
  it('limiti su quadranti, slot, widget, camere, dispositivi', () => {
    const faces = Array.from({ length: 9 }, (_, i) => ({ id: `f${i}`, kind: 'clock' }))
    expect(bad({ faces }).ok).toBe(false)
    const favs = Array.from({ length: 7 }, (_, i) => ({ id: `light.l${i}`, size: 'S' }))
    expect(validateHomeView({ favorites: favs, faces: [{ id: 'h', kind: 'homeModular', slots: favs.map((f) => f.id) }] }).ok).toBe(false)
    expect(bad({ faces: [{ id: 'm', kind: 'modular', widgets: ['clock', 'weather', 'calendar', 'waste', 'energy'] }] }).ok).toBe(false)
    expect(bad({ faces: [{ id: 'm', kind: 'modular', widgets: ['clock', 'sensor:sensor.temp'] }] }).ok).toBe(true)
    expect(bad({ faces: [{ id: 'm', kind: 'modular', widgets: ['sensor:light.x'] }] }).ok).toBe(false)
    const cams = Array.from({ length: 10 }, (_, i) => `camera.c${i}`)
    expect(bad({ faces: [{ id: 'c', kind: 'homeCamera', cameraIds: cams }] }).ok).toBe(false)
    expect(bad({ faces: [{ id: 'c', kind: 'homeCamera', cameraIds: ['light.x'] }] }).ok).toBe(false)
    const devices = Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`d${i}`, {}]))
    expect(bad({ devices }).ok).toBe(false)
  })
  it('un solo Modular, slot nei preferiti, niente duplicati', () => {
    expect(bad({ faces: [{ id: 'a', kind: 'modular' }, { id: 'b', kind: 'modular' }] }).ok).toBe(false)
    expect(bad({ faces: [{ id: 'a', kind: 'homeModular', slots: ['light.fuori'] }] }).ok).toBe(false)
    expect(bad({ favorites: [{ id: 'light.a', size: 'S' }, { id: 'light.a', size: 'M' }] }).ok).toBe(false)
    expect(bad({ faces: [{ id: 'a', kind: 'clock' }, { id: 'a', kind: 'clock' }] }).ok).toBe(false)
    expect(bad({ sectionOrder: ['x', 'x'] }).ok).toBe(false)
  })
  it('id, enum e intervalli', () => {
    expect(bad({ favorites: [{ id: 'NOT VALID', size: 'S' }] }).ok).toBe(false)
    expect(bad({ favorites: [{ id: 'light.a', size: 'XL' }] }).ok).toBe(false)
    expect(bad({ tint: 'red' }).ok).toBe(false)
    expect(bad({ appearance: 'neon' }).ok).toBe(false)
    expect(bad({ nearSeconds: 1 }).ok).toBe(false)
    expect(bad({ returnToFaceSeconds: 99999 }).ok).toBe(false)
    expect(bad({ devices: { '../x': {} } }).ok).toBe(false)
    expect(bad({ devices: { t1: { faceIds: ['zz'] } } }).ok).toBe(false)
    expect(bad({ devices: { t1: { faceIds: ['f1'], startFaceId: 'f2' } } }).ok).toBe(false)
    expect(bad({ faces: [{ id: 'a', kind: 'clock', slots: [] }] }).ok).toBe(false)
    expect(validateHomeView('x').ok).toBe(false)
    const r = bad({ nearSeconds: 1 })
    expect(!r.ok && r.error).toMatch(/nearSeconds/)
  })
  it('la stanza ricordata di un preferito è facoltativa e solo uno slug di area', () => {
    const ok = validateHomeView({ ...base(), faces: [], favorites: [{ id: 'light.a', size: 'S', areaId: 'sala_2' }, { id: 'light.b', size: 'S' }] })
    expect(ok.ok && ok.value.favorites).toEqual([{ id: 'light.a', size: 'S', areaId: 'sala_2' }, { id: 'light.b', size: 'S' }])
    expect(bad({ favorites: [{ id: 'light.a', size: 'S', areaId: '_other' }] }).ok).toBe(false)
    expect(bad({ favorites: [{ id: 'light.a', size: 'S', areaId: '../x' }] }).ok).toBe(false)
    expect(bad({ favorites: [{ id: 'light.a', size: 'S', areaId: 7 }] }).ok).toBe(false)
    expect(bad({ favorites: [{ id: 'light.a', size: 'S', areaId: 'x'.repeat(65) }] }).ok).toBe(false)
  })
})

describe('kioskViolation', () => {
  const current = validateHomeView({ ...base(), devices: { a: { appearance: 'clear' }, b: {} } }) as { ok: true; value: HomeViewConfig }
  it('consente favoriti, sezioni, quadranti e la propria voce', () => {
    const next = { ...current.value, favorites: [], sectionOrder: ['_other'], devices: { ...current.value.devices, a: { appearance: 'tinted' as const } } }
    expect(kioskViolation(current.value, next, 'a')).toBeNull()
  })
  it('vieta globali e voci altrui', () => {
    expect(kioskViolation(current.value, { ...current.value, tint: 'sand' }, 'a')).toMatch(/globali/)
    expect(kioskViolation(current.value, { ...current.value, devices: { ...current.value.devices, b: { tint: 'sand' } } }, 'a')).toMatch(/proprio/)
    expect(kioskViolation(current.value, { ...current.value, devices: { ...current.value.devices, a: { tint: 'sand' } } }, null)).toMatch(/proprio/)
  })
  it('seme iniziale: baseline vuota', () => {
    expect(kioskViolation(undefined, base(), 'a')).toBeNull()
  })
})

describe('parseDeviceHeader', () => {
  it('accetta solo id validi', () => {
    expect(parseDeviceHeader('tab-1')).toBe('tab-1')
    expect(parseDeviceHeader('../x')).toBeNull()
    expect(parseDeviceHeader(undefined)).toBeNull()
  })
})

it('rimuove solo i riferimenti al quadrante eliminato e conserva la tinta di un altro schermo', () => {
  const first = validateHomeView({ favorites: [], faces: [{ id: 'old', kind: 'clock' }, { id: 'next', kind: 'clock' }], devices: { second: { faceIds: ['old', 'next'], startFaceId: 'old', tint: 'sage' } } })
  if (!first.ok) throw new Error(first.error)
  const next = validateHomeView({ ...first.value, faces: first.value.faces.slice(1) }, { removedFaceIds: new Set(['old']) })
  if (!next.ok) throw new Error(next.error)
  expect(next.value.devices?.second).toEqual({ faceIds: ['next'], tint: 'sage' })
  expect(kioskViolation(first.value, next.value, 'first')).toBeNull()
  expect(kioskViolation(first.value, { ...next.value, devices: { second: { tint: 'sand' } } }, 'first')).toMatch(/proprio schermo/)
})
