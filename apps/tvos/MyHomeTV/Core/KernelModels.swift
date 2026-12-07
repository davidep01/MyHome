import Foundation

// Specchio Swift dei tipi di `src/platform/tvos/kernel.ts` (KERNEL_API_VERSION 2).
// Se cambia il contratto TypeScript, cambia la versione e questo file insieme.

struct KernelHomeInput: Encodable {
    var entities: [String: JSONValue]
    var homeView: JSONValue? = nil
    var groups: JSONValue? = nil
    var deviceId: String? = nil
    var guestMode: Bool = false
    var weather: JSONValue? = nil
    var calendar: JSONValue? = nil
    var photos: JSONValue? = nil
    var deviceOverrides: JSONValue?
    var hiddenEntities: [String]
    var doorbells: JSONValue?
    var registry: JSONValue?
    var usage: JSONValue
    var lastInteractionAt: Double
    /// Player scelto nel selettore «In riproduzione».
    var selectedPlayerId: String?
    /// Ultimo player comandato dal telecomando (a parità di stato vince).
    var lastCommandedPlayerId: String?
    var nowMs: Double
    var connected: Bool
}

struct KernelHomeOutput: Decodable, Equatable {
    struct Layout: Decodable, Equatable {
        let cols: Int
        let rows: Int
        /// Indici di `hero`, riga per riga (già impaginati come il CSS del kiosk).
        let lines: [[Int]]
    }

    let apiVersion: Int
    let sections: [FavoriteSection]?
    let adesso: [HeroSlot]?
    let categories: [HomeCategory]?
    let faces: [FaceModel]?
    let appearance: TileAppearanceModel?
    let guestMode: Bool?
    let scenes: [TvCard]?
    let hero: [HeroSlot]
    let layout: Layout
    let alerts: [HomeChip]
    let quiet: Bool
    let rooms: [RoomOverview]
    /// Videocamere scelte in regia (mai fra le card).
    let cameras: [String]
    /// Campi aggiuntivi della home a sezioni: opzionali, un kernel che non li
    /// produce lascia la sezione vuota invece di rompere la decodifica.
    let cameraTiles: [TvCameraTile]?
    let nowPlaying: NowPlayingSet?
    let homeInfo: [HomeInfo]?
}

/// Videocamera della home (`describeTvCameras`).
struct TvCameraTile: Decodable, Equatable, Identifiable {
    let entityId: String
    /// Entità per `camera-proxy` (Ring `*_live_view` → `*_snapshot`).
    let previewEntityId: String
    let previewAvailable: Bool
    let name: String
    let room: String?
    let unavailable: Bool
    /// AVPlayer può mostrare video vero (HLS). false = solo istantanee.
    let liveCapable: Bool
    let webRtcOnly: Bool
    /// Istante (ms) dell'ultima immagine dichiarato dall'entità d'anteprima.
    let snapshotAt: Double?
    var id: String { entityId }
}

/// Modello «In riproduzione» (`src/lib/nowPlaying.ts`).
struct NowPlaying: Decodable, Equatable, Identifiable {
    struct Controls: Decodable, Equatable {
        let play: Bool
        let pause: Bool
        let stop: Bool
        let next: Bool
        let prev: Bool
        let seek: Bool
        let volume: Bool
        let mute: Bool
    }

    struct Artwork: Decodable, Equatable {
        let sources: [String]
        /// "cover" | "poster" | "frame"
        let kind: String
        let contentKey: String
        let revision: String?
    }

    struct Progress: Decodable, Equatable {
        let position: Double
        let duration: Double
        let updatedAt: String?
        let playing: Bool
    }

    let playerId: String
    let name: String
    let room: String?
    /// "playing" | "paused" | "buffering"
    let state: String
    /// "movie" | "episode" | "music" | "channel" | "app" | "other"
    let kind: String
    let title: String
    let subtitle: String?
    let episodeLabel: String?
    let channel: String?
    let program: String?
    let app: String?
    let contentKey: String
    let artwork: Artwork?
    let appIcon: String?
    let progress: Progress?
    let controls: Controls
    /// «Stanza · Dispositivo».
    let `where`: String
    var id: String { playerId }
}

struct NowPlayingSet: Decodable, Equatable {
    let active: [NowPlaying]
    let primary: NowPlaying?
}

/// Riga «In casa» (`buildTvHomeInfo`).
struct HomeInfo: Decodable, Equatable, Identifiable {
    let key: String
    /// "alert" | "openings" | "lights" | "scene" | "category"
    let kind: String
    let icon: String
    let title: String
    let detail: String?
    /// "danger" | "warn" | "info" | "neutral"
    let severity: String
    /// Colore della categoria (`var(--token)`, come le card del kiosk): luci ambra, clima caldo/freddo.
    let accentColor: String?
    /// La categoria sta facendo qualcosa: icona piena e colorata.
    let active: Bool?
    let entityIds: [String]
    let action: InsightAction?
    var id: String { key }
}

/// Stato del flusso di una camera (`cameraFeed.ts`), conservato come JSON e
/// fatto evolvere SOLO dal kernel (`cameraFeedReduce`).
struct CameraFeedState: Codable, Equatable {
    /// "connecting" | "live" | "snapshot" | "lost" | "paused"
    let kind: String
    let since: Double?
    let at: Double?
    let retryAt: Double?
    let attempts: Int?
    let transport: String?
    let lastAdvanceAt: Double?

