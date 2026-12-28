import simd
import XCTest
@testable import MouthLifeCore

/// The camera's numbers (`BrushCamera`). Twin: `tests/brushCamera.test.ts` runs the same cases on
/// the web's `brushCamera.ts`, so both editions put the camera in the same place. Change both test
/// files together with both camera files. The web file has two cases of its own: the browser's idle
/// frame (the app has none) and an older "every quadrant starts zoomed out" check, whose numbers the
/// brushing targets below already pin.
final class BrushCameraTests: XCTestCase {

    private let tol = 1e-4

    private func phase(_ elapsedSec: Double, _ stage: PacerStage) -> BrushPhaseState {
        BrushPhaseState.evaluate(elapsedSec: elapsedSec, stage: stage, mouthwashDurationSec: 60)
    }

    private func target(
        _ elapsedSec: Double,
        _ stage: PacerStage = .brushing,
        reducedMotion: Bool = false,
        clockSec: Double = 0,
        contact: SIMD3<Double>? = nil,
        outward: SIMD2<Double>? = nil,
        handheld: Double = 0,
        slosh: Double = 0
    ) -> BrushCameraTarget {
        BrushCamera.brushCameraTarget(BrushCameraInput(
            phase: phase(elapsedSec, stage),
            reducedMotion: reducedMotion,
            clockSec: clockSec,
            contactLocal: contact,
            flossOutwardXZ: outward,
            rinseHandheld01: handheld,
            rinseSlosh: slosh
        ))
    }

    private func outward(_ baseYaw: Double) -> SIMD2<Double> {
        SIMD2<Double>(sin(baseYaw), cos(baseYaw))
    }

    private func assertVec(_ a: SIMD3<Double>, _ b: SIMD3<Double>, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertEqual(a.x, b.x, accuracy: tol, "x", file: file, line: line)
        XCTAssertEqual(a.y, b.y, accuracy: tol, "y", file: file, line: line)
        XCTAssertEqual(a.z, b.z, accuracy: tol, "z", file: file, line: line)
    }

    // MARK: - Intro envelopes

    func testQuadrantZoomOutHoldsThenEasesIn() {
        XCTAssertEqual(BrushCamera.quadrantIntro01(surface: 0, phaseElapsedSec: 0.0, reducedMotion: false), 1, accuracy: tol)
        XCTAssertEqual(BrushCamera.quadrantIntro01(surface: 0, phaseElapsedSec: 1.05, reducedMotion: false), 1, accuracy: tol)
        XCTAssertEqual(BrushCamera.quadrantIntro01(surface: 0, phaseElapsedSec: 1.475, reducedMotion: false), 0.84375, accuracy: tol)
        XCTAssertEqual(BrushCamera.quadrantIntro01(surface: 0, phaseElapsedSec: 1.9, reducedMotion: false), 0.5, accuracy: tol)
        XCTAssertEqual(BrushCamera.quadrantIntro01(surface: 0, phaseElapsedSec: 2.325, reducedMotion: false), 0.15625, accuracy: tol)
        XCTAssertEqual(BrushCamera.quadrantIntro01(surface: 0, phaseElapsedSec: 2.75, reducedMotion: false), 0, accuracy: tol)
        // only the outside step opens zoomed out, and never under Reduce Motion
        XCTAssertEqual(BrushCamera.quadrantIntro01(surface: 1, phaseElapsedSec: 0.2, reducedMotion: false), 0)
        XCTAssertEqual(BrushCamera.quadrantIntro01(surface: 2, phaseElapsedSec: 0.2, reducedMotion: false), 0)
        XCTAssertEqual(BrushCamera.quadrantIntro01(surface: 0, phaseElapsedSec: 0.2, reducedMotion: true), 0)
    }

    func testFlossArchZoomOutHoldsThenEasesIn() {
        XCTAssertEqual(BrushCamera.flossArchIntro01(archElapsedSec: 0.55, reducedMotion: false), 1, accuracy: tol)
        XCTAssertEqual(BrushCamera.flossArchIntro01(archElapsedSec: 0.85, reducedMotion: false), 0.84375, accuracy: tol)
        XCTAssertEqual(BrushCamera.flossArchIntro01(archElapsedSec: 1.15, reducedMotion: false), 0.5, accuracy: tol)
        XCTAssertEqual(BrushCamera.flossArchIntro01(archElapsedSec: 1.75, reducedMotion: false), 0, accuracy: tol)
        XCTAssertEqual(BrushCamera.flossArchIntro01(archElapsedSec: 0.2, reducedMotion: true), 0)
    }

    // MARK: - Brushing, moment by moment

    func testBrushingTargetsAtEveryListedSecond() {
        // (session second, yaw, pitch, portrait distance, landscape distance, zoom-out)
        let rows: [(Double, Double, Double, Double, Double, Double)] = [
            (0.0, 0.2200, -0.0400, 29.80, 22.40, 1),     // Q0 outside, zoomed out
            (1.9, 0.4544, -0.0950, 24.70, 18.60, 0.5),   // Q0 outside, half way in
            (5.0, 0.5400, -0.1500, 19.60, 14.80, 0),     // Q0 outside
            (15.0, 0.2600, -0.7200, 19.00, 14.20, 0),    // Q0 chewing tops
            (25.0, -0.3100, -0.5800, 19.40, 14.60, 0),   // Q0 inside
            (30.0, -0.2200, -0.0400, 29.80, 22.40, 1),   // Q1 outside, zoomed out
            (35.0, -0.5400, -0.1500, 19.60, 14.80, 0),
            (45.0, -0.2600, -0.7200, 19.00, 14.20, 0),
            (55.0, 0.3100, -0.5800, 19.40, 14.60, 0),
            (60.0, -0.2200, 0.0800, 29.80, 22.40, 1),    // Q2 outside, zoomed out
            (65.0, -0.5400, 0.2200, 19.60, 14.80, 0),
            (75.0, -0.2600, 0.7600, 19.00, 14.20, 0),
            (85.0, 0.3100, 0.6200, 19.40, 14.60, 0),
            (90.0, 0.2200, 0.0800, 29.80, 22.40, 1),     // Q3 outside, zoomed out
            (95.0, 0.5400, 0.2200, 19.60, 14.80, 0),
            (105.0, 0.2600, 0.7600, 19.00, 14.20, 0),
            (115.0, -0.3100, 0.6200, 19.40, 14.60, 0),
            (10.0, 0.1600, -0.7200, 19.00, 14.20, 0),    // Q0 chewing starts
            (19.999, 0.3598, -0.7200, 19.00, 14.20, 0),  // Q0 chewing ends
            (20.0, -0.4800, -0.5800, 19.40, 14.60, 0),   // Q0 inside starts
            (9.999, 0.3005, -0.1500, 19.60, 14.80, 0),   // Q0 outside ends
            (120.0, -0.1403, 0.6200, 19.40, 14.60, 0),   // held at 2:00 (floss Start card)
        ]
        for (sec, yaw, pitch, distP, distL, intro) in rows {
            let t = target(sec)
            XCTAssertEqual(t.yaw, yaw, accuracy: tol, "yaw at \(sec)")
            XCTAssertEqual(t.pitch, pitch, accuracy: tol, "pitch at \(sec)")
            XCTAssertEqual(t.distPortrait, distP, accuracy: tol, "portrait distance at \(sec)")
            XCTAssertEqual(t.distLandscape, distL, accuracy: tol, "landscape distance at \(sec)")
            XCTAssertEqual(t.intro01, intro, accuracy: tol, "zoom-out at \(sec)")
        }
    }

    func testBrushingLookPointLeansToTheContactOrSitsWide() {
        let contact = SIMD3<Double>(5, 1.6, 4)
        // zoomed out, the look is the wide point on the active side, whatever the contact
        assertVec(target(0.0, contact: contact).lookLocal, SIMD3(1.35, 0.25, 0.8))
        assertVec(target(60.0, contact: contact).lookLocal, SIMD3(-1.35, 3.05, 0.8))
        // close up: 62% of the way from the arch's middle to the contact
        assertVec(target(5.0, contact: contact).lookLocal, SIMD3(3.1, 1.714, 2.822))
        assertVec(target(65.0, contact: contact).lookLocal, SIMD3(3.1, 1.486, 2.822))
        // no contact: the arch's middle
        assertVec(target(5.0).lookLocal, SIMD3(0, 1.9, 0.9))
    }

    func testBrushingJawsShowTheOppositeJawOnlyOnTheOutsideStep() {
        let wide = target(0.0)
        XCTAssertTrue(wide.upperJaw.visible)
        XCTAssertEqual(wide.upperJaw.offset, .zero)
        XCTAssertTrue(wide.lowerJaw.visible)
        assertVec(wide.lowerJaw.offset, SIMD3(0, -3.8, -0.45))
        XCTAssertEqual(wide.lowerJaw.opacity, 0.86, accuracy: tol)
        let close = target(5.0)
        assertVec(close.lowerJaw.offset, SIMD3(0, -3.8, -0.7))
        XCTAssertEqual(close.lowerJaw.opacity, 0.38, accuracy: tol)
        XCTAssertFalse(target(15.0).lowerJaw.visible)
        XCTAssertFalse(target(25.0).lowerJaw.visible)
        // lower quadrants: the upper jaw swings up out of the way
        let lower = target(65.0)
        XCTAssertTrue(lower.lowerJaw.visible)
        assertVec(lower.upperJaw.offset, SIMD3(0, 3.8, -0.7))
        XCTAssertFalse(target(75.0).upperJaw.visible)
    }

    // MARK: - Floss

    func testFlossCloseYawPerGap() {
        XCTAssertEqual(BrushCamera.flossCloseYaw(contactCIdx: 12, outwardXZ: outward(1.6050)), 0.9200, accuracy: tol)
        XCTAssertEqual(BrushCamera.flossCloseYaw(contactCIdx: 9, outwardXZ: outward(0.6854)), 0.2654, accuracy: tol)
        XCTAssertEqual(BrushCamera.flossCloseYaw(contactCIdx: 7, outwardXZ: outward(0.2325)), -0.1875, accuracy: tol)
        XCTAssertEqual(BrushCamera.flossCloseYaw(contactCIdx: 6, outwardXZ: outward(1.0)), 0.3800, accuracy: tol)
        XCTAssertEqual(BrushCamera.flossCloseYaw(contactCIdx: 5, outwardXZ: outward(-0.2325)), 0.1875, accuracy: tol)
        XCTAssertEqual(BrushCamera.flossCloseYaw(contactCIdx: 0, outwardXZ: outward(-1.6050)), -0.9200, accuracy: tol)
    }

