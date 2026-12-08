import SwiftUI
import UIKit

/// Copertina «In riproduzione». Le regole sono quelle di `artworkLoader.ts`
/// (eseguite dal kernel): al cambio di contenuto la vecchia immagine sparisce
/// SUBITO, le risposte tardive del contenuto precedente sono scartate, se la
/// nuova tarda resta il segnaposto e si prova la sorgente successiva.
@MainActor
@Observable
final class ArtworkModel {
    private(set) var state = ArtworkState.initial
    private var images: [String: UIImage] = [:]
    private var order: [String] = []
    private var inFlight: ArtworkRequest?
    private var loadTask: Task<Void, Never>?
    private var ticker: Task<Void, Never>?
    private weak var model: AppModel?
    private var playerId = ""
    private var revision: String?
    /// Solo per i test: sostituisce la rete.
    var loader: ((ArtworkRequest) async -> UIImage?)?
    /// Solo per i test: richieste concluse (anche quelle scartate perché tardive).
    private(set) var settledRequests = 0

    /// Richiesta immutabile: contenuto, sorgente, URL finale e chiave di cache sono fissati
    /// PRIMA di partire, così una risposta tardiva non si salva mai sotto la revisione corrente.
    struct ArtworkRequest: Equatable, Sendable {
        let contentKey: String
        let source: String
        let cacheKey: String
        let url: URL?
    }

    /// Immagine visibile per QUESTO contenuto; nil = segnaposto.
    func image(for contentKey: String) -> UIImage? {
        guard state.contentKey == Self.reducerKey(contentKey, revision: revision), let url = state.shownUrl else { return nil }
        return images[cacheKey(for: url)]
    }

    var slow: Bool { state.slow }

    /// Chiave di cache = URL finale richiesto al proxy (include entità e revisione):
    /// lo stesso URL sorgente con revisione nuova non riusa la copertina vecchia.
    private func cacheKey(for source: String) -> String {
        Self.cacheKey(source: source, client: model?.client, playerId: playerId, revision: revision)
    }

    nonisolated static func cacheKey(source: String, client: BackendClient?, playerId: String, revision: String?) -> String {
        if source.hasPrefix("data:") { return source }
        guard let client else { return "\(playerId)|\(revision ?? "")|\(source)" }
        return client.imageURL(source, entityId: playerId, revision: revision).absoluteString
    }

    func show(_ item: NowPlaying?, model: AppModel) {
        guard let item else {
            show(contentKey: "", sources: [], playerId: playerId, revision: revision, model: model)
            return
        }
        show(contentKey: item.contentKey, sources: item.artwork?.sources ?? [], playerId: item.playerId, revision: item.artwork?.revision, model: model)
    }

    /// Per il riduttore una revisione nuova è un contenuto nuovo: la copertina vecchia sparisce
    /// subito e le risposte della revisione precedente vengono scartate.
    nonisolated static func reducerKey(_ contentKey: String, revision: String?) -> String {
        guard !contentKey.isEmpty, let revision, !revision.isEmpty else { return contentKey }
        return "\(contentKey)#\(revision)"
    }

    func show(contentKey: String, sources: [String], playerId: String, revision: String?, model: AppModel) {
        self.model = model
        self.playerId = playerId
        self.revision = revision
        dispatch([
            "type": .string("content"),
            "contentKey": .string(Self.reducerKey(contentKey, revision: revision)),
            "sources": .array(sources.map(JSONValue.string)),
            "now": .number(Self.nowMs),
        ])
    }

    private static var nowMs: Double { Date().timeIntervalSince1970 * 1000 }

    private func dispatch(_ event: [String: JSONValue]) {
        guard let kernel = model?.kernel else { return }
        let next = kernel.artworkReduce(state, event: event)
        if next != state { state = next }
        sync(kernel: kernel)
    }

