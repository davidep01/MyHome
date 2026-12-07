import { fanControls, fanPercentage, humidityRange, humidityTarget, humidityModes } from '../../lib/airControls'
import { controlRange, snapControlValue } from '../../lib/controlRange'
import { isCommandBusy, performEntityAction } from '../../lib/entityActions'
import { CommandStatusLine } from '../widgets/CommandStatusLine'
import { useEffect, useId, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { describeEntityCard } from '../../lib/entityCard'
import type { HassEntity } from 'home-assistant-js-websocket'
import {
  ChevronDown, ChevronUp, Home, Lock, LockOpen, MapPin, Maximize2, Pause, Play, Power, Square,
} from 'lucide-react'
import { callService } from '../../api/ha-websocket'
import { CameraStream } from '../widgets/CameraStream'
import { stateLabel } from '../widgets/utils/stateLabel'
import { entityName } from '../widgets/utils/mapEntityToWidgetCard'
import { useEntityStore } from '../../store/entities'
import { useUIStore } from '../../store/ui'
import { useHaptic } from '../../hooks/useHaptic'
import { useActionFeedback } from '../../hooks/useActionFeedback'
import { cn } from '../../lib/utils'
import { isSensitiveEntityAttribute } from '../../lib/entityAttributes'
import { HoldDangerAction } from '../controls/HoldDangerAction'
import { useGuestMode } from '../../hooks/useGuestMode'
import { useTabletLayout } from '../../hooks/useTabletLayout'
import { GuestSensitiveButton } from '../controls/GuestSensitiveButton'

/**
 * Controlli universali del pannello contestuale (Q3): ogni dominio HA ha la
 * sua plancia operativa — niente più "Controlli avanzati non disponibili".
 * I domini con un detail dedicato (light/climate/media/alarm) non passano di qui.
 */
export function GenericDetail({ entity }: { entity: HassEntity }) {
  const guest = useGuestMode()
  const override = useTabletLayout().data?.deviceOverrides?.[entity.entity_id]
  const domain = entity.entity_id.split('.')[0]
  const setOptimisticState = useEntityStore((s) => s.setOptimisticState)
  const setSelectedEntity = useUIStore((s) => s.setSelectedEntity)
  const setFullscreenCamera = useUIStore((s) => s.setFullscreenCamera)
  const { light: hLight, medium, heavy } = useHaptic()
  const { feedbackClass, actionFailed } = useActionFeedback()
  const unavailable = ['unavailable', 'unknown'].includes(entity.state)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const busyRef = useRef(false)

  const act = (action: () => Promise<unknown>, optimistic?: () => void, rollback?: () => void) => {
    if (busyRef.current || unavailable) return
    busyRef.current = true
    setPending(true)
    setError(null)
    void performEntityAction(entity.entity_id, () => optimistic?.(), action, rollback)
      .catch((err: unknown) => {
        // Secondo comando mentre il primo è in volo: non è un errore.
        if (isCommandBusy(err)) return
        actionFailed()
        setError(err instanceof Error && err.message ? err.message : 'Comando non riuscito')
      })
      .finally(() => {
        busyRef.current = false
        setPending(false)
      })
  }

  const call = (service: string, data?: Record<string, unknown>, serviceDomain = domain) =>
    callService(serviceDomain, service, { entity_id: entity.entity_id, ...data })

  const attrs = entity.attributes ?? {}
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
  const disabled = unavailable || pending
  const fan = fanControls(attrs)
  const humidity = humidityRange(attrs)
  const descriptor = describeEntityCard(entity, { entityId: entity.entity_id, type: override?.type })
  const momentary = descriptor.interaction === 'momentary-hold'
  const guestGate = guest && domain === 'cover' && ['gate', 'garage', 'garage_door', 'door'].includes(String(attrs.device_class ?? ''))

  const on = entity.state === 'on'
  // Un solo colore per categoria (K11): il comando del dettaglio prende lo
  // stesso colore della tessera, calcolato dal modello condiviso della card.
  const categoryColor = describeEntityCard(entity, { entityId: entity.entity_id }).accentColor
  const toggle = () => {
    const next = on ? 'off' : 'on'
    act(
      () => call(on ? 'turn_off' : 'turn_on'),
      () => { hLight(); setOptimisticState(entity.entity_id, next) },
      () => setOptimisticState(entity.entity_id, entity.state),
    )
  }

  return (
    <div className={cn('space-y-4', feedbackClass)} aria-busy={pending}>
      {/* ── Controlli per dominio ── */}
      {momentary && <GuestSensitiveButton label={`Apri ${entityName(entity)}`} disabled={disabled}
        onAction={() => act(() => call(domain === 'button' || domain === 'input_button' ? 'press' : 'turn_on'))} />}
      {!momentary && (domain === 'switch' || domain === 'input_boolean' || domain === 'automation' || domain === 'remote') && (
        <ToggleRow label={on ? 'Acceso' : 'Spento'} checked={on} disabled={disabled} onToggle={toggle} color={categoryColor} />
      )}

      {domain === 'siren' && (
        <div className="flex items-center justify-between gap-3 rounded-[14px] bg-[var(--fill-subtle)] px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-[var(--ink)]">Sirena {on ? 'attiva' : 'spenta'}</p>
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">L’attivazione richiede una pressione prolungata.</p>
          </div>
          <HoldDangerAction active={on} disabled={disabled} onActivate={toggle} onDeactivate={toggle} label={entityName(entity)} />
        </div>
      )}

      {domain === 'fan' && (
        <>
          <ToggleRow label={on ? 'Acceso' : 'Spento'} checked={on} disabled={disabled} onToggle={toggle} color={categoryColor} />
          {fan.speed && num(attrs.percentage) !== undefined && (
            <SliderRow
              label="Velocità"
              step={fan.step}
              value={num(attrs.percentage) ?? 0}
              disabled={disabled || !on}
              onCommit={(raw) => {
                const v = fanPercentage(raw, attrs)
                act(
                  () => call('set_percentage', { percentage: v }),
                  () => setOptimisticState(entity.entity_id, v > 0 ? 'on' : 'off', { percentage: v }),
                  () => setOptimisticState(entity.entity_id, entity.state, { percentage: attrs.percentage }),
                )
              }}
            />
          )}
          <OptionChips
            label="Modalità"
            options={fan.presets ? fan.modes : []}
            current={attrs.preset_mode as string | undefined}
            disabled={disabled}
            onPick={(mode) => act(
              () => call('set_preset_mode', { preset_mode: mode }),
              () => { medium(); setOptimisticState(entity.entity_id, entity.state, { preset_mode: mode }) },
              () => setOptimisticState(entity.entity_id, entity.state, { preset_mode: attrs.preset_mode }),
            )}
          />
          {fan.oscillation && <ToggleRow label="Oscillazione" checked={attrs.oscillating === true} disabled={disabled || !on} onToggle={() => act(
            () => call('oscillate', {oscillating:attrs.oscillating !== true}),
            () => setOptimisticState(entity.entity_id, entity.state, {oscillating:attrs.oscillating !== true}),
            () => setOptimisticState(entity.entity_id, entity.state, {oscillating:attrs.oscillating}),
          )} color={categoryColor} />}
          {fan.direction && <OptionChips label="Direzione" options={['Avanti','Indietro']} current={attrs.direction === 'reverse' ? 'Indietro' : 'Avanti'} disabled={disabled || !on} onPick={label => {
            const direction = label === 'Avanti' ? 'forward' : 'reverse'
            act(() => call('set_direction', {direction}), () => setOptimisticState(entity.entity_id, entity.state, {direction}), () => setOptimisticState(entity.entity_id, entity.state, {direction:attrs.direction}))
          }} />}
        </>
      )}

      {domain === 'humidifier' && (
        <>
          <ToggleRow label={on ? 'Acceso' : 'Spento'} checked={on} disabled={disabled} onToggle={toggle} color={categoryColor} />
          {num(attrs.humidity) !== undefined && (
            <SliderRow
              label={`Umidità target${num(attrs.current_humidity) !== undefined ? ` · attuale ${Math.round(num(attrs.current_humidity)!)}%` : ''}`}
              value={num(attrs.humidity) ?? 50}
              min={humidity.min}
              max={humidity.max}
              step={humidity.step}
              disabled={disabled || !on}
              onCommit={(raw) => {
                const v = humidityTarget(raw, attrs)
                act(
                  () => call('set_humidity', { humidity: v }),
                  () => setOptimisticState(entity.entity_id, 'on', { humidity: v }),
                  () => setOptimisticState(entity.entity_id, entity.state, { humidity: attrs.humidity }),
                )
              }}
            />
          )}
          <OptionChips
            label="Modalità"
            options={humidityModes(attrs)}
            current={attrs.mode as string | undefined}
            disabled={disabled}
            onPick={(mode) => act(
              () => call('set_mode', { mode }),
              () => { medium(); setOptimisticState(entity.entity_id, entity.state, { mode }) },
              () => setOptimisticState(entity.entity_id, entity.state, { mode: attrs.mode }),
            )}
          />
        </>
      )}

      {(domain === 'cover' || domain === 'valve') && (
        <>
          <div className="grid grid-cols-3 gap-2">
            {guestGate ? <GuestSensitiveButton label="Apri" disabled={disabled} onAction={() => act(
              () => call('open_cover'),
              () => { medium(); setOptimisticState(entity.entity_id, 'opening') },
              () => setOptimisticState(entity.entity_id, entity.state),
            )} /> : <ActionButton Icon={ChevronUp} label="Apri" disabled={disabled} onClick={() => act(
              () => call(domain === 'valve' ? 'open_valve' : 'open_cover'),
              () => { medium(); setOptimisticState(entity.entity_id, 'opening') },
              () => setOptimisticState(entity.entity_id, entity.state),
            )} />}
            <ActionButton Icon={Square} label="Stop" disabled={disabled} onClick={() => act(
              () => call(domain === 'valve' ? 'stop_valve' : 'stop_cover'),
              medium,
            )} />
            {guestGate ? <GuestSensitiveButton label="Chiudi" disabled={disabled} onAction={() => act(
              () => call('close_cover'),
              () => { medium(); setOptimisticState(entity.entity_id, 'closing') },
              () => setOptimisticState(entity.entity_id, entity.state),
            )} /> : <ActionButton Icon={ChevronDown} label="Chiudi" disabled={disabled} onClick={() => act(
              () => call(domain === 'valve' ? 'close_valve' : 'close_cover'),
              () => { medium(); setOptimisticState(entity.entity_id, 'closing') },
              () => setOptimisticState(entity.entity_id, entity.state),
            )} />}
          </div>
          {!guestGate && num(attrs.current_position) !== undefined && (
            <SliderRow
              label="Posizione"
              value={num(attrs.current_position) ?? 0}
              disabled={disabled}
              onCommit={(v) => act(
                () => call(domain === 'valve' ? 'set_valve_position' : 'set_cover_position', { position: v }),
                () => setOptimisticState(entity.entity_id, entity.state, { current_position: v }),
                () => setOptimisticState(entity.entity_id, entity.state, { current_position: attrs.current_position }),
              )}
            />
          )}
        </>
      )}

      {domain === 'lock' && <LockControl entity={entity} act={act} call={call} haptic={heavy} setOptimistic={setOptimisticState} disabled={disabled || ['locking', 'unlocking', 'jammed'].includes(entity.state)} />}

      {(domain === 'vacuum' || domain === 'lawn_mower') && (
        <div className="grid grid-cols-3 gap-2">
          {domain === 'vacuum' ? (
            <>
              <ActionButton Icon={Play} label={entity.state === 'cleaning' ? 'In pulizia' : 'Avvia'} disabled={disabled || entity.state === 'cleaning'} onClick={() => act(
                () => call('start'),
                () => { medium(); setOptimisticState(entity.entity_id, 'cleaning') },
                () => setOptimisticState(entity.entity_id, entity.state),
              )} />
              <ActionButton Icon={Pause} label="Pausa" disabled={disabled || entity.state !== 'cleaning'} onClick={() => act(
                () => call('pause'),
                () => { medium(); setOptimisticState(entity.entity_id, 'paused') },
                () => setOptimisticState(entity.entity_id, entity.state),
              )} />
              <ActionButton Icon={Home} label="Base" disabled={disabled} onClick={() => act(
                () => call('return_to_base'),
                () => { medium(); setOptimisticState(entity.entity_id, 'returning') },
                () => setOptimisticState(entity.entity_id, entity.state),
              )} />
            </>
          ) : (
            <>
              <ActionButton Icon={Play} label={entity.state === 'mowing' ? 'In taglio' : 'Avvia'} disabled={disabled || entity.state === 'mowing'} onClick={() => act(
                () => call('start_mowing'),
                () => { medium(); setOptimisticState(entity.entity_id, 'mowing') },
                () => setOptimisticState(entity.entity_id, entity.state),
              )} />
              <ActionButton Icon={Pause} label="Pausa" disabled={disabled || entity.state !== 'mowing'} onClick={() => act(
                () => call('pause'),
                () => { medium(); setOptimisticState(entity.entity_id, 'paused') },
                () => setOptimisticState(entity.entity_id, entity.state),
              )} />
              <ActionButton Icon={Home} label="Base" disabled={disabled} onClick={() => act(
                () => call('dock'),
                () => { medium(); setOptimisticState(entity.entity_id, 'returning') },
                () => setOptimisticState(entity.entity_id, entity.state),
              )} />
            </>
          )}
          {domain === 'vacuum' && (
            <button
              type="button"
              onClick={() => act(() => call('locate'), hLight)}
              disabled={disabled}
              className="col-span-3 flex min-h-[44px] items-center justify-center gap-2 rounded-[12px] bg-[var(--fill-subtle)] text-sm font-semibold text-[var(--ink-secondary)] transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <MapPin size={15} aria-hidden="true" /> Localizza
            </button>
          )}
        </div>
      )}

      {(domain === 'scene' || domain === 'script') && (
        <ActionButton
          Icon={Play}
          label={domain === 'scene' ? 'Attiva scena' : 'Esegui script'}
          primary
          disabled={disabled}
          onClick={() => act(() => call('turn_on'), medium)}
        />
      )}

      {!momentary && (domain === 'button' || domain === 'input_button') && (
        <ActionButton Icon={Power} label="Premi" primary disabled={disabled} onClick={() => act(() => call('press'), medium)} />
      )}

      {(domain === 'select' || domain === 'input_select') && (
        <OptionChips
          label="Opzioni"
          options={(attrs.options as string[] | undefined) ?? []}
          current={entity.state}
          disabled={disabled}
          onPick={(option) => {
            act(
              () => call('select_option', { option }),
              () => { hLight(); setOptimisticState(entity.entity_id, option) },
              () => setOptimisticState(entity.entity_id, entity.state),
            )
          }}
        />
      )}

      {(domain === 'number' || domain === 'input_number') && (
        <SliderRow
          label={`Valore${attrs.unit_of_measurement ? ` (${attrs.unit_of_measurement})` : ''}`}
          value={Number(entity.state) || 0}
          min={num(attrs.min) ?? 0}
          max={num(attrs.max) ?? 100}
          step={num(attrs.step) ?? 1}
          disabled={disabled}
          onCommit={(v) => {
            act(
              () => call('set_value', { value: v }),
              () => setOptimisticState(entity.entity_id, String(v)),
              () => setOptimisticState(entity.entity_id, entity.state),
            )
          }}
        />
      )}

      {domain === 'water_heater' && (
        <>
          {num(attrs.temperature) !== undefined && (
            <SliderRow
              label="Temperatura target (°C)"
              value={num(attrs.temperature) ?? 40}
              min={num(attrs.min_temp) ?? 30}
              max={num(attrs.max_temp) ?? 70}
              disabled={disabled}
              onCommit={(v) => act(
                () => call('set_temperature', { temperature: v }),
                () => setOptimisticState(entity.entity_id, entity.state, { temperature: v }),
                () => setOptimisticState(entity.entity_id, entity.state, { temperature: attrs.temperature }),
              )}
            />
          )}
          <OptionChips
            label="Modalità"
            options={(attrs.operation_list as string[] | undefined) ?? []}
            current={entity.state}
            disabled={disabled}
            onPick={(mode) => act(
              () => call('set_operation_mode', { operation_mode: mode }),
              () => { medium(); setOptimisticState(entity.entity_id, mode) },
              () => setOptimisticState(entity.entity_id, entity.state),
            )}
          />
        </>
      )}

      {domain === 'camera' && (
        <div className="relative h-[220px] overflow-hidden rounded-[16px]">
          <CameraStream entityId={entity.entity_id} fit="cover" badge />
          <button
            type="button"
            onClick={() => {
              setSelectedEntity(null)
              setFullscreenCamera(entity.entity_id)
            }}
            className="absolute right-3 top-3 z-20 flex min-h-11 items-center gap-2 rounded-full bg-[var(--fill-subtle)] px-4 text-sm font-semibold text-white backdrop-blur transition active:scale-95"
            aria-label={`Apri ${entityName(entity)} a schermo intero`}
          >
            <Maximize2 size={17} aria-hidden="true" /> Schermo intero
          </button>
        </div>
      )}

      {/* Esito del comando: Invio… → Ricevuto… → Eseguito | errore (testo + glifo). */}
      <CommandStatusLine entityId={entity.entity_id} pending={pending} localError={error} />

      {/* ── Sezione informativa, per tutti ── */}
      <AttributesCard entity={entity} />
    </div>
  )
}

// ── Primitive locali ─────────────────────────────────────────────────────────

function ToggleRow({ label, checked, disabled, onToggle, color = 'var(--ok-green)' }: { label: string; checked: boolean; disabled?: boolean; onToggle: () => void; color?: string }) {
  const controlId = useId()
  const statusId = useId()
  return (
    <div className="flex items-center justify-between rounded-[14px] bg-[var(--fill-subtle)] px-4 py-3">
      <label htmlFor={controlId} id={statusId} className="text-[15px] font-semibold text-[var(--ink)]">{label}</label>
      <button
        id={controlId}
        type="button"
        style={{ '--toggle-color': color } as CSSProperties}
        className={cn(
          'lg-toggle min-h-11 min-w-14 border-0 p-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-blue)]',
          checked && 'on',
        )}
        onClick={onToggle}
        disabled={disabled}
        role="switch"
        aria-checked={checked}
        aria-labelledby={statusId}
      >
        <span className="lg-toggle-knob" aria-hidden="true" />
      </button>
    </div>
  )
}

function SliderRow({
  label, value, min = 0, max = 100, step = 1, disabled, onCommit,
}: {
  label: string; value: number; min?: number; max?: number; step?: number; disabled?: boolean; onCommit: (v: number) => void
}) {
  const inputId = useId()
  const valueId = useId()
  const [draft, setDraft] = useState<number | null>(null)
  const draftRef = useRef<number | null>(null)
  const range = controlRange(min, max, step)
  const shown = draft ?? snapControlValue(value, range.min, range.max, range.step)

  const updateDraft = (next: number) => {
    draftRef.current = next
    setDraft(next)
  }

  const commitDraft = () => {
    if (disabled || draftRef.current === null) return
    const next = draftRef.current
    draftRef.current = null
    setDraft(null)
    onCommit(next)
  }

  return (
    <div className="space-y-1.5 rounded-[14px] bg-[var(--fill-subtle)] px-4 py-3">
      <div className="flex items-center justify-between">
        <label htmlFor={inputId} className="text-xs font-semibold text-[var(--ink-secondary)]">{label}</label>
        <output id={valueId} htmlFor={inputId} className="text-sm font-semibold tabular-nums text-[var(--ink)]">
          {shown.toLocaleString('it-IT', { maximumFractionDigits: 6 })}
        </output>
      </div>
      <input
        id={inputId}
        type="range"
        min={range.min}
        max={range.max}
        step={range.step}
        value={shown}
        disabled={disabled}
        aria-describedby={valueId}
        onChange={(e) => updateDraft(Number(e.currentTarget.value))}
        onPointerUp={commitDraft}
        onPointerCancel={() => { draftRef.current = null; setDraft(null) }}
        onKeyUp={(event) => {
          if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(event.key)) {
            commitDraft()
          }
        }}
        onBlur={commitDraft}
        className="min-h-11 w-full touch-none accent-[var(--action-blue)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-blue)] disabled:opacity-40"
      />
    </div>
  )
}

