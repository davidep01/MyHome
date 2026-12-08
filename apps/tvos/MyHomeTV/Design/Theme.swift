import SwiftUI

/// Colori S.I.M.I. per l'appearance corrente, letti dai token generati da
/// `src/index.css` (`Tokens.generated.swift`): nessun hex scritto a mano.
struct Palette {
    let scheme: ColorScheme

    func token(_ name: String) -> Color {
        let table = scheme == .dark ? SIMITokens.dark : SIMITokens.light
        guard let value = table[name] ?? SIMITokens.light[name] else { return .primary }
        return Color(.sRGB, red: value.r, green: value.g, blue: value.b, opacity: value.a)
    }

    /// Le card del kiosk portano il colore come `var(--token)`.
    func css(_ value: String) -> Color {
        let name = value
            .replacingOccurrences(of: "var(--", with: "")
            .replacingOccurrences(of: ")", with: "")
            .trimmingCharacters(in: .whitespaces)
        return token(name)
    }

    var page: Color { token("canvas-page") }
    var card: Color { token("widget-base") }
    var cardActive: Color { token("widget-fill") }
    var control: Color { token("widget-control") }
    var ink: Color { token("ink") }
    var inkSecondary: Color { token("ink-secondary") }
    var inkTertiary: Color { token("ink-tertiary") }
    var hairline: Color { token("hairline") }
    var accent: Color { token("action-blue") }
    var danger: Color { token("danger-red") }
    var warn: Color { token("alert-orange") }
    var ok: Color { token("ok-green") }
    var iconIdle: Color { token("widget-icon-idle") }

    func severity(_ value: String) -> Color {
        switch value {
        case "danger": danger
        case "warn": warn
        default: accent
        }
    }
}

extension EnvironmentValues {
    var palette: Palette { Palette(scheme: colorScheme) }
}

/// Tipografia: SF Pro (sistema di tvOS), pesi 400/600 (il 300 è sconsigliato a distanza, HIG Typography) — il 500
/// non esiste. Le taglie seguono la scala tvOS dell'HIG (Typography → tvOS
/// built-in text styles: Body 29, Headline 38, Title 2 57, Title 1 76).
enum SIMIFont {
    static let clock = Font.system(size: 76, weight: .regular)
    static let title = Font.system(size: 57, weight: .semibold)
    static let headline = Font.system(size: 38, weight: .semibold)
    static let body = Font.system(size: 29, weight: .regular)
    static let bodyStrong = Font.system(size: 29, weight: .semibold)
    static let caption = Font.system(size: 23, weight: .regular)
    static let value = Font.system(size: 57, weight: .regular)
}

enum SIMIRadius {
    /// Il raggio card del kiosk (22pt) letto dai token.
    static let card = SIMITokens.radiusCard
    static let inner = SIMITokens.radiusInner
}

extension Animation {
    /// `--spring` del kiosk: cubic-bezier(0.32, 0.72, 0, 1).
    static var simi: Animation {
        let c = SIMITokens.springCurve
        return .timingCurve(c.0, c.1, c.2, c.3, duration: SIMITokens.duration)
    }
}

private struct TileAppearanceKey: EnvironmentKey {
    static let defaultValue = TileAppearanceModel(mode: "auto", tint: "blue")
}
extension EnvironmentValues {
    var tileAppearance: TileAppearanceModel {
        get { self[TileAppearanceKey.self] }
        set { self[TileAppearanceKey.self] = newValue }
    }
}
extension TileAppearanceModel {
    var renderingMode: TileRenderMode {
        switch mode {
        case "clear": .clear
        case "tinted": .tinted(TintID(rawValue: tint) ?? .blue)
        default: .fullColor
        }
    }
}
