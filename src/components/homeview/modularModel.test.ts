import { describe, expect, it } from 'vitest'
import type { HomeFavorite } from '../../api/backend'
import { modularCells } from './modularModel'

const favs: HomeFavorite[] = [{ id: 'light.a', size: 'M' }, { id: 'light.b', size: 'S' }, { id: 'light.c', size: 'L' }]

describe('Home Modular: celle', () => {
  it('rispetta il tetto di 6 celle (S=1, M/L=2) e l\'ordine scelto', () => {
    const slots = ['light.a', 'light.b', 'light.c', 'x.1', 'x.2', 'x.3']
    const cells = modularCells(slots, favs, 3, () => true)
    expect(cells.map((c) => c.id)).toEqual(['light.a', 'light.b', 'light.c', 'x.1'])
    expect(cells.reduce((n, c) => n + c.colSpan, 0)).toBeLessThanOrEqual(6)
  })
  it('salta gruppi sintetici, duplicati ed entità sparite; lo span non supera le colonne', () => {
    const cells = modularCells(['group:x', 'light.a', 'light.a', 'light.gone'], favs, 1, (id) => id !== 'light.gone')
    expect(cells).toEqual([{ id: 'light.a', size: 'M', colSpan: 1 }])
  })
})
