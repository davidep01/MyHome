import SwiftUI

/// Cosa è aperto sopra la home.
enum HomeSheet: Identifiable, Equatable {
    case entity(String)
    case room(String)
    case nowPlaying
    case info(String)
    case settings
    case category(String)

    var id: String {
        switch self {
        case .entity(let id): "entity:\(id)"
        case .room(let key): "room:\(key)"
        case .nowPlaying: "now-playing"
        case .info(let key): "info:\(key)"
        case .settings: "settings"
        case .category(let id): "category:\(id)"
        }
    }
}

/// Bersagli di focus con identità STABILE (entity_id, chiavi del kernel): una
/// ricomposizione dei dati non sposta il focus, e all'uscita da un dettaglio
/// si torna esattamente da dove si era partiti.
enum HomeFocus: Hashable {
    case camera(String)
    case nowPlaying
    case info(String)
    case card(String)
    case room(String)
    case settings
}

extension HomeFocus {
    /// Bersagli della prima schermata (header, Telecamere, In riproduzione, In casa).
    var isFirstScreen: Bool {
        switch self {
        case .camera, .nowPlaying, .info, .settings: true
        case .card, .room: false
        }
    }
}

private struct CameraID: Identifiable { let id: String }

/// Home dell'Apple TV a sezioni (HIG tvOS: leggibile a 2–3 m, tutto
/// raggiungibile con direzioni/Seleziona/Indietro). Prima schermata senza
/// scorrimento: Telecamere, In riproduzione, In casa. Sotto: dispositivi e stanze.
struct HomeView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.palette) private var palette
    @Environment(\.scenePhase) private var scenePhase
    @State private var sheet: HomeSheet?
    @State private var fullscreen: CameraID?
    @State private var pool = CameraPool()
    @State private var visible = false
    @State private var artwork = ArtworkModel()
    @FocusState private var focus: HomeFocus?
    /// Ultimo bersaglio a fuoco (il focus diventa nil durante le transizioni).
    @State private var lastFocus: HomeFocus?
    /// Da dove si è aperto il dettaglio corrente: lì si torna con Indietro.
    @State private var returnFocus: HomeFocus?
    @State private var placedInitialFocus = false
    /// La prima schermata resta ferma: si scorre solo scendendo in Dispositivi/Stanze.
    @State private var scroll = ScrollPosition(edge: .top)

    /// Area utile dentro i margini sicuri di tvOS (HIG Layout → tvOS: 60 pt sopra/sotto, 80 ai lati).
    /// 30 pt meno dell'area utile (960): il sollevamento a fuoco della riga bassa
    /// resta dentro i margini e tvOS non ha motivo di scorrere.
    private static let firstScreenHeight: CGFloat = 930
    private static let spacing: CGFloat = 40

    var body: some View {
        ScrollView(.vertical) {
            VStack(alignment: .leading, spacing: 56) {
                firstScreen
                    .frame(height: Self.firstScreenHeight, alignment: .top)
                if let home = model.home {
                    StatusStrip(categories: home.categories ?? [], adesso: home.adesso ?? [],
                                category: { openSheet(.category($0)) }, entity: { openSheet(.entity($0)) })
                    if let sections = home.sections, !sections.isEmpty {
                        FavoriteSectionsView(sections: sections, focus: $focus) { openSheet(.entity($0)) }
                    } else if !home.hero.isEmpty {
                        SectionTitle("Dispositivi")
                        BentoGrid(home: home, focus: $focus, select: open, details: { openSheet(.entity($0)) })
                    }
                    if !home.rooms.isEmpty {
                        RoomsRow(rooms: home.rooms, focus: $focus) { openSheet(.room($0.key)) }
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .scrollClipDisabled()
        .scrollPosition($scroll)
        .background(palette.page.ignoresSafeArea())
        .sheet(item: $sheet, onDismiss: restoreFocus) { current in
            switch current {
            case .entity(let id): EntityDetailView(entityId: id)
            case .room(let key): RoomDetailView(roomKey: key, open: { sheet = .entity($0) })
            case .nowPlaying: NowPlayingDetailView()
            case .info(let key): HomeInfoDetailView(infoKey: key, open: { sheet = .entity($0) })
            case .settings: SettingsView()
            case .category(let id):
                CategoryDetailView(category: model.home?.categories?.first { $0.id == id }) { sheet = .entity($0) }
            }
        }
        .fullScreenCover(item: $fullscreen, onDismiss: restoreFocus) { camera in
            CameraFullscreenView(entityId: camera.id)
        }
        .onAppear {
            visible = true
            pool.attach(model)
            pool.update(tiles: model.cameraTiles)
            updateSuspension()
        }
        .onDisappear { visible = false; pool.setSuspended(true) }
        .onChange(of: model.guestMode) { _, _ in sheet = nil; fullscreen = nil }
        .onChange(of: model.cameraTiles) { _, tiles in pool.update(tiles: tiles) }
        .onChange(of: model.nowPlaying?.primary) { _, item in artwork.show(item, model: model) }
        .onChange(of: scenePhase) { updateSuspension() }
        .onChange(of: sheet) { updateSuspension() }
        .onChange(of: fullscreen?.id) { updateSuspension() }
        .onChange(of: focus) { _, value in
            guard let value else { return }
            lastFocus = value
            if value.isFirstScreen { withAnimation(.simi) { scroll.scrollTo(edge: .top) } }
        }
        .onChange(of: targets) { old, available in keepFocus(previous: old, available: available) }
        .task(id: defaultTarget) { placeInitialFocus() }
    }

    // MARK: - Prima schermata

    @ViewBuilder
    private var firstScreen: some View {
        VStack(alignment: .leading, spacing: 24) {
            StatusHeaderView(openSettings: { openSheet(.settings) }, focus: $focus)
            if let home = model.home {
                let tiles = home.cameraTiles ?? []
                if !tiles.isEmpty {
                    VStack(alignment: .leading, spacing: 24) {
                        SectionTitle("Telecamere")
                        CamerasRow(tiles: tiles, pool: pool, focus: $focus) { id in
                            returnFocus = .camera(id)
                            fullscreen = CameraID(id: id)
                        }
                    }
                    .onScrollVisibilityChange(threshold: 0.2) { pool.setSectionVisible($0) }
                }
                HStack(alignment: .top, spacing: Self.spacing) {
                    // 24 pt come «Telecamere»: una card alta a fuoco si solleva di ~18 pt
                    // per lato e con 12 pt copriva il titolo della sezione.
                    VStack(alignment: .leading, spacing: 24) {
                        SectionTitle("In riproduzione")
                        nowPlayingTile
                    }
                    .frame(maxWidth: .infinity)
                    VStack(alignment: .leading, spacing: 24) {
                        SectionTitle("In casa")
                        HomeInfoList(items: home.homeInfo ?? [], focus: $focus, select: selectInfo)
                    }
                    .frame(width: 680)
                }
                .frame(maxHeight: .infinity)
                .focusSection()
                if home.cameraTiles?.isEmpty ?? true, home.hero.isEmpty, home.nowPlaying?.primary == nil, home.homeInfo?.isEmpty ?? true {
                    EmptyHomeView()
                }
            } else if let error = model.kernelError {
                Label(error, systemImage: "exclamationmark.triangle")
                    .font(SIMIFont.body)
                    .foregroundStyle(palette.warn)
            } else {
                ProgressView("Carico la casa…").font(SIMIFont.body)
            }
        }
    }

    @ViewBuilder
    private var nowPlayingTile: some View {
        if let item = model.nowPlaying?.primary {
            Button { openSheet(.nowPlaying) } label: {
                NowPlayingTileView(item: item, others: max(0, (model.nowPlaying?.active.count ?? 1) - 1), artwork: artwork)
            }
            .buttonStyle(SIMIMediaButtonStyle())
            .focused($focus, equals: .nowPlaying)
            .accessibilityIdentifier("now-playing-tile")
            .accessibilityLabel([item.headline, item.secondLine, item.where].compactMap { $0 }.joined(separator: ", "))
            .accessibilityValue(artwork.image(for: item.contentKey) == nil ? "Senza copertina" : "Copertina")
            .onAppear { artwork.show(item, model: model) }
        } else {
            NowPlayingIdleView()
        }
    }

    // MARK: - Azioni

    private func openSheet(_ next: HomeSheet) {
        returnFocus = focus ?? lastFocus
        sheet = next
    }

    /// Select: l'azione diretta se c'è (luci, prese, scene), altrimenti i controlli.
    private func open(_ slot: HeroSlot) {
        guard let card = slot.card else { return }
        if card.hasDirectAction {
            model.runPrimary(card)
        } else {
            model.noteInteraction(card.entityId)
            openSheet(.entity(card.entityId))
        }
    }

    /// Una scena si attiva subito (come il tap sul kiosk); il resto apre il dettaglio.
    private func selectInfo(_ info: HomeInfo) {
        if info.kind == "scene", let action = info.action {
            model.run(action)
        } else if info.entityIds.count == 1, info.action == nil {
            openSheet(.entity(info.entityIds[0]))
        } else {
            openSheet(.info(info.key))
        }
    }

    // MARK: - Focus

    /// Bersagli presenti adesso, in ordine di lettura.
    private var targets: [HomeFocus] {
        guard let home = model.home else { return [] }
        var list: [HomeFocus] = (home.cameraTiles ?? []).map { .camera($0.entityId) }
        if home.nowPlaying?.primary != nil { list.append(.nowPlaying) }
        list += (home.homeInfo ?? []).map { .info($0.key) }
        list += home.hero.compactMap { $0.card == nil ? nil : .card($0.key) }
        list += home.rooms.map { .room($0.key) }
        return list
    }

    /// Prima camera; senza camere «In riproduzione»; poi «In casa».
    private var defaultTarget: HomeFocus? {
        guard let home = model.home else { return nil }
        if let first = home.cameraTiles?.first { return .camera(first.entityId) }
        if home.nowPlaying?.primary != nil { return .nowPlaying }
        if let first = home.homeInfo?.first { return .info(first.key) }
        return home.hero.first(where: { $0.card != nil }).map { .card($0.key) }
    }

    private func placeInitialFocus() {
        guard !placedInitialFocus, let target = defaultTarget else { return }
        placedInitialFocus = true
        Task {
            try? await Task.sleep(for: .milliseconds(80))
            if focus == nil || focus == .settings { focus = target }
        }
    }

    /// Se il bersaglio a fuoco sparisce (dispositivo spento, camera tolta), il
    /// focus va al vicino più prossimo nell'ordine di lettura, non all'inizio.
    private func keepFocus(previous: [HomeFocus], available: [HomeFocus]) {
        guard sheet == nil, fullscreen == nil, let last = lastFocus, last != .settings,
              !available.contains(last), let index = previous.firstIndex(of: last) else { return }
        let before = previous[..<index].reversed().first(where: available.contains)
        let after = previous[(index + 1)...].first(where: available.contains)
        if let next = after ?? before ?? available.first { focus = next }
    }

    private func restoreFocus() {
        let target = returnFocus
        returnFocus = nil
        guard let target else { return }
        Task {
            // tvOS riassegna il focus alla fine della transizione: si corregge subito dopo.
            try? await Task.sleep(for: .milliseconds(60))
            focus = targets.contains(target) || target == .settings ? target : (defaultTarget ?? target)
        }
    }

    private func updateSuspension() {
        pool.setSuspended(!visible || scenePhase != .active || sheet != nil || fullscreen != nil)
    }
}

/// Striscia unica sotto la prima schermata, ad altezza FISSA: prima le categorie
/// (stabili), poi «Adesso» (dinamico, in coda). Accendere o spegnere qualcosa
/// cambia le voci della striscia ma mai la posizione dei preferiti sotto: la
/// cornice resta anche quando è vuota. «Adesso» apre il dettaglio, non comanda.
struct StatusStrip: View {
    let categories: [HomeCategory]
    let adesso: [HeroSlot]
    let category: (String) -> Void
    let entity: (String) -> Void
    @Environment(\.palette) private var palette

    var body: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 28) {
                ForEach(categories) { item in
                    Button("\(item.label) · \(item.summary)") { category(item.id) }
                }
                if !adesso.isEmpty {
                    Text("Adesso")
                        .font(SIMIFont.bodyStrong)
                        .foregroundStyle(palette.inkSecondary)
                        .padding(.leading, categories.isEmpty ? 0 : 24)
                        .accessibilityAddTraits(.isHeader)
                    ForEach(adesso) { slot in
                        if let card = slot.card {
                            Button("\(card.title) · \(slot.reason)") { entity(card.entityId) }
                        } else if slot.key == "safety:more" {
                            // Voce riassuntiva («Altri 2 avvisi»): solo testo, non focalizzabile.
                            Text(slot.reason)
                                .font(SIMIFont.bodyStrong)
                                .foregroundStyle(palette.inkSecondary)
                        }
                    }
                }
            }.padding(.vertical, 16)
        }
        .frame(height: 120)
        .focusSection()
    }
}

