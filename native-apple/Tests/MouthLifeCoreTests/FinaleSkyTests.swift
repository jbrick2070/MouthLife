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

    /// The ending that follows the last city has the same credits as the one replayed from Home, so it needs every
    /// sky too. A check of the source: the app's scene cannot be run from this package.
    func testEveryShowWithTheCreditsLoadsEveryCitysSky() throws {
        let file = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("MouthLifeApp/Render/CityFinaleScene.swift")
        let source = try String(contentsOf: file, encoding: .utf8)
        let load = try XCTUnwrap(source.components(separatedBy: "private func loadSkyStrips()").last?.components(separatedBy: "\n    }\n").first)
        XCTAssertTrue(load.contains("where request.kind != .city || i == worldIndex {"))
    }
}
