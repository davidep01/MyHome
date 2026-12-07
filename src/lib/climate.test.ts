import { describe, expect, it } from 'vitest'
import type { HassEntity } from 'home-assistant-js-websocket'
import { climateSummary, climateTemperatureTone, formatClimateDegrees, formatClimateTemp, getClimateControls, getClimateVisualState } from './climate'

function entity(state: string, attributes: Record<string, unknown> = {}): HassEntity {
  return {
    entity_id: 'climate.test', state, attributes,
    context: { id: 'x', parent_id: null, user_id: null },
    last_changed: '', last_updated: '',
  }
}

describe('climate visual state', () => {
  it('non offre la regolazione temperatura quando HA dichiara la capability assente', () => {
    expect(getClimateControls(entity('heat', { temperature: 21, supported_features: 0 })).adjustable).toBe(false)
    expect(getClimateControls(entity('heat', { temperature: 21, supported_features: 1 })).adjustable).toBe(true)
    expect(getClimateControls(entity('heat', { temperature: 21 })).adjustable).toBe(true)
  })
  it('usa la modalità HVAC come tono quando il device non espone hvac_action', () => {
    const cool = getClimateVisualState(entity('cool'))
    expect(cool.tone).toBe('cooling')
    expect(cool.actionLabel).toBe('Modalità freddo')

    expect(getClimateVisualState(entity('heat')).tone).toBe('heating')
    expect(getClimateVisualState(entity('dry')).tone).toBe('drying')
    expect(getClimateVisualState(entity('fan_only')).tone).toBe('fan')
  })

  it('mantiene hvac_action come informazione più precisa della modalità', () => {
    const idle = getClimateVisualState(entity('cool', { hvac_action: 'idle' }))
    expect(idle.tone).toBe('cooling')
    expect(idle.actionLabel).toBe('In pausa')
  })

  it('formatta le temperature con la virgola italiana', () => {
    expect(formatClimateTemp(24.5)).toBe('24,5°C')
    expect(formatClimateTemp(undefined)).toBe('--°C')
    expect(formatClimateTemp(null)).toBe('--°C')
    expect(formatClimateTemp('')).toBe('--°C')
    expect(formatClimateTemp(77, '°F')).toBe('77,0°F')
  })
})

describe('tessera clima: riepilogo e gradi', () => {
  const ent = (state: string, attributes: Record<string, unknown> = {}) => ({ entity_id: 'climate.x', state, attributes }) as never
  it('riscalda a target', () => {
    expect(climateSummary(getClimateVisualState(ent('heat', { hvac_action: 'heating' })), 21)).toBe('Riscalda a 21°')
  })
  it('raffresca in pausa', () => {
    expect(climateSummary(getClimateVisualState(ent('cool', { hvac_action: 'idle' })), 24)).toBe('Raffresca a 24° · In pausa')
  })
  it('spento e non disponibile', () => {
    expect(climateSummary(getClimateVisualState(ent('off')), 19)).toBe('Spento')
    expect(climateSummary(getClimateVisualState(ent('unavailable')))).toBe('Non disponibile')
  })
  it('tono: neutro in pausa, caldo se riscalda', () => {
    expect(climateTemperatureTone(getClimateVisualState(ent('heat', { hvac_action: 'heating' })))).toBe('heat')
    expect(climateTemperatureTone(getClimateVisualState(ent('cool', { hvac_action: 'idle' })))).toBe('neutral')
  })
  it('gradi', () => {
    expect(formatClimateDegrees(19.5, '°C')).toEqual({ number: '19,5', suffix: '°' })
    expect(formatClimateDegrees(undefined)).toEqual({ number: '--', suffix: '°' })
  })
})
