import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 2.4: the Mac stage routed through the live table (`StageControls`): the AppKit keyboard on
/// lane `appkit`, the other mouse buttons on `mouse`, under the legacy defaults. Each case is a check
/// from the 2.4 pre-code review (§1), run on the same pure type the app's scene controller owns.
final class StageControlsTests: XCTestCase {
    private static let bases: [String: [String: Any]] = ControlModelTests.bindings["bases"] as! [String: [String: Any]]
    private static func raw(_ base: String) -> String? { bases[base]?["raw"] as? String }

    private static let w = "k:26", e = "k:8", l = "k:15", space = "k:44", esc = "k:41", up = "k:82"
    private static let leftShift = "k:225", rightShift = "k:229"
    /// No input under the v2 defaults: keyboard auto-scrub is a setting level the mailbox keeps (DESIGN-212 F4).
    private static let idle: ControlMailbox = { var m = ControlMailbox(); m.scrubWhileMoving = true; return m }()

    private func take(_ c: inout StageControls, _ mb: inout ControlMailbox) -> ControlMailbox {
        c.publish(into: &mb)
        return mb.take()
    }

    // MARK: The table

    func testTheRuntimeTableIsTheEffectiveTableUnderTheDefaultsInForce() {
        for (name, base) in Self.bases {
            let raw = base["raw"] as? String
            let c = StageControls(stored: raw, platform: .mac)
            XCTAssertEqual(c.table, ControlBindings.effectiveTable(ControlModel.parse(raw), platform: .mac, version: ControlModel.defaultsVersion), name)
            XCTAssertEqual(StageControls.table(stored: raw, platform: .mac), c.table, name)
        }
        // DESIGN-212 F4: 2.12 flips the defaults to v2 (the stage reads them through the one constant).
        XCTAssertEqual(ControlModel.defaultsVersion, .v2, "2.4 routed the legacy defaults; 2.12 flips them")
        XCTAssertEqual(StageControls(stored: nil, platform: .mac).table, ControlBindings.defaults(.lsemi, .mac))
    }

    // MARK: DESIGN-212 A42: the 2.12 defaults flip (keyboard auto-scrub on, the controller keeps hold)

    func testA42WithNoKeyLSemiQuoteEQRAndCXZFireFlossSurgeAndScan() {
        let rows: [(String, KeyPath<ControlMailbox, Bool>)] = [
            ("k:15", \.flossFire), ("k:8", \.flossFire), ("k:6", \.flossFire),
            ("k:51", \.surgeFire), ("k:20", \.surgeFire), ("k:27", \.surgeFire),
            ("k:52", \.scanFire), ("k:21", \.scanFire), ("k:29", \.scanFire),
        ]
        for (token, edge) in rows {
            var c = StageControls(stored: nil, platform: .mac)
            var mb = ControlMailbox()
            _ = c.press(token, lane: .appkit, fresh: true)
            XCTAssertTrue(take(&c, &mb)[keyPath: edge], token)
        }
    }

    func testA42WithNoKeyPPausesOnTheMac() {
        var c = StageControls(stored: nil, platform: .mac)
        XCTAssertEqual(c.press("k:19", lane: .appkit, fresh: true), [.pause])
    }

    func testA42WithNoKeyMovingWithKeysScrubsTheStickAndDPadDoNotRTScrubsWhileHeld() {
        var keys = StageControls(stored: nil, platform: .mac)
        var mb = ControlMailbox()
        _ = keys.press(Self.w, lane: .appkit, fresh: true)
        XCTAssertTrue(take(&keys, &mb).scrubWhileMoving, "W")

        var dpad = StageControls(stored: nil, platform: .mac)
        mb = ControlMailbox()
        _ = dpad.press("p:12", lane: .pad, fresh: true)
        XCTAssertFalse(take(&dpad, &mb).scrubWhileMoving, "D-pad up")

        var stick = StageControls(stored: nil, platform: .mac)
        mb = ControlMailbox()
        stick.setSticks(move: Vec2(x: 0, z: 0.5), aim: .zero)
        XCTAssertFalse(take(&stick, &mb).scrubWhileMoving, "stick")

        var rt = StageControls(stored: nil, platform: .mac)
        mb = ControlMailbox()
        _ = rt.press("p:7", lane: .pad, fresh: true)
        XCTAssertTrue(take(&rt, &mb).scrubHeld, "RT")
    }

