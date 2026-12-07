import { afterEach, describe, expect, it, vi } from 'vitest'
import { startMinuteRefresh } from './minuteRefresh'

describe('aggiornamento in dim', () => {
  afterEach(() => vi.useRealTimers())
  it('al massimo un aggiornamento al minuto (più quello iniziale)', () => {
    vi.useFakeTimers()
    let value = 0
    const apply = vi.fn()
    const stop = startMinuteRefresh(() => value, apply)
    vi.advanceTimersByTime(1)
    expect(apply).toHaveBeenCalledTimes(1)
    for (let i = 0; i < 100; i += 1) { value += 1; vi.advanceTimersByTime(500) } // 50 s di cambiamenti continui
    expect(apply).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(10_000)
    expect(apply).toHaveBeenCalledTimes(2)
    expect(apply).toHaveBeenLastCalledWith(value)
    stop()
    vi.advanceTimersByTime(120_000)
    expect(apply).toHaveBeenCalledTimes(2)
  })
})
