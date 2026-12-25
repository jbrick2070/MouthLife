import Foundation
import MouthLifeCore
import Observation
import WatchConnectivity
import WatchKit

/// Runs the brushing ritual on the watch: the clock, the taps on the wrist, the phone's songs, the "self care" runtime
/// that keeps it going with the wrist down, a checkpoint to resume after an interruption, and the
/// trip of each finished brush to the iPhone (which turns it into the reward).
@MainActor
@Observable
final class WatchController: NSObject {
    /// What the faces show: a copy of the running ritual, updated once a second and at every change
    /// (so the watch is not redrawing ten times a second).
    private(set) var ritual: WatchRitual?
    /// When `ritual` was last updated, so the face can look ahead from it (see `ritual(at:)`).
    @ObservationIgnored private var ritualShownAt = Date()
    /// Every decision about the ritual, the controls, the checkpoint and the outbox (pure, in
    /// MouthLifeCore, so it is tested on the Mac and replayed by the Wear OS app). Its running
    /// ritual is ticked ten times a second, so the faces read the copies below instead.
    @ObservationIgnored private var session = WatchSession()
    private(set) var settings = WatchPhoneSettings()
    /// Whether the MouthLife iPhone app is on the paired phone (if not, brushes stay on the watch).
    private(set) var companionInstalled = false
    private(set) var ack: WatchBrushAck?
    private(set) var resumable: WatchRitual?
    private(set) var outbox: [WatchBrushRecord] = []
    private(set) var showControls = false
    private(set) var armed: String?
    /// The last update moved the clock on by more than a second (a stalled tick): the brush jumps
    /// to its tooth instead of gliding across several.
    private(set) var skippedAhead = false

    var language: CoachLanguage { settings.language ?? CoachLanguage.detectSystemDefault() }

    // Not watched by the faces: `tick()` writes the clock ten times a second, and a face that read
    // it through `ritual(at:)` would be rebuilt every tick instead of once a second.
    @ObservationIgnored private var timer: Timer?
    @ObservationIgnored private var lastTick: TimeInterval?
    @ObservationIgnored private var runtime: WKExtendedRuntimeSession?
    @ObservationIgnored private var lastCheckpoint: TimeInterval = 0
    @ObservationIgnored private var armTask: Task<Void, Never>?
    /// Ends the runtime a moment after Done, so "Done" and the song's fade finish with the wrist down.
    @ObservationIgnored private var endRuntimeTask: Task<Void, Never>?
    private struct WaitExpiryKey: Equatable {
        let sessionId: UUID
        let stage: WatchRitualStage
        let waitingSince: Date
    }
    @ObservationIgnored private var waitExpiryTask: Task<Void, Never>?
    @ObservationIgnored private var waitExpiryKey: WaitExpiryKey?
    /// The phone's brush, floss and rinse songs, following the ritual.
    @ObservationIgnored private let music = WatchMusic()
    /// One spoken word per change, like the phone's coach.
    @ObservationIgnored private let voice = WatchVoice()

    private static let ritualKey = "mouthlife.watch.ritual"
    private static let savedAtKey = "mouthlife.watch.ritualSavedAt"
    private static let outboxKey = "mouthlife.watch.outbox"
    private static let settingsKey = "mouthlife.watch.settings"

    override init() {
        super.init()
        let voice = voice
        music.speechActive = { voice.isSpeaking }
        voice.onQuiet = { [weak self] in self?.music.releaseIfIdle() }
        load()
        activateSession()
    }

    // MARK: - The ritual

    func start() { dispatch(.start(sessionId: UUID())) }

    /// The ritual as it will be at `date` (a frame the dimmed screen draws ahead of time). Only while
    /// the clock is really running: if its ticks have stalled, the face shows what is known, not a
    /// guess that would snap back.
    func ritual(at date: Date) -> WatchRitual? {
        guard let r = ritual, timer != nil, let last = lastTick,
              ProcessInfo.processInfo.systemUptime - last < 3 else { return ritual }
        return r.projected(by: date.timeIntervalSince(ritualShownAt))
    }

    func resume() { dispatch(.resume) }
    func togglePause() { dispatch(.togglePause) }
    /// Start on a Start card: one tap (it only begins floss or rinse; nothing is lost by it).
    func tapStart() { dispatch(.tapStart) }
    /// Next, Skip and End ask for a second tap within a few seconds.
    func tapNext() { dispatch(.tapNext) }
    /// Floss early, while brushing (asks for a second tap like the others).
    func tapFloss() { dispatch(.tapFloss) }
    func tapSkip() { dispatch(.tapSkip) }
    /// In the first 20 s of brushing the second tap drops the brush, as Home does on the phone.
    func tapEnd() { dispatch(.tapEnd) }
    func openControls() { dispatch(.openControls) }
    func closeControls() { dispatch(.closeControls) }
    /// Back to the start screen after Done.
    func close() { dispatch(.close) }

