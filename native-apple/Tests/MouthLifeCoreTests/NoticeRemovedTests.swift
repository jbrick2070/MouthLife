import Foundation
import XCTest
@testable import MouthLifeCore

/// DESIGN-212 §3 (lane F2), A43, A51 and the native consumers of A59. The one-time layout notice is
/// gone from both editions with every caller, string, test and twin: nothing pauses and no card shows
/// when the keys change. A stored `layoutNoticeSeen` (QA builds only) is now an unknown field, kept by
/// every read-modify-write and never added. The "Auto-scrub on" pill shows only with key or button
/// legends, in the mode of the legend's class, and the coordinator keeps the keyboard's and the
/// controller's auto-scrub apart. Web twin: tests/noticeRemoved.test.ts and tests/autoScrubUi.test.ts.
final class NoticeRemovedTests: XCTestCase {
    private func source(_ path: String) throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent(path), encoding: .utf8)
    }

    private func files(under path: String) -> [String] {
        let base = ControlMergeTests.root.appendingPathComponent(path)
        guard let walker = FileManager.default.enumerator(at: base, includingPropertiesForKeys: nil) else { return [] }
        return walker.compactMap { ($0 as? URL)?.path }.filter { $0.hasSuffix(".swift") || $0.hasSuffix(".ts") || $0.hasSuffix(".css") }
    }

    /// A43's needles, as the design lists them.
    private static let needles = #"layoutNotice|LayoutNotice|LAYOUT_NOTICE|ControlsLaunchNotice|pause-layout-notice|btn-pause-layout|noticeOK|noticeChange|withLaunchNoticeSeen|isLayoutNoticeDue|layoutOkFocused|launchNoticeSeen|noticeDefaultsVersion"#

    // MARK: F5.5, the Ship 1 lines retired with ControlsRetiredCopy

    func testTheRetiredCopyFileIsGoneAndItsLinesStillTranslateThroughTheirTemplates() throws {
        let path = ControlMergeTests.root.appendingPathComponent("native-apple/Sources/MouthLifeCore/Config/ControlsRetiredCopy.swift").path
        XCTAssertFalse(FileManager.default.fileExists(atPath: path))
        let hits = try (files(under: "native-apple/Sources") + files(under: "native-apple/MouthLifeApp")).filter { file in
            try String(contentsOfFile: file, encoding: .utf8).contains("enum ControlsRetiredCopy")
        }
        XCTAssertEqual(hits, [])
        let catalogs = try source("native-apple/Sources/MouthLifeCore/Config/L10nCatalogs.swift")
        for english in ["Use the arrow keys or WASD to move. Hold Space to scrub.", "🧵 Right-click to Zip!", "Scrub enamel → bring back colonies → Surge [Q]!"] {
            XCTAssertFalse(catalogs.contains("\"\(english)\":"), english)
        }
        // F5-A14: the native matcher fills the templates that stay.
        let json = try XCTUnwrap(L10nCatalogs.json(for: "de"))
        let de = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: String])
        let m = L10nMatcher(catalog: de)
        XCTAssertEqual(m.translate("Scrub enamel → bring back colonies → Surge [Q]!"),
                       try XCTUnwrap(de["Scrub enamel → bring back colonies → Surge [{0}]!"]).replacingOccurrences(of: "{0}", with: "Q"))
        XCTAssertEqual(m.translate("🧵 Right-click to Zip!"),
                       try XCTUnwrap(de["🧵 {0} to Zip!"]).replacingOccurrences(of: "{0}", with: try XCTUnwrap(de["Right-click"])))
    }

    // MARK: A43

    func testNoNoticeCodeIsLeftInEitherEdition() throws {
        let scanned = (files(under: "native-apple/MouthLifeApp") + files(under: "native-apple/Sources") + files(under: "src"))
            // The generated catalogs keep the retired keys until lane S2 prunes the locales.
            .filter { !$0.hasSuffix("L10nCatalogs.swift") }
        XCTAssertGreaterThan(scanned.count, 100)
        let hits = try scanned.filter { path in
            try String(contentsOfFile: path, encoding: .utf8).range(of: Self.needles, options: .regularExpression) != nil
        }
        XCTAssertEqual(hits, [])
    }

    func testTheNoticeFilesAreDeleted() {
        for path in [
            "native-apple/Sources/MouthLifeCore/Controls/ControlsLaunchNotice.swift",
            "native-apple/Tests/MouthLifeCoreTests/LayoutNoticeNativeTests.swift",
            "tests/layoutNoticeWeb.test.ts",
        ] {
            XCTAssertFalse(FileManager.default.fileExists(atPath: ControlMergeTests.root.appendingPathComponent(path).path), path)
        }
    }

    func testAStoredLayoutNoticeSeenIsKeptAsAnUnknownFieldAndNeverAdded() {
        var changes = ControlChanges()
        changes.swapSticks = true
        let kept = ControlSettings.withChanges(#"{"v":1,"scrubMode":"hold","layoutNoticeSeen":2}"#, changes)
        XCTAssertTrue(kept.contains(#""layoutNoticeSeen":2"#), kept)
        XCTAssertFalse(ControlSettings.withChanges(nil, changes).contains("layoutNoticeSeen"))
        var remap = ControlsRemap(raw: #"{"v":1,"scrubMode":"hold","layoutNoticeSeen":2}"#, platform: .mac)
        XCTAssertEqual(remap.setScrubMode(.toggle), .stored)
        XCTAssertTrue(remap.raw?.contains(#""layoutNoticeSeen":2"#) == true, remap.raw ?? "nil")
    }

    func testTheStoreWritesTheValueAsItIs() throws {
        let suite = "NoticeRemovedTests.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let store = ControlSettingsStore(defaults: defaults)
        store.write(#"{"v":1,"scrubMode":"toggle"}"#)
        XCTAssertEqual(store.raw(), #"{"v":1,"scrubMode":"toggle"}"#, "no launch value is added to a write")
    }

    func testTheAppHasNoNoticeAndTheCardResumesWithReturn() throws {
        let hud = try source("native-apple/MouthLifeApp/UI/ArcadeHudView.swift")
        XCTAssertFalse(hud.contains(".onChange(of: keysInUse, initial: true)"), "the first key press opens no card")
        XCTAssertFalse(hud.contains("Controls changed"))
        XCTAssertTrue(hud.contains("pauseCursor.setOrder(PauseCardIDs.ordered, prefer: PauseCardIDs.focus)"))
        let resume = try XCTUnwrap(hud.range(of: ".padCursor(id: PauseCardIDs.resume"))
        let after = hud[resume.upperBound...].prefix(400)
        XCTAssertTrue(after.contains(".keyboardShortcut(.defaultAction)"), "Return is Resume's again")
        let coordinator = try source("native-apple/MouthLifeApp/AppCoordinator.swift")
        XCTAssertFalse(coordinator.contains("loadOutcome != .new"), "no launch record of the save state for the notice")
    }

    // MARK: A51 (native source text)

    func testTheAutoScrubPillShowsOnlyWithKeyLegendsInTheLegendsClass() throws {
        let hud = try source("native-apple/MouthLifeApp/UI/ArcadeHudView.swift")
        XCTAssertTrue(hud.contains("if showsKeyLegends && legendAutoScrubOn { autoScrubPill }"), "hidden while the touch legend is in use")
        XCTAssertTrue(hud.contains("macLegend.scheme == .pad ? padAutoScrubOn : autoScrubOn"), "the controller's mode under the pad legend")
        XCTAssertTrue(hud.contains("StageLegend.moveHint(macLegend, scrubAuto: legendAutoScrubOn)"), "the pause card's legend follows the same class")
        XCTAssertFalse(hud.contains("if autoScrubOn { autoScrubPill }"))
    }

    // MARK: A59 consumers (native source text)

    func testTheCoordinatorKeepsTheKeyboardAndTheControllerApart() throws {
        let coordinator = try source("native-apple/MouthLifeApp/AppCoordinator.swift")
        XCTAssertTrue(coordinator.contains("public private(set) var padScrubWhileMoving: Bool = false"))
        XCTAssertFalse(coordinator.contains("scrubWhileMoving = out.scrubMode == .auto"), "an RB press must not set the keyboard's mode")
        let toggle = try XCTUnwrap(coordinator.range(of: "private func toggleAutoScrubFromStage(lane: ControlLane) {"))
        let body = coordinator[toggle.upperBound...].prefix(1200)
        XCTAssertTrue(body.contains("refreshScrubModes()"), "both modes are read back from the store after a toggle")
        XCTAssertTrue(coordinator.contains("let kbm = model.scrubMode == .auto, pad = model.padScrubMode == .auto"))
        XCTAssertTrue(coordinator.contains("if padScrubWhileMoving != pad { padScrubWhileMoving = pad }"))
        XCTAssertTrue(coordinator.contains("self.padScrubWhileMoving = ControlModel.parse(ControlSettingsStore().raw()).padScrubMode == .auto"),
                      "read at launch")
        XCTAssertTrue(coordinator.contains("forName: ControlsRemap.changedNotification"), "a Controls screen edit reaches the HUD's pill")
        let root = try source("native-apple/MouthLifeApp/UI/RootContentView.swift")
        XCTAssertTrue(root.contains("autoScrubOn: coordinator.scrubWhileMoving,"))
        XCTAssertTrue(root.contains("padAutoScrubOn: coordinator.padScrubWhileMoving,"))
        XCTAssertTrue(root.contains("scrubWhileMoving: coordinator.scrubWhileMoving,"), "Settings' row stays the keyboard's")
        let hud = try source("native-apple/MouthLifeApp/UI/ArcadeHudView.swift")
        XCTAssertTrue(hud.contains("Text(autoScrubOn ? L10n.t(\"Auto-scrub is on. Moving scrubs.\")"), "the Mac FKA line stays the keyboard's")
    }

    /// The coordinator's read-back after a toggle: one stored value gives each class its own answer.
    func testTheStoredValueGivesEachClassItsOwnAutoScrub() {
        var resolver = ControlResolver(table: ControlBindings.effectiveTable(ControlModel.parse(nil), platform: .mac, version: .v2),
                                       settings: .init(scrubMode: .auto, flossMode: .tap, surgeMode: .press))
        let pad = resolver.toggleAutoScrub(stored: nil, version: .v2, cls: .pad)
        XCTAssertEqual(pad.scrubMode, .auto)
        let model = ControlModel.parse(pad.raw, version: .v2)
        XCTAssertEqual(model.padScrubMode, .auto, "RB turns the controller's auto-scrub on")
        XCTAssertEqual(model.scrubMode, .auto, "the keyboard's stays on under v2")
        let legacy = ControlModel.parse(ControlSettings.withToggledAutoScrub(nil, version: .legacy, cls: .pad), version: .legacy)
        XCTAssertEqual(legacy.padScrubMode, .auto)
        XCTAssertEqual(legacy.scrubMode, .hold, "an RB press never turns the keyboard's on")
    }
}
