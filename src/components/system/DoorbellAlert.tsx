import { performEntityAction, entityActionPending } from '../../lib/entityActions'
import { wakeKiosk } from '../../lib/kioskWakePolicy'
/* eslint-disable react-hooks/set-state-in-effect --
   The recognition result is driven by the ring lifecycle effect. */
import { useModalFocus } from '../../hooks/useModalFocus'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Bell, X, Video, ScanFace, Check, LockOpen } from 'lucide-react'
import { useDoorbells } from '../../hooks/useDoorbells'
import { useEntityStore } from '../../store/entities'
import { useHaptic } from '../../hooks/useHaptic'
import { CameraStream } from '../widgets/CameraStream'
import { aiApi } from '../../api/ai'
import { callService } from '../../api/ha-websocket'
import { cn } from '../../lib/utils'
import type { DoorbellDevice } from '../../api/backend'
import { shouldRecognizeDoorbell } from '../../lib/doorbellRecognition'
import { entityName } from '../widgets/utils/mapEntityToWidgetCard'
import { visibleShortcuts } from '../../lib/actionShortcuts'
import { ShortcutActionButton } from '../controls/ShortcutActionButton'
import { useUIStore } from '../../store/ui'
import { useGuestMode } from '../../hooks/useGuestMode'
import { useGuestCommandConfirmation } from '../../hooks/useGuestCommandConfirmation'

type Recog = { status: 'scanning' | 'done' | 'error'; name?: string; known?: boolean }
type Tone = 'scan' | 'known' | 'unknown' | 'none' | 'error'

