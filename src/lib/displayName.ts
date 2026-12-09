import type { HassEntity } from 'home-assistant-js-websocket'

/**
 * Kernel PURO dei nomi (K09). Un solo posto che decide come si chiama un
 * dispositivo in UI: kiosk e app Apple TV (JavaScriptCore) lo condividono.
 * Regole: mai l'object id grezzo, mai il luogo ripetuto dentro la vista della
 * stanza (HIG HomeKit: la stanza si assegna, non si scrive nel nome), niente
 * suffissi tecnici in inglese ("Battery") né parole duplicate.
 * Non scrive mai nulla: propone soltanto il testo da mostrare.
 */

export interface DisplayNameContext {
  /** Necessario quando l'entità non è nello store (non disponibile / rimossa). */
  entityId?: string
  /** Etichetta scelta dall'utente nel wizard (override): precede tutto. */
  label?: string | null
  /** Nome dal registry HA, se noto (per le entità senza stato). */
  registryName?: string | null
  /** Nome della stanza in cui il nome viene mostrato: viene tolto dal nome. */
  roomName?: string | null
}

const CONNECTORS = new Set(['di', 'del', 'della', 'dello', 'dei', 'delle', 'in', 'da', 'a', 'al', 'alla', 'nel', 'nella', 'il', 'la', 'lo', 'le', 'i', 'e', '-', '–', '—', ':', '·', '|', '/'])
/** Suffissi tecnici (in coda) che l'utente non deve leggere. */
const TECH_SUFFIXES = new Set(['battery'])

