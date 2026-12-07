import { useState } from 'react'
import { lightTurnOffCalls } from '../lib/domainTypes'
import { performGroupAction } from '../lib/entityActions'
import { useEntityStore } from '../store/entities'
import { useHomeSummary } from './useHomeSummary'
import { useHAService } from './useHAService'
import { useHaptic } from './useHaptic'

/**
 * «Spegni tutte le luci»: azione di gruppo ottimistica con rollback, che conta
 * anche i relè classificati luce (`lightTurnOffCalls`, servizio per dominio).
 * Estratta da QuickStats: la usano il riepilogo della Casa e il Centro di controllo.
 */
export function useAllLightsOff() {
  const { lightsOn, lightIds } = useHomeSummary()
  const { call } = useHAService()
  const { medium } = useHaptic()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)

  const run = () => {
    if (pending) return
    const store = useEntityStore.getState()
    const ids = lightIds.filter((id) => store.entities[id]?.state === 'on')
    if (!ids.length) return
    const originals = new Map(ids.map((id) => [id, store.entities[id]]))
    setPending(true)
    setError(false)
    void performGroupAction(
      ids,
      () => { medium(); ids.forEach((id) => store.setOptimisticState(id, 'off')) },
      () => Promise.all(lightTurnOffCalls(ids).map((g) => call(g.domain, 'turn_off', { entity_id: g.entityIds }))),
      (id) => { const e = originals.get(id); if (e) store.setOptimisticState(id, e.state, e.attributes) },
    )
      .catch(() => setError(true))
      .finally(() => setPending(false))
  }

  return { lightsOn, run, pending, error }
}
