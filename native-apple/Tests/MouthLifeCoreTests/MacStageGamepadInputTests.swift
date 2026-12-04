#if os(macOS)
import XCTest
@testable import MouthLifeCore

final class MacStageGamepadInputTests: XCTestCase {
    func testMenuHeldAtBaselineRequiresAllControlsToReturnToNeutral() {
        var sample = MacStageGamepadState.Sample()
        sample.buttons = [.menu, .a]
        var pad = MacStageGamepadState()
        pad.baseline(sample)
        XCTAssertFalse(pad.isArmed)
        XCTAssertEqual(pad.update(.button(.a, false)), MacStageGamepadInput())
        XCTAssertFalse(pad.isArmed)
        XCTAssertFalse(pad.requestedPause)
        XCTAssertEqual(pad.update(.button(.menu, true)), MacStageGamepadInput())
        XCTAssertFalse(pad.requestedPause)
        XCTAssertEqual(pad.update(.button(.menu, false)), MacStageGamepadInput())
        XCTAssertTrue(pad.isArmed)
        XCTAssertFalse(pad.requestedPause)
        XCTAssertEqual(pad.update(.button(.menu, true)), MacStageGamepadInput())
        XCTAssertTrue(pad.requestedPause)
    }

    func testFreshMenuTakesPrecedenceOverGameplayInTheSameUpdate() {
        var pad = MacStageGamepadState()
        pad.baseline(.init())
        XCTAssertTrue(pad.update(.rightTrigger(1)).scrub)
        XCTAssertNotEqual(pad.update(.leftStick(Vec2(x: 1, z: 0))).move, .zero)
        XCTAssertEqual(pad.update(.button([.menu, .x, .y, .b], true)), MacStageGamepadInput())
        XCTAssertTrue(pad.requestedPause)
        let holding = pad.update(.button(.menu, true))
        XCTAssertFalse(pad.requestedPause)
        XCTAssertFalse(holding.floss || holding.scan || holding.surge)
        _ = pad.update(.button(.menu, false))
        XCTAssertFalse(pad.requestedPause)
        XCTAssertEqual(pad.update(.button(.menu, true)), MacStageGamepadInput())
        XCTAssertTrue(pad.requestedPause)
    }

    func testBaselineAndHeldControlsRequireAnObservedRelease() {
        var sample = MacStageGamepadState.Sample()
        sample.buttons = [.a, .x, .left, .right]
        sample.leftStick = Vec2(x: 0, z: 1)
        sample.rightStick = Vec2(x: 1, z: 0)
        sample.rightTrigger = 0.30
        var pad = MacStageGamepadState()
        pad.baseline(sample)
        XCTAssertFalse(pad.isArmed)
        for change: MacStageGamepadState.Change in [
            .button(.a, false), .button(.x, false), .leftStick(.zero), .rightStick(.zero),
            .button(.left, false), .rightTrigger(0.25)
        ] {
            XCTAssertEqual(pad.update(change), MacStageGamepadInput())
            XCTAssertFalse(pad.isArmed)
        }
        XCTAssertEqual(pad.update(.button(.right, false)), MacStageGamepadInput())
        XCTAssertTrue(pad.isArmed)
        XCTAssertTrue(pad.update(.button(.x, true)).floss)
    }

    func testTriggerUsesExplicitHysteresisAndCombinesWithA() {
        var pad = MacStageGamepadState()
        pad.baseline(.init())
        let values: [Float] = [0.05, 0.34, 0.35, 0.36, 0.30, 0.25, 0.34, 0.36]
        XCTAssertEqual(values.map { pad.update(.rightTrigger($0)).scrub },
                       [false, false, false, true, true, false, false, true])
        XCTAssertTrue(pad.update(.button(.a, true)).scrub)
        XCTAssertTrue(pad.update(.rightTrigger(0)).scrub)
        XCTAssertFalse(pad.update(.button(.a, false)).scrub)
    }

    func testStickDeadzoneYAxisAndCappedDpadCombination() {
        var pad = MacStageGamepadState()
        pad.baseline(.init())
        XCTAssertEqual(pad.update(.leftStick(Vec2(x: 0, z: 0.18))).move, .zero)
        XCTAssertLessThan(pad.update(.leftStick(Vec2(x: 0, z: 0.19))).move.z, 0)
        XCTAssertEqual(pad.update(.leftStick(Vec2(x: 0, z: -1))).move, Vec2(x: 0, z: 1))
        XCTAssertEqual(pad.update(.leftStick(.zero)).move, .zero)
        XCTAssertEqual(pad.update(.button(.up, true)).move, Vec2(x: 0, z: -1))
        let diagonal = pad.update(.button(.right, true)).move
        XCTAssertEqual(diagonal.x, 1 / sqrt(2.0), accuracy: 1e-10)
        XCTAssertEqual(diagonal.z, -diagonal.x, accuracy: 1e-10)
        let mixed = pad.update(.leftStick(Vec2(x: 1, z: 0))).move
        XCTAssertEqual(hypot(mixed.x, mixed.z), 1, accuracy: 1e-10)
        XCTAssertEqual(mixed.x, -2 * mixed.z, accuracy: 1e-10)
    }

