import Foundation
import XCTest
@testable import MouthLifeCore

/// The Mac's one-time layout notice (A33; DESIGN §2.13, Q8, F6), dormant until slice 2.12 flips the
/// defaults. Twin of the web's (tests/layoutNoticeWeb.test.ts, lane W): `layoutNoticeSeen` is read
/// once at launch, before any controls write, from the stored key and whether a save existed; when
/// that value is not 0 (a fresh install under the new defaults) every write that has no
/// `layoutNoticeSeen` yet stores it, so the first write can never make a fresh install look like an
/// upgrade. The pause card shows the notice at the first stage moment with keyboard or controller
/// input; OK and "Change controls" store it as seen. Under today's defaults it never shows and nothing
/// extra is written.
final class LayoutNoticeNativeTests: XCTestCase {
    private func suite() -> UserDefaults {
        let name = "mouthlife.tests.layoutNotice.\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: name)!
        addTeardownBlock { defaults.removePersistentDomain(forName: name) }
        return defaults
    }

    private func stored(_ defaults: UserDefaults) -> NSDictionary? {
        guard let raw = defaults.string(forKey: ControlSettings.storageKey) else { return nil }
        return try? JSONSerialization.jsonObject(with: Data(raw.utf8)) as? NSDictionary
    }

    /// What the app does at launch: one record, before any write (`AppCoordinator.init`).
    private func launch(_ defaults: UserDefaults, saveExists: Bool, version: ControlModel.Version) -> (ControlsLaunchNotice, ControlSettingsStore) {
        let record = ControlsLaunchNotice()
        let seen = record.record(raw: ControlSettingsStore(defaults: defaults, launchNoticeSeen: 0).raw(), saveExists: saveExists, version: version)
        return (record, ControlSettingsStore(defaults: defaults, launchNoticeSeen: seen))
    }

    // MARK: When it is due, and what is written

    func testNeverUnderTodaysDefaultsAndNothingExtraIsWritten() {
        XCTAssertEqual(ControlModel.defaultsVersion, .legacy)
        let defaults = suite()
        let (record, store) = launch(defaults, saveExists: true, version: .legacy)
        XCTAssertFalse(record.isDue(raw: store.raw(), version: .legacy))
        store.setScrubWhileMoving(true)
        XCTAssertEqual(stored(defaults), ["v": 1, "scrubMode": "auto", "scrubModeChosen": true] as NSDictionary) // DESIGN-212 F1: marked
        let (fresh, freshStore) = launch(suite(), saveExists: false, version: .legacy)
        XCTAssertEqual(freshStore.launchNoticeSeen, 0, "legacy has no notice version")
        XCTAssertFalse(fresh.isDue(raw: nil, version: .legacy))
    }

    func testAFreshInstallUnderTheNewDefaultsIsNeverDueAndItsFirstWriteStoresTheVersion() {
        let defaults = suite()
        let (record, store) = launch(defaults, saveExists: false, version: .v2)
        XCTAssertEqual(store.launchNoticeSeen, 2)
        XCTAssertFalse(record.isDue(raw: store.raw(), version: .v2))
        store.setScrubWhileMoving(true)
        XCTAssertEqual(stored(defaults), ["v": 1, "scrubMode": "auto", "scrubModeChosen": true, "layoutNoticeSeen": 2] as NSDictionary) // DESIGN-212 F1: marked
        XCTAssertFalse(record.isDue(raw: store.raw(), version: .v2))
        store.setScrubWithLeftShift(true)
        XCTAssertEqual(stored(defaults)?["layoutNoticeSeen"] as? Int, 2)
        store.write(ControlSettings.withChanges(store.raw(), { var c = ControlChanges(); c.pad = .update([.floss: ["p:5"]]); return c }()))
        XCTAssertEqual(stored(defaults)?["layoutNoticeSeen"] as? Int, 2, "every write path carries it")
    }

    func testAnUpgradeIsDueStaysDueAfterOtherWritesAndIsSeenAfterOK() {
        let defaults = suite()
        let (record, store) = launch(defaults, saveExists: true, version: .v2)
        XCTAssertEqual(store.launchNoticeSeen, 0)
        XCTAssertTrue(record.isDue(raw: store.raw(), version: .v2))
        store.setScrubWhileMoving(true)
        XCTAssertEqual(stored(defaults), ["v": 1, "scrubMode": "auto", "scrubModeChosen": true] as NSDictionary) // DESIGN-212 F1: marked
        XCTAssertTrue(record.isDue(raw: store.raw(), version: .v2))
        store.markLayoutNoticeSeen(version: .v2)
        XCTAssertEqual(stored(defaults), ["v": 1, "scrubMode": "auto", "scrubModeChosen": true, "layoutNoticeSeen": 2] as NSDictionary)
        XCTAssertFalse(record.isDue(raw: store.raw(), version: .v2))
    }

