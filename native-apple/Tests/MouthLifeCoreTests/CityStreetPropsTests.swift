import Foundation
import XCTest
@testable import MouthLifeCore

/// The 3D street props down the sides of every stage (docs/apple-models-plan.md, sprint S3).
final class CityStreetPropsTests: XCTestCase {
    private func mesh(_ name: String) throws -> ModelMesh {
        try ModelFile.decodeMesh(Data(contentsOf: ModelFileTests.assets.appendingPathComponent("props/\(name).mlp")))
    }

    func testEveryCampaignCityHasALandmarkThatLoadsWithItsPicture() throws {
        let hosts = Set(WorldRegistry.campaignWorlds.map(\.hostId))
        XCTAssertEqual(hosts, ["toronto", "new_orleans", "tokyo", "accra", "orbit_aurora"])
        for host in hosts {
            let name = try XCTUnwrap(CityStreetProps.landmark(forHost: host), host)
            let model = try mesh(name)
            XCTAssertNotNil(model.uvs, "\(name) is painted by its picture")
            XCTAssertTrue(FileManager.default.fileExists(atPath: ModelFileTests.assets.appendingPathComponent("props/\(name).webp").path), name)
            XCTAssertLessThanOrEqual(model.triangleCount, 20_000, name)
        }
        XCTAssertNil(CityStreetProps.landmark(forHost: "nowhere"))
    }

    func testBonusCitiesUseTheirOwnLitRoadsideDrawings() throws {
        for world in WorldRegistry.bonusWorlds {
            let art = try XCTUnwrap(CitySkyline.art(forHost: world.hostId))
            XCTAssertNil(CityStreetProps.landmark(forHost: world.hostId))
            XCTAssertTrue(art.prop.contains(where: \.isLight))
        }
    }

    func testTheLampAndItsBulbLoadAndTheBulbSitsOnThePost() throws {
        let lamp = try mesh(CityStreetProps.lampModel)
        let bulb = try mesh(CityStreetProps.bulbModel)
        XCTAssertGreaterThan(lamp.triangleCount, 100)
        XCTAssertGreaterThan(bulb.triangleCount, 10)
        // The bulb is the glass head on top of the post, in the post's own frame: one transform places both.
        XCTAssertEqual(bulb.boundsMin.y, lamp.boundsMax.y, accuracy: 0.01)
        XCTAssertEqual(lamp.boundsMin.y, 0, accuracy: 0.01)
    }

    func testOneLandmarkEachSideAtOneDepthAndLampsElsewhere() {
        let anchors = CitySkyline.propAnchors(worldWidth: 64, worldDepth: 32)
        XCTAssertEqual(anchors.count, CitySkyline.propDepthFractions.count * 2)
        var landmarks = 0
        for i in anchors.indices {
            switch CityStreetProps.kind(anchorIndex: i, hostId: "tokyo", landmarks: true) {
            case .landmark(let name):
                XCTAssertEqual(name, "tokyo_vending")
                landmarks += 1
            case .lamp: break
            }
            XCTAssertEqual(CityStreetProps.kind(anchorIndex: i, hostId: "tokyo", landmarks: false), .lamp)
        }
        XCTAssertEqual(landmarks, 2, "one on each side")
    }

    func testBothRowsTurnToFaceTheStage() {
        XCTAssertEqual(CityStreetProps.turnDeg(mirrored: false), -CityStreetProps.turnDeg(mirrored: true))
    }
}
