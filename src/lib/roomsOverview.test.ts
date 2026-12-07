import { describe, expect, it } from 'vitest'
import type { HassEntity } from 'home-assistant-js-websocket'
import { summarizeRoom } from './roomsOverview'
import { countsAsLight, lightTurnOffCalls } from './domainTypes'

const e = (id: string, state: string): HassEntity => ({ entity_id: id, state, attributes: {}, last_changed: '', last_updated: '', context: { id: 'x', parent_id: null, user_id: null } })

describe('K08 conteggio luci', () => {
  it('i relè classificati luce contano in lightsOn', () => {
    const list = [e('light.a', 'on'), e('switch.faretti', 'on'), e('switch.pompa', 'on'), e('input_boolean.l', 'off')]
    const types: Record<string, string> = { 'switch.faretti': 'light', 'input_boolean.l': 'light' }
    expect(summarizeRoom('s', 'Soggiorno', list, (id) => types[id]).lightsOn).toBe(2)
    expect(summarizeRoom('s', 'Soggiorno', list).lightsOn).toBe(1)
  })
  it('spegnimento di gruppo per dominio reale', () => {
    expect(countsAsLight('switch.x', 'light')).toBe(true)
    expect(countsAsLight('switch.x', 'switch')).toBe(false)
    expect(lightTurnOffCalls(['light.a', 'switch.f', 'light.b'])).toEqual([
      { domain: 'light', entityIds: ['light.a', 'light.b'] },
      { domain: 'switch', entityIds: ['switch.f'] },
    ])
  })
})
