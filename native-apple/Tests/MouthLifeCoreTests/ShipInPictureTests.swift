@testable import MouthLifeCore
import simd
import XCTest

/// The ship on the flight that opens a city's finale stays inside an upright picture (web: shipInPicture.test.ts).
final class ShipInPictureTests: XCTestCase {
    /// The whole flight until the ship is let go: the farthest its middle gets from the picture's middle (1 is
    /// the edge) and its nearest distance, seen by the flight's own camera as the app leans it into turns.
    private func flight(_ aspect: Double, keep: Bool) -> (worst: Double, nearest: Double) {
        var worst = 0.0
        var nearest = Double.infinity
        for city in FinaleTour.cities {
            let plan = FinaleTour.plan(city)
            var t = plan.start
            while t <= ShipInPicture.letGo.0 {
                let shot = FinaleTour.shot(plan, t, aspect: aspect, reducedMotion: false)
                let forward = simd_normalize(shot.target - shot.pos)
                let level = simd_normalize(simd_cross(forward, SIMD3<Double>(0, 1, 0)))
                let above = simd_cross(level, forward)
                let a = shot.roll * Double.pi / 180
                let right = level * cos(a) + above * sin(a)
                var at = FinaleTour.shipAt(plan, t).pos
                if keep {
                    at = ShipInPicture.keep(at, camera: shot.pos, forward: forward, right: right, fovDegrees: shot.fov, aspect: aspect, t: t)
                }
                let depth = simd_dot(at - shot.pos, forward)
                nearest = min(nearest, depth)
                let half = depth * tan(shot.fov * Double.pi / 360) * aspect
                worst = max(worst, depth > 0 ? abs(simd_dot(at - shot.pos, right)) / half : .infinity)
                t += 0.05
            }
        }
        return (worst, nearest)
    }

    func testTheShipStaysWholeOnAnUprightScreen() {
        for aspect in [0.46, 0.75] {
            let kept = flight(aspect, keep: true)
            // the middle keeps well inside, leaving room for the ship's own width
            XCTAssertLessThan(kept.worst, 0.5, "aspect \(aspect)")
            XCTAssertGreaterThan(kept.nearest, 2.3, "aspect \(aspect)")
        }
        XCTAssertGreaterThan(flight(0.46, keep: false).worst, 1)
    }

    func testAWideScreenIsLeftAlone() {
        let kept = flight(16.0 / 9, keep: true)
        let free = flight(16.0 / 9, keep: false)
        XCTAssertEqual(kept.worst, free.worst)
        XCTAssertEqual(kept.nearest, free.nearest)
    }
}