struct SectionTitle: View {
    let text: String
    @Environment(\.palette) private var palette
    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text)
            .font(SIMIFont.bodyStrong)
            .foregroundStyle(palette.inkSecondary)
            .accessibilityAddTraits(.isHeader)
    }
}

/// Fino a 3 camere stanno nella prima schermata; le altre scorrono a destra e,
/// fuori vista, non tengono aperto alcun flusso.
private struct CamerasRow: View {
    let tiles: [TvCameraTile]
    let pool: CameraPool
    var focus: FocusState<HomeFocus?>.Binding
    let open: (String) -> Void

    private let spacing: CGFloat = 40

    var body: some View {
        GeometryReader { proxy in
            let width = (proxy.size.width - spacing * 2) / 3
            ScrollView(.horizontal) {
                HStack(spacing: spacing) {
                    ForEach(tiles) { tile in
                        if let session = pool.session(for: tile.entityId) {
                            Button { open(tile.entityId) } label: {
                                CameraTileView(session: session)
                            }
                            .buttonStyle(SIMIMediaButtonStyle())
                            .focused(focus, equals: .camera(tile.entityId))
                            .accessibilityIdentifier("camera-\(tile.entityId)")
                            .accessibilityLabel("\(tile.name), \(session.badge.label)")
                            .frame(width: width)
                            .onScrollVisibilityChange(threshold: 0.6) { pool.setVisible(tile.entityId, $0) }
                        }
                    }
                }
            }
            .scrollClipDisabled()
        }
        .frame(height: 350)
        .focusSection()
    }
}

