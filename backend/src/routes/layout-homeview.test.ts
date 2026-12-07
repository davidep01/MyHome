import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const guest = vi.hoisted(() => ({ state: null as string | null }))
vi.mock('../lib/ha-stream.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/ha-stream.js')>()),
  getHAEntityState: () => guest.state,
}))

const databasePath = join(tmpdir(), `myhome-homeview-test-${process.pid}.json`)
const previous = { NODE_ENV: process.env.NODE_ENV, MYHOME_AUTH_MODE: process.env.MYHOME_AUTH_MODE, MYHOME_DB_PATH: process.env.MYHOME_DB_PATH }
let app: typeof import('../app.js')['app']
let getAuditLog: typeof import('../lib/audit-log.js')['getAuditLog']
let resetLimit: () => void

beforeAll(async () => {
  process.env.NODE_ENV = 'test'
  delete process.env.MYHOME_AUTH_MODE
  process.env.MYHOME_DB_PATH = databasePath
  app = (await import('../app.js')).app
  getAuditLog = (await import('../lib/audit-log.js')).getAuditLog
  resetLimit = (await import('./layout.js')).resetKioskWriteLimit
  await heartbeat('tab-1')
})
beforeEach(() => resetLimit())

async function heartbeat(deviceId: string) {
  const res = await app.request('/api/kiosk/heartbeat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-MyHome-Client': 'tablet' }, body: JSON.stringify({ deviceId }) })
  expect(res.status).toBe(200)
}
afterAll(() => {
  for (const [k, v] of Object.entries(previous)) { if (v === undefined) delete process.env[k]; else process.env[k] = v }
  rmSync(databasePath, { force: true })
})

const J = { 'Content-Type': 'application/json' }
const admin = { ...J, 'X-MyHome-Client': 'desktop' }
const kiosk = { ...J, 'X-MyHome-Client': 'tablet', 'X-MyHome-Device': 'tab-1' }

const view = () => ({
  favorites: [{ id: 'light.a', size: 'S' }],
  faces: [{ id: 'f1', kind: 'clock' }],
})

async function layout() {
  const res = await app.request('/api/layout/home', { headers: { 'X-MyHome-Client': 'tablet' } })
  return res.json() as Promise<{ layoutVersion: number; schemaVersion: number; homeView?: Record<string, unknown> }>
}
const put = (headers: Record<string, string>, body: unknown) =>
  app.request('/api/layout/home', { method: 'PUT', headers, body: JSON.stringify(body) })

