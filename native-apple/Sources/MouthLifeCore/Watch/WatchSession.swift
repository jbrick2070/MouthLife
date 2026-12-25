import Foundation

// The decisions the Apple Watch app makes around the ritual, drawn out of `WatchController` as a
// pure reducer over (state, event, clock): second-tap arming, End dropping a brush under 20 s,
// early Floss, the checkpoint and its 30-minute resume window, a stale Start card finishing on
// load, and the outbox (newest 50, at most 30 days, no duplicates). `WatchController` keeps what
// only a watch has (the timer, the runtime session, haptics, voice, music, UserDefaults,
// WatchConnectivity) and carries out the effects in the order they are returned.
//
// The Wear OS app replays the same behaviour from `tests/fixtures/watchRitual.json`
// (docs/wearos-plan.md §3.5); its twin is `session/WatchSession.kt`. Change both together and
// regenerate the fixture (`WatchFixtureTests`).

/// A control waiting for its confirming second tap. The raw values are what the controls face reads.
public enum WatchArm: String, Codable, Sendable, CaseIterable {
    case next, floss, skip, end
}

/// A tap on the wrist (WatchKit's haptic names; Wear OS maps each to its own pattern).
public enum WatchHaptic: String, Codable, Sendable, CaseIterable {
    case start, notification, click, directionUp, directionDown, success, stop
}

/// A spoken word: "Brush" at the start, the quarter numbers, then "Floss", "Rinse", "Done".
public enum WatchSpoken: Equatable, Sendable {
    case brush
    case quadrant(BrushQuadrant)
    case floss, rinse, done

    public func text(_ lang: CoachLanguage) -> String {
        switch self {
        case .brush: return WatchCopy.word(.brush, lang)
        case .quadrant(let q): return BrushCoachCopy.spokenQuadrantNumber(q, lang: lang)
        case .floss: return BrushCoachCopy.spokenStageWord(.floss, lang: lang)
        case .rinse: return BrushCoachCopy.spokenStageWord(.rinse, lang: lang)
        case .done: return BrushCoachCopy.spokenStageWord(.done, lang: lang)
        }
    }
}

/// What the watch app must do after an event, in order.
public enum WatchSessionEffect: Equatable, Sendable {
    /// Show the running ritual at once (and let the music follow it).
    case show
    /// Show the running ritual without touching the music (a finished brush).
    case reveal
    case haptic(WatchHaptic)
    case speak(WatchSpoken)
    case stopVoice
    /// Keep the watch awake for the brush (the runtime session) and run the clock.
    case run
    case stopClock
    case endRuntime
    /// Let the runtime go a moment later, once the last tap and the song's fade are done.
    case endRuntimeSoon
    /// Save the running ritual (unforced saves are throttled by the app).
    case checkpoint(force: Bool)
    case clearCheckpoint
    case saveOutbox
    case saveSettings
    /// Send every brush still waiting for the phone's answer.
    case flushOutbox
    /// Disarm the armed control in a few seconds (`armExpired`), replacing any earlier timer.
    case armTimer
    case cancelArmTimer
    /// A line for the on-watch diary (Debug builds only).
    case note(String)
}

public enum WatchSessionEvent: Equatable, Sendable {
    case start(sessionId: UUID)
    case resume
    case togglePause
    case tapStart
    case tapNext
    case tapFloss
    case tapSkip
    case tapEnd
    case openControls
    case closeControls
    case close
    case armExpired
    /// The app came to the front.
    case cameForward
    /// The app left the front; `runtimeRunning` is whether the wrist-down runtime is still running.
    case wentBackground(runtimeRunning: Bool)
    /// The clock: `gap` seconds of monotonic time since the last tick.
    case tick(gap: Double)
    /// The wrist-down runtime ended early (the watch took the app away).
    case runtimeEnded
    /// Launch: what was saved (each nil when missing or unreadable). `savedAt` is when the
    /// checkpoint was written, in seconds since 1970.
    case loaded(settings: WatchPhoneSettings?, outbox: [WatchBrushRecord]?, checkpoint: WatchRitual?, savedAt: Double?)
    case companion(installed: Bool)
    case settings(WatchPhoneSettings)
    case ack(WatchBrushAck)
}