    func testFlossTargetsThroughBothArches() {
        // upper arch opens zoomed out
        let start = target(120.0, .flossBonus, outward: outward(1.6050))
        XCTAssertEqual(start.yaw, 0.18, accuracy: tol)
        XCTAssertEqual(start.pitch, -0.06, accuracy: tol)
        XCTAssertEqual(start.distPortrait, 27.0, accuracy: tol)
        XCTAssertEqual(start.distLandscape, 20.6, accuracy: tol)
        XCTAssertEqual(start.intro01, 1, accuracy: tol)
        assertVec(start.lookLocal, SIMD3(1.1, 1.8, 0.9))
        // half way in on the first gap
        let half = target(121.15, .flossBonus, outward: outward(1.6050))
        XCTAssertEqual(half.yaw, 0.55, accuracy: tol)
        XCTAssertEqual(half.pitch, -0.16, accuracy: tol)
        XCTAssertEqual(half.distPortrait, 22.065, accuracy: tol)
        XCTAssertEqual(half.distLandscape, 16.9, accuracy: tol)
        XCTAssertEqual(half.intro01, 0.5, accuracy: tol)
        // gap 7|8 (the sixth stop)
        let mid = target(130.0, .flossBonus, outward: outward(0.2325))
        XCTAssertEqual(mid.yaw, -0.1875, accuracy: tol)
        XCTAssertEqual(mid.pitch, -0.26, accuracy: tol)
        XCTAssertEqual(mid.distPortrait, 17.13, accuracy: tol)
        XCTAssertEqual(mid.distLandscape, 13.2, accuracy: tol)
        XCTAssertEqual(mid.intro01, 0, accuracy: tol)
        // the lower arch opens zoomed out again
        let lowerStart = target(142.5, .flossBonus, outward: outward(1.6050))
        XCTAssertEqual(lowerStart.yaw, 0.18, accuracy: tol)
        XCTAssertEqual(lowerStart.pitch, 0.10, accuracy: tol)
        XCTAssertEqual(lowerStart.distPortrait, 27.0, accuracy: tol)
        XCTAssertEqual(lowerStart.distLandscape, 20.6, accuracy: tol)
        XCTAssertEqual(lowerStart.intro01, 1, accuracy: tol)
        assertVec(lowerStart.lookLocal, SIMD3(1.1, 1.4, 0.9))
        // held at the end of floss (rinse Start card): the last gap, lower left
        let held = target(165.0, .flossBonus, outward: outward(-1.6050))
        XCTAssertEqual(held.yaw, -0.92, accuracy: tol)
        XCTAssertEqual(held.pitch, 0.30, accuracy: tol)
        XCTAssertEqual(held.distPortrait, 17.13, accuracy: tol)
        XCTAssertEqual(held.distLandscape, 13.2, accuracy: tol)
    }

    func testFlossLookPointLeansToTheFloss() {
        let contact = SIMD3<Double>(2, 2.5, 5)
        assertVec(target(130.0, .flossBonus, contact: contact, outward: outward(0.2325)).lookLocal, SIMD3(1.616, 2.292, 4.232))
        assertVec(target(150.0, .flossBonus, contact: contact, outward: outward(0.2325)).lookLocal, SIMD3(1.616, 2.132, 4.232))
    }

    func testFlossRearContactIsVisibleAtTheWideOpening() {
        let contact = SIMD3<Double>(2, 2.5, 5)
        let start = target(120.0, .flossBonus, contact: contact, outward: outward(1.605))
        XCTAssertEqual(start.yaw, 0.81, accuracy: tol)
        assertVec(start.lookLocal, SIMD3(1.44, 1.8, 0.9))
        let half = target(121.15, .flossBonus, contact: contact, outward: outward(1.605))
        XCTAssertEqual(half.yaw, 0.865, accuracy: tol)
        assertVec(half.lookLocal, SIMD3(1.412, 2.046, 2.848))
        let lower = target(142.5, .flossBonus, contact: contact)
        XCTAssertEqual(lower.yaw, 0.81, accuracy: tol)
        assertVec(lower.lookLocal, SIMD3(1.44, 1.4, 0.9))
    }

    func testFlossCuesFollowBothWallsAndRestBetweenStages() {
        XCTAssertEqual(BrushCamera.flossCueDirection(phase(118, .brushing)), 0)
        XCTAssertEqual(BrushCamera.flossCueDirection(phase(165, .flossBonus)), 0)
        XCTAssertEqual(BrushCamera.flossCueDirection(phase(179, .mouthwashBonus)), 0)
        for gap in 0..<26 {
            let start = 120 + Double(gap) * 45 / 26
            XCTAssertEqual(BrushCamera.flossCueDirection(phase(start + 0.10, .flossBonus)), 0)
            XCTAssertEqual(BrushCamera.flossCueDirection(phase(start + 0.75, .flossBonus)), 1)
            XCTAssertEqual(BrushCamera.flossCueDirection(phase(start + 1.30, .flossBonus)), -1)
        }
    }

    func testFlossJawsOpenOnlyWhileZoomedOut() {
        let start = target(120.0, .flossBonus)
        XCTAssertTrue(start.lowerJaw.visible)
        assertVec(start.lowerJaw.offset, SIMD3(0, -3.8, -0.6))
        XCTAssertEqual(start.lowerJaw.opacity, 0.74, accuracy: tol)
        XCTAssertFalse(target(130.0, .flossBonus).lowerJaw.visible)
        XCTAssertTrue(target(150.0, .flossBonus).lowerJaw.visible)
        XCTAssertFalse(target(150.0, .flossBonus).upperJaw.visible)
    }

    func testFlossGapMotionAndContact() {
        XCTAssertEqual(BrushCamera.flossGapFrac(phase(130.0, .flossBonus)), 0.77778, accuracy: tol)
        let slide = BrushCamera.flossGapMotion(gapFrac: 0.0375, halfHeight: 0.7, reducedMotion: false)
        XCTAssertEqual(slide.depthIntoGap, -0.83918, accuracy: tol)
        XCTAssertEqual(slide.leanSide, 0, accuracy: tol)
        XCTAssertEqual(slide.sawZ, 0.15, accuracy: tol)
        XCTAssertEqual(BrushCamera.flossGapMotion(gapFrac: 0.0375, halfHeight: 0.7, reducedMotion: true).sawZ, 0)
        let right = BrushCamera.flossGapMotion(gapFrac: 0.475, halfHeight: 0.7, reducedMotion: false)
        XCTAssertEqual(right.depthIntoGap, 0.266, accuracy: tol)
        XCTAssertEqual(right.leanSide, 1, accuracy: tol)
        let left = BrushCamera.flossGapMotion(gapFrac: 0.776, halfHeight: 0.7, reducedMotion: false)
        XCTAssertEqual(left.depthIntoGap, 0.266, accuracy: tol)
        XCTAssertEqual(left.leanSide, -1, accuracy: tol)
        let lift = BrushCamera.flossGapMotion(gapFrac: 0.951, halfHeight: 0.7, reducedMotion: false)
        XCTAssertEqual(lift.depthIntoGap, -0.415, accuracy: tol)
        XCTAssertEqual(lift.leanSide, -0.5, accuracy: tol)
        XCTAssertEqual(lift.sawZ, 0, accuracy: tol)

        let motion = FlossGapMotion(depthIntoGap: 0.266, leanSide: 1, sawZ: 0.15)
        let mid = SIMD3<Double>(1, 2, 3)
        let out = SIMD2<Double>(0.6, 0.8)
        let along = SIMD2<Double>(0.8, -0.6)
        assertVec(BrushCamera.flossContactLocal(gapMid: mid, outwardXZ: out, archDirXZ: along, isUpper: true, motion: motion), SIMD3(1.21, 2.266, 3.03))
        assertVec(BrushCamera.flossContactLocal(gapMid: mid, outwardXZ: out, archDirXZ: along, isUpper: false, motion: motion), SIMD3(1.21, 1.734, 3.03))
    }

    // MARK: - The contact the close-up follows while brushing

    func testBrushContactPerSurface() {
        let center = SIMD3<Double>(1, 2, 3)
        let out = SIMD2<Double>(0.6, 0.8)
        func contact(_ surface: Int, upper: Bool = true, dist: Double = 1, clock: Double = 0, rm: Bool = false) -> SIMD3<Double> {
            BrushCamera.brushContactLocal(
                toothCenter: center, outwardXZ: out, halfDepth: 0.5, halfHeight: 0.7, surface: surface,
                isUpper: upper, distFromBack: dist, clockSec: clock, reducedMotion: rm
            )
        }
        assertVec(contact(0), SIMD3(1.294, 2.346, 3.392))
        assertVec(contact(0, upper: false), SIMD3(1.294, 1.814, 3.392))
        assertVec(contact(1), SIMD3(1, 1.286, 3))
        assertVec(contact(2, dist: 5), SIMD3(0.712, 2.276, 2.616))
        // the scrub, a quarter turn in: along the arch, no lift
        assertVec(contact(0, clock: .pi / 18), SIMD3(1.502, 2.266, 3.236))
        // no scrub under Reduce Motion
        assertVec(contact(0, clock: .pi / 18, rm: true), SIMD3(1.294, 2.266, 3.392))
    }

    // MARK: - Rinse

