import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

const callService = vi.fn()
const performEntityAction = vi.fn()
vi.mock('../../api/ha-websocket', () => ({ callService: (...args: unknown[]) => callService(...args) }))
vi.mock('../../lib/entityActions', () => ({ performEntityAction: (...args: unknown[]) => performEntityAction(...args) }))

import { WakeShield } from './WakeShield'
import { handleShieldPointerDown, suppressNextClick } from './wakeShieldLogic'

function fakeEvent() {
  return { preventDefault: vi.fn(), stopPropagation: vi.fn() }
}

describe('WakeShield', () => {
  it('è montato solo quando non si è in near', () => {
    expect(renderToStaticMarkup(<WakeShield active={false} onWake={() => {}} />)).toBe('')
    expect(renderToStaticMarkup(<WakeShield active onWake={() => {}} />)).toContain('hv-shield')
  })

  it('il primo tocco sveglia e basta: nessun callService / performEntityAction, tocco non propagato', () => {
    const target = new EventTarget()
    const wake = vi.fn()
    const onWake = vi.fn()
    const event = fakeEvent()
    handleShieldPointerDown(event, { wake, onWake, clickTarget: target })
    expect(wake).toHaveBeenCalledTimes(1)
    expect(onWake).toHaveBeenCalledTimes(1)
    expect(event.stopPropagation).toHaveBeenCalled()
    expect(event.preventDefault).toHaveBeenCalled()
    expect(callService).not.toHaveBeenCalled()
    expect(performEntityAction).not.toHaveBeenCalled()
  })

  it('il click successivo è soppresso una sola volta, poi il successivo passa', () => {
    const target = new EventTarget()
    handleShieldPointerDown(fakeEvent(), { wake: () => true, onWake: () => {}, clickTarget: target })
    const first = new Event('click', { cancelable: true })
    target.dispatchEvent(first)
    expect(first.defaultPrevented).toBe(true)
    const second = new Event('click', { cancelable: true })
    target.dispatchEvent(second)
    expect(second.defaultPrevented).toBe(false)
  })

  it('la soppressione scade da sola se il click non arriva', () => {
    vi.useFakeTimers()
    const target = new EventTarget()
    suppressNextClick(target, 700)
    vi.advanceTimersByTime(701)
    const late = new Event('click', { cancelable: true })
    target.dispatchEvent(late)
    expect(late.defaultPrevented).toBe(false)
    vi.useRealTimers()
  })
})
