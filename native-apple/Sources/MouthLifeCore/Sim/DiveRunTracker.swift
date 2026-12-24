import Foundation

/// Tracks the identity, beacon debits, and single-shot completion of each Arcade / Pulp Rescue Dive.
///
/// Each launch receives a unique `runToken`, the current `saveGeneration`, and the session's
/// immutable `overdriveActive` flag captured at launch time. Routine save revisions (such as a Watch
/// brush paying out mid-Dive) do not bump `saveGeneration`; only Erase Save or full save replacement
/// calls `invalidateGeneration()`.
public struct DiveRunTracker: Sendable {
    public struct RunIdentity: Equatable, Hashable, Sendable {
        public let runToken: UInt64
        public let saveGeneration: UInt64
        public let mode: ActivePlayMode
        public let worldId: String
        public let overdriveActive: Bool

        public init(
            runToken: UInt64,
            saveGeneration: UInt64,
            mode: ActivePlayMode,
            worldId: String,
            overdriveActive: Bool
        ) {
            self.runToken = runToken
            self.saveGeneration = saveGeneration
            self.mode = mode
            self.worldId = worldId
            self.overdriveActive = overdriveActive
        }
    }

    public struct BeaconKey: Equatable, Hashable, Sendable {
        public let runToken: UInt64
        public let beaconIndex: Int
    }

    public enum BeaconOutcome: Equatable, Sendable {
        case debited
        case noneAvailable
        case duplicate
        case staleGeneration
        case ignored
        case writeFailed
    }

    public enum CompletionOutcome: Equatable, Sendable {
        case recorded(MissionCompletionSaveOutcome)
        case duplicate
        case staleGeneration
    }

    public private(set) var currentGeneration: UInt64 = 1
    public private(set) var activeRun: RunIdentity?
    private var nextRunToken: UInt64 = 1
    private var debitedBeacons: Set<BeaconKey> = []
    private var pendingBeaconRetries: Set<BeaconKey> = []
    private var completedRuns: Set<UInt64> = []

    public init() {}

    @discardableResult
    public mutating func beginRun(
        mode: ActivePlayMode,
        worldId: String,
        overdriveActive: Bool
    ) -> RunIdentity {
        let token = nextRunToken
        nextRunToken &+= 1
        let identity = RunIdentity(
            runToken: token,
            saveGeneration: currentGeneration,
            mode: mode,
            worldId: worldId,
            overdriveActive: mode == .arcade && overdriveActive
        )
        activeRun = identity
        return identity
    }

    public mutating func clearActiveRun() {
        activeRun = nil
    }

    /// Invalidates all runs from prior generations (Erase Save or full save replacement).
    public mutating func invalidateGeneration() {
        currentGeneration &+= 1
        activeRun = nil
        debitedBeacons.removeAll()
        pendingBeaconRetries.removeAll()
        completedRuns.removeAll()
    }

    public func isCurrentGeneration(_ run: RunIdentity) -> Bool {
        run.saveGeneration == currentGeneration
    }

    @discardableResult
    public mutating func handleBeaconCollected(
        run: RunIdentity,
        beaconIndex: Int,
        saveSystem: SaveSystem,
        nowEpochMs: Int64 = CompanionArchSim.currentEpochMs()
    ) -> BeaconOutcome {
        guard isCurrentGeneration(run) else { return .staleGeneration }
        guard run.mode == .arcade else { return .ignored }
        let key = BeaconKey(runToken: run.runToken, beaconIndex: beaconIndex)
        guard !debitedBeacons.contains(key) else { return .duplicate }
        guard saveSystem.getSave().pendingSupplyBeacons > 0 else {
            pendingBeaconRetries.remove(key)
            debitedBeacons.insert(key)
            return .noneAvailable
        }
        if saveSystem.consumeSingleSupplyBeacon(nowEpochMs: nowEpochMs) {
            pendingBeaconRetries.remove(key)
            debitedBeacons.insert(key)
            return .debited
        } else {
            pendingBeaconRetries.insert(key)
            return .writeFailed
        }
    }

    /// Retries any previously refused beacon debits for the current generation without replaying pickups.
    @discardableResult
    public mutating func retryPendingBeacons(
        saveSystem: SaveSystem,
        nowEpochMs: Int64 = CompanionArchSim.currentEpochMs()
    ) -> Int {
        guard !pendingBeaconRetries.isEmpty else { return 0 }
        let keys = Array(pendingBeaconRetries)
        var succeeded = 0
        for key in keys {
            guard !debitedBeacons.contains(key) else {
                pendingBeaconRetries.remove(key)
                continue
            }
            guard saveSystem.getSave().pendingSupplyBeacons > 0 else {
                pendingBeaconRetries.remove(key)
                debitedBeacons.insert(key)
                continue
            }
            if saveSystem.consumeSingleSupplyBeacon(nowEpochMs: nowEpochMs) {
                pendingBeaconRetries.remove(key)
                debitedBeacons.insert(key)
                succeeded += 1
            }
        }
        return succeeded
    }

    public mutating func handleMissionComplete(
        run: RunIdentity,
        won: Bool,
        breakdown: ScoreBreakdown,
        historyNoteIds: [String]? = nil,
        saveSystem: SaveSystem,
        nowEpochMs: Int64 = CompanionArchSim.currentEpochMs()
    ) -> CompletionOutcome {
        guard isCurrentGeneration(run) else { return .staleGeneration }
        guard !completedRuns.contains(run.runToken) else { return .duplicate }
        let outcome = saveSystem.recordMissionCompletion(
            mode: run.mode,
            worldId: run.worldId,
            won: won,
            breakdown: breakdown,
            historyNoteIds: historyNoteIds,
            overdriveActive: run.overdriveActive,
            nowEpochMs: nowEpochMs
        )
        completedRuns.insert(run.runToken)
        return .recorded(outcome)
    }
}
