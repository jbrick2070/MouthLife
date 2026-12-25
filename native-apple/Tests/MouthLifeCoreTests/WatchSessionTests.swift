@testable import MouthLifeCore
import XCTest

/// The decisions `WatchController` makes, drawn out as the pure `WatchSession` reducer (Wear OS
/// plan §3.2 and §3.5): the same behaviour as before, now testable without a watch, and replayed
/// by the Wear OS app from `tests/fixtures/watchRitual.json`.
final class WatchSessionTests: XCTestCase {
    let t0 = Date(timeIntervalSince1970: 1_800_000_000)
    let id = UUID(uuidString: "00000000-0000-4000-8000-000000000001")!

    func started(rinse: Bool = false, voice: Bool? = nil) -> WatchSession {
        var s = WatchSession()
        _ = s.handle(.settings(WatchPhoneSettings(includeRinse: rinse, rinseSec: 60, revision: 1, voiceCoach: voice)), now: t0)
        _ = s.handle(.start(sessionId: id), now: t0)
        return s
    }

    /// Ticks the running ritual `seconds` on, in steps of `step`, with the wall clock moving too.
    func tick(_ s: inout WatchSession, _ seconds: Double, step: Double = 0.5, from start: Date) -> (Date, [WatchSessionEffect]) {
        var now = start
        var all: [WatchSessionEffect] = []
        var left = seconds
        while left > 1e-9 {
            let dt = min(step, left)
            now = now.addingTimeInterval(dt)
            all += s.handle(.tick(gap: dt), now: now)
            left -= dt
        }
        return (now, all)
    }

    func testStartBeginsABrushWithATapTheWordAndTheClock() {
        var s = WatchSession()
        _ = s.handle(.settings(WatchPhoneSettings(includeRinse: true, rinseSec: 30, revision: 1)), now: t0)
        let fx = s.handle(.start(sessionId: id), now: t0)
        XCTAssertEqual(fx, [.note("start"), .clearCheckpoint, .show, .haptic(.start), .speak(.brush), .run])
        XCTAssertEqual(s.engine?.sessionId, id)
        XCTAssertEqual(s.engine?.startedAt, t0)
        XCTAssertEqual(s.engine?.includeRinse, true)
        XCTAssertEqual(s.engine?.rinseSec, 30)
        XCTAssertNil(s.ack)
        XCTAssertNil(s.resumable)
    }

    func testThePhonesVoiceSwitchSilencesTheWordsNotTheTaps() {
        var s = WatchSession()
        _ = s.handle(.settings(WatchPhoneSettings(includeRinse: false, revision: 1, voiceCoach: false)), now: t0)
        XCTAssertEqual(s.handle(.start(sessionId: id), now: t0), [.note("start"), .clearCheckpoint, .show, .haptic(.start), .run])
    }

    func testAQuadrantTickTapsAndSaysItsNumber() {
        var s = started()
        let (_, fx) = tick(&s, 30, from: t0)
        XCTAssertTrue(fx.contains(.haptic(.directionUp)))
        XCTAssertTrue(fx.contains(.speak(.quadrant(.upperLeft))))
        XCTAssertEqual(s.engine?.stageElapsed ?? 0, 30, accuracy: 1e-9)
    }

    func testALongGapCountsAtMostTwoAndAHalfSeconds() {
        var s = started()
        _ = s.handle(.tick(gap: 40), now: t0.addingTimeInterval(40))
        XCTAssertEqual(s.engine?.stageElapsed ?? 0, 2.5, accuracy: 1e-9)
        _ = s.handle(.tick(gap: -3), now: t0.addingTimeInterval(41))
        XCTAssertEqual(s.engine?.stageElapsed ?? 0, 2.5, accuracy: 1e-9)
        XCTAssertEqual(WatchSession.tickStep(gap: 0.1), 0.1)
    }

    func testNextSkipAndEndNeedASecondTapAndTheArmTimesOut() {
        var s = started()
        let (now, _) = tick(&s, 30, from: t0)
        XCTAssertEqual(s.handle(.tapEnd, now: now), [.armTimer, .haptic(.click)])
        XCTAssertEqual(s.armed, .end)
        _ = s.handle(.armExpired, now: now)
        XCTAssertNil(s.armed)
        // a different control re-arms instead of acting
        _ = s.handle(.tapEnd, now: now)
        XCTAssertEqual(s.handle(.tapFloss, now: now), [.armTimer, .haptic(.click)])
        XCTAssertEqual(s.armed, .floss)
        XCTAssertEqual(s.engine?.stage, .brushing)
    }

