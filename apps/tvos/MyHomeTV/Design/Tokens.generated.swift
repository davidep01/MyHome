// GENERATO da scripts/gen-tvos-tokens.mjs a partire da src/index.css — NON MODIFICARE A MANO.
// Rigenera con: node scripts/gen-tvos-tokens.mjs  (npm test fallisce se è disallineato)

import CoreGraphics

enum TintID: String, Sendable { case blue, graphite, sage, sand, lavender }
enum TileRenderMode: Equatable, Sendable { case fullColor, clear, tinted(TintID) }

/// Token di design S.I.M.I. condivisi con il kiosk web. Le chiavi sono i nomi
/// delle custom property CSS senza `--` (es. "action-blue").
enum SIMITokens {
    struct RGBA: Equatable, Sendable {
        let r: Double, g: Double, b: Double, a: Double
        init(_ r: Double, _ g: Double, _ b: Double, _ a: Double) { self.r = r; self.g = g; self.b = b; self.a = a }
    }

    /// Appearance chiara (`:root`).
    static let light: [String: RGBA] = [
        "action-blue": RGBA(0, 0.4, 0.8, 1),
        "action-blue-dark": RGBA(0.1608, 0.5922, 1, 1),
        "action-fill": RGBA(0, 0.4, 0.8, 1),
        "alert-orange": RGBA(0.7608, 0.2549, 0.0471, 1),
        "alert-tint": RGBA(0.7608, 0.2549, 0.0471, 0.12),
        "artwork-fade-0": RGBA(1, 1, 1, 0.02),
        "artwork-fade-1": RGBA(1, 1, 1, 0.08),
        "artwork-fade-2": RGBA(1, 1, 1, 0.42),
        "artwork-fade-3": RGBA(1, 1, 1, 0.88),
        "artwork-fade-4": RGBA(1, 1, 1, 0.98),
        "canvas-card": RGBA(1, 1, 1, 0.72),
        "canvas-card-hover": RGBA(1, 1, 1, 0.88),
        "canvas-page": RGBA(0.9608, 0.9608, 0.9686, 1),
        "cold-blue": RGBA(0, 0.4, 0.8, 1),
        "cold-tint": RGBA(0, 0.4, 0.8, 0.1),
        "danger-red": RGBA(0.8627, 0.149, 0.149, 1),
        "fill-emphasis": RGBA(0, 0, 0, 0.2),
        "fill-muted": RGBA(0, 0, 0, 0.08),
        "fill-strong": RGBA(0, 0, 0, 0.13),
        "fill-subtle": RGBA(0, 0, 0, 0.045),
        "glass-edge": RGBA(1, 1, 1, 0.92),
        "hairline": RGBA(0, 0, 0, 0.08),
        "hairline-strong": RGBA(0, 0, 0, 0.12),
        "hot-red": RGBA(0.8627, 0.149, 0.149, 1),
        "hot-tint": RGBA(0.8627, 0.149, 0.149, 0.12),
        "hv-mode-clear-bg": RGBA(0.9098, 0.9098, 0.9255, 1),
        "hv-mode-primary": RGBA(0.1137, 0.1137, 0.1216, 1),
        "hv-mode-secondary": RGBA(0.2902, 0.2902, 0.3137, 1),
        "hv-night-bg": RGBA(0, 0, 0, 1),
        "hv-night-primary": RGBA(1, 0.5333, 0.498, 1),
        "hv-night-secondary": RGBA(0.8392, 0.4196, 0.3922, 1),
        "hv-tint-blue-accent": RGBA(0, 0.349, 0.6784, 1),
        "hv-tint-blue-bg": RGBA(0.8549, 0.9098, 0.9686, 1),
        "hv-tint-graphite-accent": RGBA(0.2549, 0.2627, 0.2941, 1),
        "hv-tint-graphite-bg": RGBA(0.8824, 0.8863, 0.9059, 1),
        "hv-tint-lavender-accent": RGBA(0.3922, 0.3137, 0.4706, 1),
        "hv-tint-lavender-bg": RGBA(0.9137, 0.8824, 0.9451, 1),
        "hv-tint-sage-accent": RGBA(0.2667, 0.3686, 0.3216, 1),
        "hv-tint-sage-bg": RGBA(0.8706, 0.9137, 0.8863, 1),
        "hv-tint-sand-accent": RGBA(0.4392, 0.3451, 0.2353, 1),
        "hv-tint-sand-bg": RGBA(0.9333, 0.898, 0.851, 1),
        "ink": RGBA(0.1137, 0.1137, 0.1216, 1),
        "ink-quaternary": RGBA(0.1137, 0.1137, 0.1216, 0.28),
        "ink-secondary": RGBA(0.3255, 0.3569, 0.4078, 1),
        "ink-tertiary": RGBA(0.3922, 0.4196, 0.4627, 1),
        "light-on-tint": RGBA(0.9176, 0.702, 0.0314, 0.1),
        "offline-amber": RGBA(0.7059, 0.3255, 0.0353, 1),
        "ok-green": RGBA(0.0824, 0.502, 0.2392, 1),
        "ok-tint": RGBA(0.0824, 0.502, 0.2392, 0.1),
        "on-accent": RGBA(1, 1, 1, 1),
        "on-dark": RGBA(1, 1, 1, 1),
        "on-dark-link": RGBA(0.1608, 0.5922, 1, 1),
        "state-water": RGBA(0.0314, 0.5686, 0.698, 1),
        "surface-elevated": RGBA(1, 1, 1, 1),
        "surface-solid": RGBA(1, 1, 1, 1),
        "switch-thumb": RGBA(1, 1, 1, 1),
        "tile-icon-off": RGBA(0.3529, 0.3804, 0.4235, 1),
        "tile-off-bg": RGBA(0.4706, 0.4706, 0.502, 0.16),
        "tile-off-solid": RGBA(0.8824, 0.8824, 0.8941, 1),
        "tile-on-bg": RGBA(1, 1, 1, 0.97),
        "tile-on-primary": RGBA(0.1137, 0.1137, 0.1216, 1),
        "tile-on-secondary": RGBA(0.3255, 0.3569, 0.4078, 1),
        "tile-on-tertiary": RGBA(0.3922, 0.4196, 0.4627, 1),
        "tile-primary": RGBA(0.1137, 0.1137, 0.1216, 1),
        "tile-secondary": RGBA(0.3255, 0.3569, 0.4078, 1),
        "tile-tertiary": RGBA(0.3529, 0.3804, 0.4235, 1),
        "widget-base": RGBA(1, 1, 1, 0.76),
        "widget-control": RGBA(1, 1, 1, 0.94),
        "widget-fill": RGBA(1, 1, 1, 0.88),
        "widget-icon-idle": RGBA(0, 0, 0, 0.05),
        "widget-icon-ink": RGBA(0.1137, 0.1137, 0.1216, 0.4),
    ]

