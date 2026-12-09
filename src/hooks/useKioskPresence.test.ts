import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { KIOSK_ACTIVITY_EVENT } from '../lib/kioskActivity'
import { useHomeViewStore } from '../store/homeView'
import type { WakeReason } from '../lib/kioskWakePolicy'
import { startPresenceDriver, type PresenceEnv } from './useKioskPresence'

const T0 = 1_000_000

describe('binding della presenza (timer finti)', () => {
  let target: EventTarget
  let env: PresenceEnv
  let wake: ReturnType<typeof vi.fn<(reason: WakeReason) => boolean>>
  let stop: () => void

  const start = () => {
    const driver = startPresenceDriver({ target, readEnv: () => env, wake })
    stop = driver.stop
    return driver
  }
  const state = () => useHomeViewStore.getState()

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(T0)
    target = new EventTarget()
    env = { presenceHeld: false, forceWake: false, screenOff: false, dimEnabled: true }
    wake = vi.fn<(reason: WakeReason) => boolean>(() => true)
    useHomeViewStore.setState({ resetAt: 0, controlOpen: false })
  })
  afterEach(() => {
    stop?.()
    vi.useRealTimers()
  })

  it('near → far dopo nearSeconds, → dim dopo idleSeconds; il reset avviene solo entrando in dim', () => {
    start()
    state().setControlOpen(true)
    vi.advanceTimersByTime(50_000)
    expect(state().presence.mode).toBe('far')
    expect(state().resetAt).toBe(0)
    expect(state().controlOpen).toBe(true)
    vi.advanceTimersByTime(135_000)
    expect(state().presence.mode).toBe('dim')
    expect(state().resetAt).toBe(1)
    expect(state().controlOpen).toBe(false)
  })

  it('in near e far la schermata non si azzera mai da sola, nemmeno dopo minuti di uso', () => {
    start()
    for (let i = 0; i < 20; i += 1) {
      vi.advanceTimersByTime(8_000)
      target.dispatchEvent(new Event('pointerdown'))
    }
    expect(state().presence.mode).toBe('near')
    expect(state().resetAt).toBe(0)
  })

  it('con il sensore HA di presenza acceso non si va in dim', () => {
    env.presenceHeld = true
    start()
    vi.advanceTimersByTime(400_000)
    expect(state().presence.mode).toBe('far')
  })

  it('con lo screensaver disattivato non si va mai in dim', () => {
    env.dimEnabled = false
    start()
    vi.advanceTimersByTime(400_000)
    expect(state().presence.mode).toBe('far')
  })

  it('fuori da near un tocco passa dalla policy unica di risveglio e riporta a near', () => {
    start()
    vi.advanceTimersByTime(50_000)
    expect(state().presence.mode).toBe('far')
    target.dispatchEvent(new Event('pointerdown'))
    expect(wake).toHaveBeenCalledWith('touch')
    expect(state().presence.mode).toBe('near')
  })

  it('un segnale di prossimità sveglia solo se la policy lo ammette', () => {
    const driver = start()
    vi.advanceTimersByTime(50_000)
    wake.mockReturnValueOnce(false)
    expect(driver.signal('presence')).toBe(false)
    expect(state().presence.mode).toBe('far')
    expect(driver.signal('presence')).toBe(true)
    expect(state().presence.mode).toBe('near')
  })

  it('l\'attività del kiosk (Fully onMotion, comandi remoti) sveglia, ma non quella causata dal nostro wake', () => {
    const driver = start()
    vi.advanceTimersByTime(50_000)
    wake.mockImplementationOnce(() => { target.dispatchEvent(new Event(KIOSK_ACTIVITY_EVENT)); return false })
    driver.signal('light')
    expect(state().presence.mode).toBe('far') // wake rifiutato: l'evento interno non conta
    target.dispatchEvent(new Event(KIOSK_ACTIVITY_EVENT))
    expect(state().presence.mode).toBe('near')
  })

  it('allerta critica: forceWake tiene near; schermo spento → off, riacceso → near', () => {
    start()
    env.forceWake = true
    vi.advanceTimersByTime(300_000)
    expect(state().presence.mode).toBe('near')
    env.forceWake = false
    env.screenOff = true
    vi.advanceTimersByTime(2_000)
    expect(state().presence.mode).toBe('off')
    env.screenOff = false
    vi.advanceTimersByTime(2_000)
    expect(state().presence.mode).toBe('near')
  })

  it('tastiera: fuori da near il primo tasto sveglia e basta (non arriva al controllo)', () => {
    start()
    vi.advanceTimersByTime(50_000)
    const reached = vi.fn()
    target.addEventListener('keydown', reached)
    const first = new Event('keydown', { cancelable: true })
    target.dispatchEvent(first)
    expect(wake).toHaveBeenCalledWith('touch')
    expect(first.defaultPrevented).toBe(true)
    expect(reached).not.toHaveBeenCalled()
    expect(state().presence.mode).toBe('near')
    target.dispatchEvent(new Event('keydown', { cancelable: true }))
    expect(reached).toHaveBeenCalledTimes(1)
  })
})
