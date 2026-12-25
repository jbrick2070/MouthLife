@testable import MouthLifeCore
import Foundation
import XCTest

/// Writes and guards `tests/fixtures/watchRitual.json`, the vectors the Wear OS app (Kotlin) and the
/// phone's settlement (TypeScript, W2a) replay against the Apple Watch's Swift (docs/wearos-plan.md
/// §3.5). Swift is the source: every expected value here is computed by `WatchRitual`,
/// `WatchSession`, the codecs and the copy tables, never typed by hand.
///
///     cd native-apple
///     MOUTHLIFE_WRITE_FIXTURES=1 swift test --filter WatchFixtureTests   # write the file
///     swift test                                                         # fails when it is stale
///
/// After writing it, run `node scripts/wear-copy.mjs --write` (the Kotlin copy table) and the
/// Wear OS unit tests (`./gradlew :wear:testDebugUnitTest`).
final class WatchFixtureTests: XCTestCase {
    static let fixtureURL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("tests/fixtures/watchRitual.json")

    func testTheFixtureFileIsCurrent() throws {
        let fixture = WatchFixture.build()
        let data = try JSONSerialization.data(withJSONObject: fixture, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
        if ProcessInfo.processInfo.environment["MOUTHLIFE_WRITE_FIXTURES"] == "1" {
            try FileManager.default.createDirectory(at: Self.fixtureURL.deletingLastPathComponent(), withIntermediateDirectories: true)
            try (data + Data("\n".utf8)).write(to: Self.fixtureURL)
            return
        }
        guard let onDisk = try? Data(contentsOf: Self.fixtureURL) else {
            return XCTFail("\(Self.fixtureURL.path) is missing: run MOUTHLIFE_WRITE_FIXTURES=1 swift test --filter WatchFixtureTests")
        }
        // compared as values, so number formatting cannot make it flaky
        let want = try JSONSerialization.jsonObject(with: data) as! NSDictionary
        let have = try JSONSerialization.jsonObject(with: onDisk) as! NSDictionary
        for key in want.allKeys as! [String] where want[key] as? NSObject != have[key] as? NSObject {
            XCTFail("tests/fixtures/watchRitual.json is stale in \"\(key)\": run MOUTHLIFE_WRITE_FIXTURES=1 swift test --filter WatchFixtureTests, then node scripts/wear-copy.mjs --write")
        }
        XCTAssertEqual(Set(want.allKeys as! [String]), Set(have.allKeys as! [String]), "top-level sections differ")
    }

    /// The scripts must exercise what the plan lists (§3.5), so a trimmed fixture cannot pass.
    func testTheFixtureCoversThePlannedCases() {
        let f = WatchFixture.build()
        let ritual = (f["ritual"] as! [[String: Any]]).map { $0["name"] as! String }
        let session = (f["session"] as! [[String: Any]]).map { $0["name"] as! String }
        XCTAssertGreaterThanOrEqual(ritual.count, 12)
        XCTAssertGreaterThanOrEqual(session.count, 14)
        let codec = f["codec"] as! [String: Any]
        XCTAssertGreaterThanOrEqual((codec["record"] as! [Any]).count, 15)
        XCTAssertGreaterThanOrEqual((codec["ack"] as! [Any]).count, 4)
        XCTAssertGreaterThanOrEqual((codec["settings"] as! [Any]).count, 4)
        let copy = f["copy"] as! [String: Any]
        XCTAssertEqual((copy["languages"] as! [String]), CoachLanguage.allCases.map(\.rawValue))
        let words = copy["watchWords"] as! [String: [String: String]]
        for lang in CoachLanguage.allCases {
            XCTAssertEqual(words[lang.rawValue]?.count, WatchWord.allCases.count)
            XCTAssertEqual((copy["wearWords"] as! [String: [String: String]])[lang.rawValue]?.count, WearWord.allCases.count)
        }
    }

    /// Every language has every Wear word, in its own row or through the documented fallback
    /// (`CoachLanguage.copyFallback`: Hong Kong lists only the words it writes differently from
    /// Taiwan), and never by dropping to English.
    func testEveryWearWordExistsInEveryLanguage() {
        for lang in CoachLanguage.allCases {
            for w in WearWord.allCases {
                XCTAssertNotNil(lang.value(w, in: WearCopy.table), "\(lang) \(w)")
            }
            if lang.copyFallback == nil {
                XCTAssertEqual(WearCopy.table[lang]?.count, WearWord.allCases.count, "\(lang) needs its own full row")
            }
        }
        XCTAssertEqual(WearCopy.word(.sendingToPhone, .german), "Wird ans Handy gesendet")
        XCTAssertEqual(WearCopy.word(.sendingToPhone, .chineseTraditional), "正在傳送到手機")
        XCTAssertEqual(WearCopy.word(.installOnPhone, .chineseTraditional), "請在手機上安裝 MouthLife")
        for w in WearWord.allCases {
            XCTAssertEqual(WearCopy.word(w, .chineseHongKong), WearCopy.word(w, .chineseTraditional), "zh-HK \(w) reads Taiwan's word")
        }
    }
    func testTheSystemDefaultPairsSayWhatSwiftPicks() {
        for pair in WatchFixture.systemDefaultPairs {
            XCTAssertEqual(CoachLanguage.detectSystemDefault(preferredLanguages: [pair[0]]).rawValue, pair[1], pair[0])
        }
    }
}

/// Builds the fixture as plain JSON values.
enum WatchFixture {
    static let t0 = 1_800_000_000.0
    static let sid = "6F1C2A4E-0B7D-4C3A-9E51-2D8F7A6B5C40"
    static var sessionUUID: UUID { UUID(uuidString: sid)! }

    static func build() -> [String: Any] {
        [
            "about": "Generated by native-apple/Tests/MouthLifeCoreTests/WatchFixtureTests.swift from the Apple Watch's Swift. Do not edit by hand: MOUTHLIFE_WRITE_FIXTURES=1 swift test --filter WatchFixtureTests. Times are seconds since 1970 (wire format); compare times and durations within 1e-6 and float fields (preEcho01, mouthwashProgress01) within 1e-5. In session 'ticks' steps the unforced 'checkpoint' effect after every tick is left out of 'effects', and 'cues' lists every cue `tick` returned; a single 'tick' step records its 'cue'.",
            "version": 1,
            "timings": timings(),
            "ritual": ritualScripts(),
            "phase": phaseSamples(),
            "session": sessionScripts(),
            "codec": codecCases(),
            "copy": copy(),
        ]
    }

