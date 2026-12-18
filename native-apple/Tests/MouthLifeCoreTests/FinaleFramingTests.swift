import XCTest
@testable import MouthLifeCore

final class FinaleFramingTests: XCTestCase {
    let upright = 393.0 / 852.0
    let phoneSideways = 852.0 / 393.0
    let iPadSideways = 1366.0 / 1024.0

    func testTheShowBeforeTheEmblemKeepsTheSharedFraming() {
        for aspect in [upright, phoneSideways, iPadSideways] {
            for t in stride(from: 0.0, through: 13.4, by: 0.7) {
                XCTAssertEqual(FinaleFraming.city(t: t, aspect: aspect, reducedMotion: false), .none, "t \(t) aspect \(aspect)")
                XCTAssertEqual(FinaleFraming.city(t: t, aspect: aspect, reducedMotion: true), .none)
            }
        }
    }

    func testUprightTheClimbAndTheRingFillTheScreen() {
        let climb = FinaleFraming.city(t: 24, aspect: upright, reducedMotion: false)
        XCTAssertEqual(climb.zoom, FinaleFraming.climbUpright.zoom, accuracy: 1e-9)
        XCTAssertEqual(climb.lift, FinaleFraming.climbUpright.lift, accuracy: 1e-9)
        let ring = FinaleFraming.city(t: 28, aspect: upright, reducedMotion: false)
        XCTAssertEqual(ring, FinaleFraming.ringUpright)
        // the emblem and the prize are untouched upright
        XCTAssertEqual(FinaleFraming.city(t: 17, aspect: upright, reducedMotion: false), .none)
    }

    func testSidewaysPhoneLiftsThePrizeAndTightensTheRingOnly() {
        let prize = FinaleFraming.city(t: 17, aspect: phoneSideways, reducedMotion: false)
        XCTAssertEqual(prize, FinaleFraming.prizeWide)
        XCTAssertEqual(FinaleFraming.city(t: 24, aspect: phoneSideways, reducedMotion: false), .none)
        XCTAssertEqual(FinaleFraming.city(t: 28, aspect: phoneSideways, reducedMotion: false), FinaleFraming.ringWide)
        XCTAssertEqual(FinaleFraming.city(t: 28, aspect: iPadSideways, reducedMotion: false), FinaleFraming.ringSideways)
        XCTAssertEqual(FinaleFraming.city(t: 17, aspect: iPadSideways, reducedMotion: false), .none)
    }

    func testWithMotionTheFramingEasesWithNoJump() {
        for aspect in [upright, phoneSideways, iPadSideways] {
            var last = FinaleFraming.city(t: 0, aspect: aspect, reducedMotion: false)
            for t in stride(from: 0.0, through: 30.0, by: 1.0 / 60.0) {
                let now = FinaleFraming.city(t: t, aspect: aspect, reducedMotion: false)
                XCTAssertLessThan(abs(now.zoom - last.zoom), 0.03, "zoom jumps at \(t)")
                XCTAssertLessThan(abs(now.lift - last.lift), 0.01, "lift jumps at \(t)")
                last = now
            }
        }
    }

    func testUnderReduceMotionTheFramingCutsWithTheShow() {
        // no easing: whole steps only, at the times the show changes
        XCTAssertEqual(FinaleFraming.city(t: CityFinale.molarEnd - 0.01, aspect: upright, reducedMotion: true), .none)
        XCTAssertEqual(FinaleFraming.city(t: CityFinale.molarEnd, aspect: upright, reducedMotion: true), FinaleFraming.climbUpright)
        XCTAssertEqual(FinaleFraming.city(t: CityFinale.portalOpen, aspect: upright, reducedMotion: true), FinaleFraming.ringUpright)
        XCTAssertEqual(FinaleFraming.city(t: CityFinale.showEnd, aspect: phoneSideways, reducedMotion: true), FinaleFraming.prizeWide)
        for t in stride(from: 0.0, through: 30.0, by: 0.05) {
            let a = FinaleFraming.city(t: t, aspect: upright, reducedMotion: true)
            XCTAssertTrue([FinaleFraming.Adjust.none, FinaleFraming.climbUpright, FinaleFraming.ringUpright].contains(a), "in-between framing at \(t)")
        }
    }

