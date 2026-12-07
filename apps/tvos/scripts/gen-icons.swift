#!/usr/bin/env swift
// Genera le icone tvOS (a strati, con parallasse) e le immagini Top Shelf dal
// marchio S.I.M.I. esistente (docs/brand/simi-logo-master.webp).
// Uso (dalla radice del repository):  swift apps/tvos/scripts/gen-icons.swift
//
// Regole del marchio (CLAUDE.md §7 "Brand"): il logo non si ricolora né si
// deforma; dove c'è spazio (Top Shelf) va con il nome S.I.M.I. sotto. Sull'icona
// il nome lo scrive tvOS sotto la tessera (CFBundleDisplayName).
// Misure: HIG → App icons → tvOS (400×240 pt, livelli separati) e Top Shelf.

import AppKit

let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
let master = root.appendingPathComponent("docs/brand/simi-logo-master.webp")
let catalog = root.appendingPathComponent("apps/tvos/MyHomeTV/Resources/Assets.xcassets")
let brand = catalog.appendingPathComponent("App Icon & Top Shelf Image.brandassets")

guard let logo = NSImage(contentsOf: master) else { fatalError("marchio non trovato: \(master.path)") }

// --canvas-page di src/index.css (appearance chiara): lo sfondo del prodotto.
let parchment = NSColor(srgbRed: 0.9608, green: 0.9608, blue: 0.9686, alpha: 1)
// --ink (#1d1d1f) per il nome.
let ink = NSColor(srgbRed: 0.1137, green: 0.1137, blue: 0.1216, alpha: 1)

func render(width: Int, height: Int, draw: (CGRect) -> Void) -> Data {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: width, pixelsHigh: height, bitsPerSample: 8,
                               samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
                               bytesPerRow: 0, bitsPerPixel: 0)!
    rep.size = NSSize(width: width, height: height)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    NSGraphicsContext.current?.imageInterpolation = .high
    draw(CGRect(x: 0, y: 0, width: width, height: height))
    NSGraphicsContext.restoreGraphicsState()
    return rep.representation(using: .png, properties: [:])!
}

/// Logo centrato, proporzioni intatte, alto `fraction` del riquadro.
func drawLogo(in rect: CGRect, fraction: CGFloat, centerY: CGFloat? = nil) {
    let h = rect.height * fraction
    let w = h * logo.size.width / logo.size.height
    let y = (centerY ?? rect.midY) - h / 2
    logo.draw(in: CGRect(x: rect.midX - w / 2, y: y, width: w, height: h))
}

func write(_ data: Data, _ path: URL) {
    try! FileManager.default.createDirectory(at: path.deletingLastPathComponent(), withIntermediateDirectories: true)
    try! data.write(to: path)
}

func json(_ object: Any, _ path: URL) {
    let data = try! JSONSerialization.data(withJSONObject: object, options: [.prettyPrinted, .sortedKeys])
    write(data, path)
}

let info: [String: Any] = ["author": "xcode", "version": 1]

func imageStack(_ name: String, width: Int, height: Int, scales: [Int]) {
    let stack = brand.appendingPathComponent("\(name).imagestack")
    json(["info": info, "layers": [["filename": "Front.imagestacklayer"], ["filename": "Back.imagestacklayer"]]],
         stack.appendingPathComponent("Contents.json"))
    for layer in ["Front", "Back"] {
        let dir = stack.appendingPathComponent("\(layer).imagestacklayer")
        json(["info": info], dir.appendingPathComponent("Contents.json"))
        let set = dir.appendingPathComponent("Content.imageset")
        var images: [[String: Any]] = []
        for scale in scales {
            let file = "\(layer.lowercased())@\(scale)x.png"
            let data = render(width: width * scale, height: height * scale) { rect in
                if layer == "Back" {
                    parchment.setFill()
                    rect.fill()
                } else {
                    // Il livello anteriore resta trasparente: tvOS lo fa fluttuare sul fondo.
                    drawLogo(in: rect, fraction: 0.8)
                }
            }
            write(data, set.appendingPathComponent(file))
            images.append(["filename": file, "idiom": "tv", "scale": "\(scale)x"])
        }
        json(["images": images, "info": info], set.appendingPathComponent("Contents.json"))
    }
}

