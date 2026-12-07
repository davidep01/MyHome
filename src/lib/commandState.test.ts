import { describe, expect, it } from 'vitest'
import type { HassEntity } from 'home-assistant-js-websocket'
import {
  ackCommand, beginCommand, commandKey, CONFIRMED_HOLD_MS, CONFIRM_TIMEOUT_MS, expectedStatesFor,
  failCommand, NO_RESPONSE_MESSAGE, observeEntity, targetEntityIds, tickCommand,
} from './commandState'

const ent = (state: string, updated: string): HassEntity => ({
  entity_id: 'light.a', state, attributes: {}, context: { id: '', parent_id: null, user_id: null },
  last_changed: updated, last_updated: updated,
})

describe('commandState', () => {
  it('chiave stabile rispetto all ordine delle chiavi', () => {
    expect(commandKey('light', 'turn_on', { entity_id: 'light.a', brightness: 3 }))
      .toBe(commandKey('light', 'turn_on', { brightness: 3, entity_id: 'light.a' }))
    expect(commandKey('light', 'turn_on', { entity_id: 'light.a' })).not.toBe(commandKey('light', 'turn_off', { entity_id: 'light.a' }))
  })

  it('estrae le entità bersaglio', () => {
    expect(targetEntityIds({ entity_id: ['light.a', 'light.b', 'light.a'] })).toEqual(['light.a', 'light.b'])
    expect(targetEntityIds({ entity_id: 'light.a, light.b' })).toEqual(['light.a', 'light.b'])
    expect(targetEntityIds()).toEqual([])
  })

  it('sent → confirmed solo con stato reale coerente (l ottimismo non conta)', () => {
    let r = beginCommand(0, 'k', expectedStatesFor('turn_on'), ent('off', 't0'))
    r = ackCommand(r, 100)
    expect(r.acked).toBe(true)
    expect(observeEntity(r, ent('on', 't0'), 200).phase).toBe('sent') // ottimistico: last_updated invariato
    expect(observeEntity(r, ent('off', 't1'), 200).phase).toBe('sent') // aggiornamento non pertinente
    expect(observeEntity(r, ent('on', 't1'), 200).phase).toBe('confirmed')
  })

  it('servizio senza stato atteso: qualunque aggiornamento reale conferma', () => {
    const r = beginCommand(0, 'k', expectedStatesFor('toggle'), ent('off', 't0'))
    expect(observeEntity(r, ent('on', 't1'), 5).phase).toBe('confirmed')
  })

  it('unavailable fa fallire', () => {
    const r = beginCommand(0, 'k', ['on'], ent('off', 't0'))
    expect(observeEntity(r, ent('unavailable', 't1'), 5)).toMatchObject({ phase: 'failed', error: 'Dispositivo non disponibile' })
  })

  it('timeout 10 s dall ack: failed con messaggio, a meno che sia già nello stato voluto', () => {
    let r = ackCommand(beginCommand(0, 'k', ['on'], ent('off', 't0')), 1000)
    expect(tickCommand(r, ent('on', 't0'), 1000 + CONFIRM_TIMEOUT_MS - 1)).toBe(r)
    expect(tickCommand(r, ent('off', 't0'), 1000 + CONFIRM_TIMEOUT_MS)).toMatchObject({ phase: 'failed', error: NO_RESPONSE_MESSAGE })
    expect(tickCommand(r, ent('on', 't0'), 1000 + CONFIRM_TIMEOUT_MS)?.phase).toBe('confirmed')
    r = beginCommand(0, 'k', ['on'], ent('off', 't0')) // mai ackato: nessun timeout, decide l HTTP
    expect(tickCommand(r, ent('off', 't0'), 60_000)).toBe(r)
  })

  it('confirmed rientra a idle dopo ~1,5 s; failed dopo il suo hold', () => {
    const c = observeEntity(beginCommand(0, 'k', null, ent('off', 't0')), ent('on', 't1'), 10)
    expect(tickCommand(c, undefined, 10 + CONFIRMED_HOLD_MS - 1)).toBe(c)
    expect(tickCommand(c, undefined, 10 + CONFIRMED_HOLD_MS)).toBeNull()
    const f = failCommand(beginCommand(0, 'k', null, undefined), 0, 'x')
    expect(tickCommand(f, undefined, 7000)).toBeNull()
  })
})
