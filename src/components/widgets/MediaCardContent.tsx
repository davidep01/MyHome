import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { HassEntity } from 'home-assistant-js-websocket'
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { callService } from '../../api/ha-websocket'
import { useEntityStore } from '../../store/entities'
import { buildNowPlaying, nowPlayingWhere, pickNowPlaying, type NowPlaying } from '../../lib/nowPlaying'
import { cn } from '../../lib/utils'
import type { WidgetVisualSize } from './types'
import { mediaCardLines } from './utils/mediaCardStatus'
import { formatMediaTime, mediaPositionAt, type MediaPlaybackProgress } from './utils/mediaProgress'

const NO_PLAYERS: HassEntity[] = []

function isActivePlayer(entity: HassEntity): boolean {
  return entity.entity_id.startsWith('media_player.') && ['playing', 'paused', 'buffering'].includes(entity.state)
}

/**
 * Metadati media live. Layout a colonna unica con una fascia destra riservata
 * al pulsante play/pausa della tessera (nessuna sovrapposizione); le righe
 * secondarie compaiono solo se l'altezza reale della tessera le contiene
 * (container query in `index.css`, sezione «Tessera In riproduzione»).
 */
export function MediaCardContent({
  entity,
  deviceTitle,
  size,
  progress,
  accentColor,
  error,
  controls,
  room,
}: {
  entity?: HassEntity
  deviceTitle: string
  size: WidgetVisualSize
  progress?: MediaPlaybackProgress
  accentColor: string
  error?: string | null
  controls?: ReactNode
  room?: string
}) {
  const [clock, setClock] = useState(() => Date.now())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const expanded = size === 'L'
  const mini = size === 'XS'
  // Il selettore serve solo nel formato esteso: altrove nessuna sottoscrizione extra.
  const activePlayers = useEntityStore(useShallow((state) => expanded
    ? Object.values(state.entities).filter(isActivePlayer)
    : NO_PLAYERS))

  useEffect(() => {
    if (!progress?.playing) return
    const timer = window.setInterval(() => setClock(Date.now()), 1_000)
    return () => clearInterval(timer)
  }, [progress?.playing])

  const own = useMemo(() => mediaCardLines(entity, deviceTitle, room), [entity, deviceTitle, room])
  const others = useMemo(() => buildNowPlaying(activePlayers, { lastCommandedId: entity?.entity_id }), [activePlayers, entity?.entity_id])
  const shown = expanded && selectedId && selectedId !== entity?.entity_id ? pickNowPlaying(others, selectedId) : undefined
  const viewingOther = Boolean(shown && shown.playerId !== entity?.entity_id)
  const lines = viewingOther && shown
    ? { title: shown.title, detail: shown.subtitle, episode: shown.episodeLabel, where: nowPlayingWhere(shown), idle: false }
    : own

  const playing = (viewingOther ? shown?.state : entity?.state) === 'playing'
  const paused = (viewingOther ? shown?.state : entity?.state) === 'paused'
  const playback = playing ? 'In riproduzione' : paused ? 'In pausa' : entity?.state === 'off' ? 'Spento' : 'Pronto'
  const app = viewingOther ? shown?.app : own.nowPlaying?.app
  const detail = [lines.episode, lines.detail].filter(Boolean).join(' · ')

  const shownProgress = viewingOther && shown?.progress ? shown.progress : progress
  const position = shownProgress ? mediaPositionAt(shownProgress, clock) : 0
  const pct = shownProgress && shownProgress.duration > 0 ? Math.max(0, Math.min(100, (position / shownProgress.duration) * 100)) : 0

  return (
    <div className={cn('media-np', expanded && 'media-np-expanded', mini && 'media-np-mini')} data-media-live-content>
      <div className="media-np-text">
        {!lines.idle && (
          <p className="media-np-status">
            <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', playing ? 'media-live-dot' : 'bg-[var(--ink-tertiary)]')} style={playing ? { background: accentColor } : undefined} />
            <span className="shrink-0">{playback}</span>
            {app && <span className="media-np-app truncate">· {app}</span>}
          </p>
        )}
        <p className="media-np-title">{error ?? lines.title}</p>
        {detail && <p className="media-np-detail">{detail}</p>}
        <p className="media-np-where">{lines.where}</p>
      </div>

      {!mini && shownProgress && shownProgress.duration > 0 && (
        <div
          className="media-np-progress"
          role="progressbar"
          aria-label={`Avanzamento ${Math.round(pct)}%`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(pct)}
        >
          <div className="h-[3px] overflow-hidden rounded-full bg-[var(--fill-subtle)]">
            <span
              className="block h-full w-full origin-left rounded-full transition-transform duration-1000 ease-linear"
              style={{ transform: `scaleX(${pct / 100})`, background: accentColor }}
            />
          </div>
          {expanded && (
            <div className="mt-1 flex justify-between text-[13px] font-semibold tabular-nums text-[var(--ink-tertiary)]">
              <span>{formatMediaTime(position)}</span>
              <span>{formatMediaTime(shownProgress.duration)}</span>
            </div>
          )}
        </div>
      )}

      {expanded && others.active.length > 1 && (
        <div className="media-np-players" role="group" aria-label="Player attivi">
          {others.active.map((player) => (
            <button
              key={player.playerId}
              type="button"
              className="media-np-chip"
              aria-pressed={(viewingOther ? shown?.playerId : entity?.entity_id) === player.playerId}
              onClick={(event) => { event.stopPropagation(); setSelectedId(player.playerId) }}
            >
              <span className="truncate">{player.room ?? player.name}</span>
            </button>
          ))}
        </div>
      )}

      {viewingOther && shown ? <TransportRow player={shown} /> : controls}
    </div>
  )
}

/** Controlli del player scelto nel selettore, ricavati da `supported_features`. */
function TransportRow({ player }: { player: NowPlaying }) {
  const run = (service: string) => {
    void callService('media_player', service, { entity_id: player.playerId }).catch(() => undefined)
  }
  const playing = player.state === 'playing'
  const buttons: { key: string; label: string; icon: ReactNode; show: boolean; action: () => void }[] = [
    { key: 'prev', label: 'Precedente', icon: <SkipBack size={18} aria-hidden="true" />, show: player.controls.prev, action: () => run('media_previous_track') },
    {
      key: 'toggle',
      label: playing ? 'Pausa' : 'Riproduci',
      icon: playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />,
      show: playing ? player.controls.pause : player.controls.play,
      action: () => run(playing ? 'media_pause' : 'media_play'),
    },
    { key: 'next', label: 'Successivo', icon: <SkipForward size={18} aria-hidden="true" />, show: player.controls.next, action: () => run('media_next_track') },
  ]
  return (
    <div className="media-np-transport">
      {buttons.filter((b) => b.show).map((b) => (
        <button key={b.key} type="button" aria-label={b.label} onClick={(event) => { event.stopPropagation(); b.action() }}>{b.icon}</button>
      ))}
    </div>
  )
}
