/* eslint-disable react-hooks/set-state-in-effect --
   `mode` reflects the streaming negotiation lifecycle; transitioning it inside the
   connection effect (and on capability/error/timeout) is the intended behaviour. */
import { useContext, useEffect, useReducer, useRef, useState } from 'react'
import type Hls from 'hls.js'
import { Play, RotateCw, Video } from 'lucide-react'
import { useHAEntity } from '../../hooks/useHAEntity'
import { useActiveWhenVisible } from '../../hooks/useActiveWhenVisible'
import { haApi } from '../../api/backend'
import { isLabEntityId } from '../../api/ha-websocket'
import {
  getCameraPreviewEntityId,
  getCameraStreamUrl,
  getCameraProxyUrl,
  isCameraPreviewAvailable,
  toProxiedHlsUrl,
} from '../../api/ha-rest'
import { cn } from '../../lib/utils'
import { entityName } from './utils/mapEntityToWidgetCard'
import { useUIStore } from '../../store/ui'
import { useFullyKioskStore } from '../../store/fullyKiosk'
import { CameraBudgetContext } from '../../hooks/useCameraBudget'
import { cameraTransportPolicy, type CameraPlaybackStatus } from '../../lib/cameraTransport'
import { cameraWebRtcHealth } from '../../lib/cameraWebRtcHealth'
import {
  CAMERA_FEATURE_STREAM,
  cameraFeedInitial,
  cameraFeedLabel,
  cameraFeedReduce,
  snapshotTime,
  type CameraFeedState,
} from '../../lib/cameraFeed'
import {
  createSerialIceCandidateSender,
  type SerialIceCandidateSender,
} from '../../lib/serialIceCandidateSender'

interface CameraStreamProps {
  entityId: string
  fit?: 'cover' | 'contain'
  className?: string
  muted?: boolean
  /**
   * Priorità alla diretta alla porta. WebRTC segue le capacità HA; HLS e
   * MJPEG competono soltanto quando esistono fallback live disponibili.
   */
  preferLive?: boolean
  /** Pill di stato (LIVE / FOTO) nell'angolo — per le card. */
  badge?: boolean
  /** Stream di overlay che resta attivo mentre le anteprime dietro sono sospese. */
  priority?: boolean
  onStatusChange?: (status: CameraPlaybackStatus) => void
  /**
   * Il budget flussi del chiamante (`useCameraBudget`) consente il video vero.
   * Se false la camera resta su «Istantanea hh:mm» (default: consentito).
   */
  liveAllowed?: boolean
  onFeedChange?: (feed: CameraFeedState) => void
  /** Flussi e istantanee sospesi dal chiamante (quadrante non in primo piano, schermo spento). */
  suspended?: boolean
  /** Intervallo di aggiornamento delle istantanee (default 10 s; `dim`: 60 s). */
  snapshotIntervalMs?: number
  snapshotDelayMs?: number
  /**
   * Visibilità decisa dal chiamante (griglie fisse, come il quadrante Videocamere:
   * le tessere non scorrono, quindi vale lo stato del quadrante). Se assente si usa l'IntersectionObserver.
   */
  inView?: boolean
}

/**
 * Vista camera format-agnostica. Il browser non ha socket né token HA: l'URL
 * HLS è firmato dal backend (`/api/ha/camera-hls-url`) e ogni flusso passa dal
 * proxy same-origin. Catena:
 *   0. Snapshot immediato come placeholder: si vede SUBITO qualcosa.
 *   1. WebRTC — signaling HA same-origin, media diretti browser↔camera.
 *   2. HLS    — `camera/stream` firmato + hls.js (in gara col MJPEG se preferLive).
 *   3. MJPEG  — /camera_proxy_stream (il proxy non tronca più il flusso).
 *   4. Snapshot aggiornato ogni 2s quando nessun live è possibile.
 * Il talk-back resta fuori scope: Home Assistant/Ring non lo espongono.
 */
type Mode = 'connecting' | 'webrtc' | 'hls' | 'mjpeg' | 'snapshot' | 'error' | 'paused'

