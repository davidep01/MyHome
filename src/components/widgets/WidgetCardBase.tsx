import { motion, type HTMLMotionProps } from 'framer-motion'
import { AlertTriangle, CircleOff, Clock3, GripVertical, Lock, LockOpen, WifiOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ElementType, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { controlRange, snapControlValue } from '../../lib/controlRange'
import { cn } from '../../lib/utils'
import { createHoldController } from './utils/holdController'
import { getWidgetSizeConfig } from './utils/getWidgetSizeConfig'
import { widgetTones } from './utils/getRingColorScale'
import type { WidgetCardBaseProps, WidgetVisualSize } from './types'

/**
 * Card entità — anatomia HomeKit a due zone:
 *   [icona]                [controllo]
 *   …spazio…
 *   Nome dispositivo
 *   Stato · dettaglio
 * Il vetro prende una tinta contestuale molto leggera dalla famiglia; quando
 * la card è attiva la tinta cresce insieme alla luminosità del fondo.
 */
export function WidgetCardShell({
  id,
  type,
  size = 'M',
  title,
  icon: Icon,
  status = 'default',
  accentColor = widgetTones.neutral.color,
  isActive = false,
  isLoading = false,
  isError = false,
  isUnavailable = false,
  isOffline = false,
  isUnknown = false,
  unavailableLabel,
  unavailableCommand,
  isPending = false,
  isEditing = false,
  isDragging = false,
  children,
  media,
  className,
  onClick,
  onClickLabel,
  onClickPressed,
}: WidgetCardBaseProps) {
  const cfg = getWidgetSizeConfig(size)
  // An unavailable entity can still be opened to inspect diagnostics and
  // attributes. Only states with no useful detail surface block the affordance.
  const blocked = isLoading || isError || isOffline
  const interactive = Boolean(onClick) && !blocked && !isEditing

  return (
    <motion.div
      id={id}
      data-widget-card
      data-widget-type={type}
      data-widget-size={size}
      data-widget-status={status}
      aria-busy={isPending || undefined}
      className={cn(
        'widget-card-shell relative flex h-full min-w-0 flex-col rounded-[var(--radius-card)]',
        cfg.paddingClass,
        interactive && 'select-none',
        isActive && 'widget-card-active',
        (isUnavailable || isOffline) && 'widget-card-muted',
        isDragging && 'widget-card-dragging',
        media && 'widget-card-has-media',
        className,
      )}
      // `--tile-accent` = colore della categoria (contratto «Tessera stile Casa» in
      // index.css): i figli leggono solo la variabile, mai la prop.
      style={{ minHeight: cfg.minHeight, '--widget-accent': accentColor, '--tile-accent': accentColor } as CSSProperties}
      transition={{ type: 'spring', stiffness: 520, damping: 34 }}
    >
      {/* Acceso = superficie piena (--tile-on-bg) che compare in dissolvenza sopra il vetro: solo opacity. */}
      <span className="widget-card-fill absolute inset-0 z-0" aria-hidden="true" />
      <span className="widget-card-tint pointer-events-none absolute inset-0 z-[1]" aria-hidden="true" />
      {/* Media full-bleed (live camera / artwork): sopra il vetro, sotto controlli e testo. */}
      {media && !isUnavailable && !isOffline && !isLoading && !isError && (
        <div className="absolute inset-0 z-[5] overflow-hidden rounded-[var(--radius-card)]" aria-hidden="true">
          {media}
        </div>
      )}
      {interactive && (
        <button
          type="button"
          className="widget-card-primary-action absolute inset-0 z-20 cursor-pointer rounded-[var(--radius-card)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-blue)] disabled:cursor-wait"
          onClick={onClick}
          disabled={isPending}
          aria-label={onClickLabel ?? `Apri dettagli di ${title}`}
          aria-pressed={onClickPressed}
          aria-haspopup={onClickPressed === undefined ? 'dialog' : undefined}
        />
      )}
      <div className={cn('widget-card-body relative z-30 flex h-full min-h-0 flex-col', interactive && 'pointer-events-none')}>
        {isLoading ? (
          <WidgetCardSkeleton size={size} />
        ) : isError ? (
          <WidgetCardError title={title} />
        ) : isUnavailable || isOffline ? (
          <WidgetCardUnavailable title={title} offline={isOffline} unknown={isUnknown} size={size} label={unavailableLabel} command={unavailableCommand} />
        ) : (
          children ?? (
            <>
              <div className="flex items-start justify-between gap-2">
                {Icon && <WidgetCardIcon Icon={Icon} size={size} active={isActive} />}
              </div>
              <WidgetCardIdentity title={title} size={size} active={isActive} />
            </>
          )
        )}
      </div>
      {isEditing && <WidgetCardEditOverlay size={size} />}
    </motion.div>
  )
}

/** Static status cue used when the card surface itself is the switch. */
export function WidgetCardPowerState({
  active,
  pending = false,
  compact = false,
}: {
  active: boolean
  pending?: boolean
  compact?: boolean
}) {
  return (
    <span
      className={cn('widget-card-power-state inline-flex shrink-0 items-center rounded-full', active && 'is-on', pending && 'is-pending', compact && 'is-compact')}
      aria-hidden="true"
    >
      <span className="widget-card-power-dot shrink-0 rounded-full" />
      {!compact && <span>{pending ? 'Attendi' : active ? 'Accesa' : 'Spenta'}</span>}
    </span>
  )
}

/**
 * Il glifo della card: cerchio piatto, colorato SOLO quando il dispositivo è
 * attivo (come HomeKit). `widget-card-icon-active` accende anche le parti
 * animate delle icone SVG (.ai-part).
 */
export function WidgetCardIcon({
  Icon,
  size = 'M',
  accentColor = 'var(--tile-accent)',
  active = false,
}: {
  Icon: ElementType
  size?: WidgetVisualSize
  /** Di norma assente: il colore arriva da `--tile-accent` della shell. */
  accentColor?: string
  active?: boolean
}) {
  const cfg = getWidgetSizeConfig(size)
  const box = size === 'XS' ? 30 : size === 'S' ? 34 : size === 'M' ? 38 : size === 'L' ? 44 : 48
  return (
    <span
      className={cn('widget-card-icon flex shrink-0 items-center justify-center rounded-full', active && 'widget-card-icon-active')}
      style={{
        width: box,
        height: box,
        background: active ? `color-mix(in srgb, ${accentColor} 15%, transparent)` : 'var(--widget-icon-idle)',
        color: active ? accentColor : 'var(--tile-icon-off)',
      }}
    >
      <Icon size={cfg.icon} />
    </span>
  )
}

/** Blocco identità in basso: (valore grande) + nome + riga di stato. */
export function WidgetCardIdentity({
  title,
  state,
  stateColor,
  value,
  unit,
  size = 'M',
  active = false,
  singleLineTitle = false,
  stateIcon: StateIcon,
  staleLabel,
}: {
  title: string
  state?: string
  /** Glifo davanti alla riga di stato (es. «Stato sconosciuto»): il significato non è mai solo nel colore. */
  stateIcon?: ElementType
  /**
   * Stream HA caduto: «Aggiornato alle hh:mm». Il valore perde enfasi (ink
   * secondario) e porta un piccolo orologio; il testo completo lo mostra una
   * sola volta lo StatusHeader, qui resta per lo screen reader e il tooltip.
   */
  staleLabel?: string | null
  /** Colore della riga di stato quando significativo (riscalda, allarme…). */
  stateColor?: string
  value?: string
  unit?: string
  size?: WidgetVisualSize
  active?: boolean
  /** true quando sotto c'è lo slider: il nome non deve rubargli la riga. */
  singleLineTitle?: boolean
}) {
  const cfg = getWidgetSizeConfig(size)
  return (
    <div className="widget-card-identity mt-auto min-w-0 pt-1">
      {value !== undefined && (
        <p className={cn('truncate font-semibold tracking-tight tabular-nums', staleLabel ? 'text-[var(--ink-secondary)]' : 'text-[var(--ink)]', cfg.valueClass)}
          title={staleLabel ? `${value}${unit ?? ''} · ${staleLabel}` : `${value}${unit ?? ''}`}
          // Valori lunghi: si restringono fino al minimo di K05 (17px), poi troncano.
          style={value.length > 10 ? { fontSize: `clamp(17px, calc(100cqw / ${value.length * 0.68 + (unit?.length ?? 0) * 0.4}), var(--card-value-size))` } : undefined}>
          {value}
          {unit && <span className="ml-0.5 align-baseline text-[length:max(13px,0.6em)] font-semibold text-[var(--ink-secondary)]">{unit}</span>}
          {staleLabel && <><Clock3 size={14} className="ml-1 inline-block align-baseline text-[var(--ink-secondary)]" aria-hidden="true" /><span className="sr-only">, {staleLabel}</span></>}
        </p>
      )}
      <p className={cn(
        'font-semibold text-[var(--ink)]',
        cfg.titleClass,
        value !== undefined ? 'mt-1 line-clamp-1 text-[var(--ink-secondary)]' : singleLineTitle ? 'line-clamp-1' : 'line-clamp-2',
        !active && value === undefined && 'text-[var(--ink)]',
      )}>
        {title}
      </p>
      {state && (
        <p
          className={cn('card-state mt-0.5 truncate font-normal', StateIcon && 'widget-card-availability')}
          style={{ color: stateColor ?? 'var(--ink-secondary)' }}
        >
          {StateIcon && <StateIcon size={14} aria-hidden="true" />}
          {StateIcon ? <span className="truncate">{state}</span> : state}
        </p>
      )}
    </div>
  )
}

/**
 * Icona-pulsante della tessera (K11): la zona icona È il toggle, come in Casa.
 * Attiva = riempimento + anello del colore della categoria; spenta = vetro
 * neutro. Hit area 44×44. Lo switch iOS resta solo nelle righe dei pannelli
 * (HIG Toggles: fuori da un elenco serve un bottone che fa da toggle).
 */
export function WidgetCardIconButton({
  Icon,
  size = 'M',
  accentColor,
  active = false,
  disabled,
  unavailable = false,
  sending = false,
  label,
  onPress,
}: {
  Icon: ElementType
  size?: WidgetVisualSize
  /** Di norma assente: il colore arriva da `--tile-accent` della shell. */
  accentColor?: string
  active?: boolean
  /** Comando momentaneamente occupato (invio in corso). */
  disabled?: boolean
  /**
   * Dispositivo non raggiungibile: il bottone resta nel tab order e annuncia
   * `aria-disabled`, ma il tocco non agisce (e non apre il dettaglio).
   */
  unavailable?: boolean
  /** Comando in volo (fase `sent`): anello di attività attorno all'icona. */
  sending?: boolean
  /** Verbo + nome: «Accendi Luce cucina» / «Spegni Luce cucina». */
  label: string
  onPress: () => void
}) {
  const cfg = getWidgetSizeConfig(size)
  return (
    <button
      type="button"
      className={cn('widget-card-icon-btn pointer-events-auto', active && !unavailable && 'is-on', sending && 'is-sending')}
      style={accentColor ? { '--tile-accent': accentColor } as CSSProperties : undefined}
      onClick={(event) => { event.stopPropagation(); if (!unavailable) onPress() }}
      disabled={disabled}
      aria-disabled={unavailable || undefined}
      aria-label={label}
      aria-pressed={unavailable ? undefined : active}
      aria-busy={sending || undefined}
    >
      {sending && <span className="widget-card-sending-ring" aria-hidden="true" />}
      <span className={cn('flex items-center justify-center', active && !unavailable && 'widget-card-icon-active')}>
        <Icon size={cfg.icon} aria-hidden="true" />
      </span>
    </button>
  )
}

/** Tempo di pressione prolungata per le azioni a impulso (stesso canone delle serrature). */
export const HOLD_ACTIVATE_MS = 900

/**
 * Icona-pulsante per le azioni a impulso (cancello): MAI un toggle. Il tap
 * non agisce, mostra solo il suggerimento; la pressione di 900ms (puntatore o
 * tastiera) invia l'azione. Il disco di avanzamento fa solo transform.
 */
export function WidgetCardHoldIconButton({
  Icon,
  size = 'M',
  accentColor,
  disabled,
  sending = false,
  label,
  onActivate,
  onHint,
}: {
  Icon: ElementType
  size?: WidgetVisualSize
  accentColor?: string
  disabled?: boolean
  /** Impulso in volo (fase `sent`). */
  sending?: boolean
  /** Es. «Apri Cancello». */
  label: string
  onActivate: () => void
  /** Chiamato quando l'utente rilascia troppo presto (tap): mostra «Tieni premuto…». */
  onHint: () => void
}) {
  const cfg = getWidgetSizeConfig(size)
  const [holding, setHolding] = useState(false)
  const latest = useRef({ disabled, onActivate, onHint })
  useEffect(() => { latest.current = { disabled, onActivate, onHint } }, [disabled, onActivate, onHint])
  const ctlRef = useRef<ReturnType<typeof createHoldController> | null>(null)
  useEffect(() => {
    const ctl = createHoldController({
      durationMs: HOLD_ACTIVATE_MS,
      isDisabled: () => Boolean(latest.current.disabled),
      onActivate: () => latest.current.onActivate(),
      onHint: () => latest.current.onHint(),
      onHoldingChange: setHolding,
    })
    ctlRef.current = ctl
    return () => { ctl.dispose(); ctlRef.current = null }
  }, [])
  const begin = () => ctlRef.current?.begin()
  const stop = (early: boolean) => ctlRef.current?.release(early)

  return (
    <button
      type="button"
      className={cn('widget-card-icon-btn pointer-events-auto touch-none', holding && 'scale-95', sending && 'is-sending')}
      style={accentColor ? { '--tile-accent': accentColor } as CSSProperties : undefined}
      onPointerDown={(event) => { event.stopPropagation(); if (event.isPrimary && event.button === 0) begin() }}
      onPointerUp={() => stop(true)}
      onPointerCancel={() => stop(false)}
      onPointerLeave={() => stop(false)}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        event.stopPropagation()
        if (!event.repeat) begin()
      }}
      onKeyUp={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        event.stopPropagation()
        stop(true)
      }}
      onBlur={() => stop(false)}
      disabled={disabled}
      aria-label={`${label}, tieni premuto`}
      aria-description="Tieni premuto per 1 secondo: un tocco breve non agisce."
      aria-busy={sending || undefined}
    >
      {sending && <span className="widget-card-sending-ring" aria-hidden="true" />}
      {holding && (
        <span
          className="widget-card-hold-fill absolute inset-0 rounded-full"
          style={{ background: 'color-mix(in srgb, var(--tile-accent) 30%, transparent)' }}
          aria-hidden="true"
        />
      )}
      <span className="relative flex items-center justify-center">
        <Icon size={cfg.icon} aria-hidden="true" />
      </span>
    </button>
  )
}