    func testEndUnderTwentySecondsDropsTheBrush() {
        var s = started()
        let (now, _) = tick(&s, 10, from: t0)
        _ = s.handle(.openControls, now: now)
        _ = s.handle(.tapEnd, now: now)
        let fx = s.handle(.tapEnd, now: now)
        XCTAssertEqual(fx, [.cancelArmTimer, .note("end under 20 s: nothing kept"), .stopClock, .stopVoice,
                            .endRuntimeSoon, .clearCheckpoint, .show, .haptic(.stop)])
        XCTAssertNil(s.engine)
        XCTAssertTrue(s.outbox.isEmpty)
        XCTAssertFalse(s.showControls)
    }

    func testEndAfterTwentySecondsKeepsAGoodTryForThePhone() {
        var s = started()
        let (now, _) = tick(&s, 25, from: t0)
        _ = s.handle(.tapEnd, now: now)
        let fx = s.handle(.tapEnd, now: now)
        XCTAssertEqual(s.engine?.stage, .done)
        XCTAssertEqual(s.outbox.map(\.sessionId), [id.uuidString])
        XCTAssertEqual(fx, [.cancelArmTimer, .show, .haptic(.success), .speak(.done), .stopClock, .endRuntimeSoon,
                            .reveal, .saveOutbox, .clearCheckpoint, .flushOutbox])
    }

    func testEarlyFlossUnderTwentySecondsStartsFlossAtOnce() {
        var s = started()
        let (now, _) = tick(&s, 5, from: t0)
        _ = s.handle(.tapFloss, now: now)
        let fx = s.handle(.tapFloss, now: now)
        XCTAssertEqual(s.engine?.stage, .floss)
        XCTAssertEqual(s.engine?.awaitingStart, false)
        XCTAssertEqual(fx, [.cancelArmTimer, .show, .haptic(.start), .speak(.floss), .checkpoint(force: true), .run])
    }

    func testDoneEarnsTheBonusAndSkipDoesNot() {
        for (control, outcome) in [(WatchSessionEvent.tapNext, WatchStageOutcome.markedDone), (.tapSkip, .skipped)] {
            var s = started()
            var (now, _) = tick(&s, 120, from: t0)
            XCTAssertEqual(s.engine?.awaitingStart, true)
            _ = s.handle(.tapStart, now: now)
            (now, _) = tick(&s, 5, from: now)
            _ = s.handle(control, now: now)
            _ = s.handle(control, now: now)
            XCTAssertEqual(s.engine?.flossOutcome, outcome)
            XCTAssertEqual(s.outbox.count, 1)
        }
    }

    func testAStageEndingDisarmsAControlArmedForIt() {
        var s = started()
        var (now, _) = tick(&s, 120, from: t0)
        _ = s.handle(.tapStart, now: now)
        (now, _) = tick(&s, 44, from: now)
        _ = s.handle(.tapSkip, now: now)
        XCTAssertEqual(s.armed, .skip)
        let (_, fx) = tick(&s, 1.5, from: now)
        XCTAssertNil(s.armed)
        XCTAssertTrue(fx.contains(.cancelArmTimer))
        XCTAssertEqual(s.engine?.stage, .done)
    }

    func testAPauseTapAsTheRitualEndsRunsNothing() {
        var s = started()
        let (now, _) = tick(&s, 25, from: t0)
        _ = s.handle(.tapEnd, now: now)
        _ = s.handle(.tapEnd, now: now)
        XCTAssertEqual(s.engine?.stage, .done)
        XCTAssertEqual(s.handle(.togglePause, now: now), [.show])
        XCTAssertEqual(s.engine?.paused, false)
    }

    func testPauseLetsTheRuntimeGoAndSavesACheckpoint() {
        var s = started()
        let (now, _) = tick(&s, 12, from: t0)
        XCTAssertEqual(s.handle(.togglePause, now: now), [.show, .haptic(.stop), .stopClock, .stopVoice, .endRuntime, .checkpoint(force: true)])
        XCTAssertEqual(s.engine?.paused, true)
        XCTAssertEqual(s.handle(.togglePause, now: now), [.show, .haptic(.start), .run])
    }

