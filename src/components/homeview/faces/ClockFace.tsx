import { useClock } from '../../../hooks/useClock'
import type { FaceRenderProps } from './types'

const TICKS = Array.from({ length: 12 }, (_, i) => i)

/**
 * Quadrante Orologio, digitale (ora grande + data) o analogico (SVG, lancette in
 * `transform: rotate`). Aggiorna solo al cambio di minuto: in `dim` va già bene.
 * Colori solo dai token: leggibile in Light e Dark, senza fondo nero.
 */
export function ClockFace({ face, density }: FaceRenderProps) {
  const { time, date, now } = useClock()
  const label = `Sono le ${time}, ${date}`
  if (face.style === 'analog') {
    const minutes = now.getMinutes()
    const hours = (now.getHours() % 12) + minutes / 60
    return (
      <div className="hv-face hv-face-clock" data-density={density} role="img" aria-label={label}>
        <svg className="hv-analog" viewBox="-100 -100 200 200" aria-hidden="true">
          <circle r="96" className="hv-analog-ring" />
          {TICKS.map((i) => <line key={i} x1="0" y1="-86" x2="0" y2={i % 3 === 0 ? '-74' : '-80'} className="hv-analog-tick" transform={`rotate(${i * 30})`} />)}
          <line x1="0" y1="6" x2="0" y2="-50" className="hv-analog-hour" transform={`rotate(${hours * 30})`} />
          <line x1="0" y1="8" x2="0" y2="-76" className="hv-analog-minute" transform={`rotate(${minutes * 6})`} />
          <circle r="4" className="hv-analog-pin" />
        </svg>
        <span className="hv-clock-date">{date}</span>
      </div>
    )
  }
  return (
    <div className="hv-face hv-face-clock" data-density={density} role="img" aria-label={label}>
      <span className="hv-clock-time">{time}</span>
      <span className="hv-clock-date">{date}</span>
    </div>
  )
}
