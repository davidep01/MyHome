import SwiftUI

/// «In casa»: 3–5 righe dal kernel (`buildTvHomeInfo`), testo ≥ 29 pt
/// (HIG Typography → tvOS: Body 29 pt), riga alta ≥ 66 pt (area minima tvOS).
struct HomeInfoList: View {
    let items: [HomeInfo]
    var focus: FocusState<HomeFocus?>.Binding
    let select: (HomeInfo) -> Void
    @Environment(\.palette) private var palette

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if items.isEmpty {
                Text("Tutto tranquillo")
                    .font(SIMIFont.body)
                    .foregroundStyle(palette.inkSecondary)
                    .padding(.vertical, 18)
            }
            ForEach(items) { info in
                Button { select(info) } label: { HomeInfoRow(info: info) }
                    .buttonStyle(SIMIRowButtonStyle())
                    .focused(focus, equals: .info(info.key))
                    .accessibilityIdentifier("info-\(info.key)")
            }
        }
        .focusSection()
    }
}

private struct HomeInfoRow: View {
    let info: HomeInfo
    @Environment(AppModel.self) private var model
    @Environment(\.palette) private var palette

    private var tint: Color {
        if let accent = info.accentColor { return palette.css(accent) }
        return switch info.severity {
        case "danger": palette.danger
        case "warn": palette.warn
        case "info": palette.accent
        default: palette.iconIdle
        }
    }

    var body: some View {
        HStack(spacing: 18) {
            CardIcon(key: info.icon, active: info.active ?? (info.severity != "neutral"), color: tint, size: 30)
                .frame(width: 48, height: 48)
            // Una sola riga (66 pt): titolo forte, dettaglio secondario.
            Group {
                if let detail = info.detail {
                    Text("\(Text(info.title).font(SIMIFont.bodyStrong).foregroundStyle(palette.ink)) · \(Text(detail).foregroundStyle(palette.inkSecondary))")
                } else {
                    Text(info.title).font(SIMIFont.bodyStrong).foregroundStyle(palette.ink)
                }
            }
            .font(SIMIFont.body)
            .lineLimit(1)
            Spacer(minLength: 8)
            if let action = info.action {
                Text(action.label).font(SIMIFont.bodyStrong).foregroundStyle(palette.accent)
            }
            if model.failedEntityId != nil, info.entityIds.contains(model.failedEntityId ?? "") {
                Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(palette.danger)
            }
        }
        .padding(.horizontal, 20)
        .frame(minHeight: 66, maxHeight: 66)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: SIMIRadius.inner, style: .continuous).fill(palette.card))
    }
}

/// Riga a fuoco: anello d'accento e lieve sollevamento, come le card.
struct SIMIRowButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        Lift(configuration: configuration)
    }

    private struct Lift: View {
        let configuration: Configuration
        @Environment(\.isFocused) private var focused
        @Environment(\.palette) private var palette

        var body: some View {
            configuration.label
                .overlay(
                    RoundedRectangle(cornerRadius: SIMIRadius.inner, style: .continuous)
                        .strokeBorder(palette.accent, lineWidth: focused ? 4 : 0))
                .scaleEffect(configuration.isPressed ? 0.98 : focused ? 1.03 : 1)
                .shadow(color: .black.opacity(focused ? 0.22 : 0), radius: focused ? 16 : 0, y: focused ? 10 : 0)
                .animation(.simi, value: focused)
        }
    }
}

/// Dettaglio di una riga: i dispositivi coinvolti e, se c'è, l'azione proposta.
struct HomeInfoDetailView: View {
    let infoKey: String
    let open: (String) -> Void
    @Environment(AppModel.self) private var model
    @Environment(\.palette) private var palette
    @Environment(\.dismiss) private var dismiss

    private let columns = [GridItem(.adaptive(minimum: 420), spacing: 40)]

    var body: some View {
        let info = model.homeInfo.first { $0.key == infoKey }
        ScrollView {
            VStack(alignment: .leading, spacing: 40) {
                Text(info?.title ?? "In casa").font(SIMIFont.title).foregroundStyle(palette.ink)
                if let detail = info?.detail {
                    Text(detail).font(SIMIFont.body).foregroundStyle(palette.inkSecondary)
                }
                if let action = info?.action {
                    Button {
                        model.run(action)
                        dismiss()
                    } label: {
                        Label(action.label, systemImage: "checkmark.circle")
                            .font(SIMIFont.bodyStrong)
                    }
                    .accessibilityIdentifier("info-action")
                }
                LazyVGrid(columns: columns, spacing: 40) {
                    ForEach(info?.entityIds ?? [], id: \.self) { id in
                        if let card = model.card(for: id) {
                            Button {
                                if card.hasDirectAction { model.runPrimary(card) } else { open(id) }
                            } label: {
                                CardView(card: card, failed: model.failedEntityId == id).frame(height: 240)
                            }
                            .buttonStyle(SIMICardButtonStyle())
                        }
                    }
                }
                if info == nil {
                    Text("Non c'è più nulla da segnalare.").font(SIMIFont.body).foregroundStyle(palette.inkSecondary)
                }
            }
            .padding(.horizontal, 80)
            .padding(.vertical, 60)
        }
        .scrollClipDisabled()
        .background(palette.page.ignoresSafeArea())
    }
}
