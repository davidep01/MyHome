import type { FaceConfig, FaceKind } from '../../api/backend'

/** Nome italiano del quadrante, usato nelle etichette di accessibilità. */
export const FACE_LABELS: Record<FaceKind, string> = {
  homeModular: 'Casa',
  modular: 'Modulare',
  clock: 'Orologio',
  photos: 'Cornice',
  weather: 'Meteo',
  calendar: 'Agenda',
  homeCamera: 'Videocamere',
}

export function faceLabel(face: FaceConfig): string {
  return FACE_LABELS[face.kind]
}

/** «Quadrante 2 di 3: Orologio». */
export function faceAriaLabel(face: FaceConfig, index: number, count: number): string {
  return `Quadrante ${index + 1} di ${count}: ${faceLabel(face)}`
}
