import { describe, expect, it } from 'vitest'
import { createSwipeTracker, startZone, SWIPE_BUTTON_LABELS, type Insets } from './gestures'

const VIEWPORT = { width: 1280, height: 800 }
const track = (insets?: Insets) => createSwipeTracker(() => ({ viewport: VIEWPORT, insets }))

describe('gesti di bordo', () => {
  it('swipe su dalla fascia inferiore rientrata (16–64px) apre la Casa', () => {
    const t = track()
    t.down(640, 800 - 40)
    expect(t.move(640, 800 - 40 - 20)).toBeNull()
    expect(t.move(642, 800 - 40 - 60)).toBe('home')
    // una sola volta per gesto
    expect(t.move(642, 800 - 40 - 120)).toBeNull()
  })

  it('swipe giù dall\'angolo in alto a destra apre il Centro di controllo', () => {
    const t = track()
    t.down(1200, 50)
    expect(t.move(1202, 110)).toBe('control')
  })

  it('un tocco che parte dal bordo fisico (<16px) è ignorato, su ogni lato', () => {
    for (const [x, y] of [[640, 800 - 8], [640, 6], [4, 400], [1276, 400], [1275, 50]] as const) {
      const t = track()
      t.down(x, y)
      expect(t.move(x, y < 400 ? y + 120 : y - 120)).toBeNull()
    }
    expect(startZone(640, 795, VIEWPORT)).toBeNull()
  })

  it('le safe-area spostano la fascia: con 20px di inset il bordo fisico arriva a 36px', () => {
    const insets: Insets = { top: 0, right: 0, bottom: 20, left: 0 }
    expect(startZone(640, 800 - 30, VIEWPORT, insets)).toBeNull()
    expect(startZone(640, 800 - 50, VIEWPORT, insets)).toBe('bottom')
    expect(startZone(640, 800 - 90, VIEWPORT, insets)).toBeNull()
  })

  it('partenza dal centro, direzione sbagliata o movimento orizzontale non sono swipe di bordo', () => {
    const centre = track(); centre.down(640, 400)
    expect(centre.move(640, 300)).toBeNull()
    const wrong = track(); wrong.down(640, 760)
    expect(wrong.move(640, 790)).toBeNull()
    const sideways = track(); sideways.down(640, 760)
    expect(sideways.move(740, 740)).toBeNull()
    expect(sideways.move(740, 600)).toBeNull() // gesto annullato: è del carosello
    const topLeft = track(); topLeft.down(100, 50)
    expect(topLeft.move(100, 160)).toBeNull()
  })

  it('ogni swipe ha un pulsante equivalente con etichetta italiana', () => {
    expect(SWIPE_BUTTON_LABELS).toEqual({ home: 'Casa', control: 'Controlli', faces: 'Quadranti' })
  })
})