    func testGoingAwayWithoutTheRuntimePausesOnlyARunningBrush() {
        var s = started()
        let (now, _) = tick(&s, 12, from: t0)
        XCTAssertEqual(s.handle(.wentBackground(runtimeRunning: true), now: now), [])
        XCTAssertEqual(s.handle(.wentBackground(runtimeRunning: false), now: now),
                       [.note("background without runtime: pausing"), .show, .stopClock, .stopVoice, .checkpoint(force: true)])
        XCTAssertEqual(s.engine?.pausedAt, now)
        XCTAssertEqual(s.handle(.wentBackground(runtimeRunning: false), now: now), [])
    }

    func testACheckpointResumesPausedAtTheTimeItWasSavedWithinThirtyMinutes() {
        var s = started()
        let (now, _) = tick(&s, 50, from: t0)
        let checkpoint = s.engine!
        let saved = now.timeIntervalSince1970
        var fresh = WatchSession()
        XCTAssertEqual(fresh.handle(.loaded(settings: nil, outbox: nil, checkpoint: checkpoint, savedAt: saved), now: now.addingTimeInterval(29 * 60)), [])
        XCTAssertEqual(fresh.resumable?.paused, true)
        XCTAssertEqual(fresh.resumable?.pausedAt, now)
        XCTAssertEqual(fresh.handle(.resume, now: now.addingTimeInterval(29 * 60)), [.show, .haptic(.start), .run])
        XCTAssertEqual(fresh.engine?.paused, false)

        var late = WatchSession()
        XCTAssertEqual(late.handle(.loaded(settings: nil, outbox: nil, checkpoint: checkpoint, savedAt: saved), now: now.addingTimeInterval(31 * 60)), [.clearCheckpoint])
        XCTAssertNil(late.resumable)
    }

    func testResumeRechecksTheSavedDeadlineAfterLoadingJustInTime() {
        var s = started()
        let (saved, _) = tick(&s, 50, from: t0)
        let deadline = saved.addingTimeInterval(WatchSession.resumeWindow)
        var fresh = WatchSession()
        _ = fresh.handle(.loaded(settings: nil, outbox: nil, checkpoint: s.engine, savedAt: saved.timeIntervalSince1970),
                         now: deadline.addingTimeInterval(-1))
        XCTAssertNotNil(fresh.resumable)
        var early = fresh
        XCTAssertTrue(early.handle(.resume, now: deadline.addingTimeInterval(-0.5)).contains(.run))
        XCTAssertEqual(fresh.handle(.resume, now: deadline), [.clearCheckpoint])
        XCTAssertNil(fresh.engine)
        XCTAssertNil(fresh.resumable)
        XCTAssertTrue(fresh.outbox.isEmpty)
    }

    func testResumeExpiryKeepsCompletedStagesAtTheCheckpointOrEarlierPause() throws {
        var s = started(rinse: true)
        let (brushed, _) = tick(&s, 120, from: t0)
        _ = s.handle(.tapStart, now: brushed)
        let (flossing, _) = tick(&s, 5, from: brushed)
        let floss = try XCTUnwrap(s.engine)
        let (flossed, _) = tick(&s, 40, from: flossing)
        _ = s.handle(.tapStart, now: flossed)
        let (paused, _) = tick(&s, 5, from: flossed)
        _ = s.handle(.togglePause, now: paused)
        let rinse = try XCTUnwrap(s.engine)

        for (checkpoint, saved, expectedEnd) in [(floss, flossing, flossing), (rinse, paused.addingTimeInterval(2), paused)] {
            let deadline = saved.addingTimeInterval(WatchSession.resumeWindow)
            for event in [WatchSessionEvent.resume, .cameForward] {
                var fresh = WatchSession()
                _ = fresh.handle(.loaded(settings: nil, outbox: nil, checkpoint: checkpoint, savedAt: saved.timeIntervalSince1970),
                                 now: deadline.addingTimeInterval(-1))
                XCTAssertNotNil(fresh.resumable)
                let fx = fresh.handle(event, now: deadline.addingTimeInterval(1))
                XCTAssertNil(fresh.resumable)
                XCTAssertFalse(fx.contains(.run))
                XCTAssertTrue(fx.contains(.clearCheckpoint))
                XCTAssertTrue(fx.contains(.saveOutbox))
                XCTAssertTrue(fx.contains(.flushOutbox))
                XCTAssertEqual(fresh.engine?.stage, event == .resume ? .done : nil)
                _ = fresh.handle(.resume, now: deadline.addingTimeInterval(2))
                XCTAssertEqual(fresh.outbox.count, 1)
                let record = try XCTUnwrap(fresh.outbox.first)
                XCTAssertEqual(record.completedAt, expectedEnd)
                XCTAssertEqual(record.brushingEndedAt, brushed)
                XCTAssertEqual(record.floss, checkpoint.stage == .rinse ? .timed : .skipped)
                XCTAssertEqual(record.rinse, .skipped)
            }
        }
    }

