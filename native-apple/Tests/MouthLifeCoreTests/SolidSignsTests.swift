@testable import MouthLifeCore
import simd
import XCTest

/// The finale's solid signs are the web edition's (models/solidSigns.ts): these numbers were read from it.
final class SolidSignsTests: XCTestCase {
    /// Each shape's colour, area and box (min x, max x, min y, max y).
    private let web: [[(UInt32, Double, [Double])]] = [
        [(0xB91C1C, 0.06256, [-0.045, 0.075, -0.98, -0.3]), (0xDC2626, 1.489138, [-0.98, 0.98, -0.5, 1])],
        [
            (0xDFA70A, 0.308111, [0.15, 0.95, -0.14, 0.52]), (0xDFA70B, 0.308111, [-0.95, -0.15, -0.14, 0.52]),
            (0xDFA70C, 0.092247, [0.15, 0.57, -0.65193, -0.28]), (0xDFA70D, 0.092247, [-0.57, -0.15, -0.65193, -0.28]),
            (0xEAB308, 0.415496, [-0.28, 0.28, -0.14, 1]), (0xEAB309, 0.119051, [-0.125, 0.125, -0.92, -0.28]),
            (0xCA8A04, 0.1408, [-0.44, 0.44, -0.29, -0.13]),
        ],
        [
            (0xF472B6, 3.011674, [-0.98, 0.98, -0.98, 0.98]), (0x1E1B4B, 2.212659, [-0.84, 0.84, -0.84, 0.84]),
            (0x34D399, 0.255886, [0, 0.74, -0.74, 0.74]), (0xF59E0B, 0.255886, [-0.74, 0, -0.74, 0.74]),
            (0xF8FAFC, 0.011289, [0.43, 0.55, -0.06, 0.06]), (0xF8FAFC, 0.011289, [-0.06, 0.06, 0.43, 0.55]),
            (0xF8FAFC, 0.011289, [-0.55, -0.43, -0.06, 0.06]), (0xF8FAFC, 0.011289, [-0.06, 0.06, -0.55, -0.43]),
            (0xF1F5F9, 0.036, [-0.045, 0.045, 0, 0.4]), (0xF1F5F9, 0.033267, [-0.02252, 0.34252, -0.22396, 0.03896]),
            (0xFDE047, 0.031359, [-0.1, 0.1, -0.1, 0.1]),
        ],
        [
            (0xDC2626, 0.266339, [-0.98, 0, -0.49, 0.98]), (0xFBBF24, 0.266339, [-0.8487, 0.8487, -0.98, -0.42]),
            (0x16A34A, 0.266339, [0, 0.98, -0.49, 0.98]), (0xFBBF25, 0.912925, [-0.81791, 0.81791, -0.67575, 0.88]),
            (0x0F172A, 0.604831, [-0.66574, 0.66574, -0.54631, 0.72]),
        ],
        [
            (0xE2E8F0, 0.635014, [-0.8, 0.00644, -0.905, 0.905]), (0xFDE047, 0.111091, [0.13468, 0.70532, -0.02271, 0.52]),
            (0x93C5FD, 0.031599, [0.34783, 0.65217, -0.48944, -0.2]), (0xF8FAFC, 0.00784, [0.13, 0.23, 0.57, 0.67]),
        ],
    ]

    func testEveryShapeIsTheWebsShape() {
        for (city, expected) in web.enumerated() {
            let shapes = SolidSigns.shapes(city)
            XCTAssertEqual(shapes.map(\.colorHex), expected.map(\.0), "city \(city)")
            for (shape, row) in zip(shapes, expected) {
                XCTAssertEqual(SolidSigns.area(shape.outline), row.1, accuracy: 2e-6, "city \(city), \(shape.colorHex)")
                let xs = shape.outline.map(\.x), ys = shape.outline.map(\.y)
                let box = [xs.min() ?? 0, xs.max() ?? 0, ys.min() ?? 0, ys.max() ?? 0]
                for (got, want) in zip(box, row.2) { XCTAssertEqual(got, want, accuracy: 1e-5, "city \(city), \(shape.colorHex)") }
            }
        }
    }

    func testTheLeafsPointsAreTheWebs() {
        let leaf = SolidSigns.mapleLeafOutline()
        XCTAssertEqual(leaf.count, 152)
        let web: [(Int, Double, Double)] = [(0, 0, -0.36), (1, 0.08025, -0.38375), (6, 0.325, -0.447), (40, 0.78, 0.32), (80, -0.16, 0.78)]
        for (i, x, y) in web {
            XCTAssertEqual(leaf[i].x, x, accuracy: 1e-6, "point \(i)")
            XCTAssertEqual(leaf[i].y, y, accuracy: 1e-6, "point \(i)")
        }
    }

    func testTheShapesAreCutIntoTrianglesWithoutLoss() {
        for city in 0..<CityFinale.campaignPieces {
            for shape in SolidSigns.shapes(city) {
                let t = SolidSigns.triangles(shape.outline)
                var sum = 0.0
                for k in stride(from: 0, to: t.count - 5, by: 6) {
                    sum += abs((t[k + 2] - t[k]) * (t[k + 5] - t[k + 1]) - (t[k + 4] - t[k]) * (t[k + 3] - t[k + 1])) / 2
                }
                XCTAssertEqual(sum, SolidSigns.area(shape.outline), accuracy: 1e-6, "city \(city), \(shape.colorHex)")
            }
        }
    }

    /// A shape lying on another stands proud of it, so its gold edge shows; shapes side by side stay level.
    func testShapesOnTopStandProud() {
        // the leaf lies over its stem; the clock's face over its rim, its hands and marks over the face
        XCTAssertEqual(SolidSigns.levels(SolidSigns.shapes(0)), [0, 1])
        let clock = SolidSigns.levels(SolidSigns.shapes(2))
        XCTAssertEqual(clock[0], 0)
        XCTAssertEqual(clock[1], 1)
        XCTAssertEqual(Array(clock[2...3]), [2, 2])
        XCTAssertGreaterThan(clock[10], clock[1])
    }
}
