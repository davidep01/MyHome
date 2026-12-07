import AVFoundation
import AVKit
import SwiftUI
import UIKit

// Videocamere della home TV.
//
// Le REGOLE dei flussi (quando una diretta è davvero «In diretta», stallo,
// tentativi con attesa crescente, quante camere possono avere il video) stanno
// in `src/lib/cameraFeed.ts` e arrivano dal kernel: qui c'è solo AVPlayer e il
// suo cablaggio. Ogni camera ha la sua `CameraSession`: un errore resta suo.

/// Una camera: istantanea, eventuale AVPlayer e stato del flusso.
@MainActor
@Observable
final class CameraSession {
    enum Mode: Equatable {
        /// Fuori vista o home coperta: niente rete, resta l'ultima immagine.
        case off
        /// Solo istantanee (oltre il budget video o camera solo-WebRTC).
        case snapshot
        /// Video vero muto (o con audio a schermo intero).
        case live
    }

    let entityId: String
    private(set) var tile: TvCameraTile
    private(set) var feed: CameraFeedState = .paused
    private(set) var badge: CameraBadge = .idle
    private(set) var snapshot: UIImage?
    /// Istante (ms) della foto mostrata: attributo `timestamp` dell'anteprima,
    /// header `X-Snapshot-At`, altrimenti l'arrivo dell'immagine.
    private(set) var snapshotAt: Double?
    private(set) var player: AVPlayer?
    /// Il video copre l'istantanea solo dopo un avanzamento verificato.
    private(set) var showingVideo = false
    private(set) var mode: Mode = .off
    var muted = true {
        didSet { player?.isMuted = muted }
    }

    private weak var model: AppModel?
    private var ticker: Task<Void, Never>?
    private var startTask: Task<Void, Never>?
    private var snapshotTask: Task<Void, Never>?
    private var failureTask: Task<Void, Never>?
    private var timeObserver: Any?
    private var statusObservation: NSKeyValueObservation?
    private var lastTime: Double?
    private var lastSnapshotFetch: Date?

    /// Le istantanee si rinnovano ogni 10 s (il backend le tiene in cache 10 s).
    static let snapshotInterval: TimeInterval = 10

    init(tile: TvCameraTile, model: AppModel?) {
        entityId = tile.entityId
        self.tile = tile
        self.model = model
        snapshotAt = tile.snapshotAt
        refreshBadge()
    }

    func update(tile: TvCameraTile) {
        guard tile != self.tile else { return }
        let previewChanged = tile.previewEntityId != self.tile.previewEntityId || tile.previewAvailable != self.tile.previewAvailable
        self.tile = tile
        if snapshot == nil, let at = tile.snapshotAt { snapshotAt = at }
        if previewChanged, mode != .off { fetchSnapshot() }
        // L'entità d'anteprima dichiara una foto nuova: la si chiede subito.
        if mode == .snapshot, let at = tile.snapshotAt, at > (snapshotAt ?? 0) { fetchSnapshot() }
        refreshBadge()
    }

    func activate(_ next: Mode) {
        let wanted: Mode = next == .live && !tile.liveCapable ? .snapshot : next
        guard wanted != mode else { return }
        mode = wanted
        switch wanted {
        case .off:
            stopPlayer()
            ticker?.cancel(); ticker = nil
            snapshotTask?.cancel(); snapshotTask = nil
            reduce(["type": .string("pause")])
        case .snapshot:
            stopPlayer()
            reduce(["type": .string("pause")])
            reduce(["type": .string("start"), "now": .number(Self.nowMs)])
            startTicker()
            fetchSnapshot()
        case .live:
            reduce(["type": .string("pause")])
            reduce(["type": .string("start"), "now": .number(Self.nowMs)])
            startTicker()
            // L'istantanea resta sotto finché non arriva il primo fotogramma.
            if snapshot == nil || (lastSnapshotFetch.map { Date().timeIntervalSince($0) > Self.snapshotInterval } ?? true) {
                fetchSnapshot()
            }
            startPlayer()
        }
    }

    // MARK: - Stato (regole nel kernel)

    private static var nowMs: Double { Date().timeIntervalSince1970 * 1000 }

