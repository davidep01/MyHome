/**
 * Modello «In riproduzione» condiviso da kiosk e Apple TV.
 * Modulo PURO (niente DOM, niente React): gira anche nel kernel tvOS in
 * JavaScriptCore. Non comanda nulla: descrive soltanto che cosa suona e che
 * controlli il player dichiara.
 */
import { mediaAppIcon, mediaArtworkRevision, mediaContentKey, mediaCoverSources } from './mediaArtwork'
import { supportsCardFeature } from './cardCapabilities'

export type NowPlayingKind = 'movie' | 'episode' | 'music' | 'channel' | 'app' | 'other'
export type NowPlayingArtworkKind = 'cover' | 'poster' | 'frame'
/**
 * Formato editoriale del contenuto, più fine di `kind` (che resta il contratto
 * storico con la TV): sceglie etichetta e ripiego grafico quando manca la cover.
 */
export type NowPlayingFormat =
  | 'song' | 'podcast' | 'audiobook' | 'radio'
  | 'movie' | 'episode' | 'video' | 'channel' | 'app' | 'other'

export interface NowPlayingControls {
  play: boolean
  pause: boolean
  stop: boolean
  next: boolean
  prev: boolean
  seek: boolean
  volume: boolean
  mute: boolean
}

export interface NowPlayingArtwork {
  /** Sorgenti in ordine di preferenza (mai l'icona dell'app). */
  sources: string[]
  kind: NowPlayingArtworkKind
  /** Cambia quando cambia il contenuto: scarta le risposte tardive. */
  contentKey: string
  /** Hash compatto per cache browser/proxy (`/api/ha/image?revision=`). */
  revision?: string
}

export interface NowPlayingProgress {
  position: number
  duration: number
  updatedAt?: string
  playing: boolean
}

export interface NowPlaying {
  playerId: string
  /** Nome del dispositivo (friendly_name). */
  name: string
  room?: string
  state: 'playing' | 'paused' | 'buffering'
  kind: NowPlayingKind
  format: NowPlayingFormat
  title: string
  /** Artista, serie o canale: la riga sotto il titolo. */
  subtitle?: string
  /** «S2 · E5» (anche solo «S2» o «E5»). */
  episodeLabel?: string
  channel?: string
  /** Programma in onda per la TV lineare (titolo del programma). */
  program?: string
  app?: string
  contentKey: string
  artwork?: NowPlayingArtwork
  /** Icona dell'app: solo come badge di ultimo ripiego. */
  appIcon?: string
  progress?: NowPlayingProgress
  controls: NowPlayingControls
}

export interface NowPlayingEntity {
  entity_id: string
  state: string
  attributes?: Record<string, unknown>
}

export interface NowPlayingOptions {
  roomOf?: (entityId: string) => string | undefined
  /** Ultimo player comandato dall'utente: a parità vince. */
  lastCommandedId?: string
  /** Stanza in primo piano (es. stanza selezionata sul kiosk). */
  preferredRoom?: string
}

export interface NowPlayingSet {
  active: NowPlaying[]
  /** Player da mostrare nella tile; gli altri sono nel selettore. */
  primary?: NowPlaying
}

/** Bit di `MediaPlayerEntityFeature` di Home Assistant. */
export const MEDIA_FEATURE = {
  pause: 1,
  seek: 2,
  volumeSet: 4,
  volumeMute: 8,
  previous: 16,
  next: 32,
  volumeStep: 1024,
  stop: 4096,
  play: 16384,
} as const

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function count(value: unknown): number | undefined {
  const parsed = typeof value === 'string' ? Number(value) : value
  return typeof parsed === 'number' && Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : undefined
}

export function nowPlayingControls(attrs: Record<string, unknown>): NowPlayingControls {
  // Senza `supported_features` (snapshot vecchi) restano solo play/pausa.
  return {
    play: supportsCardFeature(attrs, MEDIA_FEATURE.play, true),
    pause: supportsCardFeature(attrs, MEDIA_FEATURE.pause, true),
    stop: supportsCardFeature(attrs, MEDIA_FEATURE.stop),
    next: supportsCardFeature(attrs, MEDIA_FEATURE.next),
    prev: supportsCardFeature(attrs, MEDIA_FEATURE.previous),
    seek: supportsCardFeature(attrs, MEDIA_FEATURE.seek),
    volume: supportsCardFeature(attrs, MEDIA_FEATURE.volumeSet) || supportsCardFeature(attrs, MEDIA_FEATURE.volumeStep),
    mute: supportsCardFeature(attrs, MEDIA_FEATURE.volumeMute),
  }
}

