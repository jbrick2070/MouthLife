import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 1.4 on the Mac pause card (web twin: tests/fkaLine.test.ts): the permanent Full Keyboard
/// Access line with one toggle that works both ways without leaving the stage, and "Why?". Mac only:
/// iPhone and iPad have no keyboard play in this release. The pause card is SwiftUI in the app
/// target, so it is read as source here; the offscreen harness presses the toggle (X2b).
final class ControlsPauseCardTests: XCTestCase {
    static let whyBody = "On a Mac, Full Keyboard Access uses Space to press the selected item, so Space may not reach the game. Turn on Scrub automatically, and moving will scrub. You can also keep Full Keyboard Access and play with Pass-Through: press Control-Option-Command-P to turn it on and again to turn it off. Or change its Select key in System Settings, Accessibility, Keyboard. MouthLife never changes your system settings."

    private func hudSource() throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent("native-apple/MouthLifeApp/UI/ArcadeHudView.swift"), encoding: .utf8)
    }

    func testThePauseCardCarriesTheLineOnTheMacOnly() throws {
        let src = try hudSource()
        let line = try XCTUnwrap(src.range(of: "private var fkaLine: some View"))
        let mac = try XCTUnwrap(src.range(of: "#if os(macOS)", options: .backwards, range: src.startIndex..<line.lowerBound))
        let closing = src.range(of: "#endif", range: mac.upperBound..<line.lowerBound)
        XCTAssertNil(closing, "fkaLine is declared inside #if os(macOS)")
        for english in ["Space not scrubbing?", "Auto-scrub is on. Moving scrubs.", "✓ Scrub automatically: ON", "Scrub automatically: OFF", "Why?", Self.whyBody] {
            XCTAssertTrue(src.contains("\"\(english)\""), english)
        }
        XCTAssertTrue(src.contains("onSetAutoScrub(!autoScrubOn)"), "the toggle works both ways")
    }

    func testTheCoordinatorWiresTheToggleToTheSetting() throws {
        let root = try String(contentsOf: ControlMergeTests.root.appendingPathComponent("native-apple/MouthLifeApp/UI/RootContentView.swift"), encoding: .utf8)
        XCTAssertTrue(root.contains("onSetAutoScrub: { on in coordinator.setScrubWhileMoving(on) }"))
    }

    func testEveryLanguageTranslatesTheLine() {
        for code in ["de", "es", "fr", "ja", "ko", "pt", "zh"] {
            let json = L10nCatalogs.json(for: code) ?? ""
            let catalog = (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [String: String] ?? [:]
            for english in ["Space not scrubbing?", "Auto-scrub is on. Moving scrubs.", "Why?", Self.whyBody] {
                let tr = catalog[english]
                XCTAssertNotNil(tr, "\(code): \(english)")
                XCTAssertNotEqual(tr, english, "\(code): \(english)")
            }
        }
    }
}