    // MARK: - Encoding

    static func date(_ d: Date?) -> Any { d.map { $0.timeIntervalSince1970 } ?? NSNull() }
    static func opt(_ v: Any?) -> Any { v ?? NSNull() }

    static func cue(_ c: WatchCue?) -> Any {
        guard let c else { return NSNull() }
        switch c {
        case .awaitStart(let s): return "awaitStart:\(s.rawValue)"
        case .stageStart(let s): return "stageStart:\(s.rawValue)"
        case .surface: return "surface"
        case .quadrant: return "quadrant"
        case .countdown(let n): return "countdown:\(n)"
        case .flossHalfway: return "flossHalfway"
        case .rinseStep: return "rinseStep"
        case .done(let full): return full ? "done:full" : "done:partial"
        case .pause: return "pause"
        case .resume: return "resume"
        }
    }

    /// Everything a ritual holds: enough for the Kotlin twin to rebuild it (a checkpoint).
    static func ritualState(_ r: WatchRitual) -> [String: Any] {
        [
            "sessionId": r.sessionId.uuidString, "startedAt": r.startedAt.timeIntervalSince1970,
            "stage": r.stage.rawValue, "stageElapsed": r.stageElapsed, "brushedSec": r.brushedSec,
            "fullBrush": r.fullBrush, "floss": r.flossOutcome.rawValue, "rinse": r.rinseOutcome.rawValue,
            "includeRinse": r.includeRinse, "rinseSec": r.rinseSec, "paused": r.paused,
            "completedAt": date(r.completedAt), "waitingSince": date(r.waitingSince),
            "stageEndedAt": date(r.stageEndedAt), "brushingEndedAt": date(r.brushingEndedAt), "pausedAt": date(r.pausedAt),
        ]
    }

    static func phase(_ p: BrushPhaseState) -> [String: Any] {
        [
            "stage": p.stage.rawValue, "quadrant": p.quadrant.rawValue, "surface": p.surface.rawValue,
            "phaseIndex12": p.phaseIndex12, "phaseElapsedSec": p.phaseElapsedSec, "phaseDurationSec": p.phaseDurationSec,
            "countdownPip": opt(p.countdownPip), "preEcho01": Double(p.preEcho01),
            "upcomingQuadrantIndex": p.upcomingQuadrantIndex, "completedQuadrantsMask": p.completedQuadrantsMask,
            "flossIsUpper": p.flossIsUpper, "flossContactIndex": p.flossContactIndex, "flossStepIndex": p.flossStepIndex,
            "mouthwashStepIndex": p.mouthwashStepIndex, "mouthwashProgress01": Double(p.mouthwashProgress01),
        ]
    }

    static func derived(_ r: WatchRitual) -> [String: Any] {
        [
            "awaitingStart": r.awaitingStart, "stageLength": r.stageLength, "remainingSec": r.remainingSec,
            "countdownDigit": opt(r.countdownDigit), "timelineSec": r.timelineSec, "endKeepsNothing": r.endKeepsNothing,
            "phase": phase(r.phase), "record": r.record.map { $0.dictionary } ?? NSNull(),
        ]
    }

    static func snapshot(_ r: WatchRitual) -> [String: Any] {
        ["state": ritualState(r), "derived": derived(r)]
    }

    static func settingsDict(_ s: WatchPhoneSettings) -> [String: Any] { s.dictionary }

    // MARK: - Timings

    static func timings() -> [String: Any] {
        [
            "brushSec": WatchRitual.brushSec, "flossSec": WatchRitual.flossSec,
            "rinseSecDefault": GameConfig.brushAlongMouthwashBonusSec, "rinseSecMin": 6.0,
            "fullBrushGraceSec": GameConfig.brushAlongFullBrushGraceSec, "stageWaitSec": GameConfig.brushAlongStageWaitSec,
            "minBrushedSec": BrushCheckpoint.minBrushedSec, "resumeWindowSec": WatchSession.resumeWindow,
            "outboxLimit": WatchSession.outboxLimit, "outboxMaxAgeSec": WatchSession.outboxMaxAge,
            "maxTickSec": WatchSession.maxTickSec, "armTimeoutSec": WatchSession.armTimeoutSec,
            "projectMaxSec": 90.0, "recordIdMaxLength": 64, "recordVersion": WatchBrushRecord.currentVersion,
            "ledgerKeep": WatchImportLedger.keep, "backdateLimitSec": WatchImportLedger.backdateLimit,
        ]
    }

    // MARK: - Ritual scripts

    /// A ritual script being recorded: each op runs on the Swift ritual and stores what it gave.
    struct RitualScript {
        var r: WatchRitual
        var now: Double
        var steps: [[String: Any]] = []
        let name: String
        let initial: [String: Any]

        init(_ name: String, includeRinse: Bool, rinseSec: Double = 60) {
            self.name = name
            now = WatchFixture.t0
            r = WatchRitual(sessionId: WatchFixture.sessionUUID, startedAt: Date(timeIntervalSince1970: now), includeRinse: includeRinse, rinseSec: rinseSec)
            initial = ["sessionId": WatchFixture.sid, "startedAt": now, "includeRinse": includeRinse, "rinseSec": rinseSec]
        }

        private mutating func record(_ op: [String: Any], _ c: WatchCue?) {
            var step = op
            step["expect"] = ["cue": WatchFixture.cue(c), "ritual": WatchFixture.snapshot(r)] as [String: Any]
            steps.append(step)
        }

        /// One `advance(by:now:)`; `clock` moves the wall clock by `dt` first.
        mutating func advance(_ dt: Double, clock: Bool = true) {
            if clock { now += dt }
            let c = r.advance(by: dt, now: Date(timeIntervalSince1970: now))
            record(["op": "advance", "dt": dt, "now": now], c)
        }

