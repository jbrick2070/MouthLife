import XCTest
@testable import MouthLifeCore

/// Save fixes from the November 2026 release review (H02, H08, M01-M04), kept identical to the web
/// edition's tests/saveIntegrity.test.ts where both editions share the rule.
final class SaveIntegrityTests: XCTestCase {
    private let t0: Int64 = 1_700_000_000_000

    private final class InterruptibleSaveStorage: SaveStorageBackend {
        let backing = InMemorySaveStorage()
        var discardWrites = false
        var blockedRemovalKeys: Set<String> = []

        func readString(forKey key: String) -> String? { backing.readString(forKey: key) }
        func writeString(_ value: String, forKey key: String) {
            if !discardWrites { backing.writeString(value, forKey: key) }
        }
        func removeValue(forKey key: String) {
            if !blockedRemovalKeys.contains(key) { backing.removeValue(forKey: key) }
        }
    }

    private var fullWatchBrush: WatchBrushRecord {
        WatchBrushRecord(
            sessionId: "receipt-a", brushedSec: 120, floss: .timed, rinse: .notOffered,
            rinseOffered: false, completedAt: Date(timeIntervalSince1970: Double(t0) / 1000)
        )
    }

    func testWatchReceiptWithheldWhenNewerSaveIsReadOnly() throws {
        let raw = #"{"schemaVersion":3,"fluorideIons":123}"#
        let storage = InMemorySaveStorage(initialValues: [SaveSystem.storageKey: raw])
        let system = SaveSystem(bus: EventBus(), storage: storage)
        let before = system.load(nowEpochMs: t0)
        XCTAssertTrue(system.isPersistenceSuspended)
        var ledger = WatchImportLedger()
        let brush = fullWatchBrush
        let ack = ledger.apply(brush, to: system, now: brush.completedAt) { _ in true }
        XCTAssertNil(ack)
        XCTAssertNil(ledger.ack(for: brush.sessionId))
        XCTAssertEqual(storage.readString(forKey: SaveSystem.storageKey), raw)
        XCTAssertEqual(system.getSave(), before)
    }

    func testWatchReceiptRetriesDroppedRewardAfterRelaunchExactlyOnce() throws {
        let storage = InterruptibleSaveStorage()
        let bus = EventBus()
        let system = SaveSystem(bus: bus, storage: storage)
        let before = system.load(nowEpochMs: t0)
        let brush = fullWatchBrush
        var ledger = WatchImportLedger()
        var bytes: Data?
        var completions = 0
        _ = bus.subscribe { event in
            if case .pacerComplete = event { completions += 1 }
        }

        storage.discardWrites = true
        let first = ledger.apply(brush, to: system, now: brush.completedAt) { book in
            bytes = try? JSONEncoder().encode(book)
            return bytes != nil
        }
        XCTAssertNil(first)
        XCTAssertEqual(system.getSave(), before)
        XCTAssertEqual(completions, 0)
        storage.discardWrites = false
        let restarted = SaveSystem(bus: bus, storage: storage)
        _ = restarted.load(nowEpochMs: t0)
        var retry = try JSONDecoder().decode(WatchImportLedger.self, from: XCTUnwrap(bytes))
        XCTAssertNil(retry.ack(for: brush.sessionId))
        XCTAssertEqual(retry.pending?[brush.sessionId]?.exact, true)
        let ack = try XCTUnwrap(retry.apply(brush, to: restarted, now: brush.completedAt, persist: { _ in true }))
        XCTAssertEqual(ack.ionsAwarded, 100)
        XCTAssertTrue(ack.stampAwarded)
        XCTAssertEqual(retry.apply(brush, to: restarted, now: brush.completedAt, persist: { _ in true }), ack)
        XCTAssertEqual(completions, 1)
        let final = SaveSystem(bus: EventBus(), storage: storage).load(nowEpochMs: t0)
        XCTAssertEqual(final.fluorideIons, before.fluorideIons + 100)
        XCTAssertEqual(final.totalBrushStamps, before.totalBrushStamps + 1)
        XCTAssertEqual(final.localPaidWatchSessions, [brush.sessionId])
    }

    func testWatchReceiptRequiresPersistedReservationBeforePayment() {
        let storage = InMemorySaveStorage()
        let system = SaveSystem(bus: EventBus(), storage: storage)
        let before = system.load(nowEpochMs: t0)
        let bytes = storage.snapshot()
        let brush = fullWatchBrush
        var ledger = WatchImportLedger()
        let answer = ledger.apply(brush, to: system, now: brush.completedAt) { candidate in
            XCTAssertNotNil(candidate.pending?[brush.sessionId])
            XCTAssertNil(candidate.ack(for: brush.sessionId))
            return false
        }
        XCTAssertNil(answer)
        XCTAssertNil(ledger.pending)
        XCTAssertNil(ledger.ack(for: brush.sessionId))
        XCTAssertEqual(system.getSave(), before)
        XCTAssertEqual(storage.snapshot(), bytes)
        XCTAssertEqual(ledger.apply(brush, to: system, now: brush.completedAt, persist: { _ in true })?.ionsAwarded, 100)
    }

    func testWatchReceiptRetriesFinalLedgerWriteWithoutPayingAgain() throws {
        let storage = InMemorySaveStorage()
        let bus = EventBus()
        let system = SaveSystem(bus: bus, storage: storage)
        let before = system.load(nowEpochMs: t0)
        let brush = fullWatchBrush
        var ledger = WatchImportLedger()
        var bytes: Data?
        var completions = 0
        _ = bus.subscribe { event in
            if case .pacerComplete = event { completions += 1 }
        }

        // Drop the final answer twice. Each delivery must leave the original reservation usable.
        for _ in 0..<2 {
            let answer = ledger.apply(brush, to: system, now: brush.completedAt) { candidate in
                guard candidate.ack(for: brush.sessionId) == nil else { return false }
                bytes = try? JSONEncoder().encode(candidate)
                return bytes != nil
            }
            XCTAssertNil(answer)
            XCTAssertNil(ledger.ack(for: brush.sessionId))
            XCTAssertEqual(ledger.pending?[brush.sessionId]?.ack.ionsAwarded, 100)
            XCTAssertEqual(system.getSave().fluorideIons, before.fluorideIons + 100)
        }

        let reopened = SaveSystem(bus: bus, storage: storage)
        _ = reopened.load(nowEpochMs: t0)
        let paid = storage.snapshot()
        var restored = try JSONDecoder().decode(WatchImportLedger.self, from: XCTUnwrap(bytes))
        let ack = try XCTUnwrap(restored.apply(brush, to: reopened, now: brush.completedAt) { candidate in
            XCTAssertNil(candidate.pending)
            XCTAssertEqual(candidate.ack(for: brush.sessionId)?.ionsAwarded, 100)
            bytes = try? JSONEncoder().encode(candidate)
            return bytes != nil
        })
        var delivered = try JSONDecoder().decode(WatchImportLedger.self, from: XCTUnwrap(bytes))
        let duplicate = delivered.apply(brush, to: reopened, now: brush.completedAt) { _ in
            XCTFail("A known answer should not write the ledger again")
            return false
        }
        XCTAssertEqual(duplicate, ack)
        XCTAssertEqual(ack.ionsAwarded, 100)
        XCTAssertEqual(completions, 1)
        XCTAssertEqual(storage.snapshot(), paid)
    }

    func testWatchReceiptNeverInventsAnAnswerForALegacyPaidIdWithMissingLedger() {
        let system = SaveSystem(bus: EventBus(), storage: InMemorySaveStorage())
        _ = system.load(nowEpochMs: t0)
        let brush = fullWatchBrush
        var original = WatchImportLedger()
        XCTAssertNotNil(original.apply(brush, to: system, now: brush.completedAt, persist: { _ in true }))
        var legacy = system.getSave()
        legacy.localWatchReceipts = nil
        let paid = system.save(legacy, nowEpochMs: t0)
        var missing = WatchImportLedger()
        for _ in 0..<2 {
            let ack = missing.apply(brush, to: system, now: brush.completedAt) { _ in
                XCTFail("A marker alone cannot reconstruct the original answer")
                return false
            }
            XCTAssertNil(ack)
            XCTAssertEqual(system.getSave(), paid)
        }
    }

