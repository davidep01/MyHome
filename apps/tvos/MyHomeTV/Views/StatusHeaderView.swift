import SwiftUI

/// Intestazione compatta: ora e data come lo StatusHeader del kiosk, stato
/// della connessione, impostazioni. Avvisi e suggerimenti stanno in «In casa».
struct StatusHeaderView: View {
    let openSettings: () -> Void
    var focus: FocusState<HomeFocus?>.Binding
    @Environment(AppModel.self) private var model
    @Environment(\.palette) private var palette

    private static let dateFormat = Date.FormatStyle()
        .weekday(.wide).day().month(.wide)
        .locale(Locale(identifier: "it_IT"))

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 32) {
            TimelineView(.everyMinute) { context in
                HStack(alignment: .firstTextBaseline, spacing: 24) {
                    Text(context.date, format: .dateTime.hour().minute().locale(Locale(identifier: "it_IT")))
                        .font(SIMIFont.title)
                        .monospacedDigit()
                        .foregroundStyle(palette.ink)
                    Text(context.date.formatted(Self.dateFormat).capitalized(with: Locale(identifier: "it_IT")))
                        .font(SIMIFont.body)
                        .foregroundStyle(palette.inkSecondary)
                }
            }
            Spacer()
            ConnectionPill()
            if !model.guestMode {
            Button(action: openSettings) {
                Label("Impostazioni", systemImage: "gearshape")
                    .labelStyle(.iconOnly)
            }
            .focused(focus, equals: .settings)
            .accessibilityLabel("Impostazioni")
            .accessibilityIdentifier("settings")
            }
        }
        .focusSection()
    }
}

private struct ConnectionPill: View {
    @Environment(AppModel.self) private var model
    @Environment(\.palette) private var palette

    var body: some View {
        let (text, color, symbol): (String, Color, String) = switch model.transport {
        // «In diretta» è riservato alle camere: qui si parla del collegamento.
        case .stream: model.haConnected ? ("Connesso", palette.ok, "checkmark.circle") : ("Home Assistant non risponde", palette.warn, "exclamationmark.triangle")
        case .poll: model.haConnected ? ("Connesso · ogni 4 s", palette.warn, "arrow.triangle.2.circlepath") : ("Home Assistant non risponde", palette.warn, "exclamationmark.triangle")
        case .connecting: ("Riconnessione…", palette.inkSecondary, "arrow.triangle.2.circlepath")
        case .offline: ("Non connesso", palette.danger, "wifi.slash")
        }
        Label(text, systemImage: symbol)
            .font(SIMIFont.body)
            .foregroundStyle(color)
            .accessibilityLabel("Stato della connessione: \(text)")
    }
}

/// Le pill hanno la stessa grammatica di focus delle card, con forma a capsula.
struct SIMIChipButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        Lift(configuration: configuration)
    }

    private struct Lift: View {
        let configuration: Configuration
        @Environment(\.isFocused) private var focused
        @Environment(\.palette) private var palette

        var body: some View {
            configuration.label
                .overlay(Capsule().strokeBorder(palette.accent, lineWidth: focused ? 4 : 0))
                .scaleEffect(configuration.isPressed ? 0.97 : focused ? 1.08 : 1)
                .animation(.simi, value: focused)
        }
    }
}