        /// Many ticks (the pattern repeated) until `seconds` have gone; records every cue and the end.
        mutating func run(_ seconds: Double, pattern: [Double]) {
            var cues: [Any] = []
            var left = seconds
            var i = 0
            while left > 1e-9 {
                let dt = min(pattern[i % pattern.count], left)
                now += dt
                if let c = r.advance(by: dt, now: Date(timeIntervalSince1970: now)) { cues.append(WatchFixture.cue(c)) }
                left -= dt
                i += 1
            }
            steps.append(["op": "run", "seconds": seconds, "pattern": pattern,
                          "expect": ["cues": cues, "now": now, "ritual": WatchFixture.snapshot(r)] as [String: Any]])
        }

        mutating func wait(_ seconds: Double) {
            now += seconds
            steps.append(["op": "wait", "seconds": seconds, "expect": ["now": now] as [String: Any]])
        }

        mutating func tap(_ op: String) {
            let d = Date(timeIntervalSince1970: now)
            let c: WatchCue?
            switch op {
            case "next": c = r.next(now: d)
            case "skipToFloss": c = r.skipToFloss(now: d)
            case "start": c = r.start()
            case "skip": c = r.skip(now: d)
            case "end": c = r.end(now: d)
            case "pause": c = r.setPaused(true, now: d)
            case "resume": c = r.setPaused(false, now: d)
            case "expire": c = r.expireWaitIfStale(now: d)
            default: fatalError(op)
            }
            record(["op": op, "now": now], c)
        }

        mutating func project(_ seconds: Double) {
            steps.append(["op": "project", "seconds": seconds, "expect": ["ritual": WatchFixture.snapshot(r.projected(by: seconds))] as [String: Any]])
        }

        var json: [String: Any] { ["name": name, "init": initial, "steps": steps] }
    }

    static func ritualScripts() -> [[String: Any]] {
        var out: [[String: Any]] = []

        var a = RitualScript("a full ritual with rinse in 0.1 s ticks", includeRinse: true, rinseSec: 60)
        a.run(120, pattern: [0.1])
        a.wait(20)
        a.tap("start")
        a.run(45, pattern: [0.1])
        a.wait(5)
        a.tap("start")
        a.run(60, pattern: [0.1])
        out.append(a.json)

        var b = RitualScript("lumpy ticks never play a backlog", includeRinse: true, rinseSec: 30)
        b.run(125, pattern: [0.25, 2.5, 0.75, 1.5, 0.1, 2.0])
        b.tap("start")
        b.run(50, pattern: [2.5, 0.3, 1.7])
        b.tap("start")
        b.run(31, pattern: [1.25, 2.5])
        out.append(b.json)

        var c = RitualScript("a late tick plays one cue, the newest", includeRinse: false)
        c.advance(9.5)
        c.advance(1.0)
        c.advance(26.5)
        c.advance(3)
        c.advance(0.5)
        out.append(c.json)

        var d = RitualScript("pause stops the clock and bad ticks are ignored", includeRinse: false)
        d.advance(5)
        d.tap("pause")
        d.advance(3)
        d.project(30)
        d.tap("pause")
        d.tap("resume")
        d.advance(0, clock: false)
        d.advance(-1, clock: false)
        d.advance(2)
        d.tap("resume")
        out.append(d.json)

        var e = RitualScript("Done or Skip while paused lands on the next Start card", includeRinse: true, rinseSec: 30)
        e.run(120, pattern: [0.5])
        e.tap("start")
        e.run(10, pattern: [0.5])
        e.tap("pause")
        e.wait(40)
        e.tap("next")
        e.wait(3)
        e.tap("skip")
        out.append(e.json)

        var f = RitualScript("a Start card waits, then finishes the brush dated when the last stage ended", includeRinse: true)
        f.run(120, pattern: [1])
        f.advance(1)
        f.wait(598)
        f.tap("expire")
        f.wait(1)
        f.tap("expire")
        f.tap("expire")
        out.append(f.json)

        var g = RitualScript("a Start card left up finishes on the next tick, and rinse off ends after floss", includeRinse: false)
        g.run(120, pattern: [2])
        g.tap("start")
        g.run(45, pattern: [2.5])
        g.tap("start")
        out.append(g.json)

        var h = RitualScript("floss can be started early while brushing", includeRinse: true)
        h.advance(5)
        h.tap("skipToFloss")
        h.run(45, pattern: [0.5])
        h.tap("skip")
        out.append(h.json)

        var i = RitualScript("End from a pause ends at the pause; Skip and End record what was left out", includeRinse: true)
        i.run(60, pattern: [0.5])
        i.tap("pause")
        i.wait(300)
        i.tap("end")
        i.tap("end")
        i.tap("next")
        out.append(i.json)

        var j = RitualScript("End keeps nothing in the first twenty seconds of brushing", includeRinse: false)
        j.run(19.5, pattern: [0.5])
        j.advance(0.5)
        j.run(97.5, pattern: [0.5])
        j.advance(0.5)
        j.tap("end")
        out.append(j.json)

        var k = RitualScript("a short rinse is held to six seconds", includeRinse: true, rinseSec: 2)
        k.run(120, pattern: [0.5])
        k.tap("start")
        k.run(45, pattern: [0.5])
        k.tap("start")
        k.run(6, pattern: [0.5])
        out.append(k.json)

        var l = RitualScript("taps that do not apply change nothing", includeRinse: true)
        l.tap("next")
        l.tap("start")
        l.tap("skip")
        l.tap("expire")
        // projections stay inside the stage: one that crosses a stage end dates it by the wall clock
        l.project(200)
        l.project(-5)
        l.advance(30)
        l.project(85)
        l.run(90, pattern: [1])
        l.tap("pause")
        l.tap("next")
        l.tap("skipToFloss")
        l.tap("start")
        l.run(45, pattern: [1])
        l.tap("skip")
        l.tap("end")
        l.tap("end")
        l.tap("pause")
        l.advance(1)
        out.append(l.json)

        var m = RitualScript("a full brush from the same grace as the phone", includeRinse: false)
        m.run(117.5, pattern: [0.5])
        m.tap("skipToFloss")
        m.tap("end")
        out.append(m.json)

        var n = RitualScript("a full brush just short of the grace is a good try", includeRinse: false)
        n.run(117.9, pattern: [0.1])
        n.tap("end")
        out.append(n.json)

        return out
    }

