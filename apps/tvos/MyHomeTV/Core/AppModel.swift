import AVFoundation
import Foundation
import Observation

/// Stato dell'app Apple TV. Fa ciò che sul kiosk fanno `connectHAStream`,
/// `useEntityStore`, `useComposedHome` e la flotta: ma le REGOLE restano nel
/// kernel TypeScript condiviso (`KernelBridge`).
@MainActor
@Observable
final class AppModel {
    enum Phase: Equatable {
        case setup
        case connecting
        case needsLogin
        case ready
    }

    /// Da dove arrivano gli stati: stream SSE (normale), polling (fallback), niente.
    enum Transport: String {
        case connecting, stream, poll, offline
    }

    private(set) var phase: Phase = .setup
    private(set) var transport: Transport = .connecting {
        // La regia deve vedere subito come riceviamo i dati, non al prossimo giro di 60 s.
        didSet {
            guard transport != oldValue, transport == .stream || transport == .poll else { return }
            Task { await sendHeartbeat() }
        }
    }
    /// Il backend raggiunge Home Assistant? (evento `status` dello stream)
    private(set) var haConnected = true {
        didSet {
            guard haConnected != oldValue else { return }
            haDownSince = haConnected ? nil : Date()
        }
    }
    /// Da quando Home Assistant non risponde (il server S.I.M.I. sì).
    private(set) var haDownSince: Date?
    private(set) var entities: [String: HAEntity] = [:]
    private(set) var home: KernelHomeOutput?
    private(set) var kernelError: String?
    private(set) var offlineSince: Date?
    var doorbell: DoorbellRing?
    /// Entità il cui comando è appena fallito (scossa della card) e messaggio da mostrare.
    private(set) var failedEntityId: String?
    private(set) var actionError: String?

    let settings = LocalSettings()
    private(set) var client: BackendClient?

    /// Il kernel serve anche alle viste camera/copertina (stesse regole del kiosk).
    private(set) var kernel: KernelBridge?
    /// Player scelto nel selettore «In riproduzione»; nil = regola del kernel.
    private(set) var selectedPlayerId: String?
    private var lastCommandedPlayerId: String?
    private var layout: JSONValue?
    private var registry: JSONValue?
    private var usage: JSONValue = .object([:])
    private var lastInteractionAt: Double = 0
    private var lastEventId: String?
    private var composeScheduled = false
    private var tasks: [Task<Void, Never>] = []
    private var handledCommands: [String] = []
    private let speech = AVSpeechSynthesizer()
    private let decoder = JSONDecoder()

    init() {
        do { kernel = try KernelBridge() } catch { kernelError = error.localizedDescription }
        usage = (try? decoder.decode(JSONValue.self, from: Data(settings.usageJSON.utf8))) ?? .object([:])
        if let url = settings.serverURL {
            client = BackendClient(base: url)
            start()
        }
    }

    func groupMembers(_ id: String) -> [String] {
        let key = id.replacingOccurrences(of: "group:", with: "")
        return layout?["groups"]?.array?.first(where: { $0["id"]?.string == key })?["entityIds"]?.array?.compactMap(\.string) ?? []
    }
    var guestModeEntityId: String? { layout?["kiosk"]?["guestModeEntityId"]?.string }
    var guestMode: Bool { kernel?.guestMode(entityId: guestModeEntityId, entity: guestModeEntityId.flatMap { entities[$0] }) ?? false }
    var deviceId: String { settings.deviceId }
    var doorbells: [JSONValue] { layout?["doorbells"]?.array ?? [] }
    var dashboardName: String? { layout?["dashboardName"]?.string }
    var configuredCameras: [String] { home?.cameras ?? [] }
    var cameraTiles: [TvCameraTile] { guestMode ? [] : home?.cameraTiles ?? [] }
    var nowPlaying: NowPlayingSet? { home?.nowPlaying }
    var homeInfo: [HomeInfo] { home?.homeInfo ?? [] }

    func cameraTile(for entityId: String) -> TvCameraTile? {
        cameraTiles.first { $0.entityId == entityId } ?? kernel?.describeCamera(entityId, entities: entities)
    }

    /// Scelta dal selettore: la tile mostra questo player finché resta attivo.
    func selectPlayer(_ playerId: String) {
        selectedPlayerId = playerId
        compose()
    }

    // MARK: - Configurazione

