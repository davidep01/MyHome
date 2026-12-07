vi.mock('../../hooks/useTabletLayout', () => ({ useTabletLayout: () => ({ data: undefined }) }))
vi.mock('../../hooks/useGuestMode', () => ({ useGuestMode: () => false }))
import { renderToStaticMarkup } from 'react-dom/server'
import { isValidElement, type ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

// Ambiente node (niente jsdom): lo store UI legge `window.location` all'import.
vi.hoisted(() => {
  const g = globalThis as unknown as Record<string, unknown>
  if (!g.window) g.window = { location: { pathname: '/kiosk' }, addEventListener: () => {}, removeEventListener: () => {} }
})
// Il rendering statico usa lo snapshot "server" di zustand (stato iniziale):
// l'entità si legge direttamente dallo store.
vi.mock('../../hooks/useHAEntity', async () => {
  const { useEntityStore: store } = await import('../../store/entities')
  return { useHAEntity: (id: string) => store.getState().entities[id], useHAConnected: () => true }
})
import { Lightbulb } from 'lucide-react'
import type { HassEntity } from 'home-assistant-js-websocket'
import { WidgetCardIconButton, WidgetCardHoldIconButton, WidgetCardShell } from './WidgetCardBase'
import { WidgetCardFactory } from './WidgetCardFactory'
import { LightDetail } from '../contextual/LightDetail'
import { GenericDetail } from '../contextual/GenericDetail'
import { availabilityLabel } from '../../lib/cardAvailability'
import { cardTypeScale, CARD_LABEL_MIN_PX } from '../../design/typography'
import { sharedNowSubscribers, SHARED_NOW_TICK_MS } from '../../hooks/useSharedNow'
import { useEntityStore } from '../../store/entities'
import type { RoomEntity } from '../../api/backend'

// Vitest non carica il CSS come stringa (`?raw` → ''): lo leggiamo dal disco.
// Import dinamico non tipizzato: il tsconfig dell'app non include i tipi di Node.
const nodeFs = await import(/* @vite-ignore */ ['node', 'fs'].join(':')) as { readFileSync: (path: URL, encoding: 'utf8') => string }
const css = nodeFs.readFileSync(new URL('../../index.css', import.meta.url), 'utf8')

function hass(entity_id: string, state: string, attributes: Record<string, unknown> = {}, last_changed = '2026-12-07T09:00:00Z'): HassEntity {
  return { entity_id, state, attributes, last_changed, last_updated: last_changed, context: { id: '', parent_id: null, user_id: null } }
}
function subject(entityId: string, label: string, type: RoomEntity['type']): RoomEntity {
  return { id: entityId, roomId: 'auto', entityId, label, type, sortOrder: 0 }
}
function renderCard(entity: HassEntity, room: RoomEntity) {
  useEntityStore.setState({ entities: { [entity.entity_id]: entity } })
  return renderToStaticMarkup(<WidgetCardFactory entity={room} size="M" />)
}

afterEach(() => { useEntityStore.setState({ entities: {} }) })

describe('icona-pulsante della tessera (K11)', () => {
  it('espone aria-pressed e un nome parlante', () => {
    const on = renderToStaticMarkup(<WidgetCardIconButton Icon={Lightbulb} label="Spegni Luce cucina" active onPress={() => {}} />)
    expect(on).toContain('aria-pressed="true"')
    expect(on).toContain('aria-label="Spegni Luce cucina"')
    expect(on).toContain('is-on')
    const off = renderToStaticMarkup(<WidgetCardIconButton Icon={Lightbulb} label="Accendi Luce cucina" onPress={() => {}} />)
    expect(off).toContain('aria-pressed="false"')
    expect(off).not.toContain('is-on')
  })

  it('il click chiama l’azione senza propagare alla tessera', () => {
    const onPress = vi.fn()
    const el = WidgetCardIconButton({ Icon: Lightbulb, label: 'Accendi', onPress }) as ReactElement<{ onClick: (e: { stopPropagation: () => void }) => void }>
    expect(isValidElement(el)).toBe(true)
    const stop = vi.fn()
    el.props.onClick({ stopPropagation: stop })
    expect(onPress).toHaveBeenCalledTimes(1)
    expect(stop).toHaveBeenCalled()
  })

  it('nella tessera di una luce l’icona è il toggle, non c’è uno switch iOS', () => {
    const html = renderCard(hass('light.cucina', 'off', { supported_color_modes: ['onoff'] }), subject('light.cucina', 'Luce cucina', 'light'))
    expect(html).toContain('widget-card-icon-btn')
    expect(html).toContain('aria-label="Accendi Luce cucina"')
    expect(html).toContain('aria-pressed="false"')
    expect(html).not.toContain('role="switch"')
    expect(html).not.toContain('lg-toggle')
  })

  it('il cancello a impulso ha etichetta con verbo e descrizione della pressione prolungata', () => {
    const html = renderToStaticMarkup(<WidgetCardHoldIconButton Icon={Lightbulb} label="Apri Cancello" onActivate={() => {}} onHint={() => {}} />)
    expect(html).toContain('aria-label="Apri Cancello, tieni premuto"')
    expect(html).toContain('aria-description')
    expect(html).not.toContain('aria-pressed')
  })
})

describe('cancello momentary-hold: mai un toggle', () => {
  it('la tessera non ha toggle e il tap sull’icona non agisce', () => {
    const html = renderCard(hass('switch.cancello', 'off'), subject('switch.cancello', 'Cancello', 'lock'))
    expect(html).toContain('aria-label="Apri Cancello, tieni premuto"')
    expect(html).not.toContain('aria-pressed')
    expect(html).not.toContain('role="switch"')
    expect(html).toContain('Apri · tieni premuto')
  })
})

describe('luce accesa nel dettaglio: stesso colore della tessera', () => {
  it('usa l’ambra di categoria, non il verde', () => {
    const html = renderToStaticMarkup(<LightDetail entity={hass('light.cucina', 'on', { brightness: 200, supported_color_modes: ['brightness'] })} />)
    expect(html).toContain('--toggle-color:var(--offline-amber)')
    expect(html).not.toContain('ok-green')
    expect(html).toContain('Accesa')
  })
  it('il dettaglio generico di una presa usa il colore della tessera', () => {
    const html = renderToStaticMarkup(<GenericDetail entity={hass('switch.presa', 'on', { current_power_w: 12 })} />)
    expect(html).toContain('--toggle-color')
  })
})

describe('disponibilità (tick condiviso + etichetta)', () => {
  it('etichette: unavailable con durata, unknown senza durata', () => {
    const now = Date.parse('2026-12-07T12:00:00Z')
    expect(availabilityLabel({ availability: 'unavailable', unavailableSince: '2026-12-07T09:00:00Z' }, now)).toBe('Non raggiungibile da 3 h')
    expect(availabilityLabel({ availability: 'unknown' }, now)).toBe('Stato sconosciuto')
    expect(availabilityLabel({}, now)).toBeNull()
  })
  it('il tick condiviso è lento (>= 30 s) e senza abbonati non ha timer', () => {
    expect(SHARED_NOW_TICK_MS).toBeGreaterThanOrEqual(30_000)
    expect(sharedNowSubscribers()).toBe(0)
  })
})

describe('tessera muta', () => {
  it('mostra l’etichetta con glifo, il comando è aria-disabled e il dettaglio resta apribile', () => {
    const html = renderToStaticMarkup(
      <WidgetCardShell title="Luce cucina" isUnavailable unavailableLabel="Non raggiungibile da 3 h" onClick={() => {}}
        unavailableCommand={<WidgetCardIconButton Icon={Lightbulb} label="Accendi Luce cucina" unavailable onPress={() => {}} />} />,
    )
    expect(html).toContain('Non raggiungibile da 3 h')
    expect(html).toContain('widget-card-availability')
    expect(html).toContain('aria-disabled="true"')
    expect(html).toContain('widget-card-primary-action')
  })
  it('il comando disattivato non agisce al tap', () => {
    const onPress = vi.fn()
    const el = WidgetCardIconButton({ Icon: Lightbulb, label: 'Accendi', unavailable: true, onPress }) as ReactElement<{ onClick: (e: { stopPropagation: () => void }) => void; 'aria-pressed'?: boolean }>
    el.props.onClick({ stopPropagation: () => {} })
    expect(onPress).not.toHaveBeenCalled()
    expect(el.props['aria-pressed']).toBeUndefined()
  })
  it('nella factory una luce irraggiungibile mostra la durata e non espone un toggle attivo', () => {
    const html = renderCard(hass('light.cucina', 'unavailable', {}, new Date(Date.now() - 3.5 * 3_600_000).toISOString()), subject('light.cucina', 'Luce cucina', 'light'))
    expect(html).toContain('Non raggiungibile da 3 h')
    expect(html).toContain('aria-disabled="true"')
    expect(html).not.toContain('aria-pressed')
  })
})

describe('scala tipografica per taglia (K05)', () => {
  it('i valori CSS coincidono con cardTypeScale e nulla scende sotto i minimi', () => {
    expect(css).toContain('--card-value-size: 20px; --card-value-lh: 28px;')
    expect(css).toContain('--card-value-size: 17px; --card-value-lh: 22px;')
    expect(css).toContain('--card-value-size: 24px; --card-value-lh: 34px;')
    expect(css).toContain('--card-name-size: 15px;')
    expect(css).toContain('--card-label-size: 12px;')
    for (const t of Object.values(cardTypeScale)) {
      expect(t.name[0]).toBeGreaterThanOrEqual(15)
      expect(t.state[0]).toBeGreaterThanOrEqual(CARD_LABEL_MIN_PX)
      expect(t.value[0]).toBeGreaterThanOrEqual(17)
    }
    expect(cardTypeScale.S.value).toEqual([17, 22]); expect(cardTypeScale.M.value).toEqual([20, 28]); expect(cardTypeScale.XL.value).toEqual([24, 34])
  })
})

describe('contratto token della tessera', () => {
  it('ogni token è definito sia in light sia in dark', () => {
    const root = css.slice(css.indexOf(':root {'), css.indexOf('html.dark {'))
    const dark = css.slice(css.indexOf('html.dark {'), css.indexOf('/* ===', css.indexOf('html.dark {')))
    for (const token of ['--tile-off-bg', '--tile-on-bg', '--tile-primary', '--tile-secondary', '--tile-icon-off', '--tile-on-primary', '--tile-on-secondary']) {
      expect(root).toContain(`${token}:`)
      expect(dark).toContain(`${token}:`)
    }
  })
})
