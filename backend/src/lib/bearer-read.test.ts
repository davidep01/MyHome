import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Hono } from 'hono'
import { authenticateRequest, authRole } from './security.js'
import { resetLoginLimiter } from './login-limiter.js'

const KEYS = ['MYHOME_AUTH_MODE', 'MYHOME_ADMIN_TOKEN', 'MYHOME_ACCESS_TOKEN', 'MYHOME_KIOSK_TOKEN'] as const
const original = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]))
const KIOSK = 'kiosk-code-123456'
const ADMIN = 'admin-code-123456'

function app() {
  const a = new Hono()
  a.use('/api/*', authenticateRequest)
  a.get('/api/tvos/status', (c) => c.json({ role: authRole(c.req.raw) }))
  a.post('/api/tvos/status', (c) => c.json({ role: authRole(c.req.raw) }))
  a.get('/api/config', (c) => c.json({ role: authRole(c.req.raw) }))
  return a
}

const bearer = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } })

beforeEach(() => {
  process.env.MYHOME_AUTH_MODE = 'required'
  process.env.MYHOME_ADMIN_TOKEN = ADMIN
  process.env.MYHOME_KIOSK_TOKEN = KIOSK
  delete process.env.MYHOME_ACCESS_TOKEN
  resetLoginLimiter()
})

afterEach(() => {
  for (const key of KEYS) {
    const value = original[key]
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  resetLoginLimiter()
})

describe.sequential('lettura con Authorization: Bearer (sensori Home Assistant)', () => {
  it('legge lo stato tvOS con il codice kiosk', async () => {
    const res = await app().request('/api/tvos/status', bearer(KIOSK))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ role: 'kiosk' })
  })

  it('non vale su altri percorsi né per scrivere', async () => {
    expect((await app().request('/api/config', bearer(ADMIN))).status).toBe(401)
    expect((await app().request('/api/tvos/status', { method: 'POST', ...bearer(KIOSK) })).status).toBe(401)
    expect((await app().request('/api/tvos/status')).status).toBe(401)
  })

  it('rifiuta un codice sbagliato e dopo 5 errori risponde 429, anche al codice giusto', async () => {
    for (let i = 0; i < 5; i += 1) {
      expect((await app().request('/api/tvos/status', bearer('wrong-code-0000000'))).status).toBe(401)
    }
    expect((await app().request('/api/tvos/status', bearer(KIOSK))).status).toBe(429)
  })

  it('con il login disattivato non cambia nulla', async () => {
    process.env.MYHOME_AUTH_MODE = 'disabled'
    const res = await app().request('/api/tvos/status', bearer('qualunque-cosa-000'))
    expect(res.status).toBe(200)
  })
})