    func testA42WithNoKeyRBTurnsTheControllersAutoScrubOnAndTheKeyboardsStaysOn() {
        var c = StageControls(stored: nil, platform: .mac)
        XCTAssertEqual(c.press("p:5", lane: .pad, fresh: true), [.toggleAutoScrub])
        let out = c.toggleAutoScrub(stored: nil)
        XCTAssertEqual(out.scrubMode, .auto)
        XCTAssertEqual(c.settings.padScrubMode, .auto)
        XCTAssertEqual(c.settings.scrubMode, .auto)
        let stored = ControlModel.parse(out.raw)
        XCTAssertEqual(stored.padScrubMode, .auto)
        XCTAssertEqual(stored.scrubMode, .auto)
    }

    // MARK: DESIGN-212 A41: the version is threaded through

    /// The stage parses with its own version, so its table and its scrub mode never disagree.
    func testTheStageReadsTheScrubModeInForceForItsOwnVersion() {
        let unchosen = #"{"v":1,"scrubMode":"hold"}"#
        XCTAssertEqual(StageControls(stored: unchosen, platform: .mac, version: .legacy).settings.scrubMode, .hold)
        XCTAssertEqual(StageControls(stored: unchosen, platform: .mac, version: .v2).settings.scrubMode, .auto)
        XCTAssertEqual(StageControls(stored: unchosen, platform: .mac, version: .v2).model.scrubMode, .auto)
        XCTAssertEqual(StageControls(stored: unchosen, platform: .mac, version: .v2).settings.padScrubMode, .hold)
        let chosen = #"{"v":1,"scrubMode":"hold","scrubModeChosen":true,"padScrubMode":"auto"}"#
        XCTAssertEqual(StageControls(stored: chosen, platform: .mac, version: .v2).settings.scrubMode, .hold)
        XCTAssertEqual(StageControls(stored: chosen, platform: .mac, version: .v2).settings.padScrubMode, .auto)
        var c = StageControls(stored: nil, platform: .mac, version: .v2)
        XCTAssertEqual(c.settings.scrubMode, .auto)
        c.retable(stored: chosen)
        XCTAssertEqual(c.settings.scrubMode, .hold)
        c.setTable(stored: unchosen)
        XCTAssertEqual(c.settings.scrubMode, .auto)
        var legacy = StageControls(stored: nil, platform: .mac, version: .legacy)
        legacy.retable(stored: unchosen)
        XCTAssertEqual(legacy.settings.scrubMode, .hold)
    }

    // MARK: A26

    func testA26MacMouseButtonNumbers() {
        XCTAssertEqual(ControlBindings.macMouseToken(buttonNumber: 1), "m:2")
        XCTAssertEqual(ControlBindings.macMouseToken(buttonNumber: 2), "m:1")
        XCTAssertEqual(ControlBindings.macMouseToken(buttonNumber: 3), "m:3")
        XCTAssertEqual(ControlBindings.macMouseToken(buttonNumber: 4), "m:4")
        for n in [0, 5, 6, 31, -1] { XCTAssertNil(ControlBindings.macMouseToken(buttonNumber: n), "\(n)") }
        // The Mac accepts Mouse 4 and Mouse 5; only the web refuses them (history navigation, F19).
        let legacy = ControlBindings.defaults(.legacy, .mac)
        for token in ["m:3", "m:4"] {
            XCTAssertEqual(ControlBindings.validate(legacy, defaults: legacy, platform: .mac, action: .scan, cls: .kbm, token: token, mode: .add), .ok(warning: nil))
            XCTAssertEqual(ControlBindings.validate(legacy, defaults: legacy, platform: .web, action: .scan, cls: .kbm, token: token, mode: .add), .refused(.browserHistory))
        }
    }

