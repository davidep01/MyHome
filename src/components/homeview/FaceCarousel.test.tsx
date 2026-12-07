import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { FaceConfig } from '../../api/backend'
vi.mock('./faces/HomeModularFace', () => ({ HomeModularFace: () => null }))
vi.mock('./faces/WeatherFace', () => ({ WeatherFace: () => null }))
vi.mock('./faces/PhotoFace', () => ({ PhotoFace: () => null }))
vi.mock('./faces/CalendarFace', () => ({ CalendarFace: () => null }))
vi.mock('./faces/HomeCameraFace', () => ({ HomeCameraFace: () => null }))

import { FaceCarousel } from './FaceCarousel'
import { PageDots } from './PageDots'
import { FALLBACK_FACE, renderableFaces } from './faceRegistry'

const faces = (n: number): FaceConfig[] => Array.from({ length: n }, (_, i) => ({ id: `f${i}`, kind: 'clock' as const }))

describe('FaceCarousel', () => {
  it('monta al massimo 3 quadranti con 8 configurati', () => {
    const html = renderToStaticMarkup(<FaceCarousel faces={faces(8)} index={4} onIndexChange={() => {}} renderFace={(face) => <i>{face.id}</i>} />)
    expect(html.match(/aria-roledescription="quadrante"/g)).toHaveLength(3)
    expect(html).toContain('<i>f3</i>')
    expect(html).toContain('<i>f5</i>')
    expect(html).not.toContain('<i>f0</i>')
  })

  it('ruolo ed etichetta: «Quadrante 2 di 3: Orologio»; i vicini sono nascosti alla tecnologia assistiva', () => {
    const html = renderToStaticMarkup(<FaceCarousel faces={faces(3)} index={1} onIndexChange={() => {}} renderFace={() => null} />)
    expect(html).toContain('aria-roledescription="carosello"')
    expect(html).toContain('aria-label="Quadrante 2 di 3: Orologio"')
    expect(html.match(/aria-hidden="true"/g)).toHaveLength(2)
  })

  it('Modular è sempre disponibile; i quadranti che richiedono dati sono filtrati se mancano', () => {
    const mixed: FaceConfig[] = [{ id: 'a', kind: 'homeModular' }, { id: 'b', kind: 'clock' }, { id: 'c', kind: 'weather' }, { id: 'd', kind: 'homeCamera' }, { id: 'e', kind: 'modular' }, { id: 'f', kind: 'photos' }]
    expect(renderableFaces(mixed).map((f) => f.id)).toEqual(['a', 'b', 'e'])
    expect(renderableFaces(mixed, new Set(['weather', 'photos'])).map((f) => f.id)).toEqual(['a', 'b', 'c', 'e', 'f'])
    expect(renderableFaces(mixed, new Set(['homeCamera'])).map((f) => f.id)).toEqual(['a', 'b', 'd', 'e'])
    expect(renderableFaces([{ id: 'a', kind: 'weather' }])).toEqual([FALLBACK_FACE])
  })
})

describe('PageDots', () => {
  it('un pulsante per quadrante (max 8), etichettato, con il corrente marcato; sotto 2 non si mostra', () => {
    const html = renderToStaticMarkup(<PageDots faces={faces(12)} index={1} onSelect={() => {}} />)
    expect(html.match(/<button/g)).toHaveLength(8)
    expect(html).toContain('aria-label="Quadrante 2 di 12: Orologio"')
    expect(html.match(/aria-current="true"/g)).toHaveLength(1)
    expect(renderToStaticMarkup(<PageDots faces={faces(1)} index={0} onSelect={() => {}} />)).toBe('')
  })
})
