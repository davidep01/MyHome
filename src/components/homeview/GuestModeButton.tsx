import { useEffect, useRef, useState } from 'react'
import { useGuestModeControl } from '../../hooks/useGuestMode'

export function GuestModeButton() {
  const control = useGuestModeControl()
  const [holding, setHolding] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const suppressClick = useRef(false)
  const current = useRef(control)
  useEffect(() => { current.current = control }, [control])
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    setHolding(false)
  }
  const start = () => {
    suppressClick.current = control.active
    if (!control.active || !control.available || control.pending || timer.current) return
    setHolding(true)
    timer.current = setTimeout(() => {
      cancel()
      if (current.current.active) void current.current.setActive(false)
    }, 2_000)
  }
  if (!control.configured) return null
  return <div>
    <button type="button" className="hv-home-button w-full touch-none select-none" disabled={!control.available || control.pending} aria-pressed={control.active}
      onPointerDown={(e) => { if (e.isPrimary && e.button === 0) start() }}
      onPointerUp={cancel} onPointerCancel={cancel} onPointerLeave={cancel} onBlur={cancel}
      onKeyDown={(e) => { if (control.active && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); if (!e.repeat) start() } }}
      onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') { if (suppressClick.current) e.preventDefault(); cancel() } }}
      onClick={() => { if (suppressClick.current) { suppressClick.current = false; return }; if (!control.active) void control.setActive(true) }}>
      {control.pending ? 'Aggiornamento…' : !control.available ? 'Modalità ospiti non disponibile' : holding ? 'Continua a tenere premuto…' : control.active ? 'Ospiti attivi · tieni premuto 2 s per uscire' : 'Attiva modalità ospiti'}
    </button>
    {control.error && <p role="alert" className="text-[var(--ink-secondary)]">{control.error}</p>}
  </div>
}