    private func reduce(_ event: [String: JSONValue]) {
        guard let kernel = model?.kernel else { return }
        feed = kernel.cameraFeedReduce(feed, event: event)
        refreshBadge()
    }

    private func refreshBadge() {
        guard let kernel = model?.kernel else { return }
        let next = kernel.cameraBadge(feed, snapshotAt: snapshot == nil ? nil : snapshotAt)
        if next != badge { badge = next }
    }

    private func startTicker() {
        guard ticker == nil else { return }
        ticker = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(1))
                self?.tick()
            }
        }
    }

    private func tick() {
        let before = feed.kind
        reduce(["type": .string("tick"), "now": .number(Self.nowMs)])
        switch mode {
        case .live:
            // Stallo o negoziazione scaduta: si libera il player, ritenta il kernel.
            if feed.kind == "lost", player != nil || startTask != nil { stopPlayer() }
            if before == "lost", feed.kind == "connecting" { startPlayer(); fetchSnapshot() }
        case .snapshot:
            let due = lastSnapshotFetch.map { Date().timeIntervalSince($0) >= Self.snapshotInterval } ?? true
            if (before == "lost" && feed.kind == "connecting") || (feed.kind == "snapshot" && due) { fetchSnapshot() }
        case .off:
            break
        }
    }

    // MARK: - Istantanea

    private func fetchSnapshot() {
        guard tile.previewAvailable, let client = model?.client else { return }
        snapshotTask?.cancel()
        lastSnapshotFetch = Date()
        let url = client.cameraSnapshotURL(entityId: tile.previewEntityId, revision: Int(Date().timeIntervalSince1970))
        // L'orario dichiarato dall'entità (`timestamp`, es. Ring snapshot) descrive la
        // foto meglio dell'istante in cui il backend l'ha letta.
        let declared = tile.snapshotAt
        snapshotTask = Task { [weak self] in
            do {
                let (data, response) = try await client.image(url)
                guard !Task.isCancelled, let self else { return }
                guard let image = UIImage(data: data) else { throw BackendError.http(502, nil) }
                let header = response.value(forHTTPHeaderField: "X-Snapshot-At").flatMap(Self.parseInstant)
                self.snapshot = image
                self.snapshotAt = declared ?? header ?? Self.nowMs
                if self.mode == .snapshot {
                    self.reduce(["type": .string("snapshot"), "at": .number(self.snapshotAt ?? Self.nowMs)])
                } else {
                    self.refreshBadge()
                }
            } catch {
                guard !Task.isCancelled, let self, self.mode == .snapshot else { return }
                self.reduce(["type": .string("failure"), "now": .number(Self.nowMs), "jitter": .number(Double.random(in: 0...1))])
            }
        }
    }

    /// `X-Snapshot-At`: ISO 8601 oppure millisecondi.
    nonisolated static func parseInstant(_ text: String) -> Double? {
        if let number = Double(text) { return number < 1e12 ? number * 1000 : number }
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = iso.date(from: text) { return date.timeIntervalSince1970 * 1000 }
        iso.formatOptions = [.withInternetDateTime]
        if let date = iso.date(from: text) { return date.timeIntervalSince1970 * 1000 }
        return nil
    }

    // MARK: - Video (AVPlayer)

    private func startPlayer() {
        guard mode == .live, player == nil, startTask == nil, let client = model?.client else { return }
        startTask = Task { [weak self] in
            do {
                let url = try await client.cameraHLS(entityId: self?.entityId ?? "")
                guard !Task.isCancelled, let self, self.mode == .live else { return }
                let cookies = HTTPCookieStorage.shared.cookies(for: url) ?? []
                // Con il login attivo la sessione è un cookie: AVPlayer deve presentarlo.
                let asset = AVURLAsset(url: url, options: [AVURLAssetHTTPCookiesKey: cookies])
                let item = AVPlayerItem(asset: asset)
                item.preferredForwardBufferDuration = 2
                let player = AVPlayer(playerItem: item)
                player.isMuted = self.muted
                player.preventsDisplaySleepDuringVideoPlayback = false
                self.observe(player: player, item: item)
                self.player = player
                self.startTask = nil
                player.play()
            } catch {
                guard !Task.isCancelled, let self else { return }
                self.startTask = nil
                self.fail()
            }
        }
    }

    private func observe(player: AVPlayer, item: AVPlayerItem) {
        lastTime = nil
        let interval = CMTime(seconds: 0.5, preferredTimescale: 600)
        timeObserver = player.addPeriodicTimeObserver(forInterval: interval, queue: .main) { [weak self] time in
            MainActor.assumeIsolated { self?.observeTime(time.seconds) }
        }
        statusObservation = item.observe(\.status, options: [.new]) { [weak self] item, _ in
            guard item.status == .failed else { return }
            Task { @MainActor in self?.fail() }
        }
        failureTask = Task { [weak self] in
            for await _ in NotificationCenter.default.notifications(named: AVPlayerItem.failedToPlayToEndTimeNotification, object: item) {
                self?.fail()
                return
            }
        }
    }

    /// «In diretta» solo se il player è pronto, sta suonando e il tempo AVANZA.
    private func observeTime(_ seconds: Double) {
        guard let player, let item = player.currentItem, seconds.isFinite else { return }
        defer { lastTime = seconds }
        guard item.status == .readyToPlay, player.timeControlStatus == .playing,
              let last = lastTime, seconds > last + 0.05 else { return }
        if !showingVideo { showingVideo = true }
        reduce(["type": .string("advance"), "transport": .string("hls"), "now": .number(Self.nowMs)])
    }

    private func fail() {
        stopPlayer()
        guard mode == .live else { return }
        reduce(["type": .string("failure"), "now": .number(Self.nowMs), "jitter": .number(Double.random(in: 0...1))])
    }

    private func stopPlayer() {
        startTask?.cancel(); startTask = nil
        failureTask?.cancel(); failureTask = nil
        statusObservation?.invalidate(); statusObservation = nil
        if let timeObserver, let player { player.removeTimeObserver(timeObserver) }
        timeObserver = nil
        player?.pause()
        player?.replaceCurrentItem(with: nil)
        player = nil
        showingVideo = false
        lastTime = nil
    }
}

