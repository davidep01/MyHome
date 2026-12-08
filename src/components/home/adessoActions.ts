import { SAFETY_MORE_KEY, type AdessoItem } from '../../lib/homeView/adesso'
import { useHomeViewStore } from '../../store/homeView'
import { useUIStore } from '../../store/ui'

/** Tocco su una voce di «Adesso»: apre il dettaglio, mai un comando. */
export function openAdessoItem(item: Pick<AdessoItem, 'key' | 'entityId'>): void {
  if (item.entityId) { useUIStore.getState().setSelectedEntity(item.entityId); return }
  // Voce riassuntiva («Altri N avvisi»): gli avvisi stanno tutti nel Centro di controllo.
  if (item.key !== SAFETY_MORE_KEY) return
  useUIStore.getState().setSelectedEntity(null)
  useHomeViewStore.getState().setControlOpen(true)
}
