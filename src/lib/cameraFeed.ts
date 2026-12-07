/**
 * Stato dei flussi camera condiviso da kiosk e Apple TV. Modulo PURO (nessun
 * DOM/timer: il chiamante inoltra eventi e `tick`), eseguibile in JavaScriptCore.
 *
 *   connecting -> live | snapshot | lost
 *   live       -> lost (stallo/errore)         [live: avanzamento verificato]
 *   snapshot   -> live | lost
 *   lost       -> connecting (backoff) | snapshot | live
 *   *          -> paused (fuori vista, schermo spento, overlay) ; paused -> connecting
 * «In diretta» è ammesso SOLO in `live`, cioè dopo un avanzamento verificato.
 */
import { cameraTransportPolicy } from './cameraTransport'

export type CameraPlatform = 'tablet' | 'tv'
export type CameraLiveTransport = 'webrtc' | 'hls' | 'mjpeg'
export type CameraContext = 'grid' | 'fullscreen'

export type CameraFeedState =
  | { kind: 'connecting'; since: number; /** tentativi falliti dall'ultimo live (backoff) */ attempts?: number }
  | { kind: 'live'; transport: CameraLiveTransport; since: number; lastAdvanceAt: number }
  | { kind: 'snapshot'; at: number | null; attempts?: number }
  | { kind: 'lost'; since: number; retryAt: number; attempts: number }
  | { kind: 'paused' }

export type CameraFeedEvent =
  | { type: 'start'; now: number }
  | { type: 'advance'; transport: CameraLiveTransport; now: number }
  | { type: 'snapshot'; at: number | null }
  | { type: 'failure'; now: number; jitter?: number }
  | { type: 'pause' }
  | { type: 'tick'; now: number; negotiationMs?: number; jitter?: number }

/** Bit STREAM di `CameraEntityFeature`. */
export const CAMERA_FEATURE_STREAM = 2

export const CAMERA_STALL_MS = 10_000
export const CAMERA_NEGOTIATION_MS = 20_000
export const CAMERA_RETRY_BASE_MS = 12_000
export const CAMERA_RETRY_MAX_MS = 60_000

export function cameraFeedInitial(): CameraFeedState {
  return { kind: 'paused' }
}

function attemptsOf(state: CameraFeedState): number {
  return state.kind === 'lost' ? state.attempts : state.kind === 'connecting' || state.kind === 'snapshot' ? (state.attempts ?? 0) : 0
}

function retryDelay(attempts: number, jitter = 0): number {
  const base = Math.min(CAMERA_RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1), CAMERA_RETRY_MAX_MS)
  return Math.round(base * (1 + 0.25 * Math.min(1, Math.max(0, jitter))))
}

export function cameraFeedReduce(state: CameraFeedState, event: CameraFeedEvent): CameraFeedState {
  switch (event.type) {
    case 'pause':
      return { kind: 'paused' }
    case 'start':
      if (state.kind === 'paused') return { kind: 'connecting', since: event.now, attempts: 0 }
      return state.kind === 'lost' ? { kind: 'connecting', since: event.now, attempts: state.attempts } : state
    case 'advance':
      if (state.kind === 'paused') return state
      if (state.kind === 'live') return { ...state, transport: event.transport, lastAdvanceAt: event.now }
      return { kind: 'live', transport: event.transport, since: event.now, lastAdvanceAt: event.now }
    case 'snapshot':
      // Gli snapshot non sostituiscono mai una diretta verificata.
      return state.kind === 'connecting' || state.kind === 'snapshot' || state.kind === 'lost'
        ? { kind: 'snapshot', at: event.at, attempts: attemptsOf(state) }
        : state
    case 'failure': {
      if (state.kind === 'paused') return state
      // Il backoff cresce a ogni fallimento e si azzera solo dopo un live riuscito.
      const attempts = attemptsOf(state) + 1
      const since = state.kind === 'lost' ? state.since : event.now
      return { kind: 'lost', since, attempts, retryAt: event.now + retryDelay(attempts, event.jitter) }
    }
    case 'tick': {
      if (state.kind === 'live' && event.now - state.lastAdvanceAt >= CAMERA_STALL_MS) {
        return { kind: 'lost', since: event.now, attempts: 1, retryAt: event.now + retryDelay(1, event.jitter) }
      }
      if (state.kind === 'connecting' && event.now - state.since >= (event.negotiationMs ?? CAMERA_NEGOTIATION_MS)) {
        const attempts = attemptsOf(state) + 1
        return { kind: 'lost', since: event.now, attempts, retryAt: event.now + retryDelay(attempts, event.jitter) }
      }
      if (state.kind === 'lost' && event.now >= state.retryAt) return { kind: 'connecting', since: event.now, attempts: state.attempts }
      return state
    }
  }
}

function two(value: number): string {
  return String(value).padStart(2, '0')
}

