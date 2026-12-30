import XCTest
@testable import MouthLifeCore

final class FinaleFramingTests: XCTestCase {
    let upright = 393.0 / 852.0
    /// Tall enough for the whole of an upright framing.
    let tallest = 0.45
    let phoneSideways = 852.0 / 393.0
    let iPadSideways = 1366.0 / 1024.0

    /// Owner 2026-12-29: "it needs to be more full frame", in every city.
    func testUprightTheShowFillsTheScreenFromItsFirstShotToItsLast() {
        func framing(_ t: Double) -> FinaleFraming.Adjust { FinaleFraming.city(t: t, aspect: tallest, reducedMotion: false) }
        XCTAssertEqual(framing(3), FinaleFraming.waveUpright)
        XCTAssertEqual(framing(7), FinaleFraming.quietUpright)
        XCTAssertEqual(framing(11), FinaleFraming.heroUpright)
        XCTAssertEqual(framing(15), FinaleFraming.signUpright)
        XCTAssertEqual(framing(17), FinaleFraming.signUpright)
        XCTAssertEqual(framing(20), FinaleFraming.prizeUpright)
        // less of it on a tablet, which has less height to fill
        let tablet = FinaleFraming.city(t: 11, aspect: 0.75, reducedMotion: false).zoom
        XCTAssertGreaterThan(tablet, 1.2)
        XCTAssertLessThan(tablet, FinaleFraming.city(t: 11, aspect: upright, reducedMotion: false).zoom)
    }

    func testSidewaysTheShowBeforeTheEmblemKeepsTheSharedFraming() {
        for aspect in [phoneSideways, iPadSideways] {
            for t in stride(from: 0.0, through: 13.4, by: 0.7) {
                XCTAssertEqual(FinaleFraming.city(t: t, aspect: aspect, reducedMotion: false), .none, "t \(t) aspect \(aspect)")
                XCTAssertEqual(FinaleFraming.city(t: t, aspect: aspect, reducedMotion: true), .none)
            }
        }
    }

    func testUprightEachCityOfTheGrandEndingFillsTheScreen() {
        typealias E = CityFinale.Ending
        XCTAssertEqual(FinaleFraming.ending(t: E.creditsStart, aspect: tallest), FinaleFraming.creditsUpright)
        XCTAssertEqual(FinaleFraming.ending(t: E.finaleStart - 0.01, aspect: tallest), FinaleFraming.creditsUpright)
        for t in [0, E.creditsStart - 0.01, E.finaleStart, 70] { XCTAssertEqual(FinaleFraming.ending(t: t, aspect: tallest), .none) }
        for aspect in [phoneSideways, iPadSideways] { XCTAssertEqual(FinaleFraming.ending(t: 30, aspect: aspect), .none) }
    }

    func testUprightTheClimbAndTheRingFillTheScreen() {
        let climb = FinaleFraming.city(t: 24, aspect: upright, reducedMotion: false)
        XCTAssertEqual(climb.zoom, FinaleFraming.climbUpright.zoom, accuracy: 1e-9)
        XCTAssertEqual(climb.lift, FinaleFraming.climbUpright.lift, accuracy: 1e-9)
        let ring = FinaleFraming.city(t: 28, aspect: upright, reducedMotion: false)
        XCTAssertEqual(ring, FinaleFraming.ringUpright)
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
        XCTAssertEqual(FinaleFraming.city(t: CityFinale.molarEnd - 0.01, aspect: tallest, reducedMotion: true), FinaleFraming.prizeUpright)
        XCTAssertEqual(FinaleFraming.city(t: CityFinale.molarEnd, aspect: upright, reducedMotion: true), FinaleFraming.climbUpright)
        XCTAssertEqual(FinaleFraming.city(t: CityFinale.portalOpen, aspect: upright, reducedMotion: true), FinaleFraming.ringUpright)
        XCTAssertEqual(FinaleFraming.city(t: CityFinale.showEnd, aspect: phoneSideways, reducedMotion: true), FinaleFraming.prizeWide)
        for t in stride(from: 0.0, through: 30.0, by: 0.05) {
            let a = FinaleFraming.city(t: t, aspect: tallest, reducedMotion: true)
            let whole = [FinaleFraming.quietUpright, FinaleFraming.heroUpright, FinaleFraming.signUpright, FinaleFraming.prizeUpright, FinaleFraming.climbUpright, FinaleFraming.ringUpright]
            XCTAssertTrue(whole.contains(a), "in-between framing at \(t)")
        }
    }

    func testARocketStillClimbsFromItsStartToItsBurst() {
        XCTAssertEqual(FinaleFraming.rocketTo(2, ground: 2, burstY: 14, toY: 27), 2, accuracy: 1e-9)
        XCTAssertEqual(FinaleFraming.rocketTo(8, ground: 2, burstY: 14, toY: 27), 14.5, accuracy: 1e-9)
        XCTAssertEqual(FinaleFraming.rocketTo(14, ground: 2, burstY: 14, toY: 27), 27, accuracy: 1e-9)
    }

    func testAShellThatBloomsIntoTheEmblemIsDrawnInTowardsTheMiddle() {
        XCTAssertEqual(FinaleFraming.heroBurstX(60, shaped: false), 60)
        XCTAssertEqual(FinaleFraming.heroBurstX(60, shaped: true), 46)
        XCTAssertEqual(FinaleFraming.heroBurstX(4, shaped: true), 18)
        XCTAssertEqual(FinaleFraming.heroBurstX(32, shaped: true), 32)
    }

