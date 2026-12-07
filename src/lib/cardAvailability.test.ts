import { describe, expect, it } from 'vitest'
import type { HassEntity } from 'home-assistant-js-websocket'
import { availabilityLabel } from './cardAvailability'
import { describeEntityCard } from './entityCard'

const now = Date.parse('2026-12-07T12:00:00Z')
const ent = (state: string, last_changed = '2026-12-07T09:00:00Z'): HassEntity => ({
  entity_id: 'light.cucina', state, attributes: { friendly_name: 'Cucina' },
  last_changed, last_updated: last_changed, context: { id: 'x', parent_id: null, user_id: null },
})

describe('availabilityLabel', () => {
  it('dato valido: nessuna etichetta', () => {
    expect(availabilityLabel(describeEntityCard(ent('on'), { entityId: 'light.cucina' }), now)).toBeNull()
  })
  it('unavailable con età', () => {
    const model = describeEntityCard(ent('unavailable'), { entityId: 'light.cucina' })
    expect(model.availability).toBe('unavailable')
    expect(availabilityLabel(model, now)).toBe('Non raggiungibile da 3 h')
  })
  it('unknown distinto da unavailable', () => {
    const model = describeEntityCard(ent('unknown'), { entityId: 'light.cucina' })
    expect(model.availability).toBe('unknown')
    expect(availabilityLabel(model, now)).toBe('Stato sconosciuto')
  })
  it('entità assente', () => {
    expect(availabilityLabel(describeEntityCard(null, { entityId: 'light.cucina' }), now)).toBe('Non raggiungibile')
  })
  it('giorni oltre le 48 h', () => {
    expect(availabilityLabel({ availability: 'unavailable', unavailableSince: '2026-12-04T11:00:00Z' }, now)).toBe('Non raggiungibile da 3 giorni')
  })
})

describe('domini senza stato', () => {
  it('scena o pulsante mai usati non sono "sconosciuti"', () => {
    for (const id of ['scene.cena', 'button.portone', 'input_button.campanello']) {
      const model = describeEntityCard({ ...ent('unknown'), entity_id: id }, { entityId: id })
      expect(model.isUnavailable).toBe(false)
      expect(availabilityLabel(model, now)).toBeNull()
    }
  })
})
