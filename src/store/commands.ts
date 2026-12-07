import { create } from 'zustand'
import {
  ackCommand, beginCommand, expectedStatesFor, failCommand, observeEntity, tickCommand,
  type CommandRecord,
} from '../lib/commandState'
import { useEntityStore } from './entities'

/**
 * Store dei comandi in corso, per entità. Orchestra la logica pura di
 * `lib/commandState.ts`: osserva lo stato reale (useEntityStore) e un tick
 * leggero finché c'è almeno un record. Nessun timer a riposo.
 */
interface CommandsStore {
  records: Record<string, CommandRecord>
  begin: (entityId: string, key: string, service: string) => void
  ack: (entityId: string, key: string) => void
  fail: (entityId: string, key: string, error: string) => void
  clear: (entityId: string) => void
  /** Ricalcola con lo stato reale corrente (conferme + timeout + rientri a idle). */
  evaluate: (now?: number) => void
}

const TICK_MS = 500
let tickTimer: ReturnType<typeof setInterval> | null = null
let unsubscribeEntities: (() => void) | null = null
/** Registrato da api/ha-websocket: un comando scaduto riallinea alla sorgente. */
let onTimeout: (() => void) | null = null
export function setCommandTimeoutHandler(handler: (() => void) | null): void { onTimeout = handler }

export const useCommandStore = create<CommandsStore>((set, get) => ({
  records: {},
  begin: (entityId, key, service) => {
    const baseline = useEntityStore.getState().realEntities[entityId]
    set(s => ({ records: { ...s.records, [entityId]: beginCommand(Date.now(), key, expectedStatesFor(service), baseline) } }))
    ensureRunning()
  },
  ack: (entityId, key) => set(s => {
    const rec = s.records[entityId]
    if (!rec || rec.key !== key) return s
    const next = ackCommand(rec, Date.now())
    return next === rec ? s : { records: { ...s.records, [entityId]: next } }
  }),
  fail: (entityId, key, error) => set(s => {
    const rec = s.records[entityId]
    if (!rec || rec.key !== key || rec.phase !== 'sent') return s
    return { records: { ...s.records, [entityId]: failCommand(rec, Date.now(), error) } }
  }),
  clear: (entityId) => set(s => {
    if (!s.records[entityId]) return s
    const rest = { ...s.records }
    delete rest[entityId]
    return { records: rest }
  }),
  evaluate: (now = Date.now()) => {
    const { records } = get()
    // Solo stato REALE: l'entità in `entities` può essere ottimistica.
    const entities = useEntityStore.getState().realEntities
    let changed = false
    let timedOut = false
    const next: Record<string, CommandRecord> = {}
    for (const [id, rec] of Object.entries(records)) {
      const r = tickCommand(observeEntity(rec, entities[id], now), entities[id], now)
      if (r !== rec) changed = true
      if (r?.phase === 'failed' && rec.phase === 'sent') { timedOut = true; useEntityStore.getState().revertToReal(id) }
      if (r) next[id] = r
    }
    if (changed) set({ records: next })
    if (Object.keys(next).length === 0) stopRunning()
    if (timedOut) onTimeout?.()
  },
}))

function ensureRunning(): void {
  if (!unsubscribeEntities) {
    unsubscribeEntities = useEntityStore.subscribe((s, p) => {
      if (s.realEntities !== p.realEntities) useCommandStore.getState().evaluate()
    })
  }
  if (!tickTimer) tickTimer = setInterval(() => useCommandStore.getState().evaluate(), TICK_MS)
}

function stopRunning(): void {
  if (tickTimer) clearInterval(tickTimer)
  tickTimer = null
  unsubscribeEntities?.()
  unsubscribeEntities = null
}
