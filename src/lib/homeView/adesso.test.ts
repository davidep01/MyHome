import { describe, expect, it } from 'vitest'
import type { HeroSlot } from '../composer'
import { ADESSO_MAX, buildAdesso } from './adesso'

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
})