/** Bottoncino di controllo rotondo (±, play, ↑■↓): 44px effettivi, senza dipendere da hit-area estese. */
export function WidgetCardControlButton({
  children,
  label,
  onClick,
  disabled,
}: {
  children: ReactNode
  label: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className="widget-card-control tap-target pointer-events-auto inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] transition active:scale-90 disabled:opacity-35"
      onClick={(event) => { event.stopPropagation(); onClick() }}
      disabled={disabled}
      aria-label={label}
    >
      {children}
    </button>
  )
}

/**
 * Slider inline custom (niente input range nativo): track 5px, riempimento
 * accent, knob bianco 26px. Pointer-driven con capture, non propaga alla card.
 */
export function WidgetCardSlider({
  value,
  color = widgetTones.cool.color,
  onChange,
  onCommit,
  onCancel,
  label = 'Regola valore',
  disabled = false,
  min = 0,
  max = 100,
  step = 1,
  unit = '%',
}: {
  value: number
  color?: string
  onChange?: (value: number) => void
  onCommit?: (value: number) => void
  onCancel?: () => void
  label?: string
  disabled?: boolean
  min?: number
  max?: number
  step?: number
  unit?: string
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const keyboardValue = useRef<number | null>(null)
  const commitKeyboard = () => {
    const next = keyboardValue.current
    keyboardValue.current = null
    setDrag(null)
    if (next !== null && !disabled) onCommit?.(next)
  }
  const activePointer = useRef<number | null>(null)
  const range = controlRange(min, max, step)
  const current = Math.max(range.min, Math.min(range.max, Number.isFinite(drag ?? value) ? (drag ?? value) : range.min))
  const pct = range.max > range.min ? 100 * (current - range.min) / (range.max - range.min) : 0

  const valueFromPointer = (event: ReactPointerEvent) => {
    const rect = trackRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return current
    return snapControlValue(range.min + ((event.clientX - rect.left) / rect.width) * (range.max - range.min), range.min, range.max, range.step)
  }

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-disabled={disabled}
      aria-valuenow={current}
      aria-valuetext={`${Number(current.toFixed(2))}${unit === '%' ? unit : unit ? ` ${unit}` : ''}`}
      aria-valuemin={range.min}
      aria-valuemax={range.max}
      className={cn('tap-target pointer-events-auto relative h-11 w-full touch-none select-none', disabled && 'cursor-not-allowed opacity-40')}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => {
        event.stopPropagation()
        if (disabled || !event.isPrimary || event.button !== 0 || activePointer.current !== null) return
        activePointer.current = event.pointerId
        event.currentTarget.setPointerCapture(event.pointerId)
        const v = valueFromPointer(event)
        setDrag(v)
        onChange?.(v)
      }}
      onPointerMove={(event) => {
        if (disabled || activePointer.current !== event.pointerId) return
        const v = valueFromPointer(event)
        setDrag(v)
        onChange?.(v)
      }}
      onPointerUp={(event) => {
        if (activePointer.current !== event.pointerId) return
        activePointer.current = null
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
        if (disabled) onCancel?.()
        else onCommit?.(valueFromPointer(event))
        setDrag(null)
      }}
      onPointerCancel={() => { activePointer.current = null; setDrag(null); onCancel?.() }}
      onLostPointerCapture={() => { if (activePointer.current !== null) { activePointer.current = null; setDrag(null); onCancel?.() } }}
      onKeyDown={(event: ReactKeyboardEvent<HTMLDivElement>) => {
        if (disabled) return
        const increment = range.step * (event.shiftKey ? 10 : 1)
        const next = event.key === 'ArrowLeft' || event.key === 'ArrowDown'
          ? snapControlValue(current - increment, range.min, range.max, range.step)
          : event.key === 'ArrowRight' || event.key === 'ArrowUp'
            ? snapControlValue(current + increment, range.min, range.max, range.step)
            : event.key === 'Home'
              ? range.min
              : event.key === 'End'
                ? range.max
                : null
        if (next === null) return
        event.preventDefault()
        event.stopPropagation()
        if (next === current) return
        keyboardValue.current = next
        setDrag(next)
        onChange?.(next)
      }}
      onKeyUp={(event) => {
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) commitKeyboard()
      }}
      onBlur={commitKeyboard}
    >
      <span className="widget-card-slider-track absolute inset-x-0 top-1/2 h-[5px] -translate-y-1/2 rounded-full" />
      <span
        className="absolute left-0 top-1/2 h-[5px] -translate-y-1/2 rounded-full"
        style={{ width: `${pct}%`, background: color }}
      />
      <span
        className="widget-card-slider-knob absolute top-1/2"
        style={{ left: `${pct}%` }}
      />
    </div>
  )
}

