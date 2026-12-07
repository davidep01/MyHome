import type { FaceConfig, FaceKind } from '../../api/backend'

/**
 * Quadranti — geometria e selezione, PURE (ADR HomeView §3–4). Nessuna geometria
 * propria: tutto si dispone sulla griglia bento esistente, `faceLayout` dice solo
 * quante colonne × righe occupa il contenuto del quadrante.
 */

/** Classe di superficie, decisa dalle dimensioni della superficie e non dal dispositivo. */
export type SizeClass = 'wide' | 'short' | 'tall'

/** Altezza sotto cui una superficie orizzontale è `short` (1024×600). */
export const SHORT_MAX_HEIGHT = 700
/** Larghezza minima di una superficie orizzontale `wide` (1280×800). */
export const WIDE_MIN_WIDTH = 1100

/**
 * - verticale (h > w) → `tall`;
 * - orizzontale con h < 700 → `short` (l'altezza decide le righe, anche se w ≥ 1100);
 * - orizzontale con h ≥ 700 → `wide` (w ≥ 1100, e per esplicito ripiego anche 1024×768);
 * - misure non valide → `wide`.
 */
export function sizeClass(width: number, height: number): SizeClass {
  if (!(width > 0) || !(height > 0)) return 'wide'
  if (height > width) return 'tall'
  if (height < SHORT_MAX_HEIGHT) return 'short'
  return 'wide'
}

export interface FaceGrid {
  cols: number
  rows: number
}

export const MAX_FACES = 8
export const HOME_MODULAR_MAX_CELLS = 6
export const MODULAR_MAX_WIDGETS = 4
export const CAMERA_FACE_MAX = 9

/**
 * Colonne × righe del contenuto di un quadrante (§3).
 * `n` conta gli elementi: tessere (homeModular, max 6), widget (modular), videocamere (homeCamera).
 */
export function faceLayout(cls: SizeClass, kind: FaceKind, n = 1): FaceGrid {
  switch (kind) {
    case 'homeModular':
      return cls === 'tall' ? { cols: 2, rows: 3 } : { cols: 3, rows: 2 }
    case 'modular':
      return { cols: 2, rows: 2 }
    case 'homeCamera': {
      const count = Math.min(CAMERA_FACE_MAX, Math.max(1, Math.floor(n) || 1))
      if (count === 1) return { cols: 1, rows: 1 }
      if (count <= 4) return { cols: 2, rows: 2 }
      if (count <= 6) return cls === 'tall' ? { cols: 2, rows: 3 } : { cols: 3, rows: 2 }
      return { cols: 3, rows: 3 }
    }
    default:
      return { cols: 1, rows: 1 }
  }
}

interface FacesSource {
  faces: FaceConfig[]
  devices?: Record<string, { faceIds?: string[]; startFaceId?: string }>
}

/**
 * Quadranti attivi su uno schermo: se `devices[deviceId].faceIds` esiste e ne
 * risolve almeno uno, quell'ordine e quel sottoinsieme; altrimenti i quadranti
 * globali. Mai più di {@link MAX_FACES}; id duplicati o sconosciuti scartati.
 */
export function activeFaces(config: FacesSource | undefined, deviceId?: string): FaceConfig[] {
  if (!config) return []
  const byId = new Map(config.faces.map((face) => [face.id, face]))
  const wanted = deviceId ? config.devices?.[deviceId]?.faceIds : undefined
  if (wanted && wanted.length > 0) {
    const seen = new Set<string>()
    const picked: FaceConfig[] = []
    for (const id of wanted) {
      const face = byId.get(id)
      if (face && !seen.has(id)) {
        seen.add(id)
        picked.push(face)
      }
    }
    if (picked.length > 0) return picked.slice(0, MAX_FACES)
  }
  return config.faces.slice(0, MAX_FACES)
}

/** Indice del quadrante iniziale fra `faces` (preferenza del dispositivo, altrimenti il primo). */
export function startFaceIndex(config: FacesSource | undefined, deviceId: string | undefined, faces: FaceConfig[]): number {
  const startId = deviceId ? config?.devices?.[deviceId]?.startFaceId : undefined
  const index = startId ? faces.findIndex((face) => face.id === startId) : -1
  return index >= 0 ? index : 0
}