    // MARK: - Phase samples

    static func phaseSamples() -> [[String: Any]] {
        var out: [[String: Any]] = []
        func add(_ t: Double, _ stage: PacerStage, _ rinse: Double = 60) {
            out.append(["elapsedSec": t, "stage": stage.rawValue, "mouthwashDurationSec": rinse,
                        "expect": phase(BrushPhaseState.evaluate(elapsedSec: t, stage: stage, mouthwashDurationSec: rinse))])
        }
        for t in [-1.0, 0, 6.9, 7.2, 9.3, 9.95, 10, 27.5, 29.2, 29.97, 30, 59.99, 61, 89.2, 99.5, 119.2, 119.999, 120, 150] {
            add(t, .brushing)
        }
        for t in [100.0, 120, 121.1, 125.3, 129.9, 139.5, 141.7, 142.4, 142.5, 143, 150, 158.7, 164.4, 165, 170] {
            add(t, .flossBonus)
        }
        for (t, rinse) in [(165.0, 60.0), (175.3, 60), (182.5, 60), (185, 60), (205.2, 60), (224.99, 60), (240, 60),
                           (165, 30), (172.1, 30), (180, 30), (194.5, 30), (165, 6), (167.05, 6), (171, 6), (165, 2)] {
            add(t, .mouthwashBonus, rinse)
        }
        return out
    }

    // MARK: - Session scripts

    static func effect(_ e: WatchSessionEffect) -> String? {
        switch e {
        case .show: return "show"
        case .reveal: return "reveal"
        case .haptic(let h): return "haptic:\(h.rawValue)"
        case .speak(.brush): return "speak:brush"
        case .speak(.quadrant(let q)): return "speak:quadrant:\(q.rawValue)"
        case .speak(.floss): return "speak:floss"
        case .speak(.rinse): return "speak:rinse"
        case .speak(.done): return "speak:done"
        case .stopVoice: return "stopVoice"
        case .run: return "run"
        case .stopClock: return "stopClock"
        case .endRuntime: return "endRuntime"
        case .endRuntimeSoon: return "endRuntimeSoon"
        case .checkpoint(let force): return force ? "checkpoint:force" : "checkpoint"
        case .clearCheckpoint: return "clearCheckpoint"
        case .saveOutbox: return "saveOutbox"
        case .saveSettings: return "saveSettings"
        case .flushOutbox: return "flushOutbox"
        case .armTimer: return "armTimer"
        case .cancelArmTimer: return "cancelArmTimer"
        case .note: return nil // the diary only
        }
    }

    static func sessionState(_ s: WatchSession) -> [String: Any] {
        [
            "engine": s.engine.map { ritualState($0) } ?? NSNull(),
            "resumable": s.resumable.map { ritualState($0) } ?? NSNull(),
            "ack": s.ack.map { $0.dictionary } ?? NSNull(),
            "outbox": s.outbox.map { $0.dictionary },
            "showControls": s.showControls,
            "armed": s.armed?.rawValue ?? NSNull(),
            "settings": s.settings.dictionary,
            "companionInstalled": s.companionInstalled,
        ]
    }

    struct SessionScript {
        var s = WatchSession()
        var now = WatchFixture.t0
        var steps: [[String: Any]] = []
        let name: String

        init(_ name: String) { self.name = name }

        private mutating func record(_ event: [String: Any], _ fx: [WatchSessionEffect], cues: (key: String, value: Any)? = nil) {
            var step = event
            step["now"] = now
            var expect: [String: Any] = ["effects": fx.compactMap(WatchFixture.effect), "state": WatchFixture.sessionState(s)]
            if let cues { expect[cues.key] = cues.value }
            step["expect"] = expect
            steps.append(step)
        }

        mutating func send(_ e: WatchSessionEvent) {
            // a tick goes through `tick(gap:now:)` (what `handle` does) so its cue is recorded too
            if case .tick(let gap) = e {
                let (cue, fx) = s.tick(gap: gap, now: Date(timeIntervalSince1970: now))
                record(["event": WatchFixture.event(e)], fx, cues: ("cue", WatchFixture.cue(cue)))
                return
            }
            let fx = s.handle(e, now: Date(timeIntervalSince1970: now))
            record(["event": WatchFixture.event(e)], fx)
        }

        mutating func wait(_ seconds: Double) {
            now += seconds
            steps.append(["event": ["type": "wait", "seconds": seconds] as [String: Any], "now": now])
        }

        /// Ticks of `step` seconds (the wall clock moving with them) until `seconds` have gone.
        mutating func ticks(_ seconds: Double, step: Double = 0.5) {
            var fx: [WatchSessionEffect] = []
            var cues: [Any] = []
            var left = seconds
            while left > 1e-9 {
                let dt = min(step, left)
                now += dt
                let (cue, tickFx) = s.tick(gap: dt, now: Date(timeIntervalSince1970: now))
                if let cue { cues.append(WatchFixture.cue(cue)) }
                fx += tickFx.filter { $0 != .checkpoint(force: false) }
                left -= dt
            }
            record(["event": ["type": "ticks", "seconds": seconds, "step": step] as [String: Any]], fx, cues: ("cues", cues))
        }

        var json: [String: Any] { ["name": name, "steps": steps] }
    }

    static func event(_ e: WatchSessionEvent) -> [String: Any] {
        switch e {
        case .start(let id): return ["type": "start", "sessionId": id.uuidString]
        case .resume: return ["type": "resume"]
        case .togglePause: return ["type": "togglePause"]
        case .tapStart: return ["type": "tapStart"]
        case .tapNext: return ["type": "tapNext"]
        case .tapFloss: return ["type": "tapFloss"]
        case .tapSkip: return ["type": "tapSkip"]
        case .tapEnd: return ["type": "tapEnd"]
        case .openControls: return ["type": "openControls"]
        case .closeControls: return ["type": "closeControls"]
        case .close: return ["type": "close"]
        case .armExpired: return ["type": "armExpired"]
        case .cameForward: return ["type": "cameForward"]
        case .wentBackground(let running): return ["type": "wentBackground", "runtimeRunning": running]
        case .tick(let gap): return ["type": "tick", "gap": gap]
        case .runtimeEnded: return ["type": "runtimeEnded"]
        case let .loaded(settings, outbox, checkpoint, savedAt):
            return ["type": "loaded", "settings": settings.map { $0.dictionary } ?? NSNull(),
                    "outbox": outbox.map { $0.map(\.dictionary) } ?? NSNull(),
                    "checkpoint": checkpoint.map { ritualState($0) } ?? NSNull(), "savedAt": opt(savedAt)]
        case .companion(let installed): return ["type": "companion", "installed": installed]
        case .settings(let s): return ["type": "settings", "settings": s.dictionary]
        case .ack(let a): return ["type": "ack", "ack": a.dictionary]
        }
    }