    /// Appearance scura (`html.dark`): le chiavi assenti ricadono su `light`.
    static let dark: [String: RGBA] = [
        "action-blue": RGBA(0.0392, 0.5176, 1, 1),
        "action-blue-dark": RGBA(0.3922, 0.7098, 1, 1),
        "action-fill": RGBA(0, 0.4, 0.8, 1),
        "alert-orange": RGBA(1, 0.6235, 0.0392, 1),
        "alert-tint": RGBA(1, 0.6235, 0.0392, 0.18),
        "artwork-fade-0": RGBA(0, 0, 0, 0.02),
        "artwork-fade-1": RGBA(0, 0, 0, 0.1),
        "artwork-fade-2": RGBA(0.0706, 0.0706, 0.0784, 0.48),
        "artwork-fade-3": RGBA(0.1098, 0.1098, 0.1176, 0.9),
        "artwork-fade-4": RGBA(0.1098, 0.1098, 0.1176, 0.99),
        "canvas-card": RGBA(0.1098, 0.1098, 0.1176, 0.78),
        "canvas-card-hover": RGBA(0.1725, 0.1725, 0.1804, 0.92),
        "canvas-page": RGBA(0, 0, 0, 1),
        "cold-blue": RGBA(0.3922, 0.7098, 1, 1),
        "cold-tint": RGBA(0.0392, 0.5176, 1, 0.18),
        "color-background": RGBA(0, 0, 0, 1),
        "color-foreground": RGBA(0.9608, 0.9608, 0.9686, 1),
        "color-primary": RGBA(0.0392, 0.5176, 1, 1),
        "color-primary-on-dark": RGBA(0.3922, 0.7098, 1, 1),
        "danger-red": RGBA(1, 0.2706, 0.2275, 1),
        "fill-emphasis": RGBA(1, 1, 1, 0.21),
        "fill-muted": RGBA(1, 1, 1, 0.09),
        "fill-strong": RGBA(1, 1, 1, 0.14),
        "fill-subtle": RGBA(1, 1, 1, 0.055),
        "glass-edge": RGBA(1, 1, 1, 0.22),
        "hairline": RGBA(1, 1, 1, 0.1),
        "hairline-strong": RGBA(1, 1, 1, 0.16),
        "hot-red": RGBA(1, 0.4118, 0.3804, 1),
        "hot-tint": RGBA(1, 0.2706, 0.2275, 0.18),
        "hv-mode-clear-bg": RGBA(0.1569, 0.1569, 0.1765, 1),
        "hv-mode-primary": RGBA(0.9608, 0.9608, 0.9686, 1),
        "hv-mode-secondary": RGBA(0.7686, 0.7686, 0.8, 1),
        "hv-tint-blue-accent": RGBA(0.5216, 0.7294, 1, 1),
        "hv-tint-blue-bg": RGBA(0.1059, 0.1686, 0.251, 1),
        "hv-tint-graphite-accent": RGBA(0.7686, 0.7765, 0.8118, 1),
        "hv-tint-graphite-bg": RGBA(0.1608, 0.1647, 0.1882, 1),
        "hv-tint-lavender-accent": RGBA(0.7961, 0.698, 0.8902, 1),
        "hv-tint-lavender-bg": RGBA(0.1882, 0.149, 0.2314, 1),
        "hv-tint-sage-accent": RGBA(0.6784, 0.8118, 0.7373, 1),
        "hv-tint-sage-bg": RGBA(0.1373, 0.2, 0.1686, 1),
        "hv-tint-sand-accent": RGBA(0.8667, 0.7725, 0.6471, 1),
        "hv-tint-sand-bg": RGBA(0.2078, 0.1725, 0.1333, 1),
        "ink": RGBA(0.9608, 0.9608, 0.9686, 1),
        "ink-quaternary": RGBA(0.9216, 0.9216, 0.9608, 0.3),
        "ink-secondary": RGBA(0.7529, 0.7804, 0.8235, 1),
        "ink-tertiary": RGBA(0.702, 0.7333, 0.7843, 1),
        "light-on-tint": RGBA(1, 0.8392, 0.0392, 0.16),
        "offline-amber": RGBA(1, 0.8392, 0.0392, 1),
        "ok-green": RGBA(0.1882, 0.8196, 0.3451, 1),
        "ok-tint": RGBA(0.1882, 0.8196, 0.3451, 0.16),
        "state-water": RGBA(0.3922, 0.8235, 1, 1),
        "surface-elevated": RGBA(0.1725, 0.1725, 0.1804, 1),
        "surface-solid": RGBA(0.1098, 0.1098, 0.1176, 1),
        "tile-icon-off": RGBA(0.702, 0.7333, 0.7843, 1),
        "tile-on-bg": RGBA(0.949, 0.949, 0.9686, 1),
        "tile-on-primary": RGBA(0.1137, 0.1137, 0.1216, 1),
        "tile-on-secondary": RGBA(0.3098, 0.3333, 0.3765, 1),
        "tile-on-tertiary": RGBA(0.3529, 0.3804, 0.4235, 1),
        "tile-primary": RGBA(0.9608, 0.9608, 0.9686, 1),
        "tile-secondary": RGBA(0.7529, 0.7804, 0.8235, 1),
        "tile-tertiary": RGBA(0.702, 0.7333, 0.7843, 1),
        "widget-base": RGBA(0.1373, 0.149, 0.1765, 0.86),
        "widget-control": RGBA(0.2627, 0.2784, 0.3216, 0.96),
        "widget-fill": RGBA(0.1529, 0.1647, 0.1922, 0.94),
        "widget-icon-idle": RGBA(1, 1, 1, 0.07),
        "widget-icon-ink": RGBA(0.9216, 0.9216, 0.9608, 0.5),
    ]

    static let radiusCard: CGFloat = 22
    static let radiusInner: CGFloat = 11
    static let radiusSmall: CGFloat = 8

    static let durationFast: Double = 0.14
    static let duration: Double = 0.24
    static let durationSlow: Double = 0.38
    /// `--spring` del kiosk come curva di Bézier (x1, y1, x2, y2).
    static let springCurve: (Double, Double, Double, Double) = (0.32, 0.72, 0, 1)
}
