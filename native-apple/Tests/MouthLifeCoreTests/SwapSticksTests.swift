import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 2.8b (c): Swap sticks (DESIGN §2.13, the Controller options). The stage sampler reads the
/// stored swapSticks: the right stick moves and the left aims, each with the dead zone of its job, and
/// arming checks each stick against its new job. Menus keep the left stick. Twin of
/// tests/swapSticks.test.ts; both read tests/fixtures/controlBindings.json, swapSticks.
final class SwapSticksTests: XCTestCase {
    private var vectors: [[String: Any]] {
        (ControlModelTests.json["swapSticks"] as! [String: Any])["vectors"] as! [[String: Any]]
    }

    /// The fixture's raw sticks are y-down (the web's axes); the Apple controller reads +Y up.
    private func raw(_ v: Any?) -> Vec2 {
        let a = v as! [Double]
        return Vec2(x: a[0], z: -a[1])
    }

    func testWhichStickMovesAndWhichAims() {
        for v in vectors {
            let name = v["name"] as! String
            var sample = PadSampler.Sample()
            sample.leftStick = raw(v["left"])
            sample.rightStick = raw(v["right"])
            let got = PadSampler.gameplaySticks(sample, swap: v["swapSticks"] as! Bool)
            let move = v["move"] as! [Double], aim = v["aim"] as! [Double]
            XCTAssertEqual(got.move.x, move[0], accuracy: 1e-9, name)
            XCTAssertEqual(got.move.z, move[1], accuracy: 1e-9, name)
            XCTAssertEqual(got.aim.x, aim[0], accuracy: 1e-9, name)
            XCTAssertEqual(got.aim.z, aim[1], accuracy: 1e-9, name)
        }
    }

    func testTheSamplerMovesWithTheRightStickWhenSwapped() {
        var sampler = PadSampler()
        sampler.swapSticks = true
        sampler.baseline(PadSampler.Sample())
        XCTAssertTrue(sampler.isArmed)
        let out = sampler.update(.rightStick(Vec2(x: 0, z: 1)))
        XCTAssertEqual(out?.move.z ?? 0, -1, accuracy: 1e-9, "up on the right stick moves up the screen")
        XCTAssertEqual(out?.aim, .zero)
        let aimed = sampler.update(.leftStick(Vec2(x: 1, z: 0)))
        XCTAssertEqual(aimed?.aim.x ?? 0, 1, accuracy: 1e-9, "the left stick aims")
    }

    func testArmingChecksEachStickAgainstItsJob() {
        var left = PadSampler.Sample()
        left.leftStick = Vec2(x: 0.25, z: 0) // past the move dead zone, under the aim dead zone
        var plain = PadSampler()
        plain.baseline(left)
        XCTAssertFalse(plain.isArmed, "not swapped, the left stick moves: 0.25 is not at rest")
        var swapped = PadSampler()
        swapped.swapSticks = true
        swapped.baseline(left)
        XCTAssertTrue(swapped.isArmed, "swapped, the left stick aims: 0.25 is at rest")
    }

    // MARK: The option

    func testTheOptionIsStoredAndOffered() {
        var r = ControlsRemap(raw: nil, platform: .mac, version: ControlModel.defaultsVersion)
        XCTAssertEqual(r.setSwapSticks(true), .stored)
        XCTAssertTrue(r.model.swapSticks)
        XCTAssertEqual(r.setSwapSticks(true), .none)
        XCTAssertEqual(ControlsScreenCopy.swapSticks, "Swap sticks")

        let env = ControlsGuide.Env(platform: .mac)
        var s = ControlsScreenIDs.Screen(block: ControlsGuide.howButtonsWork(env, input: .pad, scrubMode: .hold),
                                         inputCount: ControlsGuide.inputs(env).count, input: .pad,
                                         options: ControlsGuide.options(.pad, platform: .mac, duoFoldSeen: true))
        s.remapRows = []
        s.remapClass = .pad
        s.swapSticks = true
        s.buttonNames = true
        XCTAssertEqual(Array(ControlsScreenIDs.ordered(s).suffix(4)),
                       [ControlsScreenIDs.swapSticks, ControlsScreenIDs.buttonNames, ControlsScreenIDs.resetInput, ControlsScreenIDs.resetAll])
    }

    /// DESIGN-212 lane P: the swapped rows have their English now, so none is left out.
    func testTheFixedStickRowsReadTheStickTheGuideGivesThem() {
        XCTAssertEqual(ControlsScreenCopy.fixedText(.stickMove, stick: .left), "Left stick: move")
        XCTAssertEqual(ControlsScreenCopy.fixedText(.stickAim, stick: .right), "Right stick: aim")
        XCTAssertEqual(ControlsScreenCopy.fixedText(.stickMove, stick: .right), "Right stick: move")
        XCTAssertEqual(ControlsScreenCopy.fixedText(.stickAim, stick: .left), "Left stick: aim")
        XCTAssertEqual(ControlsScreenCopy.fixedText(.mouseDrag, stick: nil), "Drag: steer and scrub")
    }

    // MARK: The app's wiring (source text, as the other native wiring tests read it)

    private func source(_ path: String) throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent(path), encoding: .utf8)
    }

    func testTheStageRouteAndTheScreenReadTheOption() throws {
        let pad = try source("native-apple/MouthLifeApp/Render/StageGamepad.swift")
        XCTAssertTrue(pad.contains("sampler.swapSticks = route.swapSticks"))
        XCTAssertTrue(pad.contains("next.swapSticks = "), "a change of the option re-primes the stage route")
        let screen = try source("native-apple/MouthLifeApp/UI/Sheets/ControlsScreen.swift")
        for needle in ["guide.swapSticks = remap.model.swapSticks", "setSwapSticks(", "ControlsScreenIDs.swapSticks",
                       "screen.swapSticks = cls == .pad", "ControlsScreenCopy.fixedText(id, stick: stick)"] {
            XCTAssertTrue(screen.contains(needle), needle)
        }
        let pending = try source("src/config/controlsCopyPending.ts")
        XCTAssertFalse(pending.contains("'controls.option.swapSticks'"), "its caller exists, so its English is no longer pending")
    }
}