    func testAStaleStartCardOnLoadIsFinishedAndQueued() {
        var s = started()
        let (now, _) = tick(&s, 120, from: t0)
        XCTAssertEqual(s.engine?.awaitingStart, true)
        var fresh = WatchSession()
        let fx = fresh.handle(.loaded(settings: nil, outbox: nil, checkpoint: s.engine, savedAt: now.timeIntervalSince1970), now: now.addingTimeInterval(601))
        XCTAssertEqual(fx, [.saveOutbox, .clearCheckpoint])
        XCTAssertEqual(fresh.outbox.first?.sessionId, id.uuidString)
        XCTAssertEqual(fresh.outbox.first?.completedAt.timeIntervalSince1970 ?? 0, now.timeIntervalSince1970, accuracy: 1e-6)
        XCTAssertNil(fresh.resumable)
    }

    func testABrushCutShortDuringFlossIsSentWhenItIsTooOldToResume() {
        var s = started()
        var (now, _) = tick(&s, 120, from: t0)
        let brushed = now
        _ = s.handle(.tapStart, now: now)
        (now, _) = tick(&s, 5, from: now)
        XCTAssertEqual(s.engine?.stage, .floss)
        XCTAssertEqual(s.engine?.awaitingStart, false)
        for savedAt in [now.timeIntervalSince1970, nil] {
            var fresh = WatchSession()
            let fx = fresh.handle(.loaded(settings: nil, outbox: nil, checkpoint: s.engine, savedAt: savedAt), now: now.addingTimeInterval(86_400))
            XCTAssertEqual(fx, [.saveOutbox, .clearCheckpoint])
            let record = fresh.outbox.first
            XCTAssertEqual(fresh.outbox.count, 1)
            XCTAssertEqual(record?.rewardInputs.fullBrush, true)
            XCTAssertEqual(record?.floss, .skipped)
            // the day it was brushed, not the day the app was opened again
            XCTAssertEqual(record?.completedAt.timeIntervalSince1970 ?? 0, savedAt ?? brushed.timeIntervalSince1970, accuracy: 1e-6)
            XCTAssertEqual(record?.brushingEndedAt?.timeIntervalSince1970 ?? 0, brushed.timeIntervalSince1970, accuracy: 1e-6)
            XCTAssertNil(fresh.resumable)
        }
    }

    /// Brushed for 2:00, 10 s into floss, then paused; returns when brushing ended and when it paused.
    private func flossPaused() -> (WatchSession, brushed: Date, paused: Date) {
        var s = started()
        let (brushed, _) = tick(&s, 120, from: t0)
        _ = s.handle(.tapStart, now: brushed)
        let (paused, _) = tick(&s, 10, from: brushed)
        _ = s.handle(.togglePause, now: paused)
        return (s, brushed, paused)
    }

    func testABrushPausedInMemoryForHalfAnHourIsSentDatedAtThePause() {
        for (event, shown) in [(WatchSessionEvent.cameForward, nil), (.togglePause, WatchRitualStage.done)] {
            let waits: [TimeInterval] = [WatchSession.resumeWindow, 31 * 60, 9 * 3600]
            for away in waits {
                var (s, brushed, paused) = flossPaused()
                _ = s.handle(.openControls, now: paused)
                _ = s.handle(.tapEnd, now: paused)
                let fx = s.handle(event, now: paused.addingTimeInterval(away))
                XCTAssertEqual(s.engine?.stage, shown)
                XCTAssertNil(s.armed)
                XCTAssertFalse(s.showControls)
                XCTAssertEqual(s.outbox.count, 1)
                XCTAssertEqual(s.outbox.first?.completedAt, paused)
                XCTAssertEqual(s.outbox.first?.brushingEndedAt, brushed)
                XCTAssertEqual(s.outbox.first?.floss, .skipped)
                XCTAssertTrue(fx.contains(.show))
                XCTAssertTrue(fx.contains(.saveOutbox))
                XCTAssertTrue(fx.contains(.clearCheckpoint))
                XCTAssertTrue(fx.contains(.cancelArmTimer))
                XCTAssertFalse(fx.contains(.run))
                _ = s.handle(.togglePause, now: paused.addingTimeInterval(away + 1))
                XCTAssertEqual(s.outbox.count, 1)
            }
        }
    }

