import { describe, expect, it } from 'vitest'
import type { HassEntities, HassEntity } from 'home-assistant-js-websocket'
import { guestCommandNeedsConfirmation, isGuestModeActive, isPersonalEntity } from './guestMode'

const entity = (entity_id: string, state = 'on', attributes = {}): HassEntity => ({ entity_id, state, attributes } as HassEntity)

describe('modalità ospiti condivisa', () => {
  it('segue soltanto l’input_boolean configurato, senza inferire presenza o orari', () => {
    const entities: HassEntities = { 'input_boolean.ospiti': entity('input_boolean.ospiti'), 'person.mario': entity('person.mario', 'home') }
    expect(isGuestModeActive('input_boolean.ospiti', entities)).toBe(true)
    expect(isGuestModeActive(undefined, entities)).toBe(false)
    expect(isGuestModeActive('input_boolean.altro', entities)).toBe(false)
    entities['input_boolean.ospiti'].state = 'off'
    expect(isGuestModeActive('input_boolean.ospiti', entities)).toBe(false)
  })

  it('nasconde persone, tracker, calendario, notifiche e sensori di presenza senza nascondere le emergenze', () => {
    for (const id of ['person.mario', 'device_tracker.telefono', 'calendar.famiglia', 'persistent_notification.personale']) expect(isPersonalEntity(id)).toBe(true)
    expect(isPersonalEntity(entity('binary_sensor.presenza', 'on', { device_class: 'occupancy' }))).toBe(true)
    expect(isPersonalEntity(entity('binary_sensor.fumo', 'on', { device_class: 'smoke' }))).toBe(false)
    expect(isPersonalEntity(entity('media_player.sala'))).toBe(false)
  })

  it('conferma serrature, cancelli e disinserimento, lasciando subito disponibili stop e luci', () => {
    expect(guestCommandNeedsConfirmation('lock', 'unlock')).toBe(true)
    expect(guestCommandNeedsConfirmation('lock', 'lock')).toBe(true)
    expect(guestCommandNeedsConfirmation('cover', 'open_cover')).toBe(true)
    expect(guestCommandNeedsConfirmation('cover', 'stop_cover')).toBe(false)
    expect(guestCommandNeedsConfirmation('alarm_control_panel', 'alarm_disarm')).toBe(true)
    expect(guestCommandNeedsConfirmation('alarm_control_panel', 'alarm_arm_home')).toBe(false)
    expect(guestCommandNeedsConfirmation('light', 'turn_on')).toBe(false)
  })
})
