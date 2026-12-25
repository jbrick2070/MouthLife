import XCTest
@testable import MouthLifeCore

final class StageSkyTests: XCTestCase {
    private let repo = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()

    /// The web edition's strips, byte for byte.
    func testEveryCityHasThePaintedStripOfTheWebEdition() throws {
        for host in CitySkylineArt.hostIds {
            let app = try Data(contentsOf: repo.appendingPathComponent("native-apple/MouthLifeApp/AppleModels/sky/\(host).webp"))
            XCTAssertFalse(app.isEmpty, host)
            XCTAssertEqual(app, try Data(contentsOf: repo.appendingPathComponent("src/assets/models/sky/\(host).webp")), host)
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

    /// The towns under Station Aurora wake in the four steps of the district they lie along. The same rows as
    /// tests/cityStage.test.ts.
    func testTheTownsOfADistrictComeOnInFourStepsAndFullyOnceItIsSealed() {
        let rows: [(Double, Bool, Double)] = [
            (0, false, 0), (0.17, false, 0), (0.18, false, 0.1977), (0.37, false, 0.3953), (0.55, false, 0.593),
            (0.72, false, 0.7907), (1, false, 0.7907), (0, true, 1), (0.95, true, 1),
        ]
        for (ratio, sealed, level) in rows {
            XCTAssertEqual(StageSky.townLevel(cleanRatio: ratio, sealed: sealed), level, accuracy: 1e-4, "\(ratio) \(sealed)")
        }
        XCTAssertEqual(StageSky.townBlend, 6)
        let aurora = world5WisdomFrontier
        let across = StageSky.districtsAcross(aurora.districts)
        XCTAssertEqual(across.order, [0, 1, 2])
        XCTAssertEqual(across.edges, SIMD3<Float>(19, 45, 1e6))
        XCTAssertEqual(StageSky.districtsAcross(aurora.districts.reversed()).order, [2, 1, 0])
    }

    /// Toronto's island, its trees, lighthouse and lamp come down together, so the island's foot meets the painted
    /// water line; nothing else of any city moves. Web twin: tests/cityStage.test.ts.
    func testTorontosIslandComesDownToThePaintedWater() throws {
        for host in ["toronto", "new_orleans", "tokyo", "accra", "orbit_aurora"] {
            let art = try XCTUnwrap(CitySkyline.art(forHost: host))
            let lowered = art.skyline.filter { StageSky.lowers($0, host: host) > 0 }
            guard host == "toronto" else {
                XCTAssertTrue(lowered.isEmpty, host)
                continue
            }
            XCTAssertEqual(lowered.count, 7)
            XCTAssertEqual(Set(lowered.map(\.group)), [0, 2], "the lamp goes with its lighthouse")
            let feet = lowered.map { piece in
                stride(from: 1, to: piece.triangles.count, by: 2).map { piece.triangles[$0] }.min()! - StageSky.lowers(piece, host: host)
            }
            XCTAssertEqual(try XCTUnwrap(feet.min()), 0, accuracy: 1e-9)
            XCTAssertTrue(lowered.allSatisfy { !StageSky.covers($0, host: host) })
        }
    }
}
