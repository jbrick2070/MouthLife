import Foundation
import XCTest
@testable import MouthLifeCore

/// A6-auto: the auto-scrub rule, `scrubWhileMoving && hypot(finalMove) > 0.06`, on the final merged
/// move. Its twin is tests/controlMerge.test.ts; both read tests/fixtures/controlBindings.json,
/// merge.autoScrub. The Mac's stage lanes (`MacStageInput`) apply it after the controller, and
/// keep the setting through every let-go (pause, mode change, stage mount, layout change).
final class ControlMergeTests: XCTestCase {
    static let root = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()

    static let vectors: [[String: Any]] = {
        let data = try! Data(contentsOf: root.appendingPathComponent("tests/fixtures/controlBindings.json"))
        let json = try! JSONSerialization.jsonObject(with: data) as! [String: Any]
        return ((json["merge"] as? [String: Any])?["autoScrub"] as? [[String: Any]]) ?? []
    }()

    func testUsesTheWebStickThresholdComparedWithGreaterThan() {
        XCTAssertEqual(ControlMerge.autoScrubMoveThreshold, 0.06)
    }

    func testSharedVectors() {
        XCTAssertGreaterThanOrEqual(Self.vectors.count, 10)
        for v in Self.vectors {
            let name = v["name"] as! String
            let out = ControlMerge.scrubHeld(
                scrubWhileMoving: v["scrubWhileMoving"] as! Bool,
                moveX: (v["moveX"] as! NSNumber).doubleValue,
                moveZ: (v["moveZ"] as! NSNumber).doubleValue,
                baseScrub: v["baseScrub"] as! Bool,
                heldScrub: v["heldScrub"] as! Bool
            )
            XCTAssertEqual(out, v["scrubHeld"] as! Bool, name)
        }
    }

    #if os(macOS)
    private func command(_ lanes: MacStageInput, base: SessionInputCommand = .idle) -> SessionInputCommand {
        var cmd = base
        lanes.apply(to: &cmd, probe: Vec2(x: 5, z: 5))
        return cmd
    }

    private func pressW(_ lanes: inout MacStageInput) { lanes.keyboardMove = Vec2(x: 0, z: -1) }

    func testKeyboardMovementScrubsOnlyWithAutoOn() {
        var lanes = MacStageInput()
        pressW(&lanes)
        XCTAssertEqual(command(lanes).moveZ, -1)
        XCTAssertFalse(command(lanes).scrubHeld)
        lanes.scrubWhileMoving = true
        XCTAssertTrue(command(lanes).scrubHeld)
        lanes.keyboardMove = .zero
        XCTAssertFalse(command(lanes).scrubHeld)
        lanes.keyboardScrub = true
        XCTAssertTrue(command(lanes).scrubHeld, "Space still scrubs standing still")
    }

    func testControllerStickCountsAfterItsDeadZone() {
        var pad = MacStageGamepadState()
        pad.baseline(.init())
        var lanes = MacStageInput()
        lanes.scrubWhileMoving = true
        lanes.gamepad.merge(pad.update(.leftStick(Vec2(x: 0.5, z: 0))))
        XCTAssertGreaterThan(command(lanes).moveX, 0)
        XCTAssertTrue(command(lanes).scrubHeld)
        lanes.gamepad.merge(pad.update(.leftStick(Vec2(x: 0.1, z: 0)))) // inside the dead zone
        XCTAssertEqual(command(lanes).moveX, 0)
        XCTAssertFalse(command(lanes).scrubHeld)
    }

    func testHudStickAndPointerKeepScrubbingAsBefore() {
        var lanes = MacStageInput()
        let base = SessionInputCommand(moveX: 0.4, moveZ: 0, scrubHeld: true)
        XCTAssertTrue(command(lanes, base: base).scrubHeld)
        lanes.scrubWhileMoving = true
        XCTAssertTrue(command(lanes, base: SessionInputCommand(moveX: 0.4)).scrubHeld, "the HUD stick's move counts as moving")
        XCTAssertFalse(command(lanes, base: SessionInputCommand(moveX: 0.04)).scrubHeld)
    }

