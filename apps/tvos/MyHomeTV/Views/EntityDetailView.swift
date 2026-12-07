import SwiftUI

/// Pannello contestuale del kiosk (`ContextualPanel` / `GenericDetail`) per il
/// telecomando: la card in alto, i controlli del dominio sotto. I servizi sono
/// gli stessi della allowlist del backend per il ruolo kiosk.
struct EntityDetailView: View {
    let entityId: String
    @Environment(AppModel.self) private var model
    @Environment(\.palette) private var palette

    private var entity: HAEntity? { model.entities[entityId] }

    var body: some View {
        VStack(alignment: .leading, spacing: 48) {
            if let card = model.card(for: entityId) {
                CardView(card: card, size: "L", failed: model.failedEntityId == entityId)
                    .frame(width: 720, height: 300)
            }
            if entityId.hasPrefix("group:") {
                GroupEntityControls(entityId: entityId)
            } else if let card = model.card(for: entityId), card.interaction == "momentary-hold", let primary = card.primary, !card.isUnavailable {
                // Cancello a impulso: mai un toggle, sempre pressione prolungata.
                HoldButton(title: card.actionLabel ?? "Apri", systemImage: "lock.open", requiresConfirmation: model.guestMode) {
                    Task { await model.perform(domain: primary.domain, service: primary.service, entityId: entityId) }
                }
            } else if let entity {
                DomainControls(entity: entity)
            } else {
                Text("Dispositivo non disponibile in Home Assistant.")
                    .font(SIMIFont.body)
                    .foregroundStyle(palette.inkSecondary)
            }
            if let error = model.actionError, model.failedEntityId == entityId {
                Label(error, systemImage: "exclamationmark.triangle")
                    .font(SIMIFont.caption)
                    .foregroundStyle(palette.danger)
            }
        }
        .padding(60)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct DomainControls: View {
    let entity: HAEntity
    @Environment(AppModel.self) private var model
    @Environment(\.palette) private var palette

    private var on: Bool { entity.state == "on" }

    var body: some View {
        VStack(alignment: .leading, spacing: 32) {
            switch entity.domain {
            case "light":
                HStack(spacing: 32) {
                    toggleButton
                    if let brightness = entity.attribute("brightness")?.number, on {
                        Stepper2(label: "Luminosità", value: "\(Int((brightness / 255 * 100).rounded()))%") {
                            step(light: -10)
                        } plus: { step(light: 10) }
                    }
                }
            case "switch", "input_boolean", "automation":
                toggleButton
            case "siren":
                // Come sul kiosk, la sirena richiede la pressione prolungata.
                HoldButton(title: on ? "Spegni" : "Attiva", systemImage: "light.beacon.max") {
                    call(on ? "turn_off" : "turn_on", state: on ? "off" : "on")
                }
            case "fan":
                HStack(spacing: 32) {
                    toggleButton
                    if on, let percent = entity.attribute("percentage")?.number {
                        Stepper2(label: "Velocità", value: "\(Int(percent))%") {
                            set("set_percentage", ["percentage": .number(max(0, percent - 10))], patch: ["percentage": .number(max(0, percent - 10))])
                        } plus: { set("set_percentage", ["percentage": .number(min(100, percent + 10))], patch: ["percentage": .number(min(100, percent + 10))]) }
                    }
                }
            case "humidifier":
                HStack(spacing: 32) {
                    toggleButton
                    if let target = entity.attribute("humidity")?.number {
                        Stepper2(label: "Umidità", value: "\(Int(target))%") {
                            set("set_humidity", ["humidity": .number(max(0, target - 5))], patch: ["humidity": .number(target - 5)])
                        } plus: { set("set_humidity", ["humidity": .number(min(100, target + 5))], patch: ["humidity": .number(target + 5)]) }
                    }
                }
            case "climate":
                ClimateControls(entity: entity)
            case "water_heater":
                if let target = entity.attribute("temperature")?.number {
                    Stepper2(label: "Temperatura", value: formatTemperature(target)) {
                        set("set_temperature", ["temperature": .number(target - 1)], patch: ["temperature": .number(target - 1)])
                    } plus: { set("set_temperature", ["temperature": .number(target + 1)], patch: ["temperature": .number(target + 1)]) }
                }
            case "cover":
                HStack(spacing: 24) {
                    HoldButton(title: "Apri", systemImage: "chevron.up", requiresConfirmation: model.guestMode) { call("open_cover", state: "opening") }
                    Button("Ferma", systemImage: "stop.fill") { call("stop_cover") }
                    HoldButton(title: "Chiudi", systemImage: "chevron.down", requiresConfirmation: model.guestMode) { call("close_cover", state: "closing") }
                }
            case "valve":
                HStack(spacing: 24) {
                    HoldButton(title: "Apri", systemImage: "drop") { call("open_valve", state: "opening") }
                    HoldButton(title: "Chiudi", systemImage: "drop.halffull") { call("close_valve", state: "closing") }
                }
            case "lock":
                HStack(spacing: 24) {
                    // Mai un tap per una serratura: sul kiosk è un hold di 900ms, qui pure.
                    HoldButton(title: "Sblocca", systemImage: "lock.open", requiresConfirmation: model.guestMode) { call("unlock", state: "unlocking") }
                    HoldButton(title: "Blocca", systemImage: "lock", requiresConfirmation: model.guestMode) { call("lock", state: "locking") }
                }
            case "media_player":
                MediaControls(entity: entity)
            case "vacuum":
                HStack(spacing: 24) {
                    Button("Avvia", systemImage: "play.fill") { call("start", state: "cleaning") }
                    Button("Pausa", systemImage: "pause.fill") { call("pause", state: "paused") }
                    Button("Torna alla base", systemImage: "house") { call("return_to_base", state: "returning") }
                }
            case "lawn_mower":
                HStack(spacing: 24) {
                    Button("Avvia", systemImage: "play.fill") { call("start_mowing", state: "mowing") }
                    Button("Pausa", systemImage: "pause.fill") { call("pause", state: "paused") }
                    Button("Torna alla base", systemImage: "house") { call("dock", state: "returning") }
                }
            case "scene", "script":
                Button("Esegui", systemImage: "play.fill") { call("turn_on") }
            case "button", "input_button":
                Button("Premi", systemImage: "hand.tap") { call("press") }
            case "alarm_control_panel":
                // L'inserimento richiede spesso un codice: resta sul tablet a muro.
                Text("Inserimento e disinserimento dell'allarme si fanno dal tablet o da Home Assistant.")
                    .font(SIMIFont.body)
                    .foregroundStyle(palette.inkSecondary)
            case "camera":
                CameraLiveView(entityId: entity.id)
                    .frame(width: 1280, height: 720)
            default:
                Text("Solo lettura: questo dispositivo non ha comandi dal televisore.")
                    .font(SIMIFont.body)
                    .foregroundStyle(palette.inkSecondary)
            }
        }
    }

    private var toggleButton: some View {
        Button(on ? "Spegni" : "Accendi", systemImage: "power") {
            Task {
                await model.perform(domain: entity.domain, service: on ? "turn_off" : "turn_on", entityId: entity.id,
                                    optimistic: entity.with(state: on ? "off" : "on"))
            }
        }
        .disabled(entity.state == "unavailable")
    }

    private func call(_ service: String, state: String? = nil) {
        Task {
            await model.perform(domain: entity.domain, service: service, entityId: entity.id,
                                optimistic: state.map { entity.with(state: $0) })
        }
    }

    private func set(_ service: String, _ data: [String: JSONValue], patch: [String: JSONValue] = [:]) {
        Task {
            await model.perform(domain: entity.domain, service: service, entityId: entity.id, data: data,
                                optimistic: patch.isEmpty ? nil : entity.with(attributes: patch))
        }
    }

    private func step(light delta: Double) {
        let current = (entity.attribute("brightness")?.number ?? 0) / 255 * 100
        let next = max(1, min(100, (current + delta).rounded()))
        set("turn_on", ["brightness_pct": .number(next)], patch: ["brightness": .number((next / 100 * 255).rounded())])
    }
}

private struct ClimateControls: View {
    let entity: HAEntity
    @Environment(AppModel.self) private var model

    var body: some View {
        VStack(alignment: .leading, spacing: 32) {
            if let target = entity.attribute("temperature")?.number {
                let step = entity.attribute("target_temp_step")?.number ?? 0.5
                Stepper2(label: "Temperatura", value: formatTemperature(target)) {
                    set(target - step)
                } plus: { set(target + step) }
            }
            if let modes = entity.attribute("hvac_modes")?.array?.compactMap(\.string), !modes.isEmpty {
                HStack(spacing: 20) {
                    ForEach(modes, id: \.self) { mode in
                        Button(model.stateLabel(mode)) {
                            Task {
                                await model.perform(domain: "climate", service: "set_hvac_mode", entityId: entity.id,
                                                    data: ["hvac_mode": .string(mode)], optimistic: entity.with(state: mode))
                            }
                        }
                        .buttonStyle(.bordered)
                        .tint(mode == entity.state ? .accentColor : nil)
                    }
                }
            }
        }
    }

    private func set(_ value: Double) {
        Task {
            await model.perform(domain: "climate", service: "set_temperature", entityId: entity.id,
                                data: ["temperature": .number(value)], optimistic: entity.with(attributes: ["temperature": .number(value)]))
        }
    }
}

private struct MediaControls: View {
    let entity: HAEntity
    @Environment(AppModel.self) private var model

    var body: some View {
        let playing = entity.state == "playing"
        VStack(alignment: .leading, spacing: 32) {
            HStack(spacing: 24) {
                Button("Precedente", systemImage: "backward.fill") { call("media_previous_track") }
                    .labelStyle(.iconOnly)
                Button(playing ? "Pausa" : "Riproduci", systemImage: playing ? "pause.fill" : "play.fill") {
                    call("media_play_pause", state: playing ? "paused" : "playing")
                }
                Button("Successivo", systemImage: "forward.fill") { call("media_next_track") }
                    .labelStyle(.iconOnly)
            }
            if let volume = entity.attribute("volume_level")?.number {
                Stepper2(label: "Volume", value: "\(Int((volume * 100).rounded()))%") {
                    setVolume(volume - 0.05)
                } plus: { setVolume(volume + 0.05) }
            }
        }
    }

    private func call(_ service: String, state: String? = nil) {
        Task {
            await model.perform(domain: "media_player", service: service, entityId: entity.id,
                                optimistic: state.map { entity.with(state: $0) })
        }
    }

    private func setVolume(_ value: Double) {
        let level = max(0, min(1, (value * 100).rounded() / 100))
        Task {
            await model.perform(domain: "media_player", service: "volume_set", entityId: entity.id,
                                data: ["volume_level": .number(level)], optimistic: entity.with(attributes: ["volume_level": .number(level)]))
        }
    }
}

/// − valore + : il gesto più naturale col telecomando (niente slider da trascinare).
struct Stepper2: View {
    let label: String
    let value: String
    let minus: () -> Void
    let plus: () -> Void
    @Environment(\.palette) private var palette

    init(label: String, value: String, minus: @escaping () -> Void, plus: @escaping () -> Void) {
        self.label = label
        self.value = value
        self.minus = minus
        self.plus = plus
    }

    var body: some View {
        HStack(spacing: 24) {
            Button("Diminuisci \(label.lowercased())", systemImage: "minus", action: minus).labelStyle(.iconOnly)
            VStack(spacing: 4) {
                Text(label).font(SIMIFont.caption).foregroundStyle(palette.inkSecondary)
                Text(value).font(SIMIFont.headline).monospacedDigit().foregroundStyle(palette.ink)
            }
            .frame(minWidth: 220)
            .accessibilityElement(children: .combine)
            Button("Aumenta \(label.lowercased())", systemImage: "plus", action: plus).labelStyle(.iconOnly)
        }
    }
}

/// Pressione prolungata di 0,9 s col tasto Select, con l'anello che si riempie:
/// l'equivalente dell'hold-to-unlock del kiosk (serrature, aperture, valvole).
struct HoldButton: View {
    let title: String
    let systemImage: String
    var duration: Double = 0.9
    var requiresConfirmation = false
    let action: () -> Void

    @State private var confirming = false
    @State private var pressing = false
    @FocusState private var focused: Bool
    @Environment(\.palette) private var palette

    var body: some View {
        HStack(spacing: 16) {
            ZStack {
                Circle().stroke(palette.control, lineWidth: 6)
                Circle()
                    .trim(from: 0, to: pressing ? 1 : 0)
                    .stroke(palette.accent, style: StrokeStyle(lineWidth: 6, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .animation(pressing ? .linear(duration: duration) : .simi, value: pressing)
                Image(systemName: systemImage).font(.system(size: 28, weight: .semibold))
            }
            .frame(width: 64, height: 64)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(SIMIFont.bodyStrong)
                Text("Tieni premuto").font(SIMIFont.caption).foregroundStyle(palette.inkSecondary)
            }
        }
        .padding(.horizontal, 32)
        .padding(.vertical, 20)
        .foregroundStyle(focused ? palette.token("on-accent") : palette.ink)
        .background(Capsule().fill(focused ? palette.accent : palette.card))
        .scaleEffect(focused ? 1.06 : 1)
        .animation(.simi, value: focused)
        .focusable()
        .focused($focused)
        .onLongPressGesture(minimumDuration: duration) {
            pressing = false
            activate()
        } onPressingChanged: { pressing = $0 }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(title), tieni premuto")
        .accessibilityAddTraits(.isButton)
        .accessibilityAction { activate() }
        .confirmationDialog("Confermi questa azione?", isPresented: $confirming) {
            Button(title, role: .destructive, action: action)
            Button("Annulla", role: .cancel) {}
        }
    }

    private func activate() {
        if requiresConfirmation { confirming = true } else { action() }
    }
}

func formatTemperature(_ value: Double) -> String {
    value.formatted(.number.precision(.fractionLength(0...1)).locale(Locale(identifier: "it_IT"))) + "°"
}

private struct GroupEntityControls: View {
    let entityId: String
    @Environment(AppModel.self) private var model
    @State private var selected: String?
    var body: some View {
        VStack(alignment: .leading, spacing: 24) {
            ForEach(model.groupMembers(entityId), id: \.self) { id in
                if let card = model.card(for: id) {
                    Button("\(card.title) · \(card.state)") {
                        if card.hasDirectAction { model.runPrimary(card) } else { selected = id }
                    }
                }
            }
            if let selected, let entity = model.entities[selected] { DomainControls(entity: entity) }
        }
    }
}
