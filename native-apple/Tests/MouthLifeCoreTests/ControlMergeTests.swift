import Foundation
import XCTest
@testable import MouthLifeCore

/// A6-auto: the auto-scrub rule, `scrubWhileMoving && hypot(finalMove) > 0.06`, on the final merged
/// move. Its twin is tests/controlMerge.test.ts; both read tests/fixtures/controlBindings.json,
/// merge.autoScrub. The Mac's stage (slice 2.4: `StageControls`, the mailbox and `ControlMerge.merge`)
/// applies it on the final move and keeps the setting through every let-go (pause, mode change,
/// stage mount, layout change).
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

    /// The Mac stage's lanes as the app runs them (slice 2.4): presses go to `StageControls`, which
    /// publishes into the mailbox; the step merges the mailbox into the base command.
    private struct Lanes {
        var controls = StageControls(stored: nil, platform: .mac)
        var mailbox = ControlMailbox()
        var state = ControlMergeState()

        mutating func setAuto(_ on: Bool) {
            controls.retable(stored: ControlSettings.withScrubWhileMoving(nil, on))
            controls.publish(into: &mailbox)
        }

        mutating func press(_ token: String, lane: ControlLane = .appkit) {
            _ = controls.press(token, lane: lane, fresh: true)
            controls.publish(into: &mailbox)
        }

        mutating func release(_ token: String, lane: ControlLane = .appkit) {
            controls.release(token, lane: lane)
            controls.publish(into: &mailbox)
        }

        mutating func letGo() {
            controls.letGo()
            controls.publish(into: &mailbox)
        }

        mutating func sticks(_ move: Vec2) {
            controls.setSticks(move: move, aim: .zero)
            controls.publish(into: &mailbox)
        }

        mutating func command(_ base: SessionInputCommand = .idle, probe: Vec2 = Vec2(x: 5, z: 5)) -> SessionInputCommand {
            ControlMerge.merge(base, mailbox.take(), probe: probe, flossLength: GameConfig.flossLength, zipActive: false, state: &state)
        }
    }

    private static let w = "k:26", space = "k:44"

    func testKeyboardMovementScrubsOnlyWithAutoOn() {
        var lanes = Lanes()
        lanes.setAuto(false) // DESIGN-212 F4: start from a chosen Hold (auto is the v2 default)
        lanes.press(Self.w)
        XCTAssertEqual(lanes.command().moveZ, -1)
        XCTAssertFalse(lanes.command().scrubHeld)
        lanes.setAuto(true)
        XCTAssertTrue(lanes.command().scrubHeld)
        lanes.release(Self.w)
        XCTAssertFalse(lanes.command().scrubHeld)
        lanes.press(Self.space)
        XCTAssertTrue(lanes.command().scrubHeld, "Space still scrubs standing still")
    }

    func testControllerStickCountsAfterItsDeadZone() {
        var sampler = PadSampler()
        sampler.baseline(.init())
        var lanes = Lanes()
        // DESIGN-212 §2.2a: the stick follows the controller's own mode (padScrubMode), not the keyboard's.
        lanes.controls.retable(stored: #"{"v":1,"padScrubMode":"auto"}"#)
        lanes.sticks(sampler.update(.leftStick(Vec2(x: 0.5, z: 0)))!.move)
        XCTAssertGreaterThan(lanes.command().moveX, 0)
        XCTAssertTrue(lanes.command().scrubHeld)
        lanes.sticks(sampler.update(.leftStick(Vec2(x: 0.1, z: 0)))!.move) // inside the dead zone
        XCTAssertEqual(lanes.command().moveX, 0)
        XCTAssertFalse(lanes.command().scrubHeld)
    }

    func testHudStickAndPointerKeepScrubbingAsBefore() {
        var lanes = Lanes()
        let base = SessionInputCommand(moveX: 0.4, moveZ: 0, scrubHeld: true)
        XCTAssertTrue(lanes.command(base).scrubHeld)
        lanes.setAuto(true)
        XCTAssertTrue(lanes.command(SessionInputCommand(moveX: 0.4)).scrubHeld, "the HUD stick's move counts as moving")
        XCTAssertFalse(lanes.command(SessionInputCommand(moveX: 0.04)).scrubHeld)
    }

    func testAutoOnPauseResumeStillScrubs() {
        var lanes = Lanes()
        lanes.setAuto(true)
        lanes.press(Self.w)
        XCTAssertTrue(lanes.command().scrubHeld)
        lanes.letGo() // pause: AppCoordinator.setArcadePaused -> resetStageInput
        XCTAssertTrue(lanes.mailbox.scrubWhileMoving)
        XCTAssertEqual(lanes.command(), .idle, "nothing held survives the pause")
        lanes.release(Self.w)
        lanes.press(Self.w) // resume, and W again
        XCTAssertTrue(lanes.command().scrubHeld)
    }

    func testAutoOnSurvivesAStageMountAndAFocusOrControllerRelease() {
        var lanes = Lanes()
        lanes.setAuto(true)
        lanes.letGo() // mountStage and setMode -> resetStageInput; a Duo layout change does the same
        lanes.controls.letGo(lane: .appkit) // the playfield lost the keyboard
        lanes.controls.letGo(lane: .pad) // the controller was suspended
        lanes.press(Self.w)
        XCTAssertTrue(lanes.command().scrubHeld)
    }

    func testTakeKeepsLevelsAndDropsEdges() {
        var lanes = Lanes()
        lanes.setAuto(true)
        lanes.press(Self.w)
        lanes.press("k:8") // E
        lanes.press("k:20") // Q
        lanes.press("k:21") // R
        let first = lanes.command()
        XCTAssertTrue(first.fireFlossRequested && first.fireRinseRequested && first.fireDiscloseRequested)
        let next = lanes.command()
        XCTAssertTrue(next.scrubHeld)
        XCTAssertFalse(next.fireFlossRequested || next.fireRinseRequested || next.fireDiscloseRequested)
    }

    /// X11, at the session: with auto-scrub on, WASD with no Space raises the clean percentage over
    /// 10 s; with it off, the same walk cleans nothing. (The app's render step feeds the session
    /// exactly this command: `ControlMerge.merge` on the taken mailbox, checked below.)
    func testWalkingWithAutoScrubCleansAndWithoutItDoesNot() {
        func cleanAfterWalk(auto: Bool) -> Double {
            let session = WorldSession(cartridge: WorldRegistry.world1, save: SaveSystem.createDefaultSave(nowEpochMs: 1_700_000_000_000), mode: .arcade, events: EventBus())
            var lanes = Lanes()
            lanes.setAuto(auto)
            let start = session.grid.worldCleanRatio
            var held: String?
            for step in 0..<600 {
                // D for a second, then A for a second, over and over: never standing still
                let key = (step / 60) % 2 == 0 ? "k:7" : "k:4"
                if key != held {
                    if let held { lanes.release(held) }
                    lanes.press(key)
                    held = key
                }
                session.step(dt: 1.0 / 60.0, input: lanes.command(probe: session.probePos))
            }
            return session.grid.worldCleanRatio - start
        }
        XCTAssertGreaterThan(cleanAfterWalk(auto: true), 0.005)
        XCTAssertLessThanOrEqual(cleanAfterWalk(auto: false), 0.0)
    }

    /// The scene controller owns the stage's `StageControls` on the main actor: `resetStageInput`
    /// lets go of the resolver and clears the mailbox (the mailbox keeps the auto-scrub setting), and
    /// the render step takes the mailbox inside the lock and merges it after building the base command.
    func testSceneControllerKeepsTheSettingThroughResetStageInput() throws {
        let src = try String(contentsOf: Self.root.appendingPathComponent("native-apple/MouthLifeApp/Render/MouthLifeSceneController.swift"), encoding: .utf8)
        let reset = try XCTUnwrap(src.range(of: "public func resetStageInput() {"))
        let body = String(src[reset.upperBound...].prefix(900))
        XCTAssertTrue(body.contains("stageControls.letGo()"), body)
        XCTAssertTrue(body.contains("controls.clear()"), body)
        XCTAssertTrue(src.contains("input.controls.take()"), "the step takes the mailbox inside the one lock")
        XCTAssertTrue(src.contains("ControlMerge.merge(input, held.controls, probe: session.probePos"))
        XCTAssertTrue(src.contains("surgeAutoReady: session.surgeAutoFireReady"), "Fire when full waits for a fill during play")
        XCTAssertTrue(src.contains("zipActive: session.probeZip != nil"))
        XCTAssertFalse(src.contains("MacStageInput"), "the Ship 1 lanes are gone")
    }
}
