@testable import MouthLifeCore
import simd
import XCTest

/// The climb's path and the lights that hang free, as in the web edition (these numbers were read from it).
final class FinalePathAndLightsTests: XCTestCase {
    func testThePathLiesOnTheRockAsOnTheWeb() {
        let web: [(Int, Int, [SIMD3<Double>])] = [
            (-1, 0, [[0, -0.96, 1.019252], [-0.15, -0.905, 0.937461], [-0.3, -0.85, 0.944], [-0.45, -0.795, 0.927844], [-0.6, -0.74, 0.7708]]),
            (3, 4, [[0.3, 0, 0.4244], [0.195, 0.06, 0.421515], [0.09, 0.12, 0.330299], [-0.015, 0.18, 0.330299], [-0.12, 0.24, 0.250046]]),
        ]
        for (from, to, points) in web {
            let a = Finale3D.ledge(from), b = Finale3D.ledge(to)
            let stretch = FinaleClimbPath.stretch(SIMD3(a.x, a.y, a.z), SIMD3(b.x, b.y, b.z))
            XCTAssertEqual(stretch.count, FinaleClimbPath.steps + 1)
            for (k, p) in points.enumerated() {
                let got = stretch[k * 6]
                XCTAssertEqual(got.x, p.x, accuracy: 1e-5)
                XCTAssertEqual(got.y, p.y, accuracy: 1e-5)
                XCTAssertEqual(got.z, p.z, accuracy: 1e-5)
            }
        }
    }

    /// SceneKit leaves out faces turned away from the camera, so the tube's faces look outward.
    func testTheClimbsTubeShowsItsOutside() {
        var outward = 0, all = 0
        for k in -1..<CityFinale.campaignPieces {
            let a = Finale3D.ledge(k), b = Finale3D.ledge(k + 1)
            let tube = FinaleClimbPath.tube(FinaleClimbPath.stretch(SIMD3(a.x, a.y, a.z), SIMD3(b.x, b.y, b.z)), radius: FinaleClimbPath.radius)
            for t in stride(from: 0, to: tube.indices.count, by: 3) {
                let (i, j, l) = (Int(tube.indices[t]), Int(tube.indices[t + 1]), Int(tube.indices[t + 2]))
                let face = simd_cross(tube.positions[j] - tube.positions[i], tube.positions[l] - tube.positions[i])
                if simd_dot(face, tube.normals[i] + tube.normals[j] + tube.normals[l]) > 0 { outward += 1 }
                all += 1
            }
        }
        // where the rock steps sharply, a few faces fold over
        XCTAssertGreaterThan(Double(outward) / Double(all), 0.97)
    }

    func testAsManyLightsHangFreeAsOnTheWeb() {
        // per city: the lights of its drawing that hang free, and those of its roadside prop
        let web = [(13, 1), (31, 0), (18, 1), (25, 1), (46, 1)]
        for (i, host) in CityFinale.hostIds.enumerated() {
            guard let art = CitySkyline.art(forHost: host) else { XCTFail(host); continue }
            XCTAssertEqual(art.skyline.filter { FreeLights.isFree($0, in: art.skyline) }.count, web[i].0, host)
            XCTAssertEqual(art.prop.filter { FreeLights.isFree($0, in: art.prop) }.count, web[i].1, host)
        }
    }
}
