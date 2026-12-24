import XCTest
@testable import MouthLifeCore

final class DiveSpendTests: XCTestCase {
    private let t0: Int64 = 1_700_000_000_000

    private final class FlakySaveStorage: SaveStorageBackend {
        var values: [String: String] = [:]
        var discardWrites = false

        func readString(forKey key: String) -> String? { values[key] }
        func writeString(_ value: String, forKey key: String) {
            if !discardWrites { values[key] = value }
        }
        func removeValue(forKey key: String) { values.removeValue(forKey: key) }
    }

    private func makeBreakdown(ions: Int = 90) -> ScoreBreakdown {
        ScoreBreakdown(
            restorationPts: 4500,
            techniquePts: 2000,
            ecologyPts: 1200,
            parTimePts: 800,
            totalScore: 8500,
            grade: .fluorapatiteGold,
            cleanlinessPct: 96,
            sitesRestored: 9,
            sitesTotal: 10,
            elapsedSec: 180,
            ionsEarned: ions
        )
    }

    func testWatchOverdriveArrivesDuringDive() {
        let storage = FlakySaveStorage()
        let sys = SaveSystem(bus: EventBus(), storage: storage)
        _ = sys.load(nowEpochMs: t0)
        XCTAssertEqual(sys.getSave().remineralizedOverdriveRuns, 0)

        // Start an ordinary Dive at 0 charges.
        let session = WorldSession(cartridge: WorldRegistry.world1, save: sys.getSave(), mode: .arcade)
        XCTAssertFalse(session.overdriveActive)

        // Watch brush with floss arrives mid-Dive and grants 1 charge.
        _ = sys.recordWatchBrushCompletion(
            withFlossBonus: true,
            withMouthwashBonus: false,
            fullBrush: true,
            rinseStepOff: false,
            date: Date(timeIntervalSince1970: Double(t0) / 1000.0),
            paidSessionId: "watch-mid-dive"
        )
        XCTAssertEqual(sys.getSave().remineralizedOverdriveRuns, 1)

        // Winning the unboosted Dive must NOT spend the charge earned mid-Dive.
        _ = sys.recordMissionCompletion(
            mode: .arcade,
            worldId: "world_1",
            won: true,
            breakdown: makeBreakdown(),
            overdriveActive: session.overdriveActive,
            nowEpochMs: t0 + 5_000
        )
        XCTAssertEqual(sys.getSave().remineralizedOverdriveRuns, 1)

        // Next Dive launches boosted; winning it spends exactly 1 even if another charge arrives mid-run.
        let boostedSession = WorldSession(cartridge: WorldRegistry.world1, save: sys.getSave(), mode: .arcade)
        XCTAssertTrue(boostedSession.overdriveActive)
        var extra = sys.getSave()
        extra.remineralizedOverdriveRuns += 1
        _ = sys.save(extra, nowEpochMs: t0 + 6_000)
        XCTAssertEqual(sys.getSave().remineralizedOverdriveRuns, 2)

        _ = sys.recordMissionCompletion(
            mode: .arcade,
            worldId: "world_1",
            won: true,
            breakdown: makeBreakdown(),
            overdriveActive: boostedSession.overdriveActive,
            nowEpochMs: t0 + 7_000
        )
        XCTAssertEqual(sys.getSave().remineralizedOverdriveRuns, 1)

        // Loss and Pulp Rescue each spend 0.
        _ = sys.recordMissionCompletion(
            mode: .arcade,
            worldId: "world_1",
            won: false,
            breakdown: makeBreakdown(),
            overdriveActive: true,
            nowEpochMs: t0 + 8_000
        )
        XCTAssertEqual(sys.getSave().remineralizedOverdriveRuns, 1)

        _ = sys.recordMissionCompletion(
            mode: .pulpRescue,
            worldId: WorldRegistry.pulpRescue.id,
            won: true,
            breakdown: makeBreakdown(),
            overdriveActive: true,
            nowEpochMs: t0 + 9_000
        )
        XCTAssertEqual(sys.getSave().remineralizedOverdriveRuns, 1)
    }

