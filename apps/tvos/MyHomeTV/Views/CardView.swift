import SwiftUI

/// La card a due zone del kiosk — `[icona | valore]` sopra, `nome + stato`
/// sotto — su vetro neutro identico per ogni famiglia: il colore vive solo
/// nell'icona e nella riga di stato. Testi e colori arrivano dal kernel.
struct CardView: View {
    let card: TvCard
    var size: String = "M"
    var reason: String?
    var failed = false

    @Environment(\.palette) private var palette

    @Environment(\.tileAppearance) private var appearance
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    private var fullColor: Bool { appearance.renderingMode == .fullColor }
    private var primary: Color { fullColor ? (card.isActive ? palette.token("tile-on-primary") : palette.ink) : palette.token("hv-mode-primary") }
    private var secondary: Color { fullColor ? (card.isActive ? palette.token("tile-on-secondary") : palette.inkSecondary) : palette.token("hv-mode-secondary") }
    private var surface: Color {
        switch appearance.renderingMode {
        case .fullColor: card.isActive ? palette.token("tile-on-bg") : palette.card
        case .clear: palette.token("hv-mode-clear-bg").opacity(reduceTransparency ? 1 : 0.85)
        case .tinted(let tint): palette.token("hv-tint-\(tint.rawValue)-bg")
        }
    }
    private var accent: Color {
        switch appearance.renderingMode {
        case .fullColor: palette.css(card.accentColor)
        case .clear: primary
        case .tinted(let tint): palette.token("hv-tint-\(tint.rawValue)-accent")
        }
    }
    private var large: Bool { size == "L" || size == "XL" }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top) {
                CardIcon(
                    key: card.icon,
                    active: card.isActive,
                    color: card.isActive ? accent : secondary,
                    size: large ? 56 : 44)
                    .frame(width: large ? 96 : 76, height: large ? 96 : 76)
                    .background(Circle().fill(card.isActive ? accent.opacity(0.14) : palette.control))
                Spacer(minLength: 16)
                if let value = card.value {
                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        Text(value).font(large ? SIMIFont.value : SIMIFont.headline)
                        if let unit = card.unit { Text(unit).font(SIMIFont.caption).foregroundStyle(secondary) }
                    }
                    .foregroundStyle(primary)
                    .monospacedDigit()
                }
            }
            Spacer(minLength: 12)
            if let progress = card.percent, card.isActive, card.value == nil {
                ProgressBar(fraction: progress / 100, color: accent)
                    .padding(.bottom, 14)
            }
            Text(card.title)
                .font(SIMIFont.bodyStrong)
                .foregroundStyle(primary)
                .lineLimit(2)
            if let unavailable = card.availabilityText {
                // Non solo opacità: icona + testo dicono che il problema è il dispositivo.
                Label(unavailable, systemImage: "wifi.exclamationmark")
                    .font(SIMIFont.caption)
                    .foregroundStyle(fullColor ? palette.warn : accent)
                    .lineLimit(1)
            } else {
                Text(card.state)
                    .font(SIMIFont.caption)
                    .foregroundStyle(card.stateAccent == true ? accent : secondary)
                    .lineLimit(1)
            }
            if let reason, large {
                Text(reason)
                    .font(SIMIFont.caption)
                    .foregroundStyle(secondary)
                    .padding(.top, 4)
            }
        }
        .padding(28)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(
            RoundedRectangle(cornerRadius: SIMIRadius.card, style: .continuous)
                .fill(surface))
        .overlay(
            RoundedRectangle(cornerRadius: SIMIRadius.card, style: .continuous)
                .strokeBorder(failed ? palette.danger : palette.hairline, lineWidth: failed ? 3 : 1))
        .opacity(card.isUnavailable ? 0.7 : 1)
        .modifier(Shake(active: failed))
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(card.title), \(card.availabilityText ?? card.state)")
        .accessibilityHint(card.primary?.hold == true ? "\(card.actionLabel ?? "Azione"), tieni premuto nel dettaglio" : "")
    }
}

/// Barra di livello (luminosità, velocità…): solo scaleX, come la barra del kiosk.
struct ProgressBar: View {
    let fraction: Double
    let color: Color
    @Environment(\.palette) private var palette

    var body: some View {
        Capsule()
            .fill(palette.control)
            .frame(height: 6)
            .overlay(alignment: .leading) {
                Capsule().fill(color)
                    .scaleEffect(x: max(0, min(1, fraction)), y: 1, anchor: .leading)
            }
    }
}

/// Scossa sul rollback di un comando fallito (`widget-anim-errorShake` del kiosk).
struct Shake: ViewModifier {
    let active: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content.phaseAnimator([0.0, -14, 14, -8, 8, 0], trigger: active) { view, offset in
            view.offset(x: active && !reduceMotion ? offset : 0)
        } animation: { _ in .linear(duration: 0.06) }
    }
}

/// Stile di focus delle card: a riposo nessuna ombra (canone S.I.M.I.); col
/// focus la card si solleva come chiede l'HIG di tvOS (Focus and selection →
/// tvOS: "elevation to the foreground, illumination, and animation").
struct SIMICardButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        Lift(configuration: configuration)
    }

    private struct Lift: View {
        let configuration: Configuration
        @Environment(\.isFocused) private var focused
        @Environment(\.palette) private var palette
        @Environment(\.accessibilityReduceMotion) private var reduceMotion

        var body: some View {
            configuration.label
                .overlay(
                    RoundedRectangle(cornerRadius: SIMIRadius.card, style: .continuous)
                        .strokeBorder(palette.accent, lineWidth: focused ? 4 : 0))
                // Il sollevamento cresce al massimo di 24 pt per lato: una card larga quanto
                // lo schermo al 6% uscirebbe dai margini sicuri (HIG Layout, 80 pt ai lati).
                .visualEffect { [focused, pressed = configuration.isPressed] content, proxy in
                    let lift = min(0.06, 48 / max(proxy.size.width, 1))
                    return content.scaleEffect(reduceMotion ? 1 : pressed ? 0.97 : focused ? 1 + lift : 1)
                }
                // Un solo livello: l'ombra la proietta la card, non ogni testo e icona al suo interno.
                .compositingGroup()
                .shadow(color: .black.opacity(focused ? 0.28 : 0), radius: focused ? 24 : 0, y: focused ? 16 : 0)
                .animation(reduceMotion ? nil : .simi, value: focused)
                .animation(reduceMotion ? nil : .simi, value: configuration.isPressed)
        }
    }
}