    static func settings(rinse: Bool, rinseSec: Double = 60, rev: Double, lang: CoachLanguage? = nil, voice: Bool? = nil) -> WatchSessionEvent {
        .settings(WatchPhoneSettings(includeRinse: rinse, rinseSec: rinseSec, language: lang, revision: rev, voiceCoach: voice))
    }

    static func rec(_ id: String, at: Double, brushed: Double = 120) -> WatchBrushRecord {
        WatchBrushRecord(sessionId: id, brushedSec: brushed, floss: .timed, rinse: .notOffered, rinseOffered: false, completedAt: Date(timeIntervalSince1970: at))
    }

    /// A ritual run on its own (for checkpoints a script loads).
    static func ritual(rinse: Bool, seconds: Double, pattern: Double = 0.5) -> (WatchRitual, Double) {
        var r = WatchRitual(sessionId: sessionUUID, startedAt: Date(timeIntervalSince1970: t0), includeRinse: rinse)
        var now = t0
        var left = seconds
        while left > 1e-9 {
            let dt = min(pattern, left)
            now += dt
            _ = r.advance(by: dt, now: Date(timeIntervalSince1970: now))
            left -= dt
        }
        return (r, now)
    }

    static func sessionScripts() -> [[String: Any]] {
        let id = sessionUUID
        var out: [[String: Any]] = []

        var a = SessionScript("start, quarters, pause and resume, End keeps a good try, the answer is shown")
        a.send(settings(rinse: false, rev: 1))
        a.send(.companion(installed: true))
        a.send(.start(sessionId: id))
        a.ticks(31)
        a.send(.togglePause)
        a.wait(5)
        a.send(.togglePause)
        a.send(.openControls)
        a.send(.tapEnd)
        a.send(.tapEnd)
        // a pause tap that lands as the ritual ends runs nothing
        a.send(.togglePause)
        a.send(.ack(WatchBrushAck(sessionId: id.uuidString, ionsAwarded: 30, stampAwarded: true, fullReward: false)))
        a.send(.close)
        out.append(a.json)

        var b = SessionScript("End under twenty seconds drops the brush")
        b.send(settings(rinse: true, rev: 1))
        b.send(.start(sessionId: id))
        b.ticks(10)
        b.send(.openControls)
        b.send(.tapEnd)
        b.send(.tapEnd)
        out.append(b.json)

        var c = SessionScript("early Floss under twenty seconds starts floss at once")
        c.send(settings(rinse: true, rev: 1))
        c.send(.start(sessionId: id))
        c.ticks(5)
        c.send(.openControls)
        c.send(.tapFloss)
        c.send(.tapFloss)
        c.ticks(45)
        c.send(.tapStart)
        c.ticks(60)
        out.append(c.json)

        var d = SessionScript("Done earns the floss bonus, Skip leaves the rinse out")
        d.send(settings(rinse: true, rinseSec: 30, rev: 1))
        d.send(.start(sessionId: id))
        d.ticks(120)
        d.send(.tapStart)
        d.ticks(10)
        d.send(.openControls)
        d.send(.tapNext)
        d.send(.tapNext)
        d.wait(30)
        d.send(.tapSkip)
        d.send(.tapSkip)
        out.append(d.json)

        var e = SessionScript("an armed control times out, and another control re-arms instead of acting")
        e.send(.start(sessionId: id))
        e.ticks(30)
        e.send(.openControls)
        e.send(.tapEnd)
        e.send(.armExpired)
        e.send(.tapEnd)
        e.send(.tapFloss)
        e.send(.closeControls)
        e.send(.openControls)
        e.send(.tapSkip)
        e.send(.tapSkip)
        out.append(e.json)

        var f = SessionScript("a stage ending disarms a control armed for it")
        f.send(settings(rinse: false, rev: 1))
        f.send(.start(sessionId: id))
        f.ticks(120)
        f.send(.tapStart)
        f.ticks(44)
        f.send(.openControls)
        f.send(.tapSkip)
        f.ticks(1.5)
        out.append(f.json)

        var g = SessionScript("going away without the runtime pauses, the runtime ending pauses, close goes back to Ready")
        g.send(.start(sessionId: id))
        g.ticks(12)
        g.send(.wentBackground(runtimeRunning: true))
        g.send(.wentBackground(runtimeRunning: false))
        g.send(.wentBackground(runtimeRunning: false))
        g.send(.togglePause)
        g.ticks(3)
        g.send(.runtimeEnded)
        g.send(.runtimeEnded)
        g.send(.close)
        g.send(.tick(gap: 0.1))
        g.send(.runtimeEnded)
        out.append(g.json)

        let (mid, midAt) = ritual(rinse: false, seconds: 50)
        var h = SessionScript("a checkpoint resumes paused at the time it was saved, within thirty minutes")
        h.now = midAt + 29 * 60
        h.send(.loaded(settings: WatchPhoneSettings(includeRinse: false, revision: 3), outbox: [], checkpoint: mid, savedAt: midAt))
        h.send(.resume)
        h.ticks(2)
        out.append(h.json)

        var i = SessionScript("a checkpoint older than thirty minutes, or with no save time, is cleared")
        i.now = midAt + 31 * 60
        i.send(.loaded(settings: nil, outbox: nil, checkpoint: mid, savedAt: midAt))
        i.send(.resume)
        i.send(.loaded(settings: nil, outbox: nil, checkpoint: mid, savedAt: nil))
        out.append(i.json)

        let (card, cardAt) = ritual(rinse: true, seconds: 120)
        var j = SessionScript("a stale Start card on load is finished and queued, dated when brushing ended")
        j.now = cardAt + 601
        j.send(.loaded(settings: nil, outbox: [rec("other", at: cardAt - 100)], checkpoint: card, savedAt: cardAt))
        j.send(.companion(installed: true))
        out.append(j.json)

        var flossing = card
        _ = flossing.start()
        _ = flossing.advance(by: 5, now: Date(timeIntervalSince1970: cardAt + 5))
        var j2 = SessionScript("floss cut short and too old to resume is finished and queued, dated when it was last saved")
        j2.now = cardAt + 5 + 31 * 60
        j2.send(.loaded(settings: nil, outbox: [rec("other", at: cardAt - 100)], checkpoint: flossing, savedAt: cardAt + 5))
        j2.send(.companion(installed: true))
        out.append(j2.json)
        var j3 = SessionScript("floss cut short with no save time is dated when brushing ended")
        j3.now = cardAt + 5 + 31 * 60
        j3.send(.loaded(settings: nil, outbox: nil, checkpoint: flossing, savedAt: nil))
        out.append(j3.json)

        var k = SessionScript("a Start card checkpoint comes back to its card, then goes stale on its own")
        k.now = cardAt + 60
        k.send(.loaded(settings: nil, outbox: nil, checkpoint: card, savedAt: cardAt))
        k.send(.resume)
        k.wait(600)
        k.send(.cameForward)
        out.append(k.json)

        var l = SessionScript("a resumable Start card that went stale is sent on the next look, and on Resume")
        l.now = cardAt + 60
        l.send(.loaded(settings: nil, outbox: nil, checkpoint: card, savedAt: cardAt))
        l.wait(600)
        l.send(.cameForward)
        var l2 = SessionScript("a resumable Start card resumed after the wait is finished and shown")
        l2.now = cardAt + 60
        l2.send(.loaded(settings: nil, outbox: nil, checkpoint: card, savedAt: cardAt))
        l2.wait(600)
        l2.send(.resume)
        l2.send(.ack(WatchBrushAck(sessionId: id.uuidString, ionsAwarded: 50, stampAwarded: false, fullReward: true)))
        out.append(l.json)
        out.append(l2.json)

        var m = SessionScript("tapping Start on a card left up too long finishes the brush instead")
        m.send(settings(rinse: false, rev: 1))
        m.send(.start(sessionId: id))
        m.ticks(120)
        m.wait(600)
        m.send(.tapStart)
        m.send(.tapStart)
        out.append(m.json)

        var n = SessionScript("the outbox keeps the newest fifty, a month at most, no duplicates; an answer retires its brush")
        let many = (0..<60).map { rec("s\($0)", at: t0 - 3600 + Double($0)) } + [rec("old", at: t0 - 31 * 86_400), rec(id.uuidString, at: t0 - 50)]
        n.send(.loaded(settings: nil, outbox: many, checkpoint: card, savedAt: cardAt))
        n.send(.ack(WatchBrushAck(sessionId: "s10", ionsAwarded: 5, stampAwarded: false, fullReward: true)))
        n.send(.ack(WatchBrushAck(sessionId: "nobody", ionsAwarded: 5, stampAwarded: false, fullReward: true)))
        n.send(.start(sessionId: UUID(uuidString: "6F1C2A4E-0B7D-4C3A-9E51-2D8F7A6B5C41")!))
        n.ticks(25)
        n.send(.tapEnd)
        n.send(.tapEnd)
        out.append(n.json)

        var o = SessionScript("settings: older revisions are ignored, the voice switch silences words but not taps")
        o.send(settings(rinse: true, rinseSec: 45, rev: 5, lang: .german, voice: false))
        o.send(settings(rinse: false, rev: 4))
        o.send(settings(rinse: true, rinseSec: 45, rev: 5, lang: .german, voice: false))
        o.send(.companion(installed: false))
        o.send(.start(sessionId: id))
        o.ticks(31)
        o.send(.openControls)
        o.send(.tapFloss)
        o.send(.tapFloss)
        o.send(settings(rinse: false, rev: 6, voice: true))
        o.ticks(45)
        out.append(o.json)

        var p = SessionScript("an interrupted brush already in the outbox is not offered again")
        let (done, doneAt) = { () -> (WatchRitual, Double) in
            var (r, at) = ritual(rinse: false, seconds: 60)
            _ = r.end(now: Date(timeIntervalSince1970: at))
            return (r, at)
        }()
        let (running, runningAt) = ritual(rinse: false, seconds: 40)
        p.now = doneAt + 60
        p.send(.loaded(settings: nil, outbox: [done.record!], checkpoint: running, savedAt: runningAt))
        p.send(.resume)
        p.send(.loaded(settings: nil, outbox: [], checkpoint: done, savedAt: doneAt))
        out.append(p.json)

        // a ritual paused while the app stays in memory expires thirty minutes after the pause
        func flossPaused(_ name: String, at start: Double = t0) -> SessionScript {
            var s = SessionScript(name)
            s.now = start
            s.send(settings(rinse: false, rev: 1))
            s.send(.start(sessionId: id))
            s.ticks(120)
            s.send(.tapStart)
            s.ticks(10)
            s.send(.togglePause)
            return s
        }

        var q = flossPaused("floss paused 31 minutes: the brush is sent, dated at the pause, and the watch is back at Ready")
        q.send(.openControls)
        q.send(.tapEnd)
        q.wait(31 * 60)
        q.send(.cameForward)
        q.send(.togglePause)
        out.append(q.json)

        // the pause falls a few minutes before a UTC midnight
        let midnight = (t0 / 86_400).rounded(.up) * 86_400
        var r = flossPaused("floss paused past midnight: Resume shows Done for the night before", at: midnight - 300)
        r.wait(9 * 3600)
        r.send(.togglePause)
        r.send(.togglePause)
        out.append(r.json)

        var t = SessionScript("brushing paused overnight is dropped")
        t.send(.start(sessionId: id))
        t.ticks(60)
        t.send(.runtimeEnded)
        t.wait(9 * 3600)
        t.send(.cameForward)
        t.send(.togglePause)
        out.append(t.json)

        var u = flossPaused("Resume 29:59 after the pause still resumes")
        u.wait(29 * 60 + 59)
        u.send(.cameForward)
        u.send(.togglePause)
        u.ticks(2)
        out.append(u.json)

        var v = flossPaused("Resume 30:01 after the pause does not resume")
        v.wait(30 * 60 + 1)
        v.send(.togglePause)
        v.ticks(1)
        out.append(v.json)

        var w = flossPaused("Skip pressed 30:01 after the pause, on controls opened before it ran out, sends the brush as it was")
        w.wait(29 * 60)
        w.send(.cameForward)
        w.send(.openControls)
        w.wait(61)
        w.send(.tapSkip)
        w.send(.tapSkip)
        out.append(w.json)

        var x = SessionScript("End pressed 30:01 after brushing was paused keeps nothing")
        x.send(.start(sessionId: id))
        x.ticks(60)
        x.send(.togglePause)
        x.wait(30 * 60 + 1)
        x.send(.tapEnd)
        x.send(.tapEnd)
        out.append(x.json)

        return out
    }

