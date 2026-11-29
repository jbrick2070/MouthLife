import XCTest
@testable import MouthLifeCore

/// The finishes of the Starlight Sparkle's pieces (Clean, Polished, Pristine). The same cases run on
/// the web (tests/cityFinale.test.ts, "the prize's piece finishes"), so both editions earn and paint
/// the same pieces.
final class PrizeFinishTests: XCTestCase {

    func testEachGradeEarnsAFinishAndACityNotYetCleanedNone() {
        let cases: [(MasteryGrade?, Bool, MolarFinish)] = [
            (.fluorapatiteGold, true, .pristine),
            (.s, true, .polished),
            (.a, true, .polished),
            (.b, true, .clean),
            (.c, true, .clean),
            (MasteryGrade.none, true, .clean),
            (nil, true, .clean),
            (.fluorapatiteGold, false, .empty),
            (.s, false, .empty),
            (.c, false, .empty),
            (nil, false, .empty),
        ]
        for (grade, completed, finish) in cases {
            XCTAssertEqual(CityFinale.finish(for: grade, completed: completed), finish, "\(String(describing: grade)) \(completed)")
        }
        // the names in launch arguments (`--finishes=`) and the web's finish names
        XCTAssertEqual(MolarFinish.allCases.map(\.rawValue), ["empty", "clean", "polished", "pristine"])
    }

    func testWhiteFinishesBrightenTowardPristineAndNeverTurnGold() {
        XCTAssertTrue(CityFinale.finishColors(.empty) == (0x1e293b, 0x0f172a))
        XCTAssertTrue(CityFinale.finishColors(.clean) == (0xdfdbd1, 0xaea79a))
        XCTAssertTrue(CityFinale.finishColors(.polished) == (0xf2f5f3, 0xbfced6))
        XCTAssertTrue(CityFinale.finishColors(.pristine) == (0xffffff, 0xdceaf1))
        XCTAssertEqual(CityFinale.finishEnamel(.clean), CityFinale.Enamel(base: 0xd5cfc1, roughness: 0.56, clearCoat: 0.1, clearCoatRoughness: 0.42))
        XCTAssertEqual(CityFinale.finishEnamel(.polished), CityFinale.Enamel(base: 0xe8eeeb, roughness: 0.43, clearCoat: 0.19, clearCoatRoughness: 0.33))
        XCTAssertEqual(CityFinale.finishEnamel(.pristine), CityFinale.Enamel(base: 0xf7fafc, roughness: 0.36, clearCoat: 0.25, clearCoatRoughness: 0.28))
        XCTAssertTrue(CityFinale.finishGlow(.empty) == (0x1e293b, 0))
        XCTAssertTrue(CityFinale.finishGlow(.clean) == (0xdfdbd1, 0.2))
        XCTAssertTrue(CityFinale.finishGlow(.polished) == (0xf2f5f3, 0.35))
        XCTAssertTrue(CityFinale.finishGlow(.pristine) == (0xffffff, 0.55))
        XCTAssertEqual(CityFinale.Look.starlight, 0xc9eeff)
        typealias L = CityFinale.Look
        XCTAssertEqual([L.crownEdge, L.groove, L.rays, L.sweep, L.rim], [0x8197a5, 0x526578, 0xeef7ff, 0xf3faff, 0xdcefff])
        XCTAssertEqual(L.raysPeak, 0.3)
        XCTAssertEqual([L.ledge, L.ledgeGlow, L.link, L.summitCrystal, L.keyline, L.ink], [0xdceff7, 0x9ddbf4, 0xa7d8ec, 0xb9daea, 0x456581, 0x17263a])
        // each step up is lighter, a little shinier and smoother; no finish is yellow (blue never far below red)
        func luma(_ hex: UInt32) -> Double { 0.2126 * Double((hex >> 16) & 255) + 0.7152 * Double((hex >> 8) & 255) + 0.0722 * Double(hex & 255) }
        let order: [MolarFinish] = [.clean, .polished, .pristine]
        for k in 1..<order.count {
            XCTAssertGreaterThan(luma(CityFinale.finishColors(order[k]).light), luma(CityFinale.finishColors(order[k - 1]).light))
            XCTAssertLessThan(CityFinale.finishEnamel(order[k]).roughness, CityFinale.finishEnamel(order[k - 1]).roughness)
            XCTAssertGreaterThan(CityFinale.finishEnamel(order[k]).clearCoat, CityFinale.finishEnamel(order[k - 1]).clearCoat)
            XCTAssertGreaterThan(CityFinale.finishGlow(order[k]).peak, CityFinale.finishGlow(order[k - 1]).peak)
        }
        for f in order {
            let c = CityFinale.finishColors(f)
            for hex in [c.light, c.dark, CityFinale.finishEnamel(f).base] {
                XCTAssertGreaterThanOrEqual(Int(hex & 255) - Int((hex >> 16) & 255), -50, "\(f)")
            }
        }
    }