    /// Salva l'indirizzo del server dopo averlo provato davvero. Restituisce l'errore da mostrare.
    func configure(serverText: String) async -> String? {
        guard let url = BackendClient.normalizeServer(serverText) else { return BackendError.invalidServer.localizedDescription }
        let candidate = BackendClient(base: url)
        do {
            _ = try await candidate.authStatus()
        } catch {
            return "Nessun server S.I.M.I. risponde su \(url.absoluteString)."
        }
        stop()
        settings.serverURL = url
        client = candidate
        kernel?.reset()
        lastEventId = nil
        entities = [:]
        home = nil
        start()
        return nil
    }

    func login(code: String) async -> String? {
        guard let client else { return BackendError.invalidServer.localizedDescription }
        do {
            try await client.login(code: code.trimmingCharacters(in: .whitespacesAndNewlines))
        } catch {
            return error.localizedDescription
        }
        start()
        return nil
    }

    func forgetServer() {
        stop()
        settings.serverURL = nil
        client = nil
        entities = [:]
        home = nil
        phase = .setup
    }

    func rename(device name: String) {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        settings.deviceName = String(trimmed.prefix(60))
        Task { await sendHeartbeat() }
    }

    // MARK: - Ciclo di vita

    func start() {
        stop()
        phase = .connecting
        tasks.append(Task { [weak self] in await self?.bootstrap() })
    }

    func stop() {
        tasks.forEach { $0.cancel() }
        tasks.removeAll()
    }

    /// Comando "Ricarica" dalla regia: stessa casa, memoria del kernel azzerata.
    func reload() {
        kernel?.reset()
        lastEventId = nil
        start()
    }

    private func bootstrap() async {
        guard let client else { phase = .setup; return }
        do {
            let status = try await client.authStatus()
            if !status.authenticated { phase = .needsLogin; return }
            layout = try await client.homeLayout()
        } catch BackendError.unauthorized {
            phase = .needsLogin
            return
        } catch {
            // Server momentaneamente giù: si riprova senza chiedere di nuovo l'indirizzo.
            transport = .offline
            if offlineSince == nil { offlineSince = Date() }
            phase = .ready
            try? await Task.sleep(for: .seconds(5))
            if !Task.isCancelled { start() }
            return
        }
        registry = try? await client.registry()
        phase = .ready
        tasks.append(Task { [weak self] in await self?.runStream() })
        tasks.append(Task { [weak self] in await self?.runHousekeeping() })
        scheduleCompose()
    }

    // MARK: - Stream stati

    private func runStream() async {
        var failures = 0
        while !Task.isCancelled {
            guard let client else { return }
            transport = entities.isEmpty ? .connecting : transport
            let received = await consume(client: client)
            if Task.isCancelled { return }
            failures = received ? 1 : failures + 1
            // Fallback: polling ogni 4s (come `connectHAProxy` del kiosk) finché non si ritenta lo stream.
            let window = min(30.0, pow(2.0, Double(failures)))
            let deadline = Date().addingTimeInterval(window)
            repeat {
                await pollOnce(client: client)
                try? await Task.sleep(for: .seconds(4))
            } while Date() < deadline && !Task.isCancelled
        }
    }

    /// Una sessione SSE. true = ha ricevuto almeno un evento (la connessione funzionava).
    private func consume(client: BackendClient) async -> Bool {
        var request = client.request("/api/ha/stream")
        request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        request.timeoutInterval = 60 // il backend manda un ping ogni 20s
        if let lastEventId { request.setValue(lastEventId, forHTTPHeaderField: "Last-Event-ID") }
        // Fine o errore di rete: il chiamante passa al polling e ritenta.
        let count = await Self.readEvents(request: request) { [weak self] event, lastId in
            await self?.handle(event, lastEventId: lastId)
        }
        return count > 0
    }

    /// Lettura dei byte fuori dal main actor: solo gli eventi completi ci tornano.
    /// Restituisce quanti eventi ha consegnato prima che la connessione finisse.
    nonisolated private static func readEvents(
        request: URLRequest,
        onEvent: @escaping @Sendable (SSEEvent, String?) async -> Void
    ) async -> Int {
        let session = BackendClient.makeSession(timeout: 60)
        defer { session.invalidateAndCancel() }
        var count = 0
        do {
            let (bytes, response) = try await session.bytes(for: request)
            guard (response as? HTTPURLResponse)?.statusCode == 200 else { return 0 }
            var splitter = SSELineSplitter()
            var parser = SSEParser()
            for try await byte in bytes {
                guard let line = splitter.feed(byte), let event = parser.feed(line: line) else { continue }
                count += 1
                await onEvent(event, parser.lastEventId)
            }
        } catch {
            return count
        }
        return count
    }