    /// The app came to the front: a Start card left up too long finishes, and anything still
    /// waiting for the iPhone goes again.
    func cameForward() { dispatch(.cameForward) }

    /// The app left the front. With the self-care runtime the brush carries on with the wrist down;
    /// without it (it could not start, or was lost) the clock would stop mid-brush, so pause and keep it.
    func wentBackground() { dispatch(.wentBackground(runtimeRunning: runtime?.state == .running)) }

    /// Hands an event to the session, then shows what changed and carries out its effects in order.
    private func dispatch(_ event: WatchSessionEvent) {
        let fx = session.handle(event, now: Date())
        mirror()
        // Start or Resume: an interruption whose end never arrived must not keep the song off
        if fx.contains(.run) { music.playerAsked() }
        perform(fx)
    }

    /// Copies what the faces read out of the session, only when it changed (each write redraws them).
    private func mirror() {
        if settings != session.settings { settings = session.settings }
        if companionInstalled != session.companionInstalled { companionInstalled = session.companionInstalled }
        if ack != session.ack { ack = session.ack }
        if resumable != session.resumable { resumable = session.resumable }
        if outbox != session.outbox { outbox = session.outbox }
        if showControls != session.showControls { showControls = session.showControls }
        if armed != session.armed?.rawValue { armed = session.armed?.rawValue }
        syncWaitExpiryTimer(session.engine)
    }

    private func syncWaitExpiryTimer(_ r: WatchRitual?) {
        guard let r, r.stage != .done, let since = r.waitingSince else {
            waitExpiryTask?.cancel()
            waitExpiryTask = nil
            waitExpiryKey = nil
            return
        }
        let key = WaitExpiryKey(sessionId: r.sessionId, stage: r.stage, waitingSince: since)
        if waitExpiryKey == key && waitExpiryTask != nil { return }
        waitExpiryTask?.cancel()
        waitExpiryKey = key
        let delay = max(0, since.addingTimeInterval(GameConfig.brushAlongStageWaitSec).timeIntervalSince(Date()))
        waitExpiryTask = Task { [weak self] in
            if delay > 0 {
                try? await Task.sleep(for: .seconds(delay))
            }
            guard !Task.isCancelled, let self, self.waitExpiryKey == key else { return }
            self.waitExpiryTask = nil
            guard let current = self.session.engine,
                  current.stage != .done,
                  let currentSince = current.waitingSince,
                  WaitExpiryKey(sessionId: current.sessionId, stage: current.stage, waitingSince: currentSince) == key else {
                self.waitExpiryKey = nil
                return
            }
            let now = Date()
            let remaining = currentSince.addingTimeInterval(GameConfig.brushAlongStageWaitSec).timeIntervalSince(now)
            if remaining > 0 {
                // Early wake: reschedule cleanly for the remaining wall-clock time.
                self.waitExpiryKey = nil
                self.syncWaitExpiryTimer(current)
                return
            }
            self.waitExpiryKey = nil
            let fx = self.session.expireWaitIfStale(now: now)
            if !fx.isEmpty {
                self.mirror()
                self.perform(fx)
            }
        }
    }

    private func perform(_ effects: [WatchSessionEffect]) {
        for effect in effects {
            switch effect {
            case .show:
                ritual = session.engine
                ritualShownAt = Date()
                if skippedAhead { skippedAhead = false }
                music.follow(session.engine)
            case .reveal: ritual = session.engine
            case .haptic(let h): play(h)
            case .speak(let word):
                music.duck()
                voice.say(word.text(language), language)
            case .stopVoice: voice.stop()
            case .run: run()
            case .stopClock: stopClock()
            case .endRuntime: endRuntime()
            case .endRuntimeSoon: endRuntimeSoon()
            case .checkpoint(let force): checkpoint(force: force)
            case .clearCheckpoint: clearCheckpoint()
            case .saveOutbox: saveOutbox()
            case .saveSettings: saveSettings()
            case .flushOutbox: flushOutbox()
            case .armTimer:
                armTask?.cancel()
                armTask = Task { [weak self] in
                    try? await Task.sleep(for: .seconds(WatchSession.armTimeoutSec))
                    if !Task.isCancelled { self?.dispatch(.armExpired) }
                }
            case .cancelArmTimer: armTask?.cancel()
            case .note(let line): WatchLog.note(line)
            }
        }
    }

    private func run() {
        beginRuntime()
        if timer == nil {
            lastTick = ProcessInfo.processInfo.systemUptime
            let t = Timer(timeInterval: 0.1, repeats: true) { [weak self] _ in
                MainActor.assumeIsolated { self?.tick() }
            }
            // a little slack lets watchOS group the wake-ups (cues still land within ~0.1 s)
            t.tolerance = 0.02
            RunLoop.main.add(t, forMode: .common)
            timer = t
        }
    }