    private func sync(kernel: KernelBridge) {
        if state.phase == "loading" { startTicker() } else { ticker?.cancel(); ticker = nil }
        guard let key = state.contentKey, let pending = kernel.artworkPendingUrl(state) else {
            loadTask?.cancel(); loadTask = nil; inFlight = nil
            return
        }
        let request = ArtworkRequest(contentKey: key, source: pending, cacheKey: cacheKey(for: pending),
                                     url: pending.hasPrefix("data:") ? nil : model?.client?.imageURL(pending, entityId: playerId, revision: revision))
        if inFlight == request { return }
        if images[request.cacheKey] != nil {
            inFlight = nil
            dispatch(["type": .string("loaded"), "contentKey": .string(key), "url": .string(pending)])
            return
        }
        inFlight = request
        // Non si annulla la richiesta precedente: se arriva tardi, il kernel la scarta.
        loadTask = Task { [weak self] in
            guard let self else { return }
            let image: UIImage?
            if let loader = self.loader { image = await loader(request) } else { image = await self.load(request) }
            defer { self.settledRequests += 1 }
            if self.inFlight == request { self.inFlight = nil }
            // Revisione cambiata nel frattempo: la risposta è scartata, nemmeno messa in cache
            // (con un tetto di tre immagini potrebbe espellere la copertina corrente).
            guard request.cacheKey == self.cacheKey(for: request.source) else { return }
            if let image {
                self.remember(image, for: request.cacheKey)
                self.dispatch(["type": .string("loaded"), "contentKey": .string(key), "url": .string(pending)])
            } else {
                self.dispatch(["type": .string("failed"), "contentKey": .string(key), "url": .string(pending), "now": .number(Self.nowMs)])
            }
        }
    }

    private func startTicker() {
        guard ticker == nil else { return }
        ticker = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(250))
                self?.dispatch(["type": .string("tick"), "now": .number(Self.nowMs)])
            }
        }
    }

    private func remember(_ image: UIImage, for url: String) {
        images[url] = image
        order.removeAll { $0 == url }
        order.append(url)
        while order.count > 3 { images[order.removeFirst()] = nil }
    }

    private func load(_ request: ArtworkRequest) async -> UIImage? {
        if request.source.hasPrefix("data:"), let comma = request.source.firstIndex(of: ",") {
            let payload = String(request.source[request.source.index(after: comma)...])
            return Data(base64Encoded: payload).flatMap { ImageDecoding.downscaled($0) }
        }
        guard let url = request.url, let client = model?.client, let (data, _) = try? await client.image(url) else { return nil }
        return ImageDecoding.downscaled(data)
    }
}

/// Testi della tile, per tipo di contenuto.
extension NowPlaying {
    /// Riga grande: per la TV lineare il programma, altrimenti il titolo.
    var headline: String { kind == "channel" ? (program ?? title) : title }

    /// Riga sotto: serie + episodio, artista · album, canale.
    var secondLine: String? {
        switch kind {
        case "episode":
            return [subtitle, episodeLabel].compactMap { $0 }.joined(separator: " · ").nilIfEmpty
        case "channel":
            return channel.flatMap { $0 == headline ? nil : $0 }
        default:
            return [subtitle, episodeLabel].compactMap { $0 }.joined(separator: " · ").nilIfEmpty
        }
    }

    var kindLabel: String {
        switch kind {
        case "movie": "Film"
        case "episode": "Serie TV"
        case "music": "Musica"
        case "channel": "TV"
        case "app": app ?? "App"
        default: "Contenuto"
        }
    }

    var placeholderSymbol: String {
        switch kind {
        case "movie": "film"
        case "episode": "tv"
        case "music": "music.note"
        case "channel": "antenna.radiowaves.left.and.right"
        default: "play.rectangle"
        }
    }

    var stateLabel: String {
        switch state {
        case "paused": "In pausa"
        case "buffering": "Caricamento…"
        default: "In riproduzione"
        }
    }

