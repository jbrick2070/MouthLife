import Foundation

/// Persisted state for the one-time "Save brushes to Apple Health?" offer and the most recent
/// qualifying brush candidate waiting for catch-up saving.
///
/// The offer flag (`isDue`) stays set while merely presented on screen so an unanswered relaunch
/// asks again once Home is clear. It clears only on an explicit answer, a Settings Health decision,
/// or Erase Save. The catch-up candidate expires at `catchUpSec` (3,600 s) independently of `isDue`.
public struct DeferredHealthOfferState: Codable, Equatable, Sendable {
    /// Device-local retry queue for brushes that have not yet been saved to Health.
    public static let pendingBrushesKey = "mouthlife.health.pendingBrushes"

    public struct Candidate: Codable, Equatable, Sendable {
        public var sec: Double
        public var endedAt: Date
        public var sessionId: String

        public init(sec: Double, endedAt: Date, sessionId: String) {
            self.sec = sec
            self.endedAt = endedAt
            self.sessionId = sessionId
        }
    }

    public static let catchUpSec: TimeInterval = 60 * 60

    public var isDue: Bool
    public var candidate: Candidate?

    public init(isDue: Bool = false, candidate: Candidate? = nil) {
        self.isDue = isDue
        self.candidate = candidate
    }

    /// Records a qualifying finished brush. Returns `true` when the one-time Health question is
    /// now due to be shown.
    @discardableResult
    public mutating func recordOffer(
        sec: Double,
        endedAt: Date,
        sessionId: String,
        healthAvailable: Bool,
        healthLogOn: Bool,
        healthAsked: Bool,
        healthPermissionPending: Bool,
        minimumBrushSec: Double
    ) -> Bool {
        guard healthAvailable, !healthLogOn, sec >= minimumBrushSec else { return false }
        if healthPermissionPending { return false }
        // Keep only the latest eligible candidate (a delayed older Watch record must not replace a newer one).
        if candidate == nil || endedAt >= candidate!.endedAt {
            candidate = Candidate(sec: sec, endedAt: endedAt, sessionId: sessionId)
        }
        guard !healthAsked else { return false }
        isDue = true
        return true
    }

    /// Returns the candidate only while it is strictly inside the 1-hour catch-up window.
    public func activeCandidate(
        now: Date,
        catchUpSec: TimeInterval = DeferredHealthOfferState.catchUpSec
    ) -> Candidate? {
        guard let candidate else { return nil }
        return now.timeIntervalSince(candidate.endedAt) < catchUpSec ? candidate : nil
    }

    /// Drops an expired catch-up candidate without touching `isDue`.
    public mutating func pruneExpiredCandidate(
        now: Date,
        catchUpSec: TimeInterval = DeferredHealthOfferState.catchUpSec
    ) {
        if let candidate, now.timeIntervalSince(candidate.endedAt) >= catchUpSec {
            self.candidate = nil
        }
    }

    /// Checks whether the one-time offer should be presented now. Never clears `isDue` just
    /// because it is presented — only clears it if Health is unavailable, already on, or already answered.
    public mutating func shouldPresent(
        healthAvailable: Bool,
        healthLogOn: Bool,
        healthAsked: Bool,
        canShowNow: Bool
    ) -> Bool {
        if !healthAvailable || healthLogOn || healthAsked {
            isDue = false
            return false
        }
        return isDue && canShowNow
    }

    /// Clears the unanswered offer flag (answer recorded, explicit Health decision, or erase).
    public mutating func clearOffer() {
        isDue = false
    }

    /// Clears the catch-up candidate once the permission request finishes.
    public mutating func clearCandidate() {
        candidate = nil
    }

    /// Clears both the offer flag and any stored candidate (Erase Save).
    public mutating func clearAll() {
        isDue = false
        candidate = nil
    }
}

/// Abstract defaults backend so `SaveEraseRunner` can be tested with refused writes/removals.
public protocol EraseDefaultsBackend: AnyObject {
    func object(forKey key: String) -> Any?
    func data(forKey key: String) -> Data?
    func date(forKey key: String) -> Date?
    func set(_ value: Any?, forKey key: String)
    func removeObject(forKey key: String)
}

public final class UserDefaultsEraseBackend: EraseDefaultsBackend {
    private let defaults: UserDefaults

    public init(_ defaults: UserDefaults = .standard) {
        self.defaults = defaults
    }

    public func object(forKey key: String) -> Any? { defaults.object(forKey: key) }
    public func data(forKey key: String) -> Data? { defaults.data(forKey: key) }
    public func date(forKey key: String) -> Date? { defaults.object(forKey: key) as? Date }
    public func set(_ value: Any?, forKey key: String) { defaults.set(value, forKey: key) }
    public func removeObject(forKey key: String) { defaults.removeObject(forKey: key) }
}

/// Durable intent written before destructive Erase Save steps so retries reuse the original Watch
/// cutoff and run only unfinished operations.
public struct SaveEraseIntent: Codable, Equatable, Sendable {
    public var cutoff: Date
    public var primaryVerified: Bool
    public var copiesRemoved: Bool
    public var keysCleared: Bool
    public var diagnosticsErased: Bool

    public init(
        cutoff: Date,
        primaryVerified: Bool = false,
        copiesRemoved: Bool = false,
        keysCleared: Bool = false,
        diagnosticsErased: Bool = false
    ) {
        self.cutoff = cutoff
        self.primaryVerified = primaryVerified
        self.copiesRemoved = copiesRemoved
        self.keysCleared = keysCleared
        self.diagnosticsErased = diagnosticsErased
    }