function OptionChips({
  label, options, current, disabled, onPick,
}: {
  label: string; options: string[]; current?: string; disabled?: boolean; onPick: (option: string) => void
}) {
  const labelId = useId()
  if (options.length === 0) return null
  return (
    <div className="space-y-1.5">
      <p id={labelId} className="px-1 text-xs font-semibold text-[var(--ink-secondary)]">{label}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-labelledby={labelId}>
        {options.map((option) => (
          <button
            type="button"
            key={option}
            onClick={() => onPick(option)}
            disabled={disabled}
            aria-pressed={option === current}
            className={cn(
              'min-h-[44px] rounded-full px-4 text-sm font-semibold transition active:scale-95 disabled:opacity-40',
              option === current ? 'bg-[var(--action-blue)] text-white' : 'bg-[var(--fill-subtle)] text-[var(--ink-secondary)]',
            )}
          >
            {stateLabel(option)}
          </button>
        ))}
      </div>
    </div>
  )
}

function ActionButton({
  Icon, label, onClick, disabled, primary,
}: {
  Icon: React.ElementType; label: string; onClick: () => void; disabled?: boolean; primary?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex min-h-[48px] items-center justify-center gap-2 rounded-[12px] text-sm font-semibold transition active:scale-[0.97] disabled:opacity-40',
        primary ? 'w-full bg-[var(--action-blue)] text-white' : 'bg-[var(--fill-subtle)] text-[var(--ink-secondary)]',
      )}
    >
      <Icon size={16} aria-hidden="true" /> {label}
    </button>
  )
}

