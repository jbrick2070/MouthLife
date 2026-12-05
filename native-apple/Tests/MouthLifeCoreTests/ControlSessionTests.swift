import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 2.6a (lane T), session vectors through the real controls path (Support/ControlStage.swift:
/// resolver → mailbox → merge → WorldSession at 60 Hz): A7 Floss repeat and the zip rule, A8 Surge
/// auto-fire (first full step, never twice per fill, press unchanged, the Fire when full hold-back, the
/// owner's Overdrive rule, seal reachability in every city), and the hands-free rule (AGENTS §2.1). Its
/// twin is tests/controlSessions.test.ts; both read tests/fixtures/controlBindings.json,
/// session.flossRepeat and session.sealReach (pinned per edition).
final class ControlSessionTests: XCTestCase {
    private static var session: [String: Any] { ControlModelTests.json["session"] as! [String: Any] }
    private static func flossPin(_ edition: String, _ key: String) -> Int? {
        ((session["flossRepeat"] as? [String: Any])?[edition] as? [String: Any])?[key] as? Int
    }

    private let world1 = WorldRegistry.world1 // Toronto
    private let west = Vec2(x: -1, z: 0)

    /// Floss fires the 0.32 s cooldown allows in `steps` fixed steps, the first at once (as the session counts it down).
    private func cooldownAllows(_ steps: Int) -> Int {
        var cd = 0.0, fires = 0
        for _ in 0..<steps {
            cd = max(0, cd - stageDt)
            if cd <= 0 {
                fires += 1
                cd = GameConfig.flossCooldownSec
            }
        }
        return fires
    }

    /// A Toronto stage with Floss held toward a clear lane (west of the spawn, away from every gap).
    private func clearLane(_ flossMode: FlossMode) -> ControlStage {
        let stage = ControlStage(world1, mode: .arcade, settings: .init(scrubMode: .hold, flossMode: flossMode, surgeMode: .press))
        stage.analog = .init(aimX: west.x, aimZ: west.z, aimLive: true)
        stage.press(StageKey.floss, aim: west)
        return stage
    }

    // MARK: A7

    func testA7FlossHeldOneSecondFiresAsOftenAsTheCooldownAllows() {
        let stage = clearLane(.repeat)
        stage.run(60)
        XCTAssertTrue(stage.slices.allSatisfy { !$0.zipped })
        XCTAssertEqual(stage.slices.count, cooldownAllows(60))
        XCTAssertEqual(stage.slices.count, Self.flossPin("swift", "repeat"))
        XCTAssertEqual(Self.flossPin("web", "repeat"), Self.flossPin("swift", "repeat"))
    }

    func testA7TapModeGivesOne() {
        let stage = clearLane(.tap)
        stage.run(60)
        XCTAssertEqual(stage.slices.count, 1)
        XCTAssertEqual(Self.flossPin("swift", "tap"), 1)
        XCTAssertEqual(Self.flossPin("web", "tap"), 1)
    }

    func testA7AHoldAcrossALetGoStops() {
        let stage = clearLane(.repeat)
        stage.run(30)
        let before = stage.slices.count
        XCTAssertEqual(before, cooldownAllows(30))
        stage.letGo() // the key is still down, but no release reaches the resolver
        stage.run(60)
        XCTAssertEqual(stage.slices.count, before)
    }

    func testA7ZipRuleOneZipPerHold() {
        let alley = world1.interdentalAlleys[0]
        let ax = alley.endpointB.x - alley.endpointA.x, az = alley.endpointB.z - alley.endpointA.z
        let len = hypot(ax, az)
        let dir = Vec2(x: ax / len, z: az / len)
        let back = Vec2(x: -dir.x, z: -dir.z)
        let stage = ControlStage(world1, mode: .arcade, settings: .init(scrubMode: .hold, flossMode: .repeat, surgeMode: .press))
        stage.session.probePos = Vec2(x: alley.endpointA.x - dir.x * 0.8, z: alley.endpointA.z - dir.z * 0.8)
        stage.analog = .init(aimX: dir.x, aimZ: dir.z, aimLive: true)
        stage.press(StageKey.floss, aim: dir)
        stage.run(240) // 4 s held: the zip runs and completes, and nothing fires again
        XCTAssertEqual(stage.slices.map(\.step), [1])
        XCTAssertEqual(stage.slices.map(\.zipped), [true])
        XCTAssertNil(stage.session.probeZip)
        XCTAssertLessThan(hypot(stage.session.probePos.x - alley.endpointB.x, stage.session.probePos.z - alley.endpointB.z), 0.05)

        stage.release(StageKey.floss)
        stage.run(1)
        stage.analog = .init(aimX: back.x, aimZ: back.z, aimLive: true)
        stage.press(StageKey.floss, aim: back)
        stage.run(240)
        XCTAssertEqual(stage.slices.map(\.zipped), [true, true])
        XCTAssertNil(stage.session.probeZip)
        XCTAssertLessThan(hypot(stage.session.probePos.x - alley.endpointA.x, stage.session.probePos.z - alley.endpointA.z), 0.05)
    }

    // MARK: A8

    func testA8FiresOnTheFirstFullStepAndNeverTwiceForTheSameFill() {
        let stage = ControlStage(world1, mode: .arcade, settings: .init(scrubMode: .hold, flossMode: .tap, surgeMode: .autoFire))
        stage.session.surgeMeter = GameConfig.surgeMax - 1
        stage.run(3)
        XCTAssertEqual(stage.rinses, [])
        XCTAssertFalse(stage.session.surgeAutoFireReady)
        stage.session.addSurge(1) // crosses to full during play
        XCTAssertTrue(stage.session.surgeAutoFireReady)
        stage.run(1)
        XCTAssertEqual(stage.rinses, [4])
        XCTAssertFalse(stage.session.surgeAutoFireReady)
        stage.run(60)
        XCTAssertEqual(stage.rinses, [4])
        stage.session.addSurge(GameConfig.surgeMax)
        stage.run(2)
        XCTAssertEqual(stage.rinses, [4, 65])
    }

    func testA8PressModeIsUnchanged() {
        let stage = ControlStage(world1, mode: .arcade, settings: .init(scrubMode: .hold, flossMode: .tap, surgeMode: .press))
        stage.session.addSurge(GameConfig.surgeMax)
        stage.run(60)
        XCTAssertEqual(stage.rinses, [])
        stage.press(StageKey.surge)
        stage.run(1)
        XCTAssertEqual(stage.rinses, [61])
    }

    func testA8HeldBackAStoredAutoFireActsAsPress() {
        let mode = ControlModel.surgeModeInForce(.autoFire, available: false)
        let stage = ControlStage(world1, mode: .arcade, settings: .init(scrubMode: .hold, flossMode: .tap, surgeMode: mode))
        stage.session.addSurge(GameConfig.surgeMax)
        stage.run(60)
        XCTAssertEqual(stage.rinses, [])
        stage.press(StageKey.surge)
        stage.run(1)
        XCTAssertEqual(stage.rinses, [61])
    }

    /// Owner rule (2026-12-04): an Overdrive run starts full and auto-fire waits for the player; a later
    /// fill fires by itself.
    func testA8OverdriveStartsFullAndWaitsForThePlayer() {
        let stage = ControlStage(world1, mode: .arcade, settings: .init(scrubMode: .hold, flossMode: .tap, surgeMode: .autoFire)) { save in
            save.remineralizedOverdriveRuns = 1
        }
        XCTAssertTrue(stage.session.overdriveActive)
        XCTAssertEqual(stage.session.surgeMeter, GameConfig.surgeMax)
        XCTAssertFalse(stage.session.surgeAutoFireReady)
        stage.run(300) // 5 s on a full meter
        XCTAssertEqual(stage.rinses, [])
        XCTAssertEqual(stage.session.surgeMeter, GameConfig.surgeMax)
        stage.press(StageKey.surge)
        stage.release(StageKey.surge)
        stage.run(1)
        XCTAssertEqual(stage.rinses, [301])
        stage.session.addSurge(GameConfig.surgeMax) // the next fill, during play
        stage.run(1)
        XCTAssertEqual(stage.rinses, [301, 302])
    }

    /// Seal reachability: from a state where every zone is at or above the seal ratio less 0.12 and the
    /// meter is empty, the bot in auto + repeat + auto-fire refills the meter (Surge fires by itself at
    /// least once) and seals every zone. Pinned per edition in session.sealReach.
    private func nearSeal(_ session: WorldSession) {
        let g = session.grid
        let target = GameConfig.districtSealCleanRatio - 0.12
        for di in 0..<session.cartridge.districts.count {
            var c = 0
            while c < g.gridW * g.gridH && g.getDistrictCleanRatio(di) < target {
                defer { c += 1 }
                let f = g.flags[c]
                if g.districtIdxMap[c] != di || !f.contains(.paintable) || f.contains(.interdental) || f.contains(.epsArmor) { continue }
                if g.density[c] <= GameConfig.cleanThreshold { continue }
                let x = (Double(c % g.gridW) + 0.5) * GameConfig.cellSize
                let z = (Double(c / g.gridW) + 0.5) * GameConfig.cellSize
                _ = g.applyFlossSegment(x0: x, z0: z, x1: x, z1: z, halfWidth: GameConfig.cellSize * 0.3, epsCrackHalfWidth: 0)
            }
            XCTAssertGreaterThanOrEqual(g.getDistrictCleanRatio(di), target, "\(session.cartridge.id) zone \(di)")
        }
        session.surgeMeter = 0
    }

    func testA8SealReachabilityInEveryCity() {
        let cities = [WorldRegistry.world1, WorldRegistry.world2, WorldRegistry.world3, WorldRegistry.world4, WorldRegistry.world5]
        final class Box: @unchecked Sendable { var fires = 0; var readyAtStart = true }
        let boxes = cities.map { _ in Box() }
        let lock = NSLock()
        var runs = [BotRun?](repeating: nil, count: cities.count)
        DispatchQueue.concurrentPerform(iterations: cities.count) { i in
            let box = boxes[i]
            let run = runCompletionBot(cities[i], mode: .arcade, commandFor: autoRepeatFireCommand(), maxSteps: 216_000, hooks: BotHooks(prepare: { session in
                self.nearSeal(session)
                box.readyAtStart = session.surgeAutoFireReady
                session.events.subscribe { if case .rinseSurged = $0 { box.fires += 1 } }
            }))
            lock.lock()
            runs[i] = run
            lock.unlock()
        }
        let pins = (Self.session["sealReach"] as? [String: Any])?["swift"] as? [String: Any]
        for (i, run) in runs.enumerated() {
            guard let run else { XCTFail("no run"); continue }
            let box = boxes[i]
            print("A8 seal reachability swift \(run.id): steps \(run.steps), Surge fired \(box.fires) times")
            XCTAssertFalse(box.readyAtStart, run.id)
            XCTAssertTrue(run.won, "\(run.id) must seal every zone")
            XCTAssertGreaterThan(box.fires, 0, run.id)
            let pin = pins?[run.id] as? [String: Any]
            XCTAssertEqual([run.steps, box.fires], [pin?["steps"] as? Int ?? -1, pin?["surgeFires"] as? Int ?? -1], run.id)
        }
    }

    // MARK: Hands-free (AGENTS §2.1)

    func testAModeChangeLetsGoOfTheLatchAndAHeldFloss() {
        let stage = ControlStage(world1, mode: .arcade, settings: .init(scrubMode: .toggle, flossMode: .repeat, surgeMode: .autoFire))
        stage.press(StageKey.scrub)
        stage.release(StageKey.scrub)
        stage.press(StageKey.floss)
        stage.resolver.publish(into: &stage.mailbox)
        let live = stage.mailbox.take()
        XCTAssertEqual([live.scrubHeld, live.flossHeld, live.surgeAuto], [true, true, true])
        stage.letGo() // leaving the stage for 2-Min Brush
        stage.resolver.publish(into: &stage.mailbox)
        let after = stage.mailbox.take()
        XCTAssertEqual([after.scrubHeld, after.flossHeld, after.flossFire, after.surgeFire, after.scanFire], [false, false, false, false, false])
    }

    func testTwoMinuteBrushCodeNeverReadsTheControlsLanes() throws {
        let files = [
            "native-apple/MouthLifeApp/UI/BrushAlongView.swift",
            "native-apple/Sources/MouthLifeCore/Config/BrushCoachSystem.swift",
            "native-apple/Sources/MouthLifeCore/Config/BrushRun.swift",
            "native-apple/Sources/MouthLifeCore/Config/PacerSessionClock.swift",
        ]
        for file in files {
            let src = try String(contentsOf: ControlMergeTests.root.appendingPathComponent(file), encoding: .utf8)
            for name in ["ControlMailbox", "ControlResolver", "ControlMerge", "surgeAuto", "flossHeld", "scrubWhileMoving", "toggleAutoScrub",
                         "SessionInputCommand", "StageInput"] {
                XCTAssertFalse(src.contains(name), "\(file) reads \(name)")
            }
        }
    }

    /// The Mac merges its controls into the session command only inside the stage step.
    func testTheMacMergesControlsOnlyInTheStageStep() throws {
        let src = try String(contentsOf: ControlMergeTests.root.appendingPathComponent("native-apple/MouthLifeApp/Render/MouthLifeSceneController.swift"), encoding: .utf8)
        XCTAssertEqual(src.components(separatedBy: ".apply(to: &macInput").count - 1, 1)
        let stage = try XCTUnwrap(src.range(of: "private func updateArcadeFrame("))
        let apply = try XCTUnwrap(src.range(of: ".apply(to: &macInput"))
        let next = try XCTUnwrap(src.range(of: "\n    private func ", range: stage.upperBound..<src.endIndex))
        XCTAssertTrue(stage.upperBound < apply.lowerBound && apply.upperBound < next.lowerBound)
    }
}
