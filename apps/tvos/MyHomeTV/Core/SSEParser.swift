import Foundation

/// Evento Server-Sent Events (`GET /api/ha/stream`).
struct SSEEvent: Equatable, Sendable {
    var event: String
    var data: String
    var id: String?
}

/// Parser SSE riga per riga (spec WHATWG, sottoinsieme usato dal backend:
/// `event`, `data`, `id`, commenti). Puro e testabile: le righe arrivano da
/// `SSELineSplitter`, perché `URLSession.AsyncBytes.lines` scarta le righe vuote
/// che nel protocollo SSE separano gli eventi.
struct SSEParser {
    private var event = ""
    private var data: [String] = []
    private var id: String?
    /// Ultimo `id` ricevuto: si rimanda come `Last-Event-ID` alla riconnessione.
    private(set) var lastEventId: String?

    mutating func feed(line: String) -> SSEEvent? {
        if line.isEmpty { return dispatch() }
        if line.hasPrefix(":") { return nil }
        let field: Substring
        var value: Substring
        if let colon = line.firstIndex(of: ":") {
            field = line[..<colon]
            value = line[line.index(after: colon)...]
            if value.hasPrefix(" ") { value = value.dropFirst() }
        } else {
            field = Substring(line)
            value = ""
        }
        switch field {
        case "event": event = String(value)
        case "data": data.append(String(value))
        case "id": if !value.contains("\0") { id = String(value) }
        default: break
        }
        return nil
    }

    private mutating func dispatch() -> SSEEvent? {
        defer { event = ""; data = []; id = nil }
        if let id { lastEventId = id }
        guard !data.isEmpty else { return nil }
        return SSEEvent(event: event.isEmpty ? "message" : event, data: data.joined(separator: "\n"), id: id)
    }
}

/// Spezza un flusso di byte UTF-8 in righe SSE (`\n`, `\r\n` o `\r`), righe vuote comprese.
struct SSELineSplitter {
    private var buffer: [UInt8] = []
    private var lastWasCR = false

    mutating func feed(_ byte: UInt8) -> String? {
        if byte == 0x0A {
            if lastWasCR { lastWasCR = false; return nil }
            return flush()
        }
        lastWasCR = false
        if byte == 0x0D {
            lastWasCR = true
            return flush()
        }
        buffer.append(byte)
        return nil
    }

    private mutating func flush() -> String {
        defer { buffer.removeAll(keepingCapacity: true) }
        return String(decoding: buffer, as: UTF8.self)
    }
}