    func testMissingWatchAnswerDoesNotBlockANewerBrushInTheOutbox() throws {
        let older = fullWatchBrush
        let now = older.completedAt.addingTimeInterval(3600)
        let newer = WatchBrushRecord(
            sessionId: "receipt-b", brushedSec: 120, floss: .timed, rinse: .notOffered,
            rinseOffered: false, completedAt: now
        )
        let storage = InMemorySaveStorage()
        let system = SaveSystem(bus: EventBus(), storage: storage)
        _ = system.load(nowEpochMs: t0)
        var original = WatchImportLedger()
        XCTAssertNotNil(original.apply(older, to: system, now: older.completedAt, persist: { _ in true }))
        var legacy = system.getSave()
        legacy.localWatchReceipts = nil
        let paid = system.save(legacy, nowEpochMs: t0)

        // The phone lost the ledger and the watch still has both brushes. Each transfer
        // is independent, so a missing answer must leave only that session queued.
        var watch = WatchSession()
        _ = watch.handle(.loaded(settings: nil, outbox: [older, newer], checkpoint: nil, savedAt: nil), now: now)
        XCTAssertEqual(watch.handle(.companion(installed: true), now: now), [.flushOutbox])
        var ledger = WatchImportLedger()
        for brush in watch.outbox {
            if let ack = ledger.apply(brush, to: system, now: now, persist: { _ in true }) {
                _ = watch.handle(.ack(ack), now: now)
            }
        }
        XCTAssertEqual(watch.outbox, [older])
        let answer = try XCTUnwrap(ledger.ack(for: newer.sessionId))
        XCTAssertEqual(answer.ionsAwarded, 100)
        XCTAssertNil(ledger.apply(older, to: system, now: now, persist: { _ in true }))
        XCTAssertEqual(ledger.apply(newer, to: system, now: now, persist: { _ in true }), answer)
        let final = SaveSystem(bus: EventBus(), storage: storage).load(nowEpochMs: t0 + 3_600_000)
        XCTAssertEqual(final.fluorideIons, paid.fluorideIons + 100)
        XCTAssertEqual(final.totalBrushStamps, paid.totalBrushStamps + 1)
        XCTAssertEqual(final.localPaidWatchSessions, [older.sessionId, newer.sessionId])
    }

    func testLocalBrushCanRetryFailedWriteAndCannotPayTwiceAfterRestart() throws {
        let storage = InterruptibleSaveStorage()
        let system = SaveSystem(bus: EventBus(), storage: storage)
        let before = system.load(nowEpochMs: t0)
        let day = Date(timeIntervalSince1970: Double(t0 + 1_000) / 1_000)
        func complete(_ system: SaveSystem) -> SaveSystem.LocalBrushCommit {
            system.recordLocalBrushCompletion(
                sessionId: "native-brush", withFlossBonus: true, withMouthwashBonus: true,
                fullBrush: true, rinseStepOff: false, date: day, rewardDay: day
            )
        }

        storage.discardWrites = true
        guard case .unavailable = complete(system) else { return XCTFail("Failed write was accepted") }
        XCTAssertEqual(system.getSave(), before)

        storage.discardWrites = false
        guard case .recorded(let outcome) = complete(system) else { return XCTFail("Retry was not recorded") }
        XCTAssertTrue(outcome.stampAwarded)
        let paid = system.getSave()
        XCTAssertEqual(paid.lastLocalBrushSessionId, "native-brush")
        XCTAssertEqual(paid.totalBrushStamps, before.totalBrushStamps + 1)

        let relaunched = SaveSystem(bus: EventBus(), storage: storage)
        _ = relaunched.load(nowEpochMs: t0 + 2_000)
        guard case .alreadyRecorded = complete(relaunched) else { return XCTFail("Brush paid again after restart") }
        XCTAssertEqual(relaunched.getSave().totalBrushStamps, paid.totalBrushStamps)
        XCTAssertEqual(relaunched.getSave().fluorideIons, paid.fluorideIons)
        XCTAssertNil(try SaveSystem.decodeSaveFromSyncCode(relaunched.exportSyncCode()).lastLocalBrushSessionId)
    }

    // H02: a save written by a newer version is never overwritten by startup, play or backgrounding.
    func testNewerVersionSaveIsLeftExactlyAsStored() {
        let raw = #"{"schemaVersion":3,"totalBrushStamps":73,"fluorideIons":421,"somethingNew":{"a":1}}"#
        let mem = InMemorySaveStorage(initialValues: [SaveSystem.storageKey: raw])
        let sys = SaveSystem(bus: EventBus(), storage: mem)
        var loaded = sys.load(nowEpochMs: t0)
        XCTAssertEqual(sys.loadOutcome, .newerVersion)
        XCTAssertTrue(sys.isPersistenceSuspended)
        // What AppCoordinator.init does right after loading, then a purchase-style save.
        _ = CompanionArchSim.reconcileOfflineElapsed(&loaded.companion, nowEpochMs: t0 + 1)
        _ = sys.save(loaded, nowEpochMs: t0 + 2)
        sys.consumeSingleSupplyBeacon(nowEpochMs: t0 + 3)
        XCTAssertEqual(mem.readString(forKey: SaveSystem.storageKey), raw)
        XCTAssertEqual(mem.readString(forKey: SaveSystem.unreadableCopyKey), raw)

        // Erasing on purpose replaces it; its bytes stay in the copy.
        _ = sys.resetToFreshSave(nowEpochMs: t0 + 4)
        XCTAssertFalse(sys.isPersistenceSuspended)
        XCTAssertNotEqual(mem.readString(forKey: SaveSystem.storageKey), raw)
        XCTAssertEqual(mem.readString(forKey: SaveSystem.unreadableCopyKey), raw)
    }

    // Settings' Erase Save: the privacy notice promises all saved data can be erased, so the copies
    // the save system keeps go too, and nothing old comes back at the next launch.
    func testEraseAllSavedDataLeavesNoCopyBehind() {
        let rawV1 = #"{"schemaVersion":1,"totalBrushStamps":12,"fluorideCrystals":300}"#
        let damaged = #"{"schemaVersion":2,"totalBrushStamps":73,"fluori"#
        let mem = InMemorySaveStorage(initialValues: [SaveSystem.storageKey: rawV1, SaveSystem.unreadableCopyKey: damaged])
        let sys = SaveSystem(bus: EventBus(), storage: mem)
        var played = sys.load(nowEpochMs: t0)
        played.playerProfile.displayName = "Old Name"
        played.hasSeenCosmicIntro = true
        played.dailySlotsByDate["2026-11-19"] = DailySlotLog(fullRewards: 2, tips: 1)
        played.worlds["world_1"]?.completed = true
        _ = sys.save(played, nowEpochMs: t0 + 1)
        XCTAssertEqual(mem.readString(forKey: SaveSystem.v1CopyKey), rawV1)
        XCTAssertEqual(mem.readString(forKey: SaveSystem.unreadableCopyKey), damaged)

        let fresh = sys.eraseAllSavedData(nowEpochMs: t0 + 2)
        // exactly a brand-new save (only the revision counter keeps rising)
        var expected = SaveSystem.createDefaultSave(nowEpochMs: t0 + 2)
        expected.saveRevision = fresh.saveRevision
        XCTAssertEqual(fresh, expected)
        XCTAssertEqual(sys.getSave(), fresh)
        // the fresh save is all that is stored
        XCTAssertEqual(Set(mem.snapshot().keys), [SaveSystem.storageKey])
        XCTAssertFalse(mem.readString(forKey: SaveSystem.storageKey)?.contains("Old Name") ?? true)

        // the next launch finds the fresh save and nothing else
        let relaunched = SaveSystem(bus: EventBus(), storage: mem)
        let loaded = relaunched.load(nowEpochMs: t0 + 3)
        XCTAssertEqual(relaunched.loadOutcome, .loaded)
        XCTAssertEqual(loaded.totalBrushStamps, 0)
        XCTAssertEqual(loaded.fluorideIons, 0)
        XCTAssertEqual(loaded.playerProfile.displayName, "Explorer")
        XCTAssertFalse(loaded.hasSeenCosmicIntro)
        XCTAssertTrue(loaded.dailySlotsByDate.isEmpty)
        XCTAssertEqual(loaded.worlds["world_1"]?.completed, false)
        XCTAssertEqual(Set(mem.snapshot().keys), [SaveSystem.storageKey])
    }