private struct BentoGrid: View {
    let home: KernelHomeOutput
    var focus: FocusState<HomeFocus?>.Binding
    let select: (HeroSlot) -> Void
    let details: (String) -> Void
    @Environment(AppModel.self) private var model

    private let spacing: CGFloat = 40
    private let rowHeight: CGFloat = 250

    /// Righe con identità data dalle chiavi delle tessere, non dalla posizione.
    private var lines: [(id: String, slots: [HeroSlot])] {
        home.layout.lines.map { line in
            let slots = line.compactMap { home.hero.indices.contains($0) ? home.hero[$0] : nil }
            return (slots.map(\.key).joined(separator: "|"), slots)
        }
    }

    var body: some View {
        GeometryReader { geometry in
            let cols = CGFloat(max(1, home.layout.cols))
            let unit = (geometry.size.width - spacing * (cols - 1)) / cols
            VStack(alignment: .leading, spacing: spacing) {
                ForEach(lines, id: \.id) { line in
                    HStack(spacing: spacing) {
                        ForEach(line.slots) { slot in
                            tile(slot)
                                .frame(width: unit * CGFloat(slot.span) + spacing * CGFloat(slot.span - 1), height: rowHeight)
                        }
                    }
                }
            }
        }
        .frame(height: CGFloat(home.layout.lines.count) * rowHeight + CGFloat(max(0, home.layout.lines.count - 1)) * spacing)
        .focusSection()
    }

