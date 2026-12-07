import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createContext, runInContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

/**
 * Artefatti dell'app Apple TV generati dal codice web: il bundle del kernel per
 * JavaScriptCore e i token Swift. Qui (fuori da src/) perché usano Node.
 */
const NOW = Date.parse('2026-12-05T12:00:00Z')

describe('bundle JavaScriptCore', () => {
  it('si impacchetta in un IIFE che gira senza DOM né localStorage', () => {
    const dir = mkdtempSync(join(tmpdir(), 'simi-kernel-'))
    try {
      execFileSync(process.execPath, ['scripts/build-tvos-kernel.mjs', dir], { stdio: 'pipe' })
      const context = createContext({})
      runInContext(readFileSync(join(dir, 'myhome-kernel.js'), 'utf8'), context)
      const kernel = context.MyHomeKernel
      expect(kernel.apiVersion).toBe(2)
      expect(kernel.stateLabel('docked')).toBe('In base')
      const out = JSON.parse(kernel.composeHomeView(JSON.stringify({
        entities: { 'fan.camera': { entity_id: 'fan.camera', state: 'on', attributes: { percentage: 40 } } },
        deviceOverrides: { 'fan.camera': { enabled: true } },
        nowMs: NOW,
        connected: true,
      })))
      expect(out.hero[0].card.state).toBe('Acceso · 40%')
      expect(out.hero[0].card.primary).toEqual({ domain: 'fan', service: 'toggle', hold: false })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }, 30_000)
})

describe('token Apple TV', () => {
  it('Tokens.generated.swift è allineato a src/index.css', () => {
    expect(() => execFileSync(process.execPath, ['scripts/gen-tvos-tokens.mjs', '--check'], { stdio: 'pipe' })).not.toThrow()
  })
})
