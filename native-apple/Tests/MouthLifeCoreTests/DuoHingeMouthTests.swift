import XCTest
@testable import MouthLifeCore

/// iPhone Duo: Home's mouth opens with the phone.
final class DuoHingeMouthTests: XCTestCase {
    func testOnlyAPartlyOpenHingeShowsTheUpperJaw() {
        XCTAssertEqual(DuoHingeMouth.pose(status: nil, angleDegrees: 90, reducedMotion: false), .away)
        XCTAssertEqual(DuoHingeMouth.pose(status: .closed, angleDegrees: 0, reducedMotion: false), .away)
        XCTAssertEqual(DuoHingeMouth.pose(status: .fullyOpen, angleDegrees: 180, reducedMotion: false), .away)
        // less motion: Home stays as it always was
        XCTAssertEqual(DuoHingeMouth.pose(status: .partiallyOpen, angleDegrees: 90, reducedMotion: true), .away)
        XCTAssertEqual(DuoHingeMouth.pose(status: .partiallyOpen, angleDegrees: .nan, reducedMotion: false), .away)
    }

    func testTheGapFollowsTheHinge() {
        // just opened (the hinge reports partly open from about 86°): teeth together
        let shut = DuoHingeMouth.pose(status: .partiallyOpen, angleDegrees: 86, reducedMotion: false)
        XCTAssertEqual(shut.open01, 0)
        XCTAssertEqual(shut.upperOpacity, 1)
        let half = DuoHingeMouth.pose(status: .partiallyOpen, angleDegrees: 105.5, reducedMotion: false)
        XCTAssertEqual(half.open01, 0.5, accuracy: 1e-9)
        let wide = DuoHingeMouth.pose(status: .partiallyOpen, angleDegrees: 130, reducedMotion: false)
        XCTAssertEqual(wide.open01, 1)
        XCTAssertEqual(DuoHingeMouth.upperLift(wide), DuoHingeMouth.liftAtWide)
        XCTAssertEqual(DuoHingeMouth.upperPitchDegrees(wide), DuoHingeMouth.pitchAtWide)
        XCTAssertEqual(DuoHingeMouth.upperLift(shut), 0)
        XCTAssertEqual(DuoHingeMouth.upperPitchDegrees(shut), 0)
        // nearly flat: the upper jaw fades out before the hinge reports fully open
        let flat = DuoHingeMouth.pose(status: .partiallyOpen, angleDegrees: 175, reducedMotion: false)
        XCTAssertEqual(flat.upperOpacity, 0)
        let fading = DuoHingeMouth.pose(status: .partiallyOpen, angleDegrees: 161, reducedMotion: false)
        XCTAssertGreaterThan(fading.upperOpacity, 0)
        XCTAssertLessThan(fading.upperOpacity, 1)
    }

    func testAJawThatIsNotShowingFadesInAtTheHingesGap() {
        // just opened: the jaw fades in with the teeth together, not swung wide and closing
        let target = DuoHingeMouth.pose(status: .partiallyOpen, angleDegrees: 86, reducedMotion: false)
        let first = DuoHingeMouth.eased(.away, toward: target, dt: 1.0 / 120.0)
        XCTAssertEqual(first.open01, 0)
        XCTAssertGreaterThan(first.upperOpacity, 0)
        XCTAssertLessThan(first.upperOpacity, 1)
    }

    func testAJawGoingAwayKeepsItsGapWhileItFades() {
        // shut on the inner display, then the phone closes (the hinge reports closed): the jaw
        // fades out with the teeth still together instead of swinging open
        var pose = DuoHingeMouth.Pose(open01: 0, upperOpacity: 1)
        for _ in 0..<30 { pose = DuoHingeMouth.eased(pose, toward: .away, dt: 1.0 / 120.0) }
        XCTAssertEqual(pose.open01, 0)
        XCTAssertLessThan(pose.upperOpacity, 1)
    }

    func testEasingMovesTowardTheTargetWithoutOvershoot() {
        var pose = DuoHingeMouth.Pose.away
        let target = DuoHingeMouth.Pose(open01: 0.2, upperOpacity: 1)
        for _ in 0..<120 { pose = DuoHingeMouth.eased(pose, toward: target, dt: 1.0 / 120.0) }
        XCTAssertEqual(pose.open01, 0.2, accuracy: 1e-3)
        XCTAssertEqual(pose.upperOpacity, 1, accuracy: 1e-3)
        // a long stall does not jump past the target
        let jump = DuoHingeMouth.eased(.away, toward: target, dt: 5)
        XCTAssertGreaterThanOrEqual(jump.open01, 0.2)
        XCTAssertLessThanOrEqual(jump.upperOpacity, 1)
    }
}