    // MARK: - Codec cases

    static func json(_ text: String) -> [String: Any] {
        try! JSONSerialization.jsonObject(with: Data(text.utf8)) as! [String: Any]
    }

    static func recordCase(_ input: String) -> [String: Any] {
        let d = json(input)
        guard let r = WatchBrushRecord(dictionary: d) else { return ["input": d, "expect": NSNull()] }
        let ri = r.rewardInputs
        return ["input": d, "expect": [
            "version": r.version, "sessionId": r.sessionId, "brushedSec": r.brushedSec, "floss": r.floss.rawValue,
            "rinse": r.rinse.rawValue, "rinseOffered": r.rinseOffered,
            "completedAt": r.completedAt.timeIntervalSince1970, "brushingEndedAt": date(r.brushingEndedAt),
            "completedAtMs": r.completedAt.timeIntervalSince1970 * 1000,
            "brushingEndedAtMs": r.brushingEndedAt.map { $0.timeIntervalSince1970 * 1000 } ?? NSNull(),
            "rewardInputs": ["withFloss": ri.withFloss, "withRinse": ri.withRinse, "fullBrush": ri.fullBrush, "rinseStepOff": ri.rinseStepOff],
            "dictionary": r.dictionary,
        ] as [String: Any]]
    }

    static func ackCase(_ input: String) -> [String: Any] {
        let d = json(input)
        guard let a = WatchBrushAck(dictionary: d) else { return ["input": d, "expect": NSNull()] }
        return ["input": d, "expect": ["sessionId": a.sessionId, "ionsAwarded": a.ionsAwarded, "stampAwarded": a.stampAwarded,
                                       "fullReward": a.fullReward, "dictionary": a.dictionary] as [String: Any]]
    }

