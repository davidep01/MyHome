/** Matematica del carosello dei quadranti — PURA (ADR HomeView §1.1). */

/** Indici da montare: il quadrante corrente e i due vicini, mai di più. */
export function mountedIndices(index: number, count: number): number[] {
  const out: number[] = []
  for (let i = index - 1; i <= index + 1; i += 1) if (i >= 0 && i < count) out.push(i)
  return out
}

/** Frazione di larghezza oltre cui il rilascio cambia pagina. */
export const SNAP_FRACTION = 0.2
/** Velocità (px/s) oltre cui un colpo breve cambia pagina. */
export const SNAP_VELOCITY = 500

export function snapIndex(input: { index: number; offsetX: number; velocityX: number; width: number; count: number }): number {
  const { index, offsetX, velocityX, width, count } = input
  if (count <= 1 || !(width > 0)) return 0
  const flick = Math.abs(velocityX) > SNAP_VELOCITY && Math.abs(offsetX) > 24
  const far = Math.abs(offsetX) > width * SNAP_FRACTION
  let next = index
  if (offsetX < 0 && (far || flick)) next = index + 1
  else if (offsetX > 0 && (far || flick)) next = index - 1
  return Math.min(count - 1, Math.max(0, next))
}

/** Pallini mostrati al massimo (HIG page-controls.md: oltre ~10 non si contano a colpo d'occhio). */
export const MAX_PAGE_DOTS = 8
