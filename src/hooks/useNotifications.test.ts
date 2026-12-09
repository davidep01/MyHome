import { describe, expect, it } from 'vitest'
import type { HassEntities, HassEntity } from 'home-assistant-js-websocket'
import { notificationsFromEntities } from './useNotifications'

function entity(entityId: string, state: string, attributes: Record<string, unknown>): HassEntity {
  return {
    entity_id: entityId,
    state,
    attributes,
    last_changed: '2026-07-19T12:00:00Z',
    last_updated: '2026-07-19T12:00:00Z',
    context: { id: 'test', parent_id: null, user_id: null },
  }
}

describe('live notifications', () => {
  it('ospiti: nasconde notifiche personali e presenza, conservando gli allarmi di sicurezza', () => {
    const entities = [
      entity('persistent_notification.personale', 'notifying', { title: 'Messaggio privato', message: 'Mario rientra alle 18' }),
      entity('person.mario', 'home', { battery_level: 5 }),
      entity('binary_sensor.presenza', 'on', { device_class: 'occupancy', battery_level: 5 }),
      entity('binary_sensor.fumo', 'on', { device_class: 'smoke', friendly_name: 'Fumo cucina' }),
    ]
    const result = notificationsFromEntities(Object.fromEntries(entities.map(e => [e.entity_id, e])), { guestMode: true })
    expect(result.map(n => n.entityId)).toEqual(['binary_sensor.fumo'])
    expect(result[0].severity).toBe('critical')
  })
  it('uses natural Italian for an open door or window', () => {
    const opening = entity('binary_sensor.finestra_cucina', 'on', {
      device_class: 'window',
      friendly_name: 'Finestra cucina',
    })
    expect(notificationsFromEntities({ [opening.entity_id]: opening } as HassEntities)).toContainEqual({
      id: 'opening-binary_sensor.finestra_cucina',
      type: 'safety',
      title: 'Finestra cucina',
      message: 'Porta o finestra aperta',
      entityId: 'binary_sensor.finestra_cucina',
      severity: 'warning',
    })
  })

  it('removes the live notification when the opening closes', () => {
    const closed = entity('binary_sensor.finestra_cucina', 'off', { device_class: 'window' })
    expect(notificationsFromEntities({ [closed.entity_id]: closed } as HassEntities)).toEqual([])
  })

  it('does not turn diagnostic or background availability into user alerts', () => {
    const diagnostic = entity('climate.tecnico', 'unavailable', { friendly_name: 'Clima tecnico' })
    const tracker = entity('device_tracker.telefono', 'unavailable', { friendly_name: 'Telefono' })
    const notifications = notificationsFromEntities({
      [diagnostic.entity_id]: diagnostic,
      [tracker.entity_id]: tracker,
    } as HassEntities, { excludedEntityIds: new Set([diagnostic.entity_id]) })

    expect(notifications).toEqual([])
  })

  it('keeps an unavailable controllable device actionable', () => {
    const siren = entity('siren.giardino', 'unavailable', { friendly_name: 'Sirena giardino' })
    expect(notificationsFromEntities({ [siren.entity_id]: siren } as HassEntities)).toContainEqual({
      id: 'offline-siren.giardino',
      type: 'offline',
      title: 'Sirena giardino offline',
      message: 'Dispositivo non raggiungibile',
      entityId: 'siren.giardino',
      severity: 'warning',
    })
  })

  it('keeps a low battery proactive even when HA classifies its sensor as diagnostic', () => {
    const battery = entity('sensor.porta_battery', '9', {
      device_class: 'battery',
      friendly_name: 'Batteria porta',
      unit_of_measurement: '%',
    })
    expect(notificationsFromEntities(
      { [battery.entity_id]: battery } as HassEntities,
      { excludedEntityIds: new Set([battery.entity_id]) },
    )).toContainEqual({
      id: 'battery-sensor.porta_battery',
      type: 'battery',
      title: 'Batteria porta — batteria bassa',
      message: '9% rimanente',
      entityId: 'sensor.porta_battery',
      severity: 'critical',
    })
  })
})

it('presents generic HA problems as warnings without safety escalation', () => {
  const problem = entity('binary_sensor.printer', 'on', { device_class: 'problem' })
  expect(notificationsFromEntities({ [problem.entity_id]: problem })).toContainEqual(expect.objectContaining({ severity: 'warning', message: 'Il dispositivo segnala un problema' }))
})

it('stays silent when a hidden (not configured) device goes offline', () => {
  const shown = entity('light.sala', 'unavailable', { friendly_name: 'Sala' })
  const hidden = entity('light.garage', 'unavailable', { friendly_name: 'Garage' })
  const notifications = notificationsFromEntities(
    { [shown.entity_id]: shown, [hidden.entity_id]: hidden } as HassEntities,
    { isConfigured: (id) => id === 'light.sala' },
  )
  expect(notifications.map((n) => n.entityId)).toEqual(['light.sala'])
})

it('allarme scattato, sirena e serratura aperta di notte sono avvisi di sicurezza, come in «Adesso»', () => {
  const alarm = entity('alarm_control_panel.casa', 'triggered', { friendly_name: 'Allarme' })
  const siren = entity('siren.esterna', 'on', { friendly_name: 'Sirena' })
  const lock = entity('lock.ingresso', 'unlocked', { friendly_name: 'Ingresso' })
  const quiet = [entity('alarm_control_panel.b', 'armed_away', {}), entity('siren.b', 'off', {}), entity('lock.b', 'locked', {})]
  const all = Object.fromEntries([alarm, siren, lock, ...quiet].map((e) => [e.entity_id, e])) as HassEntities
  const atNight = notificationsFromEntities(all, { now: new Date(2026, 11, 8, 23, 30) }).filter((n) => n.type === 'safety')
  expect(atNight.map((n) => [n.entityId, n.message, n.severity])).toEqual([
    ['alarm_control_panel.casa', 'Allarme in corso', 'critical'],
    ['siren.esterna', 'Sirena attiva', 'critical'],
    ['lock.ingresso', 'Serratura aperta di notte', 'warning'],
  ])
  // Di giorno una serratura aperta è normale: nessun avviso, come nel composer.
  const byDay = notificationsFromEntities(all, { now: new Date(2026, 11, 8, 14, 0) }).filter((n) => n.type === 'safety')
  expect(byDay.map((n) => n.entityId)).toEqual(['alarm_control_panel.casa', 'siren.esterna'])
})
