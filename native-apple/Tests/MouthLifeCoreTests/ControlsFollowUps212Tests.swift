import Foundation
import XCTest
@testable import MouthLifeCore

/// DESIGN-212 lane P (§6, §7): the Controls-screen follow-ups whose English lane S1 landed in the
/// pending module before their callers: the swapped stick rows, the How to Play "R-Stick" keycap with
/// Swap sticks on, the Keyboard & Mouse "Right-hand keys" preset row (its confirm and announcement),
/// and the remap warnings for Space (Mac only) and Enter. Web twin: tests/controlsFollowUps212.test.ts.
final class ControlsFollowUps212Tests: XCTestCase {
    private func source(_ path: String) throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent(path), encoding: .utf8)
    }

    // MARK: The swapped stick rows

    func testTheSwappedStickRowsHaveTheirEnglish() {
        XCTAssertEqual(ControlsScreenCopy.fixedText(.stickMove, stick: .right), "Right stick: move")
        XCTAssertEqual(ControlsScreenCopy.fixedText(.stickAim, stick: .left), "Left stick: aim")
        XCTAssertEqual(ControlsScreenCopy.fixedText(.stickMove, stick: .left), "Left stick: move")
        XCTAssertEqual(ControlsScreenCopy.fixedText(.stickAim, stick: .right), "Right stick: aim")
        XCTAssertEqual(ControlsScreenCopy.fixedText(.mouseDrag, stick: nil), "Drag: steer and scrub")
    }

    func testTheGuideGivesTheSwappedRowsWithSwapSticksOn() {
        var o = ControlsGuide.Options(platform: .mac, table: StageControls.table(stored: nil, platform: .mac, version: .v2))
        o.swapSticks = true
        let texts = ControlsGuide.rows(.pad, o).flatMap(\.rows).compactMap { row -> String? in
            if case let .fixed(id, stick) = row { return ControlsScreenCopy.fixedText(id, stick: stick) }
            return nil
        }
        XCTAssertEqual(texts, ["Right stick: move", "Left stick: aim"])
    }

    // MARK: R-Stick

    private func padLegend() -> StageLegend.Context {
        StageLegend.Context(table: StageControls.table(stored: nil, platform: .mac, version: .v2), scheme: .pad,
                            labeler: ControlLabeler(family: .xbox))
    }

    func testTheControllerGuideDrawsRStickWhenTheRightStickMoves() {
        XCTAssertEqual(StageLegend.tutorialKeycaps([.move], scheme: .pad, padLegend(), swapSticks: true), ["R-Stick"])
        XCTAssertEqual(StageLegend.tutorialKeycaps([.move], scheme: .pad, padLegend(), swapSticks: false), ["L-Stick"])
        XCTAssertEqual(StageLegend.tutorialKeycaps([.move, .scrub], scheme: .pad, padLegend(), swapSticks: true), ["R-Stick", "RT"])
        XCTAssertEqual(StageLegend.tutorialKeycaps([.move], scheme: .keys, padLegend(), swapSticks: true), ["W", "A", "S", "D"],
                       "the keys guide is not affected")
        XCTAssertEqual(StageLegend.moveStick(swapped: true), "R-Stick")
        XCTAssertEqual(StageLegend.moveStick(swapped: false), "L-Stick")
    }

    func testByDefaultTheKeycapReadsTheStoredSwapSticks() throws {
        let suite = "mouthlife.tests.followups212.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let store = ControlSettingsStore(defaults: defaults)
        XCTAssertFalse(StageLegend.storedSwapSticks(store))
        store.write(#"{"v":1,"swapSticks":true}"#)
        XCTAssertTrue(StageLegend.storedSwapSticks(store))
        // F5.4 (Q5): the core keycaps take Swap sticks from their caller; nothing in core defaults to
        // the store, so the guide's callers pass the stored value.
        let legend = try source("native-apple/Sources/MouthLifeCore/Controls/StageLegend.swift")
        let guide = try source("native-apple/Sources/MouthLifeCore/Config/TutorialGuide.swift")
        for src in [legend, guide] {
            XCTAssertFalse(src.contains("swapSticks: Bool ="), "no defaulted swapSticks in core")
            XCTAssertFalse(src.contains("= StageLegend.storedSwapSticks()"))
        }
        XCTAssertTrue(guide.contains("swapSticks: Bool,"), "drawnHints takes Swap sticks")
        let view = try source("native-apple/MouthLifeApp/UI/TutorialView.swift")
        XCTAssertTrue(view.contains("swapSticks: Bool = StageLegend.storedSwapSticks()"), "the view layer reads the stored value")
        XCTAssertTrue(view.contains("let swapSticks: Bool\n"), "the button picture takes it from its caller")
        let screen = try source("native-apple/MouthLifeApp/UI/Sheets/ControlsScreen.swift")
        XCTAssertTrue(screen.contains("swapSticks: remap.model.swapSticks)"), "the Controls screen's picture passes the stored value")
        // The storage reader is called only by the view layer (its own definition aside).
        let app = ControlMergeTests.root.appendingPathComponent("native-apple")
        let files = try XCTUnwrap(FileManager.default.enumerator(at: app, includingPropertiesForKeys: nil))
        var readers: [String] = []
        for case let url as URL in files where url.pathExtension == "swift" && !url.path.contains("/Tests/") && !url.path.contains("/.build/") {
            let text = try String(contentsOf: url, encoding: .utf8)
            if text.contains("storedSwapSticks(") { readers.append(url.lastPathComponent) }
        }
        XCTAssertEqual(readers.sorted(), ["StageLegend.swift", "TutorialView.swift"])
    }

    func testTheKeycapIgnoresTheStoreWhenTheCallerSaysSwapSticksIsOff() {
        let store = ControlSettingsStore()
        let saved = store.raw()
        defer {
            if let saved { store.write(saved) } else { store.defaults.removeObject(forKey: ControlSettings.storageKey) }
        }
        store.write(#"{"v":1,"swapSticks":true}"#)
        XCTAssertTrue(StageLegend.storedSwapSticks())
        XCTAssertEqual(StageLegend.tutorialKeycaps([.move], scheme: .pad, padLegend(), swapSticks: false), ["L-Stick"])
        XCTAssertEqual(StageLegend.tutorialKeycapSlots([.move], scheme: .pad, padLegend(), swapSticks: false).map(\.label), ["L-Stick"])
        let dive = TutorialGuide.pages[TutorialGuide.pageIndex(of: .dive)]
        XCTAssertEqual(TutorialGuide.drawnHints(for: dive, scheme: .pad, scrubMode: .hold, swapSticks: false, padLegend()).first?.keys.map(\.label),
                       ["L-Stick"])
        XCTAssertEqual(TutorialGuide.drawnHints(for: dive, scheme: .pad, scrubMode: .hold, swapSticks: true, padLegend()).first?.keys.map(\.label),
                       ["R-Stick"])
    }

    // MARK: The preset row

    private func v2(_ raw: String? = nil, _ platform: ControlPlatform = .mac) -> ControlsRemap {
        ControlsRemap(raw: raw, platform: platform, version: .v2)
    }

    func testThePresetRowShowsOnlyUnderTheNewDefaults() {
        XCTAssertTrue(v2().presetShown)
        XCTAssertFalse(ControlsRemap(raw: nil, platform: .mac, version: .legacy).presetShown)
        XCTAssertEqual(v2().preset, .lsemi)
        XCTAssertEqual(v2(#"{"v":1,"preset":"jkl"}"#).preset, .jkl)
        var legacy = ControlsRemap(raw: nil, platform: .mac, version: .legacy)
        XCTAssertEqual(legacy.choosePreset(.jkl), .none)
        XCTAssertNil(legacy.raw)
    }

    func testTheOptionNamesAreTheLabelsJoinedInCode() {
        XCTAssertEqual(ControlsScreenCopy.presetChoices, [.lsemi, .jkl])
        XCTAssertEqual(ControlsScreenCopy.presetName(.lsemi, platform: .mac), "L ; '")
        XCTAssertEqual(ControlsScreenCopy.presetName(.jkl, platform: .mac), "J K L")
        XCTAssertEqual(ControlsScreenCopy.presetSpoken(.lsemi, platform: .mac), "L, Semicolon, Quote")
    }

    func testWithNoOwnKeysThePresetSwitchesAtOnceAndSaysSo() {
        var r = v2()
        XCTAssertEqual(r.choosePreset(.jkl), .stored)
        XCTAssertNil(r.panel)
        XCTAssertEqual(r.model.preset, .jkl)
        XCTAssertEqual(r.table[.kbm, .floss].first, "k:13")
        XCTAssertEqual(r.announcement, .presetChanged(floss: "k:13", surge: "k:14", scan: "k:15"))
        XCTAssertEqual(ControlsScreenCopy.announcementText(r.announcement!, family: .xbox), "Floss, Surge and Scan are now J, K and L.")
        XCTAssertEqual(r.choosePreset(.lsemi), .stored)
        XCTAssertEqual(ControlsScreenCopy.announcementText(r.announcement!, family: .xbox),
                       "Floss, Surge and Scan are now L, Semicolon and Quote.")
        XCTAssertEqual(r.choosePreset(.lsemi), .none, "the preset in force changes nothing")
    }

    func testWithOwnKeysThePresetAsksFirstAndCancelChangesNothing() {
        let raw = #"{"v":1,"kbm":{"floss":["k:10"]}}"#
        var r = v2(raw)
        XCTAssertEqual(r.choosePreset(.jkl), .none)
        XCTAssertEqual(r.panel, .confirmReset(.preset(.jkl)))
        XCTAssertEqual(ControlsScreenIDs.panel(r.panel!), [ControlsScreenIDs.confirmReset, ControlsScreenIDs.confirmCancel])
        r.cancel()
        XCTAssertNil(r.panel)
        XCTAssertEqual(r.raw, raw)
    }

    func testSwitchClearsOwnFlossSurgeAndScanKeysAndKeepsTheRest() throws {
        var r = v2(#"{"v":1,"kbm":{"floss":["k:10"],"scan":["k:11"],"pause":["k:41","k:18"]},"pad":{"floss":["p:1"]}}"#)
        XCTAssertEqual(r.choosePreset(.jkl), .none)
        XCTAssertEqual(r.confirmReset(), .stored)
        let stored = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(r.raw!.utf8)) as? [String: Any])
        XCTAssertEqual(stored["preset"] as? String, "jkl")
        XCTAssertEqual(stored["kbm"] as? [String: [String]], ["pause": ["k:41", "k:18"]])
        XCTAssertEqual(stored["pad"] as? [String: [String]], ["floss": ["p:1"]])
        XCTAssertEqual(r.table[.kbm, .floss].first, "k:13")
        XCTAssertEqual(r.announcement, .presetChanged(floss: "k:13", surge: "k:14", scan: "k:15"))
    }

    func testThePresetCopy() {
        XCTAssertEqual(ControlsScreenCopy.presetRow, "Right-hand keys")
        XCTAssertEqual(ControlsScreenCopy.presetHelp, "Floss, Surge and Scan, left to right.")
        XCTAssertEqual(ControlsScreenCopy.presetConfirm, "This replaces your own Floss, Surge and Scan keys. Switch?")
        XCTAssertEqual(ControlsScreenCopy.presetSwitch, "Switch")
        XCTAssertEqual(ControlsScreenCopy.presetDone("J", "K", "L"), "Floss, Surge and Scan are now J, K and L.")
    }

    // MARK: Space and Enter

    func testWhichWarningsShow() {
        XCTAssertTrue(ControlsRemap.showsWarning(.shift, platform: .mac))
        XCTAssertTrue(ControlsRemap.showsWarning(.enter, platform: .mac))
        XCTAssertTrue(ControlsRemap.showsWarning(.enter, platform: .ios))
        XCTAssertTrue(ControlsRemap.showsWarning(.shift, platform: .ios))
        XCTAssertTrue(ControlsRemap.showsWarning(.space, platform: .mac))
        XCTAssertFalse(ControlsRemap.showsWarning(.space, platform: .ios))
        XCTAssertFalse(ControlsRemap.showsWarning(.space, platform: .web), "the web edition decides by \"runs on a Mac\" itself")
    }

    /// Scrub on G leaves Space free, so adding it to Surge is a plain add with the Space warning.
    private let spaceFree = #"{"v":1,"kbm":{"scrub":["k:10"]}}"#

    func testOnAMacSpaceShowsItsWarningAndUsePlacesIt() {
        var r = v2(spaceFree, .mac)
        r.beginAdd(.surge, .kbm)
        let target = r.target!
        XCTAssertEqual(r.choose("k:44"), .none)
        XCTAssertEqual(r.panel, .warning(target, token: "k:44"))
        XCTAssertEqual(r.raw, spaceFree)
        XCTAssertEqual(r.confirmWarning(), .stored)
        XCTAssertTrue(r.table[.kbm, .surge].contains("k:44"))
        XCTAssertEqual(r.announcement, .nowBound(.surge, token: "k:44"))
    }

    func testOnIPadAndIPhoneSpaceIsPlacedWithNoWarning() {
        var r = v2(spaceFree, .ios)
        r.beginAdd(.surge, .kbm)
        XCTAssertEqual(r.choose("k:44"), .stored)
        XCTAssertNil(r.panel)
    }

    func testEnterShowsItsWarningEverywhereAndCancelChangesNothing() {
        for platform in [ControlPlatform.mac, .ios] {
            var r = v2(nil, platform)
            r.beginAdd(.surge, .kbm)
            let target = r.target!
            XCTAssertEqual(r.choose("k:40"), .none, "\(platform)")
            XCTAssertEqual(r.panel, .warning(target, token: "k:40"), "\(platform)")
            r.cancel()
            XCTAssertNil(r.panel)
            XCTAssertNil(r.raw, "\(platform)")
        }
    }

    func testASpaceConflictOnAMacWarnsFirstThenOffersReplace() {
        var r = v2(#"{"v":1,"kbm":{"scrub":["k:44","k:10"]}}"#, .mac)
        r.beginAdd(.surge, .kbm)
        let target = r.target!
        XCTAssertEqual(r.choose("k:44"), .none)
        XCTAssertEqual(r.panel, .warning(target, token: "k:44"))
        XCTAssertEqual(r.confirmWarning(), .none)
        XCTAssertEqual(r.panel, .conflict(target, token: "k:44", other: .scrub, offers: [.replace, .cancel], replaceBlocked: false))
        XCTAssertEqual(r.resolve(.replace), .stored)
        XCTAssertEqual(r.table[.kbm, .scrub], ["k:10"])
    }

    func testTheWarningWords() {
        XCTAssertEqual(ControlsScreenCopy.warnSpace,
                       "With Full Keyboard Access on, a Mac uses Space to press the selected item, so Space may not reach the game.")
        XCTAssertEqual(ControlsScreenCopy.warnEnter, "Enter also presses the button that has focus.")
        XCTAssertEqual(ControlsScreenCopy.warningText(for: "k:44"), ControlsScreenCopy.warnSpace)
        XCTAssertEqual(ControlsScreenCopy.warningText(for: "k:40"), ControlsScreenCopy.warnEnter)
        XCTAssertNil(ControlsScreenCopy.warningText(for: "k:225"), "Shift keeps the app's own Mac words")
        XCTAssertNil(ControlsScreenCopy.warningText(for: "k:10"))
    }

    // MARK: Copy and wiring

    func testEveryLanePStringIsInTheCatalogAndNoLongerPending() throws {
        let root = ControlMergeTests.root
        let en = Set(try JSONSerialization.jsonObject(with: Data(contentsOf: root.appendingPathComponent("src/i18n/strings.en.json"))) as! [String])
        let pending = try source("src/config/controlsCopyPending.ts")
        for s in [
            "Right stick: move", "Left stick: aim", "R-Stick", ControlsScreenCopy.presetRow, ControlsScreenCopy.presetHelp,
            ControlsScreenCopy.presetConfirm, ControlsScreenCopy.presetSwitch, "Floss, Surge and Scan are now {0}, {1} and {2}.",
            ControlsScreenCopy.warnSpace, ControlsScreenCopy.warnEnter,
        ] {
            XCTAssertTrue(en.contains(s), "\(s) is in strings.en.json")
            XCTAssertFalse(pending.contains("'\(s)'"), "\(s) is no longer pending")
        }
        for id in ["controls.fixed.rightStickMove", "controls.fixed.leftStickAim", "tutorial.moveStickRight", "controls.preset.",
                   "controls.warn.space", "controls.warn.enter"] {
            XCTAssertFalse(pending.contains("'\(id)"), id)
        }
    }

    /// The preset row's cursor stop is in the pure focus order (lane S2): after the section's options,
    /// before its resets, and only while the screen shows the row; an open dialog offers only its own ids.
    func testThePresetRowIsInTheFocusOrderAfterTheOptionsAndBeforeTheResets() throws {
        let env = ControlsGuide.Env(platform: .mac)
        var screen = ControlsScreenIDs.Screen(block: ControlsGuide.howButtonsWork(env, input: .kbm, scrubMode: .auto),
                                              inputCount: ControlsGuide.inputs(env).count, input: .kbm,
                                              options: ControlsGuide.options(.kbm, platform: .mac, duoFoldSeen: false))
        screen.remapRows = []
        XCTAssertEqual(ControlsScreenIDs.ordered(screen).suffix(3), ["controls.option.leftShift", "controls.reset.input", "controls.reset.all"],
                       "no preset stop while the row is hidden")
        screen.preset = true
        XCTAssertEqual(ControlsScreenIDs.preset, "controls.option.preset")
        XCTAssertEqual(ControlsScreenIDs.ordered(screen).suffix(4),
                       ["controls.option.leftShift", "controls.option.preset", "controls.reset.input", "controls.reset.all"])
        screen.shiftWarnOpen = true
        XCTAssertEqual(ControlsScreenIDs.ordered(screen).suffix(6),
                       ["controls.option.leftShift", "controls.option.leftShift.use", "controls.option.leftShift.cancel",
                        "controls.option.preset", "controls.reset.input", "controls.reset.all"])
        screen.panel = .confirmReset(.all)
        XCTAssertFalse(ControlsScreenIDs.ordered(screen).contains(ControlsScreenIDs.preset), "a dialog offers only its own ids")

        let src = try source("native-apple/MouthLifeApp/UI/Sheets/ControlsScreen.swift")
        XCTAssertTrue(src.contains("screen.preset = showsPreset"), "the screen tells the order when the row shows")
        XCTAssertFalse(src.contains("ids.insert("), "the screen no longer patches the order itself")
        XCTAssertFalse(src.contains("presetCursorID"), "one id, in ControlsScreenIDs")
    }

    func testTheScreenDrawsThePresetRowAndTheWarningWords() throws {
        let src = try source("native-apple/MouthLifeApp/UI/Sheets/ControlsScreen.swift")
        for needle in [
            "ControlsScreenCopy.presetRow", "ControlsScreenCopy.presetHelp", "ControlsScreenCopy.presetName(", "choosePreset(",
            "remap.presetShown", ".padCursor(id: ControlsScreenIDs.preset", "case .preset", "ControlsScreenCopy.presetConfirm",
            "ControlsScreenCopy.presetSwitch", "ControlsScreenCopy.warningText(for: token)",
        ] {
            XCTAssertTrue(src.contains(needle), needle)
        }
    }
}
