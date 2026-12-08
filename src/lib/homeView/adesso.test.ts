import { describe, expect, it } from 'vitest'
import { composeHome, type HeroSlot } from '../composer'
import { ADESSO_MAX, SAFETY_MORE_KEY, buildAdesso } from './adesso'

const slot = (id: string, extra: Partial<HeroSlot> = {}): HeroSlot => ({ key: id, entityId: id, priority: 4, reason: 'x', ...extra })
const usual = (id: string) => ({ entityId: id, evidence: 5, share: 0.8 })

describe('buildAdesso', () => {
  it('priorità: sicurezza > palesate > attività > di solito', () => {
    const items = buildAdesso({
      hero: [slot('light.a'), slot('lock.porta', { priority: 0, reason: 'Aperta' })],
      surfaced: [slot('light.s', { surfaced: 'on' })],
      activityEntityIds: ['vacuum.robot'],
      usual: [usual('light.cucina')],
    })
    expect(items.map((i) => i.kind)).toEqual(['safety', 'surfaced', 'activity', 'usual'])
  })

  it('al massimo 4 elementi; la sicurezza sopravvive al taglio', () => {
    const items = buildAdesso({
      hero: [slot('alarm.a', { priority: 0 })],
      surfaced: ['a', 'b', 'c', 'd', 'e'].map((x) => slot(`light.${x}`, { surfaced: 'on' })),
    })
    expect(items).toHaveLength(ADESSO_MAX)
    expect(items[0].kind).toBe('safety')
  })

  it('senza duplicati e rispettando exclude (ma non per la sicurezza)', () => {
    const items = buildAdesso({
      hero: [slot('lock.x', { priority: 0 })],
      surfaced: [slot('light.s', { surfaced: 'changed' })],
      activityEntityIds: ['light.s', 'vacuum.r', 'lock.x'],
      usual: [usual('vacuum.r'), usual('light.n')],
      exclude: new Set(['light.n', 'lock.x']),
    })
    expect(items.map((i) => i.entityId)).toEqual(['lock.x', 'light.s', 'vacuum.r'])
  })

  it('le slot non palesate non entrano come palesate', () => {
    expect(buildAdesso({ surfaced: [slot('light.a')] })).toEqual([])
  })

  it('oltre il tetto gli avvisi di sicurezza non spariscono: l’ultimo posto li riassume', () => {
    const items = buildAdesso({ hero: ['a', 'b', 'c', 'd', 'e', 'f'].map((x) => slot(`lock.${x}`, { priority: 0 })) })
    expect(items).toHaveLength(ADESSO_MAX)
    expect(items.slice(0, 3).map((i) => i.entityId)).toEqual(['lock.a', 'lock.b', 'lock.c'])
    expect(items[3]).toEqual({ key: SAFETY_MORE_KEY, kind: 'safety', reason: 'Altri 3 avvisi' })
  })

  it('con un avviso oltre il tetto il riepilogo conta anche quello che sostituisce', () => {
    const items = buildAdesso({ hero: ['a', 'b', 'c', 'd', 'e'].map((x) => slot(`lock.${x}`, { priority: 0 })) })
    expect(items[3].reason).toBe('Altri 2 avvisi')
  })

  it('se a restare fuori sono solo voci non di sicurezza, nessun riepilogo', () => {
    const items = buildAdesso({
      hero: [slot('alarm.a', { priority: 0 })],
      surfaced: ['a', 'b', 'c', 'd'].map((x) => slot(`light.${x}`, { surfaced: 'on' })),
    })
    expect(items.map((i) => i.key)).not.toContain(SAFETY_MORE_KEY)
    expect(items.map((i) => i.entityId)).toEqual(['alarm.a', 'light.a', 'light.b', 'light.c'])
  })

  it('esattamente il tetto di avvisi: tutti visibili, nessun riepilogo', () => {
    const items = buildAdesso({ hero: ['a', 'b', 'c', 'd'].map((x) => slot(`lock.${x}`, { priority: 0 })) })
    expect(items.map((i) => i.entityId)).toEqual(['lock.a', 'lock.b', 'lock.c', 'lock.d'])
  })
  it('kiosk: otto sensori di fumo dal composer → tre voci e «Altri 5 avvisi» (nessun taglio a monte)', () => {
    const smoke = Array.from({ length: 8 }, (_, k) => ({ entity_id: `binary_sensor.fumo_${k}`, state: 'on', attributes: { device_class: 'smoke' } }))
    const { hero } = composeHome(smoke, { now: new Date(2026, 11, 8, 12, 0) })
    expect(hero.filter((s) => s.priority === 0)).toHaveLength(8)
    const items = buildAdesso({ hero })
    expect(items).toHaveLength(ADESSO_MAX)
    expect(items[3]).toMatchObject({ key: SAFETY_MORE_KEY, reason: 'Altri 5 avvisi' })
  })
})
