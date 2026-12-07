import { describe, expect, it } from 'vitest'
import type { HassEntity } from 'home-assistant-js-websocket'
import type { RoomEntity } from '../../../api/backend'
import { widgetTones } from './getRingColorScale'
import { mapEntityToWidgetCard } from './mapEntityToWidgetCard'

const roomEntity: RoomEntity = {
  id: 'light.cucina',
  roomId: 'cucina',
  entityId: 'light.cucina',
  label: 'Cucina',
  type: 'light',
  sortOrder: 0,
}

function light(state: 'on' | 'off', brightness?: number): HassEntity {
  return {
    entity_id: roomEntity.entityId,
    state,
    attributes: brightness === undefined ? {} : { brightness },
    last_changed: '2026-07-19T00:00:00Z',
    last_updated: '2026-07-19T00:00:00Z',
    context: { id: 'test', parent_id: null, user_id: null },
  }
}

describe('light widget mapping', () => {
  it('uses the warm functional color only while the light is on', () => {
    const mapped = mapEntityToWidgetCard(light('on', 128), roomEntity)

    expect(mapped).toMatchObject({
      family: 'light',
      status: 'on',
      isActive: true,
      accentColor: widgetTones.light.color,
      state: 'Accesa · 50%',
    })
  })

  it('uses the neutral gray tone while the light is off', () => {
    const mapped = mapEntityToWidgetCard(light('off'), roomEntity)

    expect(mapped).toMatchObject({
      family: 'light',
      status: 'off',
      isActive: false,
      accentColor: widgetTones.neutral.color,
      state: 'Spenta',
    })
  })
})

describe('safety widget mapping', () => {
  it('does not mislabel a generic problem sensor as a water leak', () => {
    const problemEntity: HassEntity = {
      entity_id: 'binary_sensor.gateway_problem',
      state: 'on',
      attributes: { device_class: 'problem', friendly_name: 'Gateway' },
      last_changed: '2026-07-19T00:00:00Z',
      last_updated: '2026-07-19T00:00:00Z',
      context: { id: 'test', parent_id: null, user_id: null },
    }
    const problemRoom: RoomEntity = {
      ...roomEntity,
      id: problemEntity.entity_id,
      entityId: problemEntity.entity_id,
      label: 'Gateway',
      type: 'binary_sensor',
    }

    expect(mapEntityToWidgetCard(problemEntity, problemRoom)).toMatchObject({
      family: 'system',
      state: 'Problema rilevato',
      isActive: true,
    })
  })
})

it('retains advertised artwork when a media player is switched off', () => {
  const entity = {...light('off'), entity_id: 'media_player.tv', attributes: {entity_picture: '/api/media_player_proxy/media_player.tv'}}
  expect(mapEntityToWidgetCard(entity, {...roomEntity, entityId: entity.entity_id}).artwork).toBe(entity.attributes.entity_picture)
})

describe('valori esatti', () => {
  it('non arrotonda i decimali riportati da Home Assistant', async () => {
    const { formatExact } = await import('./formatWidgetValue')
    expect(formatExact(0.99)).toBe('0,99')
    expect(formatExact(Number('21.50'), '21.50')).toBe('21,50')
    expect(formatExact(20)).toBe('20')
    expect(formatExact(0.1 + 0.2)).toBe('0,3')
  })

  it('la card sensore mostra 0,99 e non 1', () => {
    const sensor = { entity_id: 'sensor.consumo', state: '0.99', attributes: { unit_of_measurement: 'kWh', device_class: 'energy' }, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } } as HassEntity
    const mapped = mapEntityToWidgetCard(sensor, { ...roomEntity, id: 'sensor.consumo', entityId: 'sensor.consumo', label: 'Consumo', type: 'sensor' })
    expect(mapped.value).toBe('0,99')
  })
})

function relay(entityId: string, type: RoomEntity['type'], state = 'on', attributes: Record<string, unknown> = {}): [HassEntity, RoomEntity] {
  return [
    { entity_id: entityId, state, attributes, last_changed: '', last_updated: '', context: { id: 't', parent_id: null, user_id: null } },
    { id: entityId, roomId: 'a', entityId, label: 'Relè', type, sortOrder: 0 },
  ]
}

