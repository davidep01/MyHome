import SwiftUI

/// HA-down (`ConnectionOverlay` del kiosk): velo, icona, "Riprova adesso", grace di 2 s.
struct ConnectionOverlay: View {
    @Environment(AppModel.self) private var model
    @Environment(\.palette) private var palette
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    enum Down { case server, homeAssistant }

    /// Dopo 2 s di grace: server giù oppure server su ma HA irraggiungibile.
    private func downKind(at date: Date) -> Down? {
        if let since = model.offlineSince, model.transport == .offline, date.timeIntervalSince(since) >= 2 { return .server }
        if let since = model.haDownSince, model.transport != .offline, date.timeIntervalSince(since) >= 2 { return .homeAssistant }
        return nil
    }

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            if let down = downKind(at: context.date) {
                ZStack {
                    palette.page.opacity(0.92).ignoresSafeArea()
                    VStack(spacing: 28) {
                        Image(systemName: "wifi.slash")
                            .font(.system(size: 96, weight: .light))
                            .foregroundStyle(palette.warn)
                            .symbolEffect(.pulse, options: .repeat(.continuous), isActive: !reduceMotion)
                        Text(down == .server ? "Server S.I.M.I. non raggiungibile" : "Home Assistant non raggiungibile")
                            .font(SIMIFont.title)
                            .foregroundStyle(palette.ink)
                        Text(down == .server
                             ? "Riprovo da solo. Controlla che il server di casa sia acceso e nella stessa rete."
                             : "Riprovo da solo. Il server risponde, ma Home Assistant no: controlla che sia acceso.")
                            .font(SIMIFont.body)
                            .foregroundStyle(palette.inkSecondary)
                            .multilineTextAlignment(.center)
                            .frame(maxWidth: 1000)
                        Button("Riprova adesso", systemImage: "arrow.clockwise") { model.start() }
                    }
                }
                .transition(.opacity)
            }
        }
    }
}

/// Campanello (`DoorbellAlert`): a tutto schermo, video della porta, chiusura
/// automatica dopo 60 s. Back chiude, come ogni schermata di tvOS.
struct DoorbellOverlay: View {
    let ring: DoorbellRing
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ZStack(alignment: .bottomLeading) {
            Color.black.ignoresSafeArea()
            if let camera = ring.cameraEntityId {
                CameraLiveView(entityId: camera).ignoresSafeArea()
            } else {
                Image(systemName: "bell.and.waves.left.and.right")
                    .font(.system(size: 160, weight: .light))
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            VStack(alignment: .leading, spacing: 12) {
                Text("Suonano alla porta").font(SIMIFont.title)
                Text(model.guestMode ? "Qualcuno alla porta" : ring.name).font(SIMIFont.body).opacity(0.8)
                Button("Chiudi", systemImage: "xmark") { dismiss() }
                    .padding(.top, 16)
            }
            .foregroundStyle(.white)
            .padding(80)
        }
        .task {
            try? await Task.sleep(for: .seconds(60))
            dismiss()
        }
    }
}
