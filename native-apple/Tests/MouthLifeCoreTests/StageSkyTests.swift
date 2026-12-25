import XCTest
@testable import MouthLifeCore

final class StageSkyTests: XCTestCase {
    private let repo = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()

    /// The web edition's strips, byte for byte. Before the web's are in this checkout, only that the app has its own.
    func testEveryCityHasThePaintedStripOfTheWebEdition() throws {
        for host in CitySkylineArt.hostIds {
            let app = try Data(contentsOf: repo.appendingPathComponent("native-apple/MouthLifeApp/AppleModels/sky/\(host).webp"))
            XCTAssertFalse(app.isEmpty, host)
            guard let web = try? Data(contentsOf: repo.appendingPathComponent("src/assets/models/sky/\(host).webp")) else { continue }
            XCTAssertEqual(app, web, host)
        }
    }

    func testThePaintedSkyStandsInForTheDrawnBandsSunAndWaterOnly() throws {
        for host in CitySkylineArt.hostIds {
            let art = try XCTUnwrap(CitySkyline.art(forHost: host))
            let covered = art.skyline.filter { StageSky.covers($0, host: host) }
            // every sky band goes, and nothing that moves or stands tall
            XCTAssertTrue(art.skyline.filter { $0.group == 0 && $0.isLight && $0.topColorHex != nil }.allSatisfy { StageSky.covers($0, host: host) }, host)
            XCTAssertTrue(covered.allSatisfy { $0.group == 0 }, host)
            XCTAssertLessThan(covered.count, art.skyline.count / 2, host)
            // each box of the list finds something: a box left behind by a changed drawing would hide nothing
            for box in StageSky.drawnUnderSky[host] ?? [] {
                XCTAssertTrue(art.skyline.contains { CitySkylineModels.isInside($0, box) }, "\(host): \(box)")
            }
        }
    }

    func testOnlyStationAuroraGivesUpItsFlatEarthAndStars() throws {
        for host in CitySkylineArt.hostIds {
            let art = try XCTUnwrap(CitySkyline.art(forHost: host))
            let plan = try XCTUnwrap(CitySkylineModels.plan(forHost: host))
            let gone = art.skyline.filter { StageSky.makesWayForEarth($0, plan: plan) }
            if host == "orbit_aurora" {
                XCTAssertTrue(gone.contains { $0.group > 0 }, "the bent ribbons")
                XCTAssertTrue(gone.contains { $0.colorHex == 0xF8FAFC }, "the square stars")
                XCTAssertTrue(gone.contains { $0.group == 0 && CitySkylineModels.isInside($0, plan.finaleEarthBox!) }, "the flat Earth")
            } else {
                XCTAssertTrue(gone.isEmpty, host)
            }
        }
    }

    func testTheScoreScreensHazeStartsPastTheMiddleOfTheBoard() {
        let pose = BrushCamera.reportCamera(stageWidth: 64, stageDepth: 32, clockSec: 3, reducedMotion: false)
        let d = pose.pos - pose.look
        XCTAssertEqual(BrushCamera.reportHazeStart, (d * d).sum().squareRoot() + 4, accuracy: 1e-9)
        XCTAssertGreaterThan(BrushCamera.reportHazeStart, 28)
    }

    func testAnUntouchedDistrictIsDimmerAndASealedOneShowsThePictureAsPainted() {
        XCTAssertEqual(StageSky.gain(1), 1, accuracy: 1e-9)
        XCTAssertLessThan(StageSky.gain(CitySkyline.lightLevel(cleanRatio: 0, sealed: false)), 0.6)
        XCTAssertEqual(StageSky.darker(0x80FF40, 0.5), 0x408020)
    }
}
