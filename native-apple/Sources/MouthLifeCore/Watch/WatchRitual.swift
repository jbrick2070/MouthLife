import Foundation

// The Apple Watch brushing ritual as a pure state machine: brush 2:00, floss 0:45, then the
// fluoride rinse when a grown-up has turned it on (on the iPhone). Floss and rinse each wait for a
// Start tap (time to put the brush down; the floss or mouthwash may not be at hand), as on the phone. The watch app feeds it time
// from a monotonic clock and turns its cues into taps on the wrist; the iPhone turns the finished
// record into the reward, with the same fair rules as a brush on the phone (HabitBank).
//
// Design choices (from the design pass with Codex Astra 6.2 and Gemini Hydrogen / Neon):
// - Two times: the timeline position (what BrushPhaseState shows) and the seconds actually brushed.
//   Tapping ahead jumps the timeline but never adds brushing time, so only a real 2:00 is "full".
// - A late or lumpy clock tick never plays a backlog of taps: at most one cue per tick, the newest.
// - The 3-2-1 taps lead only into quadrant and stage changes; surface changes are a single click.

public enum WatchRitualStage: String, Codable, Sendable, CaseIterable {
    case brushing, floss, rinse, done

    /// The phone's stage for the same moment (the shared timeline and copy use it).
    public var pacerStage: PacerStage {
        switch self {
        case .brushing: return .brushing
        case .floss: return .flossBonus
        case .rinse, .done: return .mouthwashBonus
        }
    }
}

/// How a stage ended: ran its full time, a "Done" tap, a "Skip" tap, or it was never offered.
public enum WatchStageOutcome: String, Codable, Sendable {
    case timed, markedDone, skipped, notOffered, pending

    /// Floss and rinse earn their bonus when finished, by time or by "Done" (as on the phone).
    public var earnsBonus: Bool { self == .timed || self == .markedDone }
}

/// What the wrist should feel (and the screen may mark) right now.
public enum WatchCue: Equatable, Sendable {
    /// A stage ended and the next one (floss or rinse) waits for its Start tap.
    case awaitStart(WatchRitualStage)
    case stageStart(WatchRitualStage)
    case surface
    case quadrant
    case countdown(Int)
    case flossHalfway
    case rinseStep
    case done(fullBrush: Bool)
    case pause
    case resume
}

public struct WatchRitual: Codable, Equatable, Sendable {
    public static let brushSec = GameConfig.brushAlongTotalSec
    public static let flossSec = GameConfig.brushAlongFlossBonusSec

    public var sessionId: UUID
    public var startedAt: Date
    public private(set) var stage: WatchRitualStage
    /// Seconds into the current stage.
    public private(set) var stageElapsed: Double
    /// Seconds actually spent brushing (never more than 2:00; jumps add nothing).
    public private(set) var brushedSec: Double
    public private(set) var fullBrush: Bool
    public private(set) var flossOutcome: WatchStageOutcome
    public private(set) var rinseOutcome: WatchStageOutcome
    /// The grown-up's rinse setting from the iPhone, fixed for this ritual when it starts.
    public let includeRinse: Bool
    public let rinseSec: Double
    public private(set) var paused: Bool
    public private(set) var completedAt: Date?
    /// Set while `stage` (floss or rinse) waits for its Start tap: when that wait began. Optional,
    /// so a checkpoint saved before this existed still reads.
    public private(set) var waitingSince: Date?
    /// When the last stage that ran ended: a ritual finished from a Start card ended then.
    public private(set) var stageEndedAt: Date?
    /// When the brushing itself ended (the 2:00 ran out, "Floss" was tapped twice, or End): Apple
    /// Health's entry ends here, not when floss and rinse finished (agy review BUG-03, 29 November).
    /// Optional, so a checkpoint saved before this existed still reads.
    public private(set) var brushingEndedAt: Date?
    /// When the ritual was paused, while it is: a stage ended from a pause (End, Done, Skip or
    /// "Floss") ended at the pause, not at the later tap. Optional, so an older checkpoint still reads.
    public private(set) var pausedAt: Date?
    private var pausedStageEnd: Date? { paused ? pausedAt : nil }