    func testDiveRunTrackerHandlesBeaconsDuplicatesDelayedDeliveryRetryAndErase() {
        let storage = FlakySaveStorage()
        let sys = SaveSystem(bus: EventBus(), storage: storage)
        var s = sys.load(nowEpochMs: t0)
        s.pendingSupplyBeacons = 1
        s.remineralizedOverdriveRuns = 0
        _ = sys.save(s, nowEpochMs: t0 + 1)

        var tracker = DiveRunTracker()
        let run1 = tracker.beginRun(mode: .arcade, worldId: "world_1", overdriveActive: false)

        // Dropped write: must NOT confirm or mark handled.
        storage.discardWrites = true
        XCTAssertEqual(
            tracker.handleBeaconCollected(run: run1, beaconIndex: 0, saveSystem: sys, nowEpochMs: t0 + 2),
            .writeFailed
        )
        XCTAssertEqual(sys.getSave().pendingSupplyBeacons, 1)

        // Retry after storage recovers: debits exactly 1 without replaying pickup.
        storage.discardWrites = false
        XCTAssertEqual(tracker.retryPendingBeacons(saveSystem: sys, nowEpochMs: t0 + 3), 1)
        XCTAssertEqual(sys.getSave().pendingSupplyBeacons, 0)

        // Duplicate delivery of the same pickup spends 0.
        XCTAssertEqual(
            tracker.handleBeaconCollected(run: run1, beaconIndex: 0, saveSystem: sys, nowEpochMs: t0 + 4),
            .duplicate
        )
        XCTAssertEqual(sys.getSave().pendingSupplyBeacons, 0)

        // Routine Watch payment must NOT invalidate the live run.
        _ = sys.recordWatchBrushCompletion(
            withFlossBonus: true,
            withMouthwashBonus: false,
            fullBrush: true,
            rinseStepOff: false,
            date: Date(timeIntervalSince1970: Double(t0 + 5_000) / 1000.0),
            paidSessionId: "watch-routine"
        )
        XCTAssertEqual(sys.getSave().remineralizedOverdriveRuns, 1)

        // Completing run1 records rewards once and leaves the mid-Dive Overdrive charge intact.
        let c1 = tracker.handleMissionComplete(
            run: run1,
            won: true,
            breakdown: makeBreakdown(ions: 80),
            historyNoteIds: ["1498_beijing_1683_delft"],
            saveSystem: sys,
            nowEpochMs: t0 + 6_000
        )
        if case .recorded = c1 {
            XCTAssertEqual(sys.getSave().remineralizedOverdriveRuns, 1)
        } else {
            XCTFail("Expected first completion to record, got \(c1)")
        }
        let ionsAfterFirst = sys.getSave().fluorideIons
        XCTAssertEqual(
            tracker.handleMissionComplete(
                run: run1,
                won: true,
                breakdown: makeBreakdown(ions: 80),
                historyNoteIds: ["1498_beijing_1683_delft"],
                saveSystem: sys,
                nowEpochMs: t0 + 6_100
            ),
            .duplicate
        )
        XCTAssertEqual(sys.getSave().fluorideIons, ionsAfterFirst)

        // Erase invalidates old run generation so late pickup debits 0 from fresh save.
        _ = sys.eraseAllSavedDataVerified(nowEpochMs: t0 + 7_000)
        tracker.invalidateGeneration()
        var fresh = sys.getSave()
        fresh.pendingSupplyBeacons = 1
        _ = sys.save(fresh, nowEpochMs: t0 + 7_100)
        XCTAssertEqual(
            tracker.handleBeaconCollected(run: run1, beaconIndex: 1, saveSystem: sys, nowEpochMs: t0 + 7_200),
            .staleGeneration
        )
        XCTAssertEqual(sys.getSave().pendingSupplyBeacons, 1)
    }

    func testNativeUnspentBeaconDebitsEvenWithZeroSurgeDelta() {
        let storage = FlakySaveStorage()
        let bus = EventBus()
        let sys = SaveSystem(bus: bus, storage: storage)
        var s = sys.load(nowEpochMs: t0)
        s.pendingSupplyBeacons = 1
        // Full Overdrive means picking up the beacon yields 0 surgeDelta — must STILL debit 1 beacon!
        s.remineralizedOverdriveRuns = 1
        _ = sys.save(s, nowEpochMs: t0 + 1)

        var tracker = DiveRunTracker()
        let run1 = tracker.beginRun(mode: .arcade, worldId: WorldRegistry.world1.id, overdriveActive: true)
        var picked: [(index: Int, surgeDelta: Double)] = []
        let unsub = bus.subscribe { event in
            if case let .beaconCollected(idx, _, delta) = event {
                picked.append((idx, delta))
                tracker.handleBeaconCollected(run: run1, beaconIndex: idx, saveSystem: sys, nowEpochMs: self.t0 + 2)
            }
        }
        defer { unsub() }

        let session = WorldSession(cartridge: WorldRegistry.world1, save: sys.getSave(), mode: .arcade, events: bus)
        XCTAssertEqual(session.beacons.count, 1)
        let target = session.beacons[0].pos
        session.probePos = target
        session.step(dt: 1.0 / 60.0, input: SessionInputCommand())

        XCTAssertEqual(picked.count, 1)
        XCTAssertEqual(picked[0].surgeDelta, 0, accuracy: 1e-9)
        XCTAssertEqual(sys.getSave().pendingSupplyBeacons, 0)

        // Next launch starts with 0 beacons.
        let nextSession = WorldSession(cartridge: WorldRegistry.world1, save: sys.getSave(), mode: .arcade)
        XCTAssertEqual(nextSession.beacons.count, 0)
    }
}
