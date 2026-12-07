import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

const mode = vi.hoisted(() => ({ guest: true }))
vi.mock('../../hooks/useGuestMode', () => ({ useGuestMode: () => mode.guest }))
import { PersonalOnly } from './PersonalOnly'
import { TimelineSheet } from '../home/layers/TimelineSheet'

describe('privacy ospiti', () => {
  it('smonta i dati personali senza montare query o effetti figli', () => {
    mode.guest = true
    const Child = () => { throw new Error('Dati personali montati') }
    expect(renderToStaticMarkup(<PersonalOnly><Child /></PersonalOnly>)).toBe('')
    // Il contenuto normale richiede un QueryClient: se montasse, questo test fallirebbe.
    expect(renderToStaticMarkup(<TimelineSheet open onClose={() => {}} />)).toBe('')
  })
  it('ripristina il contenuto quando la modalità viene disattivata', () => {
    mode.guest = false
    expect(renderToStaticMarkup(<PersonalOnly><p>Calendario personale</p></PersonalOnly>)).toContain('Calendario personale')
  })
})