    // `pausedAt` keeps the saved name it had at first, so a checkpoint from build 9 still reads
    private enum CodingKeys: String, CodingKey {
        case sessionId, startedAt, stage, stageElapsed, brushedSec, fullBrush, flossOutcome, rinseOutcome
        case includeRinse, rinseSec, paused, completedAt, waitingSince, stageEndedAt, brushingEndedAt
        case pausedAt = "brushPausedAt"
    }

    /// Whether floss or rinse is waiting for its Start tap (nothing runs meanwhile).
    public var awaitingStart: Bool { waitingSince != nil }

    public init(sessionId: UUID = UUID(), startedAt: Date = Date(), includeRinse: Bool, rinseSec: Double = GameConfig.brushAlongMouthwashBonusSec) {
        self.sessionId = sessionId
        self.startedAt = startedAt
        self.stage = .brushing
        self.stageElapsed = 0
        self.brushedSec = 0
        self.fullBrush = false
        self.flossOutcome = .pending
        self.rinseOutcome = includeRinse ? .pending : .notOffered
        self.includeRinse = includeRinse
        self.rinseSec = max(6, rinseSec)
        self.paused = false
        self.completedAt = nil
    }

    /// How long the current stage lasts.
    public var stageLength: Double {
        switch stage {
        case .brushing: return Self.brushSec
        case .floss: return Self.flossSec
        case .rinse: return rinseSec
        case .done: return 0
        }
    }

    public var remainingSec: Double { max(0, stageLength - stageElapsed) }

    /// The big 3-2-1 on the watch face: shown only before the moves the wrist taps 3-2-1 for (each
    /// new quarter, including the roll into floss, the floss halfway and end, and the rinse end),
    /// and never while paused. Surface changes get their own tap and no countdown.
    public var countdownDigit: Int? {
        guard !paused, !awaitingStart else { return nil }
        let next: Double
        switch stage {
        case .brushing:
            let quarter = Self.brushSec / 4
            next = min(Self.brushSec, (floor(stageElapsed / quarter) + 1) * quarter)
        case .floss:
            next = stageElapsed < Self.flossSec / 2 ? Self.flossSec / 2 : Self.flossSec
        case .rinse:
            next = rinseSec
        case .done:
            return nil
        }
        let left = next - stageElapsed
        guard left <= 3, left > 0.05 else { return nil }
        return max(1, min(3, Int(left.rounded(.up))))
    }

    /// Position on the shared timeline (what BrushPhaseState.evaluate expects).
    public var timelineSec: Double {
        switch stage {
        case .brushing: return stageElapsed
        case .floss: return Self.brushSec + stageElapsed
        case .rinse, .done: return Self.brushSec + Self.flossSec + stageElapsed
        }
    }

    /// The shared timeline snapshot: quadrant, surface, the 3-2-1 pips, floss half, rinse steps.
    public var phase: BrushPhaseState {
        BrushPhaseState.evaluate(elapsedSec: timelineSec, stage: stage.pacerStage, mouthwashDurationSec: rinseSec)
    }

    // MARK: - Time

    /// Where this ritual will be `seconds` from now if nothing else happens (a paused one stays put;
    /// at most 90 s ahead). The watch face draws from this: with the wrist down, watchOS renders the
    /// coming seconds ahead of time, so each frame must show its own moment, not the moment the
    /// screen dimmed.
    public func projected(by seconds: Double) -> WatchRitual {
        guard seconds > 0, seconds.isFinite else { return self }
        var copy = self
        _ = copy.advance(by: min(seconds, 90))
        return copy
    }

    /// Moves the ritual on by `dt` seconds of real time and returns at most one cue: the newest.
    public mutating func advance(by dt: Double, now: Date = Date()) -> WatchCue? {
        guard stage != .done, !paused, dt.isFinite, dt > 0 else { return nil }
        if let since = waitingSince {
            // A Start card left up too long finishes the brush with what was done, so a brush
            // walked away from is still saved (on the wall clock: the watch may sleep meanwhile).
            return now.timeIntervalSince(since) >= GameConfig.brushAlongStageWaitSec ? end(now: now) : nil
        }
        var remaining = dt
        var last: WatchCue?
        // A tick can cross a stage end; the next stage then waits for its Start (bounded loop).
        for _ in 0..<4 where remaining > 0 && stage != .done && !awaitingStart {
            let before = stageElapsed
            let step = min(remaining, stageLength - stageElapsed)
            stageElapsed += step
            remaining -= step
            if stage == .brushing { brushedSec = min(Self.brushSec, brushedSec + step) }
            if let cue = crossing(from: before, to: stageElapsed) { last = cue }
            if stageElapsed >= stageLength - 1e-9 {
                // the stage ended part-way through this tick
                last = finishStage(.timed, now: now.addingTimeInterval(-remaining))
            }
        }
        return last
    }

