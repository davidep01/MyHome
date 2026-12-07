import { describe, expect, it } from 'vitest'
import { staleSinceMs, updatedAtLabel } from './staleData'

describe('dato non aggiornato', () => {
  const t = new Date(2026, 11, 7, 8, 12).getTime()
  it('con la connessione sana non c’è mai staleness', () => {
    expect(staleSinceMs({ connected: true, hydrated: true, lastSyncAt: t - 3_600_000 })).toBeNull()
  })
  it('prima del primo snapshot non si mostra nulla', () => {
    expect(staleSinceMs({ connected: false, hydrated: false, lastSyncAt: null })).toBeNull()
  })
  it('stream caduto dopo aver ricevuto dati → ora dell’ultimo aggiornamento', () => {
    const since = staleSinceMs({ connected: false, hydrated: true, lastSyncAt: t })
    expect(since).toBe(t)
    expect(updatedAtLabel(since!)).toBe('Aggiornato alle 08:12')
  })
})
