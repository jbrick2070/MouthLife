import Foundation
#if os(iOS) && canImport(HealthKit)
import HealthKit
import MouthLifeCore
#endif

/// Saves each brush to Apple Health as a Toothbrushing entry, once a grown-up turns it on (in
/// Settings, on the first-brush card, or from the brush screen's heart). MouthLife only
/// writes, and only toothbrushing: it never reads anything from Health. Health keeps the
/// entries on the device (and in the owner's iCloud, if they chose that).
@MainActor
enum HealthBrushLog {
    /// A brush shorter than this was a mistaken start, not a brush, so Health never gets it.
    static let minimumBrushSec: Double = 10

    /// Health is on iPhone and iPad (iPadOS 17), not on the Mac.
    static var isAvailable: Bool {
        #if os(iOS) && canImport(HealthKit)
        return HKHealthStore.isHealthDataAvailable()
        #else
        return false
        #endif
    }

    #if os(iOS) && canImport(HealthKit)
    private static let store = HKHealthStore()
    private static var brushType: HKCategoryType { HKCategoryType(.toothbrushingEvent) }
    private static let pendingKey = DeferredHealthOfferState.pendingBrushesKey
    private static let pendingLimit = 32
    private struct PendingBrush: Codable, Equatable {
        let sessionId: String
        let duration: Double
        let end: Date
    }
    private static var pending: [PendingBrush] = {
        guard let data = UserDefaults.standard.data(forKey: pendingKey) else { return [] }
        return (try? JSONDecoder().decode([PendingBrush].self, from: data)) ?? []
    }()
    private static var flushing = false

    /// Whether Health currently lets MouthLife save toothbrushing (the owner can change it in the
    /// Health app at any time).
    static var isAllowed: Bool {
        isAvailable && store.authorizationStatus(for: brushType) == .sharingAuthorized
    }

    /// Whether Health was already asked and said no: Apple's sheet will not show again, so only the
    /// owner can turn it on, in Settings.
    static var isDenied: Bool {
        isAvailable && store.authorizationStatus(for: brushType) == .sharingDenied
    }
    #else
    static var isAllowed: Bool { false }
    static var isDenied: Bool { false }
    #endif

    /// Shows Apple's Health sheet the first time; after that the system remembers the answer and
    /// this just reports it. Nil means the request failed before obtaining a decision.
    static func requestPermission() async -> Bool? {
        #if os(iOS) && canImport(HealthKit)
        guard isAvailable else { return false }
        do {
            try await store.requestAuthorization(toShare: [brushType], read: [])
        } catch {
            crumb("Health authorization request did not complete")
        }
        if isAllowed { return true }
        return isDenied ? false : nil
        #else
        return false
        #endif
    }

    /// Saves one brush: `brushedSec` of brushing that ended at `endedAt`. `sessionId` makes a
    /// resend (a watch brush arriving twice) replace the entry instead of adding a second one.
    static func save(brushedSec: Double, endedAt: Date, sessionId: String, awaitingPermission: Bool = false) {
        #if os(iOS) && canImport(HealthKit)
        guard brushedSec.isFinite, brushedSec >= minimumBrushSec, awaitingPermission || isAllowed else { return }
        if !pending.contains(where: { $0.sessionId == sessionId }) {
            pending.append(PendingBrush(sessionId: sessionId, duration: brushedSec, end: min(endedAt, Date())))
            if pending.count > pendingLimit { pending.removeFirst(pending.count - pendingLimit) }
            persistPending()
        }
        if !awaitingPermission { retryPendingWrites() }
        #endif
    }

    static func retryPendingWrites() {
        #if os(iOS) && canImport(HealthKit)
        guard isAllowed, !pending.isEmpty, !flushing else { return }
        flushing = true
        Task { @MainActor in
            defer { flushing = false }
            var attempted = Set<String>()
            while isAllowed, let brush = pending.first(where: { !attempted.contains($0.sessionId) }) {
                attempted.insert(brush.sessionId)
                let sample = HKCategorySample(
                    type: brushType,
                    value: HKCategoryValue.notApplicable.rawValue,
                    start: brush.end.addingTimeInterval(-brush.duration),
                    end: brush.end,
                    metadata: [
                        HKMetadataKeySyncIdentifier: "mouthlife.brush.\(brush.sessionId)",
                        HKMetadataKeySyncVersion: 1,
                    ]
                )
                do {
                    try await store.save(sample)
                    pending.removeAll { $0 == brush }
                    persistPending()
                } catch {
                    crumb("Health brush write failed; queued for retry")
                }
            }
        }
        #endif
    }

    static func discardPendingWrites() {
        #if os(iOS) && canImport(HealthKit)
        pending.removeAll()
        persistPending()
        #endif
    }

    #if os(iOS) && canImport(HealthKit)
    private static func persistPending() {
        if pending.isEmpty {
            UserDefaults.standard.removeObject(forKey: pendingKey)
        } else if let data = try? JSONEncoder().encode(pending) {
            UserDefaults.standard.set(data, forKey: pendingKey)
        }
    }
    #endif
}