    // MARK: Keyboard on lane appkit, legacy table

    func testLegacyKeysLDoesNothingEFlossesARepeatDoesNothing() {
        var c = StageControls(stored: nil, platform: .mac, version: .legacy) // DESIGN-212 F4: names the legacy table it pins
        var mb = ControlMailbox()
        XCTAssertNil(c.action(Self.l))
        XCTAssertEqual(c.press(Self.l, lane: .appkit, fresh: true), [])
        XCTAssertEqual(take(&c, &mb), ControlMailbox(), "L does nothing under the legacy table")
        c.release(Self.l, lane: .appkit)
        XCTAssertEqual(c.press(Self.e, lane: .appkit, fresh: true), [])
        XCTAssertTrue(take(&c, &mb).flossFire, "E Flosses")
        _ = c.press(Self.e, lane: .appkit, fresh: false) // a key repeat
        XCTAssertFalse(take(&c, &mb).flossFire, "a repeat does nothing")
        c.release(Self.e, lane: .appkit)
        _ = c.press(Self.e, lane: .appkit, fresh: true)
        XCTAssertTrue(take(&c, &mb).flossFire, "a fresh press after the release Flosses again")
    }

    func testSpaceScrubsWhileHeldAndEscPauses() {
        var c = StageControls(stored: nil, platform: .mac)
        var mb = ControlMailbox()
        _ = c.press(Self.space, lane: .appkit, fresh: true)
        XCTAssertTrue(take(&c, &mb).scrubHeld)
        c.release(Self.space, lane: .appkit)
        XCTAssertFalse(take(&c, &mb).scrubHeld)
        XCTAssertEqual(c.press(Self.esc, lane: .appkit, fresh: true), [.pause])
    }

    /// The key 2.4 risk (pre-code §1 item 3): hold W, a let-go, then E with W still down. One Floss and
    /// no movement until W is pressed again; clearing only the mailbox would send W's level again.
    func testAFreshPressAfterALetGoDoesNotBringBackAKeyStillDown() {
        var c = StageControls(stored: nil, platform: .mac)
        var mb = ControlMailbox()
        _ = c.press(Self.w, lane: .appkit, fresh: true)
        XCTAssertEqual(take(&c, &mb).moveZ, -1)
        c.letGo() // resetStageInput: pause, a finale, a stage mount, a layout change
        XCTAssertEqual(take(&c, &mb), Self.idle, "DESIGN-212 F4: only the auto-scrub setting level stays")
        _ = c.press(Self.e, lane: .appkit, fresh: true)
        let after = take(&c, &mb)
        XCTAssertTrue(after.flossFire)
        XCTAssertEqual(after.moveZ, 0, "W still down moves nothing until pressed again")
        _ = c.press(Self.w, lane: .appkit, fresh: false) // the key repeat of the W still held
        XCTAssertEqual(take(&c, &mb).moveZ, 0)
        c.release(Self.w, lane: .appkit)
        _ = c.press(Self.w, lane: .appkit, fresh: true)
        XCTAssertEqual(take(&c, &mb).moveZ, -1)
    }

    func testALaneLetGoKeepsTheOtherLanes() {
        var c = StageControls(stored: nil, platform: .mac)
        var mb = ControlMailbox()
        _ = c.press(Self.w, lane: .appkit, fresh: true)
        _ = c.press("p:7", lane: .pad, fresh: true) // DESIGN-212 F4: RT scrubs under v2 (A scrubbed under legacy)
        c.letGo(lane: .appkit) // the playfield lost the keyboard
        let after = take(&c, &mb)
        XCTAssertEqual(after.moveZ, 0)
        XCTAssertTrue(after.scrubHeld, "the controller keeps going")
    }