    // MARK: the city's hero moment (the browser's tests/finaleFraming.test.ts projects the same shot onto the screen)

    func testTheHeroShotStandsCloseAndFacesEveryBuilding() {
        for aspect in [upright, phoneSideways, iPadSideways] {
            var seen: [Double] = []
            for t in stride(from: 2.5, through: 12.0, by: 0.1) {
                let shot = FinaleFraming.camera(t, aspect: aspect, reducedMotion: false)
                let x = FinaleFraming.heroLooksAt(t, reducedMotion: false)
                let city = Finale3D.skylineWorld(x, shot.pos.y, 0)
                let away = hypot(shot.pos.x - city.x, shot.pos.z - city.z)
                // (a little further off around 7 s, where the opening flight hands over to it)
                XCTAssertLessThan(away, t > 5.5 && t < 8.5 ? 22.1 : 20.2, "too far at \(t)")
                XCTAssertGreaterThan(away, 16, "too close at \(t)")
                // straight on: the camera, the building and the middle of the skyline's bend are in one line
                let bend = SIMD2(city.x, city.z + Finale3D.skylineBendRadius)
                let eye = SIMD2(shot.pos.x - city.x, shot.pos.z - city.z)
                XCTAssertEqual(bend.x * eye.y - bend.y * eye.x, 0, accuracy: 1e-6)
                if t > 7 { seen.append(x) }
            }
            XCTAssertLessThan(seen.min() ?? 64, 16)
            XCTAssertGreaterThan(seen.max() ?? 0, 51)
        }
    }

    func testTheHeroShotFliesWithNoJumpAndHandsOverForTheSign() {
        func fastest(_ shot: (Double) -> Finale3D.CameraShot) -> Double {
            stride(from: 0.0, through: 16.0, by: 1.0 / 60.0).map { t in
                let step = shot(t + 1.0 / 60.0).pos - shot(t).pos
                return (step.x * step.x + step.y * step.y + step.z * step.z).squareRoot()
            }.max() ?? 0
        }
        // it never moves faster than the shared path's own fastest moment
        let shared = fastest { Finale3D.finaleCamera($0, reducedMotion: false) }
        for aspect in [upright, phoneSideways, iPadSideways] {
            XCTAssertLessThan(fastest { FinaleFraming.camera($0, aspect: aspect, reducedMotion: false) }, shared)
            for t in [FinaleFraming.heroOut.to, 20, 27] {
                XCTAssertEqual(FinaleFraming.camera(t, aspect: aspect, reducedMotion: false), Finale3D.finaleCamera(t, reducedMotion: false))
            }
        }
    }

    func testUnderReduceMotionTheHeroShotStandsStillAndCuts() {
        var shots: [Finale3D.CameraShot] = []
        for t in stride(from: 0.0, to: CityFinale.showEnd, by: 0.05) {
            let shot = FinaleFraming.camera(t, aspect: upright, reducedMotion: true)
            if shots.last != shot { shots.append(shot) }
        }
        XCTAssertEqual(shots.count, 4)
        XCTAssertEqual(FinaleFraming.camera(CityFinale.showEnd, aspect: upright, reducedMotion: true), Finale3D.finaleCamera(CityFinale.showEnd, reducedMotion: true))
    }

    func testVaultDiamondFollowsThePortraitFrameAndHoldsBetweenCuts() {
        // The same Prism Vault shell as the browser, 1.85 s into the meteor display.
        let x = FinaleFraming.heroBurstX(54, shaped: true)
        let tall = FinaleFraming.tallness(390.0 / 844.0)
        func center(_ t: Double, still: Bool) -> Double {
            FinaleFraming.heroSkyX(x, at: 9.85, tall: tall, reducedMotion: still, emblemTime: t)
        }
        XCTAssertEqual(center(11, still: false), 22.868472913576767, accuracy: 1e-8)
        XCTAssertEqual(center(10.24, still: true), center(11, still: true))
        XCTAssertEqual(center(11, still: true), 27.78195905047893, accuracy: 1e-8)
        XCTAssertEqual(center(11.81, still: true), 47.75180214602303, accuracy: 1e-8)
        XCTAssertEqual(center(11.81, still: true), center(12.1, still: true))
        XCTAssertEqual(FinaleFraming.heroSkyX(x, at: 9.85, tall: 0, reducedMotion: false, emblemTime: 11),
                       FinaleFraming.heroSkyX(x, at: 9.85, tall: 0, reducedMotion: false))
    }

    func testTheFireworksBurnBehindThePartOfTheCityInThePicture() {
        for tall in [0.0, 1.0] {
            for at in [8.5, 10.0, 12.0] {
                let x = FinaleFraming.heroLooksAt(at, reducedMotion: false)
                for over in [0.0, 32.0, 64.0] {
                    XCTAssertLessThanOrEqual(abs(FinaleFraming.heroSkyX(over, at: at, tall: tall, reducedMotion: false) - x), (tall > 0 ? 5.5 : 24) + 1e-9)
                }
                let city = Finale3D.skylineWorld(x, 0, 0)
                let burst = FinaleFraming.heroSkyAt(32, 12, at: at, tall: tall, reducedMotion: false)
                XCTAssertEqual(hypot(burst.x, burst.z + 70), hypot(city.x, city.z + 70) - 26, accuracy: 1e-6)
                XCTAssertGreaterThan(burst.y, 17)
            }
        }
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