    /// Posizione attuale stimata (HA aggiorna `media_position` solo ai cambi).
    func position(at date: Date) -> Double? {
        guard let progress else { return nil }
        var position = progress.position
        if progress.playing, let text = progress.updatedAt, let updated = ISO8601DateFormatter.flexible(text) {
            position += max(0, date.timeIntervalSince(updated))
        }
        return min(max(0, position), progress.duration)
    }
}

extension String {
    var nilIfEmpty: String? { isEmpty ? nil : self }
}

extension ISO8601DateFormatter {
    static func flexible(_ text: String) -> Date? {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = formatter.date(from: text) { return date }
        formatter.formatOptions = [.withInternetDateTime]
        return formatter.date(from: text)
    }
}

func formatDuration(_ seconds: Double) -> String {
    let total = Int(seconds.rounded(.down))
    let h = total / 3600, m = (total % 3600) / 60, s = total % 60
    return h > 0 ? String(format: "%d:%02d:%02d", h, m, s) : String(format: "%d:%02d", m, s)
}

/// Copertina o segnaposto coerente col tipo (mai l'immagine del contenuto precedente).
struct ArtworkView: View {
    let item: NowPlaying
    let artwork: ArtworkModel
    @Environment(\.palette) private var palette

    var body: some View {
        ZStack {
            if let image = artwork.image(for: item.contentKey) {
                Image(uiImage: image).resizable().scaledToFill()
                    .accessibilityIdentifier("artwork-image")
            } else {
                palette.control
                Image(systemName: item.placeholderSymbol)
                    .font(.system(size: 72, weight: .light))
                    .foregroundStyle(palette.inkTertiary)
                    .accessibilityIdentifier("artwork-placeholder")
                if artwork.slow {
                    ProgressView().frame(maxHeight: .infinity, alignment: .bottom).padding(20)
                }
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: SIMIRadius.inner, style: .continuous))
    }
}

struct ProgressBarView: View {
    let item: NowPlaying
    @Environment(\.palette) private var palette

