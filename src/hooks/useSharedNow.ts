import { useSyncExternalStore } from 'react'

/**
 * Orologio condiviso a battito lento (30 s): un solo timer per tutta la home,
 * attivo solo finché c'è almeno un abbonato. Serve alle etichette relative
 * («Non raggiungibile da 3 h») senza un setInterval per card.
 */
export const SHARED_NOW_TICK_MS = 30_000

let now = Date.now()
let timer: ReturnType<typeof setInterval> | null = null
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (!timer) {
    now = Date.now()
    timer = setInterval(() => { now = Date.now(); listeners.forEach((l) => l()) }, SHARED_NOW_TICK_MS)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && timer) { clearInterval(timer); timer = null }
  }
}

export function useSharedNow(): number {
  return useSyncExternalStore(subscribe, () => now, () => now)
}

/** Solo test: numero di abbonati attivi. */
export function sharedNowSubscribers() { return listeners.size }