    // Erase Save also replaces a save written by a newer version, and its kept bytes go as well.
    func testEraseAllSavedDataReplacesANewerVersionSaveAndItsCopy() {
        let raw = #"{"schemaVersion":3,"totalBrushStamps":73,"fluorideIons":421,"somethingNew":{"a":1}}"#
        let mem = InMemorySaveStorage(initialValues: [SaveSystem.storageKey: raw])
        let sys = SaveSystem(bus: EventBus(), storage: mem)
        _ = sys.load(nowEpochMs: t0)
        XCTAssertTrue(sys.isPersistenceSuspended)
        XCTAssertEqual(mem.readString(forKey: SaveSystem.unreadableCopyKey), raw)

        _ = sys.eraseAllSavedData(nowEpochMs: t0 + 1)
        XCTAssertFalse(sys.isPersistenceSuspended)
        XCTAssertEqual(Set(mem.snapshot().keys), [SaveSystem.storageKey])
        XCTAssertFalse(mem.readString(forKey: SaveSystem.storageKey)?.contains("somethingNew") ?? true)
        // saving works again from here on
        var next = sys.getSave()
        next.fluorideIons = 5
        _ = sys.save(next, nowEpochMs: t0 + 2)
        let relaunched = SaveSystem(bus: EventBus(), storage: mem)
        XCTAssertEqual(relaunched.load(nowEpochMs: t0 + 3).fluorideIons, 5)
    }

    func testErasePreservesSuspensionOnDroppedPrimaryWriteAndDoesNotDeleteCopy() {
        let raw = #"{"schemaVersion":3,"totalBrushStamps":73,"fluorideIons":421,"somethingNew":{"a":1}}"#
        let storage = InterruptibleSaveStorage()
        storage.writeString(raw, forKey: SaveSystem.storageKey)
        let bus = EventBus()
        var saveEvents = 0
        _ = bus.subscribe { event in
            if case .saveUpdated = event { saveEvents += 1 }
        }
        let sys = SaveSystem(bus: bus, storage: storage)
        let loaded = sys.load(nowEpochMs: t0)
        XCTAssertTrue(sys.isPersistenceSuspended)
        XCTAssertEqual(storage.readString(forKey: SaveSystem.unreadableCopyKey), raw)

        storage.discardWrites = true
        _ = sys.eraseAllSavedData(nowEpochMs: t0 + 1)
        XCTAssertTrue(sys.isPersistenceSuspended, "Dropped primary write must preserve newer-version suspension")
        XCTAssertEqual(sys.getSave(), loaded)
        XCTAssertEqual(storage.readString(forKey: SaveSystem.storageKey), raw)
        XCTAssertEqual(storage.readString(forKey: SaveSystem.unreadableCopyKey), raw)
        XCTAssertEqual(saveEvents, 0)
    }

    func testEraseAllSavedDataVerifiedReportsBlockedCopyRemovalAndRetriesOnlyCopies() {
        let rawV1 = #"{"schemaVersion":1,"totalBrushStamps":12,"fluorideCrystals":300}"#
        let damaged = #"{"schemaVersion":2,"totalBrushStamps":73,"fluori"#
        let storage = InterruptibleSaveStorage()
        storage.writeString(rawV1, forKey: SaveSystem.storageKey)
        storage.writeString(damaged, forKey: SaveSystem.unreadableCopyKey)
        let bus = EventBus()
        var saveEvents = 0
        _ = bus.subscribe { event in
            if case .saveUpdated = event { saveEvents += 1 }
        }
        let sys = SaveSystem(bus: bus, storage: storage)
        _ = sys.load(nowEpochMs: t0)
        XCTAssertEqual(storage.readString(forKey: SaveSystem.v1CopyKey), rawV1)
        XCTAssertEqual(storage.readString(forKey: SaveSystem.unreadableCopyKey), damaged)

        storage.blockedRemovalKeys = [SaveSystem.unreadableCopyKey, SaveSystem.v1CopyKey]
        let first = sys.eraseAllSavedDataVerified(nowEpochMs: t0 + 1)
        XCTAssertTrue(first.primaryVerified)
        XCTAssertFalse(first.unreadableCopyRemoved)
        XCTAssertFalse(first.v1CopyRemoved)
        XCTAssertFalse(first.isComplete)
        XCTAssertEqual(saveEvents, 0, "Must not emit saveUpdated until copies are also gone")
        let revisionAfterPrimary = first.save.saveRevision

        storage.blockedRemovalKeys = []
        let retry = sys.eraseAllSavedDataVerified(nowEpochMs: t0 + 2, writePrimary: false)
        XCTAssertTrue(retry.primaryVerified)
        XCTAssertTrue(retry.unreadableCopyRemoved)
        XCTAssertTrue(retry.v1CopyRemoved)
        XCTAssertTrue(retry.isComplete)
        XCTAssertEqual(retry.save.saveRevision, revisionAfterPrimary, "Retry must not rewrite primary when already verified")
        XCTAssertEqual(saveEvents, 1)
        XCTAssertEqual(Set(storage.backing.snapshot().keys), [SaveSystem.storageKey])
    }

    // The words of Settings' Erase Save (the button, its second tap and the Home toast) are the
    // web's, so every language already has them: nothing new to translate.
    func testEraseSaveWordsAreAlreadyInEveryLanguage() {
        defer { L10n.setLanguage("en") }
        for code in L10nCatalogs.languageCodes {
            L10n.setLanguage(code)
            for text in ["🔄 Erase Save", "⚠️ Tap Again to Erase", "Save erased. You are starting fresh!"] {
                XCTAssertNotEqual(L10n.t(text), text, "\(code): \(text)")
            }
        }
    }

    func testDamagedSaveBytesAreKeptBeforeStartingFresh() {
        let raw = #"{"schemaVersion":2,"totalBrushStamps":73,"fluori"#
        let mem = InMemorySaveStorage(initialValues: [SaveSystem.storageKey: raw])
        let sys = SaveSystem(bus: EventBus(), storage: mem)
        _ = sys.load(nowEpochMs: t0)
        XCTAssertEqual(sys.loadOutcome, .unreadable)
        XCTAssertFalse(sys.isPersistenceSuspended)
        XCTAssertEqual(mem.readString(forKey: SaveSystem.unreadableCopyKey), raw)
        XCTAssertNotEqual(mem.readString(forKey: SaveSystem.storageKey), raw)
    }

    func testOnlyAMissingSaveStartsANewStoredSave() {
        let mem = InMemorySaveStorage()
        let sys = SaveSystem(bus: EventBus(), storage: mem)
        _ = sys.load(nowEpochMs: t0)
        XCTAssertEqual(sys.loadOutcome, .new)
        XCTAssertNotNil(mem.readString(forKey: SaveSystem.storageKey))
        XCTAssertNil(mem.readString(forKey: SaveSystem.unreadableCopyKey))
    }

