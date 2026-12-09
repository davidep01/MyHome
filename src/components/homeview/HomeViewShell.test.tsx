import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Il render lato server di zustand legge sempre lo stato iniziale: uno stato mutabile finto permette di provare tutte le presenze.
const hv = vi.hoisted(() => ({
  state: { presence: { mode: 'near', lastTouchAt: 0, lastSignalAt: 0 }, controlOpen: false, resetAt: 0 } as Record<string, unknown>,
  night: false,
  home: { props: null as null | { night?: boolean } },
}))
vi.mock('../../store/homeView', () => ({
  useHomeViewStore: Object.assign(
    (select: (state: Record<string, unknown>) => unknown) => select(hv.state),
    { getState: () => ({ ...hv.state, setControlOpen: () => {}, send: () => {} }) },
  ),
}))

vi.mock('../../hooks/useNotifications', () => ({ useNotifications: () => [] }))
vi.mock('./ControlSheet', () => ({ ControlSheet: () => null }))
vi.mock('../home/LayeredHome', () => ({
  LayeredHome: (props: { night?: boolean; headerTrailing?: React.ReactNode }) => {
    hv.home.props = props
    return <div data-testid="layered-home">{props.headerTrailing}</div>
  },
}))
vi.mock('../../hooks/useTabletLayout', () => ({ useTabletLayout: () => ({ data: { source: 'network' } }) }))
vi.mock('./useHomeViewConfig', () => ({ useHomeViewConfig: () => ({ favorites: [] }) }))
vi.mock('./useFavoriteAreaMemory', () => ({ useFavoriteAreaMemory: () => {} }))
vi.mock('../../hooks/useTileAppearance', () => ({ useTileAppearance: () => ({ appearance: 'auto', tint: 'blue', night: hv.night }) }))
vi.mock('../../hooks/useKioskPresence', () => ({ useKioskPresence: () => {}, usePresenceDensity: () => 'near' }))
vi.mock('../../store/ui', () => ({
  useUIStore: (select: (state: { selectedEntityId: null; setSelectedEntity: () => void }) => unknown) => select({ selectedEntityId: null, setSelectedEntity: () => {} }),
}))
vi.mock('../../lib/kioskDevice', () => ({ getKioskDeviceId: () => 'tablet-test' }))

import { initialPresence } from '../../lib/kioskPresence'
import { HomeViewShell } from './HomeViewShell'

const render = () => renderToStaticMarkup(<HomeViewShell />)
const setPresence = (patch: Partial<ReturnType<typeof initialPresence>>) => {
  hv.night = false
  Object.assign(hv.state, { presence: { ...initialPresence(0), ...patch }, controlOpen: false })
}

describe('HomeViewShell: una sola home a geometria fissa', () => {
  beforeEach(() => setPresence({}))

  it('rende sempre e solo la Casa, con il Centro di controllo nell\'header e nessun controllo dei quadranti', () => {
    const html = render()
    expect(html).toContain('layered-home')
    expect(html).toContain('aria-label="Casa"')
    expect(html).toContain('aria-label="Apri i Controlli"')
    for (const gone of ['hv-surface-faces', 'hv-dots', 'hv-topbar', 'hv-bottombar', 'Quadranti', 'hv-pill']) expect(html).not.toContain(gone)
  })

  it('la Casa è identica in near, far, dim e off: nessuna superficie cambia con la presenza', () => {
    const normalized = () => render().replace(/data-presence="\w+"/, '').replace(' kiosk-burnin-shift', '').replace(/<div class="hv-shield"[^>]*><\/div>/, '').replace(/\s+/g, ' ')
    const reference = normalized()
    for (const mode of ['far', 'dim', 'off'] as const) {
      setPresence({ mode })
      expect(normalized()).toBe(reference)
    }
  })

  it('in dim si applica lo spostamento anti burn-in', () => {
    expect(render()).not.toContain('kiosk-burnin-shift')
    setPresence({ mode: 'dim' })
    expect(render()).toContain('kiosk-burnin-shift')
  })

  it('con la notte attiva la sezione porta data-render-mode="night" e la Casa lo sa', () => {
    expect(render()).not.toContain('data-render-mode')
    hv.night = true
    expect(render()).toContain('data-render-mode="night"')
    expect(hv.home.props?.night).toBe(true)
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
