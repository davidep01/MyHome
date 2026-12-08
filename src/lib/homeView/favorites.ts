import type { FavoriteSize, HomeFavorite } from '../../api/backend'
/** Classe della superficie: orizzontale ampia, orizzontale bassa (1024×600), verticale. */
export type SizeClass = 'wide' | 'short' | 'tall'

/**
 * Preferiti della Casa — geometria e sezioni, PURE (ADR HomeView §2–3).
 * L'ordine dei preferiti non dipende mai dall'uso: lo decide l'utente.
 */

export interface FavoriteSpan {
  cols: number
  rows: number
}

/** Span bento della tessera: S 1×1, M 2×1, L 2×2. */
export const FAVORITE_SPAN: Readonly<Record<FavoriteSize, FavoriteSpan>> = {
  S: { cols: 1, rows: 1 },
  M: { cols: 2, rows: 1 },
  L: { cols: 2, rows: 2 },
}

/** Colonne della bento per size class (l'unica griglia: nessuna geometria propria). */
export const FAVORITE_COLS: Readonly<Record<SizeClass, number>> = { wide: 4, short: 4, tall: 2 }

export const OTHER_SECTION = '_other'

export function favoriteCols(cls: SizeClass): number {
  return FAVORITE_COLS[cls]
}

/** Span della taglia, limitato alle colonne disponibili: una tessera non supera mai la griglia. */
export function favoriteSpan(size: FavoriteSize, cols: number): FavoriteSpan {
  const span = FAVORITE_SPAN[size] ?? FAVORITE_SPAN.S
  const available = Math.max(1, Math.floor(cols))
  return { cols: Math.min(span.cols, available), rows: span.rows }
}

export interface PlacedFavorite {
  favorite: HomeFavorite
  colSpan: number
  rowSpan: number
}

export interface FavoriteSection {
  /** areaId oppure `_other` */
  areaId: string
  favorites: PlacedFavorite[]
}

/**
 * Annota la stanza risolta adesso sui preferiti che non ne hanno ancora una, così
 * restano nella loro sezione se un giorno l'entità sparisce. Non sovrascrive mai una
 * stanza già ricordata: due tablet con registry momentaneamente diversi non possono
 * alternarsi a riscriverla (la visualizzazione usa comunque l'area risolta, se c'è).
 * `null` = nulla da salvare.
 */
export function rememberFavoriteAreas(
  favorites: readonly HomeFavorite[],
  areaIdOf: (favoriteId: string) => string | undefined,
): HomeFavorite[] | null {
  let changed = false
  const next = favorites.map((favorite) => {
    const area = areaIdOf(favorite.id)
    if (favorite.areaId || !area || area === OTHER_SECTION) return favorite
    changed = true
    return { ...favorite, areaId: area }
  })
  return changed ? next : null
}

/**
 * Raggruppa i preferiti per stanza. Ordine delle sezioni: prima quelle in
 * `sectionOrder`, poi le altre nell'ordine di prima comparsa, `_other` sempre in
 * fondo. Dentro la sezione resta l'ordine dei preferiti. Sezioni vuote omesse.
 */
export function groupFavoritesBySection(
  favorites: readonly HomeFavorite[],
  areaIdOf: (favoriteId: string) => string | undefined,
  cols: number,
  sectionOrder: readonly string[] = [],
): FavoriteSection[] {
  const groups = new Map<string, PlacedFavorite[]>()
  const seen = new Set<string>()
  for (const favorite of favorites) {
    if (seen.has(favorite.id)) continue
    seen.add(favorite.id)
    // L'area risolta vince (spostamenti fatti in HA); la stanza ricordata tiene
    // al suo posto un preferito la cui entità è sparita, senza far scorrere le vicine.
    const area = areaIdOf(favorite.id) || favorite.areaId || OTHER_SECTION
    const span = favoriteSpan(favorite.size, cols)
    const list = groups.get(area) ?? []
    list.push({ favorite, colSpan: span.cols, rowSpan: span.rows })
    groups.set(area, list)
  }
  const ordered: string[] = []
  for (const id of sectionOrder) if (id !== OTHER_SECTION && groups.has(id) && !ordered.includes(id)) ordered.push(id)
  for (const id of groups.keys()) if (id !== OTHER_SECTION && !ordered.includes(id)) ordered.push(id)
  if (groups.has(OTHER_SECTION)) ordered.push(OTHER_SECTION)
  return ordered.map((areaId) => ({ areaId, favorites: groups.get(areaId) ?? [] }))
}
