import type { FaceConfig } from '../../api/backend'
import { faceAriaLabel } from './faceLabels'
import { MAX_PAGE_DOTS } from './carouselMath'

/**
 * Indicatore di pagina (HIG page-controls.md: centrato in basso, punto pieno =
 * pagina corrente, non più di ~10). Ogni pallino è un pulsante con area di tocco
 * 44×44 e alternativa a tocco allo swipe orizzontale.
 */
export function PageDots({ faces, index, onSelect }: { faces: readonly FaceConfig[]; index: number; onSelect: (index: number) => void }) {
  const shown = faces.slice(0, MAX_PAGE_DOTS)
  if (shown.length < 2) return null
  return (
    <div role="group" aria-label="Pagine dei quadranti" className="hv-dots">
      {shown.map((face, i) => (
        <button
          key={face.id}
          type="button"
          className="hv-dot"
          aria-label={faceAriaLabel(face, i, faces.length)}
          aria-current={i === index ? 'true' : undefined}
          data-current={i === index ? 'true' : 'false'}
          onClick={() => onSelect(i)}
        />
      ))}
    </div>
  )
}