    /// A let-go drops an edge already published but not yet taken by the step.
    func testALetGoClearsTheMailboxBeforeTheNextMerge() {
        var c = StageControls(stored: nil, platform: .mac)
        var mb = ControlMailbox()
        _ = c.press(Self.e, lane: .appkit, fresh: true)
        c.publish(into: &mb)
        XCTAssertTrue(mb.flossFire)
        c.letGo()
        let (clear, update) = c.takeUpdate()
        XCTAssertTrue(clear)
        XCTAssertFalse(update.flossFire)
        if clear { mb.clear() }
        mb.merge(update)
        XCTAssertFalse(mb.take().flossFire)
        XCTAssertFalse(c.takeUpdate().clear, "only once")
    }

    // MARK: Left Shift through the table

    func testLeftShiftScrubsFromTheStoredTableAndRightShiftDoesNothing() {
        var c = StageControls(stored: Self.raw("scrubShift"), platform: .mac)
        var mb = ControlMailbox()
        XCTAssertEqual(c.action(Self.leftShift), .scrub)
        XCTAssertNil(c.action(Self.rightShift))
        _ = c.press(Self.leftShift, lane: .appkit, fresh: true)
        XCTAssertTrue(take(&c, &mb).scrubHeld)
        c.release(Self.leftShift, lane: .appkit)
        _ = c.press(Self.rightShift, lane: .appkit, fresh: true)
        XCTAssertFalse(take(&c, &mb).scrubHeld, "Right Shift does nothing until bound")
    }

    /// The Ship 1 toggles retable: a Left Shift already down starts scrubbing at once, and a release
    /// always ends the hold whatever the setting is by then (review b F2).
    func testTheToggleRetablesAndAReleaseAlwaysEndsTheHold() {
        var c = StageControls(stored: nil, platform: .mac)
        var mb = ControlMailbox()
        _ = c.press(Self.leftShift, lane: .appkit, fresh: true)
        XCTAssertFalse(take(&c, &mb).scrubHeld)
        let on = ControlSettings.withScrubWithLeftShift(nil, true)
        c.retable(stored: on)
        XCTAssertTrue(take(&c, &mb).scrubHeld, "a held Shift scrubs at once")
        c.retable(stored: ControlSettings.withScrubWithLeftShift(on, false))
        XCTAssertFalse(take(&c, &mb).scrubHeld, "turned off while down: no longer scrubbing")
        c.retable(stored: on)
        c.release(Self.leftShift, lane: .appkit)
        XCTAssertFalse(take(&c, &mb).scrubHeld, "the release ends the hold")
    }

    func testAutoScrubToggleRetablesAndEveryLetGoKeepsIt() {
        var c = StageControls(stored: nil, platform: .mac)
        var mb = ControlMailbox()
        c.retable(stored: ControlSettings.withScrubWhileMoving(nil, true))
        XCTAssertTrue(take(&c, &mb).scrubWhileMoving)
        c.letGo() // pause, then resume
        XCTAssertTrue(take(&c, &mb).scrubWhileMoving)
        c.stageMounted()
        c.letGo() // a stage mount
        c.letGo(lane: .appkit) // releaseStageKeyboard
        c.letGo(lane: .pad) // releaseStageGamepad
        XCTAssertTrue(take(&c, &mb).scrubWhileMoving)
        c.retable(stored: ControlSettings.withScrubWhileMoving(nil, false))
        XCTAssertFalse(take(&c, &mb).scrubWhileMoving)
    }

    // MARK: Mouse buttons

