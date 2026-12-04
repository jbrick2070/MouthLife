import Foundation
import XCTest
@testable import MouthLifeCore

/// A14-hold (slice 1.3a): the completion bot plays every city and Pulp Rescue to a win in hold mode
/// on the unmodified session, and each run matches its pin. Its twin is tests/completionBot.test.ts;
/// both read tests/fixtures/controlBindings.json, session.holdBaseline (pinned per edition).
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
    static func playAll(_ commandFor: @escaping BotCommandFor, cap: (String) -> Int) -> [BotRun] {
        let caps = stages.map { cap($0.0.id) }
        let lock = NSLock()
        var runs = [BotRun?](repeating: nil, count: stages.count)
        DispatchQueue.concurrentPerform(iterations: stages.count) { i in
            let run = runCompletionBot(stages[i].0, mode: stages[i].1, commandFor: commandFor, maxSteps: caps[i])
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
        let runs = Self.playAll(holdCommand) { _ in Self.baselineStepCap }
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
    /// merge rule with no scrub button held, and only that rule turns scrubbing on.
    static let autoCommand: BotCommandFor = { intent in
        var cmd = holdCommand(intent)
        cmd.scrubHeld = ControlMerge.scrubHeld(scrubWhileMoving: true, moveX: intent.moveX, moveZ: intent.moveZ, baseScrub: false, heldScrub: false)
        return cmd
    }

    func testAutoScrubWinsEveryStageWithinAQuarterMoreStepsThanHold() {
        let runs = Self.playAll(Self.autoCommand) { id in 2 * (Self.pin("swift", id)?.steps ?? 0) }
        for run in runs {
            guard let pin = Self.pin("swift", run.id) else { XCTFail("no pin for \(run.id)"); continue }
            // Care warnings are reported next to the hold pin, not asserted (the care rule waits for the owner).
            print("A14-auto swift \(run.id): steps \(run.steps) (hold \(pin.steps)), care warnings \(run.careWarnings) (hold \(pin.careWarnings)), "
                + "care bonus \(run.careBonus) (hold \(pin.careBonus)), gum irritation \(run.gumIrritationTotal) (hold \(pin.gumIrritationTotal))")
            XCTAssertTrue(run.won, "\(run.id) must be won")
            XCTAssertLessThanOrEqual(Double(run.steps), 1.25 * Double(pin.steps), run.id)
        }
    }
}
