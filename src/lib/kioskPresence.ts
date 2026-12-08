/**
 * Presenza del kiosk — reducer PURO (ADR HomeView §1.2). Nessun DOM, timer o
 * storage: il binding browser (`useKioskPresence`) invia gli eventi e un `tick`.
 *
 * Il risveglio resta UNICO: `wakeKiosk`/`wakeAllowed` di `kioskWakePolicy.ts`
 * (che non si modifica) decide se un segnale di prossimità può accendere lo
 * schermo. Il binding invia `presenceRise`/`fullyMotion` SOLO quando
 * `wakeKiosk(...)` ha risposto `true`; il reducer non rivaluta la policy.
 *
 *   near → far (nessun tocco né segnale da nearSeconds)
 *   far  → dim (nessun tocco da idleSeconds e presenza HA assente)
 *   *    → off (schermo spento) · tocco/segnale/forceWake → near
 */

export type PresenceMode = 'near' | 'far' | 'dim' | 'off'

export interface PresenceConfig {
  /** Secondi senza tocchi/segnali prima di `far`. */
  nearSeconds: number
  /** `screensaver.idleSeconds`: secondi senza tocchi prima di `dim`. */
  idleSeconds: number
}

export const DEFAULT_PRESENCE_CONFIG: PresenceConfig = { nearSeconds: 45, idleSeconds: 180 }

export function presenceConfig(partial?: Partial<PresenceConfig>): PresenceConfig {
  const pick = (value: number | undefined, fallback: number) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback)
  return {
    nearSeconds: pick(partial?.nearSeconds, DEFAULT_PRESENCE_CONFIG.nearSeconds),
    idleSeconds: pick(partial?.idleSeconds, DEFAULT_PRESENCE_CONFIG.idleSeconds),
  }
}

export interface PresenceState {
  mode: PresenceMode
  /** Epoch ms dell'ultimo tocco. */
  lastTouchAt: number
  /** Epoch ms dell'ultimo tocco o segnale di prossimità. */
  lastSignalAt: number
}

export type PresenceEvent =
  | { type: 'touch'; at: number }
  /** Fronte di salita del sensore HA di presenza (già ammesso da `wakeKiosk`). */
  | { type: 'presenceRise'; at: number }
  /** `onMotion` di Fully / prossimità del WebView (già ammesso da `wakeKiosk`). */
  | { type: 'fullyMotion'; at: number }
  /** `presenceHeld`: il sensore HA di presenza è ancora acceso (impedisce `dim`). */
  | { type: 'tick'; at: number; presenceHeld?: boolean }
  | { type: 'screenOff'; at: number }
  | { type: 'screenOn'; at: number }
  /** Allerta critica o camera a schermo pieno: forza `near`. */
  | { type: 'forceWake'; at: number }

export function initialPresence(at: number): PresenceState {
  return { mode: 'near', lastTouchAt: at, lastSignalAt: at }
}

/** Il primo tocco in `far`/`dim`/`off` sveglia soltanto: non aziona la tessera sotto il dito. */
export function firstTouchWakesOnly(state: PresenceState): boolean {
  return state.mode !== 'near'
}

/** Densità della superficie (§5): `near` = vicino, tutto il resto = lontano. */
export function presenceDensity(state: PresenceState): 'near' | 'far' {
  return state.mode === 'near' ? 'near' : 'far'
}

function wake(state: PresenceState, at: number, touch: boolean): PresenceState {
  return {
    ...state,
    mode: 'near',
    lastTouchAt: touch ? at : state.lastTouchAt,
    lastSignalAt: at,
  }
}

export function presenceReducer(state: PresenceState, event: PresenceEvent, config: PresenceConfig = DEFAULT_PRESENCE_CONFIG): PresenceState {
  switch (event.type) {
    case 'touch':
    case 'screenOn':
    case 'forceWake':
      // screenOn e forceWake azzerano anche il conto del tocco: lo schermo appena acceso non deve spegnersi subito.
      return wake(state, event.at, true)
    case 'presenceRise':
    case 'fullyMotion':
      // Un segnale di prossimità sveglia da far/dim/off ma non finge un tocco: `dim` dipende solo dai tocchi.
      return state.mode === 'near' ? { ...state, lastSignalAt: event.at } : wake(state, event.at, false)
    case 'screenOff':
      return { ...state, mode: 'off' }
    case 'tick': {
      if (state.mode === 'off') return state
      const idleMs = event.at - state.lastTouchAt
      const quietMs = event.at - Math.max(state.lastTouchAt, state.lastSignalAt)
      let mode = state.mode
      // Un solo passo per tick: near → far, poi (al tick dopo) far → dim.
      if (mode === 'near') { if (quietMs >= config.nearSeconds * 1000) mode = 'far' }
      else if (mode === 'far' && idleMs >= config.idleSeconds * 1000 && !event.presenceHeld) mode = 'dim'
      return mode === state.mode ? state : { ...state, mode }
    }
  }
}
