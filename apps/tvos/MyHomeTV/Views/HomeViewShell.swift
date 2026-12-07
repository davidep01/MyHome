import SwiftUI

/// HomeView nativa: la geometria e i contenuti arrivano dal kernel condiviso.
struct HomeViewShell: View {
    @Environment(AppModel.self) private var model
    @State private var selection = "home"

    var body: some View {
        TabView(selection: $selection) {
            Tab("Casa", systemImage: "house", value: "home") { HomeView() }
            Tab("Quadranti", systemImage: "square.grid.2x2", value: "faces") { FacesView() }
            if !model.guestMode {
                Tab("Videocamere", systemImage: "video", value: "cameras") { CamerasPage() }
            }
            Tab("Controlli", systemImage: "switch.2", value: "controls") { ControlsPage() }
        }
        .environment(\.tileAppearance, model.home?.appearance ?? TileAppearanceModel(mode: "auto", tint: "blue"))
        .onChange(of: model.guestMode) { _, guest in
            if guest && selection == "cameras" { selection = "home" }
        }
    }
}

/// Posizioni bento già calcolate dal kernel: la L mantiene le due righe.
struct FavoriteSectionsView: View {
    let sections: [FavoriteSection]
    var focus: FocusState<HomeFocus?>.Binding
    let open: (String) -> Void
    @Environment(AppModel.self) private var model

    var body: some View {
        ForEach(sections) { section in
            VStack(alignment: .leading, spacing: 24) {
                SectionTitle(section.title)
                GeometryReader { geometry in
                    let gap: CGFloat = 32
                    let height: CGFloat = 230
                    let unit = (geometry.size.width - gap * CGFloat(section.cols - 1)) / CGFloat(section.cols)
                    ZStack(alignment: .topLeading) {
                        ForEach(section.items) { item in
                            if let card = item.card {
                                Button {
                                    if card.hasDirectAction { model.runPrimary(card) }
                                    else { open(card.entityId) }
                                } label: {
                                    CardView(card: card, size: item.size, failed: model.failedEntityId == card.entityId)
                                }
                                .buttonStyle(SIMICardButtonStyle())
                                .frame(width: unit * CGFloat(item.span) + gap * CGFloat(item.span - 1),
                                       height: height * CGFloat(item.rowSpan) + gap * CGFloat(item.rowSpan - 1))
                                .offset(x: CGFloat(item.col) * (unit + gap), y: CGFloat(item.row) * (height + gap))
                                .onLongPressGesture { open(card.entityId) }
                                .focused(focus, equals: .card(item.key))
                                .accessibilityIdentifier("favorite-\(card.entityId)")
                            }
                        }
                    }
                }
                .frame(height: CGFloat(section.rows) * 230 + CGFloat(max(0, section.rows - 1)) * 32)
            }
            .focusSection()
        }
    }
}

private struct DetailID: Identifiable { let id: String }

struct FacesView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.palette) private var palette
    @State private var selectedId: String?
    @State private var detail: DetailID?
    private var faces: [FaceModel] { model.home?.faces ?? [] }
    private var index: Int { faces.firstIndex { $0.id == selectedId } ?? 0 }

    var body: some View {
        VStack(spacing: 24) {
            if let face = faces.first(where: { $0.id == selectedId }) ?? faces.first {
                FacePage(face: face) { detail = DetailID(id: $0) }
                    .id(face.id)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                HStack(spacing: 32) {
                    Button("Precedente", systemImage: "chevron.left") { selectedId = faces[index - 1].id }
                        .disabled(index == 0)
                    Text("\(face.title) · \(index + 1) di \(faces.count)")
                        .font(SIMIFont.body).foregroundStyle(palette.ink)
                    Button("Successivo", systemImage: "chevron.right") { selectedId = faces[index + 1].id }
                        .disabled(index + 1 >= faces.count)
                }
            } else { ProgressView("Carico i quadranti…") }
        }
        .padding(.horizontal, 40).padding(.bottom, 40)
        .background(palette.page.ignoresSafeArea())
        .onAppear { if selectedId == nil { selectedId = model.preferredFaceId ?? faces.first?.id } }
        .onChange(of: model.guestMode) { _, _ in detail = nil }
        .sheet(item: $detail) { EntityDetailView(entityId: $0.id) }
    }
}

private struct FacePage: View {
    let face: FaceModel
    let open: (String) -> Void
    @Environment(AppModel.self) private var model
    @Environment(\.palette) private var palette

