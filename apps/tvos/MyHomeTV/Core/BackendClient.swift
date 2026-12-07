import Foundation

enum BackendError: Error, LocalizedError, Equatable {
    case invalidServer
    case unauthorized
    case http(Int, String?)
    case offline(String)

    var errorDescription: String? {
        switch self {
        case .invalidServer: "Indirizzo del server S.I.M.I. non valido."
        case .unauthorized: "Serve il codice di accesso del tablet."
        case .http(let status, let message): message ?? "Il server ha risposto \(status)."
        case .offline(let message): message
        }
    }
}

/// Client delle API MyHome già esistenti. L'Apple TV si presenta come il
/// tablet a muro (`X-MyHome-Client: tablet` → ruolo kiosk): stessa allowlist
/// dei servizi, stessi permessi, nessun privilegio in più. Il token di Home
/// Assistant non arriva mai qui: lo tiene il backend.
struct BackendClient: Sendable {
    let base: URL
    private let session: URLSession

    static let clientHeader = ("X-MyHome-Client", "tablet")

    init(base: URL, session: URLSession = BackendClient.makeSession()) {
        self.base = base
        self.session = session
    }

    static func makeSession(timeout: TimeInterval = 15) -> URLSession {
        let config = URLSessionConfiguration.default
        // Cookie di sessione (solo con MYHOME_AUTH_MODE=required) condivisi con AVPlayer.
        config.httpCookieStorage = .shared
        config.httpShouldSetCookies = true
        config.timeoutIntervalForRequest = timeout
        config.waitsForConnectivity = false
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: config)
    }

    /// Normalizza ciò che l'utente digita ("192.168.1.10:3001" → "http://192.168.1.10:3001").
    static func normalizeServer(_ text: String) -> URL? {
        var value = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !value.isEmpty else { return nil }
        if !value.contains("://") { value = "http://" + value }
        guard var components = URLComponents(string: value),
              let scheme = components.scheme?.lowercased(), scheme == "http" || scheme == "https",
              let host = components.host, !host.isEmpty,
              components.user == nil, components.password == nil else { return nil }
        components.path = ""
        components.query = nil
        components.fragment = nil
        return components.url
    }

    func url(_ path: String) -> URL {
        URL(string: path, relativeTo: base)!.absoluteURL
    }

    func request(_ path: String, method: String = "GET", body: Data? = nil, headers: [String: String] = [:]) -> URLRequest {
        var request = URLRequest(url: url(path))
        request.httpMethod = method
        request.setValue(Self.clientHeader.1, forHTTPHeaderField: Self.clientHeader.0)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        for (key, value) in headers { request.setValue(value, forHTTPHeaderField: key) }
        return request
    }

    func send(_ request: URLRequest) async throws -> Data {
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: request)
        } catch {
            throw BackendError.offline("Server S.I.M.I. non raggiungibile.")
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401 { throw BackendError.unauthorized }
        guard (200..<300).contains(status) else {
            let message = (try? JSONDecoder().decode(JSONValue.self, from: data))?["error"]?.string
            throw BackendError.http(status, message)
        }
        return data
    }

    func get<T: Decodable>(_ path: String, as type: T.Type = T.self) async throws -> T {
        try JSONDecoder().decode(type, from: try await send(request(path)))
    }

    func post(_ path: String, json: JSONValue) async throws -> Data {
        try await send(request(path, method: "POST", body: try JSONEncoder().encode(json)))
    }

    // MARK: - Endpoint

    struct AuthStatus: Decodable {
        let mode: String
        let authenticated: Bool
        let message: String?
    }

    func authStatus() async throws -> AuthStatus { try await get("/api/auth/status") }

    func login(code: String) async throws {
        _ = try await post("/api/auth/login", json: .object(["token": .string(code)]))
    }

    /// Proiezione pubblica della config per i client di casa (`tabletHomeLayout`).
    func homeLayout() async throws -> JSONValue { try await get("/api/layout/home") }

    func registry() async throws -> JSONValue { try await get("/api/ha/registry") }

    func states() async throws -> [JSONValue] { try await get("/api/ha/states") }

    /// Sempre dal proxy allowlisted del backend, come `callService` del kiosk.
    func callService(domain: String, service: String, data: [String: JSONValue], operation: String) async throws {
        let body = try JSONEncoder().encode(JSONValue.object(data))
        var req = request("/api/ha/services/\(domain)/\(service)", method: "POST", body: body)
        req.setValue(operation, forHTTPHeaderField: "X-MyHome-Operation")
        _ = try await send(req)
    }

    func heartbeat(_ payload: [String: JSONValue]) async throws {
        _ = try await post("/api/kiosk/heartbeat", json: .object(payload))
    }

    func commandAck(_ payload: [String: JSONValue]) async throws {
        _ = try await post("/api/kiosk/command-ack", json: .object(payload))
    }

    /// Playlist HLS firmata dal backend, servita dallo stesso proxy (`/api/ha/hls/…`).
    func cameraHLS(entityId: String) async throws -> URL {
        let response: [String: String] = try await get("/api/ha/camera-hls-url/\(entityId)")
        guard let path = response["url"] else { throw BackendError.http(502, "Stream non disponibile") }
        let proxied = path.replacingOccurrences(of: "/api/hls/", with: "/api/ha/hls/")
        return url(proxied)
    }

    func cameraSnapshotURL(entityId: String, revision: Int) -> URL {
        // `r` cambia a ogni richiesta voluta: niente foto vecchie dalla cache di URLSession.
        url("/api/ha/camera-proxy/\(entityId)?r=\(revision)")
    }

    /// `entity_picture` (copertine media) passa dal proxy immagini same-origin
    /// del backend, con gli stessi parametri del kiosk (`haImageUrl`).
    func imageURL(_ picture: String, entityId: String, revision: String? = nil) -> URL {
        var components = URLComponents(url: url("/api/ha/image"), resolvingAgainstBaseURL: false)!
        components.queryItems = [URLQueryItem(name: "url", value: picture), URLQueryItem(name: "entity", value: entityId)]
        if let revision { components.queryItems?.append(URLQueryItem(name: "revision", value: revision)) }
        return components.url!
    }

    /// Immagine (foto camera, copertina) con gli header della risposta:
    /// `X-Snapshot-At` dice quando la camera ha scattato la foto.
    func image(_ url: URL) async throws -> (Data, HTTPURLResponse) {
        var req = URLRequest(url: url)
        req.setValue(Self.clientHeader.1, forHTTPHeaderField: Self.clientHeader.0)
        req.setValue("image/*", forHTTPHeaderField: "Accept")
        let (data, response) = try await session.data(for: req)
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode), !data.isEmpty else {
            throw BackendError.http((response as? HTTPURLResponse)?.statusCode ?? 0, nil)
        }
        return (data, http)
    }
}
