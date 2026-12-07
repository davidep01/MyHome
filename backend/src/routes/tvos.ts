import { Hono } from 'hono'
import { ensureKioskFleetLoaded } from '../lib/kiosk-fleet-store.js'
import { tvosStatus } from '../lib/tvos-status.js'

/**
 * App Apple TV (§ tvOS): stato aggregato per la regia e per Home Assistant.
 * Leggibile anche dal ruolo kiosk: non contiene segreti (versioni, orari,
 * conteggi), e il sensore REST di Home Assistant lo legge così com'è.
 */
export const tvosRouter = new Hono()

tvosRouter.get('/status', async (c) => {
  ensureKioskFleetLoaded()
  return c.json(await tvosStatus())
})
