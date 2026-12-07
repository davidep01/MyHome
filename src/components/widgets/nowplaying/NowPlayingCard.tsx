import { useEffect, useMemo, useState, type CSSProperties, type ElementType, type ReactNode } from 'react'
import type { HassEntity } from 'home-assistant-js-websocket'
import { BookOpen, Clapperboard, Film, Mic, Music2, Pause, Play, Radio, Rewind, FastForward, Tv, AppWindow, CirclePlay } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import '../../../styles/tile-media.css'
import { buildNowPlaying, type NowPlaying, type NowPlayingFormat } from '../../../lib/nowPlaying'
import { mediaCoverSources } from '../../../lib/mediaArtwork'
import { useEntityStore } from '../../../store/entities'
import { useUIStore } from '../../../store/ui'
import { haApi } from '../../../api/backend'
import { cn } from '../../../lib/utils'
import type { WidgetVisualSize } from '../types'
import { formatMediaTime, mediaPositionAt } from '../utils/mediaProgress'
import { mediaCardLines } from '../utils/mediaCardStatus'
import { useNowPlayingArtwork } from './useNowPlayingArtwork'

/**
 * Tessera «In riproduzione» (solo mentre un player suona, è in pausa o in
 * caricamento; da fermo la tessera torna discreta come le altre).
 * L'artwork è il protagonista: proporzione reale (quadrata, locandina,
 * fotogramma) mai deformata né ritagliata, e il suo colore diventa il fondo
 * della tessera con testo bianco a contrasto garantito (`artworkPalette`).
 * Tre composizioni autonome: S = widget piccolo (cover + titolo), M = riga
 * con trasporto, L = Now Playing completo con le altre sessioni.
 */

const FORMAT_ICON: Record<NowPlayingFormat, ElementType> = {
  song: Music2, podcast: Mic, audiobook: BookOpen, radio: Radio, movie: Film,
  episode: Tv, video: Clapperboard, channel: Tv, app: AppWindow, other: CirclePlay,
}

const FORMAT_LABEL: Record<NowPlayingFormat, string> = {
  song: 'Musica', podcast: 'Podcast', audiobook: 'Audiolibro', radio: 'Radio', movie: 'Film',
  episode: 'Serie TV', video: 'Video', channel: 'TV', app: 'App', other: 'Contenuto',
}

const NO_PLAYERS: HassEntity[] = []

export interface NowPlayingCommands {
  togglePlay?: () => void
  previous?: () => void
  next?: () => void
}

export function NowPlayingCard({ entity, deviceTitle, room, size, busy, error, commands }: {
  entity: HassEntity
  deviceTitle: string
  room?: string
  size: WidgetVisualSize
  busy: boolean
  /** Esito di un comando fallito, al posto dell'artista. */
  error?: string | null
  commands: NowPlayingCommands
}) {
  const lines = useMemo(() => mediaCardLines(entity, deviceTitle, room), [entity, deviceTitle, room])
  const now = lines.nowPlaying
  const format: NowPlayingFormat = now?.format ?? 'other'
  const art = useNowPlayingArtwork(entity.entity_id, entity.attributes)
  const ambient = art.src ? art.sample?.ambient : undefined
  const shape = art.src ? art.sample?.shape ?? (now?.artwork?.kind === 'poster' ? 'portrait' : now?.artwork?.kind === 'frame' ? 'landscape' : 'square') : 'square'
  const playing = entity.state === 'playing'
  const large = size === 'L' || size === 'XL'
  const compact = size === 'S' || size === 'XS'
  const status = playing ? 'In riproduzione' : entity.state === 'paused' ? 'In pausa' : 'Caricamento…'
  const subtitle = error ?? [lines.episode, lines.detail].filter(Boolean).join(' · ')
  const Icon = FORMAT_ICON[format]

  return (
    <div
      className={cn('np', `np-${compact ? 's' : large ? 'l' : 'm'}`, `np-shape-${shape}`, ambient && 'np-ambient', !playing && 'np-paused')}
      style={ambient ? { '--np-surface': ambient.surface } as CSSProperties : undefined}
      data-np-format={format}
      data-np-artwork={art.src ? 'provided' : 'fallback'}
    >
      {ambient && <span className="np-surface" aria-hidden="true" />}

      <div className="np-art" data-shape={shape}>
        {art.src
          ? <img src={art.src} alt={`Copertina: ${lines.title}`} className="np-art-img" draggable={false} />
          : (
            <span className="np-art-fallback" role="img" aria-label={`${FORMAT_LABEL[format]}: copertina non disponibile`}>
              <Icon aria-hidden="true" />
              {art.slow && <span className="np-art-slow" aria-hidden="true" />}
            </span>
          )}
        {art.pendingSrc && (
          <img key={art.pendingSrc} src={art.pendingSrc} alt="" aria-hidden="true" className="np-art-probe" onLoad={art.onLoad} onError={art.onError} />
        )}
      </div>

      <div className="np-text">
        {!compact && (
          <p className="np-status">
            {playing && <span className="np-live" aria-hidden="true" />}
            <span>{status}</span>
            {now?.app && <span className="np-app">· {now.app}</span>}
          </p>
        )}
        <p className="np-title">{lines.title}</p>
        {subtitle && <p className={cn('np-subtitle', error && 'np-error')}>{subtitle}</p>}
        {!compact && <p className="np-where">{lines.where}</p>}
        {!compact && now?.progress && <Progress progress={now.progress} large={large} />}
        {compact && !playing && <span className="sr-only">{status}</span>}
      </div>

      {large ? (
        // L: trasporto e altre sessioni sulla stessa riga, così entrano nell'altezza reale della tessera.
        <div className="np-controls">
          <Transport now={now} size={size} playing={playing} busy={busy} commands={commands} />
          <OtherSessions currentId={entity.entity_id} />
        </div>
      ) : <Transport now={now} size={size} playing={playing} busy={busy} commands={commands} />}
    </div>
  )
}

