import Foundation

/// Stored in the same device-only save write as the reward. A legacy paid ID may lack an answer.
struct LocalWatchReceipt: Codable, Equatable, Sendable {
    let paidAt: Date
    let ack: WatchBrushAck?
}

/// The iPhone's Watch inbox. Verify both copies of every reservation and final answer before
/// moving on. If neither copy reads, the paid save still holds each exact answer for 30 days.
public struct WatchReceiptStore {
    static let primaryKey = "mouthlife.watch.importLedger"
    static let recoveryKey = "mouthlife.watch.importLedger.recovery"
    private let read: (String) -> Data?
    private let write: (String, Data) -> Void

    public init(defaults: UserDefaults = .standard) {
        self.init(read: { defaults.data(forKey: $0) }, write: { defaults.set($1, forKey: $0) })
    }

    init(read: @escaping (String) -> Data?, write: @escaping (String, Data) -> Void) {
        self.read = read
        self.write = write
    }

    private func persist(_ ledger: WatchImportLedger) -> Bool {
        guard let bytes = try? JSONEncoder().encode(ledger) else { return false }
        // The primary is the last committed version until both writes land.
        for key in [Self.recoveryKey, Self.primaryKey] {
            write(key, bytes)
            guard read(key) == bytes else { return false }
        }
        return true
    }

    /// A duplicate returns its original answer without posting another Health sample, updating
    /// reminders or showing a second completion. Nil asks the Watch to retain this delivery.
    public func receive(
        _ record: WatchBrushRecord, to system: SaveSystem, erasedAt: Date?,
        now: Date = Date(), rinseAllowed: Bool = true
    ) -> (ack: WatchBrushAck, notify: Bool)? {
        let primary = read(Self.primaryKey)
        let recovery = read(Self.recoveryKey)
        func decode(_ data: Data?) -> WatchImportLedger? {
            data.flatMap { try? JSONDecoder().decode(WatchImportLedger.self, from: $0) }
        }
        var ledger = decode(primary) ?? decode(recovery) ?? WatchImportLedger()
        if let known = ledger.ack(for: record.sessionId) {
            guard primary == recovery || persist(ledger) else { return nil }
            return (known, false)
        }
        guard !system.isPersistenceSuspended else { return nil }
        if let erasedAt, (record.brushingEndedAt ?? record.completedAt) <= erasedAt {
            return (WatchBrushAck(sessionId: record.sessionId, ionsAwarded: 0, stampAwarded: false, fullReward: false), false)
        }
        let replay = system.getSave().localWatchReceipts?[record.sessionId]?.ack != nil
            && ledger.pending?[record.sessionId] == nil
        guard let ack = ledger.apply(record, to: system, now: now, rinseAllowed: rinseAllowed, persist: persist) else {
            return nil
        }
        return (ack, !replay)
    }
}
