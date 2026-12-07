import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HassEntity } from 'home-assistant-js-websocket'
import { callService, setServiceSandbox } from './ha-websocket'
import { haApi } from './backend'
import { useEntityStore } from '../store/entities'
import { useCommandStore } from '../store/commands'

const entity = (entity_id: string): HassEntity => ({
  entity_id, state: 'off', attributes: {}, last_changed: '', last_updated: '',
  context: { id: 'x', parent_id: null, user_id: null },
})

afterEach(() => {
  setServiceSandbox(null)
  useEntityStore.getState().setEntities({})
  vi.restoreAllMocks()
})

describe('sandbox dei comandi del laboratorio', () => {
  it('risolve in locale i comandi sulle entità simulate, senza backend', async () => {
    const backend = vi.spyOn(haApi, 'service').mockResolvedValue(undefined as never)
    const sandbox = vi.fn().mockResolvedValue(undefined)
    setServiceSandbox(sandbox)
    useEntityStore.getState().setEntities({ 'light.simi_lab_a': entity('light.simi_lab_a') })
    await callService('light', 'turn_on', { entity_id: 'light.simi_lab_a' })
    expect(sandbox).toHaveBeenCalledWith('light', 'turn_on', { entity_id: 'light.simi_lab_a' })
    expect(backend).not.toHaveBeenCalled()
  })

  it('rifiuta un comando che mescola entità reali e simulate, senza toccare le tessere reali', async () => {
    const backend = vi.spyOn(haApi, 'service').mockResolvedValue(undefined as never)
    const sandbox = vi.fn().mockResolvedValue(undefined)
    setServiceSandbox(sandbox)
    useEntityStore.getState().setEntities({
      'light.simi_lab_b': entity('light.simi_lab_b'),
      'light.cucina_reale': entity('light.cucina_reale'),
    })
    await expect(callService('light', 'turn_off', { entity_id: ['light.simi_lab_b', 'light.cucina_reale'] })).rejects.toThrow()
    expect(sandbox).not.toHaveBeenCalled()
    expect(backend).not.toHaveBeenCalled()
    expect(useCommandStore.getState().records['light.cucina_reale']).toBeUndefined()
  })

  it('senza laboratorio attivo un comando simulato fallisce e non raggiunge il backend', async () => {
    const backend = vi.spyOn(haApi, 'service').mockResolvedValue(undefined as never)
    await expect(callService('switch', 'toggle', { entity_id: 'switch.simi_lab_c' })).rejects.toThrow()
    expect(backend).not.toHaveBeenCalled()
  })
})
