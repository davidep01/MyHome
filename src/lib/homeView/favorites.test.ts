import { describe, expect, it } from 'vitest'
import type { HomeFavorite } from '../../api/backend'
import { FAVORITE_COLS, FAVORITE_SPAN, favoriteCols, favoriteSpan, groupFavoritesBySection, rememberFavoriteAreas } from './favorites'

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
  it('un preferito con entità sparita resta nella stanza ricordata, le vicine non scorrono', () => {
    const favorites: HomeFavorite[] = [{ id: 'light.sala_1', size: 'S', areaId: 'sala' }, { id: 'light.sala_2', size: 'S', areaId: 'sala' }]
    const live = groupFavoritesBySection(favorites, () => 'sala', 4)
    const gone = groupFavoritesBySection(favorites, (id) => id === 'light.sala_1' ? undefined : 'sala', 4)
    expect(gone).toEqual(live)
    // L'area risolta vince su quella ricordata: uno spostamento fatto in HA si vede.
    expect(groupFavoritesBySection(favorites, () => 'cucina', 4).map((s) => s.areaId)).toEqual(['cucina'])
  })
  it('rememberFavoriteAreas annota solo i preferiti senza stanza e non riscrive mai quella ricordata', () => {
    const favorites: HomeFavorite[] = [fav('light.a'), { id: 'light.b', size: 'M', areaId: 'sala' }, { id: 'light.c', size: 'S', areaId: 'bagno' }]
    // light.b risolve altrove su questo tablet: la stanza ricordata non cambia (niente ping-pong fra tablet).
    const areaOf = (id: string) => ({ 'light.a': 'cucina', 'light.b': 'studio' } as Record<string, string>)[id]
    expect(rememberFavoriteAreas(favorites, areaOf)).toEqual([
      { id: 'light.a', size: 'S', areaId: 'cucina' },
      { id: 'light.b', size: 'M', areaId: 'sala' },
      { id: 'light.c', size: 'S', areaId: 'bagno' },
    ])
    // Due tablet in disaccordo: dopo la prima scrittura nessuno dei due ha più nulla da salvare.
    const written = rememberFavoriteAreas([fav('light.x')], () => 'sala')!
    expect(rememberFavoriteAreas(written, () => 'cucina')).toBeNull()
    // Già tutto annotato: nulla da salvare (nessuna scrittura a vuoto).
    expect(rememberFavoriteAreas(favorites.slice(1), areaOf)).toBeNull()
    expect(rememberFavoriteAreas([fav('light.x')], () => '_other')).toBeNull()
  })
})