describe('K08 categoria su switch/input_boolean', () => {
  it('switch classificato luce presenta una luce (ambra, Accesa, lampadina) con toggle', () => {
    const m = mapEntityToWidgetCard(...relay('switch.faretti', 'light'))
    expect(m.family).toBe('light')
    expect(m.state).toBe('Accesa')
    expect(m.accentColor).toBe(widgetTones.light.color)
    expect(m.interaction).toBe('toggle')
    expect(mapEntityToWidgetCard(...relay('input_boolean.l', 'light', 'off')).state).toBe('Spenta')
  })
  it('ventilatore e presa', () => {
    expect(mapEntityToWidgetCard(...relay('switch.v', 'fan')).family).toBe('fan')
    expect(mapEntityToWidgetCard(...relay('switch.p', 'switch', 'on', { current_power_w: 40 })).family).toBe('smartPlug')
  })
  it('cancello a impulso (switch o button di tipo lock) = momentary-hold «Apri»', () => {
    for (const id of ['switch.shelly_cancello', 'button.cancello']) {
      const m = mapEntityToWidgetCard(...relay(id, 'lock', id.startsWith('button') ? '2026-01-01T00:00:00' : 'off'))
      expect(m.interaction).toBe('momentary-hold')
      expect(m.actionLabel).toBe('Apri')
      expect(m.family).toBe('gate')
      expect(m.isActive).toBe(false)
    }
  })
})

function sensorCard(entityId: string, state: string, attributes: Record<string, unknown>, type: RoomEntity['type'] = 'sensor') {
  return mapEntityToWidgetCard(
    { entity_id: entityId, state, attributes, last_changed: '', last_updated: '', context: { id: 't', parent_id: null, user_id: null } } as HassEntity,
    { id: entityId, roomId: 'a', entityId, label: 'X', type, sortOrder: 0 },
  )
}

describe('semantica trasversale delle tessere', () => {
  it('fumo e perdita: testo che dice cosa succede, emergenza solo se rilevato', () => {
    const ok = sensorCard('binary_sensor.fumo', 'off', { device_class: 'smoke' }, 'binary_sensor')
    expect(ok).toMatchObject({ state: 'Nessun fumo', status: 'clear', isActive: false })
    const smoke = sensorCard('binary_sensor.fumo', 'on', { device_class: 'smoke' }, 'binary_sensor')
    expect(smoke).toMatchObject({ state: 'Fumo rilevato', status: 'triggered', isActive: true })
    expect(sensorCard('binary_sensor.perdita', 'on', { device_class: 'moisture' }, 'binary_sensor')).toMatchObject({ state: "Perdita d'acqua", status: 'triggered' })
    expect(sensorCard('binary_sensor.perdita', 'off', { device_class: 'moisture' }, 'binary_sensor').state).toBe('Nessuna perdita')
  })

  it('fotovoltaico, batteria auto, finestra e cancello hanno icone proprie', () => {
    expect(sensorCard('sensor.fotovoltaico', '3.2', { device_class: 'power', unit_of_measurement: 'kW' }).family).toBe('solar')
    const batt = sensorCard('sensor.auto_batteria', '64', { device_class: 'battery', unit_of_measurement: '%' })
    expect(batt.Icon).not.toBe(sensorCard('sensor.auto', '10', { device_class: 'battery', unit_of_measurement: '%' }).Icon)
    const window = sensorCard('binary_sensor.fin', 'on', { device_class: 'window' }, 'binary_sensor')
    const door = sensorCard('binary_sensor.por', 'on', { device_class: 'door' }, 'binary_sensor')
    expect(window.Icon).not.toBe(door.Icon)
    expect(sensorCard('cover.cancello', 'closed', { device_class: 'gate' }, 'cover').Icon).not.toBe(window.Icon)
  })

  it('scena e script hanno icone diverse; serratura chiusa = «Chiusa» neutra', () => {
    expect(sensorCard('scene.sera', 'unknown', {}, 'scene').Icon).not.toBe(sensorCard('script.sera', 'off', {}, 'script').Icon)
    const lock = sensorCard('lock.porta', 'locked', {}, 'lock')
    expect(lock).toMatchObject({ state: 'Chiusa', stateAccent: false, accentColor: widgetTones.neutral.color, isActive: false })
  })

  it('luce accesa: colore dell\'icona da rgb_color/color_temp, sempre leggibile', () => {
    const rgb = mapEntityToWidgetCard({ ...light('on', 200), attributes: { brightness: 200, rgb_color: [255, 20, 60] } }, roomEntity)
    expect(rgb.accentColor).toMatch(/^rgb\(/)
    const warm = mapEntityToWidgetCard({ ...light('on', 200), attributes: { brightness: 200, color_temp_kelvin: 2700 } }, roomEntity)
    expect(warm.accentColor).toMatch(/^rgb\(/)
    const white = mapEntityToWidgetCard({ ...light('on', 200), attributes: { brightness: 200, rgb_color: [255, 255, 255] } }, roomEntity)
    expect(white.accentColor).toBe(widgetTones.light.color)
  })
})
