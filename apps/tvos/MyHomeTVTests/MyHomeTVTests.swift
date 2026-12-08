import Foundation
import Testing
import UIKit
@testable import SIMI

@Suite("SSE")
struct SSETests {
    private func events(_ text: String) -> [SSEEvent] {
        var splitter = SSELineSplitter()
        var parser = SSEParser()
        var out: [SSEEvent] = []
        for byte in Array(text.utf8) {
            if let line = splitter.feed(byte), let event = parser.feed(line: line) { out.append(event) }
        }
        return out
    }

    @Test func parsesEventsSeparatedByBlankLines() {
        let out = events("event: ready\ndata: ok\n\nevent: states\nid: 7\ndata: {\"type\":\"delta\"}\n\n")
        #expect(out == [
            SSEEvent(event: "ready", data: "ok", id: nil),
            SSEEvent(event: "states", data: "{\"type\":\"delta\"}", id: "7"),
        ])
    }

    @Test func handlesCRLFAndComments() {
        let out = events(": keepalive\r\nevent: ping\r\ndata: \r\n\r\nevent: states\r\ndata: a\r\ndata: b\r\n\r\n")
        #expect(out.map(\.data) == ["", "a\nb"])
    }

    @Test func remembersLastEventIdForResume() {
        var parser = SSEParser()
        _ = parser.feed(line: "id: 41")
        _ = parser.feed(line: "data: x")
        _ = parser.feed(line: "")
        #expect(parser.lastEventId == "41")
    }
}

@Suite("Server e firma")
struct ConfigTests {
    @Test func normalizesWhatPeopleType() {
        #expect(BackendClient.normalizeServer("192.168.1.10:3001")?.absoluteString == "http://192.168.1.10:3001")
        #expect(BackendClient.normalizeServer(" http://homeassistant.local:3001/kiosk ")?.absoluteString == "http://homeassistant.local:3001")
        #expect(BackendClient.normalizeServer("ftp://casa") == nil)
        #expect(BackendClient.normalizeServer("http://user:pw@casa") == nil)
        #expect(BackendClient.normalizeServer("") == nil)
    }

    @Test func readsExpiryFromProvisioningProfile() throws {
        let plist = """
        <?xml version="1.0" encoding="UTF-8"?>
        <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
        <plist version="1.0"><dict><key>CreationDate</key><date>2026-12-05T10:00:00Z</date><key>ExpirationDate</key><date>2026-12-12T10:00:00Z</date></dict></plist>
        """
        // Busta CMS simulata: byte binari prima e dopo il plist.
        var data = Data([0x30, 0x82, 0x01, 0x00, 0x06, 0x09])
        data.append(Data(plist.utf8))
        data.append(Data([0xA0, 0x82, 0x00]))
        let expiry = try #require(ProvisioningProfile.expirationDate(from: data))
        #expect(expiry == ISO8601DateFormatter().date(from: "2026-12-12T10:00:00Z"))
        #expect(ProvisioningProfile.dates(from: data)?.createdAt == ISO8601DateFormatter().date(from: "2026-12-05T10:00:00Z"))
        #expect(ProvisioningProfile.expirationDate(from: Data([1, 2, 3])) == nil)
    }
}

@Suite("Kernel condiviso")
@MainActor
struct KernelTests {
    private func entity(_ id: String, _ state: String, _ attributes: [String: JSONValue] = [:]) -> JSONValue {
        .object([
            "entity_id": .string(id), "state": .string(state), "attributes": .object(attributes),
            "last_changed": .string(""), "last_updated": .string(""),
        ])
    }

    @Test func composesTheSameHomeAsTheKiosk() throws {
        let kernel = try KernelBridge()
        kernel.reset()
        let out = try kernel.composeHome(KernelHomeInput(
            entities: [
                "light.salotto": entity("light.salotto", "on", ["friendly_name": .string("Luce salotto"), "brightness": .number(255)]),
                "switch.forno": entity("switch.forno", "off", ["friendly_name": .string("Forno")]),
                "light.cantina": entity("light.cantina", "off"),
            ],
            deviceOverrides: .object(["light.salotto": .object(["enabled": .bool(true)]), "switch.forno": .object(["enabled": .bool(true)])]),
            hiddenEntities: [],
            doorbells: nil,
            registry: nil,
            usage: .object([:]),
            lastInteractionAt: 0,
            nowMs: 1_796_457_600_000,
            connected: true))
        #expect(out.apiVersion == KernelBridge.apiVersion)
        #expect(out.hero.compactMap(\.entityId) == ["light.salotto", "switch.forno"])
        #expect(out.layout.lines == [[0], [1]])
        let card = try #require(out.hero.first?.card)
        #expect(card.title == "Luce salotto")
        #expect(card.state == "Accesa · 100%")
        #expect(card.primary == TvCard.Primary(domain: "light", service: "toggle", hold: false))
    }