function Progress({ progress, large }: { progress: NonNullable<NowPlaying['progress']>; large: boolean }) {
  const [clock, setClock] = useState(() => Date.now())
  useEffect(() => {
    if (!progress.playing) return
    const timer = window.setInterval(() => setClock(Date.now()), 1_000)
    return () => clearInterval(timer)
  }, [progress.playing])
  const position = mediaPositionAt(progress, clock)
  const pct = Math.max(0, Math.min(100, (position / progress.duration) * 100))
  return (
    <div className="np-progress">
      <div className="np-progress-track" role="progressbar" aria-label="Avanzamento" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-valuetext={`${formatMediaTime(position)} di ${formatMediaTime(progress.duration)}`}>
        <span className="np-progress-fill" style={{ transform: `scaleX(${pct / 100})` }} />
      </div>
      {large && (
        <div className="np-times">
          <span>{formatMediaTime(position)}</span>
          <span>−{formatMediaTime(progress.duration - position)}</span>
        </div>
      )}
    </div>
  )
}

function Transport({ now, size, playing, busy, commands }: {
  now?: NowPlaying
  size: WidgetVisualSize
  playing: boolean
  busy: boolean
  commands: NowPlayingCommands
}) {
  const controls = now?.controls
  const canToggle = Boolean(commands.togglePlay) && (playing ? controls?.pause !== false : controls?.play !== false)
  // S: solo play/pausa. M e L: anche precedente/successivo, se il player li dichiara.
  const full = size !== 'S' && size !== 'XS'
  const buttons: { key: string; label: string; icon: ReactNode; action?: () => void; primary?: boolean }[] = [
    ...(full && controls?.prev && commands.previous ? [{ key: 'prev', label: 'Precedente', icon: <Rewind aria-hidden="true" />, action: commands.previous }] : []),
    ...(canToggle ? [{ key: 'toggle', label: playing ? 'Pausa' : 'Riproduci', icon: playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />, action: commands.togglePlay, primary: true }] : []),
    ...(full && controls?.next && commands.next ? [{ key: 'next', label: 'Successivo', icon: <FastForward aria-hidden="true" />, action: commands.next }] : []),
  ]
  if (!buttons.length) return null
  return (
    <div className="np-transport" role="group" aria-label="Controlli di riproduzione">
      {buttons.map((button) => (
        <button
          key={button.key}
          type="button"
          className={cn('np-btn', button.primary && 'np-btn-primary')}
          aria-label={button.label}
          disabled={busy}
          onClick={(event) => { event.stopPropagation(); button.action?.() }}
        >
          {button.icon}
        </button>
      ))}
    </div>
  )
}

/**
 * Altre sessioni attive (solo L): miniature della cover; un tocco apre il
 * pannello di quel player. Al massimo due, poi «+N»: mai una fila che trabocca.
 */
function OtherSessions({ currentId }: { currentId: string }) {
  const players = useEntityStore(useShallow((state) => Object.values(state.entities)
    .filter((entity) => entity.entity_id !== currentId && entity.entity_id.startsWith('media_player.') && ['playing', 'paused', 'buffering'].includes(entity.state))))
  const setSelectedEntity = useUIStore((s) => s.setSelectedEntity)
  const others = useMemo(() => buildNowPlaying(players.length ? players : NO_PLAYERS).active, [players])
  if (!others.length) return null
  const shown = others.slice(0, 2)
  const rest = others.length - shown.length
  return (
    <div className="np-others" role="group" aria-label="Anche in riproduzione">
      <span className="np-others-label">Anche</span>
      {shown.map((item) => {
        const cover = item.artwork ? mediaCoverSources(players.find((p) => p.entity_id === item.playerId)?.attributes)[0] : undefined
        const Icon = FORMAT_ICON[item.format]
        return (
          <button
            key={item.playerId}
            type="button"
            className="np-other"
            aria-label={`${item.title}, ${item.room ?? item.name}: apri`}
            onClick={(event) => { event.stopPropagation(); setSelectedEntity(item.playerId) }}
          >
            {cover
              ? <img src={haApi.imageUrl(cover, item.playerId, item.artwork?.revision)} alt="" draggable={false} />
              : <Icon aria-hidden="true" />}
          </button>
        )
      })}
      {rest > 0 && <span className="np-others-more">+{rest}</span>}
    </div>
  )
}