    func testFastTapSurvivesMailboxAndAliasesNeedBothReleased() {
        var pad = MacStageGamepadState()
        pad.baseline(.init())
        var pending = MacStageGamepadInput()
        pending.merge(pad.update(.button(.x, true)))
        pending.merge(pad.update(.button(.x, false)))
        XCTAssertTrue(pending.floss)
        XCTAssertTrue(pad.update(.button(.x, true)).floss)
        XCTAssertFalse(pad.update(.button(.rightShoulder, true)).floss)
        XCTAssertFalse(pad.update(.button(.x, false)).floss)
        XCTAssertFalse(pad.update(.button(.x, true)).floss)
        XCTAssertFalse(pad.update(.button(.rightShoulder, false)).floss)
        XCTAssertFalse(pad.update(.button(.x, false)).floss)
        XCTAssertTrue(pad.update(.button(.rightShoulder, true)).floss)
        pending.merge(pad.update(.button(.y, true)))
        XCTAssertFalse(pad.update(.button(.leftShoulder, true)).surge)
        XCTAssertFalse(pad.update(.button(.y, false)).surge)
        XCTAssertFalse(pad.update(.button(.leftShoulder, false)).surge)
        XCTAssertTrue(pad.update(.button(.leftShoulder, true)).surge)
        pending.merge(pad.update(.button(.b, true)))
        XCTAssertFalse(pad.update(.button(.b, true)).scan)
        pending.merge(pad.update(.button(.b, false)))
        XCTAssertTrue(pending.surge)
        XCTAssertTrue(pending.scan)
        pending.merge(pad.update(.button(.a, true)))
        pending.clearActions()
        XCTAssertFalse(pending.floss)
        XCTAssertFalse(pending.surge)
        XCTAssertFalse(pending.scan)
        XCTAssertTrue(pending.scrub)
    }

    func testFlossAimIsLatchedOnTheFirstPendingEdge() {
        var pad = MacStageGamepadState()
        pad.baseline(.init())
        var pending = MacStageGamepadInput()
        _ = pad.update(.rightStick(Vec2(x: 0, z: 1)))
        pending.merge(pad.update(.button(.x, true)))
        pending.merge(pad.update(.rightStick(Vec2(x: 1, z: 0))))
        pending.merge(pad.update(.button(.x, false)))
        pending.merge(pad.update(.button(.rightShoulder, true)))
        XCTAssertEqual(pending.flossDirection, Vec2(x: 0, z: -1))
        pending.clearActions()
        XCTAssertNil(pending.flossDirection)
        _ = pad.update(.button(.rightShoulder, false))
        _ = pad.update(.rightStick(Vec2(x: 0.30, z: 0)))
        pending.merge(pad.update(.button(.x, true)))
        pending.merge(pad.update(.button(.x, false)))
        _ = pad.update(.rightStick(Vec2(x: 1, z: 0)))
        pending.merge(pad.update(.button(.x, true)))
        XCTAssertTrue(pending.floss)
        XCTAssertNil(pending.flossDirection)
    }

    func testSimulationMergePreservesKeyboardAndPointerOwnership() {
        var input = MacStageGamepadInput()
        input.move = Vec2(x: 0, z: -0.8)
        input.floss = true
        input.flossDirection = Vec2(x: 1, z: 0)
        input.scan = true
        let probe = Vec2(x: 3, z: 4)

        let pointer = Vec2(x: 7, z: 5)
        var combined = SessionInputCommand(moveX: 1, directTargetWorldPos: pointer,
                                           scrubHeld: true, fireRinseRequested: true)
        input.apply(to: &combined, probe: probe, keyboardMoves: true)
        XCTAssertEqual(combined.moveX, 1)
        XCTAssertEqual(combined.moveZ, 0)
        XCTAssertEqual(combined.aimWorldPos, pointer)
        XCTAssertEqual(combined.directTargetWorldPos, pointer)
        XCTAssertTrue(combined.scrubHeld)
        XCTAssertTrue(combined.fireRinseRequested)
        XCTAssertTrue(combined.fireDiscloseRequested)

        let explicitAim = Vec2(x: 8, z: 4)
        var aimed = SessionInputCommand(moveX: 1, directTargetWorldPos: pointer,
                                        aimWorldPos: explicitAim, fireFlossRequested: true)
        input.apply(to: &aimed, probe: probe, keyboardMoves: false)
        XCTAssertEqual(aimed.moveX, 0)
        XCTAssertEqual(aimed.moveZ, -0.8)
        XCTAssertEqual(aimed.aimWorldPos, explicitAim)

        var noPointer = SessionInputCommand()
        input.apply(to: &noPointer, probe: probe, keyboardMoves: false)
        XCTAssertEqual(noPointer.aimWorldPos, Vec2(x: probe.x + GameConfig.flossLength, z: probe.z))
        input.flossDirection = nil
        var smart = SessionInputCommand()
        input.apply(to: &smart, probe: probe, keyboardMoves: false)
        XCTAssertTrue(smart.fireFlossRequested)
        XCTAssertNil(smart.aimWorldPos)
    }
}
#endif
