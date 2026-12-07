import { describe, expect, it, vi } from 'vitest'
import { AlertTriangle, Check, LoaderCircle } from 'lucide-react'
import { commandPresentation } from './commandStatus'
import { isCommandBusy, performEntityAction } from '../../../lib/entityActions'
import { useEntityStore } from '../../../store/entities'

describe('stato del comando sulla card: fasi distinte per testo e glifo', () => {
  it('idle non sovrascrive lo stato reale', () => {
    expect(commandPresentation({ phase: 'idle', acked: false })).toBeNull()
  })
  it('sent: «Invio…» poi «Ricevuto…» quando il backend ha risposto', () => {
    const a = commandPresentation({ phase: 'sent', acked: false })!
    const b = commandPresentation({ phase: 'sent', acked: true })!
    expect([a.text, a.Icon]).toEqual(['Invio…', LoaderCircle])
    expect([b.text, b.Icon]).toEqual(['Ricevuto…', LoaderCircle])
    expect(a.color).toBeUndefined()
  })
  it('confirmed: spunta e stato reale (nessun testo sostitutivo)', () => {
    const c = commandPresentation({ phase: 'confirmed', acked: true })!
    expect(c.Icon).toBe(Check)
    expect(c.text).toBeUndefined()
  })
  it('failed: messaggio esplicito, triangolo, colore di pericolo', () => {
    const f = commandPresentation({ phase: 'failed', acked: true, error: 'Nessuna risposta dal dispositivo' })!
    expect([f.text, f.Icon, f.color]).toEqual(['Nessuna risposta dal dispositivo', AlertTriangle, 'var(--danger-red)'])
  })
  it('le quattro fasi sono tutte diverse fra loro', () => {
    const views = [
      commandPresentation({ phase: 'idle', acked: false }),
      commandPresentation({ phase: 'sent', acked: false }),
      commandPresentation({ phase: 'confirmed', acked: true }),
      commandPresentation({ phase: 'failed', acked: true }),
    ].map((v) => v ? `${v.text ?? 'stato'}|${(v.Icon as { displayName?: string }).displayName ?? v.announce}` : 'idle')
    expect(new Set(views).size).toBe(4)
  })
})

describe('doppio tocco', () => {
  it('una sola chiamata: il secondo comando è respinto come «occupato», non come errore', async () => {
    useEntityStore.setState({ connected: true, entities: { 'light.x': { entity_id: 'light.x', state: 'off', attributes: {}, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } } } })
    let release!: () => void
    const task = vi.fn(() => new Promise<void>((r) => { release = r }))
    const first = performEntityAction('light.x', () => {}, task)
    const second = performEntityAction('light.x', () => {}, task).catch((e: unknown) => e)
    expect(isCommandBusy(await second)).toBe(true)
    release(); await first
    expect(task).toHaveBeenCalledTimes(1)
    // Una sola fase `sent` → un solo «Invio…».
    expect(commandPresentation({ phase: 'sent', acked: false })?.text).toBe('Invio…')
  })
})
