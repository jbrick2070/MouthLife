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
