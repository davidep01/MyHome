import { beforeEach, describe, expect, it } from 'vitest'
import { SAFETY_MORE_KEY } from '../../lib/homeView/adesso'
import { useHomeViewStore } from '../../store/homeView'
import { useUIStore } from '../../store/ui'
import { openAdessoItem } from './adessoActions'

describe('tocco su una voce di «Adesso»', () => {
  beforeEach(() => {
    useUIStore.getState().setSelectedEntity(null)
    useHomeViewStore.getState().setControlOpen(false)
  })

  it('«Altri N avvisi» chiude il dettaglio e apre il Centro di controllo', () => {
    useUIStore.getState().setSelectedEntity('light.sala')
    openAdessoItem({ key: SAFETY_MORE_KEY })
    expect(useUIStore.getState().selectedEntityId).toBeNull()
    expect(useHomeViewStore.getState().controlOpen).toBe(true)
  })

  it('una voce con entità apre il suo dettaglio, senza comandare nulla', () => {
    openAdessoItem({ key: 'binary_sensor.fumo', entityId: 'binary_sensor.fumo' })
    expect(useUIStore.getState().selectedEntityId).toBe('binary_sensor.fumo')
    expect(useHomeViewStore.getState().controlOpen).toBe(false)
  })

  it('una voce senza entità e non riassuntiva non fa nulla', () => {
    openAdessoItem({ key: 'group:x' })
    expect(useUIStore.getState().selectedEntityId).toBeNull()
    expect(useHomeViewStore.getState().controlOpen).toBe(false)
  })
})
