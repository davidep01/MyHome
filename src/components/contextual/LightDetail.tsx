import { isCommandBusy, performEntityAction } from '../../lib/entityActions'
import { CommandStatusLine } from '../widgets/CommandStatusLine'
import { lightCanDim } from '../../lib/cardCapabilities'
import { useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { widgetTones } from '../widgets/utils/getRingColorScale'
import { Lightbulb } from 'lucide-react'
import type { HassEntity } from 'home-assistant-js-websocket'
import { DragSlider } from '../glass/DragSlider'
import { useHAService } from '../../hooks/useHAService'
import { useEntityStore } from '../../store/entities'
import { useActionFeedback } from '../../hooks/useActionFeedback'
import { numericState } from '../widgets/utils/formatWidgetValue'
import { cn } from '../../lib/utils'

const LIGHT_COLOR = widgetTones.light.color

const PRESETS = [
  { label: 'Relax', pct: 25 },
  { label: 'Lettura', pct: 60 },
  { label: 'Pieno', pct: 100 },
  { label: 'Notte', pct: 8 },
]

export function LightDetail({ entity }: { entity: HassEntity }) {
  const { call } = useHAService()
  const { feedbackClass, actionFailed } = useActionFeedback()
  const setOptimisticState = useEntityStore((s) => s.setOptimisticState)
  const patchEntity = useEntityStore((s) => s.patchEntity)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const busyRef = useRef(false)
  const brightnessOriginRef = useRef<{ state: string; brightness?: number } | null>(null)

  const entityId = entity.entity_id
  const isOn = entity.state === 'on'
  const unavailable = ['unavailable', 'unknown'].includes(entity.state)
  const measuredBrightness = numericState(entity.attributes?.brightness)
  const brightness = measuredBrightness !== undefined ? Math.round(Math.min(255, Math.max(0, measuredBrightness)) / 255 * 100) : 0
  const dimmable = lightCanDim(entity.attributes)
  const cancelBrightness = () => {
    const original = brightnessOriginRef.current
    brightnessOriginRef.current = null
    if (original) patchEntity(entityId, { attributes: { brightness: original.brightness } })
  }

  const run = (task: () => Promise<unknown>, optimistic: () => void, rollback: () => void, finish?: () => void) => {
    if (busyRef.current || unavailable) return
    busyRef.current = true
    setPending(true)
    setError(null)
    void performEntityAction(entityId, optimistic, task, rollback)
      .catch((err: unknown) => {
        // Secondo comando mentre il primo è in volo: non è un errore.
        if (isCommandBusy(err)) return
        actionFailed()
        setError(err instanceof Error && err.message ? err.message : 'Comando non riuscito')
      })
      .finally(() => {
        busyRef.current = false
        setPending(false)
        finish?.()
      })
  }

  const toggle = () => {
    run(
      () => call('light', isOn ? 'turn_off' : 'turn_on', { entity_id: entityId }),
      () => setOptimisticState(entityId, isOn ? 'off' : 'on'),
      () => setOptimisticState(entityId, entity.state),
    )
  }
  const preview = (value: number) => {
    if (busyRef.current || unavailable) return
    brightnessOriginRef.current ??= {
      state: entity.state,
      brightness: typeof entity.attributes?.brightness === 'number' ? entity.attributes.brightness : undefined,
    }
    patchEntity(entityId, { attributes: { brightness: Math.round((value / 100) * 255) } })
  }
  const commit = (v: number) => {
    const original = brightnessOriginRef.current ?? {
      state: entity.state,
      brightness: typeof entity.attributes?.brightness === 'number' ? entity.attributes.brightness : undefined,
    }
    run(
      () => call('light', v > 0 ? 'turn_on' : 'turn_off', { entity_id: entityId, ...(v > 0 ? { brightness_pct: Math.round(v) } : {}) }),
      () => setOptimisticState(entityId, v > 0 ? 'on' : 'off', { brightness: Math.round((v / 100) * 255) }),
      () => setOptimisticState(entityId, original.state, { brightness: original.brightness }),
      () => { brightnessOriginRef.current = null },
    )
  }

  return (
    <div className={cn('flex flex-col gap-3', feedbackClass)} aria-busy={pending}>
      {/* Big toggle row */}
      <div className="flex items-center justify-between rounded-[11px] px-4 py-3" style={{ background: 'var(--fill-subtle)' }}>
        <div className="flex items-center gap-3">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-full"
            style={isOn ? { background: `color-mix(in srgb, ${LIGHT_COLOR} 22%, transparent)`, color: LIGHT_COLOR } : { background: 'var(--fill-subtle)', color: 'var(--ink-tertiary)' }}
          >
            <Lightbulb size={22} aria-hidden="true" />
          </div>
          <div>
            <p className="text-[15px] font-semibold" style={{ color: 'var(--ink)' }}>{isOn ? 'Accesa' : 'Spenta'}</p>
            {isOn && measuredBrightness !== undefined && <p className="text-xs" style={{ color: 'var(--ink-secondary)' }}>{brightness}%</p>}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-label="Luce"
          aria-checked={isOn}
          disabled={unavailable || pending}
          // Un solo colore per categoria (K11): la luce accesa è ambra come nella tessera.
          style={{ '--toggle-color': LIGHT_COLOR } as CSSProperties}
          className={cn(
            'lg-toggle min-h-11 min-w-14 border-0 p-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-blue)] disabled:cursor-not-allowed disabled:opacity-40',
            isOn && 'on',
          )}
          onClick={toggle}
        >
          <span className="lg-toggle-knob" aria-hidden="true" />
        </button>
      </div>

      {/* Brightness slider */}
      {dimmable && <div className="rounded-[11px] p-4" style={{ background: 'var(--fill-subtle)' }}>
        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--ink-tertiary)' }}>
          Luminosità — {brightness}%
        </p>
        <DragSlider
          value={brightness}
          onChange={preview}
          onChangeEnd={commit}
          onCancel={cancelBrightness}
          variant="amber"
          ariaLabel="Luminosità"
          disabled={unavailable || pending}
        />
      </div>}

      {/* Presets */}
      {dimmable && <div className="rounded-[11px] p-4" style={{ background: 'var(--fill-subtle)' }}>
        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--ink-tertiary)' }}>
          Preset
        </p>
        <div className="grid grid-cols-4 gap-2">
          {PRESETS.map((p) => (
            <button
              type="button"
              key={p.label}
              onClick={() => commit(p.pct)}
              disabled={unavailable || pending}
              aria-pressed={brightness === p.pct}
              className="min-h-11 rounded-[8px] py-2.5 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-blue)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
              style={brightness === p.pct
                ? { background: `color-mix(in srgb, ${LIGHT_COLOR} 18%, transparent)`, color: 'var(--ink)' }
                : { background: 'var(--fill-subtle)', color: 'var(--ink-secondary)' }}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>}

      {/* Esito del comando: Invio… → Ricevuto… → Eseguito | errore (testo + glifo). */}
      <CommandStatusLine entityId={entity.entity_id} pending={pending} localError={error} />
    </div>
  )
}
