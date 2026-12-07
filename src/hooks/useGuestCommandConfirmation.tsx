import { useRef, useState } from 'react'
import { useGuestMode } from './useGuestMode'
import { GuestConfirmAction } from '../components/controls/GuestConfirmAction'

/** Invocare dopo l'hold, prima dell'aggiornamento ottimistico e della richiesta HA. */
export function useGuestCommandConfirmation() {
  const guest = useGuestMode()
  const pending = useRef<(() => void) | null>(null)
  const [label, setLabel] = useState<string | null>(null)
  const cancel = () => { pending.current = null; setLabel(null) }
  const confirm = (action: () => void, description: string) => {
    if (!guest) { action(); return }
    pending.current = action
    setLabel(description)
  }
  const accept = () => {
    const action = pending.current
    cancel()
    action?.()
  }
  return { confirm, confirmation: label === null ? null : <GuestConfirmAction label={label} onConfirm={accept} onCancel={cancel} /> }
}