    /// Re-checks a Start card against the wall clock (the watch app coming back, or a checkpoint
    /// read on launch): one left up too long finishes the brush.
    public mutating func expireWaitIfStale(now: Date = Date()) -> WatchCue? {
        guard let since = waitingSince, stage != .done,
              now.timeIntervalSince(since) >= GameConfig.brushAlongStageWaitSec else { return nil }
        return end(now: now)
    }

    /// The cue for a move within the current stage from `a` to `b` seconds (the newest crossed).
    private func crossing(from a: Double, to b: Double) -> WatchCue? {
        var cue: WatchCue?
        func crossed(_ x: Double) -> Bool { a < x && b >= x }
        switch stage {
        case .brushing:
            for k in 1...11 {
                let at = Double(k) * 10
                if crossed(at) { cue = k % 3 == 0 ? .quadrant : .surface }
            }
            for boundary in [30.0, 60, 90, 120] {
                for n in [3, 2, 1] where crossed(boundary - Double(n)) { cue = .countdown(n) }
            }
            // a quadrant or surface change outranks a countdown crossed in the same tick
            for k in 1...11 where crossed(Double(k) * 10) { cue = k % 3 == 0 ? .quadrant : .surface }
        case .floss:
            let half = Self.flossSec / 2
            for boundary in [half, Self.flossSec] {
                for n in [3, 2, 1] where crossed(boundary - Double(n)) { cue = .countdown(n) }
            }
            if crossed(half) { cue = .flossHalfway }
        case .rinse:
            for n in [3, 2, 1] where crossed(rinseSec - Double(n)) { cue = .countdown(n) }
            for k in 1...2 where crossed(rinseSec * Double(k) / 3) { cue = .rinseStep }
        case .done:
            break
        }
        return cue
    }

    // MARK: - Taps

    /// "Done": floss marked done → rinse or done, rinse marked done → done. Brushing is not "Done"
    /// tapped ahead; the only early way into floss is the deliberate two-tap `skipToFloss`.
    public mutating func next(now: Date = Date()) -> WatchCue? {
        guard stage == .floss || stage == .rinse, !awaitingStart else { return nil }
        return finishStage(.markedDone, now: now)
    }

    /// "Floss" under "…" while brushing (tapped twice): brushing ends now and floss starts at once,
    /// the tap being its start. Brushing stopped early is not a full brush. Phone twin:
    /// `AppCoordinator.skipToFlossNow`.
    public mutating func skipToFloss(now: Date = Date()) -> WatchCue? {
        guard stage == .brushing else { return nil }
        latchBrush(now: now)
        stageEndedAt = now
        stage = .floss
        stageElapsed = 0
        paused = false
        waitingSince = nil
        return .stageStart(.floss)
    }

    /// "Start" on a Start card: floss or rinse begins now, from 0.
    public mutating func start() -> WatchCue? {
        guard awaitingStart, stage == .floss || stage == .rinse else { return nil }
        waitingSince = nil
        stageElapsed = 0
        paused = false
        return .stageStart(stage)
    }

    /// "Skip": floss or rinse left out (no bonus for it). Brushing can only be ended, not skipped.
    public mutating func skip(now: Date = Date()) -> WatchCue? {
        guard stage == .floss || stage == .rinse else { return nil }
        return finishStage(.skipped, now: now)
    }

    /// Whether "End" now would keep nothing: brushing has not yet reached
    /// `BrushCheckpoint.minBrushedSec` (a start by mistake). The watch then drops the ritual instead
    /// of ending it, as the phone's Home does; from that point End keeps a "good try". Only End:
    /// an interruption keeps its checkpoint and offers Resume, and "Floss" is kept at any time.
    public var endKeepsNothing: Bool {
        stage == .brushing && !BrushCheckpoint.isWorthKeeping(brushedSec: brushedSec)
    }

