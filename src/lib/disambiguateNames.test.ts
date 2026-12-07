import { describe, expect, it } from 'vitest'
import type { HassEntity } from 'home-assistant-js-websocket'
import { disambiguateNames } from './displayName'

const e = (entity_id: string, friendly_name: string): HassEntity => ({ entity_id, state: 'on', attributes: { friendly_name }, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } })

describe('disambiguateNames (D4)', () => {
  const a = e('light.luce_soggiorno', 'Luce Soggiorno')
  const b = e('switch.luce_soggiorno_2', 'Luce Soggiorno Soggiorno')

  it('in Casa la pulizia non rende uguali due luci diverse', () => {
    const names = disambiguateNames([{ id: 'a', entity: a }, { id: 'b', entity: b }])
    expect(names.get('a')).not.toBe(names.get('b'))
    expect(names.get('a')).toBe('Luce Soggiorno')
    expect(names.get('b')).toBe('Luce Soggiorno Soggiorno')
  })

  it('nella stanza non diventano entrambe «Luce»', () => {
    const ctx = { roomName: 'Soggiorno' }
    const names = disambiguateNames([{ id: 'a', entity: a, context: ctx }, { id: 'b', entity: b, context: ctx }])
    expect(new Set(names.values()).size).toBe(2)
    expect([...names.values()]).not.toContain('Luce')
  })

  it('senza collisioni la pulizia resta (la stanza si toglie)', () => {
    const names = disambiguateNames([{ id: 'a', entity: a, context: { roomName: 'Soggiorno' } }, { id: 'c', entity: e('fan.ventola_soggiorno', 'Ventola Soggiorno'), context: { roomName: 'Soggiorno' } }])
    expect(names.get('a')).toBe('Luce')
    expect(names.get('c')).toBe('Ventola')
  })

  it('nomi identici all’origine restano distinti grazie all’object id', () => {
    const names = disambiguateNames([{ id: 'x', entity: e('light.a', 'Lampada') }, { id: 'y', entity: e('light.b', 'Lampada') }])
    expect(new Set(names.values()).size).toBe(2)
  })
})