    func testBrushingPausedOvernightIsDropped() {
        for event in [WatchSessionEvent.cameForward, .togglePause] {
            var s = started()
            let (now, _) = tick(&s, 60, from: t0)
            _ = s.handle(.runtimeEnded, now: now)
            let fx = s.handle(event, now: now.addingTimeInterval(9 * 3600))
            XCTAssertNil(s.engine)
            XCTAssertTrue(s.outbox.isEmpty)
            XCTAssertTrue(fx.contains(.clearCheckpoint))
            XCTAssertTrue(fx.contains(.show))
            XCTAssertFalse(fx.contains(.run))
        }
    }

    func testAPauseShorterThanHalfAnHourStillResumes() {
        var (s, _, paused) = flossPaused()
        let back = paused.addingTimeInterval(29 * 60 + 59)
        XCTAssertEqual(s.handle(.cameForward, now: back), [.flushOutbox])
        XCTAssertEqual(s.engine?.paused, true)
        XCTAssertEqual(s.handle(.togglePause, now: back), [.show, .haptic(.start), .run])
        XCTAssertEqual(s.engine?.stage, .floss)
        XCTAssertTrue(s.outbox.isEmpty)
    }

    func testTheOutboxKeepsTheNewestFiftyAMonthAtMostWithoutDuplicates() {
        func record(_ n: Int, daysAgo: Double) -> WatchBrushRecord {
            WatchBrushRecord(sessionId: "s\(n)", brushedSec: 120, floss: .timed, rinse: .notOffered, rinseOffered: false,
                             completedAt: t0.addingTimeInterval(-daysAgo * 86_400))
        }
        var s = WatchSession()
        let old = (0..<60).map { record($0, daysAgo: 0.5) } + [record(99, daysAgo: 31)]
        _ = s.handle(.loaded(settings: nil, outbox: old, checkpoint: nil, savedAt: nil), now: t0)
        XCTAssertEqual(s.outbox.count, 50)
        XCTAssertEqual(s.outbox.first?.sessionId, "s10")
        XCTAssertFalse(s.outbox.contains { $0.sessionId == "s99" })
        // an ack retires its record; a record for a brush already queued is not queued twice
        XCTAssertEqual(s.handle(.ack(WatchBrushAck(sessionId: "s10", ionsAwarded: 5, stampAwarded: false, fullReward: true)), now: t0), [.saveOutbox])
        XCTAssertEqual(s.outbox.count, 49)
        XCTAssertNil(s.ack)
    }

    func testAnAckForTheShownBrushIsShown() {
        var s = started()
        let (now, _) = tick(&s, 25, from: t0)
        _ = s.handle(.tapEnd, now: now)
        _ = s.handle(.tapEnd, now: now)
        let ack = WatchBrushAck(sessionId: id.uuidString, ionsAwarded: 30, stampAwarded: true, fullReward: false)
        _ = s.handle(.ack(ack), now: now)
        XCTAssertEqual(s.ack, ack)
        XCTAssertTrue(s.outbox.isEmpty)
    }

    func testOlderSettingsAreIgnored() {
        var s = WatchSession()
        XCTAssertEqual(s.handle(.settings(WatchPhoneSettings(includeRinse: false, revision: 5)), now: t0), [.saveSettings])
        XCTAssertEqual(s.handle(.settings(WatchPhoneSettings(includeRinse: true, revision: 4)), now: t0), [])
        XCTAssertEqual(s.settings.includeRinse, false)
        XCTAssertEqual(s.handle(.companion(installed: true), now: t0), [.flushOutbox])
        XCTAssertTrue(s.companionInstalled)
    }

