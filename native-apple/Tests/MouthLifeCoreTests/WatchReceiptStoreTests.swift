import XCTest
@testable import MouthLifeCore

final class WatchReceiptStoreTests: XCTestCase {
    /// Keep only persisted bytes across launches. Stop accepting writes at any point, including
    /// between the two ledger copies or just after the reward and receipt land together.
    private final class Disk: SaveStorageBackend {
        var files: [String: Data] = [:]
        var writesLeft: Int?

        func write(_ key: String, _ data: Data) {
            if let left = writesLeft {
                guard left > 0 else { return }
                writesLeft = left - 1
            }
            files[key] = data
        }

        func readString(forKey key: String) -> String? { files[key].flatMap { String(data: $0, encoding: .utf8) } }
        func writeString(_ value: String, forKey key: String) { write(key, Data(value.utf8)) }
        func removeValue(forKey key: String) { files.removeValue(forKey: key) }

        var store: WatchReceiptStore {
            WatchReceiptStore(read: { self.files[$0] }, write: write)
        }

        func launch(at now: Date) -> SaveSystem {
            let system = SaveSystem(bus: EventBus(), storage: self)
            _ = system.load(nowEpochMs: Int64(now.timeIntervalSince1970 * 1_000))
            return system
        }
    }

    private let start = Date(timeIntervalSince1970: 1_800_000_000)
    private func brush(_ id: String) -> WatchBrushRecord {
        WatchBrushRecord(sessionId: id, brushedSec: 120, floss: .skipped, rinse: .timed,
                         rinseOffered: true, completedAt: start)
    }

    func testRelaunchAtEveryPersistenceBoundaryPaysAndAcknowledgesOnce() throws {
        // Reservation x 2, save, answer x 2.
        for limit in 0...5 {
            let disk = Disk()
            let first = disk.launch(at: start)
            let before = first.getSave()
            disk.writesLeft = limit
            let attempt = disk.store.receive(brush("A"), to: first, erasedAt: nil, now: start)
            XCTAssertEqual(attempt != nil, limit == 5, "after \(limit) writes")
            XCTAssertEqual(first.getSave().totalBrushStamps, before.totalBrushStamps + (limit >= 3 ? 1 : 0))
            disk.writesLeft = nil
            let retry = try XCTUnwrap(disk.store.receive(brush("A"), to: disk.launch(at: start), erasedAt: nil, now: start))
            XCTAssertEqual(retry.ack, WatchBrushAck(sessionId: "A", ionsAwarded: 75, stampAwarded: true, fullReward: true))
            XCTAssertEqual(retry.notify, limit < 5)
            XCTAssertEqual(disk.files[WatchReceiptStore.primaryKey], disk.files[WatchReceiptStore.recoveryKey])
            let persisted = disk.files
            let final = disk.launch(at: start)
            let replay = try XCTUnwrap(disk.store.receive(brush("A"), to: final, erasedAt: nil, now: start))
            XCTAssertFalse(replay.notify)
            XCTAssertEqual(replay.ack, retry.ack)
            XCTAssertEqual(final.getSave().fluorideIons, before.fluorideIons + 75)
            XCTAssertEqual(final.getSave().totalBrushStamps, before.totalBrushStamps + 1)
            XCTAssertEqual(disk.files, persisted)
        }
    }

