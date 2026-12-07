import XCTest

/// Prove col telecomando sulla home a sezioni (XCUIRemote: direzioni, Seleziona, Indietro).
///
/// Prerequisiti (non fanno parte dell'app): un backend S.I.M.I. di prova con HA
/// simulato, già salvato nell'app (`defaults write io.github.davidep01.simi.tv serverURL …`).
/// Le prove che pilotano gli scenari del mock leggono `SIMI_QA_MOCK` (es.
/// `http://127.0.0.1:8299`) e si saltano se manca. `SIMI_QA_SHOTS` = cartella
/// in cui copiare gli screenshot (oltre agli allegati del risultato).
@MainActor
final class HomeRemoteUITests: XCTestCase {
    private let remote = XCUIRemote.shared
    private var app: XCUIApplication!

    override func setUp() async throws {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launch()
        XCTAssertTrue(firstCamera.waitForExistence(timeout: 30), "la home non mostra le camere")
        try? await Task.sleep(for: .seconds(2))
    }

    // MARK: - Utilità

    /// La prima tile camera in ordine di lettura (l'ordine lo decide il kernel).
    private var firstCamera: XCUIElement {
        app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'camera-camera.'")).firstMatch
    }

    private var env: [String: String] { ProcessInfo.processInfo.environment }

    private func shot(_ name: String) {
        let screenshot = XCUIScreen.main.screenshot()
        let attachment = XCTAttachment(screenshot: screenshot)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        if let dir = env["SIMI_QA_SHOTS"] {
            try? screenshot.pngRepresentation.write(to: URL(fileURLWithPath: dir).appendingPathComponent("\(name).png"))
        }
    }

    @discardableResult
    private func scenario(_ body: [String: Any]) async throws -> Data {
        guard let base = env["SIMI_QA_MOCK"], let url = URL(string: base + "/__qa/scenario") else {
            throw XCTSkip("SIMI_QA_MOCK non impostato: scenario non pilotabile")
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        return try await URLSession.shared.data(for: request).0
    }

    private func qaState() async throws -> [String: Any] {
        guard let base = env["SIMI_QA_MOCK"], let url = URL(string: base + "/__qa/state") else { throw XCTSkip("SIMI_QA_MOCK non impostato") }
        let data = try await URLSession.shared.data(from: url).0
        return (try JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
    }

    private func focused(_ element: XCUIElement, timeout: TimeInterval = 5) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if element.exists, element.hasFocus { return true }
            RunLoop.current.run(until: Date().addingTimeInterval(0.2))
        }
        return false
    }

    /// Preme `direction` finché `element` non ha il focus (al massimo `steps` volte).
    @discardableResult
    private func move(_ direction: XCUIRemote.Button, to element: XCUIElement, steps: Int = 8) -> Bool {
        for _ in 0..<steps {
            if element.exists, element.hasFocus { return true }
            remote.press(direction)
            RunLoop.current.run(until: Date().addingTimeInterval(0.5))
        }
        return element.exists && element.hasFocus
    }