    func testRinseCameraAndTheTiltOfAHeldPhone() {
        let still = target(170, .mouthwashBonus)
        XCTAssertEqual(still.yaw, 0, accuracy: tol)
        XCTAssertEqual(still.pitch, 0.04, accuracy: tol)
        XCTAssertEqual(still.distPortrait, 26.5, accuracy: tol)
        XCTAssertEqual(still.distLandscape, 25.6, accuracy: tol)
        assertVec(still.lookLocal, SIMD3(0, 1.85, 1.1))
        XCTAssertEqual(target(200, .mouthwashBonus, clockSec: 3.0208).yaw, 0.16, accuracy: tol)
        XCTAssertEqual(target(200, .mouthwashBonus, clockSec: 3.0208, handheld: 1, slosh: 1).yaw, 0.156, accuracy: tol)
        XCTAssertEqual(target(220, .mouthwashBonus, clockSec: 0, handheld: 1, slosh: -1).yaw, -0.10, accuracy: tol)
        XCTAssertEqual(target(220, .mouthwashBonus, clockSec: 0, handheld: 0.5, slosh: 1).yaw, 0.05, accuracy: tol)
        // both jaws open a little
        assertVec(still.upperJaw.offset, SIMD3(0, 2.38, 0.55))
        assertVec(still.lowerJaw.offset, SIMD3(0, -1.88, -0.55))
        XCTAssertTrue(still.upperJaw.visible && still.lowerJaw.visible)
        // Reduce Motion: no sway and no tilt
        XCTAssertEqual(target(200, .mouthwashBonus, reducedMotion: true, clockSec: 3.0208).yaw, 0)
        XCTAssertEqual(target(200, .mouthwashBonus, reducedMotion: true, clockSec: 3.0208, handheld: 1, slosh: 1).yaw, 0)
        XCTAssertEqual(target(220, .mouthwashBonus, reducedMotion: true, handheld: 1, slosh: -1).yaw, 0)
        // the three swish steps share one camera
        XCTAssertEqual(target(170, .mouthwashBonus, clockSec: 2), target(190, .mouthwashBonus, clockSec: 2))
        XCTAssertEqual(target(170, .mouthwashBonus, clockSec: 2), target(210, .mouthwashBonus, clockSec: 2))
    }

    func testRinseSloshUsesTheGaugeDirection() {
        let autoRight = Double.pi / 6.4
        XCTAssertEqual(RinseFrame.slosh(elapsedSec: autoRight), 0.68, accuracy: tol)
        XCTAssertEqual(RinseFrame.slosh(elapsedSec: 3 * autoRight), -0.68, accuracy: tol)
        var hand = GyroSloshSnapshot.idle
        hand.isHandheld = true
        hand.sloshPosition = -0.5
        XCTAssertEqual(RinseFrame.slosh(elapsedSec: autoRight, gyro: hand), -0.5)
    }

    func testRinseDurationSwitchKeepsThePictureAndRespectsPause() {
        func phase(_ duration: Double) -> BrushPhaseState {
            BrushPhaseState.evaluate(elapsedSec: 165 + duration * 11 / 12, stage: .mouthwashBonus, mouthwashDurationSec: duration)
        }
        for duration in [30.0, 60.0] {
            let initial = phase(duration)
            let changed = phase(90 - duration)
            let before = RinseFrame(phase: initial, clockSec: 2)
            let after = RinseFrame(phase: changed, clockSec: 2, previous: before)
            let held = RinseFrame(phase: changed, clockSec: 2, previous: after)
            XCTAssertNotEqual(BrushCamera.rinseFinish01(initial), BrushCamera.rinseFinish01(changed))
            XCTAssertEqual(before.finish01, held.finish01)
            XCTAssertEqual(
                BrushCamera.brushCameraTarget(BrushCameraInput(phase: initial, reducedMotion: false, clockSec: 2)),
                BrushCamera.brushCameraTarget(BrushCameraInput(phase: changed, reducedMotion: false, clockSec: 2), rinse: held)
            )
            let resumed = RinseFrame(phase: changed, clockSec: 3, previous: held)
            XCTAssertEqual(resumed.finish01, BrushCamera.rinseFinish01(changed), accuracy: 0.002)
        }
    }

    func testRinseClearanceAndFinishForBothClocks() {
        XCTAssertEqual(BrushCamera.rinseFinish01(phase(119, .brushing)), 0)
        XCTAssertEqual(BrushCamera.rinseFinish01(phase(164, .flossBonus)), 0)
        for duration in [30.0, 60.0] {
            func rinse(_ remaining: Double) -> BrushPhaseState {
                BrushPhaseState.evaluate(elapsedSec: 165 + duration - remaining, stage: .mouthwashBonus, mouthwashDurationSec: duration)
            }
            func pose(_ remaining: Double, reduced: Bool = false) -> BrushCameraTarget {
                BrushCamera.brushCameraTarget(BrushCameraInput(phase: rinse(remaining), reducedMotion: reduced, clockSec: 1))
            }
            let normal = pose(5)
            XCTAssertGreaterThan(normal.upperJaw.offset.y - 0.19, normal.lowerJaw.offset.y + 3.39)
            XCTAssertEqual(normal.upperJaw.offset.z - normal.lowerJaw.offset.z, 1.1, accuracy: tol)
            XCTAssertEqual(BrushCamera.rinseFinish01(rinse(4.5)), 0, accuracy: tol)
            XCTAssertEqual(BrushCamera.rinseFinish01(rinse(2.25)), 0.5, accuracy: tol)
            XCTAssertEqual(pose(4.5), normal)
            XCTAssertEqual(pose(1).yaw, 0, accuracy: tol)
            XCTAssertGreaterThan(pose(1).upperJaw.offset.y, normal.upperJaw.offset.y)
            XCTAssertEqual(pose(1).upperJaw.offset.y + pose(1).lowerJaw.offset.y, 0.5, accuracy: tol)
            XCTAssertEqual(pose(1, reduced: true), pose(5, reduced: true))
        }
    }

    // MARK: - Reduce Motion: straight on, never flying

    func testReduceMotionKeepsBrushingAndFlossStraightOn() {
        let contact = SIMD3<Double>(5, 1.6, 4)
        let upper = target(5.0, reducedMotion: true, contact: contact)
        XCTAssertEqual(upper.yaw, 0)
        XCTAssertEqual(upper.pitch, -0.10, accuracy: tol)
        XCTAssertEqual(upper.distPortrait, 22.8, accuracy: tol)
        XCTAssertEqual(upper.distLandscape, 16.8, accuracy: tol)
        XCTAssertEqual(upper.intro01, 0)
        // a quarter of the way to the contact
        assertVec(upper.lookLocal, SIMD3(1.25, 1.825, 1.675))
        let lower = target(65.0, reducedMotion: true, contact: contact)
        XCTAssertEqual(lower.yaw, 0)
        XCTAssertEqual(lower.pitch, 0.20, accuracy: tol)
        // no zoom-out as a quadrant starts, and the opposite jaw stays dimmed
        let opening = target(0.0, reducedMotion: true)
        XCTAssertEqual(opening.yaw, 0)
        XCTAssertEqual(opening.distPortrait, 22.8, accuracy: tol)
        XCTAssertEqual(opening.lowerJaw.opacity, 0.38, accuracy: tol)
        // every step looks the same way
        for sec in stride(from: 0.0, to: 120.0, by: 2.5) {
            XCTAssertEqual(target(sec, reducedMotion: true).yaw, 0, "yaw at \(sec)")
        }
        // floss: straight on, following the row more closely than the stroke
        let floss = target(130.0, .flossBonus, reducedMotion: true, contact: SIMD3(2, 2.5, 5), outward: outward(0.2325))
        XCTAssertEqual(floss.yaw, 0)
        XCTAssertEqual(floss.pitch, -0.14, accuracy: tol)
        XCTAssertEqual(floss.distPortrait, 22.0, accuracy: tol)
        XCTAssertEqual(floss.distLandscape, 16.0, accuracy: tol)
        assertVec(floss.lookLocal, SIMD3(1.44, 2.032, 2.12))
        XCTAssertEqual(target(150.0, .flossBonus, reducedMotion: true).pitch, 0.18, accuracy: tol)
        XCTAssertEqual(target(120.0, .flossBonus, reducedMotion: true).intro01, 0)
        // and a slow follow
        XCTAssertEqual(BrushCamera.followRate(brushAlong: true, reducedMotion: true), 2.4)
    }

    // MARK: - Pause and a Start card: the picture stands still

    func testPausedOrStartCardGivesAStillLookPoint() {
        let center = SIMD3<Double>(4, 1.5, 2)
        let out = SIMD2<Double>(0.6, 0.8)
        func look(atClock clock: Double, elapsed: Double) -> SIMD3<Double> {
            let contact = BrushCamera.brushContactLocal(
                toothCenter: center, outwardXZ: out, halfDepth: 0.5, halfHeight: 0.7, surface: 0,
                isUpper: true, distFromBack: 2, clockSec: clock, reducedMotion: false
            )
            return target(elapsed, clockSec: clock, contact: contact).lookLocal
        }
        // paused at 0:05 (or held at 2:00 on the floss Start card): the session clock stops and so
        // does the camera's, while frames keep coming
        var clock = 7.3
        let before = look(atClock: clock, elapsed: 5.0)
        for _ in 0..<90 {
            clock = BrushCamera.advanceCameraClock(clock, dt: 1.0 / 60.0, held: true)
            assertVec(look(atClock: clock, elapsed: 5.0), before)
        }
        XCTAssertEqual(clock, 7.3)
        // running, the scrub moves the look point
        let running = BrushCamera.advanceCameraClock(clock, dt: 0.05, held: false)
        XCTAssertEqual(running, 7.35, accuracy: 1e-12)
        let moved = look(atClock: running, elapsed: 5.0) - before
        XCTAssertGreaterThan((moved * moved).sum().squareRoot(), 1e-3)
        // the rinse's sway follows the same clock: held, it holds; running, it sways
        XCTAssertNotEqual(target(200, .mouthwashBonus, clockSec: clock).yaw, target(200, .mouthwashBonus, clockSec: clock + 0.5).yaw)
    }

    // MARK: - The bathroom mirror: the patient's right is screen-right

