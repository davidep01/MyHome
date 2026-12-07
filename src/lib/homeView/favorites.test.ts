import { describe, expect, it } from 'vitest'
import type { HomeFavorite } from '../../api/backend'
import { FAVORITE_COLS, FAVORITE_SPAN, favoriteCols, favoriteSpan, groupFavoritesBySection } from './favorites'

const fav = (id: string, size: HomeFavorite['size'] = 'S'): HomeFavorite => ({ id, size })

describe('favorites', () => {
  it('span S 1×1, M 2×1, L 2×2; colonne 4/4/2', () => {
    expect(FAVORITE_SPAN).toEqual({ S: { cols: 1, rows: 1 }, M: { cols: 2, rows: 1 }, L: { cols: 2, rows: 2 } })
    expect(FAVORITE_COLS).toEqual({ wide: 4, short: 4, tall: 2 })
    expect(favoriteCols('tall')).toBe(2)
  })

  it('nessuna tessera supera le colonne disponibili', () => {
    for (const cols of [1, 2, 4]) for (const size of ['S', 'M', 'L'] as const) {
      expect(favoriteSpan(size, cols).cols).toBeLessThanOrEqual(cols)
    }
    expect(favoriteSpan('L', 1)).toEqual({ cols: 1, rows: 2 })
    expect(favoriteSpan('M', 2)).toEqual({ cols: 2, rows: 1 })
  })

  it('sezioni: sectionOrder, poi prima comparsa, _other in fondo', () => {
    const area: Record<string, string | undefined> = { a: 'cucina', b: 'sala', c: undefined, d: 'cucina', e: 'bagno', f: '_other' }
    const sections = groupFavoritesBySection(
      ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => fav(id, id === 'a' ? 'L' : 'S')),
      (id) => area[id], 2, ['sala', '_other', 'inesistente'],
    )
    expect(sections.map((s) => s.areaId)).toEqual(['sala', 'cucina', 'bagno', '_other'])
    expect(sections[1].favorites.map((p) => p.favorite.id)).toEqual(['a', 'd'])
    expect(sections[1].favorites[0]).toMatchObject({ colSpan: 2, rowSpan: 2 })
    expect(sections[3].favorites.map((p) => p.favorite.id)).toEqual(['c', 'f'])
  })

  it('id doppi ignorati, nessuna sezione vuota', () => {
    const sections = groupFavoritesBySection([fav('a'), fav('a', 'L')], () => 'x', 4, ['y'])
    expect(sections).toHaveLength(1)
    expect(sections[0].favorites).toHaveLength(1)
  })
})