    func testTheClimbEndsAtTheStarsSevenTwinklingRoundTheSummit() {
        XCTAssertEqual(CityFinale.summitStars.count, 7)
        let summit = CityFinale.Mountain.summit
        // between 0.2 and 0.55 stage units from the summit, and below the top of the stage
        for st in CityFinale.summitStars {
            XCTAssertGreaterThan(hypot(st.x - summit.x, st.y - summit.y), 0.2)
            XCTAssertLessThan(hypot(st.x - summit.x, st.y - summit.y), 0.55)
            XCTAssertLessThan(st.y, 1)
        }
        let cases: [(Int, Double, Bool, Double)] = [
            (0, 0, false, 0.55),
            (1, 2, false, 0.55 + 0.45 * sin(2 * 2.21 + 1.7)),
            (6, 10, false, 0.55 + 0.45 * sin(10 * (1.9 + 0.31 * 6) + 0.9)),
            (3, 7.5, true, 0.75),
            (9, 1, false, 0),
        ]
        for (k, t, rm, want) in cases {
            XCTAssertEqual(CityFinale.summitStarTwinkle(k, t: t, reducedMotion: rm), want, accuracy: 1e-9)
        }
    }

    // MARK: The stardust: the same numbers as tests/cityFinale.test.ts ("the stardust round the prize")

    private func close(_ got: Double, _ want: Double, _ line: UInt = #line) {
        XCTAssertEqual(got, want, accuracy: 1e-8, line: line)
    }

    func testPristineHasAFullSchoolPolishedAFewFaintMotesTheFinishedToothOneBigSwarm() {
        typealias S = CityFinale.Stardust
        XCTAssertEqual([S.pristine.count, S.polished.count, S.tooth.count, S.toothMixed.count, S.ribbonCount], [24, 6, 160, 90, 20])
        XCTAssertLessThan(S.polished.alpha, S.pristine.alpha)
        XCTAssertLessThan(S.polished.wMax, S.pristine.wMin)
        XCTAssertLessThan(S.toothMixed.alpha, S.tooth.alpha)
        XCTAssertEqual(S.colors, [0xffffff, 0xc9eeff, 0xe9d5ff, 0xffe4d6])
        // the most motes ever on screen at once: as the finished tooth snaps together, five Pristine
        // schools fading into its swarm, with a ribbon (a city's show has at most five schools and
        // the held prize's, 144)
        XCTAssertEqual(5 * S.pristine.count + S.tooth.count + S.ribbonCount, 300)
    }

    func testTheSameMotesAreBuilt() {
        typealias S = CityFinale.Stardust
        let m0 = CityFinale.stardustMote(S.pristine, 0)
        for (got, want) in [
            (m0.r, 0.596395879), (m0.w, -1.600872135), (m0.bob, 0.096693833), (m0.f, 0.944130628), (m0.p1, 0.797601292), (m0.p2, 4.559948755),
            (m0.p3, 4.315233795), (m0.p4, 6.139438444), (m0.tiltX, -0.25133499), (m0.tiltY, -0.298735541), (m0.size, 1.363013643),
        ] { close(got, want) }
        XCTAssertEqual(m0.tint, 2)
        let m1 = CityFinale.stardustMote(S.pristine, 1)
        for (got, want) in [(m1.r, 0.515305101), (m1.w, 1.599744518), (m1.p1, 2.631021499), (m1.size, 0.714933773)] { close(got, want) }
        XCTAssertEqual(m1.tint, 0)
        let t7 = CityFinale.stardustMote(S.tooth, 7)
        for (got, want) in [(t7.r, 1.661419346), (t7.w, -0.774612272), (t7.bob, 0.353907976), (t7.size, 1.503406671)] { close(got, want) }
        var tints = [0, 0, 0, 0]
        var counter = 0
        for m in CityFinale.stardustMotes(S.tooth) {
            tints[m.tint] += 1
            if m.w < 0 { counter += 1 }
        }
        XCTAssertEqual(tints, [73, 64, 12, 11])
        XCTAssertEqual(counter, 31)
    }

