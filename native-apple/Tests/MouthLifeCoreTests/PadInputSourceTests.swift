import Foundation
import XCTest
@testable import MouthLifeCore
#if canImport(GameController)
import GameController
#endif

/// Slice 2.9 (F9; DESIGN §2.11; pre-code mac §4): which view of the controller the stage reads. With no
/// controller overrides in the controls settings it reads the mapped profile, so a remap made in System
/// Settings is honoured; once the player has any controller override it reads the unmapped view, so the
/// system remap and the in-game remap do not stack. A controller with no unmapped view stays mapped. Both
/// views feed the same `PadSampler`, through one name mapper for the live input. The Controller section's
/// note shows only while the unmapped view is in use (X4; M7, both cases, is the owner's hands-on check).
final class PadInputSourceTests: XCTestCase {
    // MARK: The source choice

    func testTheSourceIsMappedWithNoOverridesAndUnmappedWithOverrides() {
        XCTAssertEqual(PadInputSource.choose(padOverrides: false, unmappedAvailable: true), .mapped)
        XCTAssertEqual(PadInputSource.choose(padOverrides: true, unmappedAvailable: true), .unmapped)
        XCTAssertEqual(PadInputSource.choose(padOverrides: true, unmappedAvailable: false), .mapped,
                       "a controller with no unmapped view stays on the mapped profile")
        XCTAssertEqual(PadInputSource.choose(padOverrides: false, unmappedAvailable: false), .mapped)
    }

