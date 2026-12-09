import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

// Fotografia dell'allowlist servizi HA × ruolo (routes/ha.ts). Il kiosk può
// aprire e disinserire per scelta di prodotto (LAN, login opzionale): se
// qualcuno allarga o stringe l'allowlist senza volerlo, questi test falliscono.
// Nessuna chiamata reale: HA è un fetch simulato su un URL fittizio.

const databasePath = join(tmpdir(), `myhome-ha-matrix-test-${process.pid}.json`)
const previous = {
  NODE_ENV: process.env.NODE_ENV,
  MYHOME_AUTH_MODE: process.env.MYHOME_AUTH_MODE,
  MYHOME_ADMIN_TOKEN: process.env.MYHOME_ADMIN_TOKEN,
  MYHOME_KIOSK_TOKEN: process.env.MYHOME_KIOSK_TOKEN,
  MYHOME_DB_PATH: process.env.MYHOME_DB_PATH,
  HA_URL: process.env.HA_URL,
  HA_TOKEN: process.env.HA_TOKEN,
}
const realFetch = globalThis.fetch

let request: (path: string, init?: RequestInit) => Response | Promise<Response>
let adminCookie = ''
let kioskCookie = ''
let haCalls: string[] = []

async function login(token: string): Promise<string> {
  const res = await request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  })
  expect(res.status).toBe(200)
  return res.headers.get('Set-Cookie')?.split(';')[0] ?? ''
}

async function call(cookie: string | null, domain: string, service: string, body: unknown, headers: Record<string, string> = {}) {
  const res = await request(`/api/ha/services/${domain}/${service}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: JSON.stringify(body),
  })
  return res.status
}

beforeAll(async () => {
  process.env.NODE_ENV = 'production'
  process.env.MYHOME_AUTH_MODE = 'required'
  process.env.MYHOME_ADMIN_TOKEN = 'admin-matrix-secret'
  process.env.MYHOME_KIOSK_TOKEN = 'kiosk-matrix-secret'
  process.env.MYHOME_DB_PATH = databasePath
  process.env.HA_URL = 'http://192.168.1.2:8123'
  process.env.HA_TOKEN = 'matrix-test-token'
  const { app } = await import('../app.js')
  request = (path, init) => app.request(path, init)
  adminCookie = await login('admin-matrix-secret')
  kioskCookie = await login('kiosk-matrix-secret')
  // Da qui in poi ogni fetch è verso "HA": risponde sempre 200 senza rete.
  globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
    haCalls.push(String(url))
    return Response.json([])
  }) as unknown as typeof fetch
})

afterAll(() => {
  globalThis.fetch = realFetch
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  rmSync(databasePath, { force: true })
})

const lock = { entity_id: 'lock.front_door' }
const alarm = { entity_id: 'alarm_control_panel.home' }
const cover = { entity_id: 'cover.garage' }
const update = { entity_id: 'update.simi' }
const scene = { entity_id: 'scene.evening' }
const dismiss = { notification_id: 'test-notification' }

describe.sequential('matrice servizi HA × ruolo', () => {
  // [dominio, servizio, payload, admin consentito, kiosk consentito]
  const matrix: [string, string, unknown, boolean, boolean][] = [
    ['lock', 'unlock', lock, true, true],
    ['lock', 'open', lock, true, true],
    ['alarm_control_panel', 'alarm_disarm', alarm, true, true],
    ['cover', 'open_cover', cover, true, true],
    ['update', 'install', update, true, false],
    ['persistent_notification', 'dismiss', dismiss, true, false],
    // Il resto di persistent_notification non è in allowlist per nessuno.
    ['persistent_notification', 'create', { message: 'x' }, false, false],
    ['persistent_notification', 'dismiss_all', {}, false, false],
    ['scene', 'turn_on', scene, true, true],
    // Aggiornare un'entità forza un polling sull'integrazione: solo la regia.
    ['homeassistant', 'update_entity', { entity_id: 'sensor.energy' }, true, false],
    ['homeassistant', 'turn_on', { entity_id: 'light.kitchen' }, true, true],
  ]

  for (const [domain, service, body, adminOk, kioskOk] of matrix) {
    it(`${domain}.${service}: admin ${adminOk ? 'sì' : 'no'}, kiosk ${kioskOk ? 'sì' : 'no'}`, async () => {
      haCalls = []
      const adminStatus = await call(adminCookie, domain, service, body)
      const kioskStatus = await call(kioskCookie, domain, service, body)
      expect(adminStatus).toBe(adminOk ? 200 : 403)
      expect(kioskStatus).toBe(kioskOk ? 200 : 403)
      // I rifiuti non devono mai raggiungere HA.
      expect(haCalls).toHaveLength((adminOk ? 1 : 0) + (kioskOk ? 1 : 0))
    })
  }

  it('senza sessione nessun servizio passa', async () => {
    haCalls = []
    expect(await call(null, 'lock', 'unlock', lock)).toBe(401)
    expect(haCalls).toHaveLength(0)
  })

  it('un X-MyHome-Client forgiato non dà il ruolo admin (né con sessione kiosk)', async () => {
    haCalls = []
    expect(await call(null, 'update', 'install', update, { 'X-MyHome-Client': 'desktop' })).toBe(401)
    expect(await call(kioskCookie, 'update', 'install', update, { 'X-MyHome-Client': 'desktop' })).toBe(403)
    expect(await call(kioskCookie, 'persistent_notification', 'dismiss', dismiss, { 'X-MyHome-Client': 'desktop' })).toBe(403)
    const config = await request('/api/config', { headers: { Cookie: kioskCookie, 'X-MyHome-Client': 'desktop' } })
    expect(config.status).toBe(403)
    expect(haCalls).toHaveLength(0)
  })
})
