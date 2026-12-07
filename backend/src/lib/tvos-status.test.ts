import { beforeEach, describe, expect, it } from 'vitest'
import { persistableKioskFleet, recordKioskHeartbeat, resetKioskFleet, restoreKioskFleet, parseSignatureExpiry, parseSignedAt } from './kiosk-fleet.js'
import { probeTvsign, resetTvsignProbe, tvosStatus, tvsignBaseUrl } from './tvos-status.js'

const NOW = Date.parse('2026-12-05T12:00:00Z')

beforeEach(() => {
  resetKioskFleet()
  resetTvsignProbe()
})

function response(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('stato app Apple TV', () => {
  it('espone solo i dispositivi tvOS, con ore alla scadenza della firma', async () => {
    recordKioskHeartbeat({ deviceId: 'tablet-1', platform: 'web' }, NOW)
    recordKioskHeartbeat({
      deviceId: 'appletv-soggiorno', name: 'Soggiorno', platform: 'tvos', appVersion: '1.0.0', appBuild: '7',
      osVersion: 'tvOS 27.2.1', model: 'AppleTV14,1', signatureExpiresAt: new Date(NOW + 90 * 3_600_000).toISOString(),
    }, NOW)
    const status = await tvosStatus(NOW, async () => ({ configured: false, reachable: false, ok: null, problems: null, version: null, checkedAt: null }))
    expect(status.devices).toHaveLength(1)
    expect(status.appleTv).toMatchObject({ deviceId: 'appletv-soggiorno', appBuild: '7', online: true, hoursToExpiry: 90 })
  })

  it('ricorda build e scadenza dopo un riavvio: un\'app scaduta non manda più heartbeat', () => {
    const expiry = new Date(NOW + 3_600_000).toISOString()
    const signedAt = new Date(NOW - 167 * 3_600_000).toISOString()
    recordKioskHeartbeat({ deviceId: 'atv', platform: 'tvos', appVersion: '1.2', appBuild: '9', signatureExpiresAt: expiry, signedAt }, NOW)
    const saved = JSON.parse(JSON.stringify(persistableKioskFleet()))
    resetKioskFleet()
    expect(restoreKioskFleet(saved, NOW + 1000)).toBe(1)
    expect(persistableKioskFleet()[0]).toMatchObject({ platform: 'tvos', appBuild: '9', signatureExpiresAt: expiry, signedAt })
  })

  it('rifiuta scadenze implausibili', () => {
    expect(parseSignatureExpiry('domani', NOW)).toBeUndefined()
    expect(parseSignatureExpiry(new Date(NOW + 500 * 86_400_000).toISOString(), NOW)).toBeUndefined()
    expect(parseSignatureExpiry('2026-12-11T10:00:00+01:00', NOW)).toBe('2026-12-11T09:00:00.000Z')
    // La firma è nel passato: una data futura è un orologio sbagliato, non un rinnovo.
    expect(parseSignedAt(new Date(NOW + 2 * 3_600_000).toISOString(), NOW)).toBeUndefined()
    expect(parseSignedAt('2026-12-04T10:00:00Z', NOW)).toBe('2026-12-04T10:00:00.000Z')
  })
})

describe('sonda tvsign', () => {
  it('non configurato senza MYHOME_TVSIGN_URL; rifiuta credenziali nell\'indirizzo', () => {
    expect(tvsignBaseUrl({})).toBeNull()
    expect(tvsignBaseUrl({ MYHOME_TVSIGN_URL: 'http://user:pw@host:8765' })).toBeNull()
    expect(tvsignBaseUrl({ MYHOME_TVSIGN_URL: 'http://172.30.32.1:8765/' })).toBe('http://172.30.32.1:8765')
  })

  it('legge versione e numero di problemi dagli endpoint pubblici', async () => {
    const calls: string[] = []
    const status = await probeTvsign('http://tvsign:8765', NOW, async (url) => {
      calls.push(url)
      return url.endsWith('/api/livez') ? response(200, { ok: true, version: '1.0.2' }) : response(503, { ok: false, count: 2 })
    })
    expect(calls).toEqual(['http://tvsign:8765/api/livez', 'http://tvsign:8765/api/health'])
    expect(status).toMatchObject({ configured: true, reachable: true, ok: false, problems: 2, version: '1.0.2' })
  })

  it('degrada a "non raggiungibile" senza lanciare', async () => {
    const status = await probeTvsign('http://tvsign:8765', NOW, async () => { throw new TypeError('fetch failed') })
    expect(status).toMatchObject({ configured: true, reachable: false, ok: null, error: 'non raggiungibile' })
  })
})