public struct WatchSession: Equatable, Sendable {
    /// An interrupted brush can be resumed for this long after it was last saved.
    public static let resumeWindow: TimeInterval = 30 * 60
    /// Brushes kept for the phone at most (and for at most a month).
    public static let outboxLimit = 50
    public static let outboxMaxAge: TimeInterval = 30 * 86_400
    /// A clock tick counts at most this much: a short stall still counts (the brushing went on),
    /// a long gap while the app was away never does.
    public static let maxTickSec: Double = 2.5
    /// How long a control stays armed for its second tap.
    public static let armTimeoutSec: Double = 3

    /// The running ritual.
    public private(set) var engine: WatchRitual?
    public private(set) var settings = WatchPhoneSettings()
    /// Whether the MouthLife phone app is on the paired phone (if not, brushes stay on the watch).
    public private(set) var companionInstalled = false
    public private(set) var ack: WatchBrushAck?
    private struct ResumeOffer: Equatable, Sendable {
        let ritual: WatchRitual
        let deadline: Date
    }
    private var resumeOffer: ResumeOffer?
    public var resumable: WatchRitual? { resumeOffer?.ritual }
    public private(set) var outbox: [WatchBrushRecord] = []
    public private(set) var showControls = false
    public private(set) var armed: WatchArm?

    public init() {}

    /// The tap on the wrist for each cue.
    public static func haptic(for cue: WatchCue) -> WatchHaptic {
        switch cue {
        case .stageStart, .resume: return .start
        case .awaitStart: return .notification
        case .surface, .rinseStep, .countdown: return .click
        case .quadrant: return .directionUp
        case .flossHalfway: return .directionDown
        case .done: return .success
        case .pause: return .stop
        }
    }

    /// The seconds a tick of `gap` moves the ritual on.
    public static func tickStep(gap: Double) -> Double {
        min(maxTickSec, max(0, gap))
    }

    // MARK: - Events

    public mutating func handle(_ event: WatchSessionEvent, now: Date) -> [WatchSessionEffect] {
        switch event {
        case .start(let sessionId): return start(sessionId: sessionId, now: now)
        case .resume: return resume(now: now)
        case .togglePause: return togglePause(now: now)
        case .tapStart: return tapStart(now: now)
        case .tapNext: return confirm(.next, now: now) { r, now in r.next(now: now) }
        case .tapFloss: return confirm(.floss, now: now) { r, now in r.skipToFloss(now: now) }
        case .tapSkip: return confirm(.skip, now: now) { r, now in r.skip(now: now) }
        case .tapEnd: return tapEnd(now: now)
        case .openControls:
            if let expired = expireActiveWait(now: now) { return expired }
            armed = nil
            showControls = true
            return []
        case .closeControls:
            if let expired = expireActiveWait(now: now) { return expired }
            armed = nil
            showControls = false
            return []
        case .close:
            engine = nil
            ack = nil
            showControls = false
            return [.show, .stopVoice]
        case .armExpired:
            armed = nil
            return []
        case .cameForward: return cameForward(now: now)
        case .wentBackground(let running): return wentBackground(runtimeRunning: running, now: now)
        case .tick(let gap): return tick(gap: gap, now: now).effects
        case .runtimeEnded: return runtimeEnded(now: now)
        case let .loaded(settings, outbox, checkpoint, savedAt):
            return loaded(settings: settings, outbox: outbox, checkpoint: checkpoint, savedAt: savedAt, now: now)
        case .companion(let installed):
            companionInstalled = installed
            return [.flushOutbox]
        case .settings(let s):
            guard s.revision >= settings.revision else { return [] }
            settings = s
            return [.saveSettings]
        case .ack(let a):
            outbox.removeAll { $0.sessionId == a.sessionId }
            if engine?.sessionId.uuidString == a.sessionId { ack = a }
            return [.saveOutbox]
        }
    }

