import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 1.5 on the Mac: "Also scrub with Left Shift", opt-in only. A modifier key never sends keyDown
/// or keyUp, so Left Shift is read from `flagsChanged`: key code 56 with the left-shift device bit
/// (NX_DEVICELSHIFTKEYMASK) is a press, without it a release; 60 is Right Shift (A27). The web twin
/// is tests/leftShift.test.ts; the offscreen harness drives the real playfield (X1, A18-Shift).
final class LeftShiftTests: XCTestCase {
    private static let leftBit: UInt = 0x02, rightBit: UInt = 0x04, shiftFlag: UInt = 1 << 17

    func testA27FlagsChangedSides() {
        XCTAssertEqual(ControlBindings.macModifierChange(keyCode: 56, modifierFlags: Self.shiftFlag | Self.leftBit),
                       .init(hid: HID(rawValue: 225), down: true))
        XCTAssertEqual(ControlBindings.macModifierChange(keyCode: 56, modifierFlags: 0),
                       .init(hid: HID(rawValue: 225), down: false))
        // Right Shift still held when Left Shift comes up: the left bit decides, not the Shift flag.
        XCTAssertEqual(ControlBindings.macModifierChange(keyCode: 56, modifierFlags: Self.shiftFlag | Self.rightBit),
                       .init(hid: HID(rawValue: 225), down: false))
        XCTAssertEqual(ControlBindings.macModifierChange(keyCode: 60, modifierFlags: Self.shiftFlag | Self.rightBit),
                       .init(hid: HID(rawValue: 229), down: true))
        XCTAssertEqual(ControlBindings.macModifierChange(keyCode: 60, modifierFlags: Self.shiftFlag | Self.leftBit),
                       .init(hid: HID(rawValue: 229), down: false))
        for other: UInt16 in [55, 58, 59, 57, 63, 0, 49] {
            XCTAssertNil(ControlBindings.macModifierChange(keyCode: other, modifierFlags: Self.shiftFlag | Self.leftBit), "\(other)")
        }
    }

    /// Slice 2.4: the Mac's keyboard table is the live table, so Left Shift scrubs exactly when the
    /// stored value lists it on Scrub (`kbm.scrub = [k:44, k:225]`), and nothing else moves with it.
    func testLeftShiftScrubsOnlyWhenAdded() {
        let off = StageControls(stored: nil, platform: .mac)
        let on = StageControls(stored: ControlSettings.withScrubWithLeftShift(nil, true), platform: .mac)
        XCTAssertNil(off.action("k:225"))
        XCTAssertEqual(on.action("k:225"), .scrub)
        XCTAssertNil(on.action("k:229"), "Right Shift is never added")
        // DESIGN-212 F4: the defaults are v2, so the other keys read the v2 table (L now Flosses), with or without Left Shift.
        let v2 = ControlBindings.defaults(.lsemi, .mac)
        for hid in [26, 44, 8, 41, 15].map(HID.init(rawValue:)) {
            let expected = ControlAction.allCases.first { v2[.kbm, $0].contains(hid.token) }
            XCTAssertEqual(off.action(hid.token), expected, hid.token)
            XCTAssertEqual(on.action(hid.token), expected, hid.token)
        }
    }