func topShelf(_ name: String, width: Int, height: Int) {
    let set = brand.appendingPathComponent("\(name).imageset")
    var images: [[String: Any]] = []
    for scale in [1, 2] {
        let file = "topshelf@\(scale)x.png"
        let data = render(width: width * scale, height: height * scale) { rect in
            parchment.setFill()
            rect.fill()
            // Logo + nome S.I.M.I. sotto, sempre insieme.
            drawLogo(in: rect, fraction: 0.46, centerY: rect.midY + rect.height * 0.1)
            let size = rect.height * 0.085
            let text = NSAttributedString(string: "S.I.M.I.", attributes: [
                .font: NSFont.systemFont(ofSize: size, weight: .semibold),
                .foregroundColor: ink,
                .kern: size * 0.04,
            ])
            let bounds = text.size()
            text.draw(at: CGPoint(x: rect.midX - bounds.width / 2, y: rect.midY - rect.height * 0.27))
        }
        write(data, set.appendingPathComponent(file))
        images.append(["filename": file, "idiom": "tv", "scale": "\(scale)x"])
    }
    json(["images": images, "info": info], set.appendingPathComponent("Contents.json"))
}

try? FileManager.default.removeItem(at: brand)
json(["info": info], catalog.appendingPathComponent("Contents.json"))
imageStack("App Icon", width: 400, height: 240, scales: [1, 2])
imageStack("App Icon - App Store", width: 1280, height: 768, scales: [1])
topShelf("Top Shelf Image", width: 1920, height: 720)
topShelf("Top Shelf Image Wide", width: 2320, height: 720)
json([
    "assets": [
        ["filename": "App Icon - App Store.imagestack", "idiom": "tv", "role": "primary-app-icon", "size": "1280x768"],
        ["filename": "App Icon.imagestack", "idiom": "tv", "role": "primary-app-icon", "size": "400x240"],
        ["filename": "Top Shelf Image Wide.imageset", "idiom": "tv", "role": "top-shelf-image-wide", "size": "2320x720"],
        ["filename": "Top Shelf Image.imageset", "idiom": "tv", "role": "top-shelf-image", "size": "1920x720"],
    ],
    "info": info,
], brand.appendingPathComponent("Contents.json"))
print("icone tvOS → \(brand.path)")

// ── Icone dell'add-on tvsign per Home Assistant (icon.png 128², logo.png 250×100) ──
// Stesso marchio, con il glifo "tv" (SF Symbols) in Action Blue: è il
// "pezzo Apple TV" della suite S.I.M.I., non un prodotto diverso.
let addon = root.appendingPathComponent("ha-addon-tvsign")
let actionBlue = NSColor(srgbRed: 0, green: 0.4, blue: 0.8, alpha: 1)

func drawTvBadge(center: CGPoint, diameter: CGFloat) {
    let circle = NSBezierPath(ovalIn: CGRect(x: center.x - diameter / 2, y: center.y - diameter / 2, width: diameter, height: diameter))
    actionBlue.setFill()
    circle.fill()
    let config = NSImage.SymbolConfiguration(pointSize: diameter * 0.5, weight: .semibold)
        .applying(NSImage.SymbolConfiguration(paletteColors: [.white]))
    if let glyph = NSImage(systemSymbolName: "tv", accessibilityDescription: nil)?.withSymbolConfiguration(config) {
        let s = glyph.size
        glyph.draw(in: CGRect(x: center.x - s.width / 2, y: center.y - s.height / 2, width: s.width, height: s.height))
    }
}

write(render(width: 256, height: 256) { rect in
    drawLogo(in: rect.insetBy(dx: 8, dy: 8), fraction: 0.86)
    drawTvBadge(center: CGPoint(x: rect.maxX - 56, y: rect.minY + 56), diameter: 92)
}, addon.appendingPathComponent("icon.png"))

write(render(width: 500, height: 200) { rect in
    let mark = CGRect(x: 10, y: 10, width: 180, height: 180)
    drawLogo(in: mark, fraction: 0.9)
    drawTvBadge(center: CGPoint(x: mark.maxX - 28, y: mark.minY + 32), diameter: 60)
    let title = NSAttributedString(string: "S.I.M.I.", attributes: [
        .font: NSFont.systemFont(ofSize: 58, weight: .semibold), .foregroundColor: ink])
    title.draw(at: CGPoint(x: 210, y: 92))
    let subtitle = NSAttributedString(string: "tvsign · Apple TV", attributes: [
        .font: NSFont.systemFont(ofSize: 30, weight: .regular), .foregroundColor: ink.withAlphaComponent(0.6)])
    subtitle.draw(at: CGPoint(x: 212, y: 48))
}, addon.appendingPathComponent("logo.png"))
print("icone add-on → \(addon.path)")