function norm(word: string): string {
  return word.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

function words(text: string): string[] {
  return text.replace(/_/g, ' ').split(/\s+/).filter(Boolean)
}

function isMeaningful(name: string | null | undefined): name is string {
  if (!name) return false
  const letters = name.replace(/[^\p{L}\p{N}]/gu, '')
  return letters.length >= 2
}

function capitalize(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text
}

/** Dall'object id: "cucina_soggiorno" → "Cucina soggiorno". Ultima risorsa. */
function prettifyObjectId(entityId?: string): string {
  const object = entityId?.split('.')[1]
  return object ? capitalize(object.replace(/_/g, ' ').trim()) : ''
}

/** Toglie underscore, parole consecutive duplicate e suffissi tecnici. */
export function cleanTechnicalName(raw: string, isBatterySensor = false): string {
  let list = words(raw)
  const deduped: string[] = []
  for (const w of list) {
    if (deduped.length && norm(deduped[deduped.length - 1]) === norm(w)) continue
    deduped.push(w)
  }
  list = deduped
  if (isBatterySensor && list.length && norm(list[list.length - 1]) === 'battery') {
    // L'entità È il sensore batteria: "… Battery" → "… Batteria" (non si chiama come il dispositivo).
    list = [...list.slice(0, -1), 'Batteria']
    if (list.length > 1 && norm(list[list.length - 2]) === 'batteria') list = list.slice(0, -2).concat('Batteria')
  } else {
    while (list.length > 1 && TECH_SUFFIXES.has(norm(list[list.length - 1]))) list = list.slice(0, -1)
  }
  return list.join(' ')
}

/** Toglie ogni occorrenza della stanza; restituisce null se non resta nulla di sensato. */
function stripRoom(name: string, roomName: string): string | null {
  const room = words(roomName).map(norm)
  if (!room.length) return null
  const list = words(name)
  const kept: string[] = []
  let removed = false
  for (let i = 0; i < list.length;) {
    const match = room.every((r, k) => list[i + k] !== undefined && norm(list[i + k]) === r)
    if (match) { i += room.length; removed = true } else { kept.push(list[i]); i += 1 }
  }
  if (!removed) return null
  // Via connettori orfani ai bordi ("Luce in" / "di Cucina").
  while (kept.length && CONNECTORS.has(norm(kept[0]))) kept.shift()
  while (kept.length && CONNECTORS.has(norm(kept[kept.length - 1]))) kept.pop()
  const result = kept.join(' ')
  return isMeaningful(result) ? capitalize(result) : null
}

/** Il nome da mostrare per un'entità, nel contesto dato. Mai vuoto. */
export function displayName(entity: HassEntity | null | undefined, context: DisplayNameContext = {}): string {
  const entityId = context.entityId ?? entity?.entity_id
  const friendly = entity?.attributes?.friendly_name as string | undefined
  const candidates = [context.label, context.registryName, friendly]
  const base = candidates.find(isMeaningful)?.trim() ?? prettifyObjectId(entityId)
  if (!base) return 'Dispositivo'
  const domain = entityId?.split('.')[0]
  const isBatterySensor = (domain === 'sensor' || domain === 'binary_sensor')
    && (String(entity?.attributes?.device_class ?? '') === 'battery' || /battery$/i.test(base.trim()))
  // L'etichetta esplicita (wizard o lista già resa univoca da `disambiguateNames`)
  // non si "ripulisce": la pulizia potrebbe renderla uguale a un'altra (D4).
  const clean = isMeaningful(context.label) ? context.label.trim() : cleanTechnicalName(base, isBatterySensor)
  const stripped = context.roomName ? stripRoom(clean, context.roomName) : null
  return stripped ?? clean
}

/** Un elemento di una lista di card da nominare insieme (stesso contesto visivo). */
export interface NameItem {
  id: string
  entity: HassEntity | null | undefined
  context?: DisplayNameContext
}

function nameKey(name: string): string {
  return words(name).map(norm).join(' ')
}

/**
 * Nomi delle card di UNA lista (Casa, stanza, categoria), mai uguali fra loro
 * (D4). PURO: lo usa anche il kernel Apple TV. La pulizia di `displayName`
 * (stanza tolta, parole doppie, suffissi) si applica solo finché non crea
 * collisioni; due card che finirebbero con lo stesso nome risalgono, insieme,
 * a forme via via meno pulite:
 *   1. nome pulito nel contesto (es. stanza tolta)   «Luce»
 *   2. nome pulito senza togliere la stanza          «Luce Soggiorno»
 *   3. nome originale (friendly/label, solo `_`→ spazio) «Luce Soggiorno Soggiorno»
 *   4. + object id                                   «Luce Soggiorno · Luce soggiorno 2»
 * Così le card restano distinguibili anche per lo screen reader.
 */
export function disambiguateNames(items: NameItem[]): Map<string, string> {
  const ladders = items.map((item) => {
    const ctx = item.context ?? {}
    const entityId = ctx.entityId ?? item.entity?.entity_id
    const friendly = item.entity?.attributes?.friendly_name as string | undefined
    const original = [ctx.label, ctx.registryName, friendly].find(isMeaningful)?.trim()
    const first = displayName(item.entity, ctx)
    const ladder = [first, displayName(item.entity, { ...ctx, roomName: null })]
    if (original) ladder.push(words(original).join(' '))
    const objectName = prettifyObjectId(entityId)
    ladder.push(objectName && nameKey(objectName) !== nameKey(ladder[ladder.length - 1]) ? `${ladder[ladder.length - 1]} · ${objectName}` : `${ladder[ladder.length - 1]} · ${item.id}`)
    return ladder
  })
  const level = items.map(() => 0)
  for (let round = 0; round < 4; round++) {
    const groups = new Map<string, number[]>()
    items.forEach((_, i) => {
      const key = nameKey(ladders[i][level[i]])
      groups.set(key, [...(groups.get(key) ?? []), i])
    })
    let changed = false
    for (const group of groups.values()) {
      if (group.length < 2) continue
      for (const i of group) if (level[i] < ladders[i].length - 1) { level[i] += 1; changed = true }
    }
    if (!changed) break
  }
  return new Map(items.map((item, i) => [item.id, ladders[i][level[i]]]))
}
