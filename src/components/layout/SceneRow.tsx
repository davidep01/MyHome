import { performEntityAction } from '../../lib/entityActions'
import { useState } from 'react'
import { motion } from 'framer-motion'
import { Check, Music, DoorOpen, Moon, Film, Sunrise, Home as House, Sparkles } from 'lucide-react'
import { useHAService } from '../../hooks/useHAService'
import { useHaptic } from '../../hooks/useHaptic'
import { useEntityStore } from '../../store/entities'
import { useScenes } from '../../hooks/useScenes'
import { framerSpringBounce } from '../../design/tokens'
import { cn } from '../../lib/utils'
import type { WidgetSize } from '../../api/backend'

type ScenePhase = 'idle' | 'pending' | 'done' | 'failed'

const sceneIcons: Record<string, React.ElementType> = {
  music: Music,
  'door-open': DoorOpen,
  moon: Moon,
  film: Film,
  sunrise: Sunrise,
  house: House,
  sparkles: Sparkles,
}

/** `variant='rows'`: righe piene (icona + nome completo, ≥ 56px), usate nel Centro di controllo; `orbs` è lo stile a bolle. */
export function SceneRow({ size = 'wide', variant = 'orbs' }: { size?: WidgetSize; variant?: 'orbs' | 'rows' }) {
  const { call } = useHAService()
  const { medium, heavy } = useHaptic()
  const scenes = useScenes()
  const [phases, setPhases] = useState<Record<string, ScenePhase>>({})

  if (scenes.length === 0) {
    return (
      <div className="flex h-full w-full items-center gap-3 text-[var(--ink-tertiary)]">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-violet-500/10 text-violet-600">
          <Sparkles size={19} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--ink-secondary)]">Scene</p>
          <p className="truncate text-xs">Nessuna scena configurata</p>
        </div>
      </div>
    )
  }
  const visibleScenes = scenes
  const large = size === 'lg'

  const setPhase = (entityId: string, phase: ScenePhase) => setPhases((current) => ({ ...current, [entityId]: phase }))

  const activate = async (entityId: string) => {
    const live = useEntityStore.getState()
    const scene = scenes.find((candidate) => candidate.entityId === entityId)
    if (phases[entityId] === 'pending' || !scene || scene.unavailableReason || !live.connected || !live.entities[entityId] || live.entities[entityId].state === 'unavailable') return
    medium()
    setPhase(entityId, 'pending')
    try {
      await performEntityAction(entityId,()=>{},()=>call('scene','turn_on',{entity_id:entityId}))
      setPhase(entityId, 'done')
      window.setTimeout(() => setPhase(entityId, 'idle'), 1800)
    } catch {
      heavy()
      setPhase(entityId, 'failed')
      window.setTimeout(() => setPhase(entityId, 'idle'), 2200)
    }
  }

  if (variant === 'rows') {
    return (
      <div className="flex w-full flex-col gap-2">
        {visibleScenes.map((scene) => {
          const Icon = sceneIcons[scene.icon] ?? Sparkles
          const phase = phases[scene.entityId] ?? 'idle'
          return (
            <button
              key={scene.entityId}
              type="button"
              onClick={() => void activate(scene.entityId)}
              disabled={phase === 'pending' || Boolean(scene.unavailableReason)}
              aria-label={`${scene.label}${scene.unavailableReason ? `: ${scene.unavailableReason}` : ''}`}
              className={cn('flex min-h-14 w-full items-center gap-3 rounded-[11px] bg-[var(--fill-muted)] px-4 py-2 text-left text-[17px] font-semibold text-[var(--ink)] transition-transform active:scale-[0.985] disabled:opacity-45', phase === 'failed' && 'widget-anim-errorShake')}
            >
              <span className="relative scene-orb shrink-0" style={{ background: scene.color }}>
                {phase === 'done' ? <Check size={22} color="#fff" strokeWidth={2.6} /> : <Icon size={22} color="#fff" strokeWidth={2.1} />}
                {phase === 'pending' && <span aria-hidden="true" className="absolute inset-[3px] animate-spin rounded-full border-2 border-white/70 border-t-transparent" />}
              </span>
              <span className="min-w-0 flex-1 capitalize">{scene.label}</span>
            </button>
          )
        })}
      </div>
    )
  }

  return (
    // pt/pb give the orb glow + press-scale room — overflow-x:auto also clips
    // the y-axis, so without padding the circles look cut off at the top.
    <div className={large ? 'grid w-full grid-cols-3 gap-x-4 gap-y-5 min-h-0 max-h-full overflow-y-auto px-1 py-2 sm:grid-cols-4' : 'flex shrink-0 items-start gap-[18px] overflow-x-auto px-0.5 pb-3 pt-1.5'}>
      {visibleScenes.map((scene) => {
        const Icon = sceneIcons[scene.icon] ?? Sparkles
        const phase = phases[scene.entityId] ?? 'idle'
        return (
          <motion.button
            key={scene.entityId}
            type="button"
            onClick={() => void activate(scene.entityId)}
            disabled={phase === 'pending' || Boolean(scene.unavailableReason)}
            title={scene.unavailableReason ?? (phase === 'done' ? 'Richiesta accettata da Home Assistant' : scene.label)}
            aria-label={`${scene.label}${scene.unavailableReason ? `: ${scene.unavailableReason}` : ''}`}
            whileTap={{ scale: 0.92 }}
            transition={framerSpringBounce}
            className={cn('flex min-h-11 min-w-11 shrink-0 flex-col items-center gap-2 disabled:opacity-45', phase === 'failed' && 'widget-anim-errorShake')}
            style={{ width: large ? '100%' : 68 }}
          >
            {/* Scene orb — uses the .scene-orb CSS class from index.css */}
            <span className="relative scene-orb" style={{ background: scene.color, boxShadow: `inset 0 1px 0 rgba(255,255,255,0.35), 0 4px 14px ${scene.color}50` }}>
              {phase === 'done'
                ? <Check size={22} color="#fff" strokeWidth={2.6} />
                : <Icon size={22} color="#fff" strokeWidth={2.1} />}
              {phase === 'pending' && (
                <span
                  aria-hidden="true"
                  className="absolute inset-[3px] animate-spin rounded-full border-2 border-white/70 border-t-transparent"
                />
              )}
            </span>
            <span className="w-full truncate text-center capitalize" style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)', letterSpacing: '-0.1px' }}>
              {scene.label}
            </span>
          </motion.button>
        )
      })}
    </div>
  )
}
