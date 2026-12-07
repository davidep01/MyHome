import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Il render lato server di zustand legge sempre lo stato iniziale: uno stato mutabile finto permette di provare tutte le presenze.
const hv = vi.hoisted(() => ({
  state: { presence: { mode: 'near', surface: 'face', lastTouchAt: 0, lastSignalAt: 0 }, faceIndex: 0, controlOpen: false, returnedAt: 0 } as Record<string, unknown>,
}))
vi.mock('../../store/homeView', () => ({
  useHomeViewStore: Object.assign(
    (select: (state: Record<string, unknown>) => unknown) => select(hv.state),
    { getState: () => ({ ...hv.state, setStartFaceIndex: () => {}, setFaceIndex: () => {}, setControlOpen: () => {}, navigate: () => {}, send: () => {} }) },
  ),
}))

vi.mock('./faces/HomeModularFace', () => ({ HomeModularFace: () => null }))
vi.mock('./faces/WeatherFace', () => ({ WeatherFace: () => null }))
vi.mock('./faces/PhotoFace', () => ({ PhotoFace: () => null }))
vi.mock('./faces/CalendarFace', () => ({ CalendarFace: () => null }))
vi.mock('./useFaceAvailability', () => ({ useFaceAvailability: () => new Set() }))
vi.mock('../../hooks/useNotifications', () => ({ useNotifications: () => [] }))
vi.mock('./ControlSheet', () => ({ ControlSheet: () => null }))
vi.mock('../home/LayeredHome', () => ({ LayeredHome: () => <div data-testid="layered-home" /> }))
vi.mock('../../hooks/useTabletLayout', () => ({ useTabletLayout: () => ({ data: { source: 'network' } }) }))
vi.mock('./useHomeViewConfig', () => ({
  useHomeViewConfig: () => ({
    favorites: [],
    faces: [
      { id: 'face-home', kind: 'homeModular' },
      { id: 'face-clock', kind: 'clock' },
      { id: 'face-weather', kind: 'weather' },
    ],
  }),
}))
vi.mock('../../hooks/useKioskPresence', () => ({ useKioskPresence: () => {}, usePresenceDensity: () => 'near' }))
vi.mock('../../store/ui', () => ({
  useUIStore: (select: (state: { selectedEntityId: null; setSelectedEntity: () => void }) => unknown) => select({ selectedEntityId: null, setSelectedEntity: () => {} }),
}))
vi.mock('../../lib/kioskDevice', () => ({ getKioskDeviceId: () => 'tablet-test' }))

import { initialPresence } from '../../lib/kioskPresence'
import { HomeViewShell } from './HomeViewShell'
import { SWIPE_BUTTON_LABELS } from './gestures'

const render = () => renderToStaticMarkup(<HomeViewShell />)
const setPresence = (patch: Partial<ReturnType<typeof initialPresence>>) =>
  Object.assign(hv.state, { presence: { ...initialPresence(0), ...patch }, controlOpen: false, faceIndex: 0 })

describe('HomeViewShell: pulsanti equivalenti ai gesti', () => {
  beforeEach(() => setPresence({}))

  it('sui quadranti: «Casa» (↔ swipe su), «Controlli» (↔ swipe giù), pallini/frecce (↔ swipe orizzontale con ≥ 2 quadranti)', () => {
    const html = render()
    expect(html).toContain(`aria-label="Apri la ${SWIPE_BUTTON_LABELS.home}"`)
    expect(html).toContain(`aria-label="Apri i ${SWIPE_BUTTON_LABELS.control}"`)
    expect(html).toContain('hv-surface-faces')
    expect(html).not.toContain('layered-home')
  })

  it('nella Casa: «Quadranti» in alto a sinistra e «Controlli»; la Casa è montata così com\'è', () => {
    setPresence({ surface: 'home' })
    const html = render()
    expect(html).toContain('aria-label="Torna ai quadranti"')
    expect(html).toContain(`>${SWIPE_BUTTON_LABELS.faces}<`)
    expect(html).toContain(`aria-label="Apri i ${SWIPE_BUTTON_LABELS.control}"`)
    expect(html).toContain('layered-home')
    expect(html).not.toContain('hv-surface-faces')
  })

  it('il meteo senza dato è filtrato: restano Casa e Orologio, con i pallini', () => {
    const html = render()
    expect(html.match(/aria-roledescription="quadrante"/g)).toHaveLength(2)
    expect(html).toContain('aria-label="Quadrante 1 di 2: Casa"')
    expect(html).toContain('hv-dots')
  })

  it('lo scudo di risveglio c\'è in far/dim/off e non in near', () => {
    expect(render()).not.toContain('hv-shield')
    for (const mode of ['far', 'dim', 'off'] as const) {
      setPresence({ mode })
      expect(render()).toContain('hv-shield')
    }
  })

  it('il banner «Configurazione locale» non compare senza cache e nessun testo segnaposto è mostrato', () => {
    const html = render()
    expect(html).not.toContain('Configurazione locale')
    expect(html.toLowerCase()).not.toContain('placeholder')
  })
})
