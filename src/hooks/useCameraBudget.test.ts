import { describe, expect, it } from 'vitest'
import { allocateLiveSlots, cameraBudget, cameraLiveCapability } from '../lib/cameraFeed'
import { withVisibility } from './useCameraBudget'

describe('visibilità e budget', () => {
  it('withVisibility restituisce lo stesso insieme se non cambia nulla', () => {
    const base = new Set(['camera.a'])
    expect(withVisibility(base, 'camera.a', true)).toBe(base)
    expect(withVisibility(base, 'camera.b', false)).toBe(base)
    expect([...withVisibility(base, 'camera.b', true)]).toEqual(['camera.a', 'camera.b'])
    expect([...withVisibility(base, 'camera.a', false)]).toEqual([])
  })

  it('una camera fuori vista non toglie lo slot live a una visibile', () => {
    const capability = cameraLiveCapability('tablet', { entityId: 'camera.x', supportedFeatures: 2, streamTypes: ['hls'] })
    const all = ['camera.1', 'camera.2', 'camera.3', 'camera.4']
    const visible = new Set(['camera.3', 'camera.4'])
    const candidates = all.map((entityId) => ({ entityId, visible: visible.has(entityId), capability }))
    expect(allocateLiveSlots(candidates, 'grid', cameraBudget('tablet'))).toEqual(['camera.3', 'camera.4'])
  })
})
