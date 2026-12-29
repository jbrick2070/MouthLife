import XCTest
@testable import MouthLifeCore

final class DeferredHealthOfferTests: XCTestCase {
    private let t0 = Date(timeIntervalSince1970: 1_700_000_000)

    private final class FakeEraseDefaults: EraseDefaultsBackend {
        var values: [String: Any] = [:]
        var blockedRemoveKeys: Set<String> = []
        var blockedWriteKeys: Set<String> = []

        func object(forKey key: String) -> Any? { values[key] }
        func data(forKey key: String) -> Data? { values[key] as? Data }
        func date(forKey key: String) -> Date? { values[key] as? Date }
        func set(_ value: Any?, forKey key: String) {
            if blockedWriteKeys.contains(key) { return }
            values[key] = value
        }
        func removeObject(forKey key: String) {
            if blockedRemoveKeys.contains(key) { return }
            values.removeValue(forKey: key)
        }
    }

    private final class FakeSaveStorage: SaveStorageBackend {
        var values: [String: String] = [:]
        var discardWrites = false
        var blockedRemovalKeys: Set<String> = []

        func readString(forKey key: String) -> String? { values[key] }
        func writeString(_ value: String, forKey key: String) {
            if !discardWrites { values[key] = value }
        }
        func removeValue(forKey key: String) {
            if !blockedRemovalKeys.contains(key) { values.removeValue(forKey: key) }
        }
    }

    func testDeferredOfferPersistsAcrossUnansweredPresentationAndRelaunch() throws {
        var state = DeferredHealthOfferState()
        let due = state.recordOffer(
            sec: 120,
            endedAt: t0,
            sessionId: "watch-1",
            healthAvailable: true,
            healthLogOn: false,
            healthAsked: false,
            healthPermissionPending: false,
            minimumBrushSec: 30
        )
        XCTAssertTrue(due)
        XCTAssertTrue(state.isDue)

        // Busy during a Dive: cannot show yet, stays due.
        XCTAssertFalse(state.shouldPresent(healthAvailable: true, healthLogOn: false, healthAsked: false, canShowNow: false))
        XCTAssertTrue(state.isDue)

        // Home clears: shows once, AND stays due until answered (survives relaunch).
        XCTAssertTrue(state.shouldPresent(healthAvailable: true, healthLogOn: false, healthAsked: false, canShowNow: true))
        XCTAssertTrue(state.isDue, "Merely presenting the card must not clear isDue")

        let data = try JSONEncoder().encode(state)
        var relaunched = try JSONDecoder().decode(DeferredHealthOfferState.self, from: data)
        XCTAssertTrue(relaunched.shouldPresent(healthAvailable: true, healthLogOn: false, healthAsked: false, canShowNow: true))

        // Duplicate delivery while already answered does not re-queue the offer.
        relaunched.clearOffer()
        XCTAssertFalse(relaunched.isDue)
        XCTAssertFalse(relaunched.recordOffer(
            sec: 120,
            endedAt: t0.addingTimeInterval(10),
            sessionId: "watch-1",
            healthAvailable: true,
            healthLogOn: false,
            healthAsked: true,
            healthPermissionPending: false,
            minimumBrushSec: 30
        ))
        XCTAssertFalse(relaunched.isDue)
    }

    func testCandidateKeepsLatestAndExpiresAtOneHourIndependentlyOfOfferFlag() {
        var state = DeferredHealthOfferState()
        state.recordOffer(
            sec: 120, endedAt: t0.addingTimeInterval(60), sessionId: "newer",
            healthAvailable: true, healthLogOn: false, healthAsked: false,
            healthPermissionPending: false, minimumBrushSec: 30
        )
        // Older delayed Watch record must not overwrite newer candidate.
        state.recordOffer(
            sec: 90, endedAt: t0, sessionId: "older",
            healthAvailable: true, healthLogOn: false, healthAsked: false,
            healthPermissionPending: false, minimumBrushSec: 30
        )
        XCTAssertEqual(state.candidate?.sessionId, "newer")
        XCTAssertEqual(state.candidate?.sec, 120)

        // Just before 3600s: still eligible for catch-up write.
        XCTAssertNotNil(state.activeCandidate(now: t0.addingTimeInterval(60 + 3599)))
        // At exactly 3600s: offer can still ask, but 0 expired samples may be written.
        XCTAssertNil(state.activeCandidate(now: t0.addingTimeInterval(60 + 3600)))
        state.pruneExpiredCandidate(now: t0.addingTimeInterval(60 + 3600))
        XCTAssertNil(state.candidate)
        XCTAssertTrue(state.isDue, "Expiring candidate must not clear the unanswered offer flag")
    }

