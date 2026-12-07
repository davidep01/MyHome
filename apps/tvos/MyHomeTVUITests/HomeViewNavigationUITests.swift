import XCTest

/// Smoke test v2 senza mutazioni HA. Richiede un backend di prova esplicito.
@MainActor
final class HomeViewNavigationUITests: XCTestCase {
    func testTabsAndFacesRemainNavigable() async throws {
        let env = ProcessInfo.processInfo.environment
        guard let server = env["SIMI_QA_SERVER"] else { throw XCTSkip("SIMI_QA_SERVER non impostato") }
        let app = XCUIApplication()
        app.launchArguments = ["-serverURL", server]
        if let appearance = env["SIMI_APPEARANCE"] { app.launchEnvironment["SIMI_APPEARANCE"] = appearance }
        app.launch()
        let faces = app.buttons["Quadranti"]
        XCTAssertTrue(faces.waitForExistence(timeout: 20), app.debugDescription)
        XCTAssertTrue(app.buttons["Casa"].exists)
        XCTAssertTrue(app.buttons["Videocamere"].exists)
        XCTAssertTrue(app.buttons["Controlli"].exists)
        let homeShot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        homeShot.name = "HomeView-casa-\(env["SIMI_APPEARANCE"] ?? "system")"
        homeShot.lifetime = .keepAlways
        add(homeShot)
        let remote = XCUIRemote.shared
        // La barra nativa si raggiunge dal contenuto con Su, poi Destra.
        for _ in 0..<8 {
            if app.buttons["Casa"].hasFocus || faces.hasFocus { break }
            remote.press(.up)
            try await Task.sleep(for: .milliseconds(200))
        }
        for _ in 0..<4 {
            if faces.hasFocus { break }
            remote.press(.right)
            try await Task.sleep(for: .milliseconds(200))
        }
        XCTAssertTrue(faces.hasFocus, app.debugDescription)
        remote.press(.select)
        XCTAssertTrue(app.buttons["Successivo"].waitForExistence(timeout: 10), app.debugDescription)
        XCTAssertLessThanOrEqual(app.buttons["Successivo"].frame.maxY, app.windows.firstMatch.frame.maxY)
        let screenshot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        screenshot.name = "HomeView-quadranti-\(env["SIMI_APPEARANCE"] ?? "system")"
        screenshot.lifetime = .keepAlways
        add(screenshot)
        XCTAssertEqual(app.state, .runningForeground)
    }
}