    func testMalformedPrimaryRecoversLegacyAnswerAndRepairsBothCopies() throws {
        let suite = "MouthLife.WatchReceiptStoreTests." + UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let legacy = Data(#"{"acks":{"A":{"sessionId":"A","ionsAwarded":0,"stampAwarded":false,"fullReward":false}},"order":["A"]}"#.utf8)
        defaults.set(legacy, forKey: WatchReceiptStore.recoveryKey)
        defaults.set(Data("{".utf8), forKey: WatchReceiptStore.primaryKey)
        let system = Disk().launch(at: start)
        let before = system.getSave()
        let restored = try XCTUnwrap(WatchReceiptStore(defaults: defaults).receive(brush("A"), to: system, erasedAt: nil, now: start))
        XCTAssertFalse(restored.notify)
        XCTAssertEqual(restored.ack.ionsAwarded, 0)
        XCTAssertEqual(system.getSave(), before)
        let repaired = try XCTUnwrap(defaults.data(forKey: WatchReceiptStore.primaryKey))
        XCTAssertEqual(defaults.data(forKey: WatchReceiptStore.recoveryKey), repaired)
        XCTAssertEqual(try JSONDecoder().decode(WatchImportLedger.self, from: repaired).ack(for: "A"), restored.ack)
    }

    func testLostLedgerAndFiftyNewerPaymentsCannotChangeTheOriginalAnswer() throws {
        let disk = Disk()
        let paid = try XCTUnwrap(disk.store.receive(brush("A"), to: disk.launch(at: start), erasedAt: nil, now: start))
        XCTAssertEqual(paid.ack.ionsAwarded, 75)
        disk.files[WatchReceiptStore.primaryKey] = Data("broken".utf8)
        disk.files[WatchReceiptStore.recoveryKey] = nil
        for i in 1...50 {
            let now = start.addingTimeInterval(Double(i))
            let received = try XCTUnwrap(disk.store.receive(brush("B\(i)"), to: disk.launch(at: now), erasedAt: nil, now: now))
            XCTAssertTrue(received.notify)
        }
        let later = start.addingTimeInterval(WatchSession.outboxMaxAge)
        let system = disk.launch(at: later)
        let before = system.getSave()
        XCTAssertFalse(try XCTUnwrap(before.localPaidWatchSessions).contains("A"))
        let replay = try XCTUnwrap(disk.store.receive(brush("A"), to: system, erasedAt: nil, now: later, rinseAllowed: false))
        XCTAssertEqual(replay.ack, paid.ack)
        XCTAssertFalse(replay.notify)
        XCTAssertEqual(system.getSave(), before)
        XCTAssertEqual(disk.files[WatchReceiptStore.primaryKey], disk.files[WatchReceiptStore.recoveryKey])

        // Even a fully capped, zero-ion result is final after both copies disappear.
        disk.files[WatchReceiptStore.primaryKey] = nil
        disk.files[WatchReceiptStore.recoveryKey] = nil
        let zero = try XCTUnwrap(disk.store.receive(brush("B50"), to: system, erasedAt: nil, now: later))
        XCTAssertFalse(zero.notify)
        XCTAssertEqual(zero.ack.ionsAwarded, 0)
        XCTAssertEqual(system.getSave(), before)
        XCTAssertNotNil(disk.store.receive(brush("C"), to: system, erasedAt: nil, now: later.addingTimeInterval(1)))
        XCTAssertNil(system.getSave().localWatchReceipts?["A"])
        XCTAssertNotNil(system.getSave().localWatchReceipts?["B50"])
    }

    func testDamagedCopiesRespectEraseCutoffWithoutBlockingNewDeliveries() throws {
        let disk = Disk()
        let system = disk.launch(at: start)
        let before = system.getSave()
        disk.files[WatchReceiptStore.primaryKey] = Data("broken".utf8)
        disk.files[WatchReceiptStore.recoveryKey] = Data("[]".utf8)
        let cutoff = start.addingTimeInterval(-10)
        var old = brush("old")
        old.brushingEndedAt = cutoff
        let retired = try XCTUnwrap(disk.store.receive(old, to: system, erasedAt: cutoff, now: start))
        XCTAssertEqual(retired.ack.ionsAwarded, 0)
        XCTAssertFalse(retired.notify)
        XCTAssertEqual(system.getSave(), before)
        let next = try XCTUnwrap(disk.store.receive(brush("new"), to: system, erasedAt: cutoff, now: start))
        XCTAssertEqual(next.ack.ionsAwarded, 75)
        XCTAssertTrue(next.notify)
    }
}
