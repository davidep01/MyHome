import { describe, expect, it } from 'vitest'
import { commandAvailable, commandNeedsFully, commandResultLabel, fleetReadiness, tvosDeviceSummary } from './kioskCommands'

describe('comandi remoti al tablet', () => {
  it('sa quali comandi vivono nel browser e quali richiedono Fully', () => {
    // Sono esattamente i due che "funzionavano" quando Fully manca.
    expect(commandNeedsFully('reload')).toBe(false)
    expect(commandNeedsFully('audioTest')).toBe(false)
    for (const command of ['screenOn', 'screenOff', 'say', 'screensaverStart', 'restart']) {
      expect(commandNeedsFully(command)).toBe(true)
    }
  })

  it('distingue interfaccia spenta e origine non fidata', () => {
    expect(fleetReadiness({ fully: 'available' })).toEqual({ canRunAll: true })
    const unavailable = fleetReadiness({ fully: 'unavailable' })
    expect(unavailable.canRunAll).toBe(false)
    expect(unavailable.canRunAll === false && unavailable.reason).toContain('Enable JavaScript Interface')
    const blocked = fleetReadiness({ fully: 'blocked' })
    expect(blocked.canRunAll === false && blocked.reason).toContain('IP della LAN')
  })

  it('non dà per buono uno stato che il tablet non ha ancora riportato', () => {
    const unknown = fleetReadiness({})
    expect(unknown.canRunAll).toBe(false)
  })

  it('spiega l esito invece di dichiarare un successo generico', () => {
    expect(commandResultLabel({ ok: true, command: 'screenOff' })).toContain('eseguito sul tablet')
    expect(commandResultLabel({ ok: false, reason: 'no-bridge', command: 'say' }))
      .toContain('Fully Kiosk non raggiungibile')
    expect(commandResultLabel({ ok: false, reason: 'unsupported', command: 'restart' }))
      .toContain('non lo supporta')
  })
})

describe('Apple TV', () => {
  it('offre solo i comandi che l’app tvOS esegue davvero', () => {
    const tv = { platform: 'tvos' as const }
    expect(commandAvailable(tv, 'reload')).toBe(true)
    expect(commandAvailable(tv, 'say')).toBe(true)
    expect(commandAvailable(tv, 'screenOff')).toBe(false)
    expect(commandAvailable({ fully: 'unavailable' }, 'say')).toBe(false)
    expect(commandAvailable({ fully: 'available' }, 'say')).toBe(true)
  })

  it('riassume build e scadenza della firma', () => {
    const now = Date.parse('2026-12-05T12:00:00Z')
    expect(tvosDeviceSummary({ osVersion: 'tvOS 27.2.1', appVersion: '1.0.0', appBuild: '7', signatureExpiresAt: '2026-12-06T12:00:00Z' }, now))
      .toMatch(/^Apple TV · tvOS 27\.2\.1 · app 1\.0\.0 \(7\) · firma valida fino al .+ \(tra 24 h\)$/)
    expect(tvosDeviceSummary({ signatureExpiresAt: '2026-12-01T12:00:00Z' }, now)).toMatch(/firma scaduta il/)
    expect(tvosDeviceSummary({ signatureExpiresAt: '2026-12-08T12:00:00Z', signedAt: '2026-12-01T12:00:00Z' }, now)).toMatch(/ · firmata il 1 dic/)
  })
})