    func testEraseRetriesFailedDiagnosticsWithoutRepeatingTheSaveReset() throws {
        let defaults = FakeEraseDefaults()
        let save = SaveSystem(bus: EventBus(), storage: FakeSaveStorage())
        _ = save.load(nowEpochMs: 1_000)
        func erase(_ date: Date, cleared: Bool) -> SaveEraseOutcome {
            SaveEraseRunner.run(
                saveSystem: save, defaults: defaults, intentKey: "intent", watchCutoffKey: "cutoff",
                erasedKeys: [], now: date, nowEpochMs: Int64(date.timeIntervalSince1970 * 1000),
                eraseDiagnostics: { cleared }
            )
        }
        let first = erase(t0, cleared: false)
        XCTAssertFalse(first.isComplete)
        XCTAssertEqual(first.failedSteps, ["diagnostics"])
        let revision = try XCTUnwrap(first.save).saveRevision
        let retry = erase(t0.addingTimeInterval(30), cleared: true)
        XCTAssertTrue(retry.isComplete)
        XCTAssertEqual(retry.intent.cutoff, t0)
        XCTAssertEqual(retry.save?.saveRevision, revision)
    }

    func testRefusedIntentRemovalRetriesWithoutRewritingVerifiedSaveAfterRelaunch() throws {
        let defaults = FakeEraseDefaults()
        let storage = FakeSaveStorage()
        var diagnosticCalls = 0
        func erase(at now: Date) -> SaveEraseOutcome {
            let save = SaveSystem(bus: EventBus(), storage: storage)
            _ = save.load(nowEpochMs: 1_000)
            return SaveEraseRunner.run(
                saveSystem: save, defaults: defaults, intentKey: "intent", watchCutoffKey: "cutoff",
                erasedKeys: ["tip"], now: now, nowEpochMs: Int64(now.timeIntervalSince1970 * 1000),
                eraseDiagnostics: { diagnosticCalls += 1; return true }
            )
        }

        defaults.blockedRemoveKeys = ["intent"]
        let first = erase(at: t0)
        XCTAssertFalse(first.isComplete)
        XCTAssertEqual(first.failedSteps, ["intentClear"])
        let revision = try XCTUnwrap(first.save).saveRevision
        let verified = storage.values
        defaults.set(true, forKey: "tip")
        defaults.blockedRemoveKeys = []
        let retry = erase(at: t0.addingTimeInterval(300))
        XCTAssertTrue(retry.isComplete)
        XCTAssertEqual(retry.intent.cutoff, t0)
        XCTAssertEqual(retry.save?.saveRevision, revision)
        XCTAssertTrue(storage.values == verified)
        XCTAssertEqual(diagnosticCalls, 1)
        XCTAssertNil(defaults.object(forKey: "tip"))
        XCTAssertNil(defaults.object(forKey: "intent"))
    }