/// Tutte le camere della home e il budget dei flussi (3 video in griglia sulla TV,
/// `cameraBudget('tv')`). Fuori vista, home coperta o app in secondo piano:
/// niente video.
@MainActor
@Observable
final class CameraPool {
    private(set) var sessions: [String: CameraSession] = [:]
    private var tiles: [TvCameraTile] = []
    private var visible: Set<String> = []
    private var sectionVisible = true
    private var suspended = true
    private var snapshotsOnly = false
    private weak var model: AppModel?

    func attach(_ model: AppModel) { self.model = model }

    func session(for id: String) -> CameraSession? { sessions[id] }

    func update(tiles next: [TvCameraTile]) {
        guard next != tiles else { return }
        tiles = next
        let ids = Set(next.map(\.entityId))
        for (id, session) in sessions where !ids.contains(id) {
            session.activate(.off)
            sessions[id] = nil
        }
        for tile in next {
            if let session = sessions[tile.entityId] { session.update(tile: tile) }
            else { sessions[tile.entityId] = CameraSession(tile: tile, model: model) }
        }
        reconcile()
    }

    func setVisible(_ id: String, _ isVisible: Bool) {
        let changed = isVisible ? visible.insert(id).inserted : visible.remove(id) != nil
        if changed { reconcile() }
    }

    func setSectionVisible(_ value: Bool) {
        guard value != sectionVisible else { return }
        sectionVisible = value
        reconcile()
    }

    func setSnapshotsOnly(_ value: Bool) {
        snapshotsOnly = value
        reconcile()
    }

    func setSuspended(_ value: Bool) {
        guard value != suspended else { return }
        suspended = value
        reconcile()
    }