    func testAutoOnPauseResumeStillScrubs() {
        var lanes = MacStageInput()
        lanes.scrubWhileMoving = true
        pressW(&lanes)
        XCTAssertTrue(command(lanes).scrubHeld)
        lanes.letGo() // pause: AppCoordinator.setArcadePaused -> resetStageInput
        XCTAssertTrue(lanes.scrubWhileMoving)
        XCTAssertEqual(command(lanes), .idle, "nothing held survives the pause")
        pressW(&lanes) // resume, and W again
        XCTAssertTrue(command(lanes).scrubHeld)
    }

    func testAutoOnSurvivesAStageMountAndAFocusOrControllerRelease() {
        var lanes = MacStageInput()
        lanes.scrubWhileMoving = true
        lanes.letGo() // mountStage and setMode -> resetStageInput; a Duo layout change does the same
        lanes.releaseKeyboard()
        lanes.releaseGamepad()
        pressW(&lanes)
        XCTAssertTrue(command(lanes).scrubHeld)
    }

    func testClearPendingKeepsLevelsAndDropsEdges() {
        var lanes = MacStageInput()
        lanes.scrubWhileMoving = true
        pressW(&lanes)
        lanes.keyboardActions = [.floss, .surge, .scan]
        XCTAssertTrue(command(lanes).fireFlossRequested)
        lanes.clearPending()
        XCTAssertEqual(lanes.keyboardActions, [])
        XCTAssertTrue(command(lanes).scrubHeld)
        XCTAssertFalse(command(lanes).fireFlossRequested)
    }

    /// X11, at the session: with auto-scrub on, WASD with no Space raises the clean percentage over
    /// 10 s; with it off, the same walk cleans nothing. (The app's render step feeds the session
    /// exactly this command: `held.mac.apply(to:probe:)`, checked below.)
    func testWalkingWithAutoScrubCleansAndWithoutItDoesNot() {
        func cleanAfterWalk(auto: Bool) -> Double {
            let session = WorldSession(cartridge: WorldRegistry.world1, save: SaveSystem.createDefaultSave(nowEpochMs: 1_700_000_000_000), mode: .arcade, events: EventBus())
            var lanes = MacStageInput()
            lanes.scrubWhileMoving = auto
            let start = session.grid.worldCleanRatio
            for step in 0..<600 {
                // D for a second, then A for a second, over and over: never standing still
                lanes.keyboardMove = Vec2(x: (step / 60) % 2 == 0 ? 1 : -1, z: 0)
                var cmd = SessionInputCommand.idle
                lanes.apply(to: &cmd, probe: session.probePos)
                session.step(dt: 1.0 / 60.0, input: cmd)
            }
            return session.grid.worldCleanRatio - start
        }
        XCTAssertGreaterThan(cleanAfterWalk(auto: true), 0.005)
        XCTAssertLessThanOrEqual(cleanAfterWalk(auto: false), 0.0)
    }

    /// The scene controller keeps `MacStageInput` behind its stage-input lock: its let-go keeps the
    /// setting, and the render step applies the lanes after building the base command.
    func testSceneControllerKeepsTheSettingThroughResetStageInput() throws {
        let src = try String(contentsOf: Self.root.appendingPathComponent("native-apple/MouthLifeApp/Render/MouthLifeSceneController.swift"), encoding: .utf8)
        let reset = try XCTUnwrap(src.range(of: "public func resetStageInput() {"))
        let body = String(src[reset.upperBound...].prefix(600))
        XCTAssertTrue(body.contains("mac.letGo()"), body)
        XCTAssertTrue(src.contains("held.mac.apply(to: &macInput, probe: session.probePos)"))
        XCTAssertTrue(src.contains("func setScrubWhileMoving(_ on: Bool)"))
        XCTAssertTrue(src.contains("stageInput.withLock { $0.mac.scrubWhileMoving = on }"))
    }
    #endif
}