    /// One clock tick; also returns the cue it produced, so the app can redraw at once for it.
    public mutating func tick(gap: Double, now: Date) -> (cue: WatchCue?, effects: [WatchSessionEffect]) {
        guard var r = engine, r.stage != .done else { return (nil, [.stopClock]) }
        let before = r.stage
        let cue = r.advance(by: Self.tickStep(gap: gap), now: now)
        engine = r
        var fx: [WatchSessionEffect] = []
        // a Done, Skip or End armed for the stage that just ended must not land on the next one
        if r.stage != before, armed != nil {
            armed = nil
            fx.append(.cancelArmTimer)
        }
        fx += handle(cue: cue, now: now)
        fx.append(.checkpoint(force: false))
        return (cue, fx)
    }

    private mutating func start(sessionId: UUID, now: Date) -> [WatchSessionEffect] {
        ack = nil
        resumeOffer = nil
        engine = WatchRitual(sessionId: sessionId, startedAt: now, includeRinse: settings.includeRinse, rinseSec: settings.rinseSec)
        let cue = WatchCue.stageStart(.brushing)
        return [.note("start"), .clearCheckpoint, .show, .haptic(Self.haptic(for: cue))] + speech(for: cue) + [.run]
    }

    /// The same deadline applies on load, on return and at the tap. A Start card also has its
    /// own shorter wait. Keep the finished stages of an interrupted floss or rinse at the pause.
    private mutating func takeExpiredCheckpoint(now: Date) -> WatchRitual? {
        guard let offer = resumeOffer else { return nil }
        var r = offer.ritual
        guard r.expireWaitIfStale(now: now) != nil || now >= offer.deadline else { return nil }
        resumeOffer = nil
        Self.endCutShort(&r, now: now)
        return r
    }

    /// An expired brush keeps what is finished once brushing is over; one cut short while still
    /// brushing has nothing to send.
    private static func endCutShort(_ r: inout WatchRitual, now: Date) {
        if r.stage == .floss || r.stage == .rinse { _ = r.end(now: now) }
    }

    /// A ritual paused in memory expires as a saved one does, counted from the pause: a finished
    /// brush goes to the phone dated at the pause, an unfinished one is dropped. Nil while it can
    /// still be resumed. `showDone` keeps the finished brush on screen (a tap on Resume, Next, Floss, Skip or End).
    private mutating func expirePause(now: Date, showDone: Bool) -> [WatchSessionEffect]? {
        guard var r = engine, r.stage != .done, r.paused, let since = r.pausedAt,
              now >= since.addingTimeInterval(Self.resumeWindow) else { return nil }
        var fx: [WatchSessionEffect] = []
        if armed != nil {
            armed = nil
            fx.append(.cancelArmTimer)
        }
        showControls = false
        Self.endCutShort(&r, now: now)
        if let record = r.record {
            engine = showDone ? r : nil
            fx += keep(record, now: now)
        } else {
            engine = nil
            fx.append(.clearCheckpoint)
        }
        return fx + [.endRuntimeSoon, .show]
    }

    private mutating func resume(now: Date) -> [WatchSessionEffect] {
        if let expired = takeExpiredCheckpoint(now: now) {
            guard let record = expired.record else { return [.clearCheckpoint] }
            // Show the phone's answer when it comes. A finished ritual starts no clock.
            engine = expired
            return keep(record, now: now) + [.reveal]
        }
        guard var r = resumable else { return [] }
        resumeOffer = nil
        if r.awaitingStart {
            engine = r
            return [.show]
        }
        _ = r.setPaused(false, now: now)
        engine = r
        return [.show, .haptic(Self.haptic(for: .stageStart(.brushing))), .run]
    }

    /// Expires an active Start-card wait if its wall-clock deadline has passed. Used both before
    /// handling user actions and by the runtime's single wall-clock wait timer.
    public mutating func expireWaitIfStale(now: Date) -> [WatchSessionEffect] {
        expireActiveWait(now: now) ?? []
    }

    private mutating func expireActiveWait(now: Date) -> [WatchSessionEffect]? {
        guard var r = engine, let cue = r.expireWaitIfStale(now: now) else { return nil }
        engine = r
        var fx: [WatchSessionEffect] = []
        if armed != nil {
            armed = nil
            fx.append(.cancelArmTimer)
        }
        showControls = false
        fx.append(.show)
        fx += handle(cue: cue, now: now)
        return fx
    }

