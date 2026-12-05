import Foundation
import XCTest
@testable import MouthLifeCore

/// A14-hold (slice 1.3a): the completion bot plays every city and Pulp Rescue to a win in hold mode
/// on the unmodified session, and each run matches its pin. Its twin is tests/completionBot.test.ts;
/// both read tests/fixtures/controlBindings.json, session.holdBaseline and session.autoRuns (pinned per edition).
final class CompletionBotTests: XCTestCase {
    struct Pin: Equatable { let steps: Int; let careBonus: Int; let careWarnings: Int; let gumIrritationTotal: Double }

    static let holdBaseline: [String: [String: Any]] = {
        let url = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("tests/fixtures/controlBindings.json")
        let root = try! JSONSerialization.jsonObject(with: Data(contentsOf: url)) as! [String: Any]
        return (root["session"] as? [String: Any])?["holdBaseline"] as? [String: [String: Any]] ?? [:]
    }()

    static func pin(_ edition: String, _ id: String) -> Pin? {
        guard let p = holdBaseline[edition]?[id] as? [String: Any] else { return nil }
        return Pin(steps: (p["steps"] as! NSNumber).intValue, careBonus: (p["careBonus"] as! NSNumber).intValue,
                   careWarnings: (p["careWarnings"] as! NSNumber).intValue,
                   gumIrritationTotal: (p["gumIrritationTotal"] as! NSNumber).doubleValue)
    }

    static let stages: [(WorldCartridge, ActivePlayMode)] = [
        (WorldRegistry.world1, .arcade), (WorldRegistry.world2, .arcade), (WorldRegistry.world3, .arcade),
        (WorldRegistry.world4, .arcade), (WorldRegistry.world5, .arcade), (WorldRegistry.pulpRescue, .pulpRescue),
    ]
    /// 60 sim-minutes: a baseline run that reaches it has parked, and fails.
    static let baselineStepCap = 216_000

    /// Plays the stages side by side (each run owns its session and event bus, so nothing is shared):
    /// one run takes several seconds in a debug build, and six in a row would take most of two minutes.
    /// `makeCommand` gives each run its own command stream (the auto bot keeps a step count).
    static func playAll(_ makeCommand: () -> BotCommandFor, cap: (String) -> Int, hooks: (Int) -> BotHooks = { _ in BotHooks() }) -> [BotRun] {
        let caps = stages.map { cap($0.0.id) }
        let commands = stages.map { _ in makeCommand() }
        let allHooks = stages.indices.map(hooks)
        let lock = NSLock()
        var runs = [BotRun?](repeating: nil, count: stages.count)
        DispatchQueue.concurrentPerform(iterations: stages.count) { i in
            let run = runCompletionBot(stages[i].0, mode: stages[i].1, commandFor: commands[i], maxSteps: caps[i], hooks: allHooks[i])
            lock.lock()
            runs[i] = run
            lock.unlock()
        }
        return runs.map { $0! }
    }

    func testEveryStageIsPinnedInBothEditions() {
        let ids = Set(Self.stages.map(\.0.id))
        XCTAssertEqual(Set(Self.holdBaseline["swift"]?.keys ?? [:].keys), ids)
        XCTAssertEqual(Set(Self.holdBaseline["web"]?.keys ?? [:].keys), ids)
    }

    func testHoldModeWinsEveryStageAndMatchesItsPin() {
        let runs = Self.playAll({ holdCommand }) { _ in Self.baselineStepCap }
        for run in runs {
            XCTAssertTrue(run.won, "\(run.id) must be won, not timed out or capped")
            XCTAssertLessThan(run.steps, Self.baselineStepCap, run.id)
            XCTAssertGreaterThan(run.cleanPct, 0, run.id)
            XCTAssertEqual(
                Pin(steps: run.steps, careBonus: run.careBonus, careWarnings: run.careWarnings, gumIrritationTotal: run.gumIrritationTotal),
                Self.pin("swift", run.id), run.id
            )
        }
    }

