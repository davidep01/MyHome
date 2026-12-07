import Foundation
import JavaScriptCore

enum KernelError: Error, LocalizedError {
    case missingBundle
    case incompatible(found: Int)
    case javascript(String)
    case malformedOutput

    var errorDescription: String? {
        switch self {
        case .missingBundle: "Kernel S.I.M.I. assente dal pacchetto dell'app."
        case .incompatible(let found): "Kernel S.I.M.I. incompatibile (versione \(found), attesa \(KernelBridge.apiVersion))."
        case .javascript(let message): "Errore del kernel: \(message)"
        case .malformedOutput: "Risposta del kernel non valida."
        }
    }
}

/// Esegue in JavaScriptCore lo STESSO codice TypeScript del kiosk
/// (`src/platform/tvos/kernel.ts`, impacchettato da `scripts/build-tvos-kernel.mjs`).
/// Le regole — cosa compare in home, in che ordine, con quali testi — non sono
/// riscritte in Swift: una correzione nel kiosk vale anche per l'Apple TV.
///
/// Il contesto JS non è thread-safe: si usa solo dal main actor.
@MainActor
final class KernelBridge {
    nonisolated static let apiVersion = 2

    private let context: JSContext
    private let kernel: JSValue
    private var lastException: String?
    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()

    init(bundle: Bundle = .main) throws {
        guard let url = bundle.url(forResource: "myhome-kernel", withExtension: "js"),
              let source = try? String(contentsOf: url, encoding: .utf8) else { throw KernelError.missingBundle }
        guard let context = JSContext() else { throw KernelError.javascript("JSContext non disponibile") }
        context.name = "S.I.M.I. kernel"
        self.context = context
        var captured: String?
        context.exceptionHandler = { _, exception in
            captured = exception?.toString()
        }
        context.evaluateScript(source, withSourceURL: url)
        if let captured { throw KernelError.javascript(captured) }
        guard let kernel = context.objectForKeyedSubscript("MyHomeKernel"), kernel.isObject else {
            throw KernelError.missingBundle
        }
        let found = Int(kernel.objectForKeyedSubscript("apiVersion").toInt32())
        guard found == Self.apiVersion else { throw KernelError.incompatible(found: found) }
        self.kernel = kernel
        context.exceptionHandler = { [weak self] _, exception in
            MainActor.assumeIsolated { self?.lastException = exception?.toString() }
        }
    }

    private func call(_ method: String, _ arguments: [Any]) throws -> JSValue {
        lastException = nil
        guard let result = kernel.invokeMethod(method, withArguments: arguments) else {
            throw KernelError.javascript("\(method): nessun risultato")
        }
        if let lastException { throw KernelError.javascript(lastException) }
        return result
    }

    private func json<T: Encodable>(_ value: T) throws -> String {
        String(decoding: try encoder.encode(value), as: UTF8.self)
    }

    private func decode<T: Decodable>(_ type: T.Type, from value: JSValue) throws -> T {
        guard let text = value.toString(), let data = text.data(using: .utf8) else { throw KernelError.malformedOutput }
        return try decoder.decode(type, from: data)
    }

    func composeHome(_ input: KernelHomeInput) throws -> KernelHomeOutput {
        try decode(KernelHomeOutput.self, from: try call("composeHomeView", [try json(input)]))
    }

    func detectDoorbellRings(_ input: KernelDoorbellInput) throws -> [DoorbellRing] {
        try decode([DoorbellRing].self, from: try call("detectDoorbellRings", [try json(input)]))
    }

    func describeCard(entity: HAEntity?, entityId: String, override: JSONValue?) throws -> TvCard {
        let entityJSON = try json(entity?.raw ?? .null)
        let overrideJSON = try json(override ?? .null)
        let nowMs = Date().timeIntervalSince1970 * 1000
        return try decode(TvCard.self, from: try call("describeCard", [entityJSON, entityId, overrideJSON, nowMs]))
    }

    /// Uso appreso (`cardUsage`): restituisce la mappa aggiornata come JSON.
    func recordUsage(_ usageJSON: String, entityId: String, nowMs: Double) throws -> String {
        try call("recordUsage", [usageJSON, entityId, nowMs]).toString() ?? usageJSON
    }

    func describeCamera(_ id: String, entities: [String: HAEntity]) -> TvCameraTile? {
        guard let payload = try? json(entities.mapValues(\.raw)), let value = try? call("describeCamera", [id, payload]) else { return nil }
        return try? decode(TvCameraTile.self, from: value)
    }

    func guestMode(entityId: String?, entity: HAEntity?) -> Bool {
        guard let entityId, let entity, let payload = try? json([entityId: entity.raw]) else { return false }
        return (try? call("guestMode", [entityId, payload]).toBool()) ?? false
    }

    func isPersonal(_ entity: HAEntity) -> Bool {
        guard let payload = try? json(entity.raw) else { return true }
        return (try? call("personalEntity", [payload]).toBool()) ?? true
    }

    func stateLabel(_ state: String) -> String {
        (try? call("stateLabel", [state]).toString()) ?? state
    }

    // MARK: - Flussi camera e copertina: regole di `cameraFeed.ts` / `artworkLoader.ts`

    /// Transizione del flusso di una camera. Un errore del kernel lascia lo stato com'è.
    func cameraFeedReduce(_ state: CameraFeedState, event: [String: JSONValue]) -> CameraFeedState {
        guard let stateJSON = try? json(state), let eventJSON = try? json(JSONValue.object(event)),
              let value = try? call("cameraFeedReduce", [stateJSON, eventJSON]),
              let next = try? decode(CameraFeedState.self, from: value) else { return state }
        return next
    }

    func cameraBadge(_ state: CameraFeedState, snapshotAt: Double?) -> CameraBadge {
        guard let stateJSON = try? json(state),
              let value = try? call("cameraBadge", [stateJSON, snapshotAt.map { $0 as Any } ?? NSNull()]),
              let badge = try? decode(CameraBadge.self, from: value) else { return .idle }
        return badge
    }

    /// Camere che possono avere il video adesso (budget TV del modulo condiviso).
    func allocateLiveSlots(_ candidates: [JSONValue], context: String) -> [String] {
        guard let input = try? json(JSONValue.array(candidates)),
              let value = try? call("allocateLiveSlots", [input, context]),
              let ids = try? decode([String].self, from: value) else { return [] }
        return ids
    }

    func artworkReduce(_ state: ArtworkState, event: [String: JSONValue]) -> ArtworkState {
        guard let stateJSON = try? json(state), let eventJSON = try? json(JSONValue.object(event)),
              let value = try? call("artworkReduce", [stateJSON, eventJSON]),
              let next = try? decode(ArtworkState.self, from: value) else { return state }
        return next
    }

    func artworkPendingUrl(_ state: ArtworkState) -> String? {
        guard let stateJSON = try? json(state), let value = try? call("artworkPendingUrl", [stateJSON]),
              value.isString else { return nil }
        return value.toString()
    }

    /// Dimentica ordine e cambi visti dal vivo (cambio server o "Ricarica" dalla regia).
    func reset() {
        _ = try? call("reset", [])
    }
}