    func testRightClickInTheLegacyGapIsUnboundAndOtherButtonsTooUntilBound() {
        let c = StageControls(stored: nil, platform: .mac, version: .legacy) // DESIGN-212 F4: the gap exists only in the legacy table
        for token in ["m:1", "m:2", "m:3", "m:4"] { XCTAssertNil(c.action(token), token) }
        let bound = StageControls(stored: #"{"v":1,"kbm":{"floss":["k:8","m:2"],"surge":["k:20","m:4"]}}"#, platform: .mac)
        XCTAssertEqual(bound.action("m:2"), .floss)
        XCTAssertEqual(bound.action("m:4"), .surge)
    }

    /// m:2 bound to Floss: the click fires once, through the aimed request; the mailbox edge the press
    /// raised is dropped so the next step does not Floss a second time.
    func testRightClickBoundToFlossRaisesNoSecondFloss() {
        var c = StageControls(stored: #"{"v":1,"kbm":{"floss":["k:8","m:2"]}}"#, platform: .mac)
        var mb = ControlMailbox()
        _ = c.press("m:2", lane: .mouse, fresh: true)
        c.dropEdges(lane: .mouse)
        XCTAssertFalse(take(&c, &mb).flossFire)
        _ = c.press(Self.e, lane: .appkit, fresh: true)
        XCTAssertFalse(take(&c, &mb).flossFire, "E waits: Floss is still held by the right button")
        c.release("m:2", lane: .mouse)
        c.release(Self.e, lane: .appkit)
        _ = c.press(Self.e, lane: .appkit, fresh: true)
        XCTAssertTrue(take(&c, &mb).flossFire)
    }

    func testMouseFourBoundToSurgeSurges() {
        var c = StageControls(stored: #"{"v":1,"kbm":{"surge":["k:20","m:3"]}}"#, platform: .mac)
        var mb = ControlMailbox()
        _ = c.press("m:3", lane: .mouse, fresh: true)
        let out = take(&c, &mb)
        XCTAssertTrue(out.surgeFire)
        XCTAssertFalse(out.flossFire)
    }

    // MARK: Immediate actions

    /// controlsOverlay and toggleAutoScrub bound by a stored table come back as immediates and change
    /// no input in 2.4 (2.6b and 2.8 act on them).
    func testImmediateActionsFromAStoredTableChangeNoInput() {
        var c = StageControls(stored: #"{"v":1,"kbm":{"toggleAutoScrub":["k:13"],"controlsOverlay":["k:14"]}}"#, platform: .mac)
        var mb = ControlMailbox()
        XCTAssertEqual(c.press("k:13", lane: .appkit, fresh: true), [.toggleAutoScrub])
        XCTAssertEqual(c.press("k:14", lane: .appkit, fresh: true), [.controlsOverlay])
        XCTAssertEqual(take(&c, &mb), Self.idle, "DESIGN-212 F4: only the auto-scrub setting level")
    }

    // MARK: Legend signals (R7)

    func testLegendSignals() {
        var c = StageControls(stored: nil, platform: .mac)
        XCTAssertEqual(c.legendScheme(nowMs: 0), .wasd)
        XCTAssertFalse(c.keysInUse)
        _ = c.press(Self.up, lane: .appkit, fresh: true)
        XCTAssertEqual(c.legendScheme(nowMs: 0), .arrows)
        XCTAssertTrue(c.keysInUse)
        _ = c.press(Self.w, lane: .appkit, fresh: true)
        XCTAssertEqual(c.legendScheme(nowMs: 0), .wasd)
        c.notePointer(nowMs: 1_000)
        XCTAssertEqual(c.legendScheme(nowMs: 5_000), .wasdMouse)
        XCTAssertEqual(c.legendScheme(nowMs: 12_000), .wasd)
        _ = c.press("p:0", lane: .pad, fresh: true)
        XCTAssertEqual(c.legendScheme(nowMs: 12_000), .pad)
        _ = c.press(Self.e, lane: .appkit, fresh: true)
        XCTAssertEqual(c.legendScheme(nowMs: 12_000), .wasd)
        c.stageMounted()
        XCTAssertFalse(c.keysInUse)
        _ = c.press("k:13", lane: .appkit, fresh: true) // DESIGN-212 F4: L Flosses under v2; J is unbound
        XCTAssertFalse(c.keysInUse, "an unbound key is not a control in use")
    }

    // MARK: Sticks

    func testASticksHeldThroughALetGoStaysStillUntilCentred() {
        var c = StageControls(stored: nil, platform: .mac)
        var mb = ControlMailbox()
        c.setSticks(move: Vec2(x: 1, z: 0), aim: .zero)
        XCTAssertEqual(take(&c, &mb).stickX, 1)
        c.letGo()
        c.setSticks(move: Vec2(x: 1, z: 0), aim: .zero)
        XCTAssertEqual(take(&c, &mb).stickX, 0)
        c.setSticks(move: .zero, aim: .zero)
        c.setSticks(move: Vec2(x: 0.5, z: 0), aim: .zero)
        XCTAssertEqual(take(&c, &mb).stickX, 0.5)
    }

    // MARK: The app's wiring (source text; the offscreen harness X1, X2 and X4 runs later, hands-on)

    private func source(_ path: String) throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent(path), encoding: .utf8)
    }

    private func body(_ src: String, _ signature: String) throws -> String {
        let start = try XCTUnwrap(src.range(of: signature), signature)
        let end = src.range(of: "\n    }\n", range: start.upperBound..<src.endIndex)?.lowerBound ?? src.endIndex
        return String(src[start.lowerBound..<end])
    }

    func testTheMacMouseButtonsGoThroughTheTable() throws {
        let view = try source("native-apple/MouthLifeApp/Render/MouthLife3DViewport.swift")
        let right = try body(view, "public override func rightMouseDown(with event: NSEvent)")
        XCTAssertTrue(right.contains("ControlBindings.macMouseToken(buttonNumber: event.buttonNumber)"), right)
        // The m:2 gap (twin of the web's rightClickFloss.ts rule): unbound by the tables in force (today's),
        // right-click keeps its fixed Floss toward the pointer.
        XCTAssertTrue(right.contains("controller.controls.rightClickFallsBackToFloss"), right)
        XCTAssertTrue(right.contains("requestFlossToward("), right)
        XCTAssertTrue(right.contains("dropEdges: action == .floss"), "bound to Floss: one Floss, aimed at the pointer")
        for signature in ["public override func rightMouseUp(with event: NSEvent)", "public override func otherMouseDown(with event: NSEvent)",
                          "public override func otherMouseUp(with event: NSEvent)"] {
            XCTAssertTrue(view.contains(signature), signature)
        }
        let other = try body(view, "public override func otherMouseDown(with event: NSEvent)")
        XCTAssertTrue(other.contains("super.otherMouseDown(with: event)"), "an unbound button goes on up")
    }

    func testEveryMacLetGoTriggerReachesTheOwner() throws {
        let view = try source("native-apple/MouthLifeApp/Render/MouthLife3DViewport.swift")
        XCTAssertTrue(try body(view, "@objc private func cancelKeyboard()").contains("letGoControls(lane: .appkit)"))
        XCTAssertTrue(try body(view, "@objc private func lostWindowInput()").contains("letGoControls(lane: .mouse)"))
        XCTAssertTrue(try body(view, "public override func viewWillStartLiveResize()").contains("letGoControls()"))
        XCTAssertTrue(view.contains("selector: #selector(inputSourceChanged), name: NSTextInputContext.keyboardSelectionDidChangeNotification"))
        let pad = try source("native-apple/MouthLifeApp/Render/StageGamepad.swift")
        XCTAssertTrue(pad.contains("scene?.letGoControls(lane: .pad)"), "a suspended controller lets go of its lane")
        let scene = try source("native-apple/MouthLifeApp/Render/MouthLifeSceneController.swift")
        let reset = try body(scene, "public func resetStageInput()")
        XCTAssertTrue(reset.contains("stageControls.letGo()"), reset)
        XCTAssertTrue(scene.contains("stageControls.stageMounted()"))
    }

    func testTheShipOneTogglesRetableTheStage() throws {
        let coordinator = try source("native-apple/MouthLifeApp/AppCoordinator.swift")
        for name in ["public func setScrubWhileMoving(_ on: Bool) {", "public func setScrubWithLeftShift(_ on: Bool) {"] {
            XCTAssertTrue(try body(coordinator, name).contains("sceneController.retableControls()"), name)
        }
        XCTAssertFalse(coordinator.contains("sceneController.setScrubWhileMoving("), "the setting reaches the stage through its table")
    }
}