    @Test func translatesStatesInItalian() throws {
        let kernel = try KernelBridge()
        #expect(kernel.stateLabel("docked") == "In base")
    }

    @Test func learnsUsage() throws {
        let kernel = try KernelBridge()
        let json = try kernel.recordUsage("{}", entityId: "light.salotto", nowMs: 1_796_457_600_000)
        #expect(json.contains("light.salotto"))
    }
}

@Suite("Ottimismo")
struct OptimisticTests {
    @Test @MainActor func predictsToggleButNotScenes() {
        let light = HAEntity(raw: .object(["entity_id": .string("light.a"), "state": .string("on")]))
        #expect(AppModel.predict(light, service: "toggle")?.state == "off")
        let scene = HAEntity(raw: .object(["entity_id": .string("scene.sera"), "state": .string("2026-12-05")]))
        #expect(AppModel.predict(scene, service: "turn_on") == nil)
    }
}

@Suite("Camere e copertina via kernel")
@MainActor
struct MediaKernelTests {
    @Test func liveOnlyAfterAdvanceAndStillIsSnapshot() throws {
        let kernel = try KernelBridge(bundle: Bundle(for: AppModel.self))
        var state = kernel.cameraFeedReduce(.paused, event: ["type": .string("start"), "now": .number(0)])
        #expect(state.kind == "connecting")
        #expect(kernel.cameraBadge(state, snapshotAt: nil).live == false)
        state = kernel.cameraFeedReduce(state, event: ["type": .string("advance"), "transport": .string("hls"), "now": .number(500)])
        #expect(kernel.cameraBadge(state, snapshotAt: nil) == CameraBadge(label: "In diretta", live: true, tone: "live", detail: nil))
        // 10 s senza avanzamento: non è più diretta.
        state = kernel.cameraFeedReduce(state, event: ["type": .string("tick"), "now": .number(11_000)])
        #expect(state.kind == "lost")
        #expect(kernel.cameraBadge(state, snapshotAt: 1_000).label.hasPrefix("Istantanea "))
    }

    @Test func lateArtworkOfPreviousContentIsDiscarded() throws {
        let kernel = try KernelBridge(bundle: Bundle(for: AppModel.self))
        var state = kernel.artworkReduce(.initial, event: ["type": .string("content"), "contentKey": .string("a"), "sources": .array([.string("/a.jpg")]), "now": .number(0)])
        #expect(kernel.artworkPendingUrl(state) == "/a.jpg")
        state = kernel.artworkReduce(state, event: ["type": .string("content"), "contentKey": .string("b"), "sources": .array([]), "now": .number(1)])
        state = kernel.artworkReduce(state, event: ["type": .string("loaded"), "contentKey": .string("a"), "url": .string("/a.jpg")])
        #expect(state.contentKey == "b")
        #expect(state.shownUrl == nil)
    }

    @Test func snapshotHeaderAcceptsIsoAndMilliseconds() {
        #expect(CameraSession.parseInstant("1796646224458") == 1_796_646_224_458)
        #expect(CameraSession.parseInstant("2026-12-07T12:23:44.510Z") == 1_796_646_224_510)
    }
}


