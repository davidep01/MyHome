import { useEffect, useRef, useState } from 'react'
import { useGuestCommandConfirmation } from '../../hooks/useGuestCommandConfirmation'

/** Hold universale per i comandi sensibili; ospiti aggiunge la conferma. */
export function GuestSensitiveButton({ label, onAction, disabled = false, holdMs = 900, className = '' }: {
  label: string
  onAction: () => void
  disabled?: boolean
  holdMs?: number
  className?: string
}) {
  const { confirm, confirmation } = useGuestCommandConfirmation()
  const [holding, setHolding] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latest = useRef({ onAction, disabled, confirm })
  useEffect(() => { latest.current = { onAction, disabled, confirm } }, [onAction, disabled, confirm])
  const cancel = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; setHolding(false) }
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const start = () => {
    if (disabled || timer.current) return
    setHolding(true)
    timer.current = setTimeout(() => {
      timer.current = null
      setHolding(false)
      if (!latest.current.disabled) latest.current.confirm(() => { if (!latest.current.disabled) latest.current.onAction() }, label)
    }, holdMs)
  }
  return <>
    {confirmation}
    <button type="button" disabled={disabled} aria-label={`Tieni premuto: ${label}`}
      className={`min-h-11 touch-none select-none rounded-full bg-[var(--fill-subtle)] px-4 py-3 text-sm font-semibold text-[var(--ink)] disabled:opacity-40 ${holding ? 'opacity-70' : ''} ${className}`}
      onPointerDown={(event) => { if (event.isPrimary && event.button === 0) start() }}
      onPointerUp={cancel} onPointerLeave={cancel} onPointerCancel={cancel} onBlur={cancel}
      onKeyDown={(event) => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); if (!event.repeat) start() } }}
      onKeyUp={(event) => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); cancel() } }}>
      {holding ? 'Continua a tenere premuto…' : `Tieni premuto · ${label}`}
    </button>
  </>
}