    func testPatientRightIsScreenRightForEveryQuadrantAndForFloss() {
        // quadrants 0 (upper right) and 3 (lower right) are the patient's right: positive yaw and a
        // look point on +X; 1 and 2 are the left
        for quadrant in 0..<4 {
            let right = quadrant == 0 || quadrant == 3
            let start = Double(quadrant) * 30.0
            let wide = target(start)
            XCTAssertEqual(wide.yaw > 0, right, "zoomed-out yaw, quadrant \(quadrant)")
            XCTAssertEqual(wide.lookLocal.x > 0, right, "zoomed-out look, quadrant \(quadrant)")
            XCTAssertEqual(target(start + 5).yaw > 0, right, "outside, quadrant \(quadrant)")
            XCTAssertEqual(target(start + 15).yaw > 0, right, "chewing tops, quadrant \(quadrant)")
            // the inside is seen from across the mouth
            XCTAssertEqual(target(start + 25).yaw < 0, right, "inside, quadrant \(quadrant)")
        }
        // floss starts on the patient's right of each arch and ends on the left
        for archStart in [120.0, 142.5] {
            let opening = target(archStart, .flossBonus)
            XCTAssertGreaterThan(opening.yaw, 0)
            XCTAssertGreaterThan(opening.lookLocal.x, 0)
        }
        XCTAssertGreaterThan(BrushCamera.flossCloseYaw(contactCIdx: 12, outwardXZ: outward(1.6050)), 0)
        XCTAssertLessThan(BrushCamera.flossCloseYaw(contactCIdx: 0, outwardXZ: outward(-1.6050)), 0)
        XCTAssertLessThan(target(165.0, .flossBonus, outward: outward(-1.6050)).yaw, 0)
        // the rinse swings toward the cheek the rinse went to: right cheek, screen-right
        XCTAssertGreaterThan(target(170, .mouthwashBonus, handheld: 1, slosh: 1).yaw, 0)
    }

    // MARK: - The picture and the rig

    func testViewportFieldOfViewAndPortraitCutOff() {
        XCTAssertEqual(BrushCamera.fovDeg(aspect: 0.40), 64.5, accuracy: tol)
        XCTAssertEqual(BrushCamera.fovDeg(aspect: 0.4615), 63.871, accuracy: tol)
        XCTAssertEqual(BrushCamera.fovDeg(aspect: 0.5), 62.10, accuracy: tol)
        XCTAssertEqual(BrushCamera.fovDeg(aspect: 0.75), 50.60, accuracy: tol)
        XCTAssertEqual(BrushCamera.fovDeg(aspect: 0.90), 46.0, accuracy: tol)
        XCTAssertEqual(BrushCamera.fovDeg(aspect: 1.6), 46.0, accuracy: tol)
        XCTAssertTrue(BrushCamera.isPortrait(aspect: 0.849))
        XCTAssertFalse(BrushCamera.isPortrait(aspect: 0.85))
    }

    func testRigOrbitEaseBackAndFollow() {
        assertVec(BrushCamera.orbitPosition(look: .zero, yaw: 0.5, pitch: -0.15, dist: 20), SIMD3(9.4808, -2.9888, 17.3546))
        XCTAssertEqual(BrushCamera.easeBackOffset(0.85, dt: 0.5), 0.28294, accuracy: tol)
        XCTAssertEqual(BrushCamera.easeBackOffset(0.85, dt: 1.0), 0.09418, accuracy: tol)
        XCTAssertEqual(BrushCamera.followFactor(rate: 6.8, dt: 1.0 / 60.0), 0.10715, accuracy: tol)
        XCTAssertEqual(BrushCamera.followRate(brushAlong: true, reducedMotion: false), 6.8)
        XCTAssertEqual(BrushCamera.followRate(brushAlong: false, reducedMotion: false), 7.5)
        XCTAssertEqual(BrushCamera.followRate(brushAlong: false, reducedMotion: true), 7.5)
    }

    func testFingerLimitsAndGains() {
        let far = BrushCamera.brushOrbitDrag(yaw: 0, pitch: 0, dxPoints: -1000, dyPoints: 1000)
        XCTAssertEqual(far.yaw, 0.85, accuracy: tol)
        XCTAssertEqual(far.pitch, 0.45, accuracy: tol)
        let near = BrushCamera.brushOrbitDrag(yaw: 0, pitch: 0, dxPoints: 100, dyPoints: -100)
        XCTAssertEqual(near.yaw, -0.55, accuracy: tol)
        XCTAssertEqual(near.pitch, -0.35, accuracy: tol)
        let hubFar = BrushCamera.hubOrbitDrag(yaw: 0, pitch: 0.34, dxPoints: -1000, dyPoints: 1000)
        XCTAssertEqual(hubFar.yaw, 0.85, accuracy: tol)
        XCTAssertEqual(hubFar.pitch, 0.82, accuracy: tol)
        let hubLow = BrushCamera.hubOrbitDrag(yaw: 0, pitch: 0.34, dxPoints: 1000, dyPoints: -1000)
        XCTAssertEqual(hubLow.yaw, -0.85, accuracy: tol)
        XCTAssertEqual(hubLow.pitch, 0.18, accuracy: tol)
        let hubStep = BrushCamera.hubOrbitDrag(yaw: 0, pitch: 0.34, dxPoints: 20, dyPoints: 20)
        XCTAssertEqual(hubStep.yaw, -0.11, accuracy: tol)
        XCTAssertEqual(hubStep.pitch, 0.41, accuracy: tol)
        XCTAssertEqual(BrushCamera.arrivalOrbitDrag(yaw: 0, dxPoints: -1000), 0.75, accuracy: tol)
        XCTAssertEqual(BrushCamera.arrivalOrbitDrag(yaw: 0, dxPoints: 100), -0.5, accuracy: tol)
    }

    // MARK: - The other screens

    func testHomeFraming() {
        let portrait = BrushCamera.hubCamera(yaw: BrushCamera.hubRestYaw, pitch: BrushCamera.hubRestPitch, portrait: true)
        assertVec(portrait.pos, SIMD3(32, 16.6842, 58.8079))
        assertVec(portrait.look, SIMD3(32, 3.2, 14.6))
        let landscape = BrushCamera.hubCamera(yaw: 0, pitch: 0.34, portrait: false)
        assertVec(landscape.pos, SIMD3(32, 8.7367, 36.3406))
        assertVec(landscape.look, SIMD3(32, 2.3, 14.6))
        // a held phone's tilt turns it a little
        let tilted = BrushCamera.hubCamera(yaw: 0, pitch: 0.34, portrait: false, parallaxX: 1, parallaxY: 1)
        assertVec(tilted.pos, BrushCamera.orbitPosition(look: BrushCamera.hubCenter, yaw: 0.085, pitch: 0.292, dist: 22))
        // the web's own fit backs off along the same line
        let backed = BrushCamera.hubCamera(yaw: 0, pitch: 0.34, portrait: false, dolly: 1.5)
        assertVec(backed.pos, BrushCamera.orbitPosition(look: BrushCamera.hubCenter, yaw: 0, pitch: 0.34, dist: 33))
    }

    func testArrivalFramingPerBeat() {
        let rows: [(Int, Bool, SIMD3<Double>, SIMD3<Double>)] = [
            (0, true, SIMD3(32, 143.8, 36), SIMD3(32, 141.8, 16)),
            (0, false, SIMD3(32, 148.4, 31.5), SIMD3(32, 146.2, 16)),
            (1, true, SIMD3(32, 141.6, 39.7), SIMD3(32, 139.6, 18.2)),
            (1, false, SIMD3(32, 145.4, 33.2), SIMD3(32, 143.2, 18.2)),
            (2, true, SIMD3(32, 144.4, 33.5), SIMD3(32, 142.6, 16)),
            (2, false, SIMD3(32, 148.2, 29.5), SIMD3(32, 146.5, 16)),
            (3, true, SIMD3(32, 98.5, 90), SIMD3(32, 91.5, 16)),
            (3, false, SIMD3(32, 109, 64), SIMD3(32, 103.5, 16)),
        ]
        for (beat, portrait, pos, look) in rows {
            let pose = BrushCamera.arrivalCamera(beat: beat, yaw: 0, portrait: portrait)
            assertVec(pose.pos, pos)
            assertVec(pose.look, look)
        }
        // the hardness line-up only slides sideways when turned
        let turned = BrushCamera.arrivalCamera(beat: 1, yaw: 0.5, portrait: true)
        assertVec(turned.pos, SIMD3(36.6384, 141.6, 37.0680))
    }

    /// Aimed at the subject itself, filling the free band and no wider in the picture on a tablet than on a phone.
    func testArrivalInTheFreeBand() {
        // aspect, beat, distance: the same rows as tests/brushCamera.test.ts
        let rows: [(Double, Int, Double)] = [
            (0.46, 0, 14.3054),
            (0.46, 1, 24.2854),
            (0.46, 2, 12.1492),
            (0.46, 3, 64.4039),
            (0.625, 0, 12.2685),
            (0.625, 1, 20.8275),
            (0.625, 2, 10.4193),
            (0.625, 3, 55.2338),
            (0.75, 0, 11.585),
            (0.75, 1, 19.6671),
            (0.75, 2, 10.6559),
            (0.75, 3, 56.4138),
        ]
        for (aspect, beat, away) in rows {
            let fov = BrushCamera.fovDeg(aspect: aspect)
            let pose = BrushCamera.arrivalCameraInBand(beat: beat, yaw: 0, portrait: true, band01: 0.75, verticalFovDeg: fov, aspect: aspect)
            let d = pose.pos - pose.look
            XCTAssertEqual((d.x * d.x + d.y * d.y + d.z * d.z).squareRoot(), away, accuracy: 0.001)
            // moved up the picture, it is seen from the same distance and the same side
            let moved = BrushCamera.movedInPicture(pose, up: 0.2, verticalFovDeg: fov)
            assertVec(moved.pos - moved.look, d)
            XCTAssertEqual(pose.look.y - moved.look.y, 0.4 * tan(fov * .pi / 360) * away, accuracy: 0.001)
        }
    }

