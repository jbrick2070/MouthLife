import XCTest
@testable import MouthLifeCore

/// The Apple controller in a stage (slice 2.4; Ship 1's `MacStageGamepadInputTests`, renamed): the
/// cross-OS `PadSampler` turns element changes into `p:<i>` presses and releases, and `StageControls`
/// gives them their actions from the live table (legacy here: A and RT scrub, X and RB Floss, Y and LB
/// Surge, B Scan, Menu pauses, the D-pad moves). Each case keeps the meaning of its Ship 1 original;
/// one changes on purpose and says so (the D-pad now overrides the stick, Q17).
final class StagePadTests: XCTestCase {
    private struct Pad {
        var sampler = PadSampler()
        // DESIGN-212 F4: these cases pin the legacy pad map, so they name it now that the defaults are v2.
        var controls = StageControls(stored: nil, platform: .mac, version: .legacy)
        var mailbox = ControlMailbox()
        var immediates: [ImmediateAction] = []

        init(_ sample: PadSampler.Sample = .init()) { baseline(sample) }

        mutating func baseline(_ sample: PadSampler.Sample) {
            sampler.baseline(sample)
            if sampler.isArmed { controls.rearm(.pad, tokens: PadSampler.allTokens) }
        }

        var isArmed: Bool { sampler.isArmed }

        /// One element change, then a publish (what the app does on each handler call).
        @discardableResult
        mutating func update(_ change: PadSampler.Change) -> [ImmediateAction] {
            let wasArmed = sampler.isArmed
            guard let out = sampler.update(change) else {
                if !wasArmed, sampler.isArmed { controls.rearm(.pad, tokens: PadSampler.allTokens) }
                return []
            }
            let now = controls.applyPad(out)
            immediates += now
            controls.publish(into: &mailbox)
            return now
        }

        /// What the next fixed step takes (and clears the edges of).
        mutating func step() -> ControlMailbox { mailbox.take() }
        /// The levels now, without taking edges.
        var levels: ControlMailbox { mailbox }
    }

    private func sample(_ buttons: [PadButtons.Element], left: Vec2 = .zero, right: Vec2 = .zero, rt: Double = 0) -> PadSampler.Sample {
        var s = PadSampler.Sample()
        for b in buttons { s[b] = 1 }
        s.leftStick = left
        s.rightStick = right
        s[.rightTrigger] = rt
        return s
    }

    func testMenuHeldAtBaselineRequiresAllControlsToReturnToNeutral() {
        var pad = Pad(sample([.buttonMenu, .buttonA]))
        XCTAssertFalse(pad.isArmed)
        XCTAssertEqual(pad.update(.button(.buttonA, 0)), [])
        XCTAssertFalse(pad.isArmed)
        XCTAssertEqual(pad.update(.button(.buttonMenu, 1)), [])
        XCTAssertEqual(pad.update(.button(.buttonMenu, 0)), [])
        XCTAssertTrue(pad.isArmed)
        XCTAssertEqual(pad.step(), ControlMailbox(), "nothing fired while unarmed")
        XCTAssertEqual(pad.update(.button(.buttonMenu, 1)), [.pause])
    }

    func testAStickHeldAtBaselineAlsoKeepsThePadUnarmed() {
        var pad = Pad(sample([], left: Vec2(x: 0, z: 1)))
        XCTAssertFalse(pad.isArmed, "the resolver only unarms buttons, so the sampler keeps the stick rule")
        pad.update(.button(.buttonX, 1))
        XCTAssertFalse(pad.step().flossFire)
        pad.update(.button(.buttonX, 0))
        pad.update(.leftStick(.zero))
        XCTAssertTrue(pad.isArmed)
        pad.update(.button(.buttonX, 1))
        XCTAssertTrue(pad.step().flossFire)
    }

    func testFreshMenuTakesPrecedenceOverGameplayInTheSameUpdate() {
        var pad = Pad()
        pad.update(.button(.rightTrigger, 1))
        XCTAssertTrue(pad.levels.scrubHeld)
        pad.update(.leftStick(Vec2(x: 1, z: 0)))
        XCTAssertNotEqual(pad.levels.stickX, 0)
        XCTAssertEqual(pad.update(.buttons([.buttonMenu, .buttonX, .buttonY, .buttonB], 1)), [.pause])
        let taken = pad.step()
        XCTAssertFalse(taken.flossFire || taken.surgeFire || taken.scanFire, "nothing else in that update counts")
        XCTAssertFalse(taken.scrubHeld, "the pause let go of everything")
        XCTAssertEqual(taken.stickX, 0)
        XCTAssertEqual(pad.update(.button(.buttonMenu, 1)), [], "holding Menu is not a second pause")
        pad.update(.button(.buttonMenu, 0))
        XCTAssertEqual(pad.update(.button(.buttonMenu, 1)), [.pause])
    }

