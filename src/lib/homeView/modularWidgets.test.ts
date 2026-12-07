import { describe, expect, it } from 'vitest'
import type { HassEntity } from 'home-assistant-js-websocket'
import { buildModularWidgets } from './modularWidgets'
const entity = (id: string, state: string, attributes = {}): HassEntity => ({ entity_id: id, state, attributes, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } })
describe('modello Modular condiviso', () => {
  it('limita a quattro e nasconde sempre Agenda agli ospiti', () => {
    expect(buildModularWidgets({ widgets: ['calendar', 'clock', 'energy', 'timer', 'media'], entities: {}, now: 0, guest: true }).map((w) => w.id)).toEqual(['clock', 'energy', 'timer'])
  })
  it('preserva decimali piccoli e non spaccia unavailable per zero', () => {
    const entities = { 'sensor.power': entity('sensor.power', '0.03', { device_class: 'power', unit_of_measurement: 'kW' }), 'sensor.test': entity('sensor.test', 'unavailable') }
    const result = buildModularWidgets({ widgets: ['energy', 'sensor:sensor.test'], entities, now: 0 })
    expect(result[0].value).toBe('0,03 kW')
    expect(result[1].value).toBe('Non disponibile')
  })
  it('un timer senza fine dichiarata non inventa un conto alla rovescia', () => {
    const entities = { 'timer.a': entity('timer.a', 'active') }
    expect(buildModularWidgets({ widgets: ['timer'], entities, now: 0 })[0].value).toBe('Nessun timer attivo')
  })
})