    /// On a phone held sideways the story card takes the right half: each subject is in the middle of the rest, under
    /// the bar, and no larger than it, the hardness line-up from side to side too.
    func testArrivalBesideTheCard() {
        for (aspect, free) in [(956.0 / 440, (x: 0.0, y: 0.14, width: 0.5, height: 0.86)), (667.0 / 375, (x: 0.0, y: 0.15, width: 0.5, height: 0.85))] {
            let fov = BrushCamera.fovDeg(aspect: aspect)
            let tanHalf = tan(fov * .pi / 360)
            for (beat, tall, wide) in [(0, 5.4, 5.4), (1, 8.0, 14.4), (2, 6.8, 6.8), (3, 2 * GameConfig.earthBackdropRadius, 2 * GameConfig.earthBackdropRadius)] {
                let band = BrushCamera.arrivalBand(width: free.width, height: free.height, aspect: aspect)
                let plain = BrushCamera.arrivalCameraInBand(beat: beat, yaw: 0.2, portrait: false, band01: band, verticalFovDeg: fov, aspect: aspect)
                let pose = BrushCamera.movedInPicture(
                    plain, up: 0.5 - (free.y + free.height / 2), right: (free.x + free.width / 2 - 0.5) * aspect, verticalFovDeg: fov
                )
                // where the subject itself is in the picture, from the middle, in picture heights
                let d = pose.look - pose.pos
                let away = (d.x * d.x + d.y * d.y + d.z * d.z).squareRoot()
                let f = d / away
                let side = SIMD3(-f.z, 0, f.x) / hypot(f.x, f.z)
                let to = plain.look - pose.pos
                let depth = to.x * f.x + to.y * f.y + to.z * f.z
                let x = (to.x * side.x + to.z * side.z) / (depth * 2 * tanHalf)
                XCTAssertEqual(x / aspect + 0.5, 0.25, accuracy: 0.02, "beat \(beat)")
                XCTAssertLessThanOrEqual(tall / (2 * tanHalf * away), 0.9 * free.height + 1e-9, "beat \(beat)")
                XCTAssertLessThanOrEqual(wide / (2 * tanHalf * away), free.width * aspect, "beat \(beat)")
            }
        }
        XCTAssertEqual(BrushCamera.arrivalBand(width: 1, height: 0.7, aspect: 0.46), 0.7)
    }

    /// Home upright: the camera stands where the arch's widest places are just inside the sides, whatever the screen.
    func testHomesArchFillsTheWidthUpright() {
        for aspect in [360.0 / 640, 390.0 / 844, 412.0 / 892, 768.0 / 1024] {
            let pose = BrushCamera.hubCamera(yaw: BrushCamera.hubRestYaw, pitch: BrushCamera.hubRestPitch, portrait: true, aspect: aspect)
            let sight = pose.look - pose.pos
            let f = sight / (sight.x * sight.x + sight.y * sight.y + sight.z * sight.z).squareRoot()
            let tanAcross = tan(BrushCamera.fovDeg(aspect: aspect) * .pi / 360) * aspect
            // across the picture, 1 at its side edge (the rest camera has no turn, so right is x)
            let widest = BrushCamera.hubArchOutline.map { p -> Double in
                let to = SIMD3(0, p.y, p.z) - SIMD3(0, pose.pos.y, pose.pos.z)
                return p.x / ((to.y * f.y + to.z * f.z) * tanAcross)
            }.max() ?? 0
            XCTAssertEqual(widest, 1 - 2 * BrushCamera.hubSideAir, accuracy: 0.001, "aspect \(aspect)")
        }
    }

    /// Home upright: the Earth and its ring stand whole in the middle of the free sky and fill it, whatever the screen
    /// and however high a panel reaches.
    func testHomesEarthFillsTheFreeSky() throws {
        for aspect in [0.46, 0.56, 0.75] {
            let rest = BrushCamera.hubCamera(yaw: BrushCamera.hubRestYaw, pitch: BrushCamera.hubRestPitch, portrait: true, aspect: aspect)
            let fov = BrushCamera.fovDeg(aspect: aspect)
            for (top, bottom) in [(0.14, 0.54), (0.14, 0.47), (0.08, 0.6)] {
                let fit = try XCTUnwrap(BrushCamera.homeEarthFit(top: top, bottom: bottom, aspect: aspect, verticalFovDeg: fov))
                let sight = rest.look - rest.pos
                let f = sight / (sight.x * sight.x + sight.y * sight.y + sight.z * sight.z).squareRoot()
                let up = SIMD3(0, -f.z, f.y) // the rest camera looks straight along the arch: x is 0
                let place = BrushCamera.homeEarthPlace(sight: sight) + up * fit.lift
                let reach = BrushCamera.homeEarthReach * fit.scale
                let high = BrushCamera.picturePart(of: place + up * reach, pose: rest, verticalFovDeg: fov).down
                let low = BrushCamera.picturePart(of: place - up * reach, pose: rest, verticalFovDeg: fov).down
                XCTAssertEqual((high + low) / 2, (top + bottom) / 2, accuracy: 0.002)
                XCTAssertGreaterThanOrEqual(high, top)
                XCTAssertLessThanOrEqual(low, bottom)
                XCTAssertLessThanOrEqual(low - high, aspect * 0.81)
                XCTAssertGreaterThan(low - high, min((bottom - top) * 0.9, aspect * 0.79))
            }
        }
        XCTAssertNil(BrushCamera.homeEarthFit(top: 0.14, bottom: 0.1, aspect: 0.46, verticalFovDeg: 60))
    }

    func testStarDockGemAndWingsThroughZoom() {
        func dock(_ w: Double, _ h: Double, _ zoom: Double) -> CameraPose {
            BrushCamera.stageCamera(probeX: 10, probeZ: 25.18, portrait: w < h, zoom: zoom,
                                    hostId: "prism_vault", aspect: w / h, height: h)
        }
        assertVec(dock(320, 568, 1).pos, SIMD3(10, 10.18, 34.87720))
        assertVec(dock(390, 844, 1.5).pos, SIMD3(10, 7.55, 31.80316))
        assertVec(dock(844, 390, 2).pos, SIMD3(10, 5.5, 31.26913))
        let sizes: [(Double, Double)] = [(320, 568), (390, 844), (768, 1024), (844, 390), (568, 320), (768, 600), (1280, 720)]
        for (w, h) in sizes {
            var last = Double.infinity
            for zoom in [1.0, 1.25, 1.5, 1.75, 2] {
                let camera = dock(w, h, zoom)
                let axis = camera.pos - camera.look
                XCTAssertEqual(axis.x, 0)
                XCTAssertEqual(axis.y / axis.z, w < h ? 6.43 / 9.18 : 5.52 / 10.38, accuracy: tol)
                XCTAssertLessThan(camera.pos.z, last)
                last = camera.pos.z
                func row(_ y: Double, _ z: Double) -> Double {
                    BrushCamera.picturePart(of: SIMD3(10, y, z), pose: camera, verticalFovDeg: BrushCamera.fovDeg(aspect: w / h)).down
                }
                XCTAssertGreaterThan(row(2.7, 20), 0.19)
                XCTAssertLessThan(row(1.4, 20) + 0.12, row(1.5, 25.18))
                XCTAssertLessThan(row(0.18, 25.45), 0.81)
                for (x, z) in [(10.0, 14.0), (17.2, 14.0), (18.0, 25.18), (32.0, 14.0)] {
                    let regular = BrushCamera.stageCamera(probeX: x, probeZ: z, portrait: w < h, zoom: zoom)
                    let vault = BrushCamera.stageCamera(probeX: x, probeZ: z, portrait: w < h, zoom: zoom,
                                                        hostId: "prism_vault", aspect: w / h, height: h)
                    assertVec(vault.pos, regular.pos)
                    assertVec(vault.look, regular.look)
                }
            }
        }
    }

    func testStarDockRimFitsTallPhones() {
        func dock(_ w: Double, _ h: Double, _ z: Double, _ zoom: Double) -> CameraPose {
            BrushCamera.stageCamera(probeX: 10, probeZ: z, portrait: true, zoom: zoom,
                                    hostId: "prism_vault", aspect: w / h, height: h)
        }
        assertVec(dock(390, 844, 20.58, 2).pos, SIMD3(10, 6.468052, 28.277679))
        let sizes: [(Double, Double)] = [(390, 844), (360, 820), (360, 720), (320, 568)]
        for (w, h) in sizes {
            let fov = BrushCamera.fovDeg(aspect: w / h)
            for zoom in [1.0, 1.25, 1.5, 1.75, 2] {
                let camera = dock(w, h, 20.58, zoom)
                for x in [7.375, 12.625] {
                    let point = SIMD3(x, 1.45, 19.375)
                    let depth = BrushCamera.picturePart(of: point, pose: camera, verticalFovDeg: fov).depth
                    let offset = abs(x - camera.pos.x) * h / (2 * depth * tan(fov * .pi / 360))
                    XCTAssertGreaterThan(w / 2 - offset, 10)
                }
                var previous = dock(w, h, 14, zoom).pos.z
                for i in 1...100 {
                    let next = dock(w, h, 14 + Double(i) / 10, zoom).pos.z
                    XCTAssertGreaterThan(next - previous, 0)
                    XCTAssertLessThan(next - previous, 0.21)
                    previous = next
                }
            }
        }
    }

    func testCollegeWharfFramesBothTargetsThroughZoomAndRelease() {
        func pier(_ w: Double, _ h: Double, _ z: Double, _ zoom: Double) -> CameraPose {
            BrushCamera.stageCamera(probeX: 9, probeZ: z, portrait: w < h, zoom: zoom,
                                    hostId: "lantern_canals", aspect: w / h, height: h)
        }
        assertVec(pier(844, 390, 8.94, 1).pos, SIMD3(9.802222, 9.2, 15.45))
        assertVec(pier(844, 390, 7.4, 2).pos, SIMD3(9.802222, 8.45, 15.044651))
        assertVec(pier(390, 844, 7.4, 2).pos, SIMD3(11.4, 9.217203, 22.307873))
        let sizes: [(Double, Double)] = [(844, 390), (568, 320), (390, 844), (360, 820), (320, 568),
                                         (768, 1024), (768, 600), (840, 820), (1280, 720)]
        for (w, h) in sizes {
            let fov = BrushCamera.fovDeg(aspect: w / h)
            var last = Double.infinity
            for zoom in [1.0, 1.25, 1.5, 1.75, 2] {
                let pose = pier(w, h, 7.4, zoom)
                XCTAssertLessThan(pose.pos.z, last)
                last = pose.pos.z
                let wing = BrushCamera.picturePart(of: SIMD3(7.55, 1.7, 6.5), pose: pose, verticalFovDeg: fov)
                let gem = BrushCamera.picturePart(of: SIMD3(15.65, 2.5, 7.65), pose: pose, verticalFovDeg: fov)
                let bar = BrushCamera.picturePart(of: SIMD3(10, 0.4, 12.12), pose: pose, verticalFovDeg: fov)
                let focal = h / (2 * tan(fov * .pi / 360))
                XCTAssertGreaterThan(w / 2 - (pose.pos.x - 7.55) * focal / wing.depth, 8)
                XCTAssertGreaterThan(wing.down * h, 81)
                XCTAssertGreaterThan(w / 2 - (15.65 - pose.pos.x) * focal / gem.depth, 8)
                XCTAssertGreaterThan((1 - bar.down) * h, h < 500 ? 14 : 54)
                var previous = pose.pos.z
                for i in 1...146 {
                    let next = pier(w, h, 7.4 + Double(i) / 10, zoom).pos.z
                    XCTAssertGreaterThanOrEqual(next - previous, -tol)
                    XCTAssertLessThanOrEqual(next - previous, 0.1 + tol)
                    previous = next
                }
            }
        }
    }