    private mutating func togglePause(now: Date) -> [WatchSessionEffect] {
        if let expired = expireActiveWait(now: now) { return expired }
        if let expired = expirePause(now: now, showDone: true) { return expired }
        guard var r = engine, !r.awaitingStart else { return [] }
        // a tap that lands as the ritual ends: nothing left to pause, and nothing to run
        if r.stage == .done {
            showControls = false
            return [.show]
        }
        let cue = r.setPaused(!r.paused, now: now)
        engine = r
        var fx: [WatchSessionEffect] = [.show]
        if let cue { fx.append(.haptic(Self.haptic(for: cue))) }
        if r.paused {
            // let the runtime go while paused; Resume is a tap, so a fresh one starts then
            fx += [.stopClock, .stopVoice, .endRuntime, .checkpoint(force: true)]
        } else {
            fx.append(.run)
        }
        showControls = false
        return fx
    }

    /// Start on a Start card: one tap (it only begins floss or rinse; nothing is lost by it).
    private mutating func tapStart(now: Date) -> [WatchSessionEffect] {
        if let expired = expireActiveWait(now: now) { return expired }
        guard var r = engine else { return [] }
        guard let cue = r.start() else { return [] }
        engine = r
        showControls = false
        return [.show] + handle(cue: cue, now: now) + [.run]
    }

    private mutating func tapEnd(now: Date) -> [WatchSessionEffect] {
        if let expired = expireActiveWait(now: now) ?? expirePause(now: now, showDone: true) { return expired }
        // In the first 20 s of brushing there is nothing to keep (`endKeepsNothing`): the second tap
        // drops the brush, as Home does on the phone. Later, End keeps a "good try".
        if armed == .end, engine?.endKeepsNothing == true {
            armed = nil
            return [.cancelArmTimer] + drop()
        }
        return confirm(.end, now: now) { r, now in r.end(now: now) }
    }

    /// Next, Floss, Skip and End ask for a second tap within a few seconds.
    private mutating func confirm(_ what: WatchArm, now: Date, _ action: (inout WatchRitual, Date) -> WatchCue?) -> [WatchSessionEffect] {
        if let expired = expireActiveWait(now: now) ?? expirePause(now: now, showDone: true) { return expired }
        guard armed == what else {
            armed = what
            return [.armTimer, .haptic(.click)]
        }
        armed = nil
        var fx: [WatchSessionEffect] = [.cancelArmTimer]
        guard var r = engine else { return fx }
        let cue = action(&r, now)
        engine = r
        showControls = false
        fx.append(.show)
        fx += handle(cue: cue, now: now)
        if r.stage != .done && !r.paused && !r.awaitingStart { fx.append(.run) }
        return fx
    }

    private mutating func cameForward(now: Date) -> [WatchSessionEffect] {
        // a Start card left up too long while the app was away finishes the brush now, and a
        // brush paused too long is settled
        var fx = expireActiveWait(now: now) ?? []
        fx += expirePause(now: now, showDone: false) ?? []
        if let expired = takeExpiredCheckpoint(now: now) {
            if let record = expired.record {
                fx += keep(record, now: now)
            } else {
                fx.append(.clearCheckpoint)
            }
        }
        fx.append(.flushOutbox)
        return fx
    }

    /// Without the runtime the clock would stop mid-brush, so pause and keep it.
    private mutating func wentBackground(runtimeRunning: Bool, now: Date) -> [WatchSessionEffect] {
        guard !runtimeRunning, var r = engine, r.stage != .done, !r.paused, !r.awaitingStart else { return [] }
        _ = r.setPaused(true, now: now)
        engine = r
        return [.note("background without runtime: pausing"), .show, .stopClock, .stopVoice, .checkpoint(force: true)]
    }

    /// The runtime ended early: pause and keep the progress so it can be resumed.
    private mutating func runtimeEnded(now: Date) -> [WatchSessionEffect] {
        guard var r = engine, r.stage != .done else { return [] }
        var fx: [WatchSessionEffect] = []
        if !r.paused {
            _ = r.setPaused(true, now: now)
            engine = r
            fx.append(.show)
        }
        return fx + [.stopClock, .stopVoice, .checkpoint(force: true)]
    }