    /// "End": stop here; whatever is finished counts, the rest is skipped.
    public mutating func end(now: Date = Date()) -> WatchCue? {
        guard stage != .done else { return nil }
        if stage == .brushing { latchBrush(now: now) }
        if flossOutcome == .pending { flossOutcome = .skipped }
        if rinseOutcome == .pending { rinseOutcome = .skipped }
        return complete(now: now)
    }

    public mutating func setPaused(_ on: Bool, now: Date = Date()) -> WatchCue? {
        // nothing runs on a Start card, so there is nothing to pause
        guard stage != .done, paused != on, !awaitingStart else { return nil }
        paused = on
        pausedAt = on ? now : nil
        return on ? .pause : .resume
    }

    private mutating func latchBrush(now: Date) {
        fullBrush = brushedSec >= Self.brushSec - GameConfig.brushAlongFullBrushGraceSec
        // paused mid-brush: the brushing ended at the pause (Codex and Antigravity, 29 November)
        if brushingEndedAt == nil { brushingEndedAt = pausedStageEnd ?? now }
    }

    /// Moves on: floss and rinse wait for their Start tap ("Done" or "Skip" tapped while paused
    /// also lands on the Start card, never on a frozen stage).
    private mutating func finishStage(_ how: WatchStageOutcome, now: Date) -> WatchCue? {
        switch stage {
        case .brushing:
            latchBrush(now: now)
            return awaitStart(.floss, now: now)
        case .floss:
            flossOutcome = how
            if includeRinse {
                return awaitStart(.rinse, now: now)
            }
            return complete(now: now)
        case .rinse:
            rinseOutcome = how
            return complete(now: now)
        case .done:
            return nil
        }
    }

    /// The next stage's Start card. The stage that just ended is remembered (a brush finished from
    /// the card ended then); skipping floss from its card keeps that time for the rinse's card.
    private mutating func awaitStart(_ next: WatchRitualStage, now: Date) -> WatchCue {
        if !awaitingStart { stageEndedAt = pausedStageEnd ?? now }
        stage = next
        stageElapsed = 0
        paused = false
        waitingSince = now
        return .awaitStart(next)
    }

    private mutating func complete(now: Date) -> WatchCue {
        // finished from a Start card: the brush ended when the last stage stopped, not at the tap;
        // ended from a pause (End or Done, perhaps long after): at the pause
        let endedAt: Date
        if awaitingStart {
            endedAt = stageEndedAt ?? now
        } else if stage == .brushing {
            endedAt = brushingEndedAt ?? now
        } else {
            endedAt = pausedStageEnd ?? now
        }
        stage = .done
        stageElapsed = 0
        paused = false
        waitingSince = nil
        completedAt = endedAt
        return .done(fullBrush: fullBrush)
    }

    /// The finished ritual as the record the iPhone turns into a reward (nil until done).
    public var record: WatchBrushRecord? {
        guard stage == .done, let completedAt else { return nil }
        return WatchBrushRecord(
            sessionId: sessionId.uuidString,
            brushedSec: brushedSec,
            floss: flossOutcome,
            rinse: rinseOutcome,
            rinseOffered: includeRinse,
            completedAt: completedAt,
            brushingEndedAt: brushingEndedAt
        )
    }
}

/// What the watch sends the iPhone when a ritual finishes: facts only, no reward. The phone works
/// out the reward with HabitBank so the daily caps and the rinse rule hold for every brush.
public struct WatchBrushRecord: Codable, Equatable, Sendable {
    public static let currentVersion = 1

    public var version: Int
    public var sessionId: String
    public var brushedSec: Double
    public var floss: WatchStageOutcome
    public var rinse: WatchStageOutcome
    public var rinseOffered: Bool
    public var completedAt: Date
    /// When the brushing itself ended (for Apple Health); nil from a watch made before this existed,
    /// where the phone falls back to `completedAt`. Sent as an optional key, so `version` stays 1.
    public var brushingEndedAt: Date?

    public init(sessionId: String, brushedSec: Double, floss: WatchStageOutcome, rinse: WatchStageOutcome, rinseOffered: Bool, completedAt: Date, brushingEndedAt: Date? = nil) {
        self.version = Self.currentVersion
        self.sessionId = sessionId
        self.brushedSec = brushedSec
        self.floss = floss
        self.rinse = rinse
        self.rinseOffered = rinseOffered
        self.completedAt = completedAt
        self.brushingEndedAt = brushingEndedAt
    }