    private func tick() {
        let now = ProcessInfo.processInfo.systemUptime
        let gap = now - (lastTick ?? now)
        let running = session.engine.map { $0.stage != .done } ?? false
        if running, let r = session.engine {
            // A short stall still counts (the player kept brushing), but a long gap while the app was
            // away never does: at most 2.5 seconds a tick (`WatchSession.tickStep`).
            let dt = WatchSession.tickStep(gap: gap)
            lastTick = now
            if gap > 1 { WatchLog.note(String(format: "tick gap %.1fs at %@ %.1f", gap, r.stage.rawValue, r.stageElapsed)) }
            if Int(r.stageElapsed + dt) / 10 != Int(r.stageElapsed) / 10 {
                WatchLog.note(String(format: "alive %@ %.1f runtime=%@", r.stage.rawValue, r.stageElapsed + dt, runtimeState))
            }
        }
        let (cue, fx) = session.tick(gap: gap, now: Date())
        // show it once a second (the clock and the pacer dot), and at once when something changes
        if running, let r = session.engine {
            let shown = ritual
            if cue != nil || shown?.stage != r.stage || shown?.paused != r.paused
                || Int(r.stageElapsed) != Int(shown?.stageElapsed ?? -1) {
                let jumped = shown?.stage == r.stage && r.stageElapsed - (shown?.stageElapsed ?? r.stageElapsed) > 1.5
                if skippedAhead != jumped { skippedAhead = jumped }
                ritual = r
                ritualShownAt = Date()
                music.follow(r)
            }
        }
        mirror()
        perform(fx)
    }

    private func stopClock() {
        timer?.invalidate()
        timer = nil
        lastTick = nil
    }

    // MARK: - Taps on the wrist

    private func play(_ haptic: WatchHaptic) {
        let device = WKInterfaceDevice.current()
        switch haptic {
        case .start: device.play(.start)
        case .notification: device.play(.notification)
        case .click: device.play(.click)
        case .directionUp: device.play(.directionUp)
        case .directionDown: device.play(.directionDown)
        case .success: device.play(.success)
        case .stop: device.play(.stop)
        }
    }

    // MARK: - Runtime with the wrist down (the "self care" session Apple lists for tooth-brushing)

    private func beginRuntime() {
        endRuntimeTask?.cancel()
        endRuntimeTask = nil
        if let runtime, runtime.state == .running || runtime.state == .scheduled { return }
        let session = WKExtendedRuntimeSession()
        session.delegate = self
        session.start()
        runtime = session
        WatchLog.note("runtime start requested, state=\(session.state.rawValue)")
    }

    private var runtimeState: String {
        guard let runtime else { return "none" }
        return "\(runtime.state.rawValue)"
    }

    private func endRuntime() {
        endRuntimeTask?.cancel()
        endRuntimeTask = nil
        runtime?.invalidate()
        runtime = nil
    }

