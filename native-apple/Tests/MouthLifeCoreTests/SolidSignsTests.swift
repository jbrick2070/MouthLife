@testable import MouthLifeCore
import simd
import XCTest

/// The finale's solid signs are the web edition's (models/solidSigns.ts), point for point. Both editions' tests read
/// the file that `npx vite-node scripts/solid-signs.ts --write` writes from the web's.
final class SolidSignsTests: XCTestCase {
    private struct Sign: Decodable {
        struct Shape: Decodable {
            let color: UInt32
            let outline: [Double]
        }
        let host: String
        let shapes: [Shape]
        let lines: [Double]
    }

    private func webSigns() throws -> [Sign] {
        let repo = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        return try JSONDecoder().decode([Sign].self, from: Data(contentsOf: repo.appendingPathComponent("tests/fixtures/solidSigns.json")))
    }

    private func assertSame(_ got: [SIMD2<Double>], _ want: [Double], _ name: String) {
        XCTAssertEqual(got.count * 2, want.count, name)
        guard got.count * 2 == want.count else { return }
        for (i, p) in got.enumerated() {
            XCTAssertEqual(p.x, want[i * 2], accuracy: 1e-6, "\(name), point \(i)")
            XCTAssertEqual(p.y, want[i * 2 + 1], accuracy: 1e-6, "\(name), point \(i)")
        }
    }

    func testEveryShapeIsTheWebsShape() throws {
        let web = try webSigns()
        XCTAssertEqual(web.map(\.host), CitySkylineArt.signHostIds)
        for (city, sign) in web.enumerated() {
            let shapes = SolidSigns.shapes(city)
            XCTAssertEqual(shapes.map(\.colorHex), sign.shapes.map(\.color), sign.host)
            for (k, (shape, want)) in zip(shapes, sign.shapes).enumerated() {
                assertSame(shape.outline, want.outline, "\(sign.host), shape \(k)")
            }
            // the web cuts each line into two triangles: corners 0, 1, 2 and 0, 2, 3
            let lines = SolidSigns.lines(city).flatMap { [$0[0], $0[1], $0[2], $0[0], $0[2], $0[3]] }
            assertSame(lines, sign.lines, "\(sign.host), lines")
        }
    }

    func testTheShapesAreCutIntoTrianglesWithoutLoss() {
        for city in CitySkylineArt.signHostIds.indices {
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
