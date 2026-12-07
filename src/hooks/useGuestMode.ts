import { useState } from 'react'
import { callService } from '../api/ha-websocket'
import { useEntityStore } from '../store/entities'
import { performEntityAction } from '../lib/entityActions'
import { isGuestModeActive } from '../lib/guestMode'
import { useTabletLayout } from './useTabletLayout'

/** Unica fonte di verità: l'input_boolean HA condiviso con tutti i client. */
export function useGuestMode(): boolean {
  const entityId = useTabletLayout().data?.kiosk?.guestModeEntityId
  return useEntityStore((state) => isGuestModeActive(entityId, state.entities))
}

/** Il chiamante richiede una pressione di 2 s prima di disattivarla (ADR D1). */
export function useGuestModeControl() {
  const entityId = useTabletLayout().data?.kiosk?.guestModeEntityId ?? ''
  const entity = useEntityStore((state) => state.entities[entityId])
  const connected = useEntityStore((state) => state.connected)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const active = entity?.state === 'on'
  const available = connected && Boolean(entity) && ['on', 'off'].includes(entity?.state ?? '')
  const setActive = async (value: boolean): Promise<void> => {
    if (!available || pending || value === active) return
    setPending(true)
    setError(null)
    const previous = useEntityStore.getState().entities[entityId]
    try {
      await performEntityAction(entityId,
        () => useEntityStore.getState().setOptimisticState(entityId, value ? 'on' : 'off'),
        () => callService('input_boolean', value ? 'turn_on' : 'turn_off', { entity_id: entityId }),
        () => { if (previous) useEntityStore.getState().patchEntity(entityId, previous) },
      )
    } catch {
      setError('Modalità ospiti non aggiornata. Riprova.')
    } finally { setPending(false) }
  }
  return { configured: Boolean(entityId), active, available, pending, error, setActive }
}