    /// Auto mode (A14-auto): scrubHeld is never fed by hand. The bot's movement goes through the real
    /// merge rule with no scrub button held, and only that rule turns scrubbing on. The stick magnitude
    /// follows autoMagnitudes step by step, so some steps move just under the 0.06 threshold (moving,
    /// not scrubbing: hold would scrub there) and some just over it. Auto records care warnings like any
    /// scrub (owner decision 2026-12-04), so they are pinned per edition in session.autoRuns.
    static let autoMagnitudes: [Double] = Array(repeating: 1, count: 27) + [0.5, 0.0601, 0.05]

    /// A fresh command stream per run: the magnitude cycle restarts at the first step.
    static func autoCommand() -> BotCommandFor {
        final class Counter: @unchecked Sendable { var step = 0 }
        let counter = Counter()
        return { intent, session in
            let k = autoMagnitudes[counter.step % autoMagnitudes.count]
            counter.step += 1
            var cmd = holdCommand(intent, session)
            cmd.moveX = intent.moveX * k
            cmd.moveZ = intent.moveZ * k
            cmd.scrubHeld = ControlMerge.scrubHeld(scrubWhileMoving: true, moveX: cmd.moveX, moveZ: cmd.moveZ, baseScrub: false, heldScrub: false)
            return cmd
        }
    }

    static let autoRuns: [String: [String: Any]] = {
        let url = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("tests/fixtures/controlBindings.json")
        let root = try! JSONSerialization.jsonObject(with: Data(contentsOf: url)) as! [String: Any]
        return (root["session"] as? [String: Any])?["autoRuns"] as? [String: [String: Any]] ?? [:]
    }()

    static func autoPin(_ edition: String, _ id: String) -> [Int]? {
        guard let p = autoRuns[edition]?[id] as? [String: Any] else { return nil }
        return ["steps", "careBonus", "careWarnings"].map { (p[$0] as! NSNumber).intValue }
    }

    func testAutoCommandExercisesBothSidesOfTheThreshold() {
        let cmd = Self.autoCommand()
        let intent = BotIntent(moveX: 1, moveZ: 0, aimWorldPos: nil, fireFloss: false, fireRinse: false, fireDisclose: false)
        let session = WorldSession(cartridge: WorldRegistry.world1, save: SaveSystem.createDefaultSave(nowEpochMs: 1_700_000_000_000), mode: .arcade, events: EventBus())
        let seen = Self.autoMagnitudes.map { _ in cmd(intent, session) }
        XCTAssertEqual(seen.map(\.scrubHeld), Self.autoMagnitudes.map { $0 > 0.06 })
        XCTAssertTrue(seen.contains { $0.moveX > 0 && !$0.scrubHeld }, "moving, not scrubbing: differs from hold")
        let ids = Set(Self.stages.map(\.0.id))
        XCTAssertEqual(Set(Self.autoRuns["swift"]?.keys ?? [:].keys), ids)
        XCTAssertEqual(Set(Self.autoRuns["web"]?.keys ?? [:].keys), ids)
    }

    /// A14-modes (slice 2.6a): the same bot through the real resolver, mailbox and merge, in toggle mode
    /// and in auto + Floss repeat + Surge auto-fire (Support/ModeCommands.swift). Each run must be won
    /// within 1.25x the hold steps, under a cap of 2x, and match its pin in session.autoRuns.toggle and
    /// session.autoRuns.autoRepeatFire (steps, care, and how many times Surge fired). With auto-fire,
    /// every Surge fires on the step right after the meter crossed to full, and never twice for one fill (A8).
    static func modePin(_ mode: String, _ edition: String, _ id: String) -> [Int]? {
        guard let p = (autoRuns[mode]?[edition] as? [String: Any])?[id] as? [String: Any] else { return nil }
        return ["steps", "careBonus", "careWarnings", "surgeFires"].map { (p[$0] as! NSNumber).intValue }
    }