/** Serratura: mai un toggle — sblocco con pressione prolungata 900ms (canone). */
function LockControl({
  entity, act, call, haptic, setOptimistic, disabled,
}: {
  entity: HassEntity
  act: (a: () => Promise<unknown>, optimistic?: () => void, rollback?: () => void) => void
  call: (service: string) => Promise<void>
  haptic: () => void
  setOptimistic: (id: string, state: string) => void
  disabled?: boolean
}) {
  const guest = useGuestMode()
  const locked = entity.state === 'locked'
  const [holding, setHolding] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const instructionId = useId()
  const latest = useRef({ disabled, locked })
  useEffect(() => { latest.current = { disabled, locked } }, [disabled, locked])

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  const startHold = () => {
    if (disabled) return
    if (!locked) { // bloccare è immediato
      act(
        () => call('lock'),
        () => { haptic(); setOptimistic(entity.entity_id, 'locking') },
        () => setOptimistic(entity.entity_id, entity.state),
      )
      return
    }
    if (timer.current) return
    setHolding(true)
    timer.current = setTimeout(() => {
      timer.current = null
      setHolding(false)
      if (latest.current.disabled || !latest.current.locked) return
      act(
        () => call('unlock'),
        () => { haptic(); setOptimistic(entity.entity_id, 'unlocking') },
        () => setOptimistic(entity.entity_id, entity.state),
      )
    }, 900)
  }
  const cancelHold = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    setHolding(false)
  }

  if (guest) return <GuestSensitiveButton
    label={locked ? 'Sblocca serratura' : 'Blocca serratura'} disabled={disabled}
    onAction={() => {
      const current = useEntityStore.getState().entities[entity.entity_id]
      if (!current || !['locked', 'unlocked'].includes(current.state)) return
      const unlocking = current.state === 'locked'
      act(() => call(unlocking ? 'unlock' : 'lock'),
        () => { haptic(); setOptimistic(entity.entity_id, unlocking ? 'unlocking' : 'locking') },
        () => setOptimistic(entity.entity_id, current.state))
    }} />

  return (
    <button
      type="button"
      onPointerDown={(event) => { if (event.isPrimary && event.button === 0) startHold() }}
      onPointerUp={cancelHold}
      onPointerCancel={cancelHold}
      onPointerLeave={cancelHold}
      onKeyDown={(event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return
        event.preventDefault()
        if (!event.repeat) startHold()
      }}
      onKeyUp={(event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return
        event.preventDefault()
        cancelHold()
      }}
      onBlur={cancelHold}
      disabled={disabled || ['unavailable', 'unknown'].includes(entity.state)}
      aria-describedby={instructionId}
      aria-busy={holding}
      className={cn(
        'relative flex w-full min-h-[56px] items-center justify-center gap-2 overflow-hidden rounded-[14px] text-base font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-blue)] disabled:cursor-not-allowed disabled:opacity-40',
        locked ? 'bg-[var(--fill-subtle)] text-[var(--ink)]' : 'bg-[var(--action-blue)] text-white',
        holding && 'scale-[0.98]',
      )}
    >
      {/* progress della pressione prolungata */}
      {holding && (
        <span
          className="absolute inset-y-0 left-0 bg-[var(--action-blue)]/25"
          style={{ animation: 'lock-hold-fill 900ms linear forwards' }}
        />
      )}
      {locked ? <LockOpen size={18} className="relative" aria-hidden="true" /> : <Lock size={18} className="relative" aria-hidden="true" />}
      <span className="relative">
        {locked ? 'Tieni premuto per sbloccare' : 'Tocca per bloccare'}
      </span>
      <span id={instructionId} className="sr-only">
        {locked ? 'Con la tastiera, tieni premuto Spazio o Invio per 900 millisecondi.' : 'Premi Spazio o Invio per bloccare.'}
      </span>
    </button>
  )
}

