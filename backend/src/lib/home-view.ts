import type {
  FaceConfig, FaceKind, FavoriteSize, HomeFavorite, HomeViewConfig, HomeViewDevicePrefs,
  ModularWidget, TileAppearance, TileTint,
} from '../db/types.js'
import { DEVICE_ID_PATTERN } from './kiosk-fleet.js'
import { isEntityId } from './validation.js'

/**
 * Validazione pura della configurazione Home View (ADR HOMEVIEW §2).
 * Regole: i campi sconosciuti si scartano (mai conservati), un valore noto ma
 * non valido è un errore 400 con messaggio italiano, niente correzioni silenziose.
 */

export const MAX_FAVORITES = 200
export const MAX_FACES = 8
export const MAX_HOME_MODULAR_SLOTS = 6
export const MAX_MODULAR_WIDGETS = 4
export const MAX_CAMERAS_PER_FACE = 9
export const MAX_DEVICES = 12
export const MAX_SECTIONS = 100
export const NEAR_SECONDS_RANGE = [5, 300] as const
export const RETURN_TO_FACE_SECONDS_RANGE = [5, 3600] as const

const FAVORITE_SIZES: readonly FavoriteSize[] = ['S', 'M', 'L']
const FACE_KINDS: readonly FaceKind[] = ['homeModular', 'modular', 'clock', 'photos', 'weather', 'calendar', 'homeCamera']
const APPEARANCES: readonly TileAppearance[] = ['auto', 'clear', 'tinted']
const TINTS: readonly TileTint[] = ['blue', 'graphite', 'sage', 'sand', 'lavender']
const NIGHT_MODES = ['auto', 'off'] as const
const STATIC_MODULAR: readonly string[] = ['clock', 'weather', 'calendar', 'waste', 'energy', 'timer', 'media']

const GROUP_FAVORITE = /^group:[A-Za-z0-9_-]{1,64}$/
const FACE_ID = /^[A-Za-z0-9_-]{1,64}$/
const SECTION_ID = /^[A-Za-z0-9_-]{1,80}$/

export const MAX_DEVICE_ENTRIES_INPUT = 64

export type HomeViewResult = { ok: true; value: HomeViewConfig; prunedDevices: string[] } | { ok: false; error: string }
export interface ValidateHomeViewOptions {
  /** Se presente, oltre MAX_DEVICES le voci di tablet non noti alla flotta vengono potate invece di rifiutare il salvataggio. */
  isKnownDevice?: (deviceId: string) => boolean
  /** Riferimenti a quadranti appena rimossi da questa revisione. */
  removedFaceIds?: ReadonlySet<string>
}

/** Id che coinciderebbero con proprietà di Object.prototype (`constructor`, `__proto__`, …). */
export function isPrototypeKey(id: string): boolean {
  return id in Object.prototype
}

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
}

function stringList(
  value: unknown, max: number, valid: (item: string) => boolean,
): string[] | null {
  if (!Array.isArray(value) || value.length > max) return null
  const seen = new Set<string>()
  for (const item of value) {
    if (typeof item !== 'string' || !valid(item) || seen.has(item)) return null
    seen.add(item)
  }
  return [...value] as string[]
}

/** Area HA (slug) ricordata per un preferito; `_other` non è un'area. */
const AREA_ID = /^(?!_other$)[A-Za-z0-9_-]{1,64}$/

function isFavoriteId(id: string): boolean {
  return isEntityId(id) || GROUP_FAVORITE.test(id)
}

function isModularWidget(value: string): value is ModularWidget {
  if (STATIC_MODULAR.includes(value)) return true
  if (!value.startsWith('sensor:')) return false
  const entityId = value.slice('sensor:'.length)
  return isEntityId(entityId) && (entityId.startsWith('sensor.') || entityId.startsWith('binary_sensor.'))
}

