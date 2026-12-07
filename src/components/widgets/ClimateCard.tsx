import { DeviceCardExtras, type CardCommand } from './DeviceCardExtras'
import { isCommandBusy, performEntityAction } from '../../lib/entityActions'
import { commandPresentation, useCardCommand, type CommandPresentation } from './utils/commandStatus'
import { supportsCardFeature } from '../../lib/cardCapabilities'
import type { CSSProperties, ReactNode, ElementType } from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Clock3, Droplets, Fan, Flame, Minus, Plus, Power, Snowflake, Sparkles, Thermometer, Wind } from 'lucide-react'
import { useHAEntity } from '../../hooks/useHAEntity'
import { useHAService } from '../../hooks/useHAService'
import { useHaptic } from '../../hooks/useHaptic'
import { useActionFeedback } from '../../hooks/useActionFeedback'
import { useEntityStore } from '../../store/entities'
import { useUIStore } from '../../store/ui'
import {
  climateSummary,
  climateTemperatureTone,
  formatClimateDegrees,
  formatClimateTemp,
  getClimateControls,
  snapClimateTemperature,
  getClimateModes,
  getClimateOptionLabel,
  getClimateVisualState,
  getHvacModeLabel,
  pickOnHvacMode,
} from '../../lib/climate'
import { numericState } from './utils/formatWidgetValue'
import { useStaleLabel } from './utils/staleData'
import { availabilityLabel } from '../../lib/cardAvailability'
import { useSharedNow } from '../../hooks/useSharedNow'
import { cn } from '../../lib/utils'
import type { WidgetCardStatus, WidgetVisualSize } from './types'
import { WidgetCardControlButton, WidgetCardIcon, WidgetCardShell } from './WidgetCardBase'
import '../../styles/tile-climate.css'
import { temperatureTone, widgetTones, type RingTone } from './utils/getRingColorScale'

interface ClimateCardProps {
  entityId: string
  cardId?: string
  label: string
  size?: WidgetVisualSize
  className?: string
  isEditing?: boolean
  isDragging?: boolean
  iconOverride?: ElementType
}

const MODE_ICONS: Record<string, ElementType> = {
  off: Power,
  heat: Flame,
  cool: Snowflake,
  auto: Sparkles,
  heat_cool: Sparkles,
  dry: Droplets,
  fan_only: Fan,
}

const QUICK_MODE_ORDER = ['heat_cool', 'auto', 'cool', 'heat', 'dry', 'fan_only']
/** Ordine del segmented della taglia L: solo modalità supportate da hvac_modes. */
const SEGMENT_ORDER = ['off', 'heat', 'cool', 'heat_cool', 'auto', 'dry', 'fan_only']
const SEGMENT_LABELS: Record<string, string> = { heat_cool: 'Caldo/freddo' }
const MODE_TONE_VAR: Record<string, string> = { heat: 'var(--hot-red)', cool: 'var(--cold-blue)', dry: 'var(--state-water)' }

function numberAttr(value: unknown): number | undefined {
  return numericState(value)
}