/**
 * Serrature: MAI un toggle (canone). Da bloccata si apre con pressione
 * prolungata 900ms — il disco interno si riempie (transform-only) come
 * conferma di progresso; da sbloccata un tap richiude.
 */
export function WidgetCardHoldButton({
  locked,
  onUnlock,
  onLock,
  disabled,
  accentColor = widgetTones.warning.color,
}: {
  locked: boolean
  onUnlock: () => void
  onLock: () => void
  disabled?: boolean
  accentColor?: string
}) {
  const [holding, setHolding] = useState(false)
  const latest = useRef({ disabled, locked, onUnlock })
  useEffect(() => { latest.current = { disabled, locked, onUnlock } }, [disabled, locked, onUnlock])
  // Stesso meccanismo del cancello a impulso (WidgetCardHoldIconButton): una sola logica di pressione prolungata.
  const ctlRef = useRef<ReturnType<typeof createHoldController> | null>(null)
  useEffect(() => {
    const ctl = createHoldController({
      durationMs: HOLD_ACTIVATE_MS,
      isDisabled: () => Boolean(latest.current.disabled) || !latest.current.locked,
      onActivate: () => latest.current.onUnlock(),
      onHint: () => undefined,
      onHoldingChange: setHolding,
    })
    ctlRef.current = ctl
    return () => { ctl.dispose(); ctlRef.current = null }
  }, [])

  const cancel = () => ctlRef.current?.release(false)
  const begin = () => {
    if (disabled) return
    if (!locked) { onLock(); return }
    ctlRef.current?.begin()
  }
  const start = (event: ReactPointerEvent) => {
    event.stopPropagation()
    if (event.isPrimary && event.button === 0) begin()
  }

  return (
    <button
      type="button"
      className={cn(
        'widget-card-control tap-target pointer-events-auto relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] transition disabled:opacity-35',
        holding && 'scale-95',
      )}
      onPointerDown={start}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onPointerLeave={cancel}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        if (event.repeat) return
        event.preventDefault()
        event.stopPropagation()
        begin()
      }}
      onKeyUp={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        event.stopPropagation()
        if (locked) cancel()
      }}
      onBlur={cancel}
      disabled={disabled}
      aria-label={locked ? 'Tieni premuto per sbloccare' : 'Blocca'}
      aria-description={locked ? 'Tieni premuto Invio o Spazio per 1 secondo.' : undefined}
    >
      {holding && (
        <span
          className="widget-card-hold-fill absolute inset-0 rounded-full"
          style={{ background: `color-mix(in srgb, ${accentColor} 30%, transparent)` }}
        />
      )}
      <span className="relative">{locked ? <LockOpen size={16} /> : <Lock size={16} />}</span>
    </button>
  )
}