    /// The same inputs a phone brush gives HabitBank.
    public var rewardInputs: (withFloss: Bool, withRinse: Bool, fullBrush: Bool, rinseStepOff: Bool) {
        let full = brushedSec >= GameConfig.brushAlongTotalSec - GameConfig.brushAlongFullBrushGraceSec
        return (floss.earnsBonus, rinseOffered && rinse.earnsBonus, full, !rinseOffered)
    }

    /// As a WatchConnectivity user-info dictionary (property-list types only) and back.
    public var dictionary: [String: Any] {
        var d: [String: Any] = [
            "kind": "brush", "v": version, "id": sessionId, "brushed": brushedSec,
            "floss": floss.rawValue, "rinse": rinse.rawValue, "rinseOffered": rinseOffered,
            "at": completedAt.timeIntervalSince1970,
        ]
        if let brushingEndedAt { d["brushAt"] = brushingEndedAt.timeIntervalSince1970 }
        return d
    }

    public init?(dictionary d: [String: Any]) {
        guard d["kind"] as? String == "brush",
              let v = d["v"] as? Int, v >= 1,
              let id = d["id"] as? String, !id.isEmpty, id.count <= 64,
              let brushed = (d["brushed"] as? NSNumber)?.doubleValue, brushed.isFinite,
              let floss = (d["floss"] as? String).flatMap(WatchStageOutcome.init(rawValue:)),
              let rinse = (d["rinse"] as? String).flatMap(WatchStageOutcome.init(rawValue:)),
              let offered = d["rinseOffered"] as? Bool,
              let at = (d["at"] as? NSNumber)?.doubleValue, at.isFinite
        else { return nil }
        self.version = v
        self.sessionId = id
        self.brushedSec = min(max(0, brushed), GameConfig.brushAlongTotalSec)
        self.floss = floss
        self.rinse = rinse
        self.rinseOffered = offered
        self.completedAt = Date(timeIntervalSince1970: at)
        // a time after the ritual ended, or not a number, is ignored (Health then uses `completedAt`)
        if let brushAt = (d["brushAt"] as? NSNumber)?.doubleValue, brushAt.isFinite, brushAt <= at {
            self.brushingEndedAt = Date(timeIntervalSince1970: brushAt)
        } else {
            self.brushingEndedAt = nil
        }
    }
}

/// The iPhone's answer to a record: what it earned (shown on the watch's Done screen).
public struct WatchBrushAck: Codable, Equatable, Sendable {
    public var sessionId: String
    public var ionsAwarded: Int
    public var stampAwarded: Bool
    public var fullReward: Bool

    public init(sessionId: String, ionsAwarded: Int, stampAwarded: Bool, fullReward: Bool) {
        self.sessionId = sessionId
        self.ionsAwarded = ionsAwarded
        self.stampAwarded = stampAwarded
        self.fullReward = fullReward
    }

    init(sessionId: String, outcome: PacerRewardOutcome) {
        self.init(sessionId: sessionId, ionsAwarded: outcome.ionsAwarded, stampAwarded: outcome.stampAwarded,
                  fullReward: outcome.slotType == .full)
    }

    public var dictionary: [String: Any] {
        ["kind": "ack", "id": sessionId, "ions": ionsAwarded, "stamp": stampAwarded, "full": fullReward]
    }

    public init?(dictionary d: [String: Any]) {
        guard d["kind"] as? String == "ack", let id = d["id"] as? String,
              let ions = (d["ions"] as? NSNumber)?.intValue
        else { return nil }
        self.init(sessionId: id, ionsAwarded: ions, stampAwarded: d["stamp"] as? Bool ?? false, fullReward: d["full"] as? Bool ?? false)
    }
}

/// What the iPhone tells the watch: the grown-up's rinse setting and the family's choices.
public struct WatchPhoneSettings: Codable, Equatable, Sendable {
    public var includeRinse: Bool
    public var rinseSec: Double
    public var language: CoachLanguage?
    public var revision: Double
    /// The phone's voice-coach switch (nil from a phone made before this existed: on).
    public var voiceCoach: Bool?