    func testEraseRunnerPersistsIntentReusesCutoffAndRetriesOnlyUnfinishedSteps() {
        let rawV1 = #"{"schemaVersion":1,"totalBrushStamps":12,"fluorideCrystals":300}"#
        let storage = FakeSaveStorage()
        storage.values[SaveSystem.storageKey] = rawV1
        let defaults = FakeEraseDefaults()
        let intentKey = "mouthlife.save.eraseIntent"
        let cutoffKey = "mouthlife.watch.eraseCutoff"
        let offerKey = "mouthlife.health.offerDue"
        let keyA = "mouthlife.hintsSeen"
        let erasedKeys = [offerKey, keyA]
        defaults.values[offerKey] = true
        defaults.values[keyA] = ["tip1"]

        let bus = EventBus()
        var saveEvents = 0
        _ = bus.subscribe { if case .saveUpdated = $0 { saveEvents += 1 } }
        let saveSystem = SaveSystem(bus: bus, storage: storage)
        var played = saveSystem.load(nowEpochMs: 1_000)
        played.playerProfile.displayName = "Old Explorer"
        _ = saveSystem.save(played, nowEpochMs: 1_100)
        saveEvents = 0

        // Attempt 1: block primary write and removing keyA.
        storage.discardWrites = true
        defaults.blockedRemoveKeys = [keyA]
        var diagCalls = 0
        let first = SaveEraseRunner.run(
            saveSystem: saveSystem,
            defaults: defaults,
            intentKey: intentKey,
            watchCutoffKey: cutoffKey,
            erasedKeys: erasedKeys,
            now: t0,
            nowEpochMs: 2_000,
            eraseDiagnostics: { diagCalls += 1; return true }
        )
        XCTAssertFalse(first.isComplete)
        XCTAssertNil(first.save, "Failed primary write must not return or republish old profile")
        XCTAssertEqual(first.intent.cutoff, t0)
        XCTAssertEqual(defaults.date(forKey: cutoffKey), t0)
        XCTAssertNotNil(SaveEraseRunner.loadIntent(from: defaults, intentKey: intentKey))
        XCTAssertNil(defaults.object(forKey: offerKey))
        XCTAssertNotNil(defaults.object(forKey: keyA))
        XCTAssertEqual(saveEvents, 0)
        XCTAssertEqual(diagCalls, 1)

        // Attempt 2 (after relaunch at t0 + 500): allow primary write, still block v1CopyKey removal.
        storage.discardWrites = false
        defaults.blockedRemoveKeys = []
        storage.blockedRemovalKeys = [SaveSystem.v1CopyKey]
        let second = SaveEraseRunner.run(
            saveSystem: saveSystem,
            defaults: defaults,
            intentKey: intentKey,
            watchCutoffKey: cutoffKey,
            erasedKeys: erasedKeys,
            now: t0.addingTimeInterval(500),
            nowEpochMs: 3_000,
            eraseDiagnostics: { diagCalls += 1; return true }
        )
        XCTAssertFalse(second.isComplete)
        XCTAssertEqual(second.intent.cutoff, t0, "Retry must reuse original cutoff")
        XCTAssertEqual(defaults.date(forKey: cutoffKey), t0)
        XCTAssertEqual(diagCalls, 1, "Completed diagnostics step must not rerun on retry")
        XCTAssertTrue(second.intent.primaryVerified)
        XCTAssertFalse(second.intent.copiesRemoved)
        XCTAssertTrue(second.intent.keysCleared)
        XCTAssertEqual(saveEvents, 0)
        let revAfterPrimary = try! XCTUnwrap(second.save).saveRevision

        // Attempt 3: unblock v1CopyKey removal -> completes cleanly.
        storage.blockedRemovalKeys = []
        let third = SaveEraseRunner.run(
            saveSystem: saveSystem,
            defaults: defaults,
            intentKey: intentKey,
            watchCutoffKey: cutoffKey,
            erasedKeys: erasedKeys,
            now: t0.addingTimeInterval(900),
            nowEpochMs: 4_000,
            eraseDiagnostics: { diagCalls += 1; return true }
        )
        XCTAssertTrue(third.isComplete)
        XCTAssertEqual(third.intent.cutoff, t0)
        XCTAssertEqual(defaults.date(forKey: cutoffKey), t0)
        XCTAssertNil(SaveEraseRunner.loadIntent(from: defaults, intentKey: intentKey))
        XCTAssertEqual(third.save?.saveRevision, revAfterPrimary, "Primary must not be rewritten once verified")
        XCTAssertEqual(diagCalls, 1)
        XCTAssertEqual(saveEvents, 1)
        XCTAssertEqual(Set(storage.values.keys), [SaveSystem.storageKey])
        XCTAssertNil(defaults.object(forKey: keyA))
    }