    func testBaselineAndHeldControlsRequireAnObservedRelease() {
        var pad = Pad(sample([.buttonA, .buttonX, .dpadLeft, .dpadRight], left: Vec2(x: 0, z: 1), right: Vec2(x: 1, z: 0), rt: 0.30))
        XCTAssertFalse(pad.isArmed)
        for change: PadSampler.Change in [
            .button(.buttonA, 0), .button(.buttonX, 0), .leftStick(.zero), .rightStick(.zero),
            .button(.dpadLeft, 0), .button(.rightTrigger, 0.25),
        ] {
            XCTAssertEqual(pad.update(change), [])
            XCTAssertFalse(pad.isArmed)
            XCTAssertEqual(pad.step(), ControlMailbox())
        }
        pad.update(.button(.dpadRight, 0))
        XCTAssertTrue(pad.isArmed)
        pad.update(.button(.buttonX, 1))
        XCTAssertTrue(pad.step().flossFire)
    }

    func testTriggerUsesExplicitHysteresisAndCombinesWithA() {
        var pad = Pad()
        let values = [0.05, 0.34, 0.35, 0.36, 0.30, 0.25, 0.34, 0.36]
        XCTAssertEqual(values.map { v -> Bool in pad.update(.button(.rightTrigger, v)); return pad.levels.scrubHeld },
                       [false, false, false, true, true, false, false, true])
        pad.update(.button(.buttonA, 1))
        XCTAssertTrue(pad.levels.scrubHeld)
        pad.update(.button(.rightTrigger, 0))
        XCTAssertTrue(pad.levels.scrubHeld, "A still scrubs")
        pad.update(.button(.buttonA, 0))
        XCTAssertFalse(pad.levels.scrubHeld)
    }

    /// Changed on purpose (Q17, written down in DESIGN §2.8): the D-pad overrides the stick instead of
    /// being summed with it and capped. The dead zone and the inverted Y are kept.
    func testStickDeadzoneYAxisAndDpadOverride() {
        var pad = Pad()
        pad.update(.leftStick(Vec2(x: 0, z: 0.18)))
        XCTAssertEqual([pad.levels.stickX, pad.levels.stickZ], [0, 0])
        pad.update(.leftStick(Vec2(x: 0, z: 0.19)))
        XCTAssertLessThan(pad.levels.stickZ, 0)
        pad.update(.leftStick(Vec2(x: 0, z: -1)))
        XCTAssertEqual(pad.levels.stickZ, 1)
        pad.update(.leftStick(.zero))
        XCTAssertEqual([pad.levels.stickX, pad.levels.stickZ], [0, 0])
        pad.update(.button(.dpadUp, 1))
        XCTAssertEqual([pad.levels.moveX, pad.levels.moveZ], [0, -1])
        pad.update(.button(.dpadRight, 1))
        XCTAssertEqual([pad.levels.moveX, pad.levels.moveZ], [1, -1], "the session clamps the length")
        pad.update(.button(.dpadUp, 0))
        pad.update(.leftStick(Vec2(x: -1, z: 0)))
        // Stick left plus D-pad right gives right: the digital move wins in the merge.
        var state = ControlMergeState()
        let cmd = ControlMerge.merge(.idle, pad.levels, probe: .zero, flossLength: GameConfig.flossLength, zipActive: false, state: &state)
        XCTAssertEqual([cmd.moveX, cmd.moveZ], [1, 0])
        pad.update(.button(.dpadRight, 0))
        let stickOnly = ControlMerge.merge(.idle, pad.levels, probe: .zero, flossLength: GameConfig.flossLength, zipActive: false, state: &state)
        XCTAssertEqual(stickOnly.moveX, -1)
    }

    func testFastTapSurvivesUntilTheStepAndAliasesNeedBothReleased() {
        var pad = Pad()
        pad.update(.button(.buttonX, 1))
        pad.update(.button(.buttonX, 0))
        XCTAssertTrue(pad.step().flossFire, "a tap between two steps still Flosses")
        pad.update(.button(.buttonX, 1))
        XCTAssertTrue(pad.step().flossFire)
        pad.update(.button(.rightShoulder, 1))
        XCTAssertFalse(pad.step().flossFire, "RB while X is down: the same hold")
        pad.update(.button(.buttonX, 0))
        pad.update(.button(.buttonX, 1))
        XCTAssertFalse(pad.step().flossFire, "RB is still down")
        pad.update(.button(.rightShoulder, 0))
        pad.update(.button(.buttonX, 0))
        XCTAssertFalse(pad.step().flossFire)
        pad.update(.button(.rightShoulder, 1))
        XCTAssertTrue(pad.step().flossFire, "both were released: a new Floss")

        pad.update(.button(.buttonY, 1))
        pad.update(.button(.leftShoulder, 1))
        pad.update(.button(.buttonY, 0))
        pad.update(.button(.leftShoulder, 0))
        pad.update(.button(.buttonB, 1))
        pad.update(.button(.buttonB, 0))
        pad.update(.button(.buttonA, 1))
        let pending = pad.step()
        XCTAssertTrue(pending.surgeFire, "Y then LB: one Surge")
        XCTAssertTrue(pending.scanFire)
        let next = pad.step()
        XCTAssertFalse(next.flossFire || next.surgeFire || next.scanFire, "edges go once taken")
        XCTAssertTrue(next.scrubHeld, "levels stay")
        pad.update(.button(.leftShoulder, 1))
        XCTAssertTrue(pad.step().surgeFire)
    }