@Suite("HomeView v2")
@MainActor
struct HomeViewTests {
    @Test func decodesSectionsAppearanceAndGuestPrivacy() throws {
        let kernel = try KernelBridge()
        let light: JSONValue = .object(["entity_id": .string("light.sala"), "state": .string("on"), "attributes": .object([:])])
        let person: JSONValue = .object(["entity_id": .string("person.residente"), "state": .string("home"), "attributes": .object([:])])
        let view: JSONValue = .object([
            "favorites": .array([.object(["id": .string("light.sala"), "size": .string("L")]), .object(["id": .string("person.residente"), "size": .string("S")])]),
            "faces": .array([.object(["id": .string("clock"), "kind": .string("clock")]), .object(["id": .string("photos"), "kind": .string("photos")])]),
            "appearance": .string("tinted"), "tint": .string("lavender"),
        ])
        let result = try kernel.composeHome(KernelHomeInput(entities: ["light.sala": light, "person.residente": person], homeView: view, guestMode: true,
            deviceOverrides: nil, hiddenEntities: [], doorbells: nil, registry: nil, usage: .object([:]), lastInteractionAt: 0,
            nowMs: 1_796_457_600_000, connected: true))
        #expect(result.apiVersion == 2)
        #expect(result.sections?.first?.items.count == 1)
        #expect(result.sections?.first?.items.first?.rowSpan == 2)
        #expect(result.appearance?.renderingMode == .tinted(.lavender))
    }

    @Test func doorbellRingUsesSnapshotCapabilityEvenOutsideDashboard() throws {
        let kernel = try KernelBridge()
        let camera = HAEntity(raw: .object(["entity_id": .string("camera.porta_live_view"), "state": .string("idle"), "attributes": .object([:])]))
        let tile = try #require(kernel.describeCamera(camera.id, entities: [camera.id: camera]))
        #expect(tile.liveCapable == false)
        #expect(tile.previewEntityId == "camera.porta_snapshot")
    }

    @Test func guestStateAndPersonalPresenceUseSharedRules() throws {
        let kernel = try KernelBridge()
        let guest = HAEntity(raw: .object(["entity_id": .string("input_boolean.ospiti"), "state": .string("on"), "attributes": .object([:])]))
        let presence = HAEntity(raw: .object(["entity_id": .string("binary_sensor.sala"), "state": .string("on"), "attributes": .object(["device_class": .string("occupancy")])]))
        #expect(kernel.guestMode(entityId: guest.id, entity: guest))
        #expect(kernel.isPersonal(presence))
    }
}

@Suite("Salute di HA, copertine, immagini")
struct HealthAndImageTests {
    @Test @MainActor func errorEventMarksHADownAndSnapshotRestoresIt() {
        let model = AppModel()
        #expect(model.haConnected)
        model.handle(SSEEvent(event: "states", data: "{\"type\":\"error\",\"message\":\"HA non risponde\"}", id: nil), lastEventId: nil)
        #expect(model.haConnected == false)
        #expect(model.haDownSince != nil)
        model.handle(SSEEvent(event: "states", data: "{\"type\":\"snapshot\",\"entities\":[]}", id: nil), lastEventId: nil)
        #expect(model.haConnected)
        #expect(model.haDownSince == nil)
        model.handle(SSEEvent(event: "states", data: "{\"type\":\"error\"}", id: nil), lastEventId: nil)
        model.handle(SSEEvent(event: "states", data: "{\"type\":\"delta\",\"changed\":[],\"removed\":[]}", id: nil), lastEventId: nil)
        #expect(model.haConnected)
    }

    @Test @MainActor func restPollingRestoresHAHealth() {
        let model = AppModel()
        model.handle(SSEEvent(event: "states", data: "{\"type\":\"error\"}", id: nil), lastEventId: nil)
        #expect(model.haConnected == false)
        // Lo stream è giù ma il ripiego REST riceve stati validi: HA risponde.
        model.applyPolledStates([])
        #expect(model.haConnected)
        #expect(model.haDownSince == nil)
    }

    @Test @MainActor func configReloadsAreQueuedAndNeverGoBackwards() async {
        let model = AppModel()
        let gate = Gates()
        let old: JSONValue = .object(["layoutVersion": .number(1)])
        let new: JSONValue = .object(["layoutVersion": .number(2)])
        model.layoutFetcher = {
            gate.calls += 1
            if gate.calls == 1 { return await withCheckedContinuation { gate.layout = $0 } }
            return new
        }
        // Primo ping: la risposta (vecchia) tarda.
        let first = Task { await model.reloadLayout() }
        await until { gate.layout != nil }
        // Secondo ping mentre il primo è in volo: non parte in parallelo, si accoda.
        await model.reloadLayout()
        #expect(gate.calls == 1)
        gate.layout?.resume(returning: old)
        await first.value
        #expect(gate.calls == 2)
        #expect(model.currentLayout == new)
    }