export function WidgetCardSkeleton({ size = 'M' }: { size?: WidgetVisualSize }) {
  return (
    <div className="flex h-full flex-col">
      <div className="h-9 w-9 rounded-full bg-[var(--fill-subtle)] widget-anim-shimmer" />
      <div className="mt-auto space-y-2 pt-2">
        <div className="h-3.5 w-2/3 rounded-full bg-[var(--fill-subtle)] widget-anim-shimmer" />
        {size !== 'XS' && size !== 'S' && <div className="h-3 w-1/2 rounded-full bg-[var(--fill-subtle)] widget-anim-shimmer" />}
      </div>
    </div>
  )
}

/**
 * Tessera muta (K12): la zona icona resta al suo posto — il comando, se c'è,
 * arriva in `command` già disattivato (aria-disabled) — e la riga di stato dice
 * cosa succede con glifo + testo («Non raggiungibile da 3 h»). Il tocco sul
 * testo apre comunque il dettaglio (diagnostica, attributi).
 */
export function WidgetCardUnavailable({ title, offline = false, unknown = false, size = 'M', label, command }: { title: string; offline?: boolean; unknown?: boolean; size?: WidgetVisualSize; label?: string | null; command?: ReactNode }) {
  // Un solo segnale d'avviso: il glifo sta nella riga di stato; la zona icona,
  // quando manca il comando reale, resta un vuoto neutro (niente ⚠ doppio).
  const Icon = offline ? WifiOff : AlertTriangle
  const text = label ?? (offline ? 'Offline' : unknown ? 'Stato sconosciuto' : 'Non disponibile')
  return (
    <div className={cn("flex h-full", size === 'XS' ?"items-center gap-2" :"flex-col")}>
      {command ?? (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--tile-icon-off)]" style={{ background: 'var(--widget-icon-idle)' }}>
          <CircleOff size={17} aria-hidden="true" />
        </div>
      )}
      <div className={cn("min-w-0", size === 'XS' ?"flex-1" :"mt-auto pt-2")}>
        <p className={cn("card-name font-semibold text-[var(--ink)]", size === 'XS' ?"truncate" :"line-clamp-2")}>{title}</p>
        <p className="widget-card-availability card-state mt-0.5">
          <Icon size={14} aria-hidden="true" />
          <span className="truncate">{text}</span>
        </p>
      </div>
    </div>
  )
}

