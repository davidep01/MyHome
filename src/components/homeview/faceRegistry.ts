import type { ComponentType } from 'react'
import type { FaceConfig, FaceKind } from '../../api/backend'
export { FACE_LABELS, faceLabel, faceAriaLabel } from './faceLabels'
import { ClockFace } from './faces/ClockFace'
import { CalendarFace } from './faces/CalendarFace'
import { HomeCameraFace } from './faces/HomeCameraFace'
import { HomeModularFace } from './faces/HomeModularFace'
import { ModularFace } from './faces/ModularFace'
import { PhotoFace } from './faces/PhotoFace'
import { WeatherFace } from './faces/WeatherFace'
import type { FaceRenderProps } from './faces/types'

export const FACE_RENDERERS: Partial<Record<FaceKind, ComponentType<FaceRenderProps>>> = {
  homeModular: HomeModularFace,
  modular: ModularFace,
  clock: ClockFace,
  weather: WeatherFace,
  photos: PhotoFace,
  calendar: CalendarFace,
  homeCamera: HomeCameraFace,
}

/** Quadranti che hanno senso solo se esiste il dato (meteo, foto, calendario, videocamere): altrimenti filtrati. */
export const DATA_FACES: ReadonlySet<FaceKind> = new Set<FaceKind>(['weather', 'photos', 'calendar', 'homeCamera'])

/** Ripiego quando nessun quadrante configurato è ancora implementato: un orologio, mai una schermata vuota. */
export const FALLBACK_FACE: FaceConfig = { id: 'face-clock-fallback', kind: 'clock', style: 'digital' }

export function renderableFaces(faces: readonly FaceConfig[], available: ReadonlySet<FaceKind> = new Set()): FaceConfig[] {
  const kept = faces.filter((face) => FACE_RENDERERS[face.kind] && (!DATA_FACES.has(face.kind) || available.has(face.kind)))
  return kept.length > 0 ? kept : [FALLBACK_FACE]
}

