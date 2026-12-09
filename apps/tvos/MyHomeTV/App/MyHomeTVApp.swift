import SwiftUI

@main
struct MyHomeTVApp: App {
    @State private var model = AppModel()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                .preferredColorScheme(Self.forcedAppearance)
        }
    }

    /// Solo per le prove (build Debug): Xcode non sa cambiare l'aspetto di una
    /// Apple TV simulata, quindi `SIMI_APPEARANCE=light|dark` lo forza all'avvio.
    /// In Release vale sempre l'aspetto di sistema.
    private static var forcedAppearance: ColorScheme? {
        #if DEBUG
        switch ProcessInfo.processInfo.environment["SIMI_APPEARANCE"] {
        case "light": .light
        case "dark": .dark
        default: nil
        }
        #else
        nil
        #endif
    }
}

struct RootView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.palette) private var palette

    var body: some View {
        @Bindable var model = model
        ZStack {
            switch model.phase {
            case .setup:
                SetupView()
            case .needsLogin:
                LoginView()
            case .connecting:
                ProgressView("Collegamento in corso…")
                    .font(SIMIFont.body)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(palette.page.ignoresSafeArea())
            case .ready:
                HomeViewShell()
                ConnectionOverlay()
            }
        }
        .animation(.simi, value: model.phase)
        .fullScreenCover(item: $model.doorbell) { ring in
            DoorbellOverlay(ring: ring)
        }
        .onChange(of: scenePhase) { _, phase in
            // Al ritorno dallo screensaver o dalla Home di tvOS si riparte sempre da dati freschi:
            // una connessione sospesa può restare marcata `.stream`. `start()` ferma i task precedenti.
            if phase == .active, model.phase == .ready { model.start() }
        }
    }
}