    /// Stati arrivati dal ripiego REST. `/api/ha/states` è un proxy diretto verso HA:
    /// se risponde, HA è raggiungibile e l'avviso «non raggiungibile» deve sparire.
    func applyPolledStates(_ states: [JSONValue]) {
        replaceAll(states)
        transport = .poll
        offlineSince = nil
        haConnected = true
    }

    private func pollOnce(client: BackendClient) async {
        do {
            applyPolledStates(try await client.states())
        } catch {
            transport = .offline
            if offlineSince == nil { offlineSince = Date() }
        }
    }

    private struct StreamPayload: Decodable {
        let type: String
        let entities: [JSONValue]?
        let changed: [JSONValue]?
        let removed: [String]?
        let connected: Bool?
        let doorbellId: String?
        let commandId: String?
        let target: String?
        let command: String?
        let value: JSONValue?
    }

    func handle(_ event: SSEEvent, lastEventId id: String?) {
        if let id { lastEventId = id }
        switch event.event {
        case "ready":
            transport = .stream
            offlineSince = nil
        case "config":
            Task { await reloadLayout() }
        case "states":
            guard let payload = try? decoder.decode(StreamPayload.self, from: Data(event.data.utf8)) else { return }
            apply(payload)
        default:
            break
        }
    }

    private func apply(_ payload: StreamPayload) {
        switch payload.type {
        case "snapshot":
            replaceAll(payload.entities ?? [])
            transport = .stream
            haConnected = true
            offlineSince = nil
        case "delta":
            for raw in payload.changed ?? [] {
                let entity = HAEntity(raw: raw)
                if !entity.id.isEmpty { entities[entity.id] = entity }
            }
            for id in payload.removed ?? [] { entities[id] = nil }
            haConnected = true
            scheduleCompose()
        case "status":
            haConnected = payload.connected ?? true
            scheduleCompose()
        case "error":
            // Modalità poll: il backend non raggiunge HA.
            haConnected = false
            scheduleCompose()
        case "config":
            // Ping senza contenuto: la config è cambiata, si ricarica subito il layout.
            Task { await reloadLayout() }
        case "doorbell-test":
            if let id = payload.doorbellId { showDoorbellTest(id) }
        case "kiosk-command":
            if let commandId = payload.commandId, let command = payload.command,
               payload.target == "all" || payload.target == deviceId {
                Task { await execute(command: command, commandId: commandId, value: payload.value) }
            }
        default:
            break
        }
    }

    private func replaceAll(_ list: [JSONValue]) {
        var next: [String: HAEntity] = [:]
        for raw in list {
            let entity = HAEntity(raw: raw)
            if !entity.id.isEmpty { next[entity.id] = entity }
        }
        entities = next
        scheduleCompose()
    }

    // MARK: - Composizione (kernel condiviso)

