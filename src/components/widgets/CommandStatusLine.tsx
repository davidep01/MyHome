import { cn } from '../../lib/utils'
import { commandPresentation, useCardCommand } from './utils/commandStatus'

/**
 * Riga di esito del comando per i pannelli di dettaglio: «Invio…» →
 * «Ricevuto…» → «Eseguito» (spunta) | errore esplicito (triangolo). Testo +
 * glifo, mai solo colore. La regione `role="status"` esiste sempre, così lo
 * screen reader annuncia ogni passaggio.
 */
export function CommandStatusLine({ entityId, pending = false, localError, className }: {
  entityId: string
  /** Comando partito da questo pannello ma non ancora registrato nello store. */
  pending?: boolean
  /** Errore prima dell'invio (es. «Dispositivo non disponibile»). */
  localError?: string | null
  className?: string
}) {
  const cmd = useCardCommand(entityId)
  const effective = pending && cmd.phase === 'idle' ? { ...cmd, phase: 'sent' as const } : cmd
  const view = commandPresentation(effective, effective.phase === 'idle' || effective.phase === 'confirmed' ? localError : null)
  const text = view ? view.text ?? 'Eseguito' : ''
  return (
    <p
      role="status"
      className={cn('flex min-h-6 items-center gap-1.5 px-1 text-[15px] font-normal', !view && 'sr-only', className)}
      style={{ color: view?.color ?? 'var(--ink-secondary)' }}
    >
      {view && <view.Icon size={16} className="shrink-0" aria-hidden="true" />}
      <span className="min-w-0 truncate">{text}</span>
    </p>
  )
}