    func testEveryModeIsPinnedInBothEditions() {
        let ids = Set(Self.stages.map(\.0.id))
        for mode in ["toggle", "autoRepeatFire"] {
            for edition in ["web", "swift"] {
                XCTAssertEqual(Set((Self.autoRuns[mode]?[edition] as? [String: Any])?.keys ?? [:].keys), ids, "\(mode) \(edition)")
            }
        }
    }

    /// Surge events per run, recorded with the step they came in.
    final class SurgeLog: @unchecked Sendable {
        var steps = 0
        var readies: [Int] = []
        var rinses: [Int] = []
    }

    private func checkModeRuns(_ mode: String, _ makeCommand: () -> BotCommandFor) {
        let logs = Self.stages.map { _ in SurgeLog() }
        let runs = Self.playAll(makeCommand, cap: { id in 2 * (Self.pin("swift", id)?.steps ?? 0) }, hooks: { i in
            let log = logs[i]
            return BotHooks(
                prepare: { session in
                    session.events.subscribe { event in
                        switch event {
                        case .surgeReady: log.readies.append(log.steps + 1)
                        case .rinseSurged: log.rinses.append(log.steps + 1)
                        default: break
                        }
                    }
                },
                afterStep: { _, n in log.steps = n }
            )
        })
        for (i, run) in runs.enumerated() {
            guard let pin = Self.pin("swift", run.id) else { XCTFail("no pin for \(run.id)"); continue }
            let log = logs[i]
            print("A14-modes swift \(mode) \(run.id): steps \(run.steps) (hold \(pin.steps)), care warnings \(run.careWarnings) (hold \(pin.careWarnings)), "
                + "care bonus \(run.careBonus) (hold \(pin.careBonus)), Surge fired \(log.rinses.count) times")
            XCTAssertTrue(run.won, "\(mode) \(run.id) must be won")
            XCTAssertLessThanOrEqual(Double(run.steps), 1.25 * Double(pin.steps), "\(mode) \(run.id)")
            XCTAssertEqual([run.steps, run.careBonus, run.careWarnings, log.rinses.count], Self.modePin(mode, "swift", run.id), "\(mode) \(run.id)")
            if mode == "autoRepeatFire" {
                XCTAssertGreaterThan(log.rinses.count, 0, run.id)
                XCTAssertEqual(log.rinses, log.readies.prefix(log.rinses.count).map { $0 + 1 }, run.id)
                XCTAssertLessThanOrEqual(log.readies.count - log.rinses.count, 1, run.id)
            }
        }
    }

    func testToggleModeWinsEveryStageAndMatchesItsPin() {
        checkModeRuns("toggle", toggleModeCommand)
    }

    func testAutoRepeatFireWinsEveryStageAndMatchesItsPin() {
        checkModeRuns("autoRepeatFire", autoRepeatFireCommand)
    }

    func testAutoScrubWinsEveryStageWithinAQuarterMoreStepsThanHoldAndMatchesItsPin() {
        let runs = Self.playAll(Self.autoCommand) { id in 2 * (Self.pin("swift", id)?.steps ?? 0) }
        for run in runs {
            guard let pin = Self.pin("swift", run.id) else { XCTFail("no pin for \(run.id)"); continue }
            print("A14-auto swift \(run.id): steps \(run.steps) (hold \(pin.steps)), care warnings \(run.careWarnings) (hold \(pin.careWarnings)), "
                + "care bonus \(run.careBonus) (hold \(pin.careBonus)), gum irritation \(run.gumIrritationTotal) (hold \(pin.gumIrritationTotal))")
            XCTAssertTrue(run.won, "\(run.id) must be won")
            XCTAssertLessThanOrEqual(Double(run.steps), 1.25 * Double(pin.steps), run.id)
            XCTAssertEqual([run.steps, run.careBonus, run.careWarnings], Self.autoPin("swift", run.id), run.id)
        }
    }
}