function parseFace(raw: unknown, index: number): { face: FaceConfig } | { error: string } {
  const label = `Quadrante ${index + 1}`
  if (!isRecord(raw)) return { error: `${label} non valido` }
  if (typeof raw.id !== 'string' || !FACE_ID.test(raw.id)) return { error: `${label}: id non valido` }
  if (!oneOf(raw.kind, FACE_KINDS)) return { error: `${label}: tipo non valido` }
  const kind = raw.kind
  const allowed: Record<FaceKind, string[]> = {
    homeModular: ['slots'], modular: ['widgets'], clock: ['style'], photos: [], weather: [], calendar: [],
    homeCamera: ['cameraIds'],
  }
  for (const key of ['style', 'slots', 'widgets', 'cameraIds']) {
    if (raw[key] !== undefined && !allowed[kind].includes(key)) {
      return { error: `${label}: il campo ${key} non è ammesso per il tipo ${kind}` }
    }
  }
  const face: FaceConfig = { id: raw.id, kind }
  if (raw.style !== undefined) {
    if (raw.style !== 'analog' && raw.style !== 'digital') return { error: `${label}: stile orologio non valido` }
    face.style = raw.style
  }
  if (raw.slots !== undefined) {
    const slots = stringList(raw.slots, MAX_HOME_MODULAR_SLOTS, isFavoriteId)
    if (!slots) return { error: `${label}: al massimo ${MAX_HOME_MODULAR_SLOTS} preferiti validi e senza duplicati` }
    face.slots = slots
  }
  if (raw.widgets !== undefined) {
    const widgets = stringList(raw.widgets, MAX_MODULAR_WIDGETS, isModularWidget)
    if (!widgets) return { error: `${label}: al massimo ${MAX_MODULAR_WIDGETS} widget validi e senza duplicati` }
    face.widgets = widgets as ModularWidget[]
  }
  if (raw.cameraIds !== undefined) {
    const cameraIds = stringList(raw.cameraIds, MAX_CAMERAS_PER_FACE, (id) => isEntityId(id) && id.startsWith('camera.'))
    if (!cameraIds) return { error: `${label}: al massimo ${MAX_CAMERAS_PER_FACE} videocamere (camera.*) senza duplicati` }
    face.cameraIds = cameraIds
  }
  return { face }
}

function parseDevice(raw: unknown, faceIds: Set<string>, deviceId: string, removedFaceIds?: ReadonlySet<string>): HomeViewDevicePrefs | string {
  if (!isRecord(raw)) return `Preferenze dispositivo ${deviceId} non valide`
  const prefs: HomeViewDevicePrefs = {}
  if (raw.faceIds !== undefined) {
    const ids = stringList(raw.faceIds, MAX_FACES, (id) => faceIds.has(id) || removedFaceIds?.has(id) === true)
    if (!ids) return `Dispositivo ${deviceId}: quadranti attivi non validi (devono esistere, senza duplicati)`
    const remaining = ids.filter((id) => faceIds.has(id))
    if (remaining.length) prefs.faceIds = remaining
  }
  if (raw.startFaceId !== undefined && !(typeof raw.startFaceId === 'string' && removedFaceIds?.has(raw.startFaceId))) {
    const pool = prefs.faceIds ? new Set(prefs.faceIds) : faceIds
    if (typeof raw.startFaceId !== 'string' || !pool.has(raw.startFaceId)) {
      return `Dispositivo ${deviceId}: quadrante iniziale non valido`
    }
    prefs.startFaceId = raw.startFaceId
  }
  if (raw.appearance !== undefined) {
    if (!oneOf(raw.appearance, APPEARANCES)) return `Dispositivo ${deviceId}: aspetto widget non valido`
    prefs.appearance = raw.appearance
  }
  if (raw.tint !== undefined) {
    if (!oneOf(raw.tint, TINTS)) return `Dispositivo ${deviceId}: tinta non valida`
    prefs.tint = raw.tint
  }
  return prefs
}

function secondsInRange(value: unknown, [min, max]: readonly [number, number]): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