    /// Between an unfinished erase and its retry the app goes on running, and writes some of the erased
    /// keys again: the Health offer on every launch, Home's tips, a brush setting.
    func testEraseRetryRemovesKeysWrittenAgainSinceTheUnfinishedErase() {
        let intentKey = "erase.intent", cutoffKey = "erase.cutoff", offerKey = "offer.due"
        let defaults = FakeEraseDefaults()
        defaults.set(true, forKey: offerKey)
        let storage = FakeSaveStorage()
        let saveSystem = SaveSystem(bus: EventBus(), storage: storage)
        var played = saveSystem.load(nowEpochMs: 1_000)
        played.playerProfile.displayName = "Old Explorer"
        _ = saveSystem.save(played, nowEpochMs: 1_100)
        func erase(at nowEpochMs: Int64) -> SaveEraseOutcome {
            SaveEraseRunner.run(
                saveSystem: saveSystem, defaults: defaults, intentKey: intentKey, watchCutoffKey: cutoffKey,
                erasedKeys: [offerKey], now: Date(timeIntervalSince1970: 1_000), nowEpochMs: nowEpochMs
            )
        }

        storage.discardWrites = true
        let first = erase(at: 2_000)
        XCTAssertFalse(first.isComplete)
        XCTAssertTrue(first.intent.keysCleared)

        storage.discardWrites = false
        defaults.set(false, forKey: offerKey)
        let retry = erase(at: 3_000)
        XCTAssertTrue(retry.isComplete, "One Retry is enough; it failed: \(retry.failedSteps)")
        XCTAssertNil(defaults.object(forKey: offerKey))
        XCTAssertNil(SaveEraseRunner.loadIntent(from: defaults, intentKey: intentKey))
    }

    func testRefusedEraseIntentLeavesWatchCutoffAndProgressUntouched() {
        let storage = FakeSaveStorage()
        let defaults = FakeEraseDefaults()
        let earlier = t0.addingTimeInterval(-500)
        defaults.values["cutoff"] = earlier
        defaults.values["hints"] = ["existing"]
        defaults.blockedWriteKeys = ["intent"]
        let system = SaveSystem(bus: EventBus(), storage: storage)
        var played = system.load(nowEpochMs: 1_000)
        played.fluorideIons = 250
        _ = system.save(played, nowEpochMs: 1_100)
        let before = storage.values
        var erasedDiary = false
        let outcome = SaveEraseRunner.run(
            saveSystem: system, defaults: defaults, intentKey: "intent", watchCutoffKey: "cutoff",
            erasedKeys: ["hints"], now: t0, nowEpochMs: 2_000,
            discardPendingWrites: { XCTFail("Pending writes must survive a refused intent") },
            eraseDiagnostics: { erasedDiary = true; return true }
        )
        XCTAssertFalse(outcome.isComplete)
        XCTAssertEqual(outcome.failedSteps, ["intent"])
        XCTAssertNil(outcome.save)
        XCTAssertFalse(erasedDiary)
        XCTAssertEqual(defaults.date(forKey: "cutoff"), earlier)
        XCTAssertEqual(defaults.object(forKey: "hints") as? [String], ["existing"])
        XCTAssertEqual(storage.values, before)
        let relaunched = SaveSystem(bus: EventBus(), storage: storage)
        XCTAssertEqual(relaunched.load(nowEpochMs: 3_000).fluorideIons, 250)
    }

    func testEraseChecksPersistedHealthQueueBeforeSuccessAndRetriesAfterRelaunch() {
        let defaults = FakeEraseDefaults()
        let storage = FakeSaveStorage()
        let queue = "mouthlife.health.pendingBrushes"
        let data = Data("queued brush".utf8)
        defaults.set(data, forKey: queue)
        defaults.blockedRemoveKeys = [queue]
        func erase(at now: Date) -> SaveEraseOutcome {
            let save = SaveSystem(bus: EventBus(), storage: storage)
            _ = save.load(nowEpochMs: 1_000)
            return SaveEraseRunner.run(
                saveSystem: save, defaults: defaults, intentKey: "intent", watchCutoffKey: "cutoff",
                erasedKeys: [], now: now, nowEpochMs: 2_000,
                discardPendingWrites: { defaults.removeObject(forKey: queue) }
            )
        }

        let failed = erase(at: t0)
        XCTAssertFalse(failed.isComplete)
        XCTAssertTrue(failed.failedSteps.contains("keys"))
        XCTAssertEqual(defaults.data(forKey: queue), data)
        XCTAssertEqual(SaveEraseRunner.loadIntent(from: defaults, intentKey: "intent")?.keysCleared, false)

        defaults.blockedRemoveKeys = []
        let retry = erase(at: t0.addingTimeInterval(600))
        XCTAssertTrue(retry.isComplete)
        XCTAssertEqual(retry.intent.cutoff, t0)
        XCTAssertNil(defaults.object(forKey: queue))
        XCTAssertNil(defaults.object(forKey: "intent"))
    }

