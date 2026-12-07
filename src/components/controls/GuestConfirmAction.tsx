import { useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useModalFocus } from '../../hooks/useModalFocus'

/** Conferma dopo la pressione prolungata, sopra anche al campanello. */
export function GuestConfirmAction({ label, onConfirm, onCancel }: {
  label: string
  onConfirm: () => void
  onCancel: () => void
}) {
  const panel = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const titleId = useId()
  useModalFocus(true, panel, onCancel, 120, root)
  const dialog = <div ref={root} className="fixed inset-0 z-[120] flex items-center justify-center bg-[var(--fill-muted)] p-4" onClick={(event) => { event.stopPropagation(); onCancel() }}>
    <div ref={panel} role="alertdialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
      className="glass glass-border w-full max-w-sm rounded-[var(--radius-card)] p-5 text-[var(--ink)]" onClick={(event) => event.stopPropagation()}>
      <h2 id={titleId} className="text-[17px] font-semibold">Confermi: {label}?</h2>
      <p className="mt-2 text-sm text-[var(--ink-secondary)]">Modalità ospiti attiva.</p>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <button type="button" className="min-h-11 rounded-full bg-[var(--fill-subtle)] px-4 font-semibold" onClick={onCancel}>Annulla</button>
        <button type="button" className="min-h-11 rounded-full bg-[var(--action-blue)] px-4 font-semibold text-[var(--on-accent)]" onClick={onConfirm}>Conferma</button>
      </div>
    </div>
  </div>
  return typeof document === 'undefined' ? dialog : createPortal(dialog, document.body)
}