export function nowPlayingKind(attrs: Record<string, unknown>): NowPlayingKind {
  const type = text(attrs.media_content_type)?.toLowerCase()
  if (type) {
    if (type === 'movie' || type === 'video') return 'movie'
    if (type === 'tvshow' || type === 'episode' || type === 'series' || type === 'season') return 'episode'
    if (['music', 'track', 'album', 'artist', 'playlist', 'podcast', 'audiobook'].includes(type)) return 'music'
    if (type === 'channel' || type === 'tvchannel' || type === 'channels') return 'channel'
    if (type === 'app' || type === 'apps') return 'app'
  }
  if (text(attrs.media_series_title) || count(attrs.media_season) !== undefined || count(attrs.media_episode) !== undefined) return 'episode'
  if (text(attrs.media_channel)) return 'channel'
  if (text(attrs.media_artist) || text(attrs.media_album_name)) return 'music'
  return 'other'
}

const VIDEO_APPS = /youtube|twitch|vimeo|tiktok/i
const RADIO_HINTS = /\bradio\b|\bfm\b|tunein|\bin diretta\b|\blive\b/i

/** Formato del contenuto dagli attributi standard di HA (nessuna fonte esterna). */
export function nowPlayingFormat(attrs: Record<string, unknown>, kind = nowPlayingKind(attrs)): NowPlayingFormat {
  const type = text(attrs.media_content_type)?.toLowerCase()
  const app = [text(attrs.app_name), text(attrs.app_id), text(attrs.source)].filter(Boolean).join(' ')
  if (type === 'podcast' || type === 'episode_podcast') return 'podcast'
  if (type === 'audiobook') return 'audiobook'
  if (type === 'video' || (VIDEO_APPS.test(app) && kind !== 'episode')) return 'video'
  if (type === 'radio' || type === 'station') return 'radio'
  if (kind === 'music') {
    const duration = typeof attrs.media_duration === 'number' ? attrs.media_duration : undefined
    // Solo app/sorgente e id del contenuto: l'artista («Radiohead», «Live») non dice nulla sulla radio.
    const live = !duration && (RADIO_HINTS.test(app) || RADIO_HINTS.test(text(attrs.media_content_id) ?? ''))
    return live ? 'radio' : 'song'
  }
  if (kind === 'movie') return 'movie'
  if (kind === 'episode') return 'episode'
  if (kind === 'channel') return 'channel'
  if (kind === 'app') return 'app'
  return 'other'
}

/** «S2 · E5», «S2» oppure «E5»; undefined se non c'è nulla. */
export function episodeLabel(attrs: Record<string, unknown>): string | undefined {
  const season = count(attrs.media_season)
  const episode = count(attrs.media_episode)
  const parts = [season !== undefined ? `S${season}` : undefined, episode !== undefined ? `E${episode}` : undefined]
  const label = parts.filter(Boolean).join(' · ')
  return label || undefined
}

const ARTWORK_KIND: Record<NowPlayingKind, NowPlayingArtworkKind> = {
  music: 'cover', movie: 'poster', episode: 'poster', channel: 'frame', app: 'cover', other: 'cover',
}

/** Proporzione attesa della cover; i video (YouTube & co.) sono fotogrammi 16:9, non locandine. */
function artworkKindFor(kind: NowPlayingKind, format: NowPlayingFormat): NowPlayingArtworkKind {
  return format === 'video' ? 'frame' : ARTWORK_KIND[kind]
}

