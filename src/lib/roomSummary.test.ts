import { describe, expect, it } from 'vitest'
import { roomSummary } from './roomSummary'

const base = { lightsOn: 0, fansOn: 0, heating: false, cooling: false, vacuumBusy: false, mediaTitle: null, temperature: null }

describe('roomSummary', () => {
  it('luci e temperatura', () => expect(roomSummary({ ...base, lightsOn: 2, temperature: 20.6 })).toBe('2 luci · 21°'))
  it('singolare', () => expect(roomSummary({ ...base, lightsOn: 1 })).toBe('1 luce'))
  it('musica', () => expect(roomSummary({ ...base, mediaTitle: 'Brano' })).toBe('Musica'))
  it('tutto spento', () => expect(roomSummary(base)).toBe('Tutto spento'))
  it('tutto spento con temperatura', () => expect(roomSummary({ ...base, temperature: 19 })).toBe('Tutto spento · 19°'))
  it('massimo due fatti', () => expect(roomSummary({ ...base, mediaTitle: 'x', heating: true, lightsOn: 3 })).toBe('Musica · Riscaldamento'))
})
