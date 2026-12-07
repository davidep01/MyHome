import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHoldController } from './holdController'

describe('momentary-hold (cancello a impulso)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())
  const make = (disabled = false) => {
    const onActivate = vi.fn(), onHint = vi.fn(), onHoldingChange = vi.fn()
    const ctl = createHoldController({ durationMs: 900, isDisabled: () => disabled, onActivate, onHint, onHoldingChange })
    return { ctl, onActivate, onHint, onHoldingChange }
  }

  it('il tap breve non agisce e mostra il suggerimento', () => {
    const { ctl, onActivate, onHint } = make()
    ctl.begin()
    vi.advanceTimersByTime(150)
    ctl.release(true)
    vi.advanceTimersByTime(2000)
    expect(onActivate).not.toHaveBeenCalled()
    expect(onHint).toHaveBeenCalledTimes(1)
  })

  it('la pressione di 900ms invia l’azione una volta sola, senza suggerimento', () => {
    const { ctl, onActivate, onHint } = make()
    ctl.begin()
    vi.advanceTimersByTime(899)
    expect(onActivate).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onActivate).toHaveBeenCalledTimes(1)
    ctl.release(true)
    expect(onActivate).toHaveBeenCalledTimes(1)
    expect(onHint).not.toHaveBeenCalled()
  })

  it('uscire dal bottone (annulla) non agisce né suggerisce; disabilitato non parte', () => {
    const a = make()
    a.ctl.begin(); a.ctl.release(false); vi.advanceTimersByTime(1000)
    expect(a.onActivate).not.toHaveBeenCalled(); expect(a.onHint).not.toHaveBeenCalled()
    const b = make(true)
    b.ctl.begin(); vi.advanceTimersByTime(1000)
    expect(b.onActivate).not.toHaveBeenCalled()
  })
})
