@testable import MouthLifeCore
import XCTest

/// Which part of each painted evening the finale repeats round its sky (web: finaleSky.test.ts).
final class FinaleSkyTests: XCTestCase {
    func testEveryCityOnTheGroundHasItsEveningAndItJoinsUp() {
        for (i, host) in CityFinale.hostIds.enumerated() {
            let inOrbit = CitySkyline.art(forHost: host)?.finale?.show == .meteors
            XCTAssertEqual(FinaleSky.lays[host] == nil, inOrbit, "city \(i)")
        }
        for (host, lay) in FinaleSky.lays {
            // mirrored copies only meet themselves behind the viewer when there is an even number of them
            XCTAssertEqual(lay.repeats % 2, 0, host)
            XCTAssertLessThanOrEqual(lay.from + lay.wide, 1, host)
        }
    }
}