    func testTheMotesSwimTheSameLoopsTwinkling() {
        let cases: [(Int, Double, (Double, Double, Double), Double)] = [
            (0, 0, (0.432095768, -0.02162956, 0.420076575), 0.559234554),
            (0, 2.5, (-0.575567355, 0.043761759, -0.15447415), 0.972944095),
            (1, 2.5, (0.346425812, 0.012323239, 0.386853539), 0.988720945),
            (2, 7.25, (-0.233905122, 0.088221145, -0.387899751), 0.853417772),
        ]
        for (k, t, want, twinkle) in cases {
            let m = CityFinale.stardustMote(CityFinale.Stardust.pristine, k)
            let o = CityFinale.stardustOffset(m, t)
            close(o.x, want.0)
            close(o.y, want.1)
            close(o.z, want.2)
            close(CityFinale.stardustTwinkle(m, t), twinkle)
        }
    }

    func testPuffScatterJoinAndRibbonsMatchAndHoldStillUnderReduceMotion() {
        let puffs: [(Double, Bool, Double, Double)] = [
            (0.1, false, 0.95625, 0.925925926),
            (0.4, false, 1.8, 1),
            (0.9, false, 1.253125, 1),
            (0.25, true, 1, 0.5),
            (-0.1, false, 0.3, 0),
        ]
        for (age, rm, spread, alpha) in puffs {
            let p = CityFinale.stardustPuff(age, reducedMotion: rm)
            close(p.spread, spread)
            close(p.alpha, alpha)
        }
        for (age, rm, want) in [(0.1, false, 1.802469136), (0.5, false, 1.85218577), (1.6, false, 1), (0.1, true, 1)] {
            close(CityFinale.stardustScatter(age, reducedMotion: rm), want)
        }
        for (t, cusps, tooth, spread) in [(8.5, 0.5, 0.216, 0.539504373), (9.0, 0, 0.896, 0.871137026)] {
            let j = CityFinale.stardustJoin(t, reducedMotion: false)
            close(j.cusps, cusps)
            close(j.tooth, tooth)
            close(j.spread, spread)
        }
        XCTAssertEqual(CityFinale.stardustJoin(8.5, reducedMotion: true).spread, 1)
        let r = CityFinale.stardustRibbon(3, t: 11.0, reducedMotion: false)
        close(r.alpha, 0.765207105)
        close(r.x, -1.079307595)
        close(r.y, 1.184)
        close(r.z, 0.096957592)
        XCTAssertEqual(CityFinale.stardustRibbon(3, t: 11.0, reducedMotion: true).alpha, 0)
        // the next ribbon, 4 s later, turned on by the golden angle
        let r2 = CityFinale.stardustRibbon(3, t: 15.0, reducedMotion: false)
        close(r2.alpha, 0.765207105)
        close(r2.x, 0.730353734)
        close(r2.y, 1.184)
        close(r2.z, -0.800555483)
        let r3 = CityFinale.stardustRibbon(0, t: 15.5, reducedMotion: false)
        close(r3.alpha, 0.970941817)
        close(r3.x, 0.913696268)
        close(r3.y, 2.2)
        close(r3.z, 0.299525197)
        XCTAssertEqual(CityFinale.summitMotes, 8)
        let sm = CityFinale.summitMote(5, t: 7, reducedMotion: false)
        for (got, want) in [(sm.x, 0.337444465), (sm.y, 0.744483408), (sm.alpha, 0.60545479), (sm.size, 0.786346347)] { close(got, want) }
        let still = CityFinale.summitMote(5, t: 7, reducedMotion: true)
        let later = CityFinale.summitMote(5, t: 99, reducedMotion: true)
        XCTAssertTrue(still == later)
    }

    func testTheFinishedToothFliesOverTheCitiesAtThreeQuartersItsSizeItsCreditUnderItsCrown() {
        let f = CityFinale.endingFlyoverMolar
        XCTAssertEqual(f.x, 0)
        XCTAssertEqual(f.y, 0.324)
        XCTAssertEqual(f.scale, 0.375)
        for rm in [false, true] {
            let p = CityFinale.endingMolarPlace(30, reducedMotion: rm)
            XCTAssertEqual(p.x, 0)
            XCTAssertEqual(p.y, 0.324)
            XCTAssertEqual(p.scale, 0.375)
        }
        XCTAssertEqual(CityFinale.endingCreditTop, -0.07)
        // the flat crown's lowest edge (a cusp's lobe, 0.81 molar units below its middle) stays above the words
        XCTAssertLessThan(CityFinale.endingCreditTop, f.y - 0.81 * f.scale - 0.05)
    }
}