    func testFirstLockStaysInViewAllTheWayToTheCollegeWharfHelper() {
        func pier(_ w: Double, _ h: Double, _ x: Double, _ z: Double, _ zoom: Double) -> CameraPose {
            BrushCamera.stageCamera(probeX: x, probeZ: z, portrait: BrushCamera.isPortrait(aspect: w / h),
                                    zoom: zoom, hostId: "lantern_canals", aspect: w / h, height: h)
        }
        assertVec(pier(844, 390, 15, 7.5, 2).pos, SIMD3(12.543335, 9.777273, 15.506723))
        assertVec(pier(390, 844, 15, 7.5, 2).pos, SIMD3(12.543335, 8.856551, 22.760995))
        let sizes: [(Double, Double)] = [(844, 390), (568, 320), (390, 844), (320, 812),
                                         (320, 568), (768, 1024), (800, 820), (1280, 720)]
        for (w, h) in sizes {
            let fov = BrushCamera.fovDeg(aspect: w / h)
            let focal = h / (2 * tan(fov * .pi / 360))
            var last = Double.infinity
            for zoom in [1.0, 1.25, 1.5, 1.75, 2] {
                let gem = pier(w, h, 15, 7.5, zoom)
                XCTAssertLessThan(gem.pos.z, last)
                last = gem.pos.z
                var previous = pier(w, h, 9, 7.4, zoom).pos.x
                for i in 1...36 {
                    let x = 9 + Double(i) / 4
                    let z = 7.4 + (x - 9) / 60
                    let pose = pier(w, h, x, z, zoom)
                    XCTAssertGreaterThanOrEqual(pose.pos.x - previous, -tol)
                    XCTAssertLessThan(pose.pos.x - previous, 0.65)
                    previous = pose.pos.x
                    if x > 15 { continue }
                    for end in [9.3, 10.7] {
                        let bar = BrushCamera.picturePart(of: SIMD3(end, 0.18, 12.18), pose: pose, verticalFovDeg: fov)
                        XCTAssertGreaterThan(w / 2 - abs(end - pose.pos.x) * focal / bar.depth, 8)
                        XCTAssertGreaterThan((1 - bar.down) * h, 8)
                    }
                    let wing = BrushCamera.picturePart(of: SIMD3(x + 1.45, 2.4, z + 0.2), pose: pose, verticalFovDeg: fov)
                    XCTAssertGreaterThan(w / 2 - (x + 1.45 - pose.pos.x) * focal / wing.depth, 5)
                }
                XCTAssertEqual(previous, 18, accuracy: tol)
            }
        }
    }

    func testVaultFollowAndLevelDrop() {
        for dt in [1.0 / 30, 1.0 / 60, 1.0 / 120] {
            XCTAssertEqual(BrushCamera.vaultPanCatchUp(x: 10, z: 25.18, dt: dt), 0)
            XCTAssertEqual(BrushCamera.vaultPanCatchUp(x: 38, z: 16, dt: dt), 0)
            for (x, z) in [(17.2, 10.0), (20.8, 10.0), (43.2, 22.0), (46.8, 22.0)] {
                XCTAssertEqual(BrushCamera.vaultPanCatchUp(x: x, z: z, dt: dt), BrushCamera.followFactor(rate: 18, dt: dt))
            }
        }
        let layouts: [(Double, Double, Double)] = [
            (844, 390, 18 + 1.5 * 40 / 110), (390, 844, 15), (320, 812, 15), (768, 1024, 16.265625), (320, 568, 16.5)
        ]
        for (w, h, distance) in layouts {
            for zoom in [1.0, 1.5, 2.0] {
                for z in [12.55, 14.2, 16.0, 17.8, 19.45] {
                    let rig = BrushCamera.stageCamera(probeX: 38, probeZ: z, portrait: w < h, zoom: zoom,
                                                      hostId: "prism_vault", aspect: w / h, height: h)
                    XCTAssertEqual(rig.pos.x, 38)
                    XCTAssertEqual(rig.look.x, 38)
                    let offset = rig.pos - rig.look
                    XCTAssertEqual(offset.y / offset.z, w < h ? 6.43 / 9.18 : 5.52 / 10.38, accuracy: 1e-9)
                    XCTAssertEqual(hypot(offset.y, offset.z), distance - 1.8 * (zoom - 1), accuracy: 1e-9)
                }
            }
        }
    }

    func testReefAndVaultApproachesFrameTheLandingAndBothWings() {
        for (w, h) in [(390.0, 844.0), (320.0, 812.0), (568.0, 320.0), (844.0, 390.0), (1280.0, 720.0)] {
            let fov = BrushCamera.fovDeg(aspect: w / h)
            let focal = h / (2 * tan(fov * .pi / 360))
            for zoom in [1.0, 1.5, 2.0] {
                for dir in [-1.0, 1.0] {
                    for z in [10.0, 22.0] {
                        let gates = [("geyser_reef", 32 + dir * 10.7), ("prism_vault", z == 10 ? 19.0 : 45.0)]
                        for (host, center) in gates {
                            let x = center - dir * 3.4
                            let rig = BrushCamera.stageCamera(probeX: x, probeZ: z, portrait: w < h, zoom: zoom,
                                                             hostId: host, aspect: w / h, height: h)
                            XCTAssertEqual(rig.pos.x, rig.look.x)
                            XCTAssertGreaterThan(rig.pos.z, rig.look.z)
                            func clearance(_ point: SIMD3<Double>) -> Double {
                                let depth = BrushCamera.picturePart(of: point, pose: rig, verticalFovDeg: fov).depth
                                return w / 2 - abs(point.x - rig.pos.x) * focal / depth
                            }
                            // The outside of the ring and the opposite wing at the limit of zip range.
                            XCTAssertGreaterThan(clearance(SIMD3(center + dir * 2.34, 0.35, z)), 5)
                            XCTAssertGreaterThan(clearance(SIMD3(x - dir * 1.55, 1.35, z + 0.1)), 5)
                            if host == "geyser_reef", zoom == 2 && w == 390 && dir < 0 && z == 22 {
                                assertVec(rig.pos, SIMD3(22.65, 13.129600, 30.788507))
                            }
                            if host == "geyser_reef", zoom == 2 && w == 568 && dir > 0 && z == 10 {
                                assertVec(rig.pos, SIMD3(41, 4.859835, 16.885342))
                            }
                        }
                    }
                }
            }
        }
    }

    func testMovingPastCollegeWharfAndBackKeepsTheShipInFrameAndTheLockAtTheGem() {
        for (w, h) in [(390.0, 844.0), (320.0, 812.0), (768.0, 1024.0)] {
            let fov = BrushCamera.fovDeg(aspect: w / h)
            let focal = h / (2 * tan(fov * .pi / 360))
            for zoom in [1.0, 1.25, 1.5, 1.75, 2.0] {
                func at(_ x: Double) -> CameraPose {
                    BrushCamera.stageCamera(probeX: x, probeZ: 7.4, portrait: true, zoom: zoom,
                                            hostId: "lantern_canals", aspect: w / h, height: h)
                }
                for fps in [30, 60, 120] {
                    let dt = 1.0 / Double(fps)
                    let glide = BrushCamera.followFactor(rate: BrushCamera.followRateOther, dt: dt)
                    var rig = at(9)
                    var margin = Double.infinity, lock = Double.infinity
                    func clearance(_ point: SIMD3<Double>) -> Double {
                        let depth = BrushCamera.picturePart(of: point, pose: rig, verticalFovDeg: fov).depth
                        return w / 2 - abs(point.x - rig.pos.x) * focal / depth
                    }
                    // Full stick speed out and back, including the descent and the direction change.
                    for i in 1...(3 * fps) {
                        let t = Double(i) * dt
                        let x = 9 + 9.2 * (1.5 - abs(t - 1.5))
                        let goal = at(x)
                        let extra = BrushCamera.canalPanCatchUp(lookZ: goal.look.z, zoom: zoom, dt: dt)
                        rig.pos += (goal.pos - rig.pos) * glide
                        rig.look += (goal.look - rig.look) * glide
                        rig.pos.x += (goal.pos.x - rig.pos.x) * extra
                        rig.look.x += (goal.look.x - rig.look.x) * extra
                        margin = min(margin, clearance(SIMD3(x - 1.25, 2.1, 7.6)), clearance(SIMD3(x + 1.25, 2.1, 7.6)))
                        if t <= 1.5 && x <= 15 { lock = min(lock, clearance(SIMD3(9.3, 0.18, 12.18))) }
                        if w == 390 && zoom == 2 && fps == 60 && i == 90 {
                            assertVec(rig.pos, SIMD3(22.375428, 6.193586, 14.781761))
                        }
                    }
                    XCTAssertGreaterThan(margin, w == 320 ? 2 : 12)
                    XCTAssertGreaterThan(lock, 8)
                }
            }
        }
        XCTAssertEqual(BrushCamera.canalPanCatchUp(lookZ: 7, zoom: 1, dt: 1.0 / 60), 0)
        XCTAssertEqual(BrushCamera.canalPanCatchUp(lookZ: 16, zoom: 2, dt: 1.0 / 60), 0)
    }

