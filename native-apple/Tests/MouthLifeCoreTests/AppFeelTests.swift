import XCTest
@testable import MouthLifeCore

final class AppFeelTests: XCTestCase {
    private func zoomAfter(_ seconds: Double, framesPerSecond: Double) -> Double {
        var shown = 1.0
        for _ in 0..<Int((seconds * framesPerSecond).rounded()) {
            shown = AppFeel.stageZoom(shown: shown, target: 2.0, dt: 1 / framesPerSecond, reducedMotion: false)
        }
        return shown
    }

    func testStageZoomTakesTheSameTimeAtAnyFrameRate() {
        XCTAssertEqual(zoomAfter(0.1, framesPerSecond: 60), zoomAfter(0.1, framesPerSecond: 120), accuracy: 1e-9)
        XCTAssertEqual(zoomAfter(0.1, framesPerSecond: 30), zoomAfter(0.1, framesPerSecond: 120), accuracy: 1e-9)
        // the feel a 120 Hz screen had before: 12% of the way in one frame
        XCTAssertEqual(AppFeel.stageZoom(shown: 1, target: 2, dt: 1.0 / 120, reducedMotion: false), 1.12, accuracy: 0.001)
    }

    func testStageZoomSnapsOnTheFirstFrameAndUnderReduceMotion() {
        XCTAssertEqual(AppFeel.stageZoom(shown: 0, target: 1.5, dt: 1.0 / 60, reducedMotion: false), 1.5)
        XCTAssertEqual(AppFeel.stageZoom(shown: 1, target: 1.5, dt: 1.0 / 60, reducedMotion: true), 1.5)
    }

    func testWidgetIsHeldBackOnlyByAFirstPrologue() {
        XCTAssertFalse(AppFeel.widgetMayOpen(inPrologue: true, hasSeenIntro: false), "a first launch still shows the Prologue")
        XCTAssertTrue(AppFeel.widgetMayOpen(inPrologue: true, hasSeenIntro: true))
        XCTAssertTrue(AppFeel.widgetMayOpen(inPrologue: false, hasSeenIntro: false), "Home after Erase Save")
    }

    func testSurgeCoreHoldsStillUnderReduceMotion() {
        let still = (0..<20).map { AppFeel.surgeCoreScale(surge: 1, nowSec: Float($0) * 0.1, audioBass: 0.5, reducedMotion: true) }
        XCTAssertEqual(Set(still).count, 1)
        let moving = (0..<20).map { AppFeel.surgeCoreScale(surge: 1, nowSec: Float($0) * 0.1, audioBass: 0, reducedMotion: false) }
        XCTAssertGreaterThan(Set(moving).count, 1)
    }
}