    private mutating func loaded(settings s: WatchPhoneSettings?, outbox o: [WatchBrushRecord]?, checkpoint: WatchRitual?, savedAt: Double?, now: Date) -> [WatchSessionEffect] {
        if let s { settings = s }
        if let o {
            outbox = o
            trimOutbox(now: now)
        }
        resumeOffer = nil
        guard var r = checkpoint else { return [] }
        guard r.stage != .done, !outbox.contains(where: { $0.sessionId == r.sessionId.uuidString }) else {
            return [.clearCheckpoint]
        }
        let saved = savedAt.map { Date(timeIntervalSince1970: $0) }
        _ = r.setPaused(true, now: saved ?? r.brushingEndedAt ?? now)
        resumeOffer = ResumeOffer(ritual: r, deadline: (saved ?? r.startedAt).addingTimeInterval(Self.resumeWindow))
        guard let expired = takeExpiredCheckpoint(now: now) else { return [] }
        guard let record = expired.record else { return [.clearCheckpoint] }
        outbox.append(record)
        trimOutbox(now: now)
        return [.saveOutbox, .clearCheckpoint]
    }

    // MARK: - Shared steps

    /// The taps, words and housekeeping for a cue from the ritual.
    private mutating func handle(cue: WatchCue?, now: Date) -> [WatchSessionEffect] {
        guard let cue else { return [] }
        var fx: [WatchSessionEffect] = [.haptic(Self.haptic(for: cue))] + speech(for: cue)
        switch cue {
        case .stageStart:
            fx.append(.checkpoint(force: true))
        case .awaitStart:
            // A Start card: the clock stops and the runtime is let go (as for Pause), so a long hunt
            // for the floss costs no battery. Start brings both back.
            fx += [.stopClock, .stopVoice, .endRuntimeSoon, .checkpoint(force: true)]
        case .done:
            fx += [.stopClock, .endRuntimeSoon, .reveal]
            if let record = engine?.record {
                fx += keep(record, now: now)
            } else {
                fx.append(.clearCheckpoint)
            }
        default:
            break
        }
        return fx
    }

    /// The word for a change, unless the phone's voice-coach switch is off (agy review BUG-17).
    private func speech(for cue: WatchCue) -> [WatchSessionEffect] {
        let word: WatchSpoken
        switch cue {
        case .stageStart(.brushing): word = .brush
        case .quadrant:
            guard let q = engine?.phase.quadrant else { return [] }
            word = .quadrant(q)
        case .stageStart(.floss): word = .floss
        case .stageStart(.rinse): word = .rinse
        case .done: word = .done
        default: return []
        }
        guard settings.voiceCoach != false else { return [] }
        return [.speak(word)]
    }

    /// A brush ended with nothing worth keeping: back to the start screen with one tap on the wrist,
    /// no record for the phone and no checkpoint to resume.
    private mutating func drop() -> [WatchSessionEffect] {
        engine = nil
        ack = nil
        showControls = false
        return [.note("end under 20 s: nothing kept"), .stopClock, .stopVoice, .endRuntimeSoon, .clearCheckpoint, .show, .haptic(.stop)]
    }

    /// Saves a finished brush for the phone, then clears the checkpoint and sends it: a crash in
    /// between loses nothing (and `loaded` drops a checkpoint whose brush is already in the outbox).
    private mutating func keep(_ record: WatchBrushRecord, now: Date) -> [WatchSessionEffect] {
        var fx: [WatchSessionEffect] = []
        if !outbox.contains(where: { $0.sessionId == record.sessionId }) {
            outbox.append(record)
            trimOutbox(now: now)
            fx.append(.saveOutbox)
        }
        return fx + [.clearCheckpoint, .flushOutbox]
    }

    /// Keeps the outbox small: the newest brushes, at most a month old.
    private mutating func trimOutbox(now: Date) {
        let cutoff = now.addingTimeInterval(-Self.outboxMaxAge)
        outbox.removeAll { $0.completedAt < cutoff }
        if outbox.count > Self.outboxLimit { outbox.removeFirst(outbox.count - Self.outboxLimit) }
    }
}