    func testSweepFitsWhileSteeringSouthAfterLanding() {
        let screens: [(Double, Double, Double)] = [(844, 390, 390), (1280, 720, 666), (390, 844, 750)]
        for (width, height, bottom) in screens {
            let aspect = width / height
            let fov = BrushCamera.fovDeg(aspect: aspect)
            for host in ["lantern_canals", "prism_vault", "geyser_reef"] {
                for zoom in [1.0, 2.0] {
                    func at(_ z: Double) -> CameraPose {
                        BrushCamera.stageCamera(probeX: 38, probeZ: z, portrait: BrushCamera.isPortrait(aspect: aspect),
                                                zoom: zoom, hostId: host, aspect: aspect, height: height, deckTop: bottom)
                    }
                    for fps in [30, 60, 120] {
                        var rig = at(17.8)
                        let glide = BrushCamera.followFactor(rate: BrushCamera.followRateOther, dt: 1 / Double(fps))
                        var lowest = 0.0
                        for i in 0...fps {
                            let z = min(26.35, 17.8 + Double(i) * 9.2 / Double(fps))
                            let goal = at(z)
                            rig.pos.z += (goal.pos.z - rig.pos.z) * glide
                            rig.look.z += (goal.look.z - rig.look.z) * glide
                            let move = BrushCamera.hydraFrameOffset(pos: rig.pos, look: rig.look, probeZ: z, hullY: 0.77,
                                                                   aspect: aspect, height: height, bottom: bottom)
                            rig.pos += move
                            rig.look += move
                            let point = SIMD3(38.0, 0.39, z + 1.75)
                            let row = BrushCamera.picturePart(of: point, pose: rig, verticalFovDeg: fov).down
                            lowest = max(lowest, height * row)
                        }
                        XCTAssertLessThanOrEqual(lowest, bottom - 8 + 1e-6)
                        XCTAssertEqual(BrushCamera.hydraFrameOffset(pos: rig.pos, look: rig.look, probeZ: 26.35, hullY: 0.77,
                                                                   aspect: aspect, height: height, bottom: bottom).z, 0, accuracy: 1e-9)
                    }
                }
            }
        }
        let rig = BrushCamera.stageCamera(probeX: 38, probeZ: 17.8, portrait: false, zoom: 2)
        XCTAssertEqual(BrushCamera.hydraFrameOffset(pos: rig.pos, look: rig.look, probeZ: 17.8, hullY: 0.77,
                                                   aspect: 844.0 / 390, height: 390).z, 0.1919892224, accuracy: 1e-9)
        XCTAssertEqual(BrushCamera.hydraFrameOffset(pos: rig.pos, look: rig.look, probeZ: 17.8, hullY: 0.77,
                                                   aspect: 844.0 / 390, height: 390, overdrive: true).z, 0.6294892224, accuracy: 1e-9)
        XCTAssertEqual(BrushCamera.hydraFrameOffset(pos: rig.pos, look: rig.look, probeZ: 17.8, hullY: 1.77,
                                                   aspect: 844.0 / 390, height: 390).z, 0)
    }

    func testFoilClearance() {
        // Twin of the web test. Include both directions of follow lag on the highest crest.
        let views: [(Double, Double, Double, Double)] = [
            (844, 390, 81, 390), (568, 320, 81, 320), (1280, 720, 193, 666), (390, 844, 81, 750)
        ]
        for (width, height, top, bottom) in views {
            let aspect = width / height
            let fov = BrushCamera.fovDeg(aspect: aspect)
            for host in ["geyser_reef", "prism_vault", "lantern_canals"] {
                for zoom in [1.0, 1.5, 2.0] {
                    for lag in [-1.2, 0, 1.2] {
                        for boost in [false, true] {
                            var rig = BrushCamera.stageCamera(
                                probeX: 30, probeZ: 22 + lag, portrait: BrushCamera.isPortrait(aspect: aspect),
                                zoom: zoom, hostId: host, aspect: aspect, height: height, deckTop: bottom
                            )
                            func offset(_ pose: CameraPose) -> SIMD3<Double> {
                                BrushCamera.hydraFrameOffset(
                                    pos: pose.pos, look: pose.look, probeZ: 22, hullY: 2.87,
                                    aspect: aspect, height: height, bottom: bottom, overdrive: boost, top: top
                                )
                            }
                            let move = offset(rig)
                            rig.pos += move
                            rig.look += move
                            let wing = SIMD3(30.0, 2.87 + 0.62, 22 - 1.73)
                            let brush = SIMD3(30.0, 2.87 - 0.38, 22 + (boost ? 2.1875 : 1.75))
                            let high = BrushCamera.picturePart(of: wing, pose: rig, verticalFovDeg: fov).down
                            let low = BrushCamera.picturePart(of: brush, pose: rig, verticalFovDeg: fov).down
                            XCTAssertGreaterThanOrEqual(high * height, top + 6 - 1e-6)
                            XCTAssertLessThanOrEqual(low * height, bottom - 8 + 1e-6)
                            XCTAssertLessThan(simd_length(offset(rig)), 1e-9)
                        }
                    }
                }
            }
        }
    }

    func testVerticalZipFraming() {
        let aspect = 844.0 / 390
        let fov = BrushCamera.fovDeg(aspect: aspect)
        let locks: [(Double, Double)] = [(10, 12), (25, 21), (54, 20), (39, 11), (38, 16)]
        for (x, center) in locks {
            let host = x == 38 ? "prism_vault" : "lantern_canals"
            for zoom in [1.0, 2.0] {
                func at(_ z: Double) -> CameraPose {
                    BrushCamera.stageCamera(probeX: x, probeZ: z, portrait: false, zoom: zoom,
                                            hostId: host, aspect: aspect, height: 390)
                }
                for fps in [30, 60, 120] {
                    let dt = 1.0 / Double(fps)
                    let glide = BrushCamera.followFactor(rate: BrushCamera.followRateOther, dt: dt)
                    for dir in [-1.0, 1.0] {
                        let from = Vec2(x: x, z: center - 3.4 * dir), to = Vec2(x: x, z: center + 1.8 * dir)
                        var zip = ProbeZipState(from: from, to: to, duration: GameConfig.flossZipDurationSec)
                        var rig = at(from.z)
                        while zip.elapsed < zip.duration {
                            let step = stepCapillaryZip(&zip, dt: dt)
                            let z = step.pos.z, goal = at(step.pos.z)
                            rig.pos += (goal.pos - rig.pos) * glide
                            rig.look += (goal.look - rig.look) * glide
                            let move = step.done ? 0 : BrushCamera.lockFollowZ(
                                zip: zip, probeZ: z, lookZ: rig.look.z, targetZ: goal.look.z, dt: dt)
                            rig.pos.z += move
                            rig.look.z += move
                            for point in [SIMD3(x, 0.15, z + 1.24 * dir), SIMD3(x, 1.2, z - dir)] {
                                let row = BrushCamera.picturePart(of: point, pose: rig, verticalFovDeg: fov).down
                                XCTAssertTrue(row > 0 && row < 1, "x=\(x) zoom=\(zoom) fps=\(fps) row=\(row)")
                            }
                        }
                    }
                }
            }
        }
        var zip = ProbeZipState(from: Vec2(x: 15, z: 11), to: Vec2(x: 21, z: 10), elapsed: 0.11, duration: 0.22)
        XCTAssertEqual(BrushCamera.lockFollowZ(zip: zip, probeZ: 10.5, lookZ: 8, targetZ: 10, dt: 1.0 / 60), 0)
        zip.to = Vec2(x: 15, z: 17)
        XCTAssertEqual(BrushCamera.lockFollowZ(zip: zip, probeZ: 14, lookZ: 8, targetZ: 10, dt: 0), 0)
        XCTAssertEqual(BrushCamera.lockFollowZ(zip: zip, probeZ: 14, lookZ: 8, targetZ: 10, dt: 1.0 / 60),
                       2.675 * (1 - exp(-95.0 / 60)), accuracy: 1e-10)
    }

    func testCanalBanksStayBelowTheLandscapeView() {
        let host = "lantern_canals"
        let start = BrushCamera.stageCamera(probeX: 9, probeZ: 7.4, portrait: false, hostId: host, aspect: 844.0 / 390, height: 390)
        assertVec(start.pos, SIMD3(9.80222, 9.2, 15.45))
        assertVec(start.look, SIMD3(9.80222, 0.6, 8.05))
        for zoom in [1.0, 1.5, 2.0] {
            for z in [5.65, 12, 21, 26.35] {
                let camera = BrushCamera.stageCamera(probeX: 9, probeZ: z, portrait: false, zoom: zoom, hostId: host)
                let axis = camera.pos - camera.look
                XCTAssertEqual(axis.x, 0)
                XCTAssertGreaterThan(axis.z, 0)
                XCTAssertEqual(axis.y / axis.z, 8.6 / 7.4, accuracy: 1e-8)
                if z <= 21 && (zoom == 1 || z >= 18) {
                    // The upper canal only gets extra room in portrait close-ups.
                    let upright = BrushCamera.stageCamera(probeX: 18, probeZ: z, portrait: true, zoom: zoom)
                    let market = BrushCamera.stageCamera(probeX: 18, probeZ: z, portrait: true, zoom: zoom,
                                                         hostId: host, aspect: 390.0 / 844, height: 844)
                    assertVec(market.pos, upright.pos)
                }
            }
        }
    }

