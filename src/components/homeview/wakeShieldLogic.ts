/**
 * Logica del WakeShield, separata dal componente: il tocco che sveglia il kiosk
 * NON deve mai azionare la tessera sotto il dito (ADR HomeView §1.2).
 */

/** Intercetta (una sola volta) il primo `click` in fase capture: è il «fantasma» del tocco che ha svegliato. */
export function suppressNextClick(target: EventTarget, ttlMs = 700): () => void {
  let active = true
  const handler = (event: Event) => {
    if (!active) return
    event.preventDefault()
    event.stopPropagation()
    cleanup()
  }
  const timer = setTimeout(() => cleanup(), ttlMs)
  function cleanup() {
    if (!active) return
    active = false
    clearTimeout(timer)
    target.removeEventListener('click', handler, true)
  }
  target.addEventListener('click', handler, true)
  return cleanup
}

export interface ShieldDeps {
  /** `wakeKiosk('touch')`: la policy di risveglio resta unica. */
  wake: () => unknown
  /** Registra il tocco nella macchina a stati: lo scudo si toglie. */
  onWake: () => void
  clickTarget: EventTarget
}

export function handleShieldPointerDown(event: { preventDefault(): void; stopPropagation(): void }, deps: ShieldDeps): void {
  event.preventDefault()
  // Non arriva né alle tessere né all'ascoltatore globale di presenza: lo registra `onWake`.
  event.stopPropagation()
  deps.wake()
  suppressNextClick(deps.clickTarget)
  deps.onWake()
}