describe('PUT /api/layout/home — homeView', () => {
  it('schema 4; admin scrive, versione cresce, revisione registrata', async () => {
    const before = await layout()
    expect(before.schemaVersion).toBe(4)
    const res = await put(admin, { homeView: { ...view(), tint: 'sage' }, layoutVersion: before.layoutVersion })
    expect(res.status).toBe(200)
    const after = await layout()
    expect(after.layoutVersion).toBe(before.layoutVersion + 1)
    expect(after.homeView?.tint).toBe('sage')
    const revs = await (await app.request('/api/system/home-revisions', { headers: admin })).json() as { entries: { version: number; summary: { homeViewChanged?: boolean } }[] }
    expect(revs.entries[0].summary.homeViewChanged).toBe(true)
    const config = await (await app.request('/api/config', { headers: admin })).json() as { home: { updatedBy: string } }
    expect(config.home.updatedBy).toBe('migration')
  })

  it('409 con lo stato corrente su versione vecchia', async () => {
    const cur = await layout()
    const res = await put(admin, { homeView: view(), layoutVersion: cur.layoutVersion - 1 })
    expect(res.status).toBe(409)
    expect(((await res.json()) as { current: { layoutVersion: number } }).current.layoutVersion).toBe(cur.layoutVersion)
  })

  it('400 con messaggio italiano su input non valido', async () => {
    const cur = await layout()
    const res = await put(admin, { homeView: { ...view(), nearSeconds: 1 }, layoutVersion: cur.layoutVersion })
    expect(res.status).toBe(400)
    expect(((await res.json()) as { error: string }).error).toMatch(/nearSeconds/)
    expect((await put(admin, { homeView: view(), layoutVersion: cur.layoutVersion, widgets: [] })).status).toBe(400)
  })

  it('kiosk: favorites e la propria voce → 200 + revisione + audit', async () => {
    const cur = await layout()
    const next = { ...view(), tint: 'sage', favorites: [{ id: 'light.b', size: 'M' }], devices: { 'tab-1': { appearance: 'clear' } } }
    const res = await put(kiosk, { homeView: next, layoutVersion: cur.layoutVersion })
    expect(res.status).toBe(200)
    const revs = await (await app.request('/api/system/home-revisions', { headers: admin })).json() as { entries: { createdBy: string }[] }
    expect(revs.entries[0].createdBy).toBe('tablet')
    expect(getAuditLog()[0]).toMatchObject({ role: 'kiosk', domain: 'homeview', entityIds: ['favorites', 'devices:tab-1'] })
  })

  it('kiosk: globali, voci altrui, deviceOverrides, legacy → 403', async () => {
    const cur = await layout()
    const home = cur.homeView as Record<string, unknown>
    const v = cur.layoutVersion
    expect((await put(kiosk, { homeView: { ...home, appearance: 'tinted' }, layoutVersion: v })).status).toBe(403)
    expect((await put(kiosk, { homeView: { ...home, devices: { 'tab-2': { tint: 'sand' } } }, layoutVersion: v })).status).toBe(403)
    expect((await put(kiosk, { homeView: home, layoutVersion: v, deviceOverrides: {} })).status).toBe(403)
    expect((await put(kiosk, { layoutVersion: v, items: {} })).status).toBe(403)
  })

  it('header forgiato: senza X-MyHome-Device nessuna voce propria; il ruolo viene dal contesto', async () => {
    const cur = await layout()
    const home = cur.homeView as { devices?: Record<string, unknown> }
    const noDevice = { ...J, 'X-MyHome-Client': 'tablet' }
    const res = await put(noDevice, { homeView: { ...home, devices: { ...home.devices, 'tab-9': { tint: 'sand' } } }, layoutVersion: cur.layoutVersion })
    expect(res.status).toBe(403)
    // Un device id malformato equivale a nessun id.
    const forged = { ...noDevice, 'X-MyHome-Device': '../../etc' }
    expect((await put(forged, { homeView: { ...home, devices: { ...home.devices, 'tab-9': { tint: 'sand' } } }, layoutVersion: cur.layoutVersion })).status).toBe(403)
  })

  it('kiosk in modalità ospiti → 403, admin no', async () => {
    const cfg = await (await app.request('/api/config', { headers: admin })).json() as { configVersion: number }
    const set = await app.request('/api/config', { method: 'PUT', headers: admin, body: JSON.stringify({ configVersion: cfg.configVersion, kiosk: { guestModeEntityId: 'input_boolean.ospiti' } }) })
    expect(set.status).toBe(200)
    guest.state = 'on'
    const cur = await layout()
    const home = cur.homeView as Record<string, unknown>
    const res = await put(kiosk, { homeView: { ...home, favorites: [] }, layoutVersion: cur.layoutVersion })
    expect(res.status).toBe(403)
    expect(((await res.json()) as { error: string }).error).toMatch(/ospiti/)
    expect((await put(admin, { homeView: home, layoutVersion: cur.layoutVersion })).status).toBe(200)
    guest.state = 'off'
    const cur2 = await layout()
    expect((await put(kiosk, { homeView: { ...(cur2.homeView as object), favorites: [] }, layoutVersion: cur2.layoutVersion })).status).toBe(200)
  })

  it('PUT /api/config non tocca homeView; guestModeEntityId solo input_boolean', async () => {
    const cfg = await (await app.request('/api/config', { headers: admin })).json() as { configVersion: number; home: { layoutVersion: number; widgets: unknown[]; homeView?: { tint?: string } } }
    const sent = await app.request('/api/config', { method: 'PUT', headers: admin, body: JSON.stringify({ configVersion: cfg.configVersion, home: { ...cfg.home, homeView: { favorites: [], faces: [], tint: 'sand' } } }) })
    expect(sent.status).toBe(200)
    expect((await layout()).homeView?.tint).toBe('sage')
    const badGuest = await app.request('/api/config', { method: 'PUT', headers: admin, body: JSON.stringify({ configVersion: cfg.configVersion + 1, kiosk: { guestModeEntityId: 'light.x' } }) })
    expect(badGuest.status).toBe(400)
  })

  it('backup: export include homeView; restore v2 senza homeView non la perde; con homeView la sostituisce', async () => {
    const exp = await (await app.request('/api/config/export', { headers: admin })).json() as { secretsIncluded: boolean; store: { config: { home: { homeView?: { tint?: string } } } } }
    expect(exp.secretsIncluded).toBe(false)
    expect(exp.store.config.home.homeView?.tint).toBe('sage')

    const legacy = structuredClone(exp)
    delete legacy.store.config.home.homeView
    expect((await app.request('/api/config/import', { method: 'POST', headers: admin, body: JSON.stringify(legacy) })).status).toBe(200)
    expect((await layout()).homeView?.tint).toBe('sage')

    const replaced = structuredClone(exp)
    replaced.store.config.home.homeView = { favorites: [], faces: [], tint: 'sand' } as never
    expect((await app.request('/api/config/import', { method: 'POST', headers: admin, body: JSON.stringify(replaced) })).status).toBe(200)
    expect((await layout()).homeView?.tint).toBe('sand')

    replaced.store.config.home.homeView = { favorites: [], faces: [], tint: 'red' } as never
    expect((await app.request('/api/config/import', { method: 'POST', headers: admin, body: JSON.stringify(replaced) })).status).toBe(400)
  })

  it('rollback da regia ripristina anche homeView', async () => {
    const revs = await (await app.request('/api/system/home-revisions', { headers: admin })).json() as { entries: { version: number }[] }
    const target = revs.entries[revs.entries.length - 1].version
    const res = await app.request(`/api/system/home-revisions/${target}/restore`, { method: 'POST', headers: admin })
    expect(res.status).toBe(200)
  })

  it('M1: tablet sconosciuto → 403; oltre 12 voci si potano quelle non in flotta', async () => {
    const cur = await layout()
    const home = cur.homeView as Record<string, unknown>
    const unknown = { ...kiosk, 'X-MyHome-Device': 'mai-visto' }
    const r = await put(unknown, { homeView: { ...home, favorites: [] }, layoutVersion: cur.layoutVersion })
    expect(r.status).toBe(403)
    expect(((await r.json()) as { error: string }).error).toMatch(/sconosciuto/)

    const ghosts = Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`ghost-${i}`, {}]))
    const devices = { ...((home.devices as object | undefined) ?? {}), ...ghosts }
    const ok = await put(admin, { homeView: { ...home, devices }, layoutVersion: cur.layoutVersion })
    expect(ok.status).toBe(200)
    const after = await layout()
    expect(Object.keys((after.homeView?.devices as object | undefined) ?? {})).toEqual([])
    // Oltre il tetto di input: rifiutato prima di iterare.
    const huge = Object.fromEntries(Array.from({ length: 70 }, (_, i) => [`d-${i}`, {}]))
    expect((await put(admin, { homeView: { ...home, devices: huge }, layoutVersion: after.layoutVersion })).status).toBe(400)
  })

  it('M2a/b: patch identica → 200 senza bump, revisione, audit', async () => {
    const cur = await layout()
    const auditBefore = getAuditLog().length
    const revBefore = ((await (await app.request('/api/system/home-revisions', { headers: admin })).json()) as { entries: unknown[] }).entries.length
    const res = await put(kiosk, { homeView: cur.homeView, layoutVersion: cur.layoutVersion })
    expect(res.status).toBe(200)
    expect((await layout()).layoutVersion).toBe(cur.layoutVersion)
    expect(getAuditLog().length).toBe(auditBefore)
    const revAfter = ((await (await app.request('/api/system/home-revisions', { headers: admin })).json()) as { entries: unknown[] }).entries.length
    expect(revAfter).toBe(revBefore)
  })

  it('M2c: le revisioni del tablet non scalzano quelle della regia', async () => {
    for (let i = 0; i < 8; i++) {
      const cur = await layout()
      const r = await put(kiosk, { homeView: { ...(cur.homeView as object), favorites: [{ id: `light.k${i}`, size: 'S' }] }, layoutVersion: cur.layoutVersion })
      expect(r.status).toBe(200)
    }
    const revs = await (await app.request('/api/system/home-revisions', { headers: admin })).json() as { entries: { createdBy: string }[] }
    expect(revs.entries.filter((e) => e.createdBy === 'tablet').length).toBeLessThanOrEqual(5)
    expect(revs.entries.filter((e) => e.createdBy !== 'tablet').length).toBeGreaterThanOrEqual(5)
  })

  it('M2d: rate limit per tablet → 429 con Retry-After', async () => {
    const cur = await layout()
    let last: Response | null = null
    for (let i = 0; i < 31; i++) last = await put(kiosk, { homeView: cur.homeView, layoutVersion: cur.layoutVersion })
    expect(last?.status).toBe(429)
    expect(Number(last?.headers.get('Retry-After'))).toBeGreaterThan(0)
    // un altro tablet non è toccato
    await heartbeat('tab-2')
    expect((await put({ ...kiosk, 'X-MyHome-Device': 'tab-2' }, { homeView: cur.homeView, layoutVersion: cur.layoutVersion })).status).toBe(200)
  })

  it('B1/B2: corpo > 64 KB → 413; id come proprietà di Object.prototype rifiutati', async () => {
    const cur = await layout()
    const big = await put(admin, { homeView: cur.homeView, layoutVersion: cur.layoutVersion, pad: 'x'.repeat(70_000) })
    expect(big.status).toBe(413)
    const raw = `{"homeView":{"favorites":[],"faces":[],"devices":{"constructor":{}}},"layoutVersion":${cur.layoutVersion}}`
    const res = await app.request('/api/layout/home', { method: 'PUT', headers: admin, body: raw })
    expect(res.status).toBe(400)
    const proto = `{"homeView":{"favorites":[],"faces":[],"devices":{"__proto__":{}}},"layoutVersion":${cur.layoutVersion}}`
    expect((await app.request('/api/layout/home', { method: 'PUT', headers: admin, body: proto })).status).toBe(400)
    const forged = { ...kiosk, 'X-MyHome-Device': 'constructor' }
    expect((await put(forged, { homeView: cur.homeView, layoutVersion: cur.layoutVersion })).status).toBe(200)
  })

  it('login attivo: un header desktop forgiato non amplia la sessione kiosk', async () => {
    const keys = ['MYHOME_AUTH_MODE', 'MYHOME_ADMIN_TOKEN', 'MYHOME_KIOSK_TOKEN'] as const
    const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]))
    try {
      process.env.MYHOME_AUTH_MODE = 'required'
      process.env.MYHOME_ADMIN_TOKEN = 'admin-homeview-test'
      process.env.MYHOME_KIOSK_TOKEN = 'kiosk-homeview-test'
      const { createSession } = await import('../lib/security.js')
      const cookie = `myhome_session=${createSession('kiosk')}`
      const headers = { ...admin, Cookie: cookie, 'X-MyHome-Device': 'tab-1' }
      const currentRes = await app.request('/api/layout/home', { headers })
      expect(currentRes.status).toBe(200)
      const current = await currentRes.json() as { layoutVersion: number; homeView: object }
      expect((await put(headers, { layoutVersion: current.layoutVersion, homeView: { ...current.homeView, nearSeconds: 100 } })).status).toBe(403)
      expect((await app.request('/api/config', { headers })).status).toBe(403)
    } finally {
      for (const key of keys) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key] }
    }
  })
})
