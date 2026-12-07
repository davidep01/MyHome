import { describe, expect, it } from 'vitest'
import type { HassEntity } from 'home-assistant-js-websocket'
import { displayName } from './displayName'

function ent(entityId: string, friendly?: string, state = 'on'): HassEntity {
  return { entity_id: entityId, state, attributes: friendly ? { friendly_name: friendly } : {}, last_changed: '', last_updated: '', context: { id: 'x', parent_id: null, user_id: null } }
}

describe('displayName', () => {
  it('toglie il nome della stanza, ovunque compaia, case-insensitive', () => {
    const e = ent('light.x', 'Soggiorno Cucina Doppio Soggiorno')
    expect(displayName(e, { roomName: 'Soggiorno' })).toBe('Cucina Doppio')
    expect(displayName(e, { roomName: 'SOGGIORNO' })).toBe('Cucina Doppio')
  })
  it('non toglie la stanza se non resta nulla di sensato', () => {
    expect(displayName(ent('light.x', 'Cucina'), { roomName: 'Cucina' })).toBe('Cucina')
    expect(displayName(ent('light.x', 'Luce in Cucina'), { roomName: 'cucina' })).toBe('Luce')
  })
  it('per entità non disponibili usa registry/friendly name, mai l\'object id grezzo', () => {
    expect(displayName(null, { entityId: 'climate.cucina_soggiorno', registryName: 'Clima Cucina' })).toBe('Clima Cucina')
    const raw = displayName(null, { entityId: 'climate.cucina_soggiorno' })
    expect(raw).not.toBe('cucina_soggiorno')
    expect(raw).not.toContain('_')
  })
  it('scarta etichette di una sola lettera e suffissi tecnici', () => {
    expect(displayName(ent('climate.camera_angela', 'Camera Angela'), { label: 'A' })).toBe('Camera Angela')
    expect(displayName(ent('light.m', 'Lampada Tugurio Battery'))).toBe('Lampada Tugurio')
    expect(displayName(ent('sensor.m', 'Batteria batteria Tugurio'))).toBe('Batteria Tugurio')
  })
  it('sul sensore batteria traduce Battery in Batteria', () => {
    expect(displayName(ent('sensor.m_battery', 'Sensore movimento Tugurio Battery'))).toBe('Sensore movimento Tugurio Batteria')
    const dc: HassEntity = { ...ent('sensor.x', 'Tugurio'), attributes: { friendly_name: 'Tugurio', device_class: 'battery' } }
    expect(displayName(dc)).toBe('Tugurio')
  })
})