    public var isComplete: Bool {
        primaryVerified && copiesRemoved && keysCleared && diagnosticsErased
    }
}

public struct SaveEraseOutcome: Equatable, Sendable {
    public let intent: SaveEraseIntent
    /// Non-nil only when the fresh primary save has been written and verified by readback.
    public let save: MouthLifeSaveV2?
    public let isComplete: Bool
    public let failedSteps: [String]
}

public enum SaveEraseRunner {
    public static func loadIntent(from defaults: EraseDefaultsBackend, intentKey: String) -> SaveEraseIntent? {
        guard let data = defaults.data(forKey: intentKey) else { return nil }
        return try? JSONDecoder().decode(SaveEraseIntent.self, from: data)
    }

    @discardableResult
    private static func persistIntent(_ intent: SaveEraseIntent, to defaults: EraseDefaultsBackend, intentKey: String) -> Bool {
        guard let data = try? JSONEncoder().encode(intent) else { return false }
        defaults.set(data, forKey: intentKey)
        return defaults.data(forKey: intentKey) == data
    }

    /// Executes or retries Erase Save. Reuses the original `cutoff` if an intent is already stored,
    /// performs only unfinished steps, and clears the intent only once every check reads back clean.
    public static func run(
        saveSystem: SaveSystem,
        defaults: EraseDefaultsBackend,
        intentKey: String,
        watchCutoffKey: String,
        erasedKeys deviceKeys: [String],
        now: Date = Date(),
        nowEpochMs: Int64 = CompanionArchSim.currentEpochMs(),
        discardPendingWrites: () -> Void = {},
        eraseDiagnostics: () -> Bool = { true }
    ) -> SaveEraseOutcome {
        var intent = loadIntent(from: defaults, intentKey: intentKey) ?? SaveEraseIntent(cutoff: now)
        var failedSteps: [String] = []

        // 1. A refused intent must not advance the Watch cutoff or erase anything.
        // If only the cutoff fails, a relaunch can still retry with the original date.
        guard persistIntent(intent, to: defaults, intentKey: intentKey) else {
            return SaveEraseOutcome(intent: intent, save: nil, isComplete: false, failedSteps: ["intent"])
        }
        if defaults.date(forKey: watchCutoffKey) != intent.cutoff {
            defaults.set(intent.cutoff, forKey: watchCutoffKey)
        }
        guard defaults.date(forKey: watchCutoffKey) == intent.cutoff else {
            return SaveEraseOutcome(intent: intent, save: nil, isComplete: false, failedSteps: ["cutoff"])
        }
        discardPendingWrites()
        // Clearing the in-memory queue does not prove its persisted copy was removed.
        // Include it in both readbacks so a failed removal keeps the original erase intent.
        let erasedKeys = deviceKeys + [DeferredHealthOfferState.pendingBrushesKey]

        // 2. Remove device-local defaults keys and verify each one reads back nil. A retry looks again:
        // the app may have written one of them since (Home's tips, a brush setting, the Health offer).
        if !intent.keysCleared || erasedKeys.contains(where: { defaults.object(forKey: $0) != nil }) {
            var remainingKeys = false
            for key in erasedKeys {
                if defaults.object(forKey: key) != nil {
                    defaults.removeObject(forKey: key)
                }
                if defaults.object(forKey: key) != nil {
                    remainingKeys = true
                }
            }
            intent.keysCleared = !remainingKeys
            if remainingKeys {
                failedSteps.append("keys")
            }
        }

        // 3. Erase diagnostics diary if not already done.
        if !intent.diagnosticsErased {
            intent.diagnosticsErased = eraseDiagnostics()
            if !intent.diagnosticsErased {
                failedSteps.append("diagnostics")
            }
        }

        // 4. Write & verify fresh save (only if not yet verified), then remove & verify kept copies.
        var freshSave: MouthLifeSaveV2?
        if !intent.primaryVerified || !intent.copiesRemoved {
            let result = saveSystem.eraseAllSavedDataVerified(
                nowEpochMs: nowEpochMs,
                writePrimary: !intent.primaryVerified
            )
            intent.primaryVerified = result.primaryVerified
            intent.copiesRemoved = result.unreadableCopyRemoved && result.v1CopyRemoved
            if result.primaryVerified {
                freshSave = result.save
            } else {
                failedSteps.append("primary")
            }
            if result.primaryVerified && !intent.copiesRemoved {
                failedSteps.append("copies")
            }
        } else {
            freshSave = saveSystem.getSave()
        }

        // 5. Final readback check on cleared keys and original cutoff before retiring the intent.
        let cutoffStillGood = defaults.date(forKey: watchCutoffKey) == intent.cutoff
        if !cutoffStillGood {
            failedSteps.append("cutoff")
        }
        let anyKeyLeft = erasedKeys.contains { defaults.object(forKey: $0) != nil }
        if anyKeyLeft {
            intent.keysCleared = false
            if !failedSteps.contains("keys") { failedSteps.append("keys") }
        }

        if intent.isComplete && cutoffStillGood && !anyKeyLeft {
            defaults.removeObject(forKey: intentKey)
            if defaults.object(forKey: intentKey) != nil {
                failedSteps.append("intentClear")
                return SaveEraseOutcome(intent: intent, save: freshSave, isComplete: false, failedSteps: failedSteps)
            }
            return SaveEraseOutcome(intent: intent, save: freshSave, isComplete: true, failedSteps: [])
        }

        _ = persistIntent(intent, to: defaults, intentKey: intentKey)
        return SaveEraseOutcome(intent: intent, save: freshSave, isComplete: false, failedSteps: failedSteps)
    }
}