    private func reconcile() {
        guard let kernel = model?.kernel, !suspended, sectionVisible else {
            sessions.values.forEach { $0.activate(.off) }
            return
        }
        let candidates: [JSONValue] = tiles.map { tile in
            .object([
                "entityId": .string(tile.entityId),
                "visible": .bool(visible.contains(tile.entityId)),
                "capability": .object([
                    "liveCapable": .bool(tile.liveCapable),
                    "transports": .array(tile.liveCapable ? [.string("hls")] : []),
                    "webRtcOnly": .bool(tile.webRtcOnly),
                ]),
            ])
        }
        let live = snapshotsOnly ? Set<String>() : Set(kernel.allocateLiveSlots(candidates, context: "grid"))
        for tile in tiles {
            let mode: CameraSession.Mode = !visible.contains(tile.entityId) ? .off : live.contains(tile.entityId) ? .live : .snapshot
            sessions[tile.entityId]?.activate(mode)
        }
    }
}

/// AVPlayerLayer senza controlli né focus propri (VideoPlayer ruberebbe il focus).
struct PlayerLayerView: UIViewRepresentable {
    let player: AVPlayer?
    var gravity: AVLayerVideoGravity = .resizeAspectFill

    final class LayerView: UIView {
        override static var layerClass: AnyClass { AVPlayerLayer.self }
        var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
    }

    func makeUIView(context: Context) -> LayerView {
        let view = LayerView()
        view.isUserInteractionEnabled = false
        view.playerLayer.videoGravity = gravity
        view.playerLayer.player = player
        return view
    }

    func updateUIView(_ view: LayerView, context: Context) {
        if view.playerLayer.player !== player { view.playerLayer.player = player }
        view.playerLayer.videoGravity = gravity
    }
}

/// Immagine della camera: video se avanza, altrimenti l'ultima istantanea.
struct CameraSurface: View {
    let session: CameraSession
    var gravity: AVLayerVideoGravity = .resizeAspectFill
    @Environment(\.palette) private var palette

    var body: some View {
        ZStack {
            Color.black
            if let image = session.snapshot {
                Image(uiImage: image)
                    .resizable()
                    .aspectRatio(contentMode: gravity == .resizeAspect ? .fit : .fill)
            } else {
                Image(systemName: "video")
                    .font(.system(size: 56, weight: .light))
                    .foregroundStyle(.white.opacity(0.6))
            }
            if let player = session.player {
                PlayerLayerView(player: player, gravity: gravity)
                    .opacity(session.showingVideo ? 1 : 0)
            }
        }
        .clipped()
    }
}

/// Badge leggibile sopra il video: «In diretta» (pallino rosso) solo con avanzamento.
struct CameraBadgeView: View {
    let badge: CameraBadge
    @Environment(\.palette) private var palette

    var body: some View {
        // Due righe quando c'è uno stato: prima lo stato («Non disponibile»), sotto
        // l'istantanea con l'ora. Entrambe intere, a 29 pt.
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 12) {
                if badge.live {
                    Circle().fill(palette.danger).frame(width: 16, height: 16)
                } else if badge.tone == "lost" {
                    Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(palette.warn)
                } else if badge.tone == "connecting" || badge.detail == "Connessione…" {
                    ProgressView().scaleEffect(0.7).tint(.white)
                }
                Text(badge.detail ?? badge.label)
                    .font(SIMIFont.bodyStrong)
                    .lineLimit(1)
                    .fixedSize()
            }
            if badge.detail != nil {
                Text(badge.label)
                    .font(SIMIFont.body)
                    .lineLimit(1)
                    .fixedSize()
            }
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 18)
        .padding(.vertical, 8)
        .background(RoundedRectangle(cornerRadius: SIMIRadius.inner, style: .continuous).fill(.black.opacity(0.62)))
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("camera-badge")
    }
}

/// Tile della home: 16:9, nome e stanza sotto. Select = schermo intero.
struct CameraTileView: View {
    let session: CameraSession
    @Environment(\.palette) private var palette

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            ZStack(alignment: .topLeading) {
                CameraSurface(session: session)
                CameraBadgeView(badge: session.badge).padding(16)
            }
            .aspectRatio(16 / 9, contentMode: .fit)
            .clipShape(RoundedRectangle(cornerRadius: SIMIRadius.card, style: .continuous))
            .mediaFocusFrame()
            Text(session.tile.room.map { "\(session.tile.name) · \($0)" } ?? session.tile.name)
                .font(SIMIFont.bodyStrong)
                .foregroundStyle(palette.ink)
                .lineLimit(1)
        }
    }
}