    func testAShip1KeyIsDueEvenWithNoSaveAndASeenKeyIsNot() {
        let ship1 = suite()
        ship1.set(#"{"v":1,"scrubMode":"auto"}"#, forKey: ControlSettings.storageKey)
        let (record, store) = launch(ship1, saveExists: false, version: .v2)
        XCTAssertTrue(record.isDue(raw: store.raw(), version: .v2))
        let seen = suite()
        seen.set(#"{"v":1,"scrubMode":"hold","layoutNoticeSeen":2}"#, forKey: ControlSettings.storageKey)
        let (seenRecord, seenStore) = launch(seen, saveExists: true, version: .v2)
        XCTAssertFalse(seenRecord.isDue(raw: seenStore.raw(), version: .v2))
    }

    func testTheLaunchValueIsReadOnceAndAStoredValueIsNeverOverwritten() {
        let record = ControlsLaunchNotice()
        XCTAssertEqual(record.record(raw: nil, saveExists: false, version: .v2), 2)
        XCTAssertEqual(record.record(raw: #"{"v":1}"#, saveExists: true, version: .v2), 2, "computed once, at launch")
        XCTAssertEqual(record.value, 2)
        XCTAssertFalse(record.saveExisted)
        XCTAssertEqual(ControlsLaunchNotice().value, 0, "nothing recorded reads 0: no write adds anything")
        XCTAssertTrue(ControlsLaunchNotice().saveExisted, "nothing recorded never hides the notice by mistake")
        // A stored layoutNoticeSeen is kept as it is; a corrupt value is left for the change to replace.
        XCTAssertEqual(ControlSettings.withLaunchNoticeSeen(#"{"v":1,"layoutNoticeSeen":0}"#, 2), #"{"v":1,"layoutNoticeSeen":0}"#)
        XCTAssertEqual(ControlSettings.withLaunchNoticeSeen("{{", 2), "{{")
        XCTAssertEqual(ControlSettings.withLaunchNoticeSeen(#"{"v":1,"scrubMode":"hold"}"#, 0), #"{"v":1,"scrubMode":"hold"}"#)
        XCTAssertEqual(ControlModel.parse(ControlSettings.withLaunchNoticeSeen(#"{"v":1,"scrubMode":"hold"}"#, 2)).layoutNoticeSeen, 2)
    }

    // MARK: The text

    func testTheTextFillsTheTemplateWithLiveLabels() {
        let table = StageControls.table(stored: nil, platform: .mac, version: .v2)
        let xbox = ControlLabeler(family: .xbox)
        XCTAssertEqual(
            StageLegend.layoutNoticeText(table: table, platform: .mac, labeler: xbox),
            "Controls changed: L, ; and ' now Floss, Surge and Scan (E, Q and R still work). Controller: A Floss, X Scan, RB turns Auto-scrub on and off."
        )
        XCTAssertTrue(StageLegend.layoutNoticeText(table: table, platform: .mac, labeler: ControlLabeler(family: .playstation))
            .contains("Controller: ✕ Floss, □ Scan, R1 turns"))
        // The layout's own labels (a French Mac's ; key is M).
        XCTAssertTrue(StageLegend.layoutNoticeText(table: table, platform: .mac, labeler: ControlLabeler(family: .xbox, learned: ["k:51": "M"]))
            .hasPrefix("Controls changed: L, M and '"))
        XCTAssertEqual(ControlsNoticeCopy.layoutNotice,
                       "Controls changed: {0}, {1} and {2} now Floss, Surge and Scan ({3}, {4} and {5} still work). Controller: {6} Floss, {7} Scan, {8} turns Auto-scrub on and off.")
    }

    func testTheTemplateIsTranslatedWholeThenFilled() {
        let table = StageControls.table(stored: nil, platform: .mac, version: .v2)
        let labeler = ControlLabeler(family: .xbox, translate: { $0 == ControlsNoticeCopy.layoutNotice ? "[{8}|{0}]" : $0 })
        XCTAssertEqual(StageLegend.layoutNoticeText(table: table, platform: .mac, labeler: labeler), "[RB|L]")
    }

    // MARK: The app's wiring (source text; A33 hands-on comes with 2.12)

    private func source(_ path: String) throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent(path), encoding: .utf8)
    }

    func testTheLaunchValueIsRecordedBeforeAnyControlsWrite() throws {
        let app = try source("native-apple/MouthLifeApp/AppCoordinator.swift")
        let record = try XCTUnwrap(app.range(of: "ControlsLaunchNotice.shared.record("))
        let load = try XCTUnwrap(app.range(of: "let loaded = sys.load()"))
        let firstRead = try XCTUnwrap(app.range(of: "let controls = ControlSettingsStore().read()"))
        XCTAssertLessThan(load.lowerBound, record.lowerBound, "after the save loads")
        XCTAssertLessThan(record.lowerBound, firstRead.lowerBound, "before the controls are read or written")
        XCTAssertTrue(app.contains("saveExists: sys.loadOutcome != .new"), "a save existed at launch")
        XCTAssertTrue(app.contains("version: ControlModel.defaultsVersion"), "the notice reads the defaults version, never .legacy")
        XCTAssertTrue(app.contains("ControlSettingsStore().markLayoutNoticeSeen(version: ControlModel.defaultsVersion)"))
    }

    func testThePauseCardCarriesTheNoticeWithOKAndChangeControls() throws {
        let hud = try source("native-apple/MouthLifeApp/UI/ArcadeHudView.swift")
        XCTAssertTrue(hud.contains("layoutNotice: String?"), "nil unless due (dormant under today's defaults)")
        XCTAssertTrue(hud.contains("L10n.t(\"OK\")"))
        XCTAssertTrue(hud.contains("L10n.t(\"Change controls\")"))
        XCTAssertTrue(hud.contains("onLayoutNoticeSeen()"), "OK and Change controls store it as seen")
        XCTAssertTrue(hud.contains("keysInUse"), "shown at the first stage moment with keyboard or controller input")
        XCTAssertFalse(hud.contains(".legacy"), "the HUD names no defaults version")
        let root = try source("native-apple/MouthLifeApp/UI/RootContentView.swift")
        XCTAssertTrue(root.contains("layoutNotice: coordinator.layoutNoticeText"))
        XCTAssertTrue(root.contains("onLayoutNoticeSeen: { coordinator.markLayoutNoticeSeen() }"))
        let pending = try source("src/config/controlsCopyPending.ts")
        for id in ["controls.notice.layout", "controls.notice.ok", "controls.change"] {
            XCTAssertFalse(pending.contains("'\(id)'"), "\(id) has its caller now")
        }
    }
}