    func testWatchDeliveryAcrossRelaunchAndEraseRetryUsesOriginalCutoff() throws {
        let storage = FakeSaveStorage()
        let defaults = FakeEraseDefaults()
        let watch = WatchReceiptStore(read: { defaults.data(forKey: $0) }, write: { defaults.set($1, forKey: $0) })
        func launch() -> SaveSystem {
            let system = SaveSystem(bus: EventBus(), storage: storage)
            _ = system.load(nowEpochMs: 1_700_000_000_000)
            return system
        }
        var discarded = 0
        func erase(at time: Date) -> SaveEraseOutcome {
            SaveEraseRunner.run(saveSystem: launch(), defaults: defaults, intentKey: "intent",
                                watchCutoffKey: "cutoff", erasedKeys: [], now: time,
                                nowEpochMs: Int64(time.timeIntervalSince1970 * 1_000),
                                discardPendingWrites: { discarded += 1 })
        }
        defaults.blockedWriteKeys = ["cutoff"]
        XCTAssertFalse(erase(at: t0).isComplete)
        XCTAssertEqual(discarded, 0)
        defaults.blockedWriteKeys = []
        let retry = t0.addingTimeInterval(500)
        XCTAssertTrue(erase(at: retry).isComplete)
        XCTAssertEqual(discarded, 1)
        let cutoff = try XCTUnwrap(defaults.date(forKey: "cutoff"))
        XCTAssertEqual(cutoff, t0)
        let initial = launch().getSave()
        var old = WatchBrushRecord(sessionId: "old", brushedSec: 120, floss: .skipped, rinse: .timed,
                                   rinseOffered: true, completedAt: retry)
        old.brushingEndedAt = t0
        let fresh = WatchBrushRecord(sessionId: "new", brushedSec: 120, floss: .skipped, rinse: .timed,
                                     rinseOffered: true, completedAt: t0.addingTimeInterval(300))
        for attempt in 0...1 {
            let retired = try XCTUnwrap(watch.receive(old, to: launch(), erasedAt: cutoff, now: retry))
            XCTAssertFalse(retired.notify)
            XCTAssertEqual(retired.ack.ionsAwarded, 0)
            let paid = try XCTUnwrap(watch.receive(fresh, to: launch(), erasedAt: cutoff, now: retry))
            XCTAssertEqual(paid.notify, attempt == 0)
            XCTAssertEqual(paid.ack.ionsAwarded, 75)
        }
        let final = launch().getSave()
        XCTAssertEqual(final.totalBrushStamps, initial.totalBrushStamps + 1)
        XCTAssertEqual(final.fluorideIons, initial.fluorideIons + 75)
    }

    func testEraseRunnerRefusesProgressWhenCutoffWriteFails() {
        let storage = FakeSaveStorage()
        let defaults = FakeEraseDefaults()
        defaults.blockedWriteKeys = ["mouthlife.watch.eraseCutoff"]
        let saveSystem = SaveSystem(bus: EventBus(), storage: storage)
        var played = saveSystem.load(nowEpochMs: 1_000)
        played.fluorideIons = 250
        _ = saveSystem.save(played, nowEpochMs: 1_100)

        let outcome = SaveEraseRunner.run(
            saveSystem: saveSystem,
            defaults: defaults,
            intentKey: "mouthlife.save.eraseIntent",
            watchCutoffKey: "mouthlife.watch.eraseCutoff",
            erasedKeys: ["mouthlife.hintsSeen"],
            now: t0,
            nowEpochMs: 2_000
        )
        XCTAssertFalse(outcome.isComplete)
        XCTAssertTrue(outcome.failedSteps.contains("cutoff"))
        XCTAssertNil(outcome.save)
        XCTAssertEqual(saveSystem.getSave().fluorideIons, 250)
    }
}