    public init(includeRinse: Bool = true, rinseSec: Double = GameConfig.brushAlongMouthwashBonusSec, language: CoachLanguage? = nil, revision: Double = 0, voiceCoach: Bool? = nil) {
        self.includeRinse = includeRinse
        self.rinseSec = rinseSec
        self.language = language
        self.revision = revision
        self.voiceCoach = voiceCoach
    }

    public var dictionary: [String: Any] {
        var d: [String: Any] = ["kind": "settings", "rinse": includeRinse, "rinseSec": rinseSec, "rev": revision]
        if let language { d["lang"] = language.rawValue }
        if let voiceCoach { d["voice"] = voiceCoach }
        return d
    }

    /// The next settings revision the iPhone sends: always above the last one it sent, so a grown-up
    /// turning rinse off still reaches the watch after the clock is set back (M05). Starts from the
    /// clock time so it also stays above revisions earlier builds sent as timestamps.
    public static func nextRevision(after last: Double, now: Date = Date()) -> Double {
        let lastSent = last.isFinite ? last : 0
        return max(lastSent + 1, now.timeIntervalSince1970.rounded(.down))
    }

    public init?(dictionary d: [String: Any]) {
        guard d["kind"] as? String == "settings", let rinse = d["rinse"] as? Bool else { return nil }
        self.includeRinse = rinse
        self.rinseSec = (d["rinseSec"] as? NSNumber)?.doubleValue ?? GameConfig.brushAlongMouthwashBonusSec
        self.language = (d["lang"] as? String).flatMap(CoachLanguage.init(rawValue:))
        self.revision = (d["rev"] as? NSNumber)?.doubleValue ?? 0
        self.voiceCoach = d["voice"] as? Bool
    }
}

/// The iPhone side of the sync: applies each watch record exactly once (a lost answer or a resend
/// returns the stored result without paying again) and remembers recent session ids.
public struct WatchImportLedger: Codable, Equatable, Sendable {
    public static let keep = 200
    public private(set) var acks: [String: WatchBrushAck] = [:]
    public private(set) var order: [String] = []
    /// Retain even a busy month in both copies. Older ledgers have only the ordered ID list.
    private var acknowledgedAt: [String: Date]?
    /// Payments started but not yet confirmed, by session id (H03). Optional so ledgers saved by
    /// earlier builds still read.
    public private(set) var pending: [String: PendingPayment]?

    /// A payment in progress: the day it counts for, that day's reward slots just before paying,
    /// and the answer paying from those slots gives. `exact` is true when the payment marks the
    /// save itself (`localPaidWatchSessions`), so whether it landed is read from there; nil for an
    /// entry stored by an earlier build, which falls back to comparing the day's slots.
    public struct PendingPayment: Codable, Equatable, Sendable {
        public var dayKey: String
        public var slotBefore: DailySlotLog
        public var ack: WatchBrushAck
        public var exact: Bool?

        public init(dayKey: String, slotBefore: DailySlotLog, ack: WatchBrushAck, exact: Bool? = nil) {
            self.dayKey = dayKey
            self.slotBefore = slotBefore
            self.ack = ack
            self.exact = exact
        }
    }

    public init() {}

    public func ack(for sessionId: String) -> WatchBrushAck? { acks[sessionId] }

    /// A brush is credited to the day it was brushed for at most this long (an older one counts as today).
    public static let backdateLimit: TimeInterval = 2 * 86_400