    func testVersionOneSaveIsCopiedBeforeItsFirstRewrite() {
        let raw = #"{"schemaVersion":1,"totalBrushStamps":12,"fluorideCrystals":300}"#
        let mem = InMemorySaveStorage(initialValues: [SaveSystem.storageKey: raw])
        let sys = SaveSystem(bus: EventBus(), storage: mem)
        let loaded = sys.load(nowEpochMs: t0)
        XCTAssertEqual(loaded.fluorideIons, 300)
        _ = sys.save(loaded, nowEpochMs: t0 + 1)
        XCTAssertEqual(mem.readString(forKey: SaveSystem.v1CopyKey), raw)
    }

    func testDroppedImportLeavesSaveAndSuspensionIntactUntilVerifiedRetry() throws {
        for newer in [false, true] {
            let storage = InterruptibleSaveStorage()
            let raw = newer ? #"{"schemaVersion":3,"fluorideIons":941}"# : #"{"schemaVersion":2,"fluorideIons":81}"#
            storage.writeString(raw, forKey: SaveSystem.storageKey)
            let bus = EventBus()
            let system = SaveSystem(bus: bus, storage: storage)
            let original = system.load(nowEpochMs: t0)
            var unlocks: [String] = []
            var updates = 0
            _ = bus.subscribe { event in
                switch event {
                case .upgradeUnlocked(let id, _, _): unlocks.append(id)
                case .saveUpdated: updates += 1
                default: break
                }
            }
            var imported = SaveSystem.createDefaultSave(nowEpochMs: t0 + 1_000)
            imported.saveRevision = 10
            imported.totalBrushStamps = 3
            imported.fluorideIons = 421
            let code = SaveSystem.encodeSaveToSyncCode(imported)
            storage.discardWrites = true
            XCTAssertThrowsError(try system.importSyncCode(code, nowEpochMs: t0 + 2_000)) { error in
                XCTAssertEqual(error as? SyncCodeError, .importNotSaved)
                XCTAssertEqual(error.localizedDescription, "Could not save the imported progress on this device.")
            }
            XCTAssertEqual(system.getSave(), original)
            XCTAssertEqual(system.isPersistenceSuspended, newer)
            XCTAssertEqual(storage.readString(forKey: SaveSystem.storageKey), raw)
            XCTAssertTrue(unlocks.isEmpty)
            XCTAssertEqual(updates, 0)
            let relaunched = SaveSystem(bus: bus, storage: storage)
            XCTAssertEqual(relaunched.load(nowEpochMs: t0), original)
            XCTAssertEqual(relaunched.isPersistenceSuspended, newer)

            storage.discardWrites = false
            let merged = try relaunched.importSyncCode(code, nowEpochMs: t0 + 3_000)
            XCTAssertFalse(relaunched.isPersistenceSuspended)
            XCTAssertEqual(merged.saveRevision, 11)
            XCTAssertEqual(merged.fluorideIons, 421)
            XCTAssertEqual(unlocks.count, 1)
            XCTAssertEqual(updates, 1)
            let stored = SaveSystem(bus: bus, storage: storage).load(nowEpochMs: t0 + 3_000)
            XCTAssertEqual(stored.unlockedUpgrades, merged.unlockedUpgrades)
            XCTAssertEqual(stored.saveRevision, merged.saveRevision)
            XCTAssertEqual(stored.fluorideIons, merged.fluorideIons)
            XCTAssertEqual(unlocks.count, 1)
        }
    }

    // H08: the web edition's downloaded backup.mouthlife.json imports through the same checks.
    func testDownloadedBackupJsonImports() throws {
        var source = SaveSystem.createDefaultSave(nowEpochMs: t0)
        source.playerProfile.displayName = "Zoë 🦷 Ōkafor"
        source.totalBrushStamps = 14
        source.fluorideIons = 777
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted]
        let backup = "\u{FEFF}" + String(decoding: try encoder.encode(source), as: UTF8.self)

        let sys = SaveSystem(bus: EventBus(), storage: InMemorySaveStorage())
        _ = sys.load(nowEpochMs: t0 + 10)
        let merged = try sys.importSyncCode(backup, nowEpochMs: t0 + 20)
        XCTAssertEqual(merged.playerProfile.displayName, "Zoë 🦷 Ōkafor")
        XCTAssertEqual(merged.totalBrushStamps, 14)
        XCTAssertEqual(merged.fluorideIons, 777)