    @ViewBuilder
    private func tile(_ slot: HeroSlot) -> some View {
        if let card = slot.card {
            Button { select(slot) } label: {
                CardView(card: card, size: slot.size, reason: slot.reason, failed: model.failedEntityId == card.entityId)
            }
            .buttonStyle(SIMICardButtonStyle())
            .focused(focus, equals: .card(slot.key))
            .contextMenu {
                Button("Apri i controlli", systemImage: "slider.horizontal.3") { details(card.entityId) }
            }
        }
    }
}

/// La dashboard parte vuota (visibilità opt-in): lo dice, e dice dove si sceglie.
private struct EmptyHomeView: View {
    @Environment(\.palette) private var palette

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Nessun dispositivo in home")
                .font(SIMIFont.headline)
                .foregroundStyle(palette.ink)
            Text("Scegli cosa mostrare dalla regia di S.I.M.I., in Entità → Configura dispositivi. Le stesse scelte valgono per il tablet e per l'Apple TV.")
                .font(SIMIFont.body)
                .foregroundStyle(palette.inkSecondary)
                .frame(maxWidth: 1100, alignment: .leading)
        }
    }
}

private struct RoomsRow: View {
    let rooms: [RoomOverview]
    var focus: FocusState<HomeFocus?>.Binding
    let open: (RoomOverview) -> Void
    @Environment(\.palette) private var palette

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            SectionTitle("Stanze")
            ScrollView(.horizontal) {
                HStack(spacing: 32) {
                    ForEach(rooms) { room in
                        Button { open(room) } label: { RoomChip(room: room) }
                            .buttonStyle(SIMICardButtonStyle())
                            .focused(focus, equals: .room(room.key))
                    }
                }
                .padding(.vertical, 24)
            }
            .scrollClipDisabled()
        }
        .focusSection()
    }
}

