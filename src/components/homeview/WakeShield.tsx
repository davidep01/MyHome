import { createPortal } from 'react-dom'
import { wakeKiosk } from '../../lib/kioskWakePolicy'
import { handleShieldPointerDown } from './wakeShieldLogic'

/**
 * Livello trasparente montato in `far`, `dim` e `off` (ADR HomeView §1.2): il
 * primo tocco sveglia soltanto. Portale su `body` sopra anche i GlassSheet (z 50),
 * sotto nulla di interattivo che debba restare azionabile: Doorbell, allerte e
 * camera a schermo pieno forzano `near` (`forceWake`) e lo scudo sparisce.
 */
export function WakeShield({ active, onWake }: { active: boolean; onWake: () => void }) {
  if (!active) return null
  const shield = (
    <div
      className="hv-shield"
      aria-hidden="true"
      data-testid="wake-shield"
      onPointerDownCapture={(event) => handleShieldPointerDown(event, {
        wake: () => wakeKiosk('touch'),
        onWake,
        clickTarget: window,
      })}
    />
  )
  return typeof document === 'undefined' ? shield : createPortal(shield, document.body)
}
