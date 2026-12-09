import { describe, expect, it } from 'vitest'
import type { HassEntity } from 'home-assistant-js-websocket'
import type { TabletDashboardLayout } from '../../api/backend'
import { planFavoriteAreaWrite } from './useFavoriteAreaMemory'

const e = (id: string) => ({ entity_id: id, state: 'on', attributes: {}, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } }) as HassEntity
const layout = (patch: Partial<TabletDashboardLayout> = {}) => ({
  source: 'network', layoutVersion: 3, groups: [{ id: 'sala', label: 'Sala', entityIds: ['light.manca', 'light.b'] }],
  homeView: { favorites: [{ id: 'light.a', size: 'S' }, { id: 'light.via', size: 'S' }, { id: 'group:sala', size: 'M' }, { id: 'light.c', size: 'S', areaId: 'bagno' }], faces: [] },
  ...patch,
}) as unknown as TabletDashboardLayout
const entities = { 'light.a': e('light.a'), 'light.b': e('light.b'), 'light.c': e('light.c') }
const areas: Record<string, string> = { 'light.a': 'cucina', 'light.b': 'sala', 'light.c': 'studio' }
const ready = { ready: true, hydrated: true, guest: false, entities, areaIdOf: (id: string) => areas[id] }

describe('memoria della stanza dei preferiti (kiosk)', () => {
  it('annota solo i preferiti presenti e senza stanza; i gruppi usano il primo membro presente', () => {
    const plan = planFavoriteAreaWrite({ ...ready, layout: layout() })
    expect(plan?.favorites).toEqual([
      { id: 'light.a', size: 'S', areaId: 'cucina' },
      { id: 'light.via', size: 'S' }, // sparita: nessuna stanza inventata
      { id: 'group:sala', size: 'M', areaId: 'sala' },
      { id: 'light.c', size: 'S', areaId: 'bagno' }, // già ricordata: mai riscritta
    ])
    expect(plan?.faces).toEqual([])
  })
  it('non scrive mai: ospiti, layout di cache, registry o entità non pronti, niente da annotare', () => {
    expect(planFavoriteAreaWrite({ ...ready, guest: true, layout: layout() })).toBeNull()
    expect(planFavoriteAreaWrite({ ...ready, layout: layout({ source: 'cache' } as Partial<TabletDashboardLayout>) })).toBeNull()
    expect(planFavoriteAreaWrite({ ...ready, ready: false, layout: layout() })).toBeNull()
    expect(planFavoriteAreaWrite({ ...ready, hydrated: false, layout: layout() })).toBeNull()
    expect(planFavoriteAreaWrite({ ...ready, layout: layout({ homeView: undefined }) })).toBeNull()
    const done = planFavoriteAreaWrite({ ...ready, layout: layout() })!
    expect(planFavoriteAreaWrite({ ...ready, layout: layout({ homeView: done }) })).toBeNull()
  })
})