    private func source(_ path: String) throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent(path), encoding: .utf8)
    }

    func testThePlayfieldReadsLeftShiftFromFlagsChanged() throws {
        let src = try source("native-apple/MouthLifeApp/Render/MouthLife3DViewport.swift")
        let start = try XCTUnwrap(src.range(of: "public override func flagsChanged(with event: NSEvent)"))
        let body = String(src[start.upperBound...].prefix(1400))
        XCTAssertTrue(body.contains("ControlBindings.macModifierChange("), "flagsChanged works out the side")
        XCTAssertTrue(body.contains("controller.controlAction(change.hid.token)"), "only when the live table binds it")
        XCTAssertTrue(body.contains("cancelKeyboard()"), "Cmd, Ctrl and Option still let go of the keyboard")
        XCTAssertTrue(src.contains("controller.controlAction(hid.token)"), "keyDown reads the same table")
    }

    func testThePauseCardAndSettingsOfferIt() throws {
        let hud = try source("native-apple/MouthLifeApp/UI/ArcadeHudView.swift")
        let settings = try source("native-apple/MouthLifeApp/UI/Sheets/ProfileAndSettingsSheet.swift")
        for src in [hud, settings] {
            for english in ["✓ Also scrub with Left Shift: ON", "Also scrub with Left Shift: OFF", "Use Left Shift", "Cancel"] {
                XCTAssertTrue(src.contains("\"\(english)\""), english)
            }
            // One warning text, kept with MacShiftWarning (Ship 1 review F5), shown by both.
            XCTAssertTrue(src.contains("Text(L10n.t(MacShiftWarning.text))"))
            XCTAssertFalse(src.contains("Shift+Esc"), "the Windows sentence is web only")
        }
        XCTAssertTrue(hud.contains("static let text = \"If Sticky Keys is on, or turns on when you press Shift five times, Shift can stay held after you let go. Turn Sticky Keys off if the brush keeps scrubbing.\""))
        XCTAssertTrue(hud.contains("onSetLeftShift(false)"), "turning it off asks nothing")
        XCTAssertTrue(hud.contains("onSetLeftShift(true)"), "Use Left Shift turns it on")
        let root = try source("native-apple/MouthLifeApp/UI/RootContentView.swift")
        XCTAssertTrue(root.contains("onSetLeftShift: { on in coordinator.setScrubWithLeftShift(on) }"))
        XCTAssertTrue(root.contains("leftShiftOn: coordinator.scrubWithLeftShift"))
        let coordinator = try source("native-apple/MouthLifeApp/AppCoordinator.swift")
        XCTAssertTrue(coordinator.contains("ControlSettingsStore().setScrubWithLeftShift("))
        XCTAssertTrue(coordinator.contains("sceneController.retableControls()"), "the stage's table follows at once")
    }

    /// Ship 1 review F2 and F3: a release is matched to the held key before the setting is read, and a
    /// press the playfield does not take goes on to super.
    func testAReleaseLetsGoBeforeTheSettingIsRead() throws {
        let src = try source("native-apple/MouthLifeApp/Render/MouthLife3DViewport.swift")
        let start = try XCTUnwrap(src.range(of: "public override func flagsChanged(with event: NSEvent)"))
        let body = String(src[start.upperBound...].prefix(2000))
        let release = try XCTUnwrap(body.range(of: "heldKeys.remove(event.keyCode)"))
        let setting = try XCTUnwrap(body.range(of: "controller.controlAction("))
        XCTAssertLessThan(release.lowerBound, setting.lowerBound)
        XCTAssertTrue(body.contains("releaseControl(change.hid.token, lane: .appkit)"), "the release reaches the resolver")
        XCTAssertTrue(body.contains("guard change.down, ownsKeyboard,"), "a press it does not own goes to super")
        XCTAssertFalse(body.contains("guard ownsKeyboard, heldKeys[event.keyCode] == nil else { return }"))
    }

    /// Ship 1 review F5: as on the web, opening the Shift warning moves keyboard focus to "Use Left
    /// Shift" and VoiceOver hears it; Cancel puts focus back on the toggle.
    func testTheShiftWarningMovesFocusAndAnnouncesLikeTheWeb() throws {
        let hud = try source("native-apple/MouthLifeApp/UI/ArcadeHudView.swift")
        let settings = try source("native-apple/MouthLifeApp/UI/Sheets/ProfileAndSettingsSheet.swift")
        XCTAssertTrue(hud.contains("enum MacShiftWarning"))
        for src in [hud, settings] {
            XCTAssertTrue(src.contains("MacShiftWarning.announce("), "VoiceOver hears the warning when it opens")
            XCTAssertTrue(src.contains(".focused($useLeftShiftFocused)"), "focus can land on Use Left Shift")
            XCTAssertTrue(src.contains("useLeftShiftFocused = true"), "and does when the warning opens")
            XCTAssertTrue(src.contains(".focused($leftShiftToggleFocused)") && src.contains("leftShiftToggleFocused = true"),
                          "Cancel puts focus back on the toggle")
        }
    }

    func testEveryLanguageTranslatesIt() {
        for code in ["de", "es", "fr", "ja", "ko", "pt", "zh"] {
            let json = L10nCatalogs.json(for: code) ?? ""
            let catalog = (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [String: String] ?? [:]
            for english in ["✓ Also scrub with Left Shift: ON", "Also scrub with Left Shift: OFF", "Use Left Shift", "Cancel"] {
                let tr = catalog[english]
                XCTAssertNotNil(tr, "\(code): \(english)")
                XCTAssertNotEqual(tr, english, "\(code): \(english)")
            }
        }
    }
}
