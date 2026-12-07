import { describe, expect, it } from 'vitest'
import type { HANotification } from '../../hooks/useNotifications'
import { controlsLabel, groupNotifications } from './controlCenterModel'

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
})
