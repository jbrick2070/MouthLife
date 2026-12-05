import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 2.6b, the native screen rows of "How buttons work" (DESIGN §2.13; the choices are the
/// shared `ControlsGuide.howButtonsWork` twin, pinned by guide.block in
/// tests/fixtures/controlBindings.json): Scrub "Hold · Tap on, tap off · Automatic", Floss
/// "Tap · Hold to repeat", Surge "Press · Fire when full" (only while A8 lets auto-fire ship), each
/// with its help line, stored in the one `scrubMode` / `flossMode` / `surgeMode` (A35, A31).
final class ControlsHowButtonsTests: XCTestCase {
    private func mac(_ raw: String? = nil) -> ControlsRemap { ControlsRemap(raw: raw, platform: .mac) }

    private func screenSource() throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent("native-apple/MouthLifeApp/UI/Sheets/ControlsScreen.swift"), encoding: .utf8)
    }

    private func screen(_ platform: ControlsGuide.Platform, _ input: ControlsGuide.Input, surgeAvailable: Bool = true) -> ControlsScreenIDs.Screen {
        let env = ControlsGuide.Env(platform: platform)
        return ControlsScreenIDs.Screen(block: ControlsGuide.howButtonsWork(env, input: input, scrubMode: .hold, surgeAutoFireAvailable: surgeAvailable),
                                        inputCount: ControlsGuide.inputs(env).count, input: input,
                                        options: ControlsGuide.options(input, platform: platform, duoFoldSeen: true))
    }

    // MARK: The cursor reaches every choice row

    func testEachChoiceRowIsACursorStopInOrder() {
        XCTAssertEqual(Array(ControlsScreenIDs.ordered(screen(.mac, .pad)).prefix(3)),
                       [ControlsScreenIDs.howScrub, ControlsScreenIDs.howFloss, ControlsScreenIDs.howSurge])
        XCTAssertFalse(ControlsScreenIDs.ordered(screen(.mac, .kbm, surgeAvailable: false)).contains(ControlsScreenIDs.howSurge),
                       "Fire when full is held back: no Surge row")
        let ios = ControlsScreenIDs.ordered(screen(.iphone, .touch))
        XCTAssertFalse(ios.contains(ControlsScreenIDs.howFloss) || ios.contains(ControlsScreenIDs.howSurge), "iOS before 3.3/3.4 shows the touch line only")
    }

    // MARK: One stored value each

    func testScrubStoresAllThreeModes() {
        var r = mac()
        XCTAssertEqual(r.setScrubMode(.toggle), .stored)
        XCTAssertEqual(r.model.scrubMode, .toggle)
        // The screen then sets the Settings toggle's binding to off; the coordinator's write keeps Tap on, tap off.
        XCTAssertEqual(ControlModel.parse(ControlSettings.withScrubWhileMoving(r.raw, false)).scrubMode, .toggle)
        XCTAssertEqual(r.setScrubMode(.auto), .stored)
        XCTAssertEqual(r.model.scrubMode, .auto)
        XCTAssertEqual(r.model.scrubModeBeforeAuto, .toggle, "the auto-scrub button goes back to Tap on, tap off")
        XCTAssertEqual(ControlModel.parse(ControlSettings.withToggledAutoScrub(r.raw)).scrubMode, .toggle)
        XCTAssertEqual(r.setScrubMode(.hold), .stored)
        XCTAssertEqual(r.model.scrubMode, .hold)
        XCTAssertEqual(r.setScrubMode(.hold), .none, "the same choice writes nothing")
    }

    func testFlossAndSurgeStoreTheirModesAndKeepTheRest() {
        var r = mac(#"{"v":1,"kbm":{"floss":["k:15"]},"layoutNoticeSeen":2}"#)
        XCTAssertEqual(r.setFlossMode(.repeat), .stored)
        XCTAssertEqual(r.setSurgeMode(.autoFire), .stored)
        XCTAssertEqual(r.setSurgeMode(.autoFire), .none)
        let m = r.model
        XCTAssertEqual(m.flossMode, .repeat)
        XCTAssertEqual(m.surgeMode, .autoFire)
        XCTAssertEqual(m.kbm[.floss], ["k:15"])
        XCTAssertTrue(r.raw?.contains(#""layoutNoticeSeen":2"#) == true, "an old layoutNoticeSeen is kept as an unknown field")
        XCTAssertNil(r.announcement, "a choice is not a binding change")
        XCTAssertEqual(r.setFlossMode(.tap), .stored)
        XCTAssertEqual(r.model.flossMode, .tap)
    }

    func testTheBlockShowsWhatIsInForce() {
        let env = ControlsGuide.Env(platform: .mac)
        let held = ControlsGuide.howButtonsWork(env, input: .kbm, scrubMode: .hold, flossMode: .repeat, surgeMode: .autoFire, surgeAutoFireAvailable: true)
        XCTAssertEqual(held.floss?.value, .repeat)
        XCTAssertEqual(held.surge?.value, .autoFire)
        XCTAssertNil(ControlsGuide.howButtonsWork(env, input: .kbm, scrubMode: .hold, surgeMode: .autoFire, surgeAutoFireAvailable: false).surge)
    }

    // MARK: A31: the words

    func testTheChoiceWordsAndHelpLines() {
        XCTAssertEqual(ControlsScreenCopy.flossChoices.map(ControlsScreenCopy.flossChoiceName), ["Tap", "Hold to repeat"])
        XCTAssertEqual(ControlsScreenCopy.surgeChoices.map(ControlsScreenCopy.surgeChoiceName), ["Press", "Fire when full"])
        XCTAssertEqual(ControlsScreenCopy.flossHelp, "Hold to keep flossing without tapping.")
        XCTAssertEqual(ControlsScreenCopy.surgeHelp, "Fires by itself as soon as the meter fills.")
    }

    func testTheWordsAreTranslatedAndNoLongerPending() throws {
        let root = ControlMergeTests.root
        let en = Set(try JSONSerialization.jsonObject(with: Data(contentsOf: root.appendingPathComponent("src/i18n/strings.en.json"))) as! [String])
        let pending = try String(contentsOf: root.appendingPathComponent("src/config/controlsCopyPending.ts"), encoding: .utf8)
        for s in ["Tap", "Hold to repeat", "Press", "Fire when full", "Tap on, tap off",
                  "Hold to keep flossing without tapping.", "Fires by itself as soon as the meter fills."] {
            XCTAssertTrue(en.contains(s), s)
            XCTAssertFalse(pending.contains("'\(s)'"), "\(s) is no longer pending")
        }
    }

    // MARK: The screen (read as source)

    func testTheScreenDrawsAndStoresEveryChoice() throws {
        let src = try screenSource()
        for needle in [
            "id: ControlsScreenIDs.howFloss, choice:", "id: ControlsScreenIDs.howSurge, choice:", ".padCursor(id: id, signature: \"\\(choice.value)\"",
            "if let floss = block.floss", "if let surge = block.surge",
            "$0.setScrubMode(", "$0.setFlossMode(", "$0.setSurgeMode(",
            "ControlsScreenCopy.flossHelp", "ControlsScreenCopy.surgeHelp",
            "surgeAutoFireAvailable: ControlModel.surgeAutoFireAvailable",
        ] {
            XCTAssertTrue(src.contains(needle), needle)
        }
        XCTAssertFalse(src.contains("scrubAuto = $0 == .auto"), "Scrub stores Tap on, tap off too, not only Automatic")
    }

    /// DESIGN-212 §2.2a, A59 consumers: the Scrub row drawn in the Controller section reads and writes
    /// the controller's own mode; the Keyboard & Mouse section's row keeps the keyboard's.
    func testEachSectionsScrubRowUsesItsOwnMode() throws {
        let src = try screenSource()
        XCTAssertTrue(src.contains("private var scrubClass: BindingClass { input == .pad ? .pad : .kbm }"))
        XCTAssertTrue(src.contains("if scrubClass == .pad { return remap.model.padScrubMode }"), "the Controller section shows padScrubMode")
        XCTAssertTrue(src.contains("edit { $0.setScrubMode(mode, cls: scrubClass) }"), "and writes only it")
        var r = mac(#"{"v":1,"scrubMode":"toggle","future":1}"#)
        XCTAssertEqual(r.setScrubMode(.hold, cls: .pad), .none, "the controller already holds: nothing is written")
        XCTAssertEqual(r.setScrubMode(.auto, cls: .pad), .stored)
        XCTAssertEqual(r.model.padScrubMode, .auto)
        XCTAssertEqual(r.model.scrubMode, .toggle, "the keyboard's mode is left alone")
    }
}