private struct RoomChip: View {
    let room: RoomOverview
    @Environment(\.palette) private var palette

    private var activityKey: String {
        switch room.activity {
        case "media": "AnimEqualizer"
        case "heating": "AnimFlame"
        case "cooling": "AnimSnowflake"
        case "light": "AnimLightbulb"
        case "fan": "AnimFan"
        case "vacuum": "AnimBot"
        default: "Home"
        }
    }

    private var facts: String {
        if let summary = room.summary, !summary.isEmpty { return summary }
        var parts: [String] = []
        if room.lightsOn > 0 { parts.append(room.lightsOn == 1 ? "1 luce accesa" : "\(room.lightsOn) luci accese") }
        if let title = room.mediaTitle { parts.append(title) }
        if room.unlocked > 0 { parts.append("aperta") }
        if parts.isEmpty { parts.append(room.active > 0 ? "\(room.active) attivi" : "Tutto spento") }
        return parts.joined(separator: " · ")
    }

    var body: some View {
        HStack(spacing: 20) {
            CardIcon(key: activityKey, active: room.activity != nil, color: room.activity != nil ? palette.accent : palette.iconIdle, size: 36)
                .frame(width: 64, height: 64)
                .background(Circle().fill(palette.control))
            VStack(alignment: .leading, spacing: 4) {
                Text(room.title).font(SIMIFont.bodyStrong).foregroundStyle(palette.ink)
                Text(facts).font(SIMIFont.body).foregroundStyle(palette.inkSecondary).lineLimit(1)
            }
        }
        .padding(.horizontal, 28)
        .padding(.vertical, 20)
        .frame(minWidth: 360, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: SIMIRadius.card, style: .continuous).fill(palette.card))
        .overlay(RoundedRectangle(cornerRadius: SIMIRadius.card, style: .continuous).strokeBorder(palette.hairline))
    }
}
