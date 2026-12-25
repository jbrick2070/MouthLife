import XCTest
@testable import MouthLifeCore

final class FiveStarTests: XCTestCase {
    func testFiveTipsOneUpEvenlyAroundWithValleysBetween() {
        let tips = FiveStar.tips(centerX: 10, centerY: 20, radius: 8)
        XCTAssertEqual(tips.count, 5)
        XCTAssertEqual(tips[0].tip.x, 10, accuracy: 1e-9)
        XCTAssertEqual(tips[0].tip.y, 12, accuracy: 1e-9, "the first tip points straight up")
        func reach(_ p: FiveStar.Point) -> Double { hypot(p.x - 10, p.y - 20) }
        for (i, star) in tips.enumerated() {
            XCTAssertEqual(reach(star.tip), 8, accuracy: 1e-9)
            XCTAssertEqual(reach(star.valley), 8 * FiveStar.valleyShare, accuracy: 1e-9)
            // rounded: the edge turns before the point and never past it
            XCTAssertLessThan(reach(star.enter), 8)
            XCTAssertLessThan(reach(star.leave), 8)
            let next = tips[(i + 1) % 5]
            let turn = atan2(next.tip.y - 20, next.tip.x - 10) - atan2(star.tip.y - 20, star.tip.x - 10)
            XCTAssertEqual((turn * 180 / .pi + 360).truncatingRemainder(dividingBy: 360), 72, accuracy: 1e-6)
        }
    }
}
