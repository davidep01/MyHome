import { useEntityStore } from '../../../store/entities'

/**
 * Dato non aggiornato = lo stream di Home Assistant è caduto DOPO aver
 * ricevuto almeno uno stato. Mai staleness inventata per i sensori quando la
 * connessione è sana: HA aggiorna `last_updated` solo al cambio di valore, e un
 * valore fermo può essere vero. Restituisce l'istante dell'ultimo dato ricevuto.
 */
export function staleSinceMs(state: { connected: boolean; hydrated: boolean; lastSyncAt: number | null }): number | null {
  if (state.connected || !state.hydrated || state.lastSyncAt === null) return null
  return state.lastSyncAt
}

/** «Aggiornato alle 08:12» (ora locale, 24 h). */
export function updatedAtLabel(ms: number): string {
  const d = new Date(ms)
  return `Aggiornato alle ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Etichetta del dato non aggiornato, o null con la connessione sana. */
export function useStaleLabel(): string | null {
  const since = useEntityStore((s) => staleSinceMs(s))
  return since === null ? null : updatedAtLabel(since)
}
