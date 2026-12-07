import type { DeviceOverride, FaceConfig, FavoriteSize, HomeFavorite, HomeViewConfig } from '../../api/backend'
import { isDashboardCardEntity } from '../entityVisibility'
import { HOME_MODULAR_MAX_CELLS } from './faces'

/**
 * Seme della Home View (ADR HomeView §2.4) — PURO. Trasforma ciò che il tablet
 * aveva imparato (ordine + taglie) nella prima configurazione dei preferiti, così
 * al primo avvio nulla cambia di posto. L'ordine appreso arriva già calcolato:
 * qui non si legge `localStorage` né si ricalcola il rank.
 */

export const SEED_CAMERA_LIMIT = 4

export interface SeedInput {
  /** Entità note (id), in un ordine qualsiasi: si filtrano con `isDashboardCardEntity`. */
  entityIds: readonly string[]
  /** Id dei gruppi (senza prefisso `group:`), se esistono. */
  groupIds?: readonly string[]
  deviceOverrides?: Record<string, DeviceOverride>
  /** Ordine appreso (id entità o `group:<id>`), dal più al meno rilevante. Gli id non elencati seguono in coda. */
  learnedOrder: readonly string[]
  /** Span bento attuale della tessera (1 = singola, 2 = doppia), se noto. */
  currentSpanOf?: (favoriteId: string) => number | undefined
  /** `screensaver.source` ha foto. */
  hasPhotos?: boolean
  /** Videocamere selezionate per la dashboard (`selectDashboardCameraIds`). */
  cameraIds?: readonly string[]
}

const OVERRIDE_SIZE: Record<NonNullable<DeviceOverride['cardSize']>, FavoriteSize> = { XS: 'S', S: 'S', M: 'M', L: 'L', XL: 'L' }

export function favoriteSizeFor(id: string, overrides: Record<string, DeviceOverride> | undefined, spanOf?: (id: string) => number | undefined): FavoriteSize {
  const fromOverride = overrides?.[id]?.cardSize
  if (fromOverride) return OVERRIDE_SIZE[fromOverride] ?? 'S'
  return (spanOf?.(id) ?? 1) >= 2 ? 'M' : 'S'
}

export function seedHomeView(input: SeedInput): HomeViewConfig {
  const { deviceOverrides } = input
  const candidates = new Set<string>([
    ...input.entityIds.filter((id) => isDashboardCardEntity(id, deviceOverrides)),
    ...(input.groupIds ?? []).map((id) => `group:${id}`),
  ])
  const ordered: string[] = []
  for (const id of input.learnedOrder) if (candidates.has(id) && !ordered.includes(id)) ordered.push(id)
  for (const id of candidates) if (!ordered.includes(id)) ordered.push(id)
  // `hero: 'always'` in testa, mantenendo l'ordine relativo.
  const always = ordered.filter((id) => deviceOverrides?.[id]?.hero === 'always')
  const rest = ordered.filter((id) => deviceOverrides?.[id]?.hero !== 'always')
  const favorites: HomeFavorite[] = [...always, ...rest].slice(0, 200).map((id) => ({
    id,
    size: favoriteSizeFor(id, deviceOverrides, input.currentSpanOf),
  }))

  const faces: FaceConfig[] = [
    { id: 'face-home', kind: 'homeModular', slots: favorites.slice(0, HOME_MODULAR_MAX_CELLS).map((f) => f.id) },
    { id: 'face-clock', kind: 'clock', style: 'digital' },
  ]
  if (input.hasPhotos) faces.push({ id: 'face-photos', kind: 'photos' })
  const cameraIds = (input.cameraIds ?? []).slice(0, SEED_CAMERA_LIMIT)
  if (cameraIds.length > 0) faces.push({ id: 'face-cameras', kind: 'homeCamera', cameraIds })
  faces.push({ id: 'face-weather', kind: 'weather' })
  return { favorites, faces }
}
