import { AlertTriangle, Check, LoaderCircle } from 'lucide-react'
import type { ElementType } from 'react'
import { useCommandState } from '../../../hooks/useCommandState'
import { useCommandStore } from '../../../store/commands'
import type { CommandPhase } from '../../../lib/commandState'

/**
 * Stato di un comando come lo vede la card: fase del contratto
 * `useCommandState` + `acked` (il backend ha risposto 2xx = «ricevuto»).
 */
export interface CardCommandState {
  phase: CommandPhase
  acked: boolean
  error?: string
}

export function useCardCommand(entityId: string | undefined): CardCommandState {
  const view = useCommandState(entityId)
  const acked = useCommandStore((s) => Boolean(entityId && s.records[entityId]?.acked))
  return { phase: view.phase, acked, ...(view.error ? { error: view.error } : {}) }
}

/**
 * Presentazione della riga di stato durante un comando. «Spenta», «Non
 * disponibile» e «Comando in corso» si distinguono per TESTO + GLIFO, mai solo
 * per colore:
 *   sent      → «Invio…» / «Ricevuto…» + glifo di attività
 *   confirmed → stato reale + spunta (breve)
 *   failed    → messaggio esplicito + triangolo, colore di pericolo
 * `null` = nessun comando: la card mostra lo stato reale com'è.
 * `text` assente = usa lo stato reale (conferma).
 */
export interface CommandPresentation {
  text?: string
  Icon: ElementType
  color?: string
  /** Annuncio per lo screen reader (role=status). */
  announce: string
}

export function commandPresentation(cmd: CardCommandState, localError?: string | null): CommandPresentation | null {
  if (localError) return { text: localError, Icon: AlertTriangle, color: 'var(--danger-red)', announce: localError }
  switch (cmd.phase) {
    case 'sent': {
      const text = cmd.acked ? 'Ricevuto…' : 'Invio…'
      return { text, Icon: LoaderCircle, announce: cmd.acked ? 'Comando ricevuto' : 'Invio del comando' }
    }
    case 'confirmed':
      return { Icon: Check, announce: 'Comando eseguito' }
    case 'failed': {
      const text = cmd.error ?? 'Comando non riuscito'
      return { text, Icon: AlertTriangle, color: 'var(--danger-red)', announce: text }
    }
    default:
      return null
  }
}
