import { useMemo, useState } from 'react'
import { ShieldCheck, ShieldOff, ShieldAlert, Delete, DoorOpen } from 'lucide-react'
import type { HassEntity } from 'home-assistant-js-websocket'
import { useHAService } from '../../hooks/useHAService'
import { useHaptic } from '../../hooks/useHaptic'
import { useActionFeedback } from '../../hooks/useActionFeedback'
import { useEntityStore } from '../../store/entities'
import { useEntityPlatforms } from '../../hooks/useEntityPlatforms'
import { ALARM_STATE_LABELS, alarmTone, availableArmModes, isArmed } from '../../lib/alarm'
import { cn } from '../../lib/utils'
import { useGuestMode } from '../../hooks/useGuestMode'
import { GuestSensitiveButton } from '../controls/GuestSensitiveButton'

const BYPASS_LABEL: Record<string, string> = { Never: 'Mai', Faulted: 'Se aperto', Always: 'Sempre' }

export function AlarmDetail({ entity }: { entity: HassEntity }) {
  const guest = useGuestMode()
  const { call } = useHAService()
  const { light, medium } = useHaptic()
  const { feedbackClass, actionFailed } = useActionFeedback()
  const setOptimisticState = useEntityStore((s) => s.setOptimisticState)
  const entities = useEntityStore((s) => s.entities)
  const platforms = useEntityPlatforms()

  const entityId = entity.entity_id
  const state = entity.state
  const armed = isArmed(state)
  const feat = Number(entity.attributes?.supported_features ?? 0)
  const codeRequired = Boolean(entity.attributes?.code_arm_required)
  const codeFormat = String(entity.attributes?.code_format ?? '').toLowerCase() // 'number' | 'text' | ''
  const modes = availableArmModes(feat)
  const tone = alarmTone(state)
  const Icon = state === 'triggered' ? ShieldAlert : armed ? ShieldCheck : ShieldOff

  const [code, setCode] = useState('')
  const [bypassOpen, setBypassOpen] = useState(false)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [busyBypass, setBusyBypass] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Per-sensor bypass controls (Ring exposes `select.<sensor>_bypass_mode`).
  // Scope them to this alarm's integration once the registry has loaded.
  const alarmPlatform = platforms[entityId]
  const bypassSelects = useMemo(() => {
    const all = Object.values(entities).filter(
      (e) => e.entity_id.startsWith('select.') && e.entity_id.endsWith('_bypass_mode'),
    )
    const scoped = alarmPlatform
      ? all.filter((s) => !platforms[s.entity_id] || platforms[s.entity_id] === alarmPlatform)
      : all
    return scoped.sort((a, b) =>
      String(a.attributes?.friendly_name ?? a.entity_id).localeCompare(String(b.attributes?.friendly_name ?? b.entity_id)),
    )
  }, [entities, platforms, alarmPlatform])

  const binarySensors = useMemo(
    () => Object.values(entities).filter((e) => e.entity_id.startsWith('binary_sensor.')),
    [entities],
  )
  const sensorName = (s: HassEntity) =>
    String(s.attributes?.friendly_name ?? s.entity_id).replace(/\s*bypass mode$/i, '').trim()
  const isSensorOpen = (s: HassEntity) => {
    const name = sensorName(s).toLowerCase()
    return binarySensors.some(
      (b) => String(b.attributes?.friendly_name ?? '').toLowerCase() === name && b.state === 'on',
    )
  }

  const setBypass = async (sensor: HassEntity, option: string) => {
    if (busyAction || busyBypass || sensor.state === option) return
    light()
    setError(null)
    setBusyBypass(sensor.entity_id)
    setOptimisticState(sensor.entity_id, option)
    try {
      await call('select', 'select_option', { entity_id: sensor.entity_id, option })
    } catch {
      setOptimisticState(sensor.entity_id, sensor.state)
      actionFailed()
      setError('Non è stato possibile aggiornare il bypass. Riprova.')
    } finally {
      setBusyBypass(null)
    }
  }

  /** Bypass currently-open contacts (Faulted = only while faulted; safe for closed ones). */
  const applyBypass = async (): Promise<() => Promise<void>> => {
    const changed = bypassSelects.filter((sensor) => {
      if (sensor.state !== 'Never') return false
      const options = (sensor.attributes?.options as string[] | undefined) ?? []
      return options.includes('Faulted')
    })

    const rollback = async () => {
      for (const sensor of changed) setOptimisticState(sensor.entity_id, sensor.state)
      await Promise.allSettled(
        changed.map((sensor) => call('select', 'select_option', {
          entity_id: sensor.entity_id,
          option: sensor.state,
        })),
      )
    }

    for (const sensor of changed) setOptimisticState(sensor.entity_id, 'Faulted')
    const results = await Promise.allSettled(
      changed.map((sensor) => call('select', 'select_option', {
        entity_id: sensor.entity_id,
        option: 'Faulted',
      })),
    )
    if (results.some((result) => result.status === 'rejected')) {
      await rollback()
      throw new Error('Bypass non applicato')
    }
    return rollback
  }

  const send = async (service: string, next: string) => {
    if (busyAction || busyBypass) return
    medium()
    setError(null)
    setBusyAction(service)
    let rollbackBypass: (() => Promise<void>) | undefined
    let alarmWasUpdated = false

    try {
      if (service !== 'alarm_disarm' && bypassOpen && bypassSelects.length > 0) {
        rollbackBypass = await applyBypass()
      }
      setOptimisticState(entityId, next)
      alarmWasUpdated = true
      const data: Record<string, unknown> = { entity_id: entityId }
      if (code) data.code = code // attach whenever the user typed one (disarm needs it too)
      await call('alarm_control_panel', service, data)
      setCode('')
    } catch {
      if (alarmWasUpdated) setOptimisticState(entityId, state)
      await rollbackBypass?.()
      actionFailed()
      setError('Comando non eseguito. Controlla connessione, sensori e codice, poi riprova.')
    } finally {
      setBusyAction(null)
    }
  }

  // `code_arm_required` only governs *arming*. Disarming a panel that uses a numeric
  // code virtually always needs the PIN, so show the keypad whenever it's armed too.
  const codeFormatNumber = codeFormat === 'number'
  const hasCode = codeFormatNumber || codeFormat === 'text'
  const needsCodeToArm = codeRequired && hasCode
  const needsCodeToDisarm = armed && hasCode
  const needsCode = needsCodeToArm || needsCodeToDisarm
  const busy = busyAction !== null || busyBypass !== null

  return (
    <div className={cn('flex flex-col gap-4', feedbackClass)} aria-busy={busy}>
      {/* Status hero */}
      <div className="flex flex-col items-center gap-3 rounded-[16px] py-6" style={{ background: tone.tint }} aria-live="polite">
        <div className="flex h-16 w-16 items-center justify-center rounded-full" style={{ background: `${tone.color}22` }}>
          <Icon size={30} style={{ color: tone.color }} aria-hidden="true" />
        </div>
        <p className="text-base font-semibold" style={{ color: tone.color }}>
          {ALARM_STATE_LABELS[state] ?? state}
        </p>
      </div>

      {/* Code entry: numeric keypad when requested by HA, secure text otherwise. */}
      {needsCode && (
        <div className="rounded-[16px] bg-black/[0.04] p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--ink-tertiary)]">Codice</p>
          {codeFormatNumber ? (
            <>
              <div
                className="mb-3 flex h-11 items-center justify-center rounded-[10px] bg-white text-lg tracking-[0.3em] text-[#1d1d1f]"
                role="status"
                aria-live="polite"
                aria-label={code ? `Codice: ${code.length} cifre inserite` : 'Codice vuoto'}
              >
                {code.replace(/./g, '•') || '—'}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k, i) =>
                  k === '' ? <div key={i} /> : (
                    <button
                      type="button"
                      key={i}
                      onClick={() => setCode((c) => (k === 'del' ? c.slice(0, -1) : (c + k).slice(0, 8)))}
                      disabled={busy}
                      aria-label={k === 'del' ? 'Cancella ultima cifra' : undefined}
                      className="flex h-12 items-center justify-center rounded-[10px] bg-black/6 text-lg font-semibold text-[#1d1d1f] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0066cc] active:scale-95 hover:bg-black/10 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {k === 'del' ? <Delete size={18} aria-hidden="true" /> : k}
                    </button>
                  ),
                )}
              </div>
            </>
          ) : (
            <input
              type="password"
              value={code}
              onChange={(event) => setCode(event.target.value.slice(0, 32))}
              disabled={busy}
              autoComplete="off"
              inputMode="text"
              aria-label="Codice allarme"
              className="min-h-12 w-full rounded-[10px] bg-white px-3 text-base text-[#1d1d1f] outline-none focus:ring-2 focus:ring-[#0066cc] disabled:opacity-40"
            />
          )}
        </div>
      )}

      {/* Per-sensor bypass (e.g. Ring): set an open sensor to "Se aperto" to arm anyway */}
      {bypassSelects.length > 0 && (
        <div className="rounded-[16px] bg-black/[0.04] p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--ink-tertiary)]">Bypass sensori</p>
          <div className="space-y-2.5">
            {bypassSelects.map((s) => {
              const opts = (s.attributes?.options as string[] | undefined) ?? []
              const open = isSensorOpen(s)
              return (
                <div key={s.entity_id} className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[#1d1d1f]">{sensorName(s)}</p>
                    {open && (
                      <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-orange-600">
                        <DoorOpen size={12} /> Aperto ora
                      </span>
                    )}
                  </div>
                  <div
                    className="flex shrink-0 rounded-full bg-black/6 p-0.5"
                    role="group"
                    aria-label={`Bypass ${sensorName(s)}`}
                    aria-busy={busyBypass === s.entity_id}
                  >
                    {opts.map((o) => (
                      <button
                        type="button"
                        key={o}
                        onClick={() => void setBypass(s, o)}
                        disabled={busy || s.state === o}
                        aria-pressed={s.state === o}
                        className={cn(
                          'min-h-[44px] rounded-full px-2.5 py-1 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0066cc] disabled:cursor-not-allowed',
                          s.state === o ? 'bg-white text-[#1d1d1f] shadow-sm' : 'text-black/45 hover:text-black/70',
                        )}
                      >
                        {BYPASS_LABEL[o] ?? o}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
          <p className="mt-3 text-xs leading-snug text-[var(--ink-tertiary)]">
            “Se aperto” inserisce ignorando il sensore solo se è aperto al momento. “Sempre” lo esclude del tutto.
          </p>
        </div>
      )}

      {/* Mode buttons */}
      <div className="rounded-[16px] bg-black/[0.04] p-4">
        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--ink-tertiary)]">Modalità</p>

        {bypassSelects.length > 0 && (
          <button
            type="button"
            onClick={() => setBypassOpen((v) => !v)}
            disabled={busy}
            role="switch"
            aria-checked={bypassOpen}
            className={cn(
              'mb-3 flex w-full items-center justify-between gap-3 rounded-[12px] px-3.5 py-2.5 text-left text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0066cc] disabled:cursor-not-allowed disabled:opacity-40',
              bypassOpen ? 'bg-[#0066cc]/12 text-[#0066cc]' : 'bg-black/6 text-black/70 hover:bg-black/10',
            )}
          >
            <span>Inserisci ignorando i sensori aperti</span>
            <span className={cn('relative h-5 w-9 shrink-0 rounded-full transition-colors', bypassOpen ? 'bg-[#0066cc]' : 'bg-black/20')} aria-hidden="true">
              <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all', bypassOpen ? 'left-[18px]' : 'left-0.5')} />
            </span>
          </button>
        )}

        <div className="grid grid-cols-2 gap-2">
          {guest ? <GuestSensitiveButton label="Disinserisci allarme" className="col-span-2"
            disabled={busy || !armed || (needsCodeToDisarm && !code)}
            onAction={() => void send('alarm_disarm', 'disarmed')} /> : <button
            type="button"
            onClick={() => void send('alarm_disarm', 'disarmed')}
            disabled={busy || !armed || (needsCodeToDisarm && !code)}
            aria-pressed={!armed}
            className={cn(
              'col-span-2 rounded-[12px] py-3 text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0066cc] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40',
              !armed ? 'bg-green-500/20 text-green-700' : 'bg-black/6 text-black/70 hover:bg-black/10',
            )}
          >
            {busyAction === 'alarm_disarm' ? 'Disinserimento…' : 'Disinserisci'}
          </button>}
          {modes.map((m) => (
            <button
              type="button"
              key={m.id}
              onClick={() => void send(m.service, m.state)}
              disabled={busy || state === m.state || (needsCodeToArm && !code)}
              aria-pressed={state === m.state}
              className={cn(
                'rounded-[12px] py-3 text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0066cc] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40',
                state === m.state ? 'bg-orange-500/20 text-orange-700' : 'bg-black/6 text-black/70 hover:bg-black/10',
              )}
            >
              {busyAction === m.service ? 'Inserimento…' : m.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-[12px] bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}
