import { buildNowPlaying, nowPlayingWhere, type NowPlaying, type NowPlayingEntity } from '../../../lib/nowPlaying'

/** Titolo mostrato e se serve la riga di stato: senza brano lo stato è già nel titolo. */
export function mediaCardStatus(state: string | undefined, attrs: Record<string, unknown>): { title: string; showStatus: boolean } {
  const raw = attrs.media_title
  const mediaTitle = typeof raw === 'string' && raw.trim() ? raw.trim() : undefined
  return { title: mediaTitle ?? (state === 'off' ? 'Spento' : 'Nessuna riproduzione'), showStatus: Boolean(mediaTitle) }
}

export interface MediaCardLines {
  /** Titolo (brano, film, programma o stato se non suona nulla). */
  title: string
  /** Artista, serie o canale. */
  detail?: string
  /** «S2 · E5». */
  episode?: string
  /** «Stanza · Dispositivo» oppure il solo dispositivo. */
  where: string
  /** Niente in riproduzione: lo stato sta già nel titolo. */
  idle: boolean
  nowPlaying?: NowPlaying
}

/** Righe testuali della tile «In riproduzione», derivate dal modello condiviso. */
export function mediaCardLines(entity: NowPlayingEntity | undefined, deviceTitle: string, room?: string): MediaCardLines {
  const now = entity ? buildNowPlaying([entity], { roomOf: () => room }).primary : undefined
  if (!now) {
    const status = mediaCardStatus(entity?.state, entity?.attributes ?? {})
    return { title: status.title, where: deviceTitle, idle: true }
  }
  return {
    title: now.title,
    ...(now.subtitle ? { detail: now.subtitle } : {}),
    ...(now.episodeLabel ? { episode: now.episodeLabel } : {}),
    where: nowPlayingWhere({ ...now, name: deviceTitle }),
    idle: false,
    nowPlaying: now,
  }
}
