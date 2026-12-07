import { describe, expect, it } from 'vitest'
import { shouldForceWake } from './forceWake'

describe('forceWake', () => {
  it('campanello, allerta critica e camera a schermo pieno forzano near', () => {
    expect(shouldForceWake({ criticalAlerts: 0, fullscreenCameraId: null, doorbellCameraId: null })).toBe(false)
    expect(shouldForceWake({ criticalAlerts: 1, fullscreenCameraId: null, doorbellCameraId: null })).toBe(true)
    expect(shouldForceWake({ criticalAlerts: 0, fullscreenCameraId: 'camera.a', doorbellCameraId: null })).toBe(true)
    expect(shouldForceWake({ criticalAlerts: 0, fullscreenCameraId: null, doorbellCameraId: 'camera.porta' })).toBe(true)
    expect(shouldForceWake({ criticalAlerts: 0, fullscreenCameraId: null, doorbellCameraId: '' })).toBe(true)
  })
})