    func testPortraitCanalSternClearsControlsAndApproachKeepsPace() {
        func pose(_ x: Double, _ z: Double, _ zoom: Double, _ w: Double, _ h: Double, _ deck: Double) -> CameraPose {
            BrushCamera.stageCamera(probeX: x, probeZ: z, portrait: true, zoom: zoom,
                                    hostId: "lantern_canals", aspect: w / h, height: h, deckTop: deck)
        }
        assertVec(pose(3.65, 26.35, 1, 320, 568, 474).pos, SIMD3(4.71690, 7.03, 32.26350))
        assertVec(pose(3.65, 26.35, 2, 390, 844, 750).pos, SIMD3(3.65, 4.61875, 30.08284))
        let sizes: [(Double, Double, Double)] = [(320, 568, 448), (390, 844, 750), (390, 844, 575),
                                                  (768, 1024, 876), (768, 1024, 778)]
        for (w, h, deck) in sizes {
            for zoom in [1.0, 1.5, 2.0] {
                let camera = pose(3.65, 26.35, zoom, w, h, deck)
                let tip = BrushCamera.picturePart(of: SIMD3(3.65, 0.15, 26.35 + 1.24), pose: camera,
                                                  verticalFovDeg: BrushCamera.fovDeg(aspect: w / h))
                XCTAssertLessThanOrEqual(tip.down * h, deck + tol)
                XCTAssertEqual(camera.pos.x + pose(60.35, 26.35, zoom, w, h, deck).pos.x, 64, accuracy: tol)
                let axis = camera.pos - camera.look
                XCTAssertEqual(axis.y / axis.z, 6.43 / 9.18, accuracy: tol)
                // At most 0.25 extra over 5.95 units, eased with peak slope 1.5.
                let pace = deck < 0.77 * h && zoom == 2 ? 1 + 1.5 * 0.25 / 5.95 : 1
                var last = pose(25, 20, zoom, w, h, deck).pos.z
                for i in 1...127 {
                    let next = pose(25, 20 + Double(i) * 0.05, zoom, w, h, deck).pos.z
                    XCTAssertGreaterThanOrEqual(next - last, -tol)
                    XCTAssertLessThanOrEqual(next - last, 0.05 * pace + tol)
                    last = next
                }
            }
        }
    }

    func testCanalCameraEasesIntoBothBanksAndClearsTheControls() {
        func eye(_ x: Double, _ z: Double, _ zoom: Double, _ w: Double, _ h: Double) -> SIMD3<Double> {
            BrushCamera.stageCamera(probeX: x, probeZ: z, portrait: false, zoom: zoom,
                                    hostId: "lantern_canals", aspect: w / h, height: h).pos
        }
        assertVec(eye(3.65, 5.65, 1, 568, 320), SIMD3(6.90059, 9.2, 14.45))
        assertVec(eye(3.65, 5.65, 2, 844, 390), SIMD3(5.939027, 5.975, 10.64489))
        assertVec(eye(60.35, 26.35, 2, 1024, 768), SIMD3(58.912395, 5.975, 30.22917))
        for zoom in [1.0, 1.5, 2.0] {
            var previous = eye(3.65, 16, zoom, 844, 390).x
            for x in stride(from: 3.75, through: 14, by: 0.1) {
                let west = eye(x, 16, zoom, 844, 390).x
                let east = eye(64 - x, 16, zoom, 844, 390).x
                XCTAssertEqual(west + east, 64, accuracy: tol)
                XCTAssertGreaterThanOrEqual(west, previous)
                XCTAssertLessThanOrEqual(west - previous, 0.1 + tol)
                previous = west
            }
            XCTAssertEqual(eye(14, 16, zoom, 844, 390).x, 14)
        }
    }

    func testStageAndScoreScreen() {
        let upright = BrushCamera.stageCamera(probeX: 10, probeZ: 16, portrait: true)
        assertVec(upright.pos, SIMD3(10, 7.03, 24.18))
        assertVec(upright.look, SIMD3(10, 0.6, 15))
        // upright: 35 degrees down, 11.2 from the look point
        func away(_ p: CameraPose) -> (Double, Double) { (p.pos.y - p.look.y, p.pos.z - p.look.z) }
        let (uy, uz) = away(upright)
        XCTAssertEqual(hypot(uy, uz), 11.2, accuracy: 0.01)
        XCTAssertEqual(atan2(uy, uz) * 180 / .pi, 35, accuracy: 0.05)
        // upright, the camera stops 10.4 from the north edge, 9.6 from the south edge and 4.8 from the sides
        assertVec(BrushCamera.stageCamera(probeX: 10, probeZ: 5.65, portrait: true).look, SIMD3(10, 0.6, 9.4))
        assertVec(BrushCamera.stageCamera(probeX: 10, probeZ: 26.35, portrait: true).look, SIMD3(10, 0.6, 21.4))
        assertVec(BrushCamera.stageCamera(probeX: 2.65, probeZ: 16, portrait: true).pos, SIMD3(4.8, 7.03, 24.18))
        assertVec(BrushCamera.stageCamera(probeX: 61.35, probeZ: 16, portrait: true).pos, SIMD3(59.2, 7.03, 24.18))
        assertVec(BrushCamera.stageCamera(probeX: 30, probeZ: 16, portrait: true, stageWidth: 32, stageDepth: 32).pos, SIMD3(27.2, 7.03, 24.18))
        // sideways it stops 7.2 from the sides and the south edge and the same distance north, looking 3 ahead
        assertVec(BrushCamera.stageCamera(probeX: 3.65, probeZ: 16, portrait: false).look, SIMD3(7.2, 0.6, 13))
        assertVec(BrushCamera.stageCamera(probeX: 10, probeZ: 26.35, portrait: false).look, SIMD3(10, 0.6, 21.8))
        assertVec(BrushCamera.stageCamera(probeX: 10, probeZ: 2, portrait: false).look, SIMD3(10, 0.6, 7.4))
        // the 2x choice comes 1.6 times as near: as near as 2x was before 1x came 20% nearer
        XCTAssertEqual(BrushCamera.stageZoomNearness(1), 1)
        XCTAssertEqual(BrushCamera.stageZoomNearness(2), 1.6, accuracy: 1e-12)
        XCTAssertEqual(BrushCamera.stageZoomNearness(0.5), 1)
        let near = BrushCamera.stageCamera(probeX: 10, probeZ: 16, portrait: true, zoom: 2)
        assertVec(near.look, SIMD3(10, 0.6, 16 - 1 / 1.6))
        assertVec(near.pos, SIMD3(10, 0.6 + (7.03 - 0.6) / 1.6, 16 - 1 / 1.6 + (8.18 + 1) / 1.6))
        let (ny, nz) = away(near)
        XCTAssertEqual(hypot(ny, nz), 7.0, accuracy: 0.05)
        assertVec(BrushCamera.stageCamera(probeX: 10, probeZ: 30, portrait: true, zoom: 2).look, SIMD3(10, 0.6, 32 - 4.5 - 5.1 / 1.6 - 1 / 1.6))
        assertVec(BrushCamera.stageCamera(probeX: 1, probeZ: 16, portrait: true, zoom: 2).look, SIMD3(2.5 + 2.3 / 1.6, 0.6, 16 - 1 / 1.6))
        let sideways = BrushCamera.stageCamera(probeX: 10, probeZ: 16, portrait: false)
        assertVec(sideways.pos, SIMD3(10, 6.12, 23.38))
        assertVec(sideways.look, SIMD3(10, 0.6, 13))
        // sideways: 28 degrees down, 11.75 from the look point
        let (sy, sz) = away(sideways)
        XCTAssertEqual(hypot(sy, sz), 11.75, accuracy: 0.01)
        XCTAssertEqual(atan2(sy, sz) * 180 / .pi, 28, accuracy: 0.05)

        // the score screen circles the stage
        let report = BrushCamera.reportCamera(stageWidth: 64, stageDepth: 32, clockSec: 0, reducedMotion: false)
        assertVec(report.pos, SIMD3(32, 24, 38))
        assertVec(report.look, SIMD3(32, 0.5, 16))
        assertVec(BrushCamera.reportCamera(stageWidth: 64, stageDepth: 32, clockSec: 10, reducedMotion: false).pos, SIMD3(49.7869, 24, 3.0530))
        // Reduce Motion holds one angle
        let still = SIMD3<Double>(36.3707, 24, 37.5615)
        assertVec(BrushCamera.reportCamera(stageWidth: 64, stageDepth: 32, clockSec: 0, reducedMotion: true).pos, still)
        assertVec(BrushCamera.reportCamera(stageWidth: 64, stageDepth: 32, clockSec: 99, reducedMotion: true).pos, still)
        // the web's own fit backs off keeping the angle
        assertVec(BrushCamera.reportCamera(stageWidth: 64, stageDepth: 32, clockSec: 0, reducedMotion: false, dolly: 2).pos, SIMD3(32, 47.5, 60))
    }
}

final class HomeBesideDeckTests: XCTestCase {
    /// Where a point shows, from -1 (left, bottom) to 1, through the lens, from the camera at rest.
    private func shown(_ point: SIMD3<Double>, _ pose: CameraPose, shift: Double, aspect: Double) -> SIMD2<Float> {
        let ahead = simd_normalize(pose.look - pose.pos)
        let right = simd_normalize(simd_cross(ahead, SIMD3<Double>(0, 1, 0)))
        let up = simd_cross(right, ahead)
        let to = point - pose.pos
        let eye = SIMD4<Float>(Float(simd_dot(to, right)), Float(simd_dot(to, up)), Float(-simd_dot(to, ahead)), 1)
        let lens = BrushCamera.offCentreProjection(
            verticalFovDeg: BrushCamera.fovDeg(aspect: aspect), aspect: aspect, near: 0.1, far: 500, shiftX: shift)
        let clip = lens * eye
        return SIMD2(clip.x / clip.w, clip.y / clip.w)
    }

    func testTheArchStaysLevelInTheMiddleOfWhatThePanelLeaves() {
        let aspect = 2.17, deckLeft = 0.52
        let pose = BrushCamera.hubCamera(yaw: 0, pitch: BrushCamera.hubRestPitch, portrait: false, dolly: BrushCamera.homeBesideDolly)
        let shift = BrushCamera.homeBesideShift(deckLeft: deckLeft, aspect: aspect)
        // the two ends of the arch, mirrored about its middle
        let middle = pose.look
        let left = shown(middle + SIMD3(-9, 0, -4), pose, shift: shift, aspect: aspect)
        let right = shown(middle + SIMD3(9, 0, -4), pose, shift: shift, aspect: aspect)
        XCTAssertEqual(left.y, right.y, accuracy: 0.0001)
        // the middle of the free part, in -1...1: its left half
        XCTAssertEqual((left.x + right.x) / 2, Float(deckLeft - 1), accuracy: 0.0001)
    }

    func testNothingMovesUprightOrWithoutAPanel() {
        XCTAssertEqual(BrushCamera.homeBesideShift(deckLeft: 0.52, aspect: 0.46), 0)
        XCTAssertEqual(BrushCamera.homeBesideShift(deckLeft: nil, aspect: 2.17), 0)
    }
}