    func testFlossAimIsLatchedOnTheFirstPendingEdge() {
        var pad = Pad()
        pad.update(.rightStick(Vec2(x: 0, z: 1)))
        pad.update(.button(.buttonX, 1))
        pad.update(.rightStick(Vec2(x: 1, z: 0)))
        pad.update(.button(.buttonX, 0))
        pad.update(.button(.rightShoulder, 1))
        let first = pad.step()
        XCTAssertTrue(first.flossFire && first.flossAimSet)
        XCTAssertEqual(Vec2(x: first.flossAimX, z: first.flossAimZ), Vec2(x: 0, z: -1))
        XCTAssertFalse(pad.step().flossAimSet, "taken with its edge")
        pad.update(.button(.rightShoulder, 0))
        pad.update(.rightStick(Vec2(x: 0.30, z: 0))) // inside the aim dead zone
        pad.update(.button(.buttonX, 1))
        pad.update(.button(.buttonX, 0))
        pad.update(.rightStick(Vec2(x: 1, z: 0)))
        pad.update(.button(.buttonX, 1))
        let second = pad.step()
        XCTAssertTrue(second.flossFire)
        XCTAssertFalse(second.flossAimSet, "the first pending Floss chose the smart aim and keeps it")
    }

    func testSimulationMergePreservesKeyboardAndPointerOwnership() {
        var mb = ControlMailbox()
        mb.stickZ = -0.8
        mb.flossFire = true
        mb.flossAimSet = true
        mb.flossAimX = 1
        mb.scanFire = true
        let probe = Vec2(x: 3, z: 4)
        var state = ControlMergeState()
        func merge(_ base: SessionInputCommand, _ mb: ControlMailbox) -> SessionInputCommand {
            ControlMerge.merge(base, mb, probe: probe, flossLength: GameConfig.flossLength, zipActive: false, state: &state)
        }

        let pointer = Vec2(x: 7, z: 5)
        var keys = mb
        keys.moveX = 1 // a key held moves, the stick does not
        let combined = merge(SessionInputCommand(directTargetWorldPos: pointer, scrubHeld: true, fireRinseRequested: true), keys)
        XCTAssertEqual(combined.moveX, 1)
        XCTAssertEqual(combined.moveZ, 0)
        XCTAssertEqual(combined.aimWorldPos, pointer, "an active mouse drag aims the pad's Floss")
        XCTAssertEqual(combined.directTargetWorldPos, pointer)
        XCTAssertTrue(combined.scrubHeld)
        XCTAssertTrue(combined.fireRinseRequested)
        XCTAssertTrue(combined.fireDiscloseRequested)

        let explicitAim = Vec2(x: 8, z: 4)
        let aimed = merge(SessionInputCommand(moveX: 1, directTargetWorldPos: pointer, aimWorldPos: explicitAim, fireFlossRequested: true), mb)
        XCTAssertEqual(aimed.moveX, 0)
        XCTAssertEqual(aimed.moveZ, -0.8)
        XCTAssertEqual(aimed.aimWorldPos, explicitAim, "a directed Floss keeps its own aim")

        let noPointer = merge(SessionInputCommand(), mb)
        XCTAssertEqual(noPointer.aimWorldPos, Vec2(x: probe.x + GameConfig.flossLength, z: probe.z))
        var smartMb = mb
        smartMb.flossAimSet = false
        let smart = merge(SessionInputCommand(), smartMb)
        XCTAssertTrue(smart.fireFlossRequested)
        XCTAssertNil(smart.aimWorldPos)
    }

    func testNewElementsAreReadAndTheLegacyTableIgnoresThem() {
        var pad = Pad()
        for element: PadButtons.Element in [.leftTrigger, .buttonOptions, .leftThumbstickButton, .rightThumbstickButton] {
            pad.update(.button(element, 1))
            XCTAssertEqual(pad.step(), ControlMailbox(), "\(element) is unbound under the legacy table")
            pad.update(.button(element, 0))
        }
        // A stored table can bind them (2.8): LT Surges through the hysteresis.
        pad.controls = StageControls(stored: #"{"v":1,"pad":{"surge":["p:3","p:6"]}}"#, platform: .mac, version: .legacy)
        pad.update(.button(.leftTrigger, 0.36))
        XCTAssertTrue(pad.step().surgeFire)
    }
}
