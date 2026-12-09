import type { HeroSlot } from '../composer'
import type { UsualSuggestion } from '../cardUsage'

/**
 * Fascia «Adesso» della Casa — PURA (ADR HomeView §2.5, §4.1).
 * Al massimo {@link ADESSO_MAX} elementi, per priorità:
 * sicurezza (P0) > palesate > attività in corso > «di solito a quest'ora».
 * Non comanda nulla: descrive e propone, l'azione resta al tocco dell'utente.
 */

export const ADESSO_MAX = 4

/** Chiave della voce riassuntiva degli avvisi di sicurezza che non entrano in {@link ADESSO_MAX}. */
export const SAFETY_MORE_KEY = 'safety:more'

export type AdessoKind = 'safety' | 'surfaced' | 'activity' | 'usual'

export interface AdessoItem {
  /** Chiave stabile per React/isteresi. */
  key: string
  kind: AdessoKind
  entityId?: string
  group?: HeroSlot['group']
  /** Perché è qui, in italiano. */
  reason: string
  /** Solo `surfaced`: «on» appena acceso, «changed» cambiato da poco. */
  surfaced?: HeroSlot['surfaced']
}

export interface AdessoInput {
  /** Slot dell'hero composto: si usano solo quelli con `priority === 0`. */
  hero?: readonly HeroSlot[]
  /** Palesate (`ComposedHomeView.surfaced`; in modalità legacy gli slot di `hero` con `surfaced`). */
  surfaced?: readonly HeroSlot[]
  /** Entità con un'attività in corso (robot, lavatrice, ricarica, timer…), già filtrate (≤ 8 h). */
  activityEntityIds?: readonly string[]
  /** Risultato di `usualNow()`. */
  usual?: readonly UsualSuggestion[]
  /** Entità da non proporre (nascoste, `hero: 'never'`, già mostrate altrove). */
  exclude?: ReadonlySet<string>
  max?: number
}

const RANK: Record<AdessoKind, number> = { safety: 0, surfaced: 1, activity: 2, usual: 3 }

export function buildAdesso(input: AdessoInput): AdessoItem[] {
  const max = Math.max(0, input.max ?? ADESSO_MAX)
  const taken = new Set<string>()
  const items: AdessoItem[] = []
  const push = (item: AdessoItem, entityId?: string): void => {
    if (entityId) {
      if (taken.has(entityId) || input.exclude?.has(entityId)) return
      taken.add(entityId)
    }
    items.push(item)
  }

  // La sicurezza non si esclude mai: un allarme nascosto è peggio di una card in più.
  for (const slot of input.hero ?? []) {
    if (slot.priority !== 0) continue
    if (slot.entityId) taken.add(slot.entityId)
    items.push({ key: slot.key, kind: 'safety', ...(slot.entityId ? { entityId: slot.entityId } : {}), ...(slot.group ? { group: slot.group } : {}), reason: slot.reason })
  }
  for (const slot of input.surfaced ?? []) {
    if (!slot.surfaced || !slot.entityId) continue
    push({
      key: slot.key,
      kind: 'surfaced',
      entityId: slot.entityId,
      surfaced: slot.surfaced,
      reason: slot.surfaced === 'on' ? 'Appena acceso' : 'Cambiato da poco',
    }, slot.entityId)
  }
  for (const id of input.activityEntityIds ?? []) {
    push({ key: `activity:${id}`, kind: 'activity', entityId: id, reason: 'In corso' }, id)
  }
  for (const suggestion of input.usual ?? []) {
    push({ key: `usual:${suggestion.entityId}`, kind: 'usual', entityId: suggestion.entityId, reason: 'Di solito a quest’ora' }, suggestion.entityId)
  }
  // Ordinamento stabile per priorità (l'ordine d'inserimento fa da spareggio).
  const sorted = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => RANK[a.item.kind] - RANK[b.item.kind] || a.index - b.index)
    .map(({ item }) => item)
  if (sorted.length <= max) return sorted
  if (max === 0) return []
  // Un avviso di sicurezza non sparisce senza traccia: se il taglio ne lascerebbe fuori,
  // l'ultimo posto diventa un riepilogo senza entità (apre il Centro di controllo).
  if (sorted.slice(max).some((item) => item.kind === 'safety')) {
    const hidden = sorted.slice(max - 1).filter((item) => item.kind === 'safety').length
    return [...sorted.slice(0, max - 1), { key: SAFETY_MORE_KEY, kind: 'safety', reason: hidden === 1 ? 'Altro 1 avviso' : `Altri ${hidden} avvisi` }]
  }
  return sorted.slice(0, max)
}