/** hls.js su camere cloud (Ring): la playlist può arrivare dopo parecchi secondi. */
const HLS_CONFIG = {
  enableWorker: true,
  backBufferLength: 30,
  manifestLoadingTimeOut: 15_000,
  manifestLoadingMaxRetry: 1,
  levelLoadingTimeOut: 15_000,
  fragLoadingTimeOut: 15_000,
  lowLatencyMode: true,
}

const LIVE_NEGOTIATION_MS = 20_000
const LIVE_RETRY_MS = 12_000
/** Dopo quanto un ripiego MJPEG riprova il trasporto migliore (HLS). */
const MJPEG_UPGRADE_MS = 40_000
/** Il MJPEG che continua ad arrivare rinnova «In diretta» a questo ritmo. */
const MJPEG_HEARTBEAT_MS = 2_000
const STALL_RETRY_MS = 10_000

export function CameraStream({ entityId, fit = 'cover', className, muted = true, preferLive = false, badge = false, priority = false, onStatusChange, liveAllowed = true, onFeedChange, suspended = false, snapshotIntervalMs = 10_000, snapshotDelayMs = 0, inView }: CameraStreamProps) {
  const entity = useHAEntity(entityId)
  const videoRef = useRef<HTMLVideoElement>(null)
  const { ref: containerRef, active: observedActive } = useActiveWhenVisible<HTMLDivElement>()
  const active = inView ?? observedActive
  const fullscreenCameraId = useUIStore((s) => s.fullscreenCameraId)
  const doorbellCameraId = useUIStore((s) => s.doorbellCameraId)
  const emergencyActive = useFullyKioskStore((s) => s.emergencyActive)
  const screenOn = useFullyKioskStore((s) => s.screenOn)
  const screensaverActive = useFullyKioskStore((s) => s.screensaverActive)
  const owner = doorbellCameraId ?? fullscreenCameraId
  const streamActive = active && !suspended && screenOn !== false && !screensaverActive && !emergencyActive
    && (priority ? owner === null || owner === entityId : owner === null)
  const [mode, setMode] = useState<Mode>('connecting')
  const [snap, setSnap] = useState('')
  const [placeholder, setPlaceholder] = useState('')
  const [mjpegLive, setMjpegLive] = useState(false)
  const [playRequired, setPlayRequired] = useState(false)
  const [retryKey, setRetryKey] = useState(0)
  const [snapAt, setSnapAt] = useState<number | null>(null)
  const [feed, feedDispatch] = useReducer(cameraFeedReduce, undefined, cameraFeedInitial)
  const lastAdvanceDispatch = useRef(0)
  const unavailable = !entity || ['unavailable', 'unknown'].includes(entity.state)
  // Senza il bit STREAM HA non produce video: MJPEG sarebbe solo uno snapshot ripetuto.
  const features = entity?.attributes?.supported_features
  const hasStreamFeature = typeof features === 'number' ? (features & CAMERA_FEATURE_STREAM) !== 0 : true
  const budget = useContext(CameraBudgetContext)
  const canTryLive = hasStreamFeature && liveAllowed && (budget === null || budget.has(entityId))
  const previewEntityId = getCameraPreviewEntityId(entityId)
  const previewEntity = useHAEntity(previewEntityId)
  const previewAvailable = isCameraPreviewAvailable(entityId, previewEntityId, previewEntity?.attributes)
  const cameraLabel = entityName(entity)
  const labPicture = isLabEntityId(entityId) && typeof entity?.attributes?.entity_picture === 'string' ? entity.attributes.entity_picture : ''
  const mjpegLoadedRef = useRef(false)
  /** Primo frame MJPEG arrivato (in gara: il MJPEG vince e l'HLS si spegne). */
  const mjpegWinRef = useRef<() => void>(() => {})
  /** MJPEG in errore senza frame (catena classica: si passa allo snapshot). */
  const mjpegFailRef = useRef<() => void>(() => {})

  useEffect(() => {
    onStatusChange?.(playRequired ? 'play-required' : mode === 'mjpeg' && !mjpegLive ? 'connecting' : mode)
  }, [mode, mjpegLive, playRequired, onStatusChange])

  useEffect(() => {
    if (unavailable) { setMode('error'); return }
    // Laboratorio widget: istantanea simulata locale, nessuna richiesta al backend.
    if (labPicture) { setSnap(labPicture); setSnapAt(Date.now() - 11_000); setMode('snapshot'); return }
    // Fuori dallo schermo o display spento → nessun flusso attivo.
    if (!streamActive) { setMode('paused'); return }

    let cancelled = false
    let hls: Hls | null = null
    let peer: RTCPeerConnection | null = null
    let eventSource: EventSource | null = null
    let webRtcSessionId: string | null = null
    let localCandidateSender: SerialIceCandidateSender | null = null
    let webRtcWatchdog: ReturnType<typeof setTimeout> | null = null
    let liveWatchdog: ReturnType<typeof setTimeout> | null = null
    let stallTimer: ReturnType<typeof setTimeout> | null = null
    let mediaRecoveries = 0
    let settled = false
    let fallbackStarted = false
    let mjpegUpgrade: ReturnType<typeof setTimeout> | null = null
    let policy = cameraTransportPolicy(entityId.endsWith('_live_view') ? ['web_rtc'] : undefined, canTryLive)
    const pendingLocalCandidates: RTCIceCandidateInit[] = []
    const streamVideo = videoRef.current
    setPlayRequired(false)
    if (!canTryLive) {
      // Nessun video consentito (senza STREAM o fuori budget): istantanea, senza negoziare.
      setSnap('')
      setMjpegLive(false)
      setPlaceholder('')
      setMode(previewAvailable ? 'snapshot' : 'error')
      return
    }
    setMode('connecting')
    setSnap('')
    setMjpegLive(false)
    mjpegLoadedRef.current = false

    // 0 — placeholder istantaneo: l'ultima immagine disponibile, mai schermo nero.
    setPlaceholder(previewAvailable ? `${getCameraProxyUrl(previewEntityId)}?_t=${Date.now()}` : '')

    let removeWebRtcListeners = () => {}
    let removeHlsListeners = () => {}
    const clearStallTimer = () => {
      if (stallTimer) clearTimeout(stallTimer)
      stallTimer = null
    }
    const goSnapshot = () => {
      if (!cancelled && !settled) {
        settled = true
        removeHlsListeners()
        hls?.destroy()
        hls = null
        if (streamVideo) { streamVideo.pause(); streamVideo.removeAttribute('src'); streamVideo.load() }
        setMode(previewAvailable ? 'snapshot' : 'error')
      }
    }
    const reconnect = () => {
      if (cancelled) return
      settled = true
      clearStallTimer()
      if (webRtcWatchdog) clearTimeout(webRtcWatchdog)
      if (liveWatchdog) clearTimeout(liveWatchdog)
      setMode('connecting')
      setRetryKey((key) => key + 1)
    }

    const requestPlayback = (video: HTMLVideoElement, onFail: () => void) => {
      void video.play().catch((error: unknown) => {
        if (cancelled) return
        if (error instanceof Error && error.name === 'NotAllowedError') {
          if (webRtcWatchdog) clearTimeout(webRtcWatchdog)
          if (liveWatchdog) clearTimeout(liveWatchdog)
          setPlayRequired(true)
        } else onFail()
      })
    }

    const watchPlayback = (video: HTMLVideoElement) => {
      let lastTime = video.currentTime
      const onHealthy = () => {
        if (video.currentTime === lastTime) return
        lastTime = video.currentTime
        const now = Date.now()
        if (now - lastAdvanceDispatch.current > 1_000) {
          lastAdvanceDispatch.current = now
          feedDispatch({ type: 'advance', transport: video.srcObject ? 'webrtc' : 'hls', now })
        }
        clearStallTimer()
        stallTimer = setTimeout(reconnect, STALL_RETRY_MS)
      }
      stallTimer = setTimeout(reconnect, STALL_RETRY_MS)
      const onWaiting = () => {
        // Repeated stalled events must not postpone the deadline forever.
        if (!stallTimer) stallTimer = setTimeout(reconnect, STALL_RETRY_MS)
      }
      video.addEventListener('playing', onHealthy)
      video.addEventListener('timeupdate', onHealthy)
      video.addEventListener('waiting', onWaiting)
      video.addEventListener('stalled', onWaiting)
      video.addEventListener('ended', reconnect)
      return () => {
        video.removeEventListener('playing', onHealthy)
        video.removeEventListener('timeupdate', onHealthy)
        video.removeEventListener('waiting', onWaiting)
        video.removeEventListener('stalled', onWaiting)
        video.removeEventListener('ended', reconnect)
      }
    }
    let stopWatchingPlayback: (() => void) | null = null

    const stopWebRtc = () => {
      removeWebRtcListeners()
      if (webRtcWatchdog) clearTimeout(webRtcWatchdog)
      webRtcWatchdog = null
      eventSource?.close()
      eventSource = null
      localCandidateSender?.stop()
      localCandidateSender = null
      const oldPeer = peer
      peer = null
      if (oldPeer) { oldPeer.onconnectionstatechange = null; oldPeer.ontrack = null; oldPeer.onicecandidate = null; oldPeer.close() }
      if (webRtcSessionId) {
        void haApi.cameraWebRtcClose(webRtcSessionId).catch(() => {})
        webRtcSessionId = null
      }
      if (streamVideo?.srcObject) {
        for (const track of (streamVideo.srcObject as MediaStream).getTracks()) track.stop()
        streamVideo.srcObject = null
      }
    }

    const startHls = async (onFail: () => void) => {
      const video = streamVideo
      if (!video) return onFail()
      try {
        // hls.js è pesante (~250KB): caricato solo quando serve davvero.
        const { default: Hls } = await import('hls.js/light')
        const resp = await haApi.cameraHlsUrl(entityId)
        if (cancelled || settled) return
        const src = toProxiedHlsUrl(resp.url)
        const firstFrame = () => {
          if (cancelled || settled || video.paused || video.readyState < 2) return
          settled = true
          if (liveWatchdog) clearTimeout(liveWatchdog)
          setMode('hls')
          stopWatchingPlayback = watchPlayback(video)
        }
        const failed = () => { if (cancelled) return; if (settled) reconnect(); else onFail() }
        removeHlsListeners()
        video.addEventListener('playing', firstFrame)
        video.addEventListener('error', failed)
        removeHlsListeners = () => {
          video.removeEventListener('playing', firstFrame)
          video.removeEventListener('error', failed)
        }
        if (Hls.isSupported()) {
          hls?.destroy()
          hls = new Hls(HLS_CONFIG)
          hls.loadSource(src); hls.attachMedia(video)
          hls.on(Hls.Events.MANIFEST_PARSED, () => { requestPlayback(video, onFail) })
          hls.on(Hls.Events.ERROR, (_e, data) => {
            if (!data.fatal || cancelled) return
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveries < 1) {
              mediaRecoveries += 1
              try { hls?.recoverMediaError(); return } catch { /* fall through */ }
            }
            if (settled) reconnect()
            else {
              hls?.destroy()
              hls = null
              onFail()
            }
          })
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = src
          requestPlayback(video, onFail)
        } else onFail()
      } catch {
        if (!settled) onFail() // HLS non supportato da questa camera → fallback
      }
    }

    const startFallback = () => {
      if (cancelled || settled || fallbackStarted) return
      fallbackStarted = true
      stopWebRtc()
      if (!policy.mjpeg && !policy.hls) return goSnapshot()
      if (preferLive) {
        // ── Gara MJPEG ‖ HLS: vince il primo frame ────────────────────────────
        setMode('mjpeg')
        mjpegLoadedRef.current = false
        mjpegWinRef.current = () => {
          if (cancelled || settled) return
          settled = true
          if (liveWatchdog) clearTimeout(liveWatchdog)
          removeHlsListeners()
          hls?.destroy()
          hls = null
          mjpegFailRef.current = reconnect
        }
        // Un errore MJPEG in gara non decide nulla: l'HLS sta già correndo.
        mjpegFailRef.current = () => {}
        if (policy.hls) void startHls(() => {})
        liveWatchdog = setTimeout(() => { if (!mjpegLoadedRef.current) goSnapshot() }, LIVE_NEGOTIATION_MS)
      } else {
        // ── Catena classica: HLS → MJPEG → snapshot ──────────────────────────
        liveWatchdog = setTimeout(goSnapshot, LIVE_NEGOTIATION_MS)
        const startMjpeg = () => {
          if (cancelled || settled) return
          removeHlsListeners()
          hls?.destroy()
          hls = null
          mjpegLoadedRef.current = false
          setMode('mjpeg')
          mjpegWinRef.current = () => {
            settled = true; if (liveWatchdog) clearTimeout(liveWatchdog); mjpegFailRef.current = reconnect
            // Il MJPEG è un ripiego: HLS/WebRTC vengono riprovati, così il live vero ritorna da solo.
            if (policy.hls || policy.webRtc) mjpegUpgrade = setTimeout(reconnect, MJPEG_UPGRADE_MS)
          }
          mjpegFailRef.current = goSnapshot
          if (liveWatchdog) clearTimeout(liveWatchdog)
          liveWatchdog = setTimeout(() => {
            if (!cancelled && !mjpegLoadedRef.current) goSnapshot()
          }, 6_000)
        }
        if (policy.hls) void startHls(startMjpeg)
        else startMjpeg()
      }
    }

    const startWebRtc = async () => {
      const video = streamVideo
      if (!video || typeof RTCPeerConnection === 'undefined') return startFallback()
      try {
        const capabilities = await haApi.cameraCapabilities(entityId)
        if (cancelled || settled || fallbackStarted) return
        policy = cameraTransportPolicy(capabilities.frontend_stream_types)
        if (!policy.webRtc || !cameraWebRtcHealth.canAttempt(entityId)) return startFallback()
        webRtcWatchdog = setTimeout(startFallback, policy.negotiationMs)

        const clientConfig = await haApi.cameraWebRtcConfig(entityId)
        if (cancelled || settled || fallbackStarted) return
        peer = new RTCPeerConnection(clientConfig.configuration)
        if (clientConfig.dataChannel) peer.createDataChannel(clientConfig.dataChannel)
        const remoteStream = new MediaStream()
        let remoteDescriptionReady = false
        const pendingRemoteCandidates: RTCIceCandidateInit[] = []

        const firstFrame = () => {
          if (cancelled || settled || fallbackStarted || video.paused || video.readyState < 2) return
          settled = true
          cameraWebRtcHealth.recordSuccess(entityId)
          if (webRtcWatchdog) clearTimeout(webRtcWatchdog)
          setMode('webrtc')
          stopWatchingPlayback = watchPlayback(video)
          requestPlayback(video, () => { if (settled) reconnect(); else startFallback() })
        }
        video.addEventListener('playing', firstFrame)
        removeWebRtcListeners = () => video.removeEventListener('playing', firstFrame)
        peer.ontrack = (event) => {
          if (event.track.kind === 'audio' && muted) return
          remoteStream.addTrack(event.track)
          video.srcObject = remoteStream
          requestPlayback(video, () => { if (settled) reconnect(); else startFallback() })
        }
        peer.onicecandidate = (event) => {
          if (!event.candidate?.candidate) return
          const candidate = event.candidate.toJSON()
          if (!webRtcSessionId) pendingLocalCandidates.push(candidate)
          else localCandidateSender?.enqueue(candidate)
        }
        peer.onconnectionstatechange = () => {
          if (!peer || cancelled) return
          if (peer.connectionState === 'failed' || peer.connectionState === 'closed') {
            if (settled) reconnect(); else startFallback()
          }
        }
        peer.addTransceiver('audio', { direction: 'recvonly' })
        peer.addTransceiver('video', { direction: 'recvonly' })
        const offer = await peer.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true })
        if (cancelled || fallbackStarted || !peer) return
        await peer.setLocalDescription(offer)
        if (cancelled || fallbackStarted || !offer.sdp) return

        const session = await haApi.cameraWebRtcOffer(entityId, offer.sdp)
        if (cancelled || fallbackStarted) {
          void haApi.cameraWebRtcClose(session.sessionId).catch(() => {})
          return
        }
        webRtcSessionId = session.sessionId
        localCandidateSender = createSerialIceCandidateSender(
          (candidate) => haApi.cameraWebRtcCandidate(session.sessionId, candidate),
          () => {
            cameraWebRtcHealth.recordFailure(entityId, Date.now(), policy.failureBackoffMs)
            if (!cancelled) { if (settled) reconnect(); else startFallback() }
          },
        )
        for (const candidate of pendingLocalCandidates.splice(0)) {
          localCandidateSender.enqueue(candidate)
        }

        let signalChain = Promise.resolve()
        eventSource = new EventSource(haApi.cameraWebRtcEventsUrl(session.sessionId))
        eventSource.addEventListener('signal', (rawEvent) => {
          signalChain = signalChain.then(async () => {
            if (cancelled || !peer) return
            const event = JSON.parse((rawEvent as MessageEvent<string>).data) as {
              type?: string
              answer?: string
              candidate?: RTCIceCandidateInit
              message?: string
            }
            if (event.type === 'answer' && event.answer) {
              await peer.setRemoteDescription({ type: 'answer', sdp: event.answer })
              remoteDescriptionReady = true
              for (const candidate of pendingRemoteCandidates.splice(0)) await peer.addIceCandidate(candidate)
            } else if (event.type === 'candidate' && event.candidate?.candidate) {
              const candidate = event.candidate.sdpMid || event.candidate.sdpMLineIndex != null
                ? event.candidate
                : { ...event.candidate, sdpMid: '0' }
              if (remoteDescriptionReady) await peer.addIceCandidate(candidate)
              else if (pendingRemoteCandidates.length < 64) pendingRemoteCandidates.push(candidate)
              else throw new Error('Troppi candidati ICE')
            } else if (event.type === 'error') {
              throw new Error(event.message || 'WebRTC signaling failed')
            }
          }).catch(() => { if (settled) reconnect(); else startFallback() })
        })
        eventSource.onerror = () => { if (settled) reconnect(); else startFallback() }
      } catch {
        if (!settled) startFallback()
      }
    }

    void startWebRtc()

    return () => {
      cancelled = true
      settled = true
      if (mjpegUpgrade) clearTimeout(mjpegUpgrade)
      if (liveWatchdog) clearTimeout(liveWatchdog)
      clearStallTimer()
      stopWatchingPlayback?.()
      removeHlsListeners()
      hls?.destroy()
      stopWebRtc()
      if (streamVideo) {
        streamVideo.pause()
        streamVideo.removeAttribute('src')
        streamVideo.load()
      }
    }
  }, [entityId, previewEntityId, previewAvailable, preferLive, unavailable, streamActive, retryKey, muted, canTryLive, labPicture])

  // ── Snapshot polling — solo quando nessun flusso live è disponibile ──
  // Il backend serve un fotogramma condiviso ogni 10 s (`X-Snapshot-At`): si
  // interroga ogni 10 s e l'orario mostrato è quello vero del fotogramma.
  useEffect(() => {
    if (labPicture || !streamActive || unavailable || (mode !== 'snapshot' && mode !== 'error')) return
    let cancelled = false
    let objectUrl = ''
    const controller = new AbortController()
    const tick = async () => {
      try {
        const response = await fetch(getCameraProxyUrl(previewEntityId), { cache: 'no-store', signal: controller.signal })
        if (!response.ok) throw new Error('snapshot')
        const header = response.headers.get('X-Snapshot-At')
        const blob = await response.blob()
        if (cancelled) return
        const next = URL.createObjectURL(blob)
        if (objectUrl) URL.revokeObjectURL(objectUrl)
        objectUrl = next
        setSnap(next)
        const parsed = header ? Date.parse(header) : Number.NaN
        setSnapAt(snapshotTime(previewEntity?.attributes?.timestamp, Number.isFinite(parsed) ? parsed : Date.now()))
      } catch { /* resta l'ultimo fotogramma noto */ }
    }
    let interval: ReturnType<typeof setInterval> | undefined
    const start = mode === 'snapshot' ? setTimeout(() => {
      void tick()
      interval = setInterval(() => { void tick() }, snapshotIntervalMs)
    }, snapshotDelayMs) : undefined
    // Snapshot is a resilient fallback, not a terminal state: periodically ask
    // HA for a fresh signed stream so Ring recovers without closing the panel.
    const retry = canTryLive ? setTimeout(() => setRetryKey((key) => key + 1), LIVE_RETRY_MS) : undefined
    return () => {
      cancelled = true
      controller.abort()
      clearTimeout(start)
      clearInterval(interval)
      clearTimeout(retry)
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [mode, previewEntityId, previewEntity?.attributes?.timestamp, streamActive, unavailable, canTryLive, snapshotIntervalMs, snapshotDelayMs, labPicture])

  // ── Stato del flusso per badge/etichette (macchina a stati pura) ──
  const previousMode = useRef<Mode>('connecting')
  useEffect(() => {
    const now = Date.now()
    const wasLive = previousMode.current === 'webrtc' || previousMode.current === 'hls' || previousMode.current === 'mjpeg'
    previousMode.current = mode
    if (unavailable || mode === 'error') feedDispatch({ type: 'failure', now })
    else if (mode === 'paused') feedDispatch({ type: 'pause' })
    else if (mode === 'webrtc' || mode === 'hls') feedDispatch({ type: 'advance', transport: mode, now })
    else if (mode === 'mjpeg') { if (mjpegLive) feedDispatch({ type: 'advance', transport: 'mjpeg', now }) }
    else if (mode === 'snapshot') { feedDispatch({ type: 'start', now }); feedDispatch({ type: 'snapshot', at: snapAt }) }
    else if (wasLive) feedDispatch({ type: 'failure', now })
    else feedDispatch({ type: 'start', now })
  }, [mode, mjpegLive, unavailable, snapAt])
  useEffect(() => {
    const timer = setInterval(() => feedDispatch({ type: 'tick', now: Date.now() }), 1_000)
    return () => clearInterval(timer)
  }, [])
  // MJPEG: i frame arrivano finché lo stream è vivo (il backend lo chiude se si ferma o
  // diventa statico): finché il flusso è aperto l'avanzamento si rinnova a ogni battito.
  useEffect(() => {
    if (mode !== 'mjpeg' || !mjpegLive) return
    const timer = setInterval(() => feedDispatch({ type: 'advance', transport: 'mjpeg', now: Date.now() }), MJPEG_HEARTBEAT_MS)
    return () => clearInterval(timer)
  }, [mode, mjpegLive])
  useEffect(() => { onFeedChange?.(feed) }, [feed, onFeedChange])

  const fitClass = fit === 'contain' ? 'object-contain' : 'object-cover'
  const liveVisible = mode === 'webrtc' || mode === 'hls' || (mode === 'mjpeg' && mjpegLive)
  const showPlaceholder = Boolean(placeholder) && !liveVisible && mode !== 'snapshot' && mode !== 'error'
  const backdrop = fit === 'contain' ? (snap || placeholder) : ''

  return (
    <div ref={containerRef} data-camera-mode={mode} data-camera-feed={feed.kind} className={cn('relative h-full w-full overflow-hidden bg-[#15171c]', className)}>
      {/* Le camere Ring sono spesso più strette del tablet. In modalità contain
          l'intera inquadratura resta visibile e le bande vengono riempite da
          una copia sfocata dello snapshot, senza ritagliare persone o pacchi. */}
      {backdrop && (
        <img
          key={backdrop}
          src={backdrop}
          alt=""
          aria-hidden="true"
          className="absolute inset-[-8%] h-[116%] w-[116%] scale-110 object-cover opacity-50 blur-2xl"
          onError={(event) => { (event.currentTarget as HTMLImageElement).style.display = 'none' }}
        />
      )}

      {/* Placeholder: l'ultima foto nota, leggermente attenuata finché il live non arriva. */}
      {showPlaceholder && (
        <img
          key={placeholder}
          src={placeholder}
          alt=""
          aria-hidden="true"
          className={cn('absolute inset-0 h-full w-full opacity-80', fitClass)}
          onError={(event) => { (event.currentTarget as HTMLImageElement).style.display = 'none' }}
        />
      )}

      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        aria-label={`Video in diretta: ${cameraLabel}`}
        className={cn('absolute inset-0 h-full w-full transition-opacity duration-500', fitClass, mode === 'webrtc' || mode === 'hls' ? 'opacity-100' : 'opacity-0 pointer-events-none')}
      />

      {mode === 'mjpeg' && (
        <img
          src={getCameraStreamUrl(entityId)}
          alt={`Video in diretta: ${cameraLabel}`}
          className={cn('absolute inset-0 h-full w-full transition-opacity duration-300', fitClass, mjpegLive ? 'opacity-100' : 'opacity-0')}
          onLoad={() => { mjpegLoadedRef.current = true; setMjpegLive(true); mjpegWinRef.current() }}
          onError={() => { setMjpegLive(false); mjpegFailRef.current() }}
        />
      )}

      {mode === 'snapshot' && snap && (
        <img onError={() => setMode('error')} src={snap} alt={`Immagine videocamera: ${cameraLabel}`} className={cn('absolute inset-0 h-full w-full', fitClass)} />
      )}

      {playRequired && (
        <button type="button" className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 text-white" onClick={() => {
          const video = videoRef.current
          if (!video) return
          void video.play().then(() => setPlayRequired(false)).catch(() => setRetryKey((key) => key + 1))
        }}>
          <Play size={36} /><span>Avvia video</span>
        </button>
      )}
      {mode === 'connecting' && !playRequired && !showPlaceholder && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-white/20 border-t-white/70" />
        </div>
      )}
      {showPlaceholder && (
        <div className="absolute bottom-2 right-2 h-4 w-4 animate-spin rounded-full border-2 border-white/25 border-t-white/80" aria-hidden="true" />
      )}

      {badge && !priority && feed.kind === 'live' && (
        <span className="absolute left-2 top-2 z-10 flex items-center gap-1.5 rounded-full bg-black/55 px-2 py-0.5 text-xs font-bold tracking-[0.04em] text-white backdrop-blur-sm">
          <span className="camera-live-dot h-1.5 w-1.5 rounded-full bg-[#ff453a]" aria-hidden="true" />
          {cameraFeedLabel(feed)}
        </span>
      )}
      {badge && !priority && (feed.kind === 'snapshot' || feed.kind === 'lost') && mode !== 'error' && !unavailable && (
        <span className="absolute left-2 top-2 z-10 rounded-full bg-black/55 px-2 py-0.5 text-xs font-bold tracking-[0.04em] text-white/80 backdrop-blur-sm">
          {cameraFeedLabel(feed)}
        </span>
      )}

      {(mode === 'error' || unavailable) && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/45">
          <Video size={32} strokeWidth={1.5} />
          <span className="text-xs">{unavailable ? 'Videocamera non disponibile in Home Assistant' : 'Diretta non disponibile'}</span>
          {!unavailable && <button type="button" className="mt-2 flex min-h-11 items-center gap-2 rounded-full bg-white/15 px-4 text-sm text-white" onClick={() => { cameraWebRtcHealth.recordSuccess(entityId); setRetryKey((key) => key + 1) }}><RotateCw size={16} /> Riprova</button>}
        </div>
      )}
    </div>
  )
}
