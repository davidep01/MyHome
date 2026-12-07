import type { Context } from 'hono'
import { getConnInfo } from '@hono/node-server/conninfo'

/**
 * Limite ai tentativi con un codice di accesso, condiviso da `/api/auth/login`
 * e dalla lettura con `Authorization: Bearer` (sensori di Home Assistant):
 * 5 errori in 15 minuti per indirizzo, poi 429 fino alla fine della finestra.
 */
const WINDOW_MS = 15 * 60 * 1000
const MAX_FAILURES = 5
const failures = new Map<string, { count: number; resetAt: number }>()

/** Solo il peer TCP: un X-Forwarded-For non autenticato permetterebbe di cambiare identità a ogni tentativo. */
export function peerKey(c: Context): string {
  try {
    return getConnInfo(c).remote.address ?? 'local'
  } catch {
    return 'local'
  }
}

function state(key: string) {
  if (failures.size > 1_000) {
    const now = Date.now()
    for (const [candidate, entry] of failures) {
      if (entry.resetAt <= now || failures.size > 1_000) failures.delete(candidate)
    }
  }
  const current = failures.get(key)
  if (!current || current.resetAt <= Date.now()) {
    const fresh = { count: 0, resetAt: Date.now() + WINDOW_MS }
    failures.set(key, fresh)
    return fresh
  }
  return current
}

/**
 * Prenota un tentativo PRIMA di qualunque await, così richieste parallele non
 * leggono tutte lo stesso contatore. `retryAfter` (secondi) se il limite è già raggiunto.
 */
export function reserveAttempt(key: string): { allowed: true } | { allowed: false; retryAfter: number } {
  const entry = state(key)
  if (entry.count >= MAX_FAILURES) {
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((entry.resetAt - Date.now()) / 1000)) }
  }
  entry.count += 1
  return { allowed: true }
}

/** Codice corretto: si azzera il conto degli errori di quell'indirizzo. */
export function attemptSucceeded(key: string): void {
  failures.delete(key)
}

/** Solo per i test. */
export function resetLoginLimiter(): void {
  failures.clear()
}