    static func settingsCase(_ input: String) -> [String: Any] {
        let d = json(input)
        guard let s = WatchPhoneSettings(dictionary: d) else { return ["input": d, "expect": NSNull()] }
        return ["input": d, "expect": ["includeRinse": s.includeRinse, "rinseSec": s.rinseSec, "language": opt(s.language?.rawValue),
                                       "revision": s.revision, "voiceCoach": opt(s.voiceCoach), "dictionary": s.dictionary] as [String: Any]]
    }

    static func codecCases() -> [String: Any] {
        let ok = #""kind":"brush","v":1,"id":"6F1C2A4E-0B7D-4C3A-9E51-2D8F7A6B5C40","floss":"timed","rinse":"skipped","rinseOffered":true"#
        let id64 = String(repeating: "a", count: 64)
        let id65 = String(repeating: "a", count: 65)
        let records = [
            "{\(ok),\"brushed\":120,\"at\":1800000645.5,\"brushAt\":1800000120.25}",
            "{\(ok),\"brushed\":118.4,\"at\":1800000645.5}",
            "{\(ok),\"brushed\":117.9,\"at\":1800000645.5}",
            "{\(ok),\"brushed\":60,\"at\":1800000645.5,\"brushAt\":1800000700}",
            "{\(ok),\"brushed\":60,\"at\":1800000645.5,\"brushAt\":\"soon\"}",
            "{\(ok),\"brushed\":60,\"at\":1800000645.5,\"brushAt\":1800000645.5}",
            #"{"kind":"brush","v":2,"id":"x","brushed":30,"floss":"markedDone","rinse":"notOffered","rinseOffered":false,"at":1800000000,"extra":"ignored"}"#,
            #"{"kind":"brush","v":0,"id":"x","brushed":30,"floss":"timed","rinse":"notOffered","rinseOffered":false,"at":1800000000}"#,
            #"{"kind":"brush","id":"x","brushed":30,"floss":"timed","rinse":"notOffered","rinseOffered":false,"at":1800000000}"#,
            #"{"kind":"brush","v":1.5,"id":"x","brushed":30,"floss":"timed","rinse":"notOffered","rinseOffered":false,"at":1800000000}"#,
            #"{"kind":"brush","v":1,"id":"","brushed":30,"floss":"timed","rinse":"notOffered","rinseOffered":false,"at":1800000000}"#,
            "{\"kind\":\"brush\",\"v\":1,\"id\":\"\(id64)\",\"brushed\":30,\"floss\":\"timed\",\"rinse\":\"notOffered\",\"rinseOffered\":false,\"at\":1800000000}",
            "{\"kind\":\"brush\",\"v\":1,\"id\":\"\(id65)\",\"brushed\":30,\"floss\":\"timed\",\"rinse\":\"notOffered\",\"rinseOffered\":false,\"at\":1800000000}",
            #"{"kind":"brush","v":1,"id":"x","brushed":-5,"floss":"skipped","rinse":"skipped","rinseOffered":true,"at":1800000000}"#,
            #"{"kind":"brush","v":1,"id":"x","brushed":300,"floss":"timed","rinse":"timed","rinseOffered":true,"at":1800000000}"#,
            #"{"kind":"brush","v":1,"id":"x","brushed":"120","floss":"timed","rinse":"timed","rinseOffered":true,"at":1800000000}"#,
            #"{"kind":"brush","v":1,"id":"x","brushed":120,"floss":"bogus","rinse":"timed","rinseOffered":true,"at":1800000000}"#,
            #"{"kind":"brush","v":1,"id":"x","brushed":120,"floss":"timed","rinseOffered":true,"at":1800000000}"#,
            #"{"kind":"brush","v":1,"id":"x","brushed":120,"floss":"timed","rinse":"timed","at":1800000000}"#,
            #"{"kind":"brush","v":1,"id":"x","brushed":120,"floss":"timed","rinse":"timed","rinseOffered":true}"#,
            #"{"kind":"ack","v":1,"id":"x","brushed":120,"floss":"timed","rinse":"timed","rinseOffered":true,"at":1800000000}"#,
            #"{"kind":"brush","v":1,"id":"x","brushed":120,"floss":"pending","rinse":"timed","rinseOffered":false,"at":1800000000}"#,
            #"{"v":1,"id":"x","brushed":120,"floss":"timed","rinse":"timed","rinseOffered":true,"at":1800000000}"#,
        ]
        let acks = [
            #"{"kind":"ack","id":"x","ions":30,"stamp":true,"full":true}"#,
            #"{"kind":"ack","id":"x","ions":0}"#,
            #"{"kind":"ack","id":"x","ions":25.0,"stamp":false,"full":false,"seq":2}"#,
            #"{"kind":"ack","id":"x"}"#,
            #"{"kind":"brush","id":"x","ions":30}"#,
            #"{"kind":"ack","ions":30}"#,
        ]
        let settings = [
            #"{"kind":"settings","rinse":true,"rinseSec":45,"rev":1800000123,"lang":"ja","voice":false}"#,
            #"{"kind":"settings","rinse":false}"#,
            #"{"kind":"settings","rinse":true,"lang":"xx","rev":7}"#,
            #"{"kind":"settings","rinseSec":45}"#,
            #"{"kind":"ack","rinse":true}"#,
            #"{"kind":"settings","rinse":true,"voice":true,"lang":"de"}"#,
            // the Traditional Chinese codes carry a hyphen; only the coach's exact codes are a language
            #"{"kind":"settings","rinse":true,"rev":8,"lang":"zh-Hant"}"#,
            #"{"kind":"settings","rinse":false,"rev":9,"lang":"zh-HK","voice":true}"#,
            #"{"kind":"settings","rinse":true,"rev":10,"lang":"zh-TW"}"#,
        ]
        let revisions: [(Double, Double)] = [(0, 0), (5, t0 + 0.7), (t0 + 10, t0), (t0, t0), (t0 + 0.5, t0 + 0.9)]
        return [
            "record": records.map(recordCase),
            "ack": acks.map(ackCase),
            "settings": settings.map(settingsCase),
            "nextRevision": revisions.map { last, now in
                ["last": last, "now": now, "expect": WatchPhoneSettings.nextRevision(after: last, now: Date(timeIntervalSince1970: now))] as [String: Any]
            },
        ]
    }