    var body: some View {
        if let progress = item.progress, progress.duration > 0 {
            TimelineView(.periodic(from: .now, by: 1)) { context in
                let position = item.position(at: context.date) ?? 0
                VStack(alignment: .leading, spacing: 8) {
                    GeometryReader { proxy in
                        ZStack(alignment: .leading) {
                            Capsule().fill(palette.control)
                            Capsule().fill(palette.accent)
                                .frame(width: proxy.size.width * CGFloat(position / progress.duration))
                        }
                    }
                    .frame(height: 8)
                    Text("\(formatDuration(position)) / \(formatDuration(progress.duration))")
                        .font(SIMIFont.body)
                        .monospacedDigit()
                        .foregroundStyle(palette.inkSecondary)
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Avanzamento")
        }
    }
}

/// Tile grande della home: copertina, titolo, episodio/canale, dispositivo.
struct NowPlayingTileView: View {
    let item: NowPlaying
    let others: Int
    let artwork: ArtworkModel
    @Environment(\.palette) private var palette

    var body: some View {
        HStack(alignment: .top, spacing: 32) {
            ArtworkView(item: item, artwork: artwork)
                .aspectRatio(item.artwork?.kind == "poster" ? 2 / 3 : item.artwork?.kind == "frame" ? 16 / 9 : 1, contentMode: .fit)
                .frame(maxWidth: item.artwork?.kind == "frame" ? 420 : nil)
            VStack(alignment: .leading, spacing: 10) {
                Text("\(item.stateLabel) · \(item.kindLabel)")
                    .font(SIMIFont.body)
                    .foregroundStyle(item.state == "playing" ? palette.accent : palette.inkSecondary)
                Text(item.headline)
                    .font(SIMIFont.headline)
                    .foregroundStyle(palette.ink)
                    .lineLimit(2)
                    .accessibilityIdentifier("now-playing-title")
                if let second = item.secondLine {
                    Text(second).font(SIMIFont.body).foregroundStyle(palette.inkSecondary).lineLimit(1)
                }
                Label(item.where, systemImage: item.kind == "music" ? "hifispeaker" : "tv")
                    .font(SIMIFont.bodyStrong)
                    .foregroundStyle(palette.ink)
                    .lineLimit(1)
                    .accessibilityIdentifier("now-playing-where")
                Spacer(minLength: 0)
                ProgressBarView(item: item)
                if others > 0 {
                    Text(others == 1 ? "Un altro player attivo" : "Altri \(others) player attivi")
                        .font(SIMIFont.body)
                        .foregroundStyle(palette.accent)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(28)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(RoundedRectangle(cornerRadius: SIMIRadius.card, style: .continuous).fill(palette.card))
        .overlay(RoundedRectangle(cornerRadius: SIMIRadius.card, style: .continuous).strokeBorder(palette.hairline))
        .mediaFocusFrame()
    }
}

/// Niente in riproduzione: lo dice, senza occupare un passo di focus.
struct NowPlayingIdleView: View {
    @Environment(\.palette) private var palette

    var body: some View {
        HStack(spacing: 24) {
            Image(systemName: "play.tv").font(.system(size: 56, weight: .light)).foregroundStyle(palette.inkTertiary)
            VStack(alignment: .leading, spacing: 8) {
                Text("Niente in riproduzione").font(SIMIFont.headline).foregroundStyle(palette.ink)
                Text("Quando un dispositivo suona, compare qui.").font(SIMIFont.body).foregroundStyle(palette.inkSecondary)
            }
        }
        .padding(28)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: SIMIRadius.card, style: .continuous).fill(palette.card))
    }
}

/// Dettaglio: scelta tra più player e i controlli che il player dichiara
/// (servizi `media_player` della allowlist del tablet).
struct NowPlayingDetailView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.palette) private var palette
    @State private var artwork = ArtworkModel()
    @FocusState private var focus: String?

    var body: some View {
        let set = model.nowPlaying
        VStack(alignment: .leading, spacing: 40) {
            if let item = set?.primary {
                HStack(alignment: .top, spacing: 48) {
                    ArtworkView(item: item, artwork: artwork)
                        .aspectRatio(item.artwork?.kind == "poster" ? 2 / 3 : item.artwork?.kind == "frame" ? 16 / 9 : 1, contentMode: .fit)
                        .frame(height: 420)
                    VStack(alignment: .leading, spacing: 14) {
                        Text("\(item.stateLabel) · \(item.kindLabel)").font(SIMIFont.body).foregroundStyle(palette.inkSecondary)
                        Text(item.headline).font(SIMIFont.title).foregroundStyle(palette.ink).lineLimit(2)
                            .accessibilityIdentifier("detail-title")
                        if let second = item.secondLine { Text(second).font(SIMIFont.body).foregroundStyle(palette.inkSecondary) }
                        Label(item.where, systemImage: item.kind == "music" ? "hifispeaker" : "tv")
                            .font(SIMIFont.bodyStrong).foregroundStyle(palette.ink)
                        ProgressBarView(item: item).frame(maxWidth: 900)
                        controls(item).padding(.top, 12)
                        if let error = model.actionError, model.failedEntityId == item.playerId {
                            Label(error, systemImage: "exclamationmark.triangle").font(SIMIFont.body).foregroundStyle(palette.danger)
                        }
                    }
                }
                .onAppear { artwork.show(item, model: model) }
                .onChange(of: item.contentKey) { artwork.show(item, model: model) }
            } else {
                Text("Niente in riproduzione").font(SIMIFont.title).foregroundStyle(palette.ink)
            }
            if let active = set?.active, active.count > 1 {
                VStack(alignment: .leading, spacing: 16) {
                    Text("Player attivi").font(SIMIFont.headline).foregroundStyle(palette.ink)
                    HStack(spacing: 24) {
                        ForEach(active) { player in
                            Button { model.selectPlayer(player.playerId) } label: {
                                VStack(alignment: .leading, spacing: 6) {
                                    Label(player.where, systemImage: player.playerId == set?.primary?.playerId ? "checkmark.circle.fill" : "circle")
                                        .font(SIMIFont.bodyStrong)
                                    Text(player.headline).font(SIMIFont.body).lineLimit(1)
                                }
                                .frame(minWidth: 360, alignment: .leading)
                            }
                            .accessibilityIdentifier("player-\(player.playerId)")
                        }
                    }
                }
                .focusSection()
            }
        }
        .padding(.horizontal, 80)
        .padding(.vertical, 60)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(palette.page.ignoresSafeArea())
        .defaultFocus($focus, "playpause")
    }

    @ViewBuilder
    private func controls(_ item: NowPlaying) -> some View {
        let playing = item.state == "playing"
        HStack(spacing: 24) {
            if item.controls.prev {
                Button("Precedente", systemImage: "backward.fill") { call(item, "media_previous_track") }.labelStyle(.iconOnly)
            }
            if playing ? item.controls.pause : item.controls.play {
                Button(playing ? "Pausa" : "Riproduci", systemImage: playing ? "pause.fill" : "play.fill") {
                    call(item, playing ? "media_pause" : "media_play", state: playing ? "paused" : "playing")
                }
                .focused($focus, equals: "playpause")
                .accessibilityIdentifier("media-playpause")
            }
            if item.controls.next {
                Button("Successivo", systemImage: "forward.fill") { call(item, "media_next_track") }.labelStyle(.iconOnly)
            }
            if item.controls.seek, let position = item.position(at: Date()) {
                Button("Indietro 15 secondi", systemImage: "gobackward.15") { seek(item, to: position - 15) }.labelStyle(.iconOnly)
                Button("Avanti 30 secondi", systemImage: "goforward.30") { seek(item, to: position + 30) }.labelStyle(.iconOnly)
            }
            if item.controls.stop {
                Button("Stop", systemImage: "stop.fill") { call(item, "media_stop", state: "idle") }.labelStyle(.iconOnly)
            }
            if item.controls.mute {
                let muted = model.entities[item.playerId]?.attribute("is_volume_muted")?.bool ?? false
                Button(muted ? "Riattiva audio" : "Muto", systemImage: muted ? "speaker.slash.fill" : "speaker.wave.2.fill") {
                    set(item, "volume_mute", ["is_volume_muted": .bool(!muted)])
                }
                .labelStyle(.iconOnly)
            }
            if item.controls.volume, let volume = model.entities[item.playerId]?.attribute("volume_level")?.number {
                Stepper2(label: "Volume", value: "\(Int((volume * 100).rounded()))%") {
                    set(item, "volume_set", ["volume_level": .number(max(0, ((volume - 0.05) * 100).rounded() / 100))])
                } plus: {
                    set(item, "volume_set", ["volume_level": .number(min(1, ((volume + 0.05) * 100).rounded() / 100))])
                }
            }
        }
        .font(SIMIFont.bodyStrong)
        .focusSection()
    }

    private func call(_ item: NowPlaying, _ service: String, state: String? = nil) {
        let entity = model.entities[item.playerId]
        Task {
            await model.perform(domain: "media_player", service: service, entityId: item.playerId,
                                optimistic: state.flatMap { entity?.with(state: $0) })
        }
    }

    private func set(_ item: NowPlaying, _ service: String, _ data: [String: JSONValue]) {
        let entity = model.entities[item.playerId]
        Task {
            await model.perform(domain: "media_player", service: service, entityId: item.playerId, data: data,
                                optimistic: entity?.with(attributes: data))
        }
    }

    private func seek(_ item: NowPlaying, to position: Double) {
        let target = max(0, min(item.progress?.duration ?? position, position))
        Task {
            await model.perform(domain: "media_player", service: "media_seek", entityId: item.playerId,
                                data: ["seek_position": .number(target)])
        }
    }
}
