import { useEffect, useRef } from 'react'
import type { KioskSettings } from '../api/backend'
import { KIOSK_ACTIVITY_EVENT, reportKioskScreensaver } from '../lib/kioskActivity'
import { presenceConfig, presenceDensity } from '../lib/kioskPresence'
import { wakeAllowed, wakeKiosk, type WakeReason } from '../lib/kioskWakePolicy'
import { useEntityStore } from '../store/entities'
import { useFullyKioskStore } from '../store/fullyKiosk'
import { useHomeViewStore } from '../store/homeView'
import { useThemeStore } from '../store/theme'

/** Tick lento: basta per `nearSeconds`/`idleSeconds`/`returnToFaceSeconds`; il reducer non cambia stato → nessun render. */
export const PRESENCE_TICK_MS = 2000
const DEFAULT_AMBIENT_BRIGHTNESS = 28

export interface PresenceEnv {
  /** Il sensore HA di presenza è acceso: impedisce `dim`. */
  presenceHeld: boolean
  /** Allerta critica o camera a schermo pieno: forza `near`. */
  forceWake: boolean
  /** Schermo spento da Fully o da `manualScreenOffUntil`. */
  screenOff: boolean
  /** `screensaver.enabled !== false`. */
  dimEnabled: boolean
}

export type PresenceSignal = Extract<WakeReason, 'presence' | 'motion' | 'light' | 'proximity'>

export interface PresenceDriverOptions {
  target: EventTarget
  readEnv: () => PresenceEnv
  /** `wakeKiosk`: la policy di risveglio resta unica (ADR §1.2). */
  wake?: (reason: WakeReason) => boolean
  now?: () => number
  tickMs?: number
}

export interface PresenceDriver {
  /** Segnale di prossimità: avvisa il reducer SOLO se la policy lo ammette. */
  signal: (reason: PresenceSignal) => boolean
  /** Riallinea subito schermo on/off (senza aspettare il tick). */
  sync: () => void
  stop: () => void
}

/**
 * Binding browser del reducer di presenza, senza React: timer a tick lento, eventi
 * di tocco/tastiera, attività del kiosk (Fully `onMotion`, comandi remoti,
 * doorbell…). Testabile con `EventTarget` e timer finti.
 */
export function startPresenceDriver(options: PresenceDriverOptions): PresenceDriver {
  const { target, readEnv, wake = wakeKiosk, now = Date.now, tickMs = PRESENCE_TICK_MS } = options
  const store = useHomeViewStore
  let inOwnWake = false
  store.getState().reset(now())

  const ownWake = (reason: WakeReason): boolean => {
    inOwnWake = true // il nostro wake emette l'evento di attività: non va riletto come segnale esterno
    try { return wake(reason) } finally { inOwnWake = false }
  }

  const sync = () => {
    const at = now()
    const env = readEnv()
    const { mode } = store.getState().presence
    if (env.screenOff) { if (mode !== 'off') store.getState().send({ type: 'screenOff', at }) }
    else if (mode === 'off') store.getState().send({ type: 'screenOn', at })
  }

  const tick = () => {
    sync()
    const at = now()
    const env = readEnv()
    if (env.forceWake) store.getState().send({ type: 'forceWake', at })
    else store.getState().send({ type: 'tick', at, presenceHeld: env.presenceHeld || !env.dimEnabled })
  }

  const onTouch = () => {
    // Fallback: in `far`/`dim`/`off` il primo tocco lo cattura il WakeShield (che si ferma prima di qui).
    if (store.getState().presence.mode !== 'near') ownWake('touch')
    store.getState().send({ type: 'touch', at: now() })
  }
  // Tastiera: come il tocco, il primo tasto fuori da `near` sveglia e basta (capture: non arriva al controllo a fuoco).
  const onKey = (event: Event) => {
    if (store.getState().presence.mode !== 'near') {
      event.preventDefault()
      event.stopPropagation()
      event.stopImmediatePropagation()
      ownWake('touch')
    }
    store.getState().send({ type: 'touch', at: now() })
  }
  const onActivity = () => { if (!inOwnWake) store.getState().send({ type: 'fullyMotion', at: now() }) }

  target.addEventListener('pointerdown', onTouch, { passive: true } as AddEventListenerOptions)
  target.addEventListener('keydown', onKey, true)
  target.addEventListener(KIOSK_ACTIVITY_EVENT, onActivity)
  const timer = setInterval(tick, tickMs)

  return {
    signal: (reason) => {
      if (!ownWake(reason)) return false
      store.getState().send({ type: reason === 'presence' ? 'presenceRise' : 'fullyMotion', at: now() })
      return true
    },
    sync,
    stop: () => {
      clearInterval(timer)
      target.removeEventListener('pointerdown', onTouch)
      target.removeEventListener('keydown', onKey, true)
      target.removeEventListener(KIOSK_ACTIVITY_EVENT, onActivity)
    },
  }
}

interface ProximitySensorLike {
  near?: boolean
  addEventListener: (type: 'reading' | 'error', listener: () => void) => void
  start: () => void
  stop: () => void
}

export interface UseKioskPresenceOptions {
  wakeEntityId?: string
  settings?: KioskSettings['screensaver']
  nearSeconds?: number
  returnToFaceSeconds?: number
  forceWake?: boolean
}

/**
 * Presenza del kiosk (ADR HomeView §1.2): sostituisce la logica idle/presenza di
 * `AmbientLayer`. Alimenta `useHomeViewStore` (near/far/dim/off + ritorno al
 * quadrante). In `dim` abbassa la luminosità tramite il bridge Fully già esistente
 * (`reportKioskScreensaver`); l'anti burn-in è `kiosk-burnin-shift` sulla shell.
 */
