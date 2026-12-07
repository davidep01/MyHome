#!/usr/bin/env node
/**
 * Token di design per l'app Apple TV, GENERATI da src/index.css (`:root` e
 * `html.dark`): la sola fonte di colori, raggi e durate resta il CSS del kiosk.
 *
 *   node scripts/gen-tvos-tokens.mjs           → scrive apps/tvos/MyHomeTV/Design/Tokens.generated.swift
 *   node scripts/gen-tvos-tokens.mjs --check   → esce con 1 se il file Swift è disallineato
 *
 * Il test `scripts/tvos-build.test.mjs` esegue lo stesso controllo, quindi
 * un token cambiato nel CSS senza rigenerare fa fallire `npm test`.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const TOKENS_SWIFT = resolve(root, 'apps/tvos/MyHomeTV/Design/Tokens.generated.swift')

function block(css, selector) {
  const start = css.search(new RegExp(`^${selector.replace('.', '\\.')}\\s*\\{`, 'm'))
  if (start < 0) throw new Error(`blocco ${selector} non trovato in index.css`)
  const open = css.indexOf('{', start)
  let depth = 0
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1
    else if (css[i] === '}' && (depth -= 1) === 0) return css.slice(open + 1, i)
  }
  throw new Error(`blocco ${selector} non chiuso`)
}

function declarations(body) {
  const out = new Map()
  const clean = body.replace(/\/\*[\s\S]*?\*\//g, '')
  for (const match of clean.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/gi)) out.set(match[1], match[2].trim().replace(/\s+/g, ' '))
  return out
}

/** #rgb, #rrggbb, rgba(r,g,b,a) / rgb(r,g,b) → [r,g,b,a] in 0…1. Altro (gradienti, ombre, var()) → null. */
function color(value) {
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].split('').map((c) => c + c).join('') : hex[1]
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).concat(1)
  }
  const rgba = value.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+%?)\s*)?\)$/i)
  if (rgba) {
    const alpha = rgba[4] === undefined ? 1 : rgba[4].endsWith('%') ? parseFloat(rgba[4]) / 100 : parseFloat(rgba[4])
    return [rgba[1], rgba[2], rgba[3]].map((v) => parseFloat(v) / 255).concat(alpha)
  }
  return null
}

const num = (n) => Number(n.toFixed(4)).toString()

function swiftColors(map) {
  const lines = []
  for (const [name, value] of [...map].sort(([a], [b]) => a.localeCompare(b))) {
    const c = color(value)
    if (c) lines.push(`        "${name}": RGBA(${c.map(num).join(', ')}),`)
  }
  return lines.join('\n')
}

function px(map, name) {
  const value = map.get(name)
  const m = value?.match(/^([\d.]+)px$/)
  if (!m) throw new Error(`--${name} non è un valore in px`)
  return num(parseFloat(m[1]))
}

function ms(map, name) {
  const m = map.get(name)?.match(/^([\d.]+)ms$/)
  if (!m) throw new Error(`--${name} non è una durata in ms`)
  return num(parseFloat(m[1]) / 1000)
}

function bezier(map, name) {
  const m = map.get(name)?.match(/^cubic-bezier\(([^)]+)\)$/)
  if (!m) throw new Error(`--${name} non è una cubic-bezier`)
  return m[1].split(',').map((v) => num(parseFloat(v))).join(', ')
}

export function generateTokensSwift() {
  const css = readFileSync(resolve(root, 'src/index.css'), 'utf8')
  const light = declarations(block(css, ':root'))
  const dark = declarations(block(css, 'html.dark'))
  const modes = readFileSync(resolve(root, 'src/styles/hv-tile-modes.css'), 'utf8')
  for (const [key, value] of declarations(block(modes, ':root'))) light.set(key, value)
  for (const [key, value] of declarations(block(modes, 'html.dark'))) dark.set(key, value)
  return `// GENERATO da scripts/gen-tvos-tokens.mjs a partire da src/index.css — NON MODIFICARE A MANO.
// Rigenera con: node scripts/gen-tvos-tokens.mjs  (npm test fallisce se è disallineato)

import CoreGraphics

enum TintID: String, Sendable { case blue, graphite, sage, sand, lavender }
enum TileRenderMode: Equatable, Sendable { case fullColor, clear, tinted(TintID) }

/// Token di design S.I.M.I. condivisi con il kiosk web. Le chiavi sono i nomi
/// delle custom property CSS senza \`--\` (es. "action-blue").
enum SIMITokens {
    struct RGBA: Equatable, Sendable {
        let r: Double, g: Double, b: Double, a: Double
        init(_ r: Double, _ g: Double, _ b: Double, _ a: Double) { self.r = r; self.g = g; self.b = b; self.a = a }
    }

    /// Appearance chiara (\`:root\`).
    static let light: [String: RGBA] = [
${swiftColors(light)}
    ]

    /// Appearance scura (\`html.dark\`): le chiavi assenti ricadono su \`light\`.
    static let dark: [String: RGBA] = [
${swiftColors(dark)}
    ]

    static let radiusCard: CGFloat = ${px(light, 'radius-card')}
    static let radiusInner: CGFloat = ${px(light, 'radius-inner')}
    static let radiusSmall: CGFloat = ${px(light, 'radius-sm')}

    static let durationFast: Double = ${ms(light, 'dur-fast')}
    static let duration: Double = ${ms(light, 'dur')}
    static let durationSlow: Double = ${ms(light, 'dur-slow')}
    /// \`--spring\` del kiosk come curva di Bézier (x1, y1, x2, y2).
    static let springCurve: (Double, Double, Double, Double) = (${bezier(light, 'spring')})
}
`
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const next = generateTokensSwift()
  if (process.argv.includes('--check')) {
    let current = ''
    try { current = readFileSync(TOKENS_SWIFT, 'utf8') } catch { /* assente */ }
    if (current !== next) {
      console.error('Tokens.generated.swift non è allineato a src/index.css: esegui node scripts/gen-tvos-tokens.mjs')
      process.exit(1)
    }
    console.log('token tvOS allineati')
  } else {
    writeFileSync(TOKENS_SWIFT, next)
    console.log(`token tvOS → ${TOKENS_SWIFT}`)
  }
}
