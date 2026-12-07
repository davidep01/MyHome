import { describe, expect, it } from 'vitest'
import type { DeviceOverride } from '../../api/backend'
import { buildCategories, type CategoryEntity } from './categories'

const e = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): CategoryEntity => ({ entity_id, state, attributes })
const on = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, { enabled: true } as DeviceOverride]))
const map = (...list: CategoryEntity[]) => Object.fromEntries(list.map((x) => [x.entity_id, x]))

describe('buildCategories', () => {
  it('nessun dispositivo attivato = nessuna categoria', () => {
    expect(buildCategories(map(e('light.a', 'on')), {})).toEqual([])
  })

  it('solo le categorie con un dispositivo attivato, in ordine fisso', () => {
    const cats = buildCategories(
      map(e('camera.porta', 'idle'), e('climate.sala', 'heat'), e('light.a', 'on'), e('light.b', 'off'), e('switch.x', 'on')),
      on('camera.porta', 'climate.sala', 'light.a', 'light.b'),
    )
    expect(cats.map((c) => c.id)).toEqual(['climate', 'lights', 'cameras'])
    expect(cats[1].summary).toBe('1 accesa')
    expect(cats[2].summary).toBe('1 videocamera')
  })

  it('i relè classificati luce contano come luci', () => {
    const entities = map(e('light.a', 'on'), e('switch.relè', 'on'), e('switch.pompa', 'on'))
    const overrides = { ...on('light.a', 'switch.relè', 'switch.pompa'), 'switch.relè': { enabled: true, type: 'light' } as DeviceOverride }
    const lights = buildCategories(entities, overrides).find((c) => c.id === 'lights')
    expect(lights?.entityIds).toEqual(['light.a', 'switch.relè'])
    expect(lights?.summary).toBe('2 accese')
  })

  it('sicurezza, acqua, energia', () => {
    const cats = buildCategories(
      map(e('lock.p', 'unlocked'), e('lock.q', 'locked'), e('valve.v', 'closed'), e('sensor.p', '1500', { device_class: 'power', unit_of_measurement: 'W' })),
      on('lock.p', 'lock.q', 'valve.v', 'sensor.p'),
    )
    const by = Object.fromEntries(cats.map((c) => [c.id, c.summary]))
    expect(by.security).toBe('1 da controllare')
    expect(by.water).toBe('Tutto chiuso')
    expect(by.energy).toBe('1,5 kW')
  })
})
