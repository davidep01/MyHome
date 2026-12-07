import SwiftUI

/// Primo avvio: l'indirizzo del server S.I.M.I. (add-on o container in LAN).
struct SetupView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.palette) private var palette
    @State private var address = ""
    @State private var error: String?
    @State private var busy = false

    var body: some View {
        VStack(alignment: .leading, spacing: 36) {
            Text("S.I.M.I.").font(SIMIFont.title).foregroundStyle(palette.ink)
            Text("Collega l'Apple TV al server S.I.M.I. di casa. È lo stesso indirizzo che usa il tablet, ad esempio http://homeassistant.local:3001.")
                .font(SIMIFont.body)
                .foregroundStyle(palette.inkSecondary)
                .frame(maxWidth: 1200, alignment: .leading)
            TextField("http://homeassistant.local:3001", text: $address)
                .keyboardType(.URL)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .frame(maxWidth: 1000)
                .onSubmit(connect)
            HStack(spacing: 24) {
                Button(busy ? "Collegamento…" : "Collega", systemImage: "link", action: connect)
                    .disabled(busy || address.trimmingCharacters(in: .whitespaces).isEmpty)
                if busy { ProgressView() }
            }
            if let error {
                Label(error, systemImage: "exclamationmark.triangle")
                    .font(SIMIFont.body)
                    .foregroundStyle(palette.warn)
            }
        }
        .padding(80)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(palette.page.ignoresSafeArea())
    }

    private func connect() {
        guard !busy else { return }
        busy = true
        Task {
            error = await model.configure(serverText: address)
            busy = false
        }
    }
}

/// Solo con `MYHOME_AUTH_MODE=required`: il codice del tablet (ruolo kiosk).
struct LoginView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.palette) private var palette
    @State private var code = ""
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 36) {
            Text("Codice di accesso").font(SIMIFont.title).foregroundStyle(palette.ink)
            Text("Il server S.I.M.I. richiede l'accesso. Inserisci il codice del tablet (kiosk): l'Apple TV ottiene gli stessi permessi del tablet a muro, non quelli della regia.")
                .font(SIMIFont.body)
                .foregroundStyle(palette.inkSecondary)
                .frame(maxWidth: 1200, alignment: .leading)
            SecureField("Codice", text: $code)
                .frame(maxWidth: 800)
                .onSubmit(login)
            HStack(spacing: 24) {
                Button("Accedi", systemImage: "key", action: login)
                Button("Cambia server", systemImage: "server.rack") { model.forgetServer() }
            }
            if let error {
                Label(error, systemImage: "exclamationmark.triangle").font(SIMIFont.body).foregroundStyle(palette.warn)
            }
        }
        .padding(80)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(palette.page.ignoresSafeArea())
    }

    private func login() {
        Task { error = await model.login(code: code); code = "" }
    }
}

/// Impostazioni e diagnostica: ciò che serve per capire "perché non va" dal divano.
struct SettingsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.palette) private var palette
    @State private var name = ""
    @State private var confirmForget = false

    var body: some View {
        // NavigationStack dà al Form del pannello titolo e margini: senza, tvOS lo
        // scorre fino al primo campo a fuoco e taglia l'intestazione di sezione.
        NavigationStack {
            form.navigationTitle("Impostazioni")
        }
        .onAppear { name = model.settings.deviceName }
    }

    private var form: some View {
        Form {
            Section("Questo televisore") {
                TextField("Nome in regia", text: $name)
                    .onSubmit { model.rename(device: name) }
                LabeledContent("Identificativo", value: model.deviceId)
                LabeledContent("App", value: "\(DeviceInfo.appVersion) (\(DeviceInfo.appBuild))")
                LabeledContent("tvOS", value: "\(DeviceInfo.osVersion) · \(DeviceInfo.model)")
                LabeledContent("Firma valida fino al", value: signature)
            }
            Section("Server S.I.M.I.") {
                LabeledContent("Indirizzo", value: model.client?.base.absoluteString ?? "—")
                LabeledContent("Dati", value: transport)
                LabeledContent("Entità ricevute", value: "\(model.entities.count)")
                if let error = model.kernelError { LabeledContent("Kernel", value: error) }
                Button { model.reload() } label: { SettingsActionLabel(title: "Ricollega", systemImage: "arrow.clockwise") }
                // Niente role .destructive sulla riga: a fuoco diventerebbe rosa su bianco.
                // Il rosso resta nella conferma, dove tvOS lo disegna leggibile.
                Button { confirmForget = true } label: { SettingsActionLabel(title: "Cambia server", systemImage: "server.rack") }
                    .confirmationDialog("Scollegare questo televisore dal server?", isPresented: $confirmForget, titleVisibility: .visible) {
                        Button("Cambia server", role: .destructive) { model.forgetServer() }
                        Button("Annulla", role: .cancel) {}
                    } message: {
                        Text("L'app torna alla schermata di collegamento e andrà indicato di nuovo l'indirizzo.")
                    }
            }
        }
    }

    private var signature: String {
        guard let date = DeviceInfo.signatureExpiresAt else { return "non firmata (sviluppo)" }
        return date.formatted(.dateTime.day().month(.wide).hour().minute().locale(Locale(identifier: "it_IT")))
    }

    private var transport: String {
        switch model.transport {
        case .stream: "In diretta (stream)"
        case .poll: "Polling ogni 4 s (stream non disponibile)"
        case .connecting: "Connessione…"
        case .offline: "Non raggiungibile"
        }
    }
}

/// Etichetta delle azioni nel Form delle impostazioni. Su tvOS 27 un Button in un
/// Form dentro un pannello tiene il testo chiaro anche sulla piattaforma di fuoco
/// (bianca): verificato sul simulatore in tema scuro, bianco su bianco. A fuoco
/// usa quindi l'inchiostro della palette chiara, la stessa della piattaforma.
private struct SettingsActionLabel: View {
    let title: String
    let systemImage: String
    @Environment(\.isFocused) private var focused
    @Environment(\.palette) private var palette

    var body: some View {
        Label(title, systemImage: systemImage)
            .foregroundStyle(focused ? Palette(scheme: .light).ink : palette.ink)
    }
}

/// Stanza: le card dei dispositivi configurati in quell'area.
struct RoomDetailView: View {
    let roomKey: String
    let open: (String) -> Void
    @Environment(AppModel.self) private var model
    @Environment(\.palette) private var palette

    private let columns = [GridItem(.adaptive(minimum: 420), spacing: 40)]

    var body: some View {
        let room = model.home?.rooms.first { $0.key == roomKey }
        ScrollView {
            VStack(alignment: .leading, spacing: 40) {
                Text(room?.title ?? "Stanza").font(SIMIFont.title).foregroundStyle(palette.ink)
                LazyVGrid(columns: columns, spacing: 40) {
                    ForEach(room?.entityIds ?? [], id: \.self) { id in
                        if let card = model.card(for: id) {
                            Button {
                                if card.hasDirectAction { model.runPrimary(card) } else { open(id) }
                            } label: {
                                CardView(card: card, failed: model.failedEntityId == id).frame(height: 240)
                            }
                            .buttonStyle(SIMICardButtonStyle())
                            .contextMenu {
                                Button("Apri i controlli", systemImage: "slider.horizontal.3") { open(id) }
                            }
                        }
                    }
                }
            }
            .padding(60)
        }
        .scrollClipDisabled()
        .background(palette.page.ignoresSafeArea())
    }
}