export function validateHomeView(input: unknown, options: ValidateHomeViewOptions = {}): HomeViewResult {
  if (!isRecord(input)) return fail('Home View non valida')

  if (!Array.isArray(input.favorites)) return fail('Preferiti mancanti o non validi')
  if (input.favorites.length > MAX_FAVORITES) return fail(`Al massimo ${MAX_FAVORITES} preferiti`)
  const favorites: HomeFavorite[] = []
  const favoriteIds = new Set<string>()
  for (const raw of input.favorites) {
    if (!isRecord(raw) || typeof raw.id !== 'string' || !isFavoriteId(raw.id) || !oneOf(raw.size, FAVORITE_SIZES)) {
      return fail('Preferito non valido: servono id (entità o group:<id>) e taglia S, M o L')
    }
    if (favoriteIds.has(raw.id)) return fail(`Preferito duplicato: ${raw.id}`)
    favoriteIds.add(raw.id)
    if (raw.areaId !== undefined && (typeof raw.areaId !== 'string' || !AREA_ID.test(raw.areaId))) {
      return fail(`Stanza del preferito non valida: ${raw.id}`)
    }
    favorites.push(typeof raw.areaId === 'string' ? { id: raw.id, size: raw.size, areaId: raw.areaId } : { id: raw.id, size: raw.size })
  }

  if (!Array.isArray(input.faces)) return fail('Quadranti mancanti o non validi')
  if (input.faces.length > MAX_FACES) return fail(`Al massimo ${MAX_FACES} quadranti`)
  const faces: FaceConfig[] = []
  const faceIds = new Set<string>()
  let modularCount = 0
  for (const [index, raw] of input.faces.entries()) {
    const parsed = parseFace(raw, index)
    if ('error' in parsed) return fail(parsed.error)
    const { face } = parsed
    if (faceIds.has(face.id)) return fail(`Quadrante duplicato: ${face.id}`)
    faceIds.add(face.id)
    if (face.kind === 'modular') modularCount += 1
    if (modularCount > 1) return fail('È ammesso un solo quadrante Modular per casa')
    if (face.slots?.some((slot) => !favoriteIds.has(slot))) {
      return fail(`Quadrante ${face.id}: gli slot devono essere tra i preferiti`)
    }
    faces.push(face)
  }

  const value: HomeViewConfig = { favorites, faces }

  if (input.sectionOrder !== undefined) {
    const sections = stringList(input.sectionOrder, MAX_SECTIONS, (id) => SECTION_ID.test(id))
    if (!sections) return fail('Ordine delle sezioni non valido')
    value.sectionOrder = sections
  }
  if (input.appearance !== undefined) {
    if (!oneOf(input.appearance, APPEARANCES)) return fail('Aspetto widget non valido')
    value.appearance = input.appearance
  }
  if (input.tint !== undefined) {
    if (!oneOf(input.tint, TINTS)) return fail('Tinta non valida')
    value.tint = input.tint
  }
  if (input.night !== undefined) {
    if (!oneOf(input.night, NIGHT_MODES)) return fail('Modalità notte non valida')
    value.night = input.night
  }
  if (input.nearSeconds !== undefined) {
    if (!secondsInRange(input.nearSeconds, NEAR_SECONDS_RANGE)) {
      return fail(`nearSeconds deve essere un intero tra ${NEAR_SECONDS_RANGE[0]} e ${NEAR_SECONDS_RANGE[1]}`)
    }
    value.nearSeconds = input.nearSeconds
  }
  if (input.returnToFaceSeconds !== undefined) {
    if (!secondsInRange(input.returnToFaceSeconds, RETURN_TO_FACE_SECONDS_RANGE)) {
      return fail(`returnToFaceSeconds deve essere un intero tra ${RETURN_TO_FACE_SECONDS_RANGE[0]} e ${RETURN_TO_FACE_SECONDS_RANGE[1]}`)
    }
    value.returnToFaceSeconds = input.returnToFaceSeconds
  }
  let prunedDevices: string[] = []
  if (input.devices !== undefined) {
    if (!isRecord(input.devices)) return fail('Preferenze dei dispositivi non valide')
    let ids = Object.keys(input.devices)
    if (ids.length > MAX_DEVICE_ENTRIES_INPUT) return fail(`Al massimo ${MAX_DEVICES} dispositivi`)
    if (ids.length > MAX_DEVICES && options.isKnownDevice) {
      const known = ids.filter((id) => options.isKnownDevice?.(id))
      prunedDevices = ids.filter((id) => !known.includes(id))
      ids = known
    }
    if (ids.length > MAX_DEVICES) return fail(`Al massimo ${MAX_DEVICES} dispositivi`)
    const devices: Record<string, HomeViewDevicePrefs> = Object.create(null)
    for (const deviceId of ids) {
      if (!DEVICE_ID_PATTERN.test(deviceId) || isPrototypeKey(deviceId)) return fail('Identificativo dispositivo non valido')
      const prefs = parseDevice((input.devices as Record<string, unknown>)[deviceId], faceIds, deviceId, options.removedFaceIds)
      if (typeof prefs === 'string') return fail(prefs)
      devices[deviceId] = prefs
    }
    value.devices = devices
  }
  return { ok: true, value, prunedDevices }
}