    // MARK: - Copy

    /// One preferred language and the coach language it should pick (the fixture records what
    /// Swift picks; `testTheSystemDefaultPairsSayWhatSwiftPicks` keeps the second column honest).
    static let systemDefaultPairs: [[String]] = [
        ["en-US", "en"], ["es-MX", "es"], ["pt-BR", "pt"], ["zh-Hant-TW", "zh-Hant"], ["nl-NL", "en"], ["it", "en"],
        // which Chinese: script first, then region (HK, MO: zh-HK; TW: zh-Hant); Cantonese is zh-HK
        ["zh-Hans-CN", "zh"], ["zh-CN", "zh"], ["zh", "zh"], ["zh-SG", "zh"], ["zh-Hans-HK", "zh"],
        ["zh-TW", "zh-Hant"], ["zh_TW", "zh-Hant"], ["zh-Hant", "zh-Hant"], ["zh-Hant-HK", "zh-HK"],
        ["zh-HK", "zh-HK"], ["zh-MO", "zh-HK"], ["yue", "zh-HK"], ["yue-Hant-HK", "zh-HK"], ["cmn-Hant-TW", "zh-Hant"],
    ]

    static func copy() -> [String: Any] {
        var watchWords: [String: [String: String]] = [:]
        var wearWords: [String: [String: String]] = [:]
        var quadrants: [String: [String]] = [:]
        var spokenQuadrants: [String: [String]] = [:]
        var spokenStage: [String: [String: String]] = [:]
        var accessibility: [String: [String]] = [:]
        for lang in CoachLanguage.allCases {
            let l = lang.rawValue
            watchWords[l] = Dictionary(uniqueKeysWithValues: WatchWord.allCases.map { ($0.rawValue, WatchCopy.word($0, lang)) })
            wearWords[l] = Dictionary(uniqueKeysWithValues: WearWord.allCases.map { ($0.rawValue, WearCopy.word($0, lang)) })
            quadrants[l] = BrushQuadrant.allCases.map { BrushCoachCopy.quadrantLabel($0, lang: lang) }
            spokenQuadrants[l] = BrushQuadrant.allCases.map { WatchSpoken.quadrant($0).text(lang) }
            spokenStage[l] = ["brush": WatchSpoken.brush.text(lang), "floss": WatchSpoken.floss.text(lang),
                              "rinse": WatchSpoken.rinse.text(lang), "done": WatchSpoken.done.text(lang)]
            accessibility[l] = BrushQuadrant.allCases.flatMap { q in BrushSurface.allCases.map { WatchCopy.brushingAccessibility(q, $0, lang) } }
        }
        return [
            "languages": CoachLanguage.allCases.map(\.rawValue),
            "watchWords": watchWords,
            "wearWords": wearWords,
            "quadrantLabels": quadrants,
            "spokenQuadrant": spokenQuadrants,
            "spoken": spokenStage,
            "brushingAccessibility": accessibility,
            "systemDefault": systemDefaultPairs.map { pair in
                ["preferred": [pair[0]], "expect": CoachLanguage.detectSystemDefault(preferredLanguages: [pair[0]]).rawValue]
            } + [["preferred": ["nl-NL", "de-AT"], "expect": CoachLanguage.detectSystemDefault(preferredLanguages: ["nl-NL", "de-AT"]).rawValue]],
        ]
    }
}
