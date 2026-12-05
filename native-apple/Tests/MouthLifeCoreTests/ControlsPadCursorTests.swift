import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 2.8b: the controller's cursor on the Controls screen (K9; spike: docs/controls-2.8b-spike.md).
/// The id order is pure (`ControlsScreenIDs`); the `.padCursor` modifier and its host are SwiftUI in
/// the app target, so their shape is read as source, as ControlsScreenNativeTests does. X14 and M12
/// (a synthetic or real controller, VoiceOver) are for the owner and QA.
final class ControlsPadCursorTests: XCTestCase {
    private func screenSource() throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent("native-apple/MouthLifeApp/UI/Sheets/ControlsScreen.swift"), encoding: .utf8)
    }

    private func screen(_ platform: ControlsGuide.Platform, _ input: ControlsGuide.Input, scrub: ScrubMode = .hold) -> ControlsScreenIDs.Screen {
        let env = ControlsGuide.Env(platform: platform)
        return ControlsScreenIDs.Screen(block: ControlsGuide.howButtonsWork(env, input: input, scrubMode: scrub),
                                        inputCount: ControlsGuide.inputs(env).count, input: input,
                                        options: ControlsGuide.options(input, platform: platform, duoFoldSeen: true))
    }

    func testTheFocusOrderFollowsTheDesign() {
        XCTAssertEqual(ControlsScreenIDs.ordered(screen(.mac, .kbm)),
                       ["controls.how.scrub", "controls.how.floss", "controls.how.surge", "controls.switcher", "controls.tutorial", "controls.option.leftShift"])
        var warn = screen(.mac, .kbm)
        warn.shiftWarnOpen = true
        XCTAssertEqual(ControlsScreenIDs.ordered(warn).suffix(3),
                       ["controls.option.leftShift", "controls.option.leftShift.use", "controls.option.leftShift.cancel"],
                       "the Shift warning is in the screen, right under its option (S3)")
        XCTAssertEqual(ControlsScreenIDs.ordered(screen(.iphone, .touch)), ["controls.tutorial", "controls.option.leftHanded"],
                       "iOS before 3.3/3.4: no Scrub choice and one input")
    }

    func testEveryIdIsRegisteredByTheScreen() throws {
        let src = try screenSource()
        for needle in [
            "id: ControlsScreenIDs.howScrub, choice:", "id: ControlsScreenIDs.howFloss, choice:", "id: ControlsScreenIDs.howSurge, choice:",
            ".padCursor(id: id, signature: \"\\(choice.value)\"",
            ".padCursor(id: ControlsScreenIDs.switcher", ".padCursor(id: ControlsScreenIDs.tutorial",
            ".padCursor(id: ControlsScreenIDs.option(.leftHanded)", ".padCursor(id: ControlsScreenIDs.option(.leftShift)",
            ".padCursor(id: ControlsScreenIDs.leftShiftUse", ".padCursor(id: ControlsScreenIDs.leftShiftCancel",
            ".padCursorHost(cursor)", "cursor.setOrder(", "ControlsScreenIDs.ordered(",
        ] {
            XCTAssertTrue(src.contains(needle), needle)
        }
    }

    func testTheCursorDrawsItsOwnOutlineScrollsAndMovesVoiceOver() throws {
        let src = try screenSource()
        for needle in [
            // a registry collected through a preference
            "struct PadCursorRegistryKey: PreferenceKey", ".transformPreference(PadCursorRegistryKey.self)", ".onPreferenceChange(PadCursorRegistryKey.self)",
            // its own high-contrast outline, thicker with Increase Contrast
            "strokeBorder(Color.black", "strokeBorder(Color.white", "contrast == .increased",
            // scrolled into view (S6) and followed by VoiceOver
            "ScrollViewReader", "proxy.scrollTo(id)", "@AccessibilityFocusState", ".accessibilityFocused(focus, equals: id)",
            // the pure navigator under it
            "MenuNavigator()", "navigator.step(sample, now: now)",
        ] {
            XCTAssertTrue(src.contains(needle), needle)
        }
    }

    func testNothingTheControllerMustReachIsASystemDialog() throws {
        // S3: a custom cursor cannot outline or press a system alert, confirmation dialog or menu.
        let src = try screenSource()
        for needle in [".confirmationDialog(", ".alert(", "Menu {", "Menu(", ".contextMenu"] {
            XCTAssertFalse(src.contains(needle), needle)
        }
    }

    func testMenuOrBClosesOnlyTheScreen() throws {
        let src = try screenSource()
        let start = try XCTUnwrap(src.range(of: "private func screenCommand(_ command: MenuCommand) {"))
        let end = try XCTUnwrap(src.range(of: "\n    }\n", range: start.upperBound..<src.endIndex))
        let body = src[start.upperBound..<end.lowerBound]
        XCTAssertTrue(body.contains("case .back, .menu:"))
        XCTAssertTrue(body.contains("dismiss()"))
        XCTAssertFalse(body.contains("Resume") || body.contains("resume"), "Menu here never resumes the game")
        XCTAssertTrue(body.contains("case .prevSection, .nextSection:"))
    }
}