    static let paused = CameraFeedState(kind: "paused", since: nil, at: nil, retryAt: nil, attempts: nil, transport: nil, lastAdvanceAt: nil)
}

struct CameraBadge: Decodable, Equatable {
    let label: String
    let live: Bool
    /// "live" | "snapshot" | "connecting" | "lost" | "paused"
    let tone: String
    let detail: String?

    static let idle = CameraBadge(label: "Connessione…", live: false, tone: "connecting", detail: nil)
}

/// Stato della copertina (`artworkLoader.ts`), evoluto solo dal kernel.
struct ArtworkState: Codable, Equatable {
    let contentKey: String?
    let sources: [String]
    let index: Int
    /// "none" | "loading" | "shown"
    let phase: String
    let shownUrl: String?
    let startedAt: Double
    let slow: Bool

    static let initial = ArtworkState(contentKey: nil, sources: [], index: 0, phase: "none", shownUrl: nil, startedAt: 0, slow: false)
}

struct HeroSlot: Decodable, Equatable, Identifiable {
    let key: String
    let entityId: String?
    let priority: Int
    let reason: String
    let span: Int
    /// "S" | "M" | "L" | "XL", come `bentoCardSize` del kiosk.
    let size: String
    let card: TvCard?
    var id: String { key }
}

struct TvCard: Decodable, Equatable {
    struct Primary: Decodable, Equatable {
        let domain: String
        let service: String
        /// true = serve la pressione prolungata (serrature, aperture, sirene).
        let hold: Bool
    }

    struct MediaProgress: Decodable, Equatable {
        let position: Double
        let duration: Double
        let updatedAt: String?
        let playing: Bool
    }

    let entityId: String
    let family: String
    let type: String
    /// Chiave d'icona condivisa col kiosk: l'app la risolve in un SF Symbol.
    let icon: String
    let title: String
    let status: String
    /// `var(--token)`: risolto con i token generati da `src/index.css`.
    let accentColor: String
    let isActive: Bool
    let isUnavailable: Bool
    let state: String
    let stateAccent: Bool?
    let value: String?
    let unit: String?
    let percent: Double?
    let artwork: String?
    let mediaProgress: MediaProgress?
    let areaName: String?
    let primary: Primary?
    /// "toggle" | "momentary-hold" (cancello a impulso: mai un toggle). Assente = toggle.
    let interaction: String?
    /// Verbo dell'azione a impulso («Apri»).
    let actionLabel: String?
    /// "unavailable" | "unknown" | nil.
    let availability: String?
    /// «Non raggiungibile da 3 h» / «Stato sconosciuto»; nil se il dato è valido.
    let availabilityText: String?

    /// Select singolo: il servizio parte solo se non serve la pressione prolungata
    /// (cancelli, serrature, sirene) e il dispositivo risponde.
    var hasDirectAction: Bool {
        guard let primary else { return false }
        return !primary.hold && !isUnavailable
    }
}

struct InsightAction: Decodable, Equatable {
    let label: String
    let domain: String
    let service: String
    let entityIds: [String]
}

struct HomeChip: Decodable, Equatable, Identifiable {
    /// "danger" | "warn" | "info"
    let severity: String
    let id: String
    let label: String
    let entityIds: [String]
    let action: InsightAction?
}

struct RoomOverview: Decodable, Equatable, Identifiable {
    let key: String
    let title: String
    let entityIds: [String]
    let active: Int
    let lightsOn: Int
    let fansOn: Int
    let coversOpen: Int
    let unlocked: Int
    let heating: Bool
    let cooling: Bool
    let vacuumBusy: Bool
    let mediaTitle: String?
    let temperature: Double?
    let temperatureUnit: String?
    /// "media" | "heating" | "cooling" | "light" | "fan" | "vacuum" | nil
    let activity: String?
    /// Riassunto parlante condiviso col kiosk («2 luci · 21°»); assente con kernel vecchi.
    let summary: String?
    var id: String { key }
}

struct DoorbellRing: Decodable, Equatable, Identifiable {
    let id: String
    let name: String
    let entityId: String
    let cameraEntityId: String?
}

struct KernelDoorbellInput: Encodable {
    var doorbells: JSONValue?
    var entities: [String: JSONValue]
    var nowMs: Double
}

struct TileAppearanceModel: Decodable, Equatable {
    let mode: String
    let tint: String
}
struct FavoriteSection: Decodable, Equatable, Identifiable {
    let id: String
    let title: String
    let cols: Int
    let rows: Int
    let items: [PlacedFavorite]
}
struct PlacedFavorite: Decodable, Equatable, Identifiable {
    let key: String
    let entityId: String?
    let row: Int
    let col: Int
    let rowSpan: Int
    let span: Int
    let size: String
    let card: TvCard?
    var id: String { key }
}
struct HomeCategory: Decodable, Equatable, Identifiable {
    let id: String
    let label: String
    let summary: String
    let entityIds: [String]
    let activeCount: Int
}
struct FaceModel: Decodable, Equatable, Identifiable {
    struct Widget: Decodable, Equatable, Identifiable {
        let id: String
        let title: String
        let value: String
        let entityId: String?
    }
    let id: String
    let kind: String
    let style: String?
    let title: String
    let cols: Int
    let rows: Int
    let slots: [HeroSlot]
    let cameraIds: [String]
    let widgets: [Widget]
    let photoUrl: String?
}