    /// Pays a record once. A nil answer keeps it in the watch outbox for retry.
    ///
    /// - `rinseAllowed`: whether a grown-up has the rinse step on here; if not, a watch still on an old
    ///   setting is paid like a brush with the rinse step off.
    /// - `persist`: must confirm the stored ledger both before payment and before delivery.
    ///
    /// The ledger reserves the payment first. The save records the exact answer together with
    /// the reward, so a retry can repair the ledger without paying again. Earlier saves have
    /// only a paid marker and a pending answer. Only the oldest pending entries, which predate
    /// that marker, still compare slots for the original day. Stored answers, including zeros,
    /// are final.
    public mutating func apply(
        _ record: WatchBrushRecord,
        to saveSystem: SaveSystem,
        now: Date = Date(),
        rinseAllowed: Bool = true,
        persist: (WatchImportLedger) -> Bool
    ) -> WatchBrushAck? {
        if let done = acks[record.sessionId] { return done }
        guard !saveSystem.isPersistenceSuspended else { return nil }
        let current = saveSystem.getSave()
        let receipt = current.localWatchReceipts?[record.sessionId]
        if let ack = receipt?.ack {
            // A lost answer or damaged ledger cannot change the reward, even after the short
            // marker list rolled over. Repair the ledger before replying to the Watch.
            return finish(ack, now: now, persist: persist)
        }
        let alreadyPaid = receipt != nil || current.localPaidWatchSessions?.contains(record.sessionId) == true
        if let started = pending?[record.sessionId] {
            let landed: Bool
            if started.exact == true {
                landed = alreadyPaid
            } else {
                let slotNow = current.dailySlotsByDate[started.dayKey] ?? DailySlotLog()
                landed = slotNow != started.slotBefore
            }
            if landed {
                return finish(started.ack, now: now, persist: persist)
            }
        }
        // With a marker but no ledger entry, a new reservation would invent an answer
        // using today's slots. Leave the record in the outbox until the ledger is available.
        guard !alreadyPaid else { return nil }
        var inputs = record.rewardInputs
        if !rinseAllowed {
            inputs.withRinse = false
            inputs.rinseStepOff = true
        }
        // credited to the day it was brushed, but a brush from the future (a wrong clock) or one
        // more than two days old counts as now
        let day = record.completedAt > now || record.completedAt < now.addingTimeInterval(-Self.backdateLimit) ? now : record.completedAt
        let dayKey = HabitBank.localDateKey(for: day)
        let slotBefore = current.dailySlotsByDate[dayKey] ?? DailySlotLog()
        let expected = HabitBank.evaluatePacerReward(
            currentSlot: slotBefore,
            withFlossBonus: inputs.withFloss,
            withMouthwashBonus: inputs.withRinse,
            fullBrush: inputs.fullBrush,
            rinseStepOff: inputs.rinseStepOff,
            currentBeacons: current.pendingSupplyBeacons,
            currentOverdriveRuns: current.remineralizedOverdriveRuns,
            dateKey: dayKey
        )
        var started = pending ?? [:]
        started[record.sessionId] = PendingPayment(
            dayKey: dayKey,
            slotBefore: slotBefore,
            ack: WatchBrushAck(
                sessionId: record.sessionId,
                ionsAwarded: expected.ionsAwarded,
                stampAwarded: expected.stampAwarded,
                fullReward: expected.slotType == .full
            ),
            exact: true
        )
        var reserved = self
        reserved.pending = started
        guard persist(reserved) else { return nil }
        self = reserved
        guard let outcome = saveSystem.recordWatchBrushCompletion(
            withFlossBonus: inputs.withFloss,
            withMouthwashBonus: inputs.withRinse,
            fullBrush: inputs.fullBrush,
            rinseStepOff: inputs.rinseStepOff,
            date: now,
            rewardDay: day,
            paidSessionId: record.sessionId
        ) else { return nil }
        return finish(WatchBrushAck(sessionId: record.sessionId, outcome: outcome), now: now, persist: persist)
    }

    /// If the final ledger write fails, the reservation and the save marker still prove
    /// what landed. The next delivery can retry just this step, including after restart.
    private mutating func finish(_ ack: WatchBrushAck, now: Date, persist: (WatchImportLedger) -> Bool) -> WatchBrushAck? {
        var finished = self
        finished.pending?.removeValue(forKey: ack.sessionId)
        if finished.pending?.isEmpty == true { finished.pending = nil }
        finished.remember(ack, now: now)
        guard persist(finished) else { return nil }
        self = finished
        return ack
    }

    private mutating func remember(_ ack: WatchBrushAck, now: Date) {
        if acks[ack.sessionId] == nil { order.append(ack.sessionId) }
        acks[ack.sessionId] = ack
        // An upgraded phone has no receipt dates yet. Allow a full retry window from migration.
        if acknowledgedAt == nil { acknowledgedAt = acks.mapValues { _ in now } }
        acknowledgedAt?[ack.sessionId] = now
        let cutoff = now.addingTimeInterval(-WatchSession.outboxMaxAge)
        while order.count > Self.keep, let first = order.first, (acknowledgedAt?[first] ?? .distantPast) < cutoff {
            order.removeFirst()
            acks.removeValue(forKey: first)
            acknowledgedAt?.removeValue(forKey: first)
        }
    }
}