    /// Ends the runtime once "Done" has been said and the song has faded (a new brush started in
    /// the meantime keeps it).
    private func endRuntimeSoon() {
        endRuntimeTask?.cancel()
        guard let session = runtime else { return }
        endRuntimeTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(2.5))
            guard !Task.isCancelled, let self, self.runtime === session else { return }
            self.endRuntime()
        }
    }

    /// Whether a runtime callback is about the session in use now (not one already let go).
    fileprivate func isCurrentRuntime(_ id: ObjectIdentifier) -> Bool {
        guard let runtime else { return false }
        return ObjectIdentifier(runtime) == id
    }

    /// The runtime ended early (the player left the app, or time ran out): pause and keep the
    /// progress so it can be resumed.
    fileprivate func runtimeEnded() {
        WatchLog.note("runtime ended: pausing")
        runtime = nil
        dispatch(.runtimeEnded)
    }

    /// The runtime could not start, or ended without taking the app away: carry on while it is open.
    fileprivate func runtimeLost() {
        WatchLog.note("runtime lost: carrying on while open")
        runtime = nil
    }

    // MARK: - Checkpoint, so an interrupted brush can carry on

    private func checkpoint(force: Bool) {
        let now = ProcessInfo.processInfo.systemUptime
        guard force || now - lastCheckpoint > 5, let r = session.engine, r.stage != .done else { return }
        lastCheckpoint = now
        if let data = try? JSONEncoder().encode(r) {
            UserDefaults.standard.set(data, forKey: Self.ritualKey)
            UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: Self.savedAtKey)
        }
    }

    private func clearCheckpoint() {
        UserDefaults.standard.removeObject(forKey: Self.ritualKey)
        UserDefaults.standard.removeObject(forKey: Self.savedAtKey)
    }

    private func load() {
        let defaults = UserDefaults.standard
        let settings = defaults.data(forKey: Self.settingsKey).flatMap { try? JSONDecoder().decode(WatchPhoneSettings.self, from: $0) }
        let outbox = defaults.data(forKey: Self.outboxKey).flatMap { try? JSONDecoder().decode([WatchBrushRecord].self, from: $0) }
        let checkpoint = defaults.data(forKey: Self.ritualKey).flatMap { try? JSONDecoder().decode(WatchRitual.self, from: $0) }
        let savedAt = defaults.object(forKey: Self.savedAtKey) as? Double
        dispatch(.loaded(settings: settings, outbox: outbox, checkpoint: checkpoint, savedAt: savedAt))
    }

    private func saveOutbox() {
        if let data = try? JSONEncoder().encode(session.outbox) {
            UserDefaults.standard.set(data, forKey: Self.outboxKey)
        }
    }

    private func saveSettings() {
        if let data = try? JSONEncoder().encode(session.settings) {
            UserDefaults.standard.set(data, forKey: Self.settingsKey)
        }
    }

    // MARK: - The iPhone

    private func activateSession() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    /// Queues a finished brush for the iPhone (delivered whenever it is in reach; resent until it
    /// answers, and the iPhone pays each session id only once).
    private func send(_ record: WatchBrushRecord) {
        let session = WCSession.default
        guard WCSession.isSupported(), session.activationState == .activated else { return }
        let queued = session.outstandingUserInfoTransfers.contains { ($0.userInfo["id"] as? String) == record.sessionId }
        if !queued { session.transferUserInfo(record.dictionary) }
    }

    /// Sends every brush still waiting for the iPhone's answer (one already queued is not queued twice).
    private func flushOutbox() {
        for record in session.outbox { send(record) }
    }

    fileprivate func sessionReady(companionInstalled: Bool) {
        dispatch(.companion(installed: companionInstalled))
    }

    fileprivate func received(_ settings: WatchPhoneSettings) {
        dispatch(.settings(settings))
    }

    fileprivate func received(_ ack: WatchBrushAck) {
        dispatch(.ack(ack))
    }
}

extension WatchController: WKExtendedRuntimeSessionDelegate {
    nonisolated func extendedRuntimeSessionDidStart(_ extendedRuntimeSession: WKExtendedRuntimeSession) {
        Task { @MainActor in WatchLog.note("runtime didStart") }
    }

    nonisolated func extendedRuntimeSessionWillExpire(_ extendedRuntimeSession: WKExtendedRuntimeSession) {
        let id = ObjectIdentifier(extendedRuntimeSession)
        Task { @MainActor in
            WatchLog.note("runtime willExpire")
            // only the session in use now (a newer one may have replaced it)
            guard self.isCurrentRuntime(id) else { return }
            self.runtimeEnded()
        }
    }

    nonisolated func extendedRuntimeSession(_ extendedRuntimeSession: WKExtendedRuntimeSession, didInvalidateWith reason: WKExtendedRuntimeSessionInvalidationReason, error: Error?) {
        // Pause only when the watch really took the app away (time ran out, the player left the app, or
        // the system stopped it); if the session merely could not start, carry on while it is open.
        let tookAway = reason == .expired || reason == .resignedFrontmost || reason == .suppressedBySystem
        let id = ObjectIdentifier(extendedRuntimeSession)
        let why = "runtime invalidated reason=\(reason.rawValue) error=\(error.map { "\($0)" } ?? "none")"
        Task { @MainActor in
            WatchLog.note(why)
            // our own invalidate at the end of a ritual is not an interruption
            guard self.isCurrentRuntime(id) else { return }
            if tookAway { self.runtimeEnded() } else { self.runtimeLost() }
        }
    }
}

extension WatchController: WCSessionDelegate {
    nonisolated func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        // the session's state can be read only once it is active
        guard activationState == .activated else {
            Task { @MainActor in WatchLog.note("watch session not activated: \(activationState.rawValue)") }
            return
        }
        let context = WatchPhoneSettings(dictionary: session.receivedApplicationContext)
        let installed = session.isCompanionAppInstalled
        Task { @MainActor in
            if let context { self.received(context) }
            self.sessionReady(companionInstalled: installed)
        }
    }

    nonisolated func sessionCompanionAppInstalledDidChange(_ session: WCSession) {
        let installed = session.isCompanionAppInstalled
        Task { @MainActor in self.sessionReady(companionInstalled: installed) }
    }

    nonisolated func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        guard let settings = WatchPhoneSettings(dictionary: applicationContext) else { return }
        Task { @MainActor in self.received(settings) }
    }

    nonisolated func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        guard let ack = WatchBrushAck(dictionary: userInfo) else { return }
        Task { @MainActor in self.received(ack) }
    }
}