// ── Permessi del ruolo kiosk (ADR §2.3, decisione D2) ───────────────────────

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (isRecord(value)) {
    return `{${Object.keys(value).filter((key) => value[key] !== undefined).sort()
      .map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

export function homeViewEquals(a: unknown, b: unknown): boolean {
  return stable(a) === stable(b)
}

/**
 * Campi che il tablet può scrivere: `favorites`, `sectionOrder`, `faces` e la
 * propria voce `devices[deviceId]`. Tutto il resto (aspetto/tinta/notte globali,
 * soglie di presenza, voci degli altri schermi) è del solo admin: cambiano
 * l'esperienza di tutti gli schermi della casa, non solo di quello in mano.
 * Ritorna il messaggio di rifiuto, oppure `null` se la modifica è consentita.
 */
export function kioskViolation(
  current: HomeViewConfig | undefined,
  next: HomeViewConfig,
  deviceId: string | null,
  prunedDevices: readonly string[] = [],
): string | null {
  const nextFaceIds = new Set(next.faces.map((face) => face.id))
  const removed = new Set(current?.faces.filter((face) => !nextFaceIds.has(face.id)).map((face) => face.id))
  const strip = (view: HomeViewConfig | undefined) => {
    const { devices, ...withoutDevices } = view ?? { favorites: [], faces: [] }
    const rest: Record<string, unknown> = { ...withoutDevices }
    delete rest.favorites
    delete rest.sectionOrder
    delete rest.faces
    const others = Object.fromEntries(Object.entries(devices ?? {}).filter(([id]) => id !== deviceId && !prunedDevices.includes(id)).map(([id, prefs]) => {
      const remaining = prefs.faceIds?.filter((faceId) => !removed.has(faceId))
      return [id, { ...prefs, faceIds: remaining?.length ? remaining : undefined, startFaceId: prefs.startFaceId && removed.has(prefs.startFaceId) ? undefined : prefs.startFaceId }]
    }))
    return { rest, others }
  }
  const before = strip(current)
  const after = strip(next)
  if (!homeViewEquals(before.rest, after.rest)) {
    return 'Il tablet non può cambiare le impostazioni globali della Home View (aspetto, tinta, notte, soglie)'
  }
  if (!homeViewEquals(before.others, after.others)) {
    return 'Il tablet può modificare solo le preferenze del proprio schermo'
  }
  return null
}

/** Elenco dei campi cambiati, per l'audit (nomi, mai valori). */
export function changedHomeViewFields(current: HomeViewConfig | undefined, next: HomeViewConfig, deviceId: string | null): string[] {
  const fields: string[] = []
  if (!homeViewEquals(current?.favorites ?? [], next.favorites)) fields.push('favorites')
  if (!homeViewEquals(current?.sectionOrder, next.sectionOrder)) fields.push('sectionOrder')
  if (!homeViewEquals(current?.faces ?? [], next.faces)) fields.push('faces')
  if (deviceId && !homeViewEquals(
    current?.devices && Object.hasOwn(current.devices, deviceId) ? current.devices[deviceId] : undefined,
    next.devices && Object.hasOwn(next.devices, deviceId) ? next.devices[deviceId] : undefined,
  )) fields.push(`devices:${deviceId}`)
  return fields
}

/** deviceId dichiarato dal chiamante (header `X-MyHome-Device`), mai fidato oltre la propria voce. */
export function parseDeviceHeader(value: string | undefined | null): string | null {
  const id = value?.trim()
  return id && DEVICE_ID_PATTERN.test(id) && !isPrototypeKey(id) ? id : null
}