export function useKioskPresence({ wakeEntityId, settings, nearSeconds, returnToFaceSeconds, forceWake = false }: UseKioskPresenceOptions): void {
  const dimEnabled = settings?.enabled !== false
  const brightness = settings?.brightness ?? DEFAULT_AMBIENT_BRIGHTNESS
  const envRef = useRef({ forceWake, dimEnabled, wakeEntityId })
  useEffect(() => { envRef.current = { forceWake, dimEnabled, wakeEntityId } })

  useEffect(() => {
    useHomeViewStore.getState().setConfig(presenceConfig({ nearSeconds, idleSeconds: settings?.idleSeconds, returnToFaceSeconds }))
  }, [nearSeconds, settings?.idleSeconds, returnToFaceSeconds])

  useEffect(() => {
    const driver = startPresenceDriver({
      target: window,
      readEnv: () => {
        const env = envRef.current
        const fully = useFullyKioskStore.getState()
        return {
          presenceHeld: Boolean(env.wakeEntityId && useEntityStore.getState().entities[env.wakeEntityId]?.state === 'on'),
          forceWake: env.forceWake,
          screenOff: fully.screenOn === false || fully.manualScreenOffUntil > Date.now(),
          dimEnabled: env.dimEnabled,
        }
      },
    })

    // Presenza HA: il fronte di salita del sensore equivale a un segnale di prossimità.
    const disposers: Array<() => void> = []
    if (wakeEntityId) {
      if (useEntityStore.getState().entities[wakeEntityId]?.state === 'on') driver.signal('presence')
      disposers.push(useEntityStore.subscribe((state, prev) => {
        if (state.entities[wakeEntityId]?.state === 'on' && prev.entities[wakeEntityId]?.state !== 'on') driver.signal('presence')
      }))
      // Fine dello spegnimento manuale con qualcuno ancora presente: si riaccende.
      let holdTimer: ReturnType<typeof setTimeout> | undefined
      const scheduleHoldExpiry = () => {
        clearTimeout(holdTimer)
        const remaining = useFullyKioskStore.getState().manualScreenOffUntil - Date.now()
        if (remaining > 0) holdTimer = setTimeout(() => {
          const ha = useEntityStore.getState()
          if (ha.connected && ha.entities[wakeEntityId]?.state === 'on') driver.signal('presence')
        }, remaining + 1)
      }
      scheduleHoldExpiry()
      disposers.push(() => clearTimeout(holdTimer))
      disposers.push(useFullyKioskStore.subscribe((state, prev) => {
        if (state.manualScreenOffUntil !== prev.manualScreenOffUntil) scheduleHoldExpiry()
      }))
    }
    // Schermo acceso/spento da Fully: riallineamento immediato.
    disposers.push(useFullyKioskStore.subscribe((state, prev) => {
      if (state.screenOn !== prev.screenOn || state.manualScreenOffUntil !== prev.manualScreenOffUntil) driver.sync()
    }))

    // Sensore luce: un BALZO di lux (luce accesa, ombra che passa) è un segnale; la deriva lenta (alba) no.
    let prevLux: number | null = null
    disposers.push(useThemeStore.subscribe((s) => {
      const lux = s.lastLux
      if (lux == null) return
      if (prevLux != null) {
        const jump = lux - prevLux
        if (jump > 12 || (prevLux >= 1 && lux / prevLux >= 2.5 && jump > 4)) driver.signal('light')
      }
      prevLux = lux
    }))

    // Prossimità del WebView, se esposta.
    const Ctor = (window as { ProximitySensor?: new (opts?: { frequency?: number }) => ProximitySensorLike }).ProximitySensor
    if (typeof Ctor === 'function') {
      let sensor: ProximitySensorLike | null = null
      try {
        sensor = new Ctor({ frequency: 2 })
        sensor.addEventListener('reading', () => { if (sensor?.near) driver.signal('proximity') })
        sensor.addEventListener('error', () => { try { sensor?.stop() } catch { /* sensore non disponibile */ } })
        sensor.start()
        disposers.push(() => { try { sensor?.stop() } catch { /* noop */ } })
      } catch {
        try { sensor?.stop() } catch { /* noop */ }
      }
    }

    // Documento di nuovo visibile (schermo riacceso): conta come segnale se la policy lo ammette.
    const onVisibility = () => {
      const fully = useFullyKioskStore.getState()
      if (document.visibilityState === 'visible' && wakeAllowed('presence', fully.manualScreenOffUntil, fully.emergencyActive)) {
        useHomeViewStore.getState().send({ type: 'fullyMotion', at: Date.now() })
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      driver.stop()
      disposers.forEach((dispose) => dispose())
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [wakeEntityId])

  // Allerta critica / camera a schermo pieno: schermo acceso e `near` subito.
  useEffect(() => {
    if (!forceWake) return
    wakeKiosk('emergency')
    useHomeViewStore.getState().send({ type: 'forceWake', at: Date.now() })
  }, [forceWake])

  // `dim`: luminosità screensaver via bridge Fully (già esistente) e riposo degli aggiornamenti.
  const mode = useHomeViewStore((state) => state.presence.mode)
  const dim = dimEnabled && mode === 'dim' && !forceWake
  useEffect(() => {
    document.documentElement.classList.toggle('kiosk-idle', dim)
    reportKioskScreensaver(dim, brightness)
    return () => {
      document.documentElement.classList.remove('kiosk-idle')
      if (dim) reportKioskScreensaver(false, brightness)
    }
  }, [dim, brightness])
}

/** Densità della superficie: `near` = vicino, tutto il resto = lontano (§5). */
export function usePresenceDensity(): 'near' | 'far' {
  return useHomeViewStore((state) => presenceDensity(state.presence))
}
