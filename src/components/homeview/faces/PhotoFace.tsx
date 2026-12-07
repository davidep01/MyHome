import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { screensaverApi } from '../../../api/backend'
import { photoOrientation, type PhotoOrientation } from '../../../lib/screensaverPhoto'
import { useTabletLayout } from '../../../hooks/useTabletLayout'
import { DIM_REFRESH_MS } from '../minuteRefresh'
import type { FaceRenderProps } from './types'

const DEFAULT_SLIDE_SECONDS = 20

/** Quadrante Cornice: foto dell'album dello screensaver, a rotazione. Verticali in `contain`, orizzontali in `cover`. In `dim` cambia al massimo una volta al minuto. */
export function PhotoFace({ dim, active }: FaceRenderProps) {
  const slideSeconds = useTabletLayout('home').data?.kiosk?.screensaver?.slideSeconds ?? DEFAULT_SLIDE_SECONDS
  const { data } = useQuery({ queryKey: ['screensaver-photos'], queryFn: screensaverApi.list, staleTime: 5 * 60_000, retry: 1 })
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set())
  const [index, setIndex] = useState(0)
  const [orientation, setOrientation] = useState<PhotoOrientation>('unknown')
  const photos = useMemo(() => (data?.photos ?? []).filter((p) => !failed.has(p.url)), [data?.photos, failed])
  const interval = dim ? Math.max(DIM_REFRESH_MS, slideSeconds * 1000) : slideSeconds * 1000

  useEffect(() => {
    if (!active || photos.length < 2) return
    const timer = setInterval(() => setIndex((i) => (i + 1) % photos.length), interval)
    return () => clearInterval(timer)
  }, [active, photos.length, interval])

  const photo = photos[photos.length ? index % photos.length : 0]
  if (!photo) return null
  const vertical = orientation === 'portrait' || orientation === 'unknown'
  return (
    <div className="hv-face hv-face-photo">
      <img
        key={photo.url}
        src={photo.url}
        alt=""
        draggable={false}
        decoding="async"
        className="hv-photo"
        data-fit={vertical ? 'contain' : 'cover'}
        onLoad={(e) => setOrientation(photoOrientation(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight))}
        onError={() => setFailed((cur) => new Set([...cur, photo.url]))}
      />
    </div>
  )
}