const NOISY_ATTRS = new Set([
  'friendly_name', 'icon', 'supported_features', 'attribution', 'entity_picture',
  'device_class', 'state_class', 'options', 'preset_modes', 'available_modes',
  'operation_list', 'hvac_modes', 'fan_modes', 'supported_color_modes', 'effect_list',
])

function AttributesCard({ entity }: { entity: HassEntity }) {
  const rows = Object.entries(entity.attributes ?? {})
    .filter(([k, v]) => !NOISY_ATTRS.has(k) && !isSensitiveEntityAttribute(k)
      && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'))
    .slice(0, 10)

  return (
    <div className="rounded-[16px] bg-[var(--fill-subtle)] p-4">
      <p className="text-2xl font-semibold text-[var(--ink)]">
        {entity.entity_id.startsWith('camera.') && entity.state !== 'unavailable'
          ? 'Disponibile'
          : stateLabel(entity.state)}
        {entity.attributes?.unit_of_measurement ? <span className="ml-1 text-base font-semibold text-[var(--ink-secondary)]">{String(entity.attributes.unit_of_measurement)}</span> : null}
      </p>
      {rows.length > 0 && (
        <div className="mt-3 space-y-1">
          {rows.map(([key, value]) => (
            <div key={key} className="flex items-center justify-between gap-3 text-xs">
              <span className="text-[var(--ink-secondary)]">{key.replace(/_/g, ' ')}</span>
              <span className="truncate font-semibold text-[var(--ink-secondary)]">{String(value)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
