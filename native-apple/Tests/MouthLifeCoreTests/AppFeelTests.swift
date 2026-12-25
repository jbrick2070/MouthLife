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

final class FinaleLevelTests: XCTestCase {
    func testLowLevelHalvesTheFinaleSmoothingAndPhonesStayAt2X() {
        for tier in [QualityTier.low, .medium, .ultra] {
            XCTAssertEqual(AppFeel.finaleSmoothing(isPhone: true, tier: tier), .multisampling2X)
        }
        XCTAssertEqual(AppFeel.finaleSmoothing(isPhone: false, tier: .low), .multisampling2X)
        XCTAssertEqual(AppFeel.finaleSmoothing(isPhone: false, tier: .medium), .multisampling4X)
        XCTAssertEqual(AppFeel.finaleSmoothing(isPhone: false, tier: .ultra), .multisampling4X)
    }

    func testOnlyTheLowLevelDoesWithoutBloomAndNoneGetsMore() {
        XCTAssertEqual(AppFeel.finaleBloom(tier: .low), 0)
        XCTAssertEqual(AppFeel.finaleBloom(tier: .medium), 0.9)
        XCTAssertEqual(AppFeel.finaleBloom(tier: .ultra), 0.9)
    }
}

final class SparesTests: XCTestCase {
    private final class Thing {}

    func testSparesAreUsedAgainBeforeAnythingNewIsMade() {
        var made = 0
        func make() -> Thing { made += 1; return Thing() }
        var spares = Spares((0..<2).map { _ in make() })
        let a = spares.take(orMake: make)
        let b = spares.take(orMake: make)
        XCTAssertEqual(made, 2)
        _ = spares.take(orMake: make)
        XCTAssertEqual(made, 3, "only an empty store makes more")
        spares.giveBack(a)
        spares.giveBack(b)
        XCTAssertTrue(spares.take(orMake: make) === b)
        XCTAssertTrue(spares.take(orMake: make) === a)
        XCTAssertEqual(made, 3)
    }
}

final class PopBurstTests: XCTestCase {
    func testABurstFliesOutFallsFadesAndEnds() throws {
        let start = try XCTUnwrap(AppFeel.popBurst(age: 0, reducedMotion: false))
        let late = try XCTUnwrap(AppFeel.popBurst(age: 0.4, reducedMotion: false))
        XCTAssertEqual(start.spread, 0)
        XCTAssertEqual(start.opacity, 1)
        XCTAssertGreaterThan(late.spread, 0.9)
        XCTAssertGreaterThan(late.fall, 0.5)
        XCTAssertGreaterThan(late.ring, start.ring)
        XCTAssertLessThan(late.opacity, 0.5)
        XCTAssertNil(AppFeel.popBurst(age: AppFeel.popBurstSec, reducedMotion: false))
    }

    func testReduceMotionOnlyFades() throws {
        let start = try XCTUnwrap(AppFeel.popBurst(age: 0, reducedMotion: true))
        let late = try XCTUnwrap(AppFeel.popBurst(age: 0.4, reducedMotion: true))
        XCTAssertEqual(start.spread, late.spread)
        XCTAssertEqual(start.fall, late.fall)
        XCTAssertEqual(start.ring, late.ring)
        XCTAssertLessThan(late.opacity, start.opacity)
        XCTAssertNil(AppFeel.popBurst(age: 0.5, reducedMotion: true))
    }
}

final class SkyStarTests: XCTestCase {
    func testAFewStarsAreLargeAndMostAreFaint() {
        let sizes = (0..<340).map(AppFeel.starSize)
        let bright = sizes.filter { $0 == .bright }.count
        let faint = sizes.filter { $0 == .faint }.count
        XCTAssertEqual(bright, 12)
        XCTAssertGreaterThan(faint, 340 / 2)
    }

    /// Cut into 6 bands of height by 6 of turn, the sky has stars in nearly every part, not in one band.
    func testStarsFillTheWholeSky() {
        var parts = Set<Int>()
        for i in 0..<340 {
            let d = AppFeel.starDirection(i)
            let height = min(5, Int((d.y + 1) * 3))
            let turn = min(5, Int((atan2(d.z, d.x) + .pi) / (.pi / 3)))
            parts.insert(height * 6 + turn)
            XCTAssertEqual((d * d).sum(), 1, accuracy: 1e-9)
        }
        XCTAssertGreaterThanOrEqual(parts.count, 33)
    }

    func testTheTwinkleIsSlightAndStillUnderReduceMotion() {
        let moving = (0..<200).map { AppFeel.starTwinkle(group: 1, timeSec: Double($0) * 0.1, reducedMotion: false) }
        XCTAssertGreaterThanOrEqual(moving.min()!, 0.86 - 1e-9)
        XCTAssertLessThanOrEqual(moving.max()!, 1)
        XCTAssertGreaterThan(moving.max()! - moving.min()!, 0.05)
        XCTAssertEqual(AppFeel.starTwinkle(group: 1, timeSec: 0, reducedMotion: true),
                       AppFeel.starTwinkle(group: 2, timeSec: 9, reducedMotion: true))
    }
}
