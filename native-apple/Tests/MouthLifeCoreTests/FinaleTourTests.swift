@testable import MouthLifeCore
import simd
import XCTest

/// The flight that opens a city's ending (FinaleTour): the same as the web edition's, and what the app relies on.
/// Its clearances, its subjects and its lights are measured against the models in tests/finaleTour.test.ts.
final class FinaleTourTests: XCTestCase {
    func testItFliesAsTheWebEditionDoes() {
        XCTAssertEqual(FinaleTour.cities.count, CityFinale.campaignPieces)
        let plans = FinaleTour.cities.map(FinaleTour.plan)
        XCTAssertFalse(finaleTourSamples.isEmpty)
        for row in finaleTourSamples {
            let plan = plans[Int(row[0])]
            let shot = FinaleTour.shot(plan, row[1], aspect: row[2], reducedMotion: false)
            let ship = FinaleTour.shipAt(plan, row[1])
            let got = [
                shot.pos.x, shot.pos.y, shot.pos.z, shot.target.x, shot.target.y, shot.target.z, shot.roll, shot.fov,
                ship.pos.x, ship.pos.y, ship.pos.z, ship.heading
            ]
            for (k, value) in got.enumerated() {
                XCTAssertEqual(value, row[k + 3], accuracy: 1e-4, "city \(row[0]) at \(row[1]), value \(k)")
            }
        }
    }

    func testItHandsOverToTheShowExactly() {
        for city in FinaleTour.cities {
            let plan = FinaleTour.plan(city)
            XCTAssertEqual(plan.lead, FinaleTour.lead(stops: 4), accuracy: 1e-9)
            for aspect in [0.46, 1.6] {
                let t = FinaleTour.handOver.to
                let path = FinaleFraming.camera(t, aspect: aspect, reducedMotion: false)
                let shot = FinaleTour.handOver(
                    FinaleTour.shot(plan, t, aspect: aspect, reducedMotion: false),
                    pos: path.pos, target: path.target, fov: path.fov, FinaleTour.share(t, reducedMotion: false)
                )
                XCTAssertLessThan(simd_length(shot.pos - path.pos), 1e-9)
                XCTAssertEqual(shot.fov, path.fov, accuracy: 1e-9)
                XCTAssertEqual(shot.roll, 0, accuracy: 1e-9)
                let look = simd_normalize(shot.target - shot.pos)
                XCTAssertEqual(simd_dot(look, simd_normalize(path.target - path.pos)), 1, accuracy: 1e-9)
            }
            XCTAssertEqual(FinaleTour.sky(plan, FinaleTour.handOver.to), -1)
        }
    }

    /// Owner 2026-12-29: HYDRA-1 "constantly stuttering during ending sequences". It jumped three units and spun half
    /// round in a few frames wherever one circle handed it to the next.
    func testTheShipNeverJumpsOrSpins() {
        for city in FinaleTour.cities {
            let plan = FinaleTour.plan(city)
            var last = FinaleTour.shipAt(plan, plan.start)
            var speed = 0.0
            for t in stride(from: plan.start + 1.0 / 60, to: FinaleTour.arcsEnd, by: 1.0 / 60) {
                let now = FinaleTour.shipAt(plan, t)
                let turned = (now.heading - last.heading).remainder(dividingBy: 360)
                XCTAssertLessThan(abs(turned), 3, "turned at \(t)")
                let went = simd_length(now.pos - last.pos)
                XCTAssertLessThan(went * 60, 16, "too fast at \(t)")
                if speed > 0 { XCTAssertLessThan(abs(went - speed), 0.02, "jolt at \(t)") }
                speed = went
                last = now
            }
        }
    }

    func testItNeverJumps() {
        for city in FinaleTour.cities {
            let plan = FinaleTour.plan(city)
            var last = FinaleTour.shot(plan, plan.start, aspect: 0.46, reducedMotion: false)
            var t = plan.start
            while t < FinaleTour.handOver.from {
                t += 1.0 / 60
                let now = FinaleTour.shot(plan, t, aspect: 0.46, reducedMotion: false)
                XCTAssertLessThan(simd_length(now.pos - last.pos) * 60, 16)
                let turn = simd_dot(simd_normalize(now.target - now.pos), simd_normalize(last.target - last.pos))
                XCTAssertLessThan(acos(min(1, turn)) * 180 / .pi * 60, 165)
                last = now
            }
        }
    }

    func testReduceMotionCutsBetweenStillViews() {
        for city in FinaleTour.cities {
            let plan = FinaleTour.plan(city)
            var views: [SIMD3<Double>] = []
            var t = plan.start
            while t < FinaleTour.handOver.from {
                let shot = FinaleTour.shot(plan, t, aspect: 1, reducedMotion: true)
                XCTAssertEqual(shot.roll, 0)
                if views.last.map({ simd_length($0 - shot.pos) > 1e-6 }) ?? true { views.append(shot.pos) }
                t += 0.05
            }
            XCTAssertEqual(views.count, 8)
        }
        XCTAssertEqual(FinaleTour.share(FinaleTour.handOver.from, reducedMotion: true), 0)
    }

    func testItsNotesEndBeforeTheShowsOwnMusic() {
        let lead = FinaleTour.lead(stops: 4)
        let notes = FinaleTour.notes(tonic: 60, lead: lead, reducedMotion: false)
        // the whoosh, and a chord of three with six bells for each landmark before the city's own song
        XCTAssertEqual(notes.count, 28)
        XCTAssertEqual(notes.map(\.t), notes.map(\.t).sorted())
        for n in notes {
            XCTAssertGreaterThanOrEqual(n.t, -lead)
            XCTAssertLessThan(n.t, 0)
            XCTAssertLessThan(n.t + n.dur, 0.75)
        }
        XCTAssertFalse(FinaleTour.notes(tonic: 60, lead: lead, reducedMotion: true).contains { $0.voice == .whoosh })
    }
}
