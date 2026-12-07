import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HassEntity } from 'home-assistant-js-websocket'
import { useEntityStore } from './entities'
import { useCommandStore } from './commands'
import { callService, resyncFromSource, connectHAStream, disconnectHAStream } from '../api/ha-websocket'
import { ApiError, haApi } from '../api/backend'
import { performEntityAction, isCommandBusy } from '../lib/entityActions'

const mk = (id: string, state: string, updated: string): HassEntity => ({
  entity_id: id, state, attributes: {}, context: { id: '', parent_id: null, user_id: null },
  last_changed: updated, last_updated: updated,
})
const phase = (id: string) => useCommandStore.getState().records[id]?.phase ?? 'idle'

beforeEach(() => {
  vi.useFakeTimers()
  useCommandStore.setState({ records: {} })
  useEntityStore.setState({ entities: { 'light.a': mk('light.a', 'off', 't0') }, connected: true, sourceGeneration: null })
})
afterEach(() => { disconnectHAStream(); vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals() })

describe('pipeline comandi', () => {
  it('doppio tocco con risposta lenta = una sola fetch; inviato → ricevuto → confermato → idle', async () => {
    let release!: () => void
    const spy = vi.spyOn(haApi, 'service').mockImplementation(() => new Promise(res => { release = () => res([]) }))
    const data = { entity_id: 'light.a' }
    const p1 = callService('light', 'turn_on', data)
    const p2 = callService('light', 'turn_on', { ...data })
    expect(spy).toHaveBeenCalledTimes(1)
    expect(phase('light.a')).toBe('sent')
    expect(useCommandStore.getState().records['light.a'].acked).toBe(false)
    release(); await Promise.all([p1, p2])
    expect(useCommandStore.getState().records['light.a'].acked).toBe(true)
    useEntityStore.getState().applyEntityDelta([mk('light.a', 'on', 't1')], [])
    expect(phase('light.a')).toBe('confirmed')
    await vi.advanceTimersByTimeAsync(2000)
    expect(phase('light.a')).toBe('idle')
    spy.mockResolvedValue([])
    await callService('light', 'turn_on', data)
    expect(spy).toHaveBeenCalledTimes(2) // finito il volo, una nuova richiesta può partire
  })

  it('toggle opposto durante il volo: respinto (CommandBusyError), una sola richiesta', async () => {
    let release!: () => void
    const spy = vi.spyOn(haApi, 'service').mockImplementation(() => new Promise(res => { release = () => res([]) }))
    const first = performEntityAction('light.a', () => {}, () => callService('light', 'turn_on', { entity_id: 'light.a' }))
    const second = performEntityAction('light.a', () => {}, () => callService('light', 'turn_off', { entity_id: 'light.a' }))
    await expect(second).rejects.toSatisfy(isCommandBusy)
    release(); await first
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('errore HTTP: failed con messaggio, poi idle', async () => {
    vi.spyOn(haApi, 'service').mockRejectedValue(new ApiError('Servizio non consentito', 403))
    await expect(callService('light', 'turn_on', { entity_id: 'light.a' })).rejects.toThrow()
    expect(useCommandStore.getState().records['light.a']).toMatchObject({ phase: 'failed', error: 'Servizio non consentito' })
    vi.advanceTimersByTime(7000)
    useCommandStore.getState().evaluate()
    expect(phase('light.a')).toBe('idle')
  })

  it('10 s senza conferma: failed «Nessuna risposta» e resync che annulla l ottimismo', async () => {
    vi.spyOn(haApi, 'service').mockResolvedValue([])
    vi.spyOn(haApi, 'states').mockResolvedValue([mk('light.a', 'off', 't0')])
    // il handler di timeout è registrato da connectHA*; lo attiviamo senza EventSource
    await connectHAStream()
    useEntityStore.getState().setOptimisticState('light.a', 'on')
    await callService('light', 'turn_on', { entity_id: 'light.a' })
    await vi.advanceTimersByTimeAsync(10_600)
    expect(useCommandStore.getState().records['light.a']).toMatchObject({ phase: 'failed', error: 'Nessuna risposta dal dispositivo' })
    expect(useEntityStore.getState().entities['light.a'].state).toBe('off')
  })
})

describe('regressione: ottimismo mai scambiato per conferma', () => {
  it('200 senza cambio di stato (poll): failed + rollback allo stato reale', async () => {
    vi.spyOn(haApi, 'service').mockResolvedValue([])
    vi.spyOn(haApi, 'states').mockResolvedValue([mk('light.a', 'on', 't0')])
    await connectHAStream()
    await callService('light', 'turn_off', { entity_id: 'light.a' }).catch(() => {})
    useEntityStore.getState().setOptimisticState('light.a', 'off')
    await vi.advanceTimersByTimeAsync(10_600)
    expect(useCommandStore.getState().records['light.a']).toMatchObject({ phase: 'failed', error: 'Nessuna risposta dal dispositivo' })
    expect(useEntityStore.getState().entities['light.a'].state).toBe('on')
  })

  it('errore 500: messaggio umano, non «Errore 500»', async () => {
    vi.spyOn(haApi, 'service').mockRejectedValue(new ApiError('Errore 500', 500))
    await expect(callService('light', 'turn_on', { entity_id: 'light.a' })).rejects.toThrow()
    expect(useCommandStore.getState().records['light.a'].error).toBe('Home Assistant non risponde')
  })
})

describe('riallineo', () => {
  it('resync sostituisce lo stato e rimuove entità sparite', async () => {
    const states = vi.spyOn(haApi, 'states').mockResolvedValue([])
    await connectHAStream() // riapre il flag manuallyClosed (poll)
    useEntityStore.setState({ entities: { 'light.a': mk('light.a', 'on', 'old'), 'light.gone': mk('light.gone', 'on', 'old') } })
    states.mockResolvedValue([mk('light.a', 'off', 'new')])
    await resyncFromSource(true)
    const e = useEntityStore.getState().entities
    expect(e['light.a'].state).toBe('off')
    expect(e['light.gone']).toBeUndefined()
  })

  it('resync mantiene l ottimismo di un comando ancora in attesa', async () => {
    const states = vi.spyOn(haApi, 'states').mockResolvedValue([])
    await connectHAStream()
    useEntityStore.setState({ entities: { 'light.a': mk('light.a', 'off', 't0') } })
    vi.spyOn(haApi, 'service').mockImplementation(() => new Promise(() => {}))
    void callService('light', 'turn_on', { entity_id: 'light.a' })
    useEntityStore.getState().setOptimisticState('light.a', 'on')
    states.mockResolvedValue([mk('light.a', 'off', 't0')])
    await resyncFromSource(true)
    expect(useEntityStore.getState().entities['light.a'].state).toBe('on')
  })

  it('visibilitychange → visible forza lo snapshot', async () => {
    vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }))
    const states = vi.spyOn(haApi, 'states').mockResolvedValue([mk('light.a', 'off', 'zz')])
    await connectHAStream() // senza EventSource → poll, installa i listener di risveglio
    const before = states.mock.calls.length
    await vi.advanceTimersByTimeAsync(1500)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(states.mock.calls.length).toBeGreaterThan(before)
  })
})