const TONE_COLOR: Record<Tone, string> = {
  scan: '#2997ff',
  known: '#30d158',
  unknown: '#ff9f0a',
  none: 'rgba(255,255,255,0.7)',
  error: 'rgba(255,255,255,0.55)',
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Builds the headline + status pill from the recognition result. */
function describe(r: Recog | null, known: string[], vision: boolean): { title: string; pill: string; tone: Tone } {
  const fallbackTitle = "C'è qualcuno alla porta!"
  // Fallback generico: AI spenta o non configurata → solo l'avviso, onesto.
  if (!vision) return { title: fallbackTitle, pill: 'Campanello attivo', tone: 'scan' }
  if (!r || r.status === 'scanning') return { title: fallbackTitle, pill: 'Riconoscimento in corso…', tone: 'scan' }
  if (r.status === 'error') return { title: fallbackTitle, pill: 'Riconoscimento non disponibile', tone: 'error' }
  const raw = (r.name ?? '').trim()
  const lower = raw.toLowerCase()
  if (!raw || lower === 'nessuno' || lower === 'niente') return { title: fallbackTitle, pill: 'Nessuno rilevato', tone: 'none' }
  // `known` arriva dal backend quando il volto matcha una foto di riferimento
  // (Funzioni → Campanelli → Volti conosciuti) o una persona HA.
  const isKnown = r.known === true || known.some((k) => k.toLowerCase() === lower)
  const display = isKnown ? capitalize(raw) : raw
  return {
    title: `C'è ${display} alla porta`,
    pill: isKnown ? `${display} riconosciuto` : 'Riconoscimento completato',
    tone: isKnown ? 'known' : 'unknown',
  }
}

export function DoorbellAlert({ kiosk = false, doorbells, vision = false }: { kiosk?: boolean; doorbells?: DoorbellDevice[]; vision?: boolean }) {
  const guest = useGuestMode()
  const { active, dismiss, autoDismissMs } = useDoorbells(doorbells)
  const entities = useEntityStore((s) => s.entities)
  const panelRef = useRef<HTMLDivElement>(null)
  const ringing = Boolean(active)
  useModalFocus(ringing, panelRef, dismiss, 100)
  const cameraEntityId = active?.device.cameraEntityId ?? ''
  const ringAt = active?.ringAt ?? null
  const doorbellId = active?.device.id ?? ''
  const doorbellName = active?.device.name ?? 'Campanello'
  const doorbellLocation = active?.device.location
  const camera = entities[cameraEntityId]
  const hasCamera = Boolean(camera) && camera?.state !== 'unavailable'
  const [recog, setRecog] = useState<Recog | null>(null)
  useEffect(() => {
    useUIStore.getState().setDoorbellCamera(ringing ? cameraEntityId : null)
    return () => useUIStore.getState().setDoorbellCamera(null)
  }, [ringing, cameraEntityId])
  const setFullscreenCamera = useUIStore((s) => s.setFullscreenCamera)

  useEffect(() => {
    if (ringing) {
      // Il campanello ha priorità sul live aperto manualmente e ne riusa il
      // budget WebRTC invece di lasciare due sessioni Ring contemporanee.
      setFullscreenCamera(null)
      wakeKiosk('doorbell')
    }
  }, [ringing, ringAt, setFullscreenCamera])

  const personNames = useMemo(
    () => Object.values(entities)
      .filter((e) => e.entity_id.startsWith('person.'))
      .map((e) => entityName(e)),
    [entities],
  )

  const recognitionEnabled = !guest && shouldRecognizeDoorbell(ringing, hasCamera, vision, active?.test === true)

  // Run Gemini Vision recognition once per verified real ring. Test rings never
  // upload snapshots or reference photos.
  // Se la chiamata fallisce (chiave assente, AI giù) si degrada al messaggio generico.
  useEffect(() => {
    if (!recognitionEnabled) { setRecog(null); return }
    let cancelled = false
    const controller = new AbortController()
    setRecog({ status: 'scanning' })
    aiApi.recognize(cameraEntityId, doorbellId, controller.signal)
      .then((r) => { if (!cancelled) setRecog({ status: 'done', name: r.name, known: r.known }) })
      .catch(() => { if (!cancelled) setRecog({ status: 'error' }) })
    return () => { cancelled = true; controller.abort() }
  }, [recognitionEnabled, cameraEntityId, ringAt, doorbellId])

  const { title, pill, tone } = guest
    ? { title: 'Qualcuno alla porta', pill: 'Campanello attivo', tone: 'scan' as const }
    : describe(recog, personNames, recognitionEnabled)
  const toneColor = TONE_COLOR[tone]
  const countdownSec = autoDismissMs / 1000

  return (
    <AnimatePresence>
      {ringing && (
        <motion.div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label={`Campanello: ${doorbellName}`}
          tabIndex={-1}
          className="fixed inset-0 z-[100] flex flex-col bg-black"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          {hasCamera ? (
            <div className="absolute inset-0">
              <CameraStream entityId={cameraEntityId} fit="contain" muted preferLive badge priority />
            </div>
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#111]">
              <Video size={40} className="text-white/30" />
              <p className="text-sm text-white/40">{cameraEntityId ? 'Telecamera del campanello non disponibile' : 'Nessuna telecamera associata al campanello'}</p>
              {!kiosk && <p className="text-xs text-white/25">Configura la videocamera nel pannello desktop.</p>}
            </div>
          )}

          {/* 30s auto-dismiss countdown bar */}
          {autoDismissMs > 0 && (
            <motion.div
              key={ringAt ?? 'bar'}
              className="absolute inset-x-0 top-0 z-20 h-[3px] origin-left"
              style={{ background: toneColor }}
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: countdownSec, ease: 'linear' }}
            />
          )}

          <motion.div
            className="relative z-10 flex items-center gap-3 bg-gradient-to-b from-black/70 to-transparent px-6 pt-[max(24px,env(safe-area-inset-top))] pb-10"
            initial={{ y: -24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
          >
            <motion.div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/15 backdrop-blur"
              animate={{ scale: [1, 1.12, 1] }}
              transition={{ repeat: Infinity, duration: 1.1 }}
            >
              <Bell size={22} className="text-white" />
            </motion.div>
            <div className="min-w-0 flex-1">
              <AnimatePresence mode="popLayout">
                <motion.p
                  key={title}
                  className="truncate text-xl font-semibold text-white"
                  initial={{ y: 8, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: -8, opacity: 0 }}
                  transition={{ duration: 0.25 }}
                >
                  {title}
                </motion.p>
              </AnimatePresence>
              <p className="text-sm text-white/60">
                {ringAt ? new Date(ringAt).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) : ''}
                {' · '}{doorbellLocation ? `${doorbellName} · ${doorbellLocation}` : doorbellName}
              </p>
            </div>
            <button
              onClick={dismiss}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur transition active:scale-90"
              aria-label="Chiudi"
            >
              <X size={20} />
            </button>
          </motion.div>

          <motion.div
            className="relative z-10 mt-auto flex flex-col gap-4 bg-gradient-to-t from-black/75 to-transparent px-6 pb-[max(28px,env(safe-area-inset-bottom))] pt-12"
            initial={{ y: 28, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30, delay: 0.05 }}
          >
            <AnimatePresence mode="popLayout">
              <motion.div
                key={pill}
                className="flex items-center gap-2 self-start rounded-full bg-white/12 px-3.5 py-1.5 text-sm font-semibold text-white/90 backdrop-blur"
                initial={{ scale: 0.92, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.92, opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                {tone === 'known'
                  ? <Check size={15} style={{ color: toneColor }} />
                  : <ScanFace size={15} className={tone === 'scan' ? 'animate-pulse' : ''} style={{ color: toneColor }} />}
                {pill}
              </motion.div>
            </AnimatePresence>
            {(active?.device.lockEntityIds?.length ?? 0) > 0 && (
              <div className="flex flex-wrap gap-3">
                {active!.device.lockEntityIds!.map((lockId) => (
                  <HoldUnlockButton key={lockId} entityId={lockId} simulated={active?.test === true} />
                ))}
              </div>
            )}
            {visibleShortcuts(active?.device.shortcuts).length > 0 && (
              <div className="flex shrink-0 flex-wrap gap-3" aria-label="Azione campanello configurata">
                {visibleShortcuts(active?.device.shortcuts).map((shortcut) => (
                  <ShortcutActionButton key={shortcut.id} shortcut={shortcut} disabled={active?.test === true} />
                ))}
              </div>
            )}
            <div className="flex gap-3">
              <button
                onClick={dismiss}
                className="flex-1 rounded-full bg-white/15 py-3.5 text-base font-semibold text-white backdrop-blur transition active:scale-95"
              >
                Ignora
              </button>
              <button
                onClick={dismiss}
                className="flex-1 rounded-full bg-[#0066cc] py-3.5 text-base font-semibold text-white transition active:scale-95"
              >
                Visto
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/**
 * Apertura serratura dal modale del campanello: MAI un toggle — pressione
 * prolungata 900ms (canone), con riempimento di progresso e stato live.
 */
function HoldUnlockButton({ entityId, simulated = false }: { entityId: string; simulated?: boolean }) {
  const { confirm, confirmation } = useGuestCommandConfirmation()
  const entity = useEntityStore((s) => s.entities[entityId])
  const setOptimisticState = useEntityStore((s) => s.setOptimisticState)
  const { heavy } = useHaptic()
  const [holding, setHolding] = useState(false)
  const [failed, setFailed] = useState(false)
  const [pending, setPending] = useState(false)
  const simulatedRef = useRef(simulated)
  useEffect(() => { simulatedRef.current = simulated }, [simulated])
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  const name = entityName(entity)
  const unlocked = entity?.state === 'unlocked'
  const unavailable = !entity || entity.state === 'unavailable'

  const start = () => {
    if (simulatedRef.current || unavailable || unlocked || pending || entity?.state === 'unlocking' || entityActionPending(entityId) || timer.current) return
    setFailed(false)
    setHolding(true)
    timer.current = setTimeout(() => {
      timer.current = null
      setHolding(false)
      heavy()
      const current = useEntityStore.getState().entities[entityId]
      if (simulatedRef.current || !current || ['unlocked', 'unlocking', 'unknown', 'unavailable'].includes(current.state)) return
      confirm(() => {
        const latest = useEntityStore.getState().entities[entityId]
        if (simulatedRef.current || !latest || latest.state !== 'locked') return
        setPending(true)
        void performEntityAction(entityId,
          () => setOptimisticState(entityId, 'unlocking'),
          () => callService('lock', 'unlock', { entity_id: entityId }),
          () => setOptimisticState(entityId, latest.state),
        ).catch(() => setFailed(true)).finally(() => setPending(false))
      }, `aprire ${name}`)
    }, 900)
  }
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    setHolding(false)
  }

  return (
    <>
    {confirmation}
    <button
      onPointerDown={start}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onPointerLeave={cancel}
      onBlur={cancel}
      onKeyDown={(event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return
        event.preventDefault()
        if (!event.repeat) start()
      }}
      onKeyUp={(event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return
        event.preventDefault()
        cancel()
      }}
      disabled={simulated || unavailable || unlocked || pending || entity?.state === 'unlocking'}
      className={cn(
        'relative flex min-h-[52px] flex-1 items-center justify-center gap-2 overflow-hidden rounded-full text-base font-semibold backdrop-blur transition',
        unlocked ? 'bg-[#30d158]/25 text-[#7ee2a8]' : failed ? 'bg-red-500/25 text-red-200' : 'bg-white/15 text-white',
        holding && 'scale-[0.98]',
        unavailable && 'opacity-40',
      )}
    >
      {holding && (
        <span className="absolute inset-y-0 left-0 bg-white/25" style={{ animation: 'lock-hold-fill 900ms linear forwards' }} />
      )}
      {unlocked ? <Check size={18} className="relative" /> : <LockOpen size={18} className="relative" />}
      <span className="relative truncate">
        {unavailable ? `${name} non disponibile`
          : pending ? `Apertura in corso: ${name}`
          : unlocked ? `${name} aperta`
            : failed ? `Riprova — ${name}`
              : `Tieni premuto: apri ${name}`}
      </span>
    </button>
    </>
  )
}