        let before = sys.getSave()
        XCTAssertThrowsError(try sys.importSyncCode(#"{"schemaVersion":2,"totalBrush"#))
        XCTAssertThrowsError(try sys.importSyncCode(#"{"schemaVersion":3}"#))
        XCTAssertEqual(sys.getSave(), before)
    }

    // M01: the newest days survive, and a malformed key never takes a real day's place.
    func testKeepsTheFortyFiveLatestValidDays() {
        var daily: [String: Any] = [:]
        for d in 1...31 { daily[String(format: "2026-10-%02d", d)] = ["fullRewards": 1, "tips": 0] }
        for d in 1...28 { daily[String(format: "2026-03-%02d", d)] = ["fullRewards": 2, "tips": 0] }
        daily["zzzz-zz-zz"] = ["fullRewards": 2, "tips": 0]
        let save = SaveSystem.migrateSave(jsonObject: ["schemaVersion": 2, "dailySlotsByDate": daily], nowEpochMs: t0)
        XCTAssertEqual(save.dailySlotsByDate.count, 45)
        XCTAssertNotNil(save.dailySlotsByDate["2026-10-31"])
        XCTAssertNotNil(save.dailySlotsByDate["2026-03-15"])
        XCTAssertNil(save.dailySlotsByDate["2026-03-14"])
    }

    // M02: day keys are Gregorian on every device, and old keys from another calendar move over.
    func testDayKeysAreGregorianOnABuddhistCalendarDevice() throws {
        var buddhist = Calendar(identifier: .buddhist)
        buddhist.timeZone = try XCTUnwrap(TimeZone(identifier: "Asia/Bangkok"))
        var gregorian = Calendar(identifier: .gregorian)
        gregorian.timeZone = buddhist.timeZone
        let day = try XCTUnwrap(gregorian.date(from: DateComponents(year: 2026, month: 11, day: 19, hour: 9)))
        XCTAssertEqual(HabitBank.localDateKey(for: day, calendar: buddhist), "2026-11-19")

        var save = SaveSystem.createDefaultSave(nowEpochMs: t0)
        save.dailySlotsByDate = [
            "2569-11-19": DailySlotLog(fullRewards: 2, tips: 1),
            "2026-11-19": DailySlotLog(fullRewards: 1, tips: 2),
            "2026-11-18": DailySlotLog(fullRewards: 1, tips: 0)
        ]
        HabitBank.migrateLegacyCalendarKeys(&save, calendar: buddhist, now: day)
        XCTAssertNil(save.dailySlotsByDate["2569-11-19"])
        XCTAssertEqual(save.dailySlotsByDate["2026-11-19"], DailySlotLog(fullRewards: 2, tips: 2))
        XCTAssertEqual(save.dailySlotsByDate["2026-11-18"], DailySlotLog(fullRewards: 1, tips: 0))

        // The same day is capped: a third full brush pays nothing more.
        let outcome = HabitBank.evaluatePacerReward(
            currentSlot: save.dailySlotsByDate["2026-11-19"] ?? DailySlotLog(),
            withFlossBonus: true,
            dateKey: HabitBank.localDateKey(for: day, calendar: buddhist)
        )
        XCTAssertEqual(outcome.slotType, .tip)

        // Nothing changes on a Gregorian device.
        var untouched = save
        untouched.dailySlotsByDate["2569-11-20"] = DailySlotLog(fullRewards: 1, tips: 0)
        let copy = untouched
        HabitBank.migrateLegacyCalendarKeys(&untouched, calendar: gregorian, now: day)
        XCTAssertEqual(untouched, copy)
    }

    // M03: replaying an older code of the same save does not refund what was spent.
    func testOldSyncCodeDoesNotRefundSpentBalances() throws {
        let sys = SaveSystem(bus: EventBus(), storage: InMemorySaveStorage())
        var s = sys.load(nowEpochMs: t0)
        s.fluorideIons = 500
        s.pendingSupplyBeacons = 2
        _ = sys.save(s, nowEpochMs: t0 + 10)
        let oldCode = sys.exportSyncCode()

        XCTAssertTrue(sys.purchaseUpgradeWithIons("angled_bass_array", nowEpochMs: t0 + 20))
        let afterPurchase = sys.getSave().fluorideIons
        XCTAssertLessThan(afterPurchase, 500)
        sys.consumeSingleSupplyBeacon(nowEpochMs: t0 + 30)

        let merged = try sys.importSyncCode(oldCode, nowEpochMs: t0 + 40)
        XCTAssertEqual(merged.fluorideIons, afterPurchase)
        XCTAssertEqual(merged.pendingSupplyBeacons, 1)
        XCTAssertTrue(merged.unlockedUpgrades.contains("angled_bass_array"))
        XCTAssertEqual(try sys.importSyncCode(oldCode, nowEpochMs: t0 + 50).fluorideIons, afterPurchase)
    }

    func testCodeWithNewProgressStillBringsItsBiggerWallet() throws {
        let other = SaveSystem(bus: EventBus(), storage: InMemorySaveStorage())
        var o = other.load(nowEpochMs: t0)
        o.fluorideIons = 900
        o.worlds["world_1"]?.completed = true
        o.worlds["world_1"]?.timesCleared = 1
        _ = other.save(o, nowEpochMs: t0 + 10)

        let mine = SaveSystem(bus: EventBus(), storage: InMemorySaveStorage())
        var m = mine.load(nowEpochMs: t0 + 20)
        m.fluorideIons = 40
        for i in 0..<5 { m = mine.save(m, nowEpochMs: t0 + 30 + Int64(i)) }
        XCTAssertEqual(try mine.importSyncCode(other.exportSyncCode(), nowEpochMs: t0 + 100).fluorideIons, 900)
    }

    // Web twin: the same cases in tests/saveIntegrity.test.ts.
    func testATreatLetGoAnHourAfterTheExportDoesNotRefundSpentIons() throws {
        let hour: Int64 = 3_600_000
        let sys = SaveSystem(bus: EventBus(), storage: InMemorySaveStorage())
        var s = sys.load(nowEpochMs: t0)
        s.fluorideIons = 500
        s.companion.recentTreatTimestampsMs = [t0 + 5]
        _ = sys.save(s, nowEpochMs: t0 + 10)
        let oldCode = sys.exportSyncCode()

        // Spent, and later Home let go of the treat, more than an hour old
        s = sys.getSave()
        s.fluorideIons = 400
        s.companion.recentTreatTimestampsMs = []
        _ = sys.save(s, nowEpochMs: t0 + 2 * hour)
        XCTAssertEqual(try sys.importSyncCode(oldCode, nowEpochMs: t0 + 2 * hour + 10).fluorideIons, 400)
    }

    func testATreatOnTheOtherDeviceIsNewProgressUntilThisSaveLetsGoOfIt() {
        var newer = SaveSystem.createDefaultSave(nowEpochMs: t0 + 100)
        newer.saveRevision = 5
        var older = SaveSystem.createDefaultSave(nowEpochMs: t0 + 50)
        older.saveRevision = 1
        older.companion.recentTreatTimestampsMs = [t0 + 40]
        XCTAssertFalse(SaveSystem.isSuperseded(older, by: newer))
        // The tooth was looked at over an hour after that treat, saved or not
        newer.companion.lastEvaluatedEpochMs = t0 + 3_600_100
        XCTAssertTrue(SaveSystem.isSuperseded(older, by: newer))
    }

    // W2 (web twin: the same cases and numbers in tests/saveIntegrity.test.ts): a day the newer
    // save let go of by its own 35-day rule is not counted as progress the old code brings.
    private var localGregorian: Calendar {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = .current
        return cal
    }

    /// Local noon, `offset` days after 1 June 2026 (noon keeps clear of time-zone edges).
    private func noon(_ offset: Int) -> Date {
        let cal = localGregorian
        let start = cal.date(from: DateComponents(year: 2026, month: 6, day: 1, hour: 12))!
        return cal.date(byAdding: .day, value: offset, to: start)!
    }

    private func ms(_ date: Date) -> Int64 { Int64((date.timeIntervalSince1970 * 1000).rounded()) }

    private func dayKey(_ offset: Int) -> String { HabitBank.localDateKey(for: noon(offset), calendar: localGregorian) }

    func testOldCodeDoesNotRefundOnceABrushHasPrunedItsOldestDay() throws {
        for brushDay in [35, 70] { // the day after the export; 36 days after it
            let sys = SaveSystem(bus: EventBus(), storage: InMemorySaveStorage())
            _ = sys.load(nowEpochMs: ms(noon(0)) - 3_600_000)
            for day in 0...34 {
                XCTAssertEqual(sys.recordBrushAlongCompletion(withFlossBonus: false, date: noon(day)).ionsAwarded, 50)
            }
            XCTAssertEqual(sys.getSave().dailySlotsByDate.count, 35)
            XCTAssertEqual(sys.getSave().fluorideIons, 1750)
            let oldCode = sys.exportSyncCode()

            var s = sys.getSave()
            s.fluorideIons -= 300
            _ = sys.save(s, nowEpochMs: ms(noon(34)) + 3_600_000)
            XCTAssertEqual(sys.recordBrushAlongCompletion(withFlossBonus: false, date: noon(brushDay)).ionsAwarded, 50)
            XCTAssertNil(sys.getSave().dailySlotsByDate[dayKey(0)])

            let merged = try sys.importSyncCode(oldCode, nowEpochMs: ms(noon(brushDay)) + 60_000)
            XCTAssertEqual(merged.fluorideIons, 1500, "brush on day \(brushDay)")
        }
    }

    func testCodeWithABrushTenDaysBackThatNewerLacksStillBringsItsWallet() {
        var newer = SaveSystem.createDefaultSave(nowEpochMs: ms(noon(50)))
        newer.saveRevision = 5
        newer.totalBrushStamps = 1
        newer.fluorideIons = 40
        newer.dailySlotsByDate = [:]
        var older = SaveSystem.createDefaultSave(nowEpochMs: ms(noon(50)) - 3_600_000)
        older.saveRevision = 1
        older.totalBrushStamps = 1
        older.fluorideIons = 900
        older.dailySlotsByDate = [dayKey(40): DailySlotLog(fullRewards: 1, tips: 0)]
        XCTAssertFalse(SaveSystem.isSuperseded(older, by: newer, calendar: localGregorian))
        XCTAssertEqual(SaveSystem.mergeSaves(current: newer, imported: older).fluorideIons, 900)
    }

    func testADayTheNewerSaveStillHoldsIsComparedHoweverOld() {
        var newer = SaveSystem.createDefaultSave(nowEpochMs: ms(noon(50)))
        newer.saveRevision = 5
        newer.totalBrushStamps = 2
        newer.fluorideIons = 40
        newer.dailySlotsByDate = [dayKey(0): DailySlotLog(fullRewards: 1, tips: 0)]
        var older = SaveSystem.createDefaultSave(nowEpochMs: ms(noon(50)) - 3_600_000)
        older.saveRevision = 1
        older.totalBrushStamps = 2
        older.fluorideIons = 900
        older.dailySlotsByDate = [dayKey(0): DailySlotLog(fullRewards: 2, tips: 0)]
        let newerSavedAt = Date(timeIntervalSince1970: Double(newer.lastSavedEpochMs) / 1000)
        XCTAssertTrue(HabitBank.isPrunedDailyLogDay(dayKey(0), reference: newerSavedAt, calendar: localGregorian))
        XCTAssertFalse(SaveSystem.isSuperseded(older, by: newer, calendar: localGregorian))
        XCTAssertEqual(SaveSystem.mergeSaves(current: newer, imported: older).fluorideIons, 900)
    }

    // RD-WATCH: the watch sessions paid here are written with the reward, in this device's storage
    // only. Sync Codes carry the same JSON, and a merge never takes another save's list. The Swift
    // encoder's key order is not byte-stable (even for one value in one process), so codes are
    // compared by the JSON they decode to, the way the web reads them.
    private func json(of code: String) throws -> [String: Any] {
        var b64 = String(code.dropFirst(SaveSystem.syncCodePrefix.count))
            .replacingOccurrences(of: "-", with: "+")
            .replacingOccurrences(of: "_", with: "/")
        while b64.count % 4 != 0 { b64 += "=" }
        let data = try XCTUnwrap(Data(base64Encoded: b64))
        return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    private func localJson(_ save: MouthLifeSaveV2) throws -> String {
        let encoder = JSONEncoder()
        encoder.userInfo[SaveSystem.includeLocalFieldsKey] = true
        return String(decoding: try encoder.encode(save), as: UTF8.self)
    }

    func testPaidWatchSessionsNeverReachASyncCode() throws {
        let sys = SaveSystem(bus: EventBus(), storage: InMemorySaveStorage())
        _ = sys.load(nowEpochMs: t0)
        let without = sys.getSave()
        var with = without
        with.localPaidWatchSessions = ["a", "b"]
        XCTAssertEqual(
            try json(of: SaveSystem.encodeSaveToSyncCode(with)) as NSDictionary,
            try json(of: SaveSystem.encodeSaveToSyncCode(without)) as NSDictionary
        )

        sys.recordWatchBrushCompletion(withFlossBonus: false, date: Date(timeIntervalSince1970: Double(t0) / 1000), paidSessionId: "a")
        XCTAssertEqual(sys.getSave().localPaidWatchSessions, ["a"])
        let code = sys.exportSyncCode()
        var stripped = sys.getSave()
        stripped.localPaidWatchSessions = nil
        stripped.localWatchReceipts = nil
        XCTAssertEqual(try json(of: code) as NSDictionary, try json(of: SaveSystem.encodeSaveToSyncCode(stripped)) as NSDictionary)
        // What the web reads from the code: no new key.
        XCTAssertNil(try json(of: code)["localPaidWatchSessions"])
        XCTAssertNil(try json(of: code)["localWatchReceipts"])
        XCTAssertNil(try SaveSystem.decodeSaveFromSyncCode(code, nowEpochMs: t0).localWatchReceipts)
        XCTAssertNil(try SaveSystem.decodeSaveFromSyncCode(code, nowEpochMs: t0).localPaidWatchSessions)
    }

    func testPaidWatchSessionsAreStoredWithTheRewardAndReload() throws {
        let storage = InMemorySaveStorage()
        let sys = SaveSystem(bus: EventBus(), storage: storage)
        _ = sys.load(nowEpochMs: t0)
        let when = Date(timeIntervalSince1970: Double(t0) / 1000)
        let before = sys.getSave().fluorideIons
        let outcome = try XCTUnwrap(sys.recordWatchBrushCompletion(withFlossBonus: false, date: when, paidSessionId: "a"))
        // One write holds both the reward and the marker.
        let raw = try XCTUnwrap(storage.readString(forKey: SaveSystem.storageKey))
        let stored = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(raw.utf8)) as? [String: Any])
        XCTAssertEqual(stored["localPaidWatchSessions"] as? [String], ["a"])
        XCTAssertEqual(stored["fluorideIons"] as? Int, before + outcome.ionsAwarded)

        let reloaded = SaveSystem(bus: EventBus(), storage: storage)
        XCTAssertEqual(reloaded.load(nowEpochMs: t0 + 1000).localPaidWatchSessions, ["a"])
        // A brush with no watch session leaves the list alone.
        reloaded.recordBrushAlongCompletion(withFlossBonus: false, date: when.addingTimeInterval(1))
        XCTAssertEqual(reloaded.getSave().localPaidWatchSessions, ["a"])
    }

    func testPaidWatchSessionsKeepTheNewestFifty() {
        let sys = SaveSystem(bus: EventBus(), storage: InMemorySaveStorage())
        _ = sys.load(nowEpochMs: t0)
        let when = Date(timeIntervalSince1970: Double(t0) / 1000)
        for i in 0..<60 { sys.recordWatchBrushCompletion(withFlossBonus: false, date: when, paidSessionId: "s\(i)") }
        XCTAssertEqual(sys.getSave().localPaidWatchSessions, (10..<60).map { "s\($0)" })
        let read = SaveSystem.migrateSave(
            jsonObject: ["schemaVersion": 2, "localPaidWatchSessions": (0..<60).map { "s\($0)" }],
            nowEpochMs: t0
        )
        XCTAssertEqual(read.localPaidWatchSessions, (10..<60).map { "s\($0)" })
    }

    func testImportAndCloudReconcileKeepThisDevicesPaidWatchSessions() throws {
        let sys = SaveSystem(bus: EventBus(), storage: InMemorySaveStorage())
        _ = sys.load(nowEpochMs: t0)
        sys.recordWatchBrushCompletion(withFlossBonus: false, date: Date(timeIntervalSince1970: Double(t0) / 1000), paidSessionId: "mine")

        // A code crafted to carry another list, newer than this save.
        var other = SaveSystem.createDefaultSave(nowEpochMs: t0 + 10_000)
        other.saveRevision = 40
        other.localPaidWatchSessions = ["theirs"]
        let localReceipts = try XCTUnwrap(sys.getSave().localWatchReceipts)
        let forged = LocalWatchReceipt(paidAt: Date(), ack: nil)
        other.localWatchReceipts = ["theirs": forged]
        other.worlds["world_1"]?.completed = true
        other.worlds["world_1"]?.timesCleared = 1
        let crafted = SaveSystem.syncCodePrefix + Data(try localJson(other).utf8).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
        let imported = try sys.importSyncCode(crafted, nowEpochMs: t0 + 20_000)
        XCTAssertEqual(imported.worlds["world_1"]?.completed, true)
        XCTAssertEqual(imported.localPaidWatchSessions, ["mine"])
        XCTAssertEqual(imported.localWatchReceipts, localReceipts)
        XCTAssertEqual(try sys.importSyncCode(crafted, preferImported: true, nowEpochMs: t0 + 25_000).localPaidWatchSessions, ["mine"])

        // An iCloud copy (another device's storage) with its own list.
        var cloud = SaveSystem.createDefaultSave(nowEpochMs: t0 + 30_000)
        cloud.saveRevision = 90
        cloud.playerProfile.displayName = "Edited Elsewhere"
        cloud.localPaidWatchSessions = ["cloud"]
        cloud.localWatchReceipts = ["cloud": forged]
        XCTAssertTrue(sys.reconcileExternalStorageEvent(try localJson(cloud), nowEpochMs: t0 + 40_000))
        XCTAssertEqual(sys.getSave().playerProfile.displayName, "Edited Elsewhere")
        XCTAssertEqual(sys.getSave().localPaidWatchSessions, ["mine"])
        XCTAssertEqual(sys.getSave().localWatchReceipts, localReceipts)
    }

    func testSharesTheThirtyFiveDayRuleWithTheDailyLogPrune() {
        XCTAssertEqual(HabitBank.logRetentionDays, 35)
        // Local midnight of the day against the instant 35 days before the reference.
        XCTAssertTrue(HabitBank.isPrunedDailyLogDay(dayKey(0), reference: noon(35), calendar: localGregorian))
        XCTAssertFalse(HabitBank.isPrunedDailyLogDay(dayKey(1), reference: noon(35), calendar: localGregorian))
        XCTAssertTrue(HabitBank.isPrunedDailyLogDay("not-a-date", reference: noon(35), calendar: localGregorian))
    }

    func testCountsOnlyAYearMonthDayKeyAsADay() {
        // On the day itself nothing is pruned, so only the key's shape decides (same cases on the web).
        XCTAssertFalse(HabitBank.isPrunedDailyLogDay("2026-06-01", reference: noon(0), calendar: localGregorian))
        for key in ["2026-6-1", "2026-06-1", "2026-6-01", "26-06-01", "02026-06-01", "2026-+6-01", "2026-06-01x", "2026/06/01", " 2026-06-01", ""] {
            XCTAssertTrue(HabitBank.isPrunedDailyLogDay(key, reference: noon(0), calendar: localGregorian), key)
        }
    }

    // M04: an iCloud copy with a higher revision is merged, not swapped in whole.
    func testCloudCopyIsMergedEvenAtAHigherRevision() throws {
        let sys = SaveSystem(bus: EventBus(), storage: InMemorySaveStorage())
        _ = sys.load(nowEpochMs: t0)
        var local = sys.getSave()
        local.worlds["world_1"]?.completed = true
        local.worlds["world_1"]?.timesCleared = 1
        _ = sys.save(local, nowEpochMs: t0 + 10)

        var cloud = SaveSystem.createDefaultSave(nowEpochMs: t0 + 20)
        cloud.saveRevision = 50
        cloud.playerProfile.displayName = "Edited Elsewhere"
        let cloudJson = String(decoding: try JSONEncoder().encode(cloud), as: UTF8.self)
        XCTAssertTrue(sys.reconcileExternalStorageEvent(cloudJson, nowEpochMs: t0 + 30))
        XCTAssertEqual(sys.getSave().worlds["world_1"]?.completed, true)
        XCTAssertEqual(sys.getSave().playerProfile.displayName, "Edited Elsewhere")
        // The same copy again changes nothing (no endless notifications).
        XCTAssertFalse(sys.reconcileExternalStorageEvent(cloudJson, nowEpochMs: t0 + 40))
        // An unreadable cloud copy leaves the local save alone.
        XCTAssertFalse(sys.reconcileExternalStorageEvent(#"{"schemaVersion":9}"#, nowEpochMs: t0 + 50))
    }

    // W8 (web twin in tests/saveIntegrity.test.ts): a name is never longer than 24 characters or
    // 256 UTF-16 units, cut the same way in both editions.
    func testANameStopsAt24CharactersOr256Units() {
        /// A combining accent: it stacks on the letter before it, and any number of them is one character.
        let mark = "\u{0301}"
        func cut(_ s: String) -> String { SaveSystem.truncateDisplayName(s) }
        func units(_ s: String) -> Int { s.utf16.count }
        XCTAssertEqual(SaveSystem.displayNameMaxChars, 24)
        XCTAssertEqual(SaveSystem.displayNameMaxUnits, 256)
        // ordinary names are left alone, and the cut is still at 24 whole characters
        XCTAssertEqual(cut("Explorer"), "Explorer")
        XCTAssertEqual(cut("Zoë 🦷 Ōkafor"), "Zoë 🦷 Ōkafor")
        XCTAssertEqual(cut("abcdefghijklmnopqrstuvwxyz"), "abcdefghijklmnopqrstuvwx")
        XCTAssertEqual(cut("a" + String(repeating: "😀", count: 30)), "a" + String(repeating: "😀", count: 23))
        let stacked = "Zoe" + mark + " Nguye" + "\u{0302}" + mark + "n"
        XCTAssertEqual(cut(stacked), stacked)
        // one letter carrying 20,000 marks leaves nothing, so the save uses the usual name
        let monster = "a" + String(repeating: mark, count: 20_000)
        XCTAssertEqual(cut(monster), "")
        let fromCode = SaveSystem.migrateSave(jsonObject: ["schemaVersion": 2, "playerProfile": ["displayName": monster]], nowEpochMs: t0)
        XCTAssertEqual(fromCode.playerProfile.displayName, "Explorer")
        XCTAssertEqual(SaveSystem.migrateSave(jsonObject: ["schemaVersion": 2, "playerProfile": ["displayName": "   "]], nowEpochMs: t0).playerProfile.displayName, "Explorer")
        // the whole characters that fit stay, and the cut comes before the 257th unit
        XCTAssertEqual(cut(String(repeating: "a", count: 23) + "e" + String(repeating: mark, count: 19_977)), String(repeating: "a", count: 23))
        let sixteenUnits = "e" + String(repeating: mark, count: 15)
        XCTAssertEqual(units(cut(String(repeating: sixteenUnits, count: 16))), 256)
        XCTAssertEqual(cut(String(repeating: sixteenUnits, count: 17)), String(repeating: sixteenUnits, count: 16))
        let thirteenUnits = "e" + String(repeating: mark, count: 12)
        XCTAssertEqual(cut(String(repeating: thirteenUnits, count: 24)), String(repeating: thirteenUnits, count: 19))
        // at 255 units one more plain letter still fits; the cut never skips a character to fit a smaller one
        let first255 = String(repeating: "e" + String(repeating: mark, count: 16), count: 15)
        XCTAssertEqual(units(first255), 255)
        XCTAssertEqual(cut(first255 + "zq"), first255 + "z")
        XCTAssertEqual(cut(first255 + "e" + mark + "z"), first255)
        // renaming in the app cuts the same way
        let sys = SaveSystem(storage: InMemorySaveStorage(), nowEpochMs: t0)
        XCTAssertEqual(sys.updateProfile(displayName: "  " + monster + "  ", nowEpochMs: t0 + 1).displayName, "Explorer")
        XCTAssertEqual(sys.updateProfile(displayName: String(repeating: sixteenUnits, count: 17), nowEpochMs: t0 + 2).displayName, String(repeating: sixteenUnits, count: 16))
    }

    // W8 (web twin in tests/saveIntegrity.test.ts): days that have not happened yet cannot push out
    // the real ones; they only fill the room the real days leave.
    func testDaysThatHaveNotHappenedCannotPushOutTheRealOnes() throws {
        // Gregorian in the device's time zone, as day keys are, whatever calendar the Mac shows
        let noonDate = try XCTUnwrap(HabitBank.keyCalendar().date(from: DateComponents(year: 2026, month: 11, day: 21, hour: 12)))
        let noon = Int64(noonDate.timeIntervalSince1970 * 1000)
        func day(_ offset: Int) -> String { formatLocalDateKey(noonDate.addingTimeInterval(Double(offset) * 86_400)) }
        func keys(_ daily: [String: Any], now: Int64) -> [String] {
            SaveSystem.migrateSave(jsonObject: ["schemaVersion": 2, "dailySlotsByDate": daily], nowEpochMs: now).dailySlotsByDate.keys.sorted()
        }
        XCTAssertEqual(SaveSystem.dailyLogMaxDays, 45)
        // 45 days in the year 9999 (January and 14 days of February) and eight real days
        var daily: [String: Any] = [:]
        for d in 1...31 { daily[String(format: "9999-01-%02d", d)] = ["fullRewards": 0, "tips": 0] }
        for d in 1...14 { daily[String(format: "9999-02-%02d", d)] = ["fullRewards": 0, "tips": 0] }
        for back in 0...7 { daily[day(-back)] = ["fullRewards": 2, "tips": 0] }
        let kept = keys(daily, now: noon)
        XCTAssertEqual(kept.count, 45)
        for back in 0...7 { XCTAssertTrue(kept.contains(day(-back)), "real day \(day(-back))") }
        let later = kept.filter { $0.hasPrefix("9999") }
        XCTAssertEqual(later.count, 37)
        XCTAssertFalse(later.contains("9999-01-08"))
        XCTAssertTrue(later.contains("9999-01-09"))
        XCTAssertTrue(later.contains("9999-02-14"))

        // tomorrow counts as a day that can have happened; the day after is later
        var near: [String: Any] = [:]
        for back in 0...43 { near[day(-back)] = ["fullRewards": 1, "tips": 0] }
        near[day(1)] = ["fullRewards": 1, "tips": 0]
        near[day(2)] = ["fullRewards": 1, "tips": 0]
        let nearKept = keys(near, now: noon)
        XCTAssertEqual(nearKept.count, 45)
        XCTAssertTrue(nearKept.contains(day(-43)))
        XCTAssertTrue(nearKept.contains(day(1)))
        XCTAssertFalse(nearKept.contains(day(2)))
        // with more than 45 days that can have happened, the oldest of those go
        near[day(-44)] = ["fullRewards": 1, "tips": 0]
        near[day(-45)] = ["fullRewards": 1, "tips": 0]
        let full = keys(near, now: noon)
        XCTAssertEqual(full.count, 45)
        XCTAssertEqual(full.first, day(-43))
        XCTAssertEqual(full.last, day(1))

        // a device whose clock is behind still keeps its newest days
        var behind: [String: Any] = [:]
        for d in 1...30 { behind[String(format: "2026-09-%02d", d)] = ["fullRewards": 1, "tips": 0] }
        for d in 1...31 { behind[String(format: "2026-10-%02d", d)] = ["fullRewards": 1, "tips": 0] }
        let behindKept = keys(behind, now: t0)
        XCTAssertEqual(behindKept.count, 45)
        XCTAssertEqual(behindKept.first, "2026-09-17")
        XCTAssertEqual(behindKept.last, "2026-10-31")

        // a list where a day belongs is kept as an empty day, as the web reads it
        let listDay = SaveSystem.migrateSave(jsonObject: ["schemaVersion": 2, "dailySlotsByDate": ["2026-11-20": [1, 2], "2026-11-19": true]], nowEpochMs: noon)
        XCTAssertEqual(listDay.dailySlotsByDate["2026-11-20"], DailySlotLog(fullRewards: 0, tips: 0))
        XCTAssertNil(listDay.dailySlotsByDate["2026-11-19"])

        // the crafted code's days, stored by the old rule: at load the real days stay, and the daily cap holds
        var stored = farFutureAndRealDays(day: day)
        stored["2026-11-21-not-a-day"] = ["fullRewards": 2, "tips": 0]
        let json = try JSONSerialization.data(withJSONObject: ["schemaVersion": 2, "dailySlotsByDate": stored])
        let mem = InMemorySaveStorage(initialValues: [SaveSystem.storageKey: String(decoding: json, as: UTF8.self)])
        let sys = SaveSystem(bus: EventBus(), storage: mem)
        var loaded = sys.load(nowEpochMs: noon)
        XCTAssertEqual(loaded.dailySlotsByDate.count, 45)
        for back in 0...7 { XCTAssertEqual(loaded.dailySlotsByDate[day(-back)], DailySlotLog(fullRewards: 2, tips: 0), day(-back)) }
        let third = HabitBank.completeBrushAlong(save: &loaded, withFlossBonus: true, date: noonDate, calendar: HabitBank.keyCalendar())
        XCTAssertEqual(third.slotType, .tip)
        XCTAssertFalse(third.stampAwarded)
    }

    /// 45 days in the year 9999 and eight real days ending today, each with two full brushes.
    private func farFutureAndRealDays(day: (Int) -> String) -> [String: Any] {
        var daily: [String: Any] = [:]
        for d in 1...31 { daily[String(format: "9999-01-%02d", d)] = ["fullRewards": 0, "tips": 0] }
        for d in 1...14 { daily[String(format: "9999-02-%02d", d)] = ["fullRewards": 0, "tips": 0] }
        for back in 0...7 { daily[day(-back)] = ["fullRewards": 2, "tips": 0] }
        return daily
    }

    // W8: a name is trimmed of exactly the spaces the web trims (String.prototype.trim), so one code
    // gives one name. The same cases are pinned in tests/saveIntegrity.test.ts.
    func testANameIsTrimmedExactlyAsTheWebTrimsIt() {
        func name(_ raw: String) -> String {
            SaveSystem.migrateSave(jsonObject: ["schemaVersion": 2, "playerProfile": ["displayName": raw]], nowEpochMs: t0).playerProfile.displayName
        }
        XCTAssertEqual(name("\u{FEFF}Mia\u{3000}"), "Mia")
        XCTAssertEqual(name("\u{FEFF}"), "Explorer")
        XCTAssertEqual(name("\u{2007}\u{00A0}Mia\u{2028}\t"), "Mia")
        XCTAssertEqual(name("\u{200B}"), "\u{200B}")
        XCTAssertEqual(name("\u{0085}Mia"), "\u{0085}Mia")
        let sys = SaveSystem(storage: InMemorySaveStorage(), nowEpochMs: t0)
        XCTAssertEqual(sys.updateProfile(displayName: "\u{FEFF} Zoë ", nowEpochMs: t0 + 1).displayName, "Zoë")

        // Codes and backup text are trimmed the same way: byte-order marks at either end go,
        // a U+0085 in front is not a space (the web then reads it as a code, not as text).
        let json = #"{"schemaVersion":2,"totalBrushStamps":7}"#
        XCTAssertEqual(try SaveSystem.decodeSaveFromText("\u{FEFF}\u{FEFF}" + json + "\u{FEFF}\n", nowEpochMs: t0).totalBrushStamps, 7)
        XCTAssertThrowsError(try SaveSystem.decodeSaveFromText("\u{0085}" + json, nowEpochMs: t0))
        let code = SaveSystem.encodeSaveToSyncCode(SaveSystem.migrateSave(jsonObject: ["schemaVersion": 2, "totalBrushStamps": 9], nowEpochMs: t0))
        let wrapped = "\u{FEFF}" + code.prefix(12) + "\u{2028}" + code.dropFirst(12) + "\u{3000}"
        XCTAssertEqual(try SaveSystem.decodeSaveFromSyncCode(wrapped, nowEpochMs: t0).totalBrushStamps, 9)
        XCTAssertThrowsError(try SaveSystem.decodeSaveFromSyncCode(code.prefix(12) + "\u{200B}" + code.dropFirst(12), nowEpochMs: t0))
    }

    // W8: a crafted name can no longer make the save's own Sync Code too long to read back, and a
    // save already holding such a name repairs itself at load.
    func testALongNameIsCutOnTheCodePathAndRepairsAtLoad() throws {
        let mark = "\u{0301}"
        let text = #"{"schemaVersion":2,"playerProfile":{"displayName":"e"# + String(repeating: mark, count: 200_000) + #""}}"#
        let fromText = try SaveSystem.decodeSaveFromText(text, nowEpochMs: t0 + 2)
        XCTAssertEqual(fromText.playerProfile.displayName, "Explorer")
        let own = SaveSystem.encodeSaveToSyncCode(fromText)
        XCTAssertLessThan(own.count, 4096)
        XCTAssertEqual(try SaveSystem.decodeSaveFromText(own, nowEpochMs: t0 + 3).playerProfile.displayName, "Explorer")

        func loadName(_ spoiledName: String) throws -> String {
            var spoiled = SaveSystem.createDefaultSave(nowEpochMs: t0)
            spoiled.playerProfile.displayName = spoiledName
            let json = String(decoding: try JSONEncoder().encode(spoiled), as: UTF8.self)
            let sys = SaveSystem(bus: EventBus(), storage: InMemorySaveStorage(initialValues: [SaveSystem.storageKey: json]))
            return sys.load(nowEpochMs: t0 + 10).playerProfile.displayName
        }
        XCTAssertEqual(try loadName("a" + String(repeating: mark, count: 20_000)), "Explorer")
        XCTAssertEqual(try loadName("Mia" + "e" + String(repeating: mark, count: 19_977)), "Mia")
    }
}