    @Test @MainActor func lateArtworkOfPreviousRevisionNeverReplacesTheNewOne() async throws {
        let model = AppModel()
        try #require(model.kernel != nil)
        let gate = Gates()
        let artwork = ArtworkModel()
        artwork.loader = { request in await withCheckedContinuation { gate.images[request.cacheKey] = $0 } }
        let imageA = UIImage(), imageB = UIImage()
        // Stesso brano e stesso URL sorgente, revisione 1 e poi 2: due richieste distinte.
        artwork.show(contentKey: "brano", sources: ["/cover.jpg"], playerId: "media_player.sala", revision: "1", model: model)
        await until { gate.images.count == 1 }
        let keyA = try #require(gate.images.keys.first)
        artwork.show(contentKey: "brano", sources: ["/cover.jpg"], playerId: "media_player.sala", revision: "2", model: model)
        await until { gate.images.count == 2 }
        let keyB = try #require(gate.images.keys.first { $0 != keyA })
        #expect(artwork.image(for: "brano") == nil)
        // A (vecchia) arriva prima di B: non si mostra come copertina della revisione 2.
        gate.images[keyA]?.resume(returning: imageA)
        await until { artwork.settledRequests == 1 }
        #expect(artwork.settledRequests == 1)
        #expect(artwork.image(for: "brano") == nil)
        gate.images[keyB]?.resume(returning: imageB)
        await until { artwork.image(for: "brano") != nil }
        #expect(artwork.image(for: "brano") === imageB)
    }

    @Test @MainActor func lateArtworkArrivingAfterTheNewOneDoesNotOverwriteIt() async throws {
        let model = AppModel()
        try #require(model.kernel != nil)
        let gate = Gates()
        let artwork = ArtworkModel()
        artwork.loader = { request in await withCheckedContinuation { gate.images[request.cacheKey] = $0 } }
        let imageA = UIImage(), imageB = UIImage()
        artwork.show(contentKey: "brano", sources: ["/cover.jpg"], playerId: "media_player.sala", revision: "1", model: model)
        await until { gate.images.count == 1 }
        let keyA = try #require(gate.images.keys.first)
        artwork.show(contentKey: "brano", sources: ["/cover.jpg"], playerId: "media_player.sala", revision: "2", model: model)
        await until { gate.images.count == 2 }
        let keyB = try #require(gate.images.keys.first { $0 != keyA })
        gate.images[keyB]?.resume(returning: imageB)
        await until { artwork.image(for: "brano") != nil }
        gate.images[keyA]?.resume(returning: imageA)
        await until { artwork.settledRequests == 2 }
        #expect(artwork.settledRequests == 2)
        #expect(artwork.image(for: "brano") === imageB)
    }

    @Test func artworkCacheKeyChangesWithRevision() {
        let client = BackendClient(base: URL(string: "http://simi.local:3001")!)
        let source = "/api/media_player_proxy/x"
        let a = ArtworkModel.cacheKey(source: source, client: client, playerId: "media_player.sala", revision: "1")
        let b = ArtworkModel.cacheKey(source: source, client: client, playerId: "media_player.sala", revision: "2")
        #expect(a != b)
        #expect(a == ArtworkModel.cacheKey(source: source, client: client, playerId: "media_player.sala", revision: "1"))
    }

    @Test func downscaleLimitsLongestSide() throws {
        let size = CGSize(width: 3000, height: 3000)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let data = UIGraphicsImageRenderer(size: size, format: format).jpegData(withCompressionQuality: 0.8) { ctx in
            UIColor.red.setFill()
            ctx.fill(CGRect(origin: .zero, size: size))
        }
        let image = try #require(ImageDecoding.downscaled(data))
        let cg = try #require(image.cgImage)
        #expect(max(cg.width, cg.height) <= 1200)
        #expect(ImageDecoding.downscaled(Data([1, 2, 3])) == nil)
    }
}

/// Punti di sospensione controllati dai test (tutto sul MainActor).
@MainActor
final class Gates {
    var calls = 0
    var layout: CheckedContinuation<JSONValue, Never>?
    var images: [String: CheckedContinuation<UIImage?, Never>] = [:]
}

/// Lascia girare i task sul MainActor finché la condizione vale (al massimo ~200 giri).
@MainActor
func until(_ condition: () -> Bool) async {
    for _ in 0..<200 {
        if condition() { return }
        await Task.yield()
    }
}
