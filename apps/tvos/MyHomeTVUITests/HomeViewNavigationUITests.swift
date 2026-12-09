import XCTest

/// Smoke test v2 senza mutazioni HA. Richiede un backend di prova esplicito.
@MainActor
final class HomeViewNavigationUITests: XCTestCase {
    func testTabsRemainNavigableWithoutFaces() async throws {
        let env = ProcessInfo.processInfo.environment
        guard let server = env["SIMI_QA_SERVER"] else { throw XCTSkip("SIMI_QA_SERVER non impostato") }
        let app = XCUIApplication()
        app.launchArguments = ["-serverURL", server]
        if let appearance = env["SIMI_APPEARANCE"] { app.launchEnvironment["SIMI_APPEARANCE"] = appearance }
        app.launch()
        let cameras = app.buttons["Videocamere"]
        XCTAssertTrue(app.buttons["Casa"].waitForExistence(timeout: 20), app.debugDescription)
        XCTAssertTrue(cameras.exists)
        XCTAssertTrue(app.buttons["Controlli"].exists)
        // La home è una sola: nessuna scheda Quadranti.
        XCTAssertFalse(app.buttons["Quadranti"].exists)
        let homeShot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        homeShot.name = "HomeView-casa-\(env["SIMI_APPEARANCE"] ?? "system")"
        homeShot.lifetime = .keepAlways
        add(homeShot)
        let remote = XCUIRemote.shared
        // La barra nativa si raggiunge dal contenuto con Su, poi Destra.
        for _ in 0..<8 {
            if app.buttons["Casa"].hasFocus || cameras.hasFocus { break }
            remote.press(.up)
            try await Task.sleep(for: .milliseconds(200))
        }
        for _ in 0..<4 {
            if cameras.hasFocus { break }
            remote.press(.right)
            try await Task.sleep(for: .milliseconds(200))
        }
        XCTAssertTrue(cameras.hasFocus, app.debugDescription)
        XCTAssertEqual(app.state, .runningForeground)
    }
}