/// Camera a schermo intero: audio spento all'apertura, Select lo attiva,
/// Indietro torna alla tile da cui si è partiti (lo gestisce la home).
struct CameraFullscreenView: View {
    let entityId: String
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var scenePhase
    @State private var session: CameraSession?

    var body: some View {
        ZStack(alignment: .bottomLeading) {
            Color.black.ignoresSafeArea()
            if let session {
                CameraSurface(session: session, gravity: .resizeAspect).ignoresSafeArea()
                VStack(alignment: .leading, spacing: 16) {
                    CameraBadgeView(badge: session.badge)
                    Text(session.tile.room.map { "\(session.tile.name) · \($0)" } ?? session.tile.name)
                        .font(SIMIFont.headline)
                        .foregroundStyle(.white)
                    Button {
                        session.muted.toggle()
                    } label: {
                        Label(session.muted ? "Attiva l'audio" : "Disattiva l'audio",
                              systemImage: session.muted ? "speaker.slash.fill" : "speaker.wave.2.fill")
                            .font(SIMIFont.bodyStrong)
                    }
                    .accessibilityIdentifier("camera-audio")
                    .disabled(session.player == nil)
                }
                .padding(.horizontal, 80)
                .padding(.vertical, 60)
                .frame(maxWidth: .infinity, alignment: .leading)
                // Scrim locale sotto i testi: leggibili su qualunque immagine, il video resta intatto sopra.
                .background(
                    LinearGradient(colors: [.black.opacity(0), .black.opacity(0.72)], startPoint: .top, endPoint: .bottom)
                        .ignoresSafeArea())
            }
        }
        .accessibilityIdentifier("camera-fullscreen")
        .onAppear {
            // Budget a schermo intero: 1 flusso (`cameraBudget('tv').fullscreen`).
            let tile = model.cameraTile(for: entityId) ?? TvCameraTile(
                entityId: entityId, previewEntityId: entityId, previewAvailable: true, name: model.card(for: entityId)?.title ?? entityId,
                room: nil, unavailable: true, liveCapable: false, webRtcOnly: false, snapshotAt: nil)
            let next = CameraSession(tile: tile, model: model)
            session = next
            next.activate(.live)
        }
        .onDisappear {
            session?.activate(.off)
            session = nil
        }
        .onChange(of: scenePhase) { _, phase in
            session?.activate(phase == .active ? .live : .off)
        }
    }
}

/// Usato dall'avviso del campanello: stessa sessione del schermo intero.
struct CameraLiveView: View {
    let entityId: String
    var body: some View { CameraFullscreenView(entityId: entityId) }
}

extension View {
    /// Focus evidente anche sopra un video: anello d'accento, cornice chiara,
    /// sollevamento con ombra (unica deroga alle ombre: l'elemento a fuoco,
    /// HIG Focus and selection → tvOS).
    func mediaFocusFrame() -> some View { modifier(MediaFocusFrame()) }
}

private struct MediaFocusFrame: ViewModifier {
    @Environment(\.isFocused) private var focused
    @Environment(\.palette) private var palette

    func body(content: Content) -> some View {
        content
            .overlay(
                RoundedRectangle(cornerRadius: SIMIRadius.card, style: .continuous)
                    .strokeBorder(Color.white, lineWidth: focused ? 4 : 0))
            .overlay(
                RoundedRectangle(cornerRadius: SIMIRadius.card + 8, style: .continuous)
                    .strokeBorder(palette.accent, lineWidth: focused ? 6 : 0)
                    .padding(-10))
    }
}

/// Stile delle tile media (camere, «In riproduzione»): niente sfondo di sistema,
/// sollevamento contenuto e ombra solo a fuoco.
struct SIMIMediaButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        Lift(configuration: configuration)
    }

    private struct Lift: View {
        let configuration: Configuration
        @Environment(\.isFocused) private var focused

        var body: some View {
            configuration.label
                .scaleEffect(configuration.isPressed ? 0.98 : focused ? 1.05 : 1)
                .shadow(color: .black.opacity(focused ? 0.45 : 0), radius: focused ? 28 : 0, y: focused ? 18 : 0)
                .animation(.simi, value: focused)
                .animation(.simi, value: configuration.isPressed)
        }
    }
}
