/** Riordino accessibile: sposta un elemento di una posizione, senza mutare l'originale. */
export function moveItem<T>(items: readonly T[], index: number, offset: -1 | 1): T[] {
  const next = [...items]
  const target = index + offset
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return next
  ;[next[index], next[target]] = [next[target], next[index]]
  return next
}