function listAttr(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function climateTone(tone: ReturnType<typeof getClimateVisualState>['tone']): RingTone {
  if (tone === 'heating') return widgetTones.heat
  if (tone === 'cooling') return widgetTones.cool
  if (tone === 'drying') return widgetTones.water
  if (tone === 'fan') return widgetTones.ok
  return widgetTones.neutral
}

function climateStatus(tone: ReturnType<typeof getClimateVisualState>['tone']): WidgetCardStatus {
  if (tone === 'heating') return 'heating'
  if (tone === 'cooling') return 'cooling'
  if (tone === 'drying') return 'dry'
  if (tone === 'fan') return 'fan'
  if (tone === 'off') return 'off'
  if (tone === 'unavailable') return 'unavailable'
  return 'idle'
}

function modeIconKey(visual: ReturnType<typeof getClimateVisualState>): string {
  if (visual.activeAction === 'heating') return 'heat'
  if (visual.activeAction === 'cooling') return 'cool'
  if (visual.activeAction === 'drying') return 'dry'
  if (visual.activeAction === 'fan') return 'fan_only'
  return visual.mode
}

/** Card clima canonica: un'unica sorgente live, cinque layout realmente adattivi. */
export function ClimateCard({
  entityId,
  cardId,
  label,
  size = 'M',
  className,
  isEditing = false,
  isDragging = false,
  iconOverride,
}: ClimateCardProps) {
  const entity = useHAEntity(entityId)
  const { call } = useHAService()
  const { light, medium } = useHaptic()
  const { feedbackClass, actionFailed } = useActionFeedback()
  const setOptimisticState = useEntityStore((state) => state.setOptimisticState)
  const setSelectedEntity = useUIStore((state) => state.setSelectedEntity)
  const busyRef = useRef(false)
  const [pendingAction, setPendingAction] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const { current, target, min, max, step, unit, adjustable } = getClimateControls(entity)
  const humidity = numberAttr(entity?.attributes?.current_humidity)
  const modes = getClimateModes(entity)
  const fanModes = listAttr(entity?.attributes?.fan_modes)
  const fanSupported = supportsCardFeature(entity?.attributes ?? {}, 8, fanModes.length > 0) && fanModes.length > 0
  const fanMode = typeof entity?.attributes?.fan_mode === 'string' ? entity.attributes.fan_mode : undefined
  const swingMode = typeof entity?.attributes?.swing_mode === 'string' ? entity.attributes.swing_mode : undefined
  const presetMode = typeof entity?.attributes?.preset_mode === 'string' ? entity.attributes.preset_mode : undefined
  const visual = getClimateVisualState(entity)
  const modeTone = climateTone(visual.tone)
  const targetTone = temperatureTone(target ?? current, unit)
  const Icon = iconOverride ?? MODE_ICONS[modeIconKey(visual)] ?? Thermometer
  const unavailable = visual.unavailable
  const busy = pendingAction !== null
  const cmd = useCardCommand(entityId)
  // L'errore locale (es. dispositivo non disponibile) sparisce da sé come quello dello store.
  useEffect(() => {
    if (!error) return
    const timer = setTimeout(() => setError(null), 6_000)
    return () => clearTimeout(timer)
  }, [error])
  const effectiveCmd = busy && cmd.phase === 'idle' ? { ...cmd, phase: 'sent' as const } : cmd
  const command = commandPresentation(effectiveCmd, effectiveCmd.phase === 'failed' || effectiveCmd.phase === 'sent' ? null : error)
  const controlsDisabled = busy || unavailable || isEditing
  const onMode = pickOnHvacMode(modes, entity?.state)
  const quickModes = useMemo(() => {
    const currentMode = visual.mode !== 'off' ? visual.mode : undefined
    return [...new Set([currentMode, ...QUICK_MODE_ORDER])]
      .filter((mode): mode is string => typeof mode === 'string' && modes.includes(mode))
      .slice(0, 4)
  }, [modes, visual.mode])

  const segmentModes = useMemo(() => SEGMENT_ORDER.filter((mode) => modes.includes(mode)), [modes])

  const perform = (
    key: string,
    optimistic: () => void,
    task: () => Promise<unknown>,
    rollback: () => void,
  ) => {
    if (busyRef.current || unavailable || isEditing) return
    busyRef.current = true
    setPendingAction(key)
    setError(null)
    void performEntityAction(entityId, optimistic, task, rollback)
      .catch((err: unknown) => {
        if (isCommandBusy(err)) return
        actionFailed()
        setError(err instanceof Error && err.message ? err.message : 'Comando non riuscito')
      })
      .finally(() => {
        busyRef.current = false
        setPendingAction(null)
      })
  }

  const setTemperature = (nextValue: number) => {
    if (!entity || !adjustable || target === undefined) return
    const next = snapClimateTemperature(nextValue, min, max, step)
    if (next === target) return
    perform(
      'temperature',
      () => { light(); setOptimisticState(entityId, entity.state, { temperature: next }) },
      () => call('climate', 'set_temperature', { entity_id: entityId, temperature: next }),
      () => setOptimisticState(entityId, entity.state, { temperature: target }),
    )
  }

  const setMode = (mode: string) => {
    if (!entity) return
    const previousAction = entity.attributes?.hvac_action
    perform(
      `mode:${mode}`,
      () => { medium(); setOptimisticState(entityId, mode, { hvac_action: mode === 'off' ? 'off' : undefined }) },
      () => call('climate', 'set_hvac_mode', { entity_id: entityId, hvac_mode: mode }),
      () => setOptimisticState(entityId, entity.state, { hvac_action: previousAction }),
    )
  }

  const togglePower = () => setMode(visual.isOn ? 'off' : onMode)

  const cycleFan = () => {
    if (!entity || !fanSupported) return
    const index = Math.max(0, fanModes.indexOf(fanMode ?? fanModes[0]))
    const next = fanModes[(index + 1) % fanModes.length]
    perform(
      'fan',
      () => { light(); setOptimisticState(entityId, entity.state, { fan_mode: next }) },
      () => call('climate', 'set_fan_mode', { entity_id: entityId, fan_mode: next }),
      () => setOptimisticState(entityId, entity.state, { fan_mode: fanMode }),
    )
  }

  const extraCommand:CardCommand=(service,data,attributes,state)=>{
    if(!entity)return
    perform(service,()=>{light();if(attributes||state)setOptimisticState(entityId,state??entity.state,attributes)},()=>call('climate',service,{entity_id:entityId,...data}),()=>setOptimisticState(entityId,entity.state,entity.attributes))
  }

  const staleLabel = useStaleLabel()
  const common = {
    staleLabel,
    label,
    size,
    Icon,
    visual,
    current,
    target,
    humidity,
    unit,
    adjustable,
    fanMode,
    swingMode,
    presetMode,
    accent: modeTone.color,
    targetAccent: targetTone.color,
    min,
    max,
    step,
    controlsDisabled,
    preview: isEditing,
    pendingAction,
    error: command?.color ? command.text ?? null : null,
    command,
    sending: effectiveCmd.phase === 'sent',
    quickModes,
    segmentModes,
    onDetails: () => setSelectedEntity(entityId),
    onAdjust: (delta: number) => target !== undefined && setTemperature(target + delta * step),
    onPower: togglePower,
    onMode: setMode,
    onFan: fanSupported ? cycleFan : undefined,
    extras:entity && !isEditing?<DeviceCardExtras entity={entity} disabled={controlsDisabled} command={extraCommand}/>:null,
  }

  const nowMs = useSharedNow()
  // Stesso testo onesto delle altre tessere: «Non raggiungibile da 3 h» / «Stato sconosciuto».
  const unavailableText = availabilityLabel({
    availability: entity?.state === 'unavailable' ? 'unavailable' : entity?.state === 'unknown' ? 'unknown' : undefined,
    unavailableSince: entity?.state === 'unavailable' ? entity.last_changed : undefined,
  }, nowMs)
  return (
    <WidgetCardShell
      id={cardId}
      type="climate"
      size={size}
      title={label}
      icon={Icon}
      status={climateStatus(visual.tone)}
      accentColor={modeTone.color}
      isActive={visual.isOn}
      isUnavailable={unavailable}
      isUnknown={entity?.state === 'unknown'}
      unavailableLabel={unavailableText}
      isPending={effectiveCmd.phase === 'sent'}
      isEditing={isEditing}
      isDragging={isDragging}
      onClick={() => setSelectedEntity(entityId)}
      className={cn('widget-card-climate', feedbackClass, className)}
    >
      <span role="status" className="sr-only">{command?.announce ?? ''}</span>
      {size === 'XS' ? <ClimateXS {...common} />
        : <ClimateTile {...common} />}
    </WidgetCardShell>
  )
}

interface ClimateLayoutProps {
  /** Stream HA caduto: la temperatura attuale perde enfasi e porta l'orologio (testo nello StatusHeader). */
  staleLabel?: string | null
  /** Stato del comando in volo / esito (Invio… · Ricevuto… · spunta · errore). */
  command?: CommandPresentation | null
  sending?: boolean
  extras?:ReactNode
  label: string
  size: WidgetVisualSize
  Icon: ElementType
  visual: ReturnType<typeof getClimateVisualState>
  unit: string
  adjustable: boolean
  current?: number
  target?: number
  humidity?: number
  fanMode?: string
  swingMode?: string
  presetMode?: string
  accent: string
  targetAccent: string
  min: number
  max: number
  step: number
  controlsDisabled: boolean
  preview: boolean
  pendingAction: string | null
  error: string | null
  quickModes: string[]
  segmentModes: string[]
  onAdjust: (delta: number) => void
  onPower: () => void
  onMode: (mode: string) => void
  onDetails: () => void
  onFan?: () => void
}

function ClimateXS(props: ClimateLayoutProps) {
  return <div className="flex h-full min-w-0 items-center gap-2">
    <WidgetCardIcon Icon={props.Icon} size="XS" active={props.visual.isOn} />
    <div className="min-w-0 flex-1">
      <p className="card-name truncate font-semibold text-[var(--ink)]">{props.label}</p>
      <p className="card-state truncate text-[var(--ink-secondary)]">{props.error ?? climateHeadline(props.visual)}</p>
    </div>
    <p className="card-value shrink-0 font-semibold tabular-nums text-[var(--ink)]">{formatClimateTemp(props.current, props.unit)}</p>
  </div>
}

/**
 * Tessera clima (S/M/L, stile Casa): la temperatura attuale prende il posto
 * dell'icona e ne fa le veci — è il comando acceso/spento (zona icona).
 * Nome e stato stanno accanto; −/+ solo da acceso; modalità solo in L.
 */
function ClimateTile(props: ClimateLayoutProps) {
  const layout = props.size === 'L' ? 'l' : props.size === 'S' ? 's' : 'm'
  const on = props.visual.isOn
  const tone = climateTemperatureTone(props.visual)
  const canStep = on && props.adjustable && props.target !== undefined
  const current = formatClimateDegrees(props.current, props.unit)
  const humidity = props.humidity !== undefined ? `${Math.round(props.humidity)}%` : null
  const temp = (
    <>
      <span className="tc-num">{current.number}</span>
      <span className="tc-suffix" data-short={current.suffix === '°' || undefined}>{current.suffix}</span>
      {props.staleLabel && <Clock3 size={14} className="tc-stale" aria-hidden="true" />}
    </>
  )
  const tempLabel = `${props.visual.isOn ? 'Spegni' : 'Accendi'} ${props.label}. Attuale ${formatClimateTemp(props.current, props.unit)}${props.staleLabel ? `, ${props.staleLabel}` : ''}`
  return (
    <div className={`tc tc-${layout}`}>
      <div className="tc-head">
        {props.preview
          ? <span className="tc-temp" data-tone={tone}>{temp}</span>
          : <button type="button" className={cn('tc-temp pointer-events-auto', props.sending && 'is-sending')} data-tone={tone}
              onClick={(event) => { event.stopPropagation(); props.onPower() }}
              disabled={props.controlsDisabled} aria-pressed={on} aria-label={tempLabel} aria-busy={props.sending || undefined} title={props.staleLabel ?? undefined}>
              {props.sending && <span className="widget-card-sending-ring" aria-hidden="true" />}
              {temp}
            </button>}
        <div className="tc-text">
          <p className="tc-name">{props.label}</p>
          <p className={cn('tc-state', props.command && 'widget-card-availability')} style={props.command?.color ? { color: props.command.color } : undefined}>
            {props.command && <props.command.Icon size={14} aria-hidden="true" />}
            <span className="tc-state-text">{props.command?.text ?? climateSummary(props.visual, props.target, props.unit)}</span>
          </p>
        </div>
        {canStep && layout === 'm' && <Stepper {...props} />}
        {layout === 'l' && humidity && (
          <p className="tc-humidity" aria-label={`Umidità ${humidity}`}><Droplets size={14} aria-hidden="true" /><span>{humidity}</span></p>
        )}
      </div>
      {layout === 'l' && (
        <>
          {(canStep || props.fanMode || props.swingMode || props.presetMode) && (
            <div className="tc-row">
              {canStep && <Stepper {...props} />}
              {on && <ClimateFooter {...props} compact />}
            </div>
          )}
          <Segmented {...props} />
          {props.extras && <div className="tc-extras">{props.extras}</div>}
        </>
      )}
    </div>
  )
}

function Stepper(props: ClimateLayoutProps) {
  const target = formatClimateDegrees(props.target, props.unit)
  return (
    <div className="tc-stepper" role="group" aria-label="Temperatura impostata">
      <TemperatureButton direction="down" {...props} />
      <p className="tc-setpoint" aria-label={`Impostata ${formatClimateTemp(props.target, props.unit)}`}>
        <span className="tc-setpoint-label">Impostata</span>
        <span className="tc-setpoint-value">{target.number}{target.suffix}</span>
      </p>
      <TemperatureButton direction="up" {...props} />
    </div>
  )
}

/** Modalità come segmented compatto; la selezionata prende il tono funzionale della modalità. */
function Segmented(props: ClimateLayoutProps) {
  if (props.segmentModes.length < 2) return null
  return (
    <div className="tc-seg" role="group" aria-label="Modalità">
      {props.segmentModes.map((mode) => {
        const active = props.visual.mode === mode
        const Icon = MODE_ICONS[mode] ?? Thermometer
        const label = SEGMENT_LABELS[mode] ?? getHvacModeLabel(mode)
        const style = { '--seg-tone': MODE_TONE_VAR[mode] ?? 'var(--ink)' } as CSSProperties
        const content = <><Icon size={16} className="tc-seg-icon" aria-hidden="true" /><span className="tc-seg-label">{label}</span></>
        if (props.preview) return <span key={mode} className="tc-seg-btn" data-active={active || undefined} style={style}>{content}</span>
        return (
          <button key={mode} type="button" className="tc-seg-btn pointer-events-auto" style={style} data-active={active || undefined}
            aria-pressed={active} aria-label={`Modalità ${label}`} disabled={props.controlsDisabled}
            onClick={(event) => { event.stopPropagation(); if (!active) props.onMode(mode) }}>
            {content}
          </button>
        )
      })}
    </div>
  )
}

function TemperatureButton(props: ClimateLayoutProps & { direction: 'up' | 'down' }) {
  const icon = props.direction === 'up' ? <Plus size={16} aria-hidden="true" /> : <Minus size={16} aria-hidden="true" />
  if (props.preview) return <span className="widget-card-control inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--ink-tertiary)]" aria-hidden="true">{icon}</span>
  return (
    <WidgetCardControlButton
      disabled={props.controlsDisabled || !props.adjustable || props.target === undefined || (props.direction === 'up' ? props.target >= props.max : props.target <= props.min)}
      onClick={() => props.onAdjust(props.direction === 'up' ? 1 : -1)}
      label={props.direction === 'up' ? 'Aumenta temperatura' : 'Diminuisci temperatura'}
    >
      {icon}
    </WidgetCardControlButton>
  )
}

function ClimateFooter(props: ClimateLayoutProps & { compact?: boolean }) {
  const items: { Icon: ElementType; label: string; action?: () => void }[] = []
  if (props.fanMode) items.push({ Icon: Fan, label: `Ventola ${getClimateOptionLabel(props.fanMode)}`, action: props.onFan })
  if (props.swingMode) items.push({ Icon: Wind, label: `Oscillazione ${getClimateOptionLabel(props.swingMode)}` })
  if (props.presetMode) items.push({ Icon: Sparkles, label: getClimateOptionLabel(props.presetMode) })
  if (items.length === 0) return null
  return (
    <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
      {items.map(({ Icon, label, action }) => action && !props.preview ? (
        <button
          key={label}
          type="button"
          onClick={(event) => { event.stopPropagation(); action() }}
          disabled={props.controlsDisabled}
          className="pointer-events-auto flex min-h-11 min-w-0 items-center gap-1 rounded-full bg-[var(--fill-subtle)] px-2 text-[13px] font-semibold text-[var(--ink-secondary)] transition active:scale-95 disabled:opacity-35"
          aria-label={`${label}; tocca per cambiare`}
        >
          <Icon size={11} className="shrink-0" /><span className="truncate">{props.compact ? label.replace('Ventola ', '') : label}</span>
        </button>
      ) : (
        <span key={label} className="flex min-h-11 min-w-0 items-center gap-1 rounded-full bg-[var(--fill-subtle)] px-2 text-[13px] font-semibold text-[var(--ink-secondary)]">
          <Icon size={11} className="shrink-0" /><span className="truncate">{label}</span>
        </span>
      ))}
    </div>
  )
}

function climateHeadline(visual: ReturnType<typeof getClimateVisualState>): string {
  return visual.actionLabel
}