    func testCloseGoesBackToReadyAndTheRuntimeEndingPausesAndKeeps() {
        var s = started()
        let (now, _) = tick(&s, 30, from: t0)
        XCTAssertEqual(s.handle(.runtimeEnded, now: now), [.show, .stopClock, .stopVoice, .checkpoint(force: true)])
        XCTAssertEqual(s.engine?.paused, true)
        XCTAssertEqual(s.handle(.close, now: now), [.show, .stopVoice])
        XCTAssertNil(s.engine)
    }

    func testEveryCueHasItsWristTap() {
        XCTAssertEqual(WatchSession.haptic(for: .stageStart(.floss)), .start)
        XCTAssertEqual(WatchSession.haptic(for: .resume), .start)
        XCTAssertEqual(WatchSession.haptic(for: .awaitStart(.rinse)), .notification)
        XCTAssertEqual(WatchSession.haptic(for: .surface), .click)
        XCTAssertEqual(WatchSession.haptic(for: .rinseStep), .click)
        XCTAssertEqual(WatchSession.haptic(for: .countdown(2)), .click)
        XCTAssertEqual(WatchSession.haptic(for: .quadrant), .directionUp)
        XCTAssertEqual(WatchSession.haptic(for: .flossHalfway), .directionDown)
        XCTAssertEqual(WatchSession.haptic(for: .done(fullBrush: true)), .success)
        XCTAssertEqual(WatchSession.haptic(for: .pause), .stop)
    }

    func testStaleWaitExpiresOnSecondSkipTapAndClearsArmedAndControls() {
        var s = started(rinse: true)
        _ = tick(&s, 121, from: t0)
        XCTAssertEqual(s.engine?.awaitingStart, true)
        let waitStart = s.engine!.waitingSince!
        let stageEnd = s.engine!.stageEndedAt!

        // At 599s Start still works.
        var sOk = s
        let startFx = sOk.handle(.tapStart, now: waitStart.addingTimeInterval(599))
        XCTAssertEqual(sOk.engine?.stage, .floss)
        XCTAssertTrue(startFx.contains(.run))

        // Open controls at 598s, arm Skip at 599s, second Skip at 600s must expire (not skip to Rinse).
        _ = s.handle(.openControls, now: waitStart.addingTimeInterval(598))
        _ = s.handle(.tapSkip, now: waitStart.addingTimeInterval(599))
        XCTAssertEqual(s.armed, .skip)
        XCTAssertTrue(s.showControls)

        let expireFx = s.handle(.tapSkip, now: waitStart.addingTimeInterval(600))
        XCTAssertNil(s.armed, "Expiry must clear armed choice")
        XCTAssertFalse(s.showControls, "Expiry must close controls")
        XCTAssertEqual(s.engine?.stage, .done, "Expired Skip tap must finish the ritual instead of starting Rinse")
        XCTAssertEqual(s.outbox.count, 1)
        XCTAssertEqual(s.outbox[0].completedAt, stageEnd)
        XCTAssertTrue(expireFx.contains(.cancelArmTimer))
        XCTAssertFalse(expireFx.contains(.run))

        // Further taps at 601s produce 0 extra records.
        _ = s.handle(.tapStart, now: waitStart.addingTimeInterval(601))
        _ = s.handle(.tapSkip, now: waitStart.addingTimeInterval(601))
        XCTAssertEqual(s.outbox.count, 1)
    }

    func testStaleWaitExpiresOnOpenControlsAndKeepsSettingsWorking() {
        var s = started(rinse: true)
        _ = tick(&s, 121, from: t0)
        let waitStart = s.engine!.waitingSince!
        let stageEnd = s.engine!.stageEndedAt!

        let fx = s.handle(.openControls, now: waitStart.addingTimeInterval(601))
        XCTAssertEqual(s.engine?.stage, .done)
        XCTAssertFalse(s.showControls)
        XCTAssertEqual(s.outbox.count, 1)
        XCTAssertEqual(s.outbox[0].completedAt, stageEnd)
        XCTAssertTrue(fx.contains(.saveOutbox))

        let settingsFx = s.handle(.settings(WatchPhoneSettings(includeRinse: false, revision: 2)), now: waitStart.addingTimeInterval(602))
        XCTAssertEqual(settingsFx, [.saveSettings])
        XCTAssertFalse(s.settings.includeRinse)
    }
}