/** «In diretta», «Istantanea 14:32», «Connessione…», «Segnale perso», «In pausa». */
export function cameraFeedLabel(state: CameraFeedState): string {
  switch (state.kind) {
    case 'live': return 'In diretta'
    case 'snapshot': {
      if (state.at === null) return 'Istantanea'
      const date = new Date(state.at)
      return `Istantanea ${two(date.getHours())}:${two(date.getMinutes())}`
    }
    case 'connecting': return 'Connessione…'
    case 'lost': return 'Segnale perso'
    case 'paused': return 'In pausa'
  }
}

/** Il badge «In diretta» è lecito solo con un avanzamento verificato. */
export function cameraFeedIsLive(state: CameraFeedState): boolean {
  return state.kind === 'live'
}

export interface CameraLiveInput {
  entityId: string
  /** `supported_features` dell'entità camera (assente = snapshot vecchi). */
  supportedFeatures?: number
  /** `frontend_stream_types` di camera/capabilities, se note. */
  streamTypes?: readonly string[]
}

export interface CameraLiveCapability {
  /** Questa piattaforma può mostrare video vero di questa camera. */
  liveCapable: boolean
  transports: CameraLiveTransport[]
  /** Solo WebRTC (Ring live_view): mai in griglia, mai fuori vista. */
  webRtcOnly: boolean
}

/**
 * Capacità live per piattaforma. L'Apple TV (AVPlayer) non fa WebRTC: le camere
 * solo-WebRTC restano `liveCapable: false` e mostrano «Istantanea hh:mm».
 */
export function cameraLiveCapability(platform: CameraPlatform, input: CameraLiveInput): CameraLiveCapability {
  const hasStream = typeof input.supportedFeatures === 'number'
    ? (input.supportedFeatures & CAMERA_FEATURE_STREAM) !== 0
    : true
  const types = input.streamTypes ?? (input.entityId.endsWith('_live_view') ? ['web_rtc'] : undefined)
  const policy = cameraTransportPolicy(types, hasStream)
  const webRtcOnly = policy.webRtc && !policy.hls && !policy.mjpeg
  const transports: CameraLiveTransport[] = []
  if (platform === 'tablet' && policy.webRtc) transports.push('webrtc')
  if (policy.hls) transports.push('hls')
  // MJPEG solo sul tablet: l'Apple TV non lo riproduce e HA lo falsifica con snapshot ripetuti.
  if (platform === 'tablet' && policy.mjpeg) transports.push('mjpeg')
  return { liveCapable: transports.length > 0, transports, webRtcOnly }
}

export interface CameraBudget {
  /** Flussi live contemporanei in griglia. */
  grid: number
  /** Flussi live contemporanei a schermo intero. */
  fullscreen: number
}

/**
 * Ipotesi da misurare su tablet reale e Apple TV, non valori collaudati:
 * tablet 2 live in griglia, Apple TV 3 in griglia, 1 a schermo intero.
 * `overrides` consente di regolarli senza toccare il codice.
 */
export function cameraBudget(platform: CameraPlatform, overrides?: Partial<CameraBudget>): CameraBudget {
  const base: CameraBudget = platform === 'tv' ? { grid: 3, fullscreen: 1 } : { grid: 2, fullscreen: 1 }
  return {
    grid: Math.max(0, Math.floor(overrides?.grid ?? base.grid)),
    fullscreen: Math.max(0, Math.floor(overrides?.fullscreen ?? base.fullscreen)),
  }
}

export interface CameraSlotCandidate {
  entityId: string
  /** In vista (e schermo acceso): fuori vista non si apre mai un flusso. */
  visible: boolean
  /** Più alto = prima (campanello > schermo intero > griglia). */
  priority?: number
  capability: CameraLiveCapability
}

/**
 * Quali camere possono avere il live adesso. In griglia le solo-WebRTC (Ring
 * live_view) sono escluse: solo a schermo intero. Le altre restano snapshot.
 */
export function allocateLiveSlots(
  candidates: readonly CameraSlotCandidate[],
  context: CameraContext,
  budget: CameraBudget,
): string[] {
  const limit = context === 'fullscreen' ? budget.fullscreen : budget.grid
  return candidates
    .map((candidate, order) => ({ candidate, order }))
    .filter(({ candidate }) => candidate.visible && candidate.capability.liveCapable
      && (context === 'fullscreen' || !candidate.capability.webRtcOnly))
    .sort((a, b) => (b.candidate.priority ?? 0) - (a.candidate.priority ?? 0) || a.order - b.order)
    .slice(0, limit)
    .map(({ candidate }) => candidate.entityId)
}

/** Istante dell'istantanea dall'attributo `timestamp` (ISO) della camera snapshot. */
export function snapshotTime(timestamp: unknown, fallback: number | null = null): number | null {
  if (typeof timestamp === 'string') {
    const parsed = Date.parse(timestamp)
    if (Number.isFinite(parsed)) return parsed
  }
  if (typeof timestamp === 'number' && Number.isFinite(timestamp)) return timestamp < 1e12 ? timestamp * 1000 : timestamp
  return fallback
}