export function WidgetCardError({ title }: { title: string }) {
  return (
    <div className="flex h-full flex-col widget-anim-errorShake">
      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-red-500/10 text-red-600">
        <AlertTriangle size={17} />
      </div>
      <div className="mt-auto pt-2">
        <p className="card-name line-clamp-2 font-semibold text-[var(--ink)]">{title}</p>
        <p className="card-state mt-0.5 text-[var(--danger-red)]">Errore controllato</p>
      </div>
    </div>
  )
}

export function WidgetCardEditOverlay({ size }: { size: WidgetVisualSize }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 rounded-[var(--radius-card)] border border-dashed border-[#0066cc]/45 bg-[#0066cc]/[0.035]">
      <div className="absolute right-2 top-2 rounded-full bg-[var(--surface-elevated)] px-2 py-1 text-xs font-semibold text-[var(--action-blue)]">{size}</div>
      <div className="absolute bottom-2 left-1/2 flex h-8 w-12 -translate-x-1/2 items-center justify-center rounded-full bg-[var(--surface-elevated)] text-[var(--ink-secondary)]">
        <GripVertical size={17} />
      </div>
    </div>
  )
}

export type WidgetCardShellProps = WidgetCardBaseProps & Omit<HTMLMotionProps<'div'>, keyof WidgetCardBaseProps>
