import XCTest
@testable import MouthLifeCore

final class FrameMeterTests: XCTestCase {
    /// Feeds `count` frames `gap` apart from `time`, returning the summaries and the time reached.
    private func feed(_ meter: inout FrameMeter, gap: Double, count: Int, from time: Double) -> ([FrameMeter.Summary], Double) {
        var t = time
        var out: [FrameMeter.Summary] = []
        for _ in 0..<count {
            t += gap
            if let s = meter.add(gapSec: gap, at: t) { out.append(s) }
        }
        return (out, t)
    }

    func testSmooth120HzHasNoLateFrames() {
        var meter = FrameMeter()
        XCTAssertNil(meter.add(gapSec: 0.5, at: 0)) // the first frame only starts the window
        let (summaries, _) = feed(&meter, gap: 1.0 / 120.0, count: 1_300, from: 0)
        XCTAssertEqual(summaries.count, 1)
        let s = summaries[0]
        XCTAssertEqual(s.late, 0)
        XCTAssertEqual(s.stalls, 0)
        XCTAssertEqual(s.fps, 120)
        XCTAssertEqual(s.usualFps, 120)
        XCTAssertEqual(s.longestGapSec, 1.0 / 120.0, accuracy: 1e-9)
    }

    func testAMissedRefreshIsLateAndALongGapIsAStall() {
        var meter = FrameMeter()
        _ = meter.add(gapSec: 0.5, at: 0)
        var (_, t) = feed(&meter, gap: 1.0 / 120.0, count: 300, from: 0)
        t += 2.0 / 120.0
        XCTAssertNil(meter.add(gapSec: 2.0 / 120.0, at: t)) // one refresh missed
        t += 0.08
        XCTAssertNil(meter.add(gapSec: 0.08, at: t)) // a stall
        let (summaries, _) = feed(&meter, gap: 1.0 / 120.0, count: 1_000, from: t)
        XCTAssertEqual(summaries.count, 1)
        XCTAssertEqual(summaries[0].late, 2)
        XCTAssertEqual(summaries[0].stalls, 1)
        XCTAssertEqual(summaries[0].longestGapSec, 0.08, accuracy: 1e-9)
    }

    func testASteady60IsNotLateOnceTheMeterHasFollowedIt() {
        var meter = FrameMeter()
        _ = meter.add(gapSec: 0.5, at: 0)
        // the display drops to 60 (Low Power Mode): late at first, then the usual gap follows
        var (summaries, t) = feed(&meter, gap: 1.0 / 60.0, count: 610, from: 0)
        XCTAssertEqual(summaries.count, 1)
        XCTAssertGreaterThan(summaries[0].late, 0)
        (summaries, t) = feed(&meter, gap: 1.0 / 60.0, count: 610, from: t)
        XCTAssertEqual(summaries.count, 1)
        XCTAssertEqual(summaries[0].late, 0)
        XCTAssertEqual(summaries[0].usualFps, 60)
        XCTAssertEqual(summaries[0].fps, 60)
        _ = t
    }

    func testTheBackgroundStartsANewWindowAndCountsNothing() {
        var meter = FrameMeter()
        _ = meter.add(gapSec: 0.5, at: 0)
        var (_, t) = feed(&meter, gap: 1.0 / 120.0, count: 600, from: 0)
        t += 90
        XCTAssertNil(meter.add(gapSec: 90, at: t)) // back after a minute and a half away
        let (summaries, _) = feed(&meter, gap: 1.0 / 120.0, count: 1_210, from: t)
        XCTAssertEqual(summaries.count, 1)
        XCTAssertEqual(summaries[0].stalls, 0)
        XCTAssertEqual(summaries[0].late, 0)
        XCTAssertLessThan(summaries[0].seconds, 10.2)
    }

    func testTheFramesOwnWorkAndTheMusicWaitAreKept() {
        var meter = FrameMeter()
        XCTAssertNil(meter.add(gapSec: 0.5, at: 0))
        meter.addWork(sec: 0.002)
        meter.addWork(sec: 0.012)
        meter.addWork(sec: 0.05)
        meter.addAudio(sec: 0.0001)
        meter.addAudio(sec: 0.048)
        let (summaries, t) = feed(&meter, gap: 1.0 / 120.0, count: 1_210, from: 0)
        XCTAssertEqual(summaries.count, 1)
        XCTAssertEqual(summaries[0].slowWork, 2)
        XCTAssertEqual(summaries[0].longestWorkSec, 0.05, accuracy: 1e-12)
        XCTAssertEqual(summaries[0].longestAudioSec, 0.048, accuracy: 1e-12)
        // the next window starts empty
        let (next, _) = feed(&meter, gap: 1.0 / 120.0, count: 1_210, from: t)
        XCTAssertEqual(next.first?.slowWork, 0)
        XCTAssertEqual(next.first?.longestWorkSec, 0)
        XCTAssertEqual(next.first?.longestAudioSec, 0)
    }

    func testNothingBeforeTheFirstWindowStarts() {
        var meter = FrameMeter()
        XCTAssertNil(meter.add(gapSec: 0, at: 0))
        XCTAssertNil(meter.add(gapSec: -1, at: 0))
    }
}
