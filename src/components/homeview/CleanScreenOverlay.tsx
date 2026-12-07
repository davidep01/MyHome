import { useEffect, useState } from 'react'
import { CLEAN_SCREEN_MS } from './controlCenterModel'

/**
 * «Pulisci schermo»: per 30 s i tocchi sono ignorati. Livello pieno e opaco
 * quanto basta per vedere il conto alla rovescia; si chiude da solo.
 */
export function CleanScreenOverlay({ until, onDone }: { until: number; onDone: () => void }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [])
  const remaining = Math.max(0, Math.ceil((until - now) / 1000))
  useEffect(() => { if (until - now <= 0) onDone() }, [until, now, onDone])
  return (
    <div className="hv-clean" role="status" aria-live="polite" onPointerDownCapture={(e) => { e.preventDefault(); e.stopPropagation() }}>
      <span className="hv-clean-count">{remaining}</span>
      <span className="hv-clean-text">Schermo bloccato per la pulizia</span>
      <span className="hv-clean-text">Si riattiva tra {remaining} s</span>
    </div>
  )
}

export { CLEAN_SCREEN_MS }
