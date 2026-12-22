import XCTest
@testable import MouthLifeCore

/// The Tooth Atlas's drawn chart (docs/graphics-refresh.md).
final class ToothArchLayoutTests: XCTestCase {
    private let places = ToothArchLayout.places

    /// The corners of a tooth's crown: its width, and from its bite edge to its neck.
    private func crown(_ p: ToothArchLayout.Place) -> [SIMD2<Double>] {
        let half = ToothArchLayout.crownWidth(DentalChart.tooth(byUniversal: p.universal).category) / 2
        let s = ToothArchLayout.toothScale
        return [(-half, -10 * s), (half, -10 * s), (half, 12 * s), (-half, 12 * s)].map { x, y in
            SIMD2(p.x + x * cos(p.turn) - y * sin(p.turn), p.y + x * sin(p.turn) + y * cos(p.turn))
        }
    }

    func testEveryToothStandsOnceInOrder() {
        XCTAssertEqual(places.map(\.universal), Array(1...16) + Array((17...32).reversed()))
        for row in [places[0..<16], places[16..<32]] {
            for (a, b) in zip(row, row.dropFirst()) { XCTAssertLessThan(a.x, b.x) }
        }
        // the patient's right is the chart's left, the front teeth at the top and bottom, roots outward
        XCTAssertEqual(places[0].turn, -.pi / 2, accuracy: 0.02)
        XCTAssertEqual(places[15].turn, .pi / 2, accuracy: 0.02)
        XCTAssertLessThan(places[7].y, places[0].y)
        XCTAssertGreaterThan(places[23].y, places[16].y)
        XCTAssertEqual(cos(places[23].turn), -1, accuracy: 0.05)
    }

    func testTheArchesMirrorEachOther() {
        for i in 0..<8 {
            XCTAssertEqual(places[i].x + places[15 - i].x, ToothArchLayout.width, accuracy: 0.01)
            XCTAssertEqual(places[i].y, places[15 - i].y, accuracy: 0.01)
            XCTAssertEqual(places[i].x, places[16 + i].x, accuracy: 0.01)
        }
    }

    func testNoTwoCrownsOverlapAndEveryToothStaysOnTheChart() {
        for (i, a) in places.enumerated() {
            for b in places.dropFirst(i + 1) {
                XCTAssertTrue(apart(crown(a), crown(b)), "#\(a.universal) and #\(b.universal)")
            }
            // the tips of the roots
            let tip = 31 * ToothArchLayout.toothScale
            XCTAssertTrue((0...ToothArchLayout.width).contains(a.x + sin(a.turn) * tip), "#\(a.universal)")
            XCTAssertTrue((0...ToothArchLayout.height).contains(a.y - cos(a.turn) * tip), "#\(a.universal)")
        }
    }

    /// True if a line along a side of one box parts the two.
    private func apart(_ a: [SIMD2<Double>], _ b: [SIMD2<Double>]) -> Bool {
        for box in [a, b] {
            for i in 0..<4 {
                let side = box[(i + 1) % 4] - box[i]
                let across = SIMD2(-side.y, side.x)
                let pa = a.map { ($0 * across).sum() }, pb = b.map { ($0 * across).sum() }
                if pa.max()! <= pb.min()! || pb.max()! <= pa.min()! { return true }
            }
        }
        return false
    }
}
