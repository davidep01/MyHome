import { useCommandStore } from '../store/commands'
import { IDLE_VIEW, toView, type CommandView } from '../lib/commandState'

/**
 * CONTRATTO per le card (rendering a cura del Design system).
 *
 *   const { phase, since, error } = useCommandState(entityId)
 *
 * - `idle`      nessun comando recente: mostra lo stato reale dell'entità.
 * - `sent`      richiesta partita (e ricevuta dal backend se 2xx): «Comando in corso».
 *               L'UI ottimistica è già aggiornata; la conferma non è ancora arrivata.
 * - `confirmed` lo stato reale da Home Assistant coincide: rientra a `idle` dopo ~1,5 s.
 * - `failed`    errore HTTP o 10 s senza conferma (`error`, es. «Nessuna risposta dal
 *               dispositivo»); il rollback è già stato fatto. Rientra a `idle` dopo ~6 s.
 *
 * Distinzioni da mantenere nell'UI: «Spenta» (entity.state off), «Non disponibile»
 * (unavailable/unknown) e «Comando in corso» (`phase === 'sent'`) sono tre cose diverse.
 * Il riferimento è stabile finché la fase non cambia (nessun re-render inutile).
 */
export function useCommandState(entityId: string | undefined): CommandView {
  return useCommandStore(s => {
    const rec = entityId ? s.records[entityId] : undefined
    return rec ? cachedView(rec) : IDLE_VIEW
  })
}

const cache = new WeakMap<object, CommandView>()
function cachedView(rec: Parameters<typeof toView>[0] & object): CommandView {
  let v = cache.get(rec)
  if (!v) { v = toView(rec); cache.set(rec, v) }
  return v
}
