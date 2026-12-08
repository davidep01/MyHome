import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { HassEntity } from 'home-assistant-js-websocket'

const mode = vi.hoisted(() => ({ guest: false, entities: {} as Record<string, unknown> }))
vi.mock('../../hooks/useGuestMode', () => ({ useGuestMode: () => mode.guest }))
vi.mock('../../hooks/useSharedNow', () => ({ useSharedNow: () => Date.parse('2026-01-01T12:00:00Z') }))
vi.mock('../../store/entities', () => ({ useEntityStore: (select: (s: { entities: unknown }) => unknown) => select({ entities: mode.entities }) }))
import { AdessoChips } from './AdessoChips'
import type { ComposedHomeView } from '../../lib/homeComposition'

const entity = (id: string, state: string, name: string): HassEntity => ({
  entity_id: id, state, attributes: { friendly_name: name }, context: { id: '', parent_id: null, user_id: null }, last_changed: '', last_updated: '',
})
const alarm = (id: string) => ({ key: id, entityId: id, priority: 0 as const, reason: 'Aperta' })

describe('AdessoChips', () => {
  beforeEach(() => { mode.guest = false })

  it('la voce riassuntiva degli avvisi è un bottone attivo', () => {
    const ids = Array.from({ length: 6 }, (_, k) => `lock.porta${k}`)
    mode.entities = Object.fromEntries(ids.map((id) => [id, entity(id, 'unlocked', id)]))
    const composed: ComposedHomeView = { hero: ids.map(alarm), alerts: [], quiet: false }
    const html = renderToStaticMarkup(<AdessoChips composed={composed} />)
    const summary = html.split('<button').find((chunk) => chunk.includes('Altri 3 avvisi'))
    expect(summary).toBeDefined()
    expect(summary).not.toContain('disabled')
  })

  it('con gli ospiti le entità personali non compaiono fra le proposte', () => {
    mode.guest = true
    mode.entities = {
      'person.ospite': entity('person.ospite', 'home', 'Persona Prova'),
      'light.sala': entity('light.sala', 'on', 'Luce Sala'),
    }
    const composed: ComposedHomeView = { hero: [], alerts: [], quiet: false, surfaced: [
      { key: 'person.ospite', entityId: 'person.ospite', priority: 4, reason: 'x', surfaced: 'on' },
      { key: 'light.sala', entityId: 'light.sala', priority: 4, reason: 'x', surfaced: 'on' },
    ] }
    const html = renderToStaticMarkup(<AdessoChips composed={composed} />)
    expect(html).toContain('Luce Sala')
    expect(html).not.toContain('Persona Prova')
  })
})
