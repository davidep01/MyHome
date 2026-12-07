import type { FaceConfig, HomeFavorite } from '../../../api/backend'
import type { SizeClass } from '../../../lib/homeView/faces'

/** Contratto di un quadrante: il registro (faceRegistry) mappa `kind` → componente. */
export interface FaceRenderProps {
  face: FaceConfig
  /** `near` = vicino, `far` = lontano/dim (ADR §5): le posizioni non cambiano. */
  density: 'near' | 'far'
  /** true in `dim`: al massimo un aggiornamento al minuto. */
  dim: boolean
  /** true solo per il quadrante in primo piano (i vicini sono montati ma non visibili). */
  active: boolean
  sizeClass: SizeClass
  /** Preferiti della Casa (taglia S/M/L per id). */
  favorites: readonly HomeFavorite[]
}