    /// I delta si accumulano 50ms e producono UN calcolo, come il coalescing del kiosk.
    private func scheduleCompose() {
        guard !composeScheduled else { return }
        composeScheduled = true
        Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(50))
            self?.composeScheduled = false
            self?.compose()
        }
    }

    private func compose() {
        guard let kernel else { return }
        let raw = entities.mapValues(\.raw)
        let now = Date().timeIntervalSince1970 * 1000
        do {
            let input = KernelHomeInput(
                entities: raw,
                homeView: layout?["homeView"], groups: layout?["groups"], deviceId: deviceId, guestMode: guestMode,
                deviceOverrides: layout?["deviceOverrides"],
                hiddenEntities: layout?["hiddenEntities"]?.array?.compactMap(\.string) ?? [],
                doorbells: layout?["doorbells"],
                registry: registry,
                usage: usage,
                lastInteractionAt: lastInteractionAt,
                selectedPlayerId: selectedPlayerId,
                lastCommandedPlayerId: lastCommandedPlayerId,
                nowMs: now,
                connected: transport != .offline && haConnected
            )
            let next = try kernel.composeHome(input)
            if next != home { home = next }
            let rings = try kernel.detectDoorbellRings(KernelDoorbellInput(doorbells: layout?["doorbells"], entities: raw, nowMs: now))
            if let first = rings.first, doorbell == nil { announce(first) }
            kernelError = nil
        } catch {
            kernelError = error.localizedDescription
        }
    }

    /// Ricarica il layout della casa (poll ogni 60 s e ping `config` dello stream).
    /// Le richieste sono in fila: un ping che arriva durante un ricaricamento ne chiede un
    /// altro DOPO, così una risposta vecchia non può mai arrivare per ultima e sovrascrivere la nuova.
    func reloadLayout() async {
        if layoutReloading { layoutReloadAgain = true; return }
        layoutReloading = true
        defer { layoutReloading = false }
        repeat {
            layoutReloadAgain = false
            let fetch = layoutFetcher ?? { [client] in
                guard let client else { throw BackendError.invalidServer }
                return try await client.homeLayout()
            }
            if let next = try? await fetch(), next != layout {
                layout = next
                scheduleCompose()
            }
        } while layoutReloadAgain
    }

    /// Solo per i test: sostituisce `client.homeLayout()`.
    var layoutFetcher: (() async throws -> JSONValue)?
    private var layoutReloading = false
    private var layoutReloadAgain = false
    /// Ultimo layout applicato (letto dai test).
    var currentLayout: JSONValue? { layout }

    /// Scadenze che maturano col tempo (card che si palesano, riordino a home ferma),
    /// heartbeat della flotta, config e registry aggiornati.
    private func runHousekeeping() async {
        var seconds = 0
        while !Task.isCancelled {
            if seconds % 60 == 0 {
                await sendHeartbeat()
                if seconds > 0 { await reloadLayout() }
            }
            if seconds > 0, seconds % 600 == 0, let client, let next = try? await client.registry() {
                registry = next
            }
            compose()
            try? await Task.sleep(for: .seconds(2))
            seconds += 2
        }
    }

    // MARK: - Azioni (ottimistiche, con rollback)

    func card(for entityId: String) -> TvCard? {
        guard let kernel else { return nil }
        if guestMode, let entity = entities[entityId], kernel.isPersonal(entity) { return nil }
        let override = layout?["deviceOverrides"]?[entityId]
        return try? kernel.describeCard(entity: entities[entityId], entityId: entityId, override: override)
    }

    /// Stato HA tradotto in italiano (`stateLabel` del kiosk).
    func stateLabel(_ state: String) -> String { kernel?.stateLabel(state) ?? state }

    func noteInteraction(_ entityId: String) {
        let now = Date().timeIntervalSince1970 * 1000
        lastInteractionAt = now
        guard let kernel,
              let json = try? kernel.recordUsage(settings.usageJSON, entityId: entityId, nowMs: now) else { return }
        settings.usageJSON = json
        usage = (try? decoder.decode(JSONValue.self, from: Data(json.utf8))) ?? usage
    }

    /// Tasto Select su una card con azione diretta (luci, prese, scene…).
    func runPrimary(_ card: TvCard) {
        // Il Select singolo non invia mai un'azione a pressione prolungata (cancello, serratura).
        guard let primary = card.primary, !primary.hold else { return }
        let optimistic = Self.predict(entities[card.entityId], service: primary.service)
        Task { await perform(domain: primary.domain, service: primary.service, entityId: card.entityId, optimistic: optimistic) }
    }

    /// Stato previsto per i servizi on/off: la UI cambia subito.
    static func predict(_ entity: HAEntity?, service: String) -> HAEntity? {
        guard let entity else { return nil }
        switch service {
        case "toggle": return entity.with(state: entity.state == "on" ? "off" : "on")
        case "turn_on": return entity.domain == "scene" || entity.domain == "script" ? nil : entity.with(state: "on")
        case "turn_off": return entity.with(state: "off")
        default: return nil
        }
    }

    func perform(
        domain: String,
        service: String,
        entityId: String,
        data: [String: JSONValue] = [:],
        optimistic: HAEntity? = nil
    ) async {
        guard let client else { return }
        noteInteraction(entityId)
        if domain == "media_player" { lastCommandedPlayerId = entityId }
        let previous = entities[entityId]
        if let optimistic {
            entities[entityId] = optimistic
            scheduleCompose()
        }
        var body = data
        body["entity_id"] = .string(entityId)
        do {
            try await client.callService(domain: domain, service: service, data: body, operation: UUID().uuidString)
        } catch {
            // Rollback solo se nel frattempo HA non ha già mandato lo stato vero.
            if let optimistic, entities[entityId] == optimistic { entities[entityId] = previous }
            scheduleCompose()
            failedEntityId = entityId
            actionError = error.localizedDescription
            try? await Task.sleep(for: .seconds(2.5))
            if failedEntityId == entityId { failedEntityId = nil; actionError = nil }
        }
    }

    /// Azione di un suggerimento (chip dell'header): l'utente l'ha scelta, si esegue.
    func run(_ action: InsightAction) {
        guard let client else { return }
        // Ottimismo anche qui («Spegni tutte»): la UI cambia subito, rollback se HA rifiuta.
        var previous: [String: HAEntity] = [:]
        for id in action.entityIds {
            guard let entity = entities[id], let predicted = Self.predict(entity, service: action.service) else { continue }
            previous[id] = entity
            entities[id] = predicted
        }
        if !previous.isEmpty { scheduleCompose() }
        Task {
            do {
                try await client.callService(
                    domain: action.domain, service: action.service,
                    data: ["entity_id": .array(action.entityIds.map(JSONValue.string))],
                    operation: UUID().uuidString)
            } catch {
                for (id, entity) in previous where entities[id] == Self.predict(entity, service: action.service) {
                    entities[id] = entity
                }
                scheduleCompose()
                actionError = error.localizedDescription
                failedEntityId = action.entityIds.first
                try? await Task.sleep(for: .seconds(2.5))
                if failedEntityId == action.entityIds.first { failedEntityId = nil; actionError = nil }
            }
        }
    }

    // MARK: - Campanello

    private func announce(_ ring: DoorbellRing) {
        doorbell = ring
        speak(guestMode ? "Qualcuno alla porta" : "Suonano alla porta: \(ring.name)")
    }

    private func showDoorbellTest(_ id: String) {
        guard let bell = doorbells.first(where: { $0["id"]?.string == id }) else { return }
        announce(DoorbellRing(
            id: id,
            name: bell["name"]?.string ?? "Campanello",
            entityId: bell["entityId"]?.string ?? "",
            cameraEntityId: bell["cameraEntityId"]?.string))
    }

    // MARK: - Flotta (Sistema → Tablet a muro)

    private func sendHeartbeat() async {
        guard let client else { return }
        var payload: [String: JSONValue] = [
            "deviceId": .string(deviceId),
            "name": .string(settings.deviceName),
            "platform": .string("tvos"),
            "appVersion": .string(DeviceInfo.appVersion),
            "appBuild": .string(DeviceInfo.appBuild),
            "osVersion": .string("tvOS \(DeviceInfo.osVersion)"),
            "model": .string(DeviceInfo.model),
            "screenOn": .bool(true),
            "page": .string("home"),
        ]
        // Durante il collegamento non si sa ancora: meglio tacere che dire "polling".
        switch transport {
        case .stream: payload["connection"] = .string("stream")
        case .poll: payload["connection"] = .string("poll")
        case .connecting, .offline: break
        }
        if let expiry = DeviceInfo.signatureExpiresAt {
            payload["signatureExpiresAt"] = .string(expiry.formatted(.iso8601))
        }
        if let signed = DeviceInfo.signedAt {
            payload["signedAt"] = .string(signed.formatted(.iso8601))
        }
        try? await client.heartbeat(payload)
    }

    /// Comandi dalla regia. Sull'Apple TV esistono solo ciò che tvOS consente
    /// a un'app: ricaricare, parlare, provare l'audio. Il resto risponde "unsupported".
    private func execute(command: String, commandId: String, value: JSONValue?) async {
        guard !handledCommands.contains(commandId) else { return }
        handledCommands = Array((handledCommands + [commandId]).suffix(20))
        var ok = true
        var reason: String?
        switch command {
        case "reload":
            await ack(commandId: commandId, command: command, ok: true, status: "accepted")
            reload()
            return
        case "say":
            if let text = value?.string, !text.isEmpty { speak(String(text.prefix(300))) } else { ok = false; reason = "invalid" }
        case "audioTest":
            speak("Prova audio di S.I.M.I.")
        default:
            ok = false
            reason = "unsupported"
        }
        await ack(commandId: commandId, command: command, ok: ok, status: nil, reason: reason)
    }

    private func ack(commandId: String, command: String, ok: Bool, status: String?, reason: String? = nil) async {
        var payload: [String: JSONValue] = [
            "deviceId": .string(deviceId), "commandId": .string(commandId),
            "command": .string(command), "ok": .bool(ok),
        ]
        if let status { payload["status"] = .string(status) }
        if let reason { payload["reason"] = .string(reason) }
        try? await client?.commandAck(payload)
    }

    private func speak(_ text: String) {
        let utterance = AVSpeechUtterance(string: text)
        utterance.voice = AVSpeechSynthesisVoice(language: "it-IT")
        speech.speak(utterance)
    }
}