    func testOverridesAreTheControllerHalfOfTheStoredModel() {
        XCTAssertFalse(PadInputSource.hasPadOverrides(ControlModel.parse(nil)))
        XCTAssertFalse(PadInputSource.hasPadOverrides(ControlModel.parse(#"{"v":1,"scrubMode":"auto"}"#)))
        XCTAssertFalse(PadInputSource.hasPadOverrides(ControlModel.parse(#"{"v":1,"kbm":{"floss":["k:15"]}}"#)),
                       "keyboard overrides leave the controller on the mapped profile")
        XCTAssertTrue(PadInputSource.hasPadOverrides(ControlModel.parse(#"{"v":1,"pad":{"floss":["p:5"]}}"#)))
        XCTAssertFalse(PadInputSource.hasPadOverrides(ControlModel.parse(#"{"v":1,"pad":{"notAnAction":["p:5"]}}"#)),
                       "an unknown action is ignored for the table, so it is no override")
        XCTAssertEqual(PadInputSource.choose(model: ControlModel.parse(#"{"v":1,"pad":{"floss":["p:5"]}}"#), unmappedAvailable: true), .unmapped)
        XCTAssertEqual(PadInputSource.choose(model: ControlModel.parse(nil), unmappedAvailable: true), .mapped)
    }

    func testTheNoteShowsOnlyWhileTheUnmappedViewIsInUse() {
        XCTAssertTrue(PadInputSource.unmapped.showsSystemSettingsNote)
        XCTAssertFalse(PadInputSource.mapped.showsSystemSettingsNote)
        let english = "Your controller settings in System Settings are not used while you have custom controller buttons here."
        XCTAssertEqual(ControlsNoticeCopy.padSourceNoteEnglish, english, "the §2.15 English, exactly as translated")
        XCTAssertEqual(ControlsNoticeCopy.padSourceNote(.unmapped, translate: { "[\($0)]" }), "[\(english)]")
        XCTAssertNil(ControlsNoticeCopy.padSourceNote(.mapped, translate: { $0 }))
    }

    // MARK: One name mapper for the live input

    /// Every element the stage reads, by the live input's element name, in standard order (A0 … D-pad).
    func testTheLiveInputNamesMapToTheStandardPositions() {
        let expect: [String: Int] = [
            "Button A": 0, "Button B": 1, "Button X": 2, "Button Y": 3, "Left Shoulder": 4, "Right Shoulder": 5,
            "Left Trigger": 6, "Right Trigger": 7, "Button Options": 8, "Button Menu": 9,
            "Left Thumbstick Button": 10, "Right Thumbstick Button": 11,
        ]
        for (name, index) in expect { XCTAssertEqual(PadLiveInput.element(named: name)?.rawValue, index, name) }
        XCTAssertNil(PadLiveInput.element(named: "Button Home"), "Home belongs to the system")
        XCTAssertNil(PadLiveInput.element(named: "Button Share"))
        XCTAssertEqual(PadLiveInput.buttonNames.map(\.element.rawValue), Array(0...11))
        XCTAssertEqual(PadLiveInput.directionPadName, "Direction Pad")
        XCTAssertEqual(PadLiveInput.leftStickName, "Left Thumbstick")
        XCTAssertEqual(PadLiveInput.rightStickName, "Right Thumbstick")
    }

    #if canImport(GameController)
    /// The names are the framework's own: the app looks each one up in the live input's collections.
    func testTheNamesAreTheFrameworksElementNames() {
        let buttons: [(GCButtonElementName, PadButtons.Element)] = [
            (.a, .buttonA), (.b, .buttonB), (.x, .buttonX), (.y, .buttonY), (.leftShoulder, .leftShoulder),
            (.rightShoulder, .rightShoulder), (.leftTrigger, .leftTrigger), (.rightTrigger, .rightTrigger),
            (.options, .buttonOptions), (.menu, .buttonMenu), (.leftThumbstickButton, .leftThumbstickButton),
            (.rightThumbstickButton, .rightThumbstickButton),
        ]
        for (name, element) in buttons { XCTAssertEqual(PadLiveInput.element(named: name.rawValue), element, name.rawValue) }
        XCTAssertEqual(PadLiveInput.directionPadName, GCDirectionPadElementName.directionPad.rawValue)
        XCTAssertEqual(PadLiveInput.leftStickName, GCDirectionPadElementName.leftThumbstick.rawValue)
        XCTAssertEqual(PadLiveInput.rightStickName, GCDirectionPadElementName.rightThumbstick.rawValue)
    }
    #endif

    /// A reading of the live input becomes the same sample the mapped profile gives: triggers by value
    /// (through the sampler's hysteresis), every other button pressed or not, the D-pad's four
    /// directions at 12–15, the sticks raw with +Y up.
    func testAReadingBecomesTheSameSampleAsTheMappedProfile() {
        let reading = PadLiveInput.Reading(
            buttons: [
                "Button A": .init(value: 1, pressed: true),
                "Right Shoulder": .init(value: 0.4, pressed: false),
                "Left Trigger": .init(value: 0.3, pressed: true),
                "Right Trigger": .init(value: 0.8, pressed: true),
                "Button Home": .init(value: 1, pressed: true),
            ],
            dpad: .init(up: false, down: true, left: true, right: false),
            leftStick: Vec2(x: 0.5, z: 0.25),
            rightStick: Vec2(x: -1, z: 0)
        )
        let s = PadLiveInput.sample(reading)
        var expect = PadSampler.Sample()
        expect[.buttonA] = 1
        expect[.leftTrigger] = 0.3
        expect[.rightTrigger] = 0.8
        expect[.dpadDown] = 1
        expect[.dpadLeft] = 1
        expect.leftStick = Vec2(x: 0.5, z: 0.25)
        expect.rightStick = Vec2(x: -1, z: 0)
        XCTAssertEqual(s, expect, "RB at 0.4 not pressed is up; Home is not read")
        XCTAssertEqual(PadLiveInput.sample(PadLiveInput.Reading()), PadSampler.Sample(), "an empty reading is at rest")
    }

    // MARK: Switching source (what the adapter does, X4)

    /// A change of source lets go of the controller's lane and re-baselines on the new view: an A held
    /// across the switch does nothing until it is let go and pressed again.
    func testASwitchLetsGoAndAButtonHeldAcrossItNeedsAFreshPress() {
        var stored: String? = nil
        // DESIGN-212 F4: this case uses the legacy pad map (X Flosses), so it names it now that the defaults are v2.
        var controls = StageControls(stored: stored, platform: .mac, version: .legacy)
        var sampler = PadSampler()
        var mailbox = ControlMailbox()
        sampler.baseline(PadSampler.Sample())
        controls.rearm(.pad, tokens: PadSampler.allTokens)
        XCTAssertEqual(PadInputSource.choose(model: controls.model, unmappedAvailable: true), .mapped)

        // X Flosses under the legacy table; it is held when the player adds an override.
        if let out = sampler.update(.button(.buttonX, 1)) { _ = controls.applyPad(out) }
        controls.publish(into: &mailbox)
        XCTAssertTrue(mailbox.take().flossFire)

        stored = #"{"v":1,"pad":{"floss":["p:2","p:5"]}}"#
        controls.setTable(stored: stored)
        let source = PadInputSource.choose(model: controls.model, unmappedAvailable: true)
        XCTAssertEqual(source, .unmapped)
        // The adapter: let go of the lane, then a new sampler baselined on the new view with X still down.
        controls.letGo(lane: .pad)
        sampler = PadSampler()
        var held = PadSampler.Sample()
        held[.buttonX] = 1
        sampler.baseline(held)
        XCTAssertFalse(sampler.isArmed)
        controls.publish(into: &mailbox)
        XCTAssertFalse(mailbox.take().flossFire, "nothing fires across the switch")
        XCTAssertNil(sampler.update(.button(.buttonX, 1)), "still unarmed while X stays down")
        XCTAssertNil(sampler.update(.button(.buttonX, 0)))
        XCTAssertTrue(sampler.isArmed)
        controls.rearm(.pad, tokens: PadSampler.allTokens)
        if let out = sampler.update(.button(.buttonX, 1)) { _ = controls.applyPad(out) }
        controls.publish(into: &mailbox)
        XCTAssertTrue(mailbox.take().flossFire, "a fresh press Flosses")
    }

    /// The live input as one full sample per change (the unmapped view reports elements, not buttons).
    func testTheSamplerTakesAWholeSample() {
        var sampler = PadSampler()
        sampler.baseline(PadSampler.Sample())
        var s = PadSampler.Sample()
        s[.buttonA] = 1
        s.leftStick = Vec2(x: 0, z: 1)
        let out = sampler.update(.sample(s))
        XCTAssertEqual(out?.changes, [PadSampler.Edge("p:0", down: true)])
        XCTAssertEqual(out?.move.z ?? 0, -1, accuracy: 1e-9, "+Y up is -Z down the screen")
    }

    // MARK: The app's wiring (source text; X4 with a synthetic controller runs later, hands-on)

    private func source(_ path: String) throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent(path), encoding: .utf8)
    }

    func testTheAdapterChoosesItsSourceAndReBaselinesOnCustomizationChanges() throws {
        let pad = try source("native-apple/MouthLifeApp/Render/StageGamepad.swift")
        XCTAssertTrue(pad.contains("PadInputSource.choose(model:"), "the source comes from the live model")
        XCTAssertTrue(pad.contains("input.unmapped"), "the unmapped view (nullable; `unmappedInput` in Objective-C) is read once overrides exist")
        XCTAssertTrue(pad.contains(".GCControllerUserCustomizationsDidChange"), "a system remap change re-baselines")
        XCTAssertTrue(pad.contains("live.queue = .main"), "the live input calls back on main, like the profile")
        XCTAssertTrue(pad.contains("elementValueDidChangeHandler"))
        XCTAssertTrue(pad.contains("PadLiveInput.sample("), "both views feed the same sampler")
        XCTAssertTrue(pad.contains("var source: PadInputSource"), "a change of source is a change of route")
        let scene = try source("native-apple/MouthLifeApp/Render/MouthLifeSceneController.swift")
        XCTAssertTrue(scene.contains("onControlsRetabled?()"), "a settings change tells the controller")
    }

    func testTheGlyphsAndTheNoteFollowTheSource() throws {
        let glyphs = try source("native-apple/MouthLifeApp/Render/PadGlyphProvider.swift")
        XCTAssertTrue(glyphs.contains("unmappedSfSymbolsName"), "the unmapped view's own symbols while it is in use")
        XCTAssertTrue(glyphs.contains("enum PadSourceNoteProvider"), "lane N's Controls screen reads the note here")
        XCTAssertTrue(glyphs.contains("ControlsNoticeCopy.padSourceNote("))
        let pending = try source("src/config/controlsCopyPending.ts")
        XCTAssertFalse(pending.contains("controls.note.padSource"), "the note has its caller now")
    }
}
