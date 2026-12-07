import { describe, expect, it } from 'vitest'
import { plural } from './plural'

describe('plural', () => {
  it('usa il singolare solo per 1', () => {
    expect(plural(1, 'dispositivo', 'dispositivi')).toBe('1 dispositivo')
    expect(plural(2, 'dispositivo', 'dispositivi')).toBe('2 dispositivi')
    expect(plural(0, 'dispositivo', 'dispositivi')).toBe('0 dispositivi')
  })
})