    private func waitLabel(_ element: XCUIElement, timeout: TimeInterval, _ match: (String) -> Bool) -> String {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if element.exists, match(element.label) { return element.label }
            RunLoop.current.run(until: Date().addingTimeInterval(0.5))
        }
        return element.exists ? element.label : "(assente)"
    }

    // MARK: - (a) camera a schermo intero e ritorno alla stessa tile

    func testAOpenCameraAndReturnToSameTile() throws {
        XCTAssertTrue(focused(firstCamera), "il focus iniziale deve stare sulla prima camera")
        let cortile = app.buttons["camera-camera.cortile"]
        let live = waitLabel(cortile, timeout: 25) { $0.contains("In diretta") }
        shot("01-home")
        XCTAssertTrue(live.contains("In diretta"), "la camera HLS dovrebbe essere in diretta: \(live)")

        let garage = app.buttons["camera-camera.garage"]
        XCTAssertTrue(move(.right, to: garage))
        RunLoop.current.run(until: Date().addingTimeInterval(1))
        shot("02-focus-camera")
        remote.press(.select)
        XCTAssertTrue(app.otherElements["camera-fullscreen"].waitForExistence(timeout: 10) || app.buttons["camera-audio"].waitForExistence(timeout: 5))
        RunLoop.current.run(until: Date().addingTimeInterval(8))
        shot("03-camera-schermo-intero")
        remote.press(.menu)
        XCTAssertTrue(focused(garage, timeout: 8), "Indietro deve riportare il focus sulla stessa tile")
        RunLoop.current.run(until: Date().addingTimeInterval(1))
        shot("04-ritorno-stessa-tile")
    }

    // MARK: - (b) il focus resta sulla tile durante un aggiornamento dei dati

    func testBFocusStaysDuringDataUpdate() async throws {
        let tile = app.buttons["now-playing-tile"]
        XCTAssertTrue(move(.down, to: tile), "«In riproduzione» raggiungibile con Giù")
        try await Task.sleep(for: .seconds(1))
        // La prima schermata resta ferma: l'intestazione (orologio, impostazioni) resta in vista.
        XCTAssertGreaterThan(app.buttons["settings"].frame.minY, 0, "la pagina non deve scorrere col focus su «In riproduzione»")
        // Cambiano i contenuti di due player: la home si ricompone (stream/poll + kernel ogni 2 s).
        try await scenario(["action": "change", "player": "music"])
        try await scenario(["action": "change", "player": "show"])
        try await scenario(["action": "idle", "player": "music", "state": "paused"])
        try await Task.sleep(for: .seconds(6))
        XCTAssertTrue(tile.hasFocus, "dopo l'aggiornamento il focus deve restare su «In riproduzione»")
        shot("05-in-riproduzione")
        // Anche su una tile video: il flusso e i badge cambiano, il focus no.
        let cortile = app.buttons["camera-camera.cortile"]
        remote.press(.up)
        try await Task.sleep(for: .milliseconds(600))
        XCTAssertTrue(move(.right, to: cortile, steps: 3) || move(.left, to: cortile, steps: 3), "camera raggiungibile")
        try await scenario(["action": "change", "player": "show"])
        try await Task.sleep(for: .seconds(5))
        XCTAssertTrue(cortile.hasFocus, "il focus resta sulla camera durante l'aggiornamento")
        try await scenario(["action": "reset"])
    }

    // MARK: - (c) una camera si perde, le altre continuano

    func testCCameraLossIsIsolated() async throws {
        try await scenario(["action": "reset"])
        let cortile = app.buttons["camera-camera.cortile"]
        let garage = app.buttons["camera-camera.garage"]
        let c0 = waitLabel(cortile, timeout: 60) { $0.contains("In diretta") }
        let g0 = waitLabel(garage, timeout: 60) { $0.contains("In diretta") }
        shot("06a-prima-della-perdita")
        XCTAssertTrue(c0.contains("In diretta"), c0)
        XCTAssertTrue(g0.contains("In diretta"), g0)
        try await scenario(["action": "camera", "id": "cortile", "state": "lost"])
        let lost = waitLabel(cortile, timeout: 40) { !$0.contains("In diretta") }
        shot("06b-camera-persa")
        XCTAssertFalse(lost.contains("In diretta"), "la camera persa non può restare «In diretta»: \(lost)")
        XCTAssertTrue(lost.contains("Istantanea") || lost.contains("Non disponibile") || lost.contains("Connessione"), lost)
        XCTAssertTrue(garage.label.contains("In diretta"), "le altre camere continuano: \(garage.label)")
        // Camera senza flusso (fuori vista a destra): portandoci il focus mostra «Istantanea hh:mm».
        let fixed = app.buttons["camera-camera.sala_fissa"]
        if fixed.exists, move(.right, to: fixed) {
            let label = waitLabel(fixed, timeout: 15) { $0.contains("Istantanea") }
            shot("06c-camera-solo-istantanee")
            XCTAssertTrue(label.contains("Istantanea"), "camera senza flusso = Istantanea: \(label)")
        }
        try await scenario(["action": "camera", "id": "cortile", "state": "live"])
    }

    // MARK: - (d) cambio rapido di contenuto con due player e copertina assente

    func testDRapidContentChangeMatchesPlayer() async throws {
        let tile = app.buttons["now-playing-tile"]
        XCTAssertTrue(move(.down, to: tile))
        remote.press(.select)
        let target = app.buttons["player-media_player.tv_salotto"]
        XCTAssertTrue(target.waitForExistence(timeout: 10), "con due player il dettaglio offre la scelta")
        move(.down, to: target, steps: 3)
        XCTAssertTrue(move(.right, to: target, steps: 4), "player raggiungibile nel selettore")
        remote.press(.select)
        try await Task.sleep(for: .seconds(2))
        shot("07-dettaglio-player")

        try await scenario(["action": "art-missing", "value": true])
        try await scenario(["action": "rapid", "player": "show", "count": 4, "intervalMs": 250])
        try await Task.sleep(for: .seconds(5))
        let state = try await qaState()
        let index = ((state["players"] as? [String: Any])?["show"] as? Int) ?? 0
        let episodes = ["Pilot", "La svolta", "Il ritorno", "Resa dei conti"]
        let title = app.staticTexts["detail-title"]
        XCTAssertEqual(title.label, episodes[index % episodes.count], "titolo del contenuto ATTUALE")
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", "TV Salotto")).firstMatch.exists, "dispositivo corretto")
        XCTAssertTrue(app.images["artwork-placeholder"].exists || app.otherElements["artwork-placeholder"].exists,
                      "copertina assente: segnaposto, mai l'immagine del contenuto precedente")
        XCTAssertFalse(app.images["artwork-image"].exists, "nessuna immagine vecchia")
        shot("08-cambio-rapido-segnaposto")

        try await scenario(["action": "art-missing", "value": false])
        try await scenario(["action": "change", "player": "show"])
        XCTAssertTrue(app.images["artwork-image"].waitForExistence(timeout: 10), "la nuova copertina arriva")
        shot("09-dettaglio-copertina")
        remote.press(.menu)
        XCTAssertTrue(focused(tile, timeout: 8), "uscendo dal dettaglio il focus torna su «In riproduzione»")
        try await scenario(["action": "reset"])
    }

    // MARK: - (e) cambio rapido sulla tile della home, non solo nel dettaglio

    func testERapidContentChangeOnHomeTile() async throws {
        try await scenario(["action": "reset"])
        let tile = app.buttons["now-playing-tile"]
        XCTAssertTrue(move(.down, to: tile))
        // Si sceglie la serie: da qui la tile mostra quel player.
        remote.press(.select)
        let target = app.buttons["player-media_player.tv_salotto"]
        XCTAssertTrue(target.waitForExistence(timeout: 10))
        move(.down, to: target, steps: 3)
        XCTAssertTrue(move(.right, to: target, steps: 4))
        remote.press(.select)
        try await Task.sleep(for: .seconds(1))
        remote.press(.menu)
        XCTAssertTrue(focused(tile, timeout: 8))

        try await scenario(["action": "art-missing", "value": true])
        try await scenario(["action": "rapid", "player": "show", "count": 4, "intervalMs": 250])
        try await Task.sleep(for: .seconds(5))
        let state = try await qaState()
        let index = ((state["players"] as? [String: Any])?["show"] as? Int) ?? 0
        let episodes = ["Pilot", "La svolta", "Il ritorno", "Resa dei conti"]
        let label = tile.label
        XCTAssertTrue(label.hasPrefix(episodes[index % episodes.count] + ","), "titolo attuale sulla tile: \(label)")
        XCTAssertTrue(label.contains("TV Salotto"), "dispositivo sulla tile: \(label)")
        XCTAssertEqual(tile.value as? String, "Senza copertina", "nessuna immagine del contenuto precedente")
        shot("10-tile-cambio-rapido")

        try await scenario(["action": "art-missing", "value": false])
        try await scenario(["action": "change", "player": "show"])
        let deadline = Date().addingTimeInterval(10)
        while (tile.value as? String) != "Copertina", Date() < deadline { try await Task.sleep(for: .milliseconds(300)) }
        XCTAssertEqual(tile.value as? String, "Copertina", "la nuova copertina arriva sulla tile")
        shot("11-tile-copertina")
        try await scenario(["action": "reset"])
    }
}
