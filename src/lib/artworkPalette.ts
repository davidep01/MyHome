/**
 * Superficie ambientale di una copertina (stile «In riproduzione» di Apple
 * Music): il colore medio dell'artwork diventa il fondo della tessera, scurito
 * quanto basta perché il testo BIANCO abbia contrasto WCAG ≥ 4.5:1 e la
 * cover resti l'elemento più luminoso. Modulo PURO (niente DOM): lo usa il
 * kiosk e può girare nel kernel tvOS in JavaScriptCore.
 */

export type Rgb = readonly [number, number, number]

export interface ArtworkAmbient {
  /** Fondo della tessera, `rgb(r g b)`. */
  surface: string
  /** Lo stesso fondo come tripletta, per test e per la TV. */
  rgb: Rgb
  /** Contrasto del testo bianco sul fondo (≥ 4.5). */
  contrast: number
}

/** Contrasto minimo del testo bianco (WCAG AA, testo normale). */
export const AMBIENT_MIN_CONTRAST = 4.5
/** Margine sopra il minimo: il testo secondario è al 72% di opacità. */
const TARGET_CONTRAST = 7

function channel(value: number): number {
  const c = value / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/** Luminanza relativa WCAG di un colore sRGB 0–255. */
export function relativeLuminance([r, g, b]: Rgb): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

/** Contrasto WCAG fra due colori. */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

const WHITE: Rgb = [255, 255, 255]

function clamp(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)))
}

/**
 * Fondo ambientale da un colore medio. Mantiene la tinta, riduce la
 * saturazione dei colori molto accesi (niente effetto neon) e scurisce fino a
 * garantire il contrasto del testo bianco.
 */
export function artworkAmbient(average: Rgb): ArtworkAmbient {
  const [r0, g0, b0] = average.map(clamp) as unknown as [number, number, number]
  // Desatura del 25% verso il grigio della stessa luminanza: tono profondo, non fluo.
  const gray = 0.2126 * r0 + 0.7152 * g0 + 0.0722 * b0
  let rgb: [number, number, number] = [
    gray + (r0 - gray) * 0.75,
    gray + (g0 - gray) * 0.75,
    gray + (b0 - gray) * 0.75,
  ].map(clamp) as [number, number, number]
  // Scurisce a passi del 6% (moltiplicativo: la tinta resta) finché il bianco regge.
  for (let step = 0; step < 60 && contrastRatio(WHITE, rgb) < TARGET_CONTRAST; step += 1) {
    rgb = rgb.map((v) => clamp(v * 0.94)) as [number, number, number]
  }
  return { surface: `rgb(${rgb[0]} ${rgb[1]} ${rgb[2]})`, rgb, contrast: Math.round(contrastRatio(WHITE, rgb) * 100) / 100 }
}

export type ArtworkShape = 'square' | 'portrait' | 'landscape'

/**
 * Forma reale dell'immagine caricata, per comporre la tessera senza
 * deformare né ritagliare: quadrata (album, podcast), verticale (locandina),
 * orizzontale (episodio, video, programma TV).
 */
export function artworkShape(width: number, height: number): ArtworkShape {
  if (!(width > 0) || !(height > 0)) return 'square'
  const ratio = width / height
  if (ratio < 0.85) return 'portrait'
  if (ratio > 1.2) return 'landscape'
  return 'square'
}

/**
 * Colore rappresentativo da un campione RGBA ridotto (es. 12×12): media pesata
 * per saturazione, così un dettaglio colorato conta più di un grande fondo
 * grigio, senza però ignorarlo. I pixel trasparenti sono esclusi.
 */
export function dominantFromPixels(data: ArrayLike<number>): Rgb | null {
  let r = 0
  let g = 0
  let b = 0
  let total = 0
  for (let index = 0; index + 3 < data.length; index += 4) {
    const alpha = data[index + 3] / 255
    if (alpha < 0.5) continue
    const pr = data[index]
    const pg = data[index + 1]
    const pb = data[index + 2]
    const max = Math.max(pr, pg, pb)
    const min = Math.min(pr, pg, pb)
    const saturation = max === 0 ? 0 : (max - min) / max
    const weight = 0.15 + saturation
    r += pr * weight
    g += pg * weight
    b += pb * weight
    total += weight
  }
  return total > 0 ? [Math.round(r / total), Math.round(g / total), Math.round(b / total)] : null
}
