import { describe, expect, it } from 'vitest'
import { dayLabel } from './dayLabel'

describe('dayLabel', () => {
  const now = new Date(2026, 11, 7, 10, 0).getTime()
  it('oggi', () => expect(dayLabel(new Date(2026, 11, 7, 0, 5).getTime(), now)).toBe('Oggi'))
  it('ieri', () => expect(dayLabel(new Date(2026, 11, 6, 23, 50).getTime(), now)).toBe('Ieri'))
  it('data per i giorni precedenti', () => expect(dayLabel(new Date(2026, 11, 4, 12).getTime(), now)).toMatch(/4/))
})