function toNowPlaying(entity: NowPlayingEntity, options: NowPlayingOptions): NowPlaying | null {
  if (!entity.entity_id.startsWith('media_player.')) return null
  const state = entity.state === 'playing' || entity.state === 'paused' || entity.state === 'buffering' ? entity.state : null
  if (!state) return null
  const attrs = entity.attributes ?? {}
  const kind = nowPlayingKind(attrs)
  const format = nowPlayingFormat(attrs, kind)
  const mediaTitle = text(attrs.media_title)
  const channel = text(attrs.media_channel)
  const app = text(attrs.app_name) ?? text(attrs.source)
  const name = text(attrs.friendly_name) ?? entity.entity_id
  const series = text(attrs.media_series_title)
  const artist = text(attrs.media_artist)
  const album = text(attrs.media_album_name)

  const title = mediaTitle ?? series ?? channel ?? app ?? name
  let subtitle: string | undefined
  if (kind === 'episode') subtitle = series && series !== title ? series : undefined
  else if (kind === 'channel') subtitle = channel && channel !== title ? channel : undefined
  else subtitle = [artist, album && album !== artist ? album : undefined].filter(Boolean).join(' · ') || series || undefined
  if (subtitle === title) subtitle = undefined

  const contentKey = mediaContentKey(entity.entity_id, attrs)
  const sources = mediaCoverSources(attrs)
  const position = typeof attrs.media_position === 'number' ? attrs.media_position : undefined
  const duration = typeof attrs.media_duration === 'number' ? attrs.media_duration : undefined
  const revision = mediaArtworkRevision(attrs)
  const icon = mediaAppIcon(attrs)
  const room = options.roomOf?.(entity.entity_id)

  return {
    playerId: entity.entity_id,
    name,
    ...(room ? { room } : {}),
    state,
    kind,
    format,
    title,
    ...(subtitle ? { subtitle } : {}),
    ...(episodeLabel(attrs) ? { episodeLabel: episodeLabel(attrs) } : {}),
    ...(channel ? { channel } : {}),
    ...(kind === 'channel' && mediaTitle && channel ? { program: mediaTitle } : {}),
    ...(app ? { app } : {}),
    contentKey,
    ...(sources.length ? { artwork: { sources, kind: artworkKindFor(kind, format), contentKey, ...(revision ? { revision } : {}) } } : {}),
    ...(icon ? { appIcon: icon } : {}),
    ...(position !== undefined && duration !== undefined && duration > 0 && state !== 'buffering'
      ? { progress: { position, duration, ...(text(attrs.media_position_updated_at) ? { updatedAt: text(attrs.media_position_updated_at) } : {}), playing: state === 'playing' } }
      : {}),
    controls: nowPlayingControls(attrs),
  }
}

const STATE_RANK: Record<NowPlaying['state'], number> = { playing: 3, buffering: 2, paused: 1 }

/**
 * Tutti i player attivi, il primo è quello da mostrare: in riproduzione prima
 * dei fermi, poi l'ultimo comandato, poi la stanza in primo piano, poi nome.
 */
export function buildNowPlaying(
  entities: Iterable<NowPlayingEntity> | Record<string, NowPlayingEntity>,
  options: NowPlayingOptions = {},
): NowPlayingSet {
  const list = Symbol.iterator in Object(entities)
    ? [...(entities as Iterable<NowPlayingEntity>)]
    : Object.values(entities as Record<string, NowPlayingEntity>)
  const active = list
    .map((entity) => toNowPlaying(entity, options))
    .filter((item): item is NowPlaying => item !== null)
  const score = (item: NowPlaying) =>
    STATE_RANK[item.state] * 100
    + (item.playerId === options.lastCommandedId ? 10 : 0)
    + (options.preferredRoom && item.room === options.preferredRoom ? 5 : 0)
  active.sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name, 'it') || a.playerId.localeCompare(b.playerId))
  return { active, ...(active[0] ? { primary: active[0] } : {}) }
}

/** Il player da mostrare dato quello scelto dall'utente nel selettore (se ancora attivo). */
export function pickNowPlaying(set: NowPlayingSet, selectedId?: string | null): NowPlaying | undefined {
  return set.active.find((item) => item.playerId === selectedId) ?? set.primary
}

/** Riga unica «Stanza · Dispositivo» per la tile. */
export function nowPlayingWhere(item: NowPlaying): string {
  return item.room && item.room !== item.name ? `${item.room} · ${item.name}` : item.name
}
