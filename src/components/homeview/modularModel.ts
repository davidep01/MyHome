import type { HomeFavorite } from '../../api/backend'
import { HOME_MODULAR_MAX_CELLS } from '../../lib/homeView/faces'

export interface ModularCell {
  id: string
  /** S = 1 cella; M (e L, non prevista nel quadrante) = 2×1. */
  size: 'S' | 'M'
  colSpan: number
}

/**
 * Tessere del quadrante Home Modular (ADR §3): al massimo {@link HOME_MODULAR_MAX_CELLS}
 * celle (S=1, M=2×1) dagli `slots`, nell'ordine scelto dall'utente. Gli id non
 * presenti in `exists` (entità sparita) e i gruppi sintetici `group:` sono saltati.
 */
export function modularCells(
  slots: readonly string[] | undefined,
  favorites: readonly HomeFavorite[],
  cols: number,
  exists: (id: string) => boolean,
): ModularCell[] {
  const sizeOf = new Map(favorites.map((f) => [f.id, f.size]))
  const out: ModularCell[] = []
  let used = 0
  const seen = new Set<string>()
  for (const id of slots ?? []) {
    if (id.startsWith('group:') || seen.has(id) || !exists(id)) continue
    seen.add(id)
    const size = (sizeOf.get(id) ?? 'S') === 'S' ? 'S' : 'M'
    const cells = size === 'M' ? 2 : 1
    if (used + cells > HOME_MODULAR_MAX_CELLS) break
    used += cells
    out.push({ id, size, colSpan: Math.min(cells, Math.max(1, cols)) })
  }
  return out
}
