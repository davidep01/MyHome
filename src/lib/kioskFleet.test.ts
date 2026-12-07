import { describe, expect, it } from 'vitest'
import { kioskOfflineProblems, tvosSignatureProblems } from './kioskFleet'

describe('kioskOfflineProblems', () => {
  const now = Date.parse('2026-11-27T18:00:00Z')
  it('segnala solo i tablet che non rispondono, con da quanto', () => {
    const problems = kioskOfflineProblems([
      { deviceId: 'a', name: 'Soggiorno', online: false, lastSeenAt: '2026-11-26T12:00:00Z' },
      { deviceId: 'b', online: true, lastSeenAt: '2026-11-27T17:59:30Z' },
    ], now)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatchObject({ id: 'kiosk-offline:a', severity: 'warn', actionTarget: 'system' })
    expect(problems[0].text).toBe('Tablet «Soggiorno» non risponde da 1 g 6 h: controlla che sia acceso e che Fully apra la pagina /kiosk.')
  })

  it('senza nome né data non inventa nulla', () => {
    expect(kioskOfflineProblems([{ deviceId: 'x', online: false, lastSeenAt: '' }], now)[0].text)
      .toBe('Tablet a muro non risponde: controlla che sia acceso e che Fully apra la pagina /kiosk.')
  })
})

describe('Apple TV', () => {
  const now = Date.parse('2026-12-05T12:00:00Z')
  it('segnala una firma vicina alla scadenza solo sotto le 48 ore', () => {
    const at = (h: number) => new Date(now + h * 3_600_000).toISOString()
    expect(tvosSignatureProblems([{ deviceId: 'a', platform: 'tvos', online: true, signatureExpiresAt: at(70) }], now)).toEqual([])
    expect(tvosSignatureProblems([{ deviceId: 'a', platform: 'tvos', online: true, signatureExpiresAt: at(30) }], now)[0]).toMatchObject({ severity: 'warn' })
    expect(tvosSignatureProblems([{ deviceId: 'a', platform: 'tvos', online: true, signatureExpiresAt: at(6) }], now)[0]).toMatchObject({ severity: 'danger' })
  })

  it('un\'Apple TV muta con firma scaduta rimanda a tvsign', () => {
    const [problem] = kioskOfflineProblems([{ deviceId: 'a', name: 'Soggiorno', platform: 'tvos', online: false, lastSeenAt: '2026-12-04T12:00:00Z', signatureExpiresAt: '2026-12-05T00:00:00Z' }], now)
    expect(problem.text).toMatch(/^Apple TV «Soggiorno» non risponde .*tvsign/)
  })
})
