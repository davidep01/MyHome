import Foundation

/// JSON generico: le entità di Home Assistant hanno attributi liberi, e l'app
/// le passa al kernel TypeScript così come arrivano dal backend.
enum JSONValue: Codable, Sendable, Equatable {
    case null
    case bool(Bool)
    case number(Double)
    case string(String)
    case array([JSONValue])
    case object([String: JSONValue])

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if container.decodeNil() { self = .null }
        else if let value = try? container.decode(Bool.self) { self = .bool(value) }
        else if let value = try? container.decode(Double.self) { self = .number(value) }
        else if let value = try? container.decode(String.self) { self = .string(value) }
        else if let value = try? container.decode([JSONValue].self) { self = .array(value) }
        else { self = .object(try container.decode([String: JSONValue].self)) }
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch self {
        case .null: try container.encodeNil()
        case .bool(let value): try container.encode(value)
        case .number(let value): try container.encode(value)
        case .string(let value): try container.encode(value)
        case .array(let value): try container.encode(value)
        case .object(let value): try container.encode(value)
        }
    }

    subscript(key: String) -> JSONValue? {
        if case .object(let object) = self { return object[key] }
        return nil
    }

    var string: String? { if case .string(let value) = self { return value }; return nil }
    var number: Double? { if case .number(let value) = self { return value }; return nil }
    var bool: Bool? { if case .bool(let value) = self { return value }; return nil }
    var array: [JSONValue]? { if case .array(let value) = self { return value }; return nil }
    var object: [String: JSONValue]? { if case .object(let value) = self { return value }; return nil }

    /// Copia con alcuni campi sostituiti (oggetti soltanto): serve agli update ottimistici.
    func merging(_ patch: [String: JSONValue]) -> JSONValue {
        guard case .object(var object) = self else { return self }
        for (key, value) in patch { object[key] = value }
        return .object(object)
    }
}

/// Un'entità HA come arriva dallo stream (`entity_id`, `state`, `attributes`, …).
struct HAEntity: Sendable, Equatable {
    let raw: JSONValue

    var id: String { raw["entity_id"]?.string ?? "" }
    var state: String { raw["state"]?.string ?? "unknown" }
    var attributes: [String: JSONValue] { raw["attributes"]?.object ?? [:] }
    var domain: String { String(id.split(separator: ".").first ?? "") }
    func attribute(_ key: String) -> JSONValue? { attributes[key] }

    /// Copia ottimistica: nuovo stato e/o attributi aggiornati.
    func with(state: String? = nil, attributes patch: [String: JSONValue] = [:]) -> HAEntity {
        var next = raw
        if let state { next = next.merging(["state": .string(state)]) }
        if !patch.isEmpty {
            let attrs = JSONValue.object(attributes).merging(patch)
            next = next.merging(["attributes": attrs])
        }
        return HAEntity(raw: next)
    }
}