    var body: some View {
        switch face.kind {
        case "clock": ClockFaceView(analog: face.style == "analog")
        case "homeCamera": CamerasPage(cameraIds: face.cameraIds, snapshotsOnly: true)
        case "photos":
            if let path = face.photoUrl { PhotoFaceView(path: path) }
        case "homeModular":
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 32), count: face.cols), spacing: 32) {
                ForEach(face.slots) { slot in
                    if let card = slot.card {
                        Button {
                            if card.hasDirectAction { model.runPrimary(card) } else { open(card.entityId) }
                        } label: {
                            if card.entityId.hasPrefix("camera.") { CameraSnapshotTile(entityId: card.entityId) }
                            else { CardView(card: card, size: "M", failed: model.failedEntityId == card.entityId) }
                        }
                            .buttonStyle(SIMICardButtonStyle())
                            .frame(height: 270)
                            .onLongPressGesture { open(card.entityId) }
                    }
                }
            }
        default:
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 40), count: face.cols), spacing: 40) {
                ForEach(face.widgets) { widget in
                    if widget.id == "clock" { ClockFaceView(analog: false).frame(height: 260) }
                    else if let id = widget.entityId {
                        Button { open(id) } label: { info(widget) }.buttonStyle(.plain)
                    } else { info(widget) }
                }
            }
        }
    }

    private func info(_ widget: FaceModel.Widget) -> some View {
        VStack(spacing: 16) {
            Text(widget.title).font(SIMIFont.body).foregroundStyle(palette.inkSecondary)
            Text(widget.value).font(SIMIFont.title).foregroundStyle(palette.ink).multilineTextAlignment(.center)
        }.frame(maxWidth: .infinity, minHeight: 230)
    }
}

private struct ClockFaceView: View {
    let analog: Bool
    @Environment(\.palette) private var palette
    var body: some View {
        TimelineView(.everyMinute) { context in
            VStack(spacing: 24) {
                if analog {
                    let parts = Calendar.current.dateComponents([.hour, .minute], from: context.date)
                    ZStack {
                        Circle().stroke(palette.hairline, lineWidth: 3)
                        ForEach(0..<12) { mark in
                            Capsule().fill(palette.inkSecondary).frame(width: 4, height: 18)
                                .offset(y: -175).rotationEffect(.degrees(Double(mark) * 30))
                        }
                        Capsule().fill(palette.ink).frame(width: 9, height: 110).offset(y: -50)
                            .rotationEffect(.degrees(Double((parts.hour ?? 0) % 12) * 30 + Double(parts.minute ?? 0) / 2))
                        Capsule().fill(palette.accent).frame(width: 6, height: 150).offset(y: -70)
                            .rotationEffect(.degrees(Double(parts.minute ?? 0) * 6))
                    }.frame(width: 390, height: 390)
                } else {
                    Text(context.date, format: .dateTime.hour().minute().locale(Locale(identifier: "it_IT")))
                        .font(SIMIFont.clock).monospacedDigit().foregroundStyle(palette.ink)
                }
                Text(context.date, format: .dateTime.weekday(.wide).day().month(.wide).locale(Locale(identifier: "it_IT")))
                    .font(SIMIFont.body).foregroundStyle(palette.inkSecondary)
            }.frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}

private struct PhotoFaceView: View {
    let path: String
    @Environment(AppModel.self) private var model
    @State private var image: UIImage?
    var body: some View {
        Group {
            if let image { Image(uiImage: image).resizable().scaledToFit() }
            else { ProgressView("Carico la foto…") }
        }
        .task(id: path) {
            guard !model.guestMode, let client = model.client else { return }
            image = nil
            if let (data, _) = try? await client.image(client.url(path)), !Task.isCancelled { image = UIImage(data: data) }
        }
    }
}

struct CamerasPage: View {
    var cameraIds: [String]? = nil
    var snapshotsOnly = false
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var scenePhase
    @State private var pool = CameraPool()
    @State private var visible = false
    @State private var fullscreen: DetailID?
    private var tiles: [TvCameraTile] { model.cameraTiles.filter { cameraIds == nil || cameraIds!.contains($0.entityId) } }

    var body: some View {
        ScrollView {
            if tiles.isEmpty { Text("Nessuna videocamera configurata").font(SIMIFont.body).padding(60) }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 32), count: 3), spacing: 40) {
                ForEach(tiles) { tile in
                    if let session = pool.session(for: tile.entityId) {
                        Button { fullscreen = DetailID(id: tile.entityId) } label: { CameraTileView(session: session) }
                            .buttonStyle(SIMIMediaButtonStyle())
                            .onScrollVisibilityChange(threshold: 0.6) { pool.setVisible(tile.entityId, $0) }
                    }
                }
            }.padding(40)
        }
        .onAppear { visible = true; pool.attach(model); pool.setSnapshotsOnly(snapshotsOnly); pool.update(tiles: tiles); pool.setSuspended(false) }
        .onDisappear { visible = false; pool.setSuspended(true) }
        .onChange(of: tiles) { _, next in pool.update(tiles: next) }
        .onChange(of: scenePhase) { _, phase in pool.setSuspended(!visible || phase != .active || fullscreen != nil) }
        .onChange(of: fullscreen?.id) { _, value in pool.setSuspended(!visible || value != nil || scenePhase != .active) }
        .fullScreenCover(item: $fullscreen) { CameraFullscreenView(entityId: $0.id) }
    }
}

