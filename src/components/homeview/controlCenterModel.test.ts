import { describe, expect, it } from 'vitest'
import type { HANotification } from '../../hooks/useNotifications'
import { GROUP_PREVIEW, controlsLabel, groupNotifications, visibleNotifications } from './controlCenterModel'
import { notificationsFromEntities } from '../../hooks/useNotifications'
import type { HassEntities } from 'home-assistant-js-websocket'

const n = (id: string, type: HANotification['type']): HANotification => ({ id, type, title: id, entityId: id, severity: 'info' })

describe('Centro di controllo: modello', () => {
  it('raggruppa per sorgente nell\'ordine di importanza e omette i gruppi vuoti', () => {
    const groups = groupNotifications([n('a', 'battery'), n('b', 'safety'), n('c', 'battery'), n('d', 'system')])
    expect(groups.map((g) => [g.type, g.items.length])).toEqual([['safety', 1], ['battery', 2], ['system', 1]])
    expect(groupNotifications([])).toEqual([])
  })
  it('l\'etichetta del pulsante Controlli dice quante notifiche', () => {
    expect(controlsLabel(0)).toBe('Apri i Controlli')
    expect(controlsLabel(1)).toBe('Apri i Controlli, 1 notifica')
    expect(controlsLabel(3)).toBe('Apri i Controlli, 3 notifiche')
  })
  it('ogni avviso annunciato è raggiungibile: il gruppo si apre per intero', () => {
    // Otto sensori di fumo: «Adesso» ne riassume cinque in «Altri 5 avvisi», qui ci sono tutti.
    const entities = Object.fromEntries(Array.from({ length: 8 }, (_, k) => [`binary_sensor.fumo_${k}`,
      { entity_id: `binary_sensor.fumo_${k}`, state: 'on', attributes: { device_class: 'smoke' }, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } }])) as HassEntities
    const [safety] = groupNotifications(notificationsFromEntities(entities))
    expect(safety.type).toBe('safety')
    expect(visibleNotifications(safety, new Set())).toHaveLength(GROUP_PREVIEW)
    expect(visibleNotifications(safety, new Set(['safety'])).map((x) => x.entityId).sort()).toEqual(Object.keys(entities).sort())
  })
  it('un cancello aperto di notte, che «Adesso» conta fra gli avvisi, è anche nel Centro', () => {
    const gate = { entity_id: 'binary_sensor.cancello', state: 'on', attributes: { device_class: 'gate' }, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } }
    const [safety] = groupNotifications(notificationsFromEntities({ [gate.entity_id]: gate } as HassEntities))
    expect(safety.items).toEqual([expect.objectContaining({ entityId: 'binary_sensor.cancello', message: 'Cancello aperto' })])
  })
})