    func testTallScreenBurstsAreLargerAndHigherAndWideScreensKeepTheSharedShow() {
        let shared = SIMD3<Double>(10, 12, -2)
        let wide = FinaleFraming.burst(shared, aspect: phoneSideways)
        XCTAssertEqual(wide.center, shared)
        XCTAssertEqual(wide.scale, 1)
        let tall = FinaleFraming.burst(shared, aspect: upright)
        XCTAssertEqual(tall.scale, 1 + FinaleFraming.tallness(upright), accuracy: 1e-9)
        XCTAssertGreaterThan(tall.scale, 1.95)
        XCTAssertGreaterThan(tall.center.y, shared.y + 10)
        XCTAssertLessThan(abs(tall.center.x), abs(shared.x))
        XCTAssertEqual(tall.center.z, shared.z)
    }

    func testARocketStillClimbsFromItsStartToItsBurst() {
        let shared = SIMD3<Double>(-6, 14, 1)
        let ground = 2.0
        let start = FinaleFraming.rocket(SIMD3(-6, ground, 0), ground: ground, center: shared, aspect: upright)
        XCTAssertEqual(start.y, ground, accuracy: 1e-9)
        let top = FinaleFraming.rocket(SIMD3(-6, shared.y, 0), ground: ground, center: shared, aspect: upright)
        let burst = FinaleFraming.burst(shared, aspect: upright).center
        XCTAssertEqual(top.y, burst.y, accuracy: 1e-9)
        XCTAssertEqual(top.x, burst.x, accuracy: 1e-9)
    }

    func testTheSignIsOneLargeEmblemThatFoldsIntoTheCoin() {
        XCTAssertNil(Finale3D.signEmblem(CityFinale.emblemBurst - 0.01, reducedMotion: false, boost: 1.8))
        let big = Finale3D.signEmblem(CityFinale.emblemBurst + 1.0, reducedMotion: false, boost: 1.8)
        XCTAssertEqual(big?.scale ?? 0, Finale3D.emblemUnit * 1.8, accuracy: 0.05)
        XCTAssertEqual(big?.level, 0)
        // it folds into the coin and is gone by the time the shared fractal is
        let late = Finale3D.signEmblem(CityFinale.emblemEnd + 0.55 * (CityFinale.gatherEnd - CityFinale.emblemEnd), reducedMotion: false, boost: 1.8)
        XCTAssertLessThan(late?.scale ?? 1, (big?.scale ?? 0) * 0.3)
        XCTAssertNil(Finale3D.signEmblem(CityFinale.gatherEnd, reducedMotion: false, boost: 1.8))
        // under Reduce Motion it does not move: it fades
        let still = Finale3D.signEmblem(CityFinale.emblemEnd + 0.3, reducedMotion: true, boost: 1.8)
        XCTAssertEqual(still?.x, Finale3D.emblemCenter.x)
        XCTAssertEqual(still?.yaw, 0)
        XCTAssertLessThan(still?.alpha ?? 1, 1)
        // and never grows or shrinks: full size from its first frame to its last, only fading
        for t in stride(from: CityFinale.emblemBurst, to: CityFinale.gatherEnd, by: 0.05) {
            if let e = Finale3D.signEmblem(t, reducedMotion: true, boost: 1.8) {
                XCTAssertEqual(e.scale, Finale3D.emblemUnit * 1.8, accuracy: 1e-9, "size changes at \(t)")
            }
        }
    }

    func testOnlyTorontoAndOrbitAuroraHaveAnAurora() {
        XCTAssertEqual((0..<5).filter { FinaleFraming.hasAurora($0) }, [0, 4])
    }
}