struct ControlsPage: View {
    @Environment(AppModel.self) private var model
    @Environment(\.palette) private var palette
    @State private var sheet: DetailID?
    @State private var settings = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 40) {
                Text("Controlli").font(SIMIFont.title)
                if let lights = model.home?.categories?.first(where: { $0.id == "lights" }), lights.activeCount > 0 {
                    Button("Spegni tutte le luci", systemImage: "lightbulb.slash") {
                        model.run(InsightAction(label: "Spegni tutte", domain: "homeassistant", service: "turn_off", entityIds: lights.entityIds.filter { model.entities[$0]?.state == "on" }))
                    }
                }
                if let id = model.guestModeEntityId {
                    if model.guestMode {
                        HoldButton(title: "Esci dalla modalità ospiti", systemImage: "person.crop.circle.badge.checkmark", duration: 2) { toggleGuest(id, active: false) }
                    } else {
                        Button("Attiva modalità ospiti", systemImage: "person.2") { toggleGuest(id, active: true) }
                    }
                }
                if let scenes = model.home?.scenes, !scenes.isEmpty {
                    SectionTitle("Scene")
                    ForEach(scenes, id: \.entityId) { card in
                        Button(card.title, systemImage: "sparkles") { model.runPrimary(card) }
                    }
                }
                SectionTitle("In casa")
                ForEach(model.homeInfo) { info in
                    Button {
                        if let action = info.action { model.run(action) }
                        else if let id = info.entityIds.first { sheet = DetailID(id: id) }
                    } label: { Text([info.title, info.detail].compactMap { $0 }.joined(separator: " · ")) }
                }
                Text("Aspetto widget e quadranti si personalizzano dal tablet o dalla regia.")
                    .font(SIMIFont.body).foregroundStyle(palette.inkSecondary)
                if !model.guestMode { Button("Impostazioni", systemImage: "gearshape") { settings = true } }
            }.padding(60).frame(maxWidth: .infinity, alignment: .leading)
        }
        .background(palette.page.ignoresSafeArea())
        .sheet(item: $sheet) { EntityDetailView(entityId: $0.id) }
        .sheet(isPresented: $settings) { SettingsView() }
        .onChange(of: model.guestMode) { _, _ in sheet = nil; settings = false }
    }
    private func toggleGuest(_ id: String, active: Bool) {
        Task { await model.perform(domain: "input_boolean", service: active ? "turn_on" : "turn_off", entityId: id,
                                   optimistic: model.entities[id]?.with(state: active ? "on" : "off")) }
    }
}

struct CategoryDetailView: View {
    let category: HomeCategory?
    let open: (String) -> Void
    @Environment(AppModel.self) private var model
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 32) {
                Text(category?.label ?? "Categoria").font(SIMIFont.title)
                ForEach(category?.entityIds ?? [], id: \.self) { id in
                    if let card = model.card(for: id) {
                        Button { open(id) } label: { CardView(card: card) }
                            .buttonStyle(SIMICardButtonStyle()).frame(height: 230)
                    }
                }
            }.padding(60)
        }
    }
}

/// Home Modular: mai un player in una tessera, soltanto l'istantanea con il suo orario.
private struct CameraSnapshotTile: View {
    let entityId: String
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var phase
    @State private var session: CameraSession?
    @State private var visible = false
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let session {
                CameraSurface(session: session).frame(height: 190)
                    .clipShape(RoundedRectangle(cornerRadius: SIMIRadius.card))
                Text("\(session.tile.name) · \(session.badge.label)").font(SIMIFont.body).lineLimit(1)
            }
        }
        .onAppear {
            visible = true
            if let tile = model.cameraTile(for: entityId) {
                let next = CameraSession(tile: tile, model: model)
                session = next
                next.activate(.snapshot)
            }
        }
        .onDisappear { visible = false; session?.activate(.off) }
        .onChange(of: phase) { _, value in session?.activate(visible && value == .active ? .snapshot : .off) }
    }
}
