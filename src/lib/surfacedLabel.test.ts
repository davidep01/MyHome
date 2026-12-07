import { describe, expect, it } from 'vitest'
import { surfacedLabel } from './surfacedLabel'

const now = Date.parse('2026-12-07T12:00:00Z')
describe('surfacedLabel', () => {
  it('luce accesa da 2 minuti', () => expect(surfacedLabel('on', 'light.a', '2026-12-07T11:58:00Z', now)).toBe('Accesa 2 min fa'))
  it('apertura ora', () => expect(surfacedLabel('on', 'cover.a', '2026-12-07T12:00:00Z', now)).toBe('Aperta ora'))
  it('cambiato', () => expect(surfacedLabel('changed', 'sensor.a', undefined, now)).toBe('Cambiato da poco'))
  it('configurato: nessuna etichetta', () => expect(surfacedLabel(undefined, 'light.a', undefined, now)).toBeNull())
})
