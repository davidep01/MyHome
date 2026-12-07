import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { calendarApi, screensaverApi, type FaceConfig, type FaceKind } from '../../api/backend'
import { useCurrentWeather } from '../../hooks/useWeather'
import { useEntityStore } from '../../store/entities'

/**
 * Quali quadranti «a dato» hanno davvero qualcosa da mostrare. Le richieste
 * partono solo per i `kind` presenti nella configurazione.
 */
export function useFaceAvailability(faces: readonly FaceConfig[]): ReadonlySet<FaceKind> {
  const wants = (kind: FaceKind) => faces.some((f) => f.kind === kind)
  const weather = useCurrentWeather()
  const photos = useQuery({ queryKey: ['screensaver-photos'], queryFn: screensaverApi.list, staleTime: 5 * 60_000, retry: 1, enabled: wants('photos') })
  const calendar = useQuery({ queryKey: ['calendar-events'], queryFn: calendarApi.events, staleTime: 5 * 60_000, retry: 1, enabled: wants('calendar') })
  // Videocamere: il quadrante c'è solo se almeno una di quelle scelte (o, senza scelta, una qualsiasi) esiste in HA.
  const hasCameras = useEntityStore((state) => faces.some((face) => face.kind === 'homeCamera'
    && (face.cameraIds?.length ? face.cameraIds.some((id) => Boolean(state.entities[id])) : Object.keys(state.entities).some((id) => id.startsWith('camera.')))))
  const hasWeather = Boolean(weather.data)
  const hasPhotos = (photos.data?.photos?.length ?? 0) > 0
  const hasCalendar = Boolean(calendar.data?.configured) && (calendar.data?.events?.length ?? 0) > 0
  return useMemo(() => {
    const out = new Set<FaceKind>()
    if (hasWeather) out.add('weather')
    if (hasPhotos) out.add('photos')
    if (hasCalendar) out.add('calendar')
    if (hasCameras) out.add('homeCamera')
    return out
  }, [hasWeather, hasPhotos, hasCalendar, hasCameras])
}
