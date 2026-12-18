import Foundation
import XCTest
@testable import MouthLifeCore

/// Where the 3D models stand in a stage's skyline (docs/apple-models-plan.md, sprint S1: Toronto).
final class CitySkylineModelsTests: XCTestCase {
    private func torontoKit() throws -> ModelKit {
        try ModelFile.decodeKit(Data(contentsOf: ModelFileTests.assets.appendingPathComponent("ride/toronto.mlk")))
    }

    func testEveryStageCityHasAPlan() {
        for host in ["toronto", "new_orleans", "tokyo", "accra", "orbit_aurora"] {
            XCTAssertNotNil(CitySkylineModels.plan(forHost: host), host)
        }
        for host in ["nowhere"] {
            XCTAssertNil(CitySkylineModels.plan(forHost: host), host)
        }
    }

    func testEveryTorontoModelIsInTheKitAndBehindThePlayField() throws {
        let plan = try XCTUnwrap(CitySkylineModels.plan(forHost: "toronto"))
        let kit = try torontoKit()
        XCTAssertEqual(plan.kit, "toronto")
        XCTAssertFalse(plan.placements.isEmpty)
        for p in plan.placements {
            let model = try XCTUnwrap(kit.models[p.model], p.model)
            // Its front, once turned, stays north of the drawing's foot: clear of the gum collar and the teeth.
            let half = CitySkylineModels.halfDepth(width: Double(model.far.size.x), depth: Double(model.far.size.z), turnDeg: p.turnDeg) * p.size
            XCTAssertLessThanOrEqual(p.z + half, CitySkylineModels.frontLimitZ + 1e-9, "\(p.model) at x \(p.x) comes too far south")
            XCTAssertGreaterThan(p.size, 0.5, p.model)
            XCTAssertLessThan(p.size, 9, p.model)
            // Seated on the gum's slope, never floating above the drawing's foot.
            XCTAssertLessThanOrEqual(p.y, CitySkyline.baseY, p.model)
        }
    }

    func testEveryDistrictOfBothTorontoStagesHasWindowsToLight() throws {
        let plan = try XCTUnwrap(CitySkylineModels.plan(forHost: "toronto"))
        let stages = WorldRegistry.allWorlds.filter { $0.hostId == "toronto" }
        XCTAssertEqual(stages.count, 2, "Toronto hosts world_1 and Pulp Rescue")
        for stage in stages {
            var lit = Set<Int>()
            for p in plan.placements where p.hasWindows {
                let world = CitySkylineModels.worldPosition(p, worldWidth: stage.worldWidth)
                lit.insert(CitySkyline.districtIndex(districts: stage.districts, worldX: world.x))
            }
            XCTAssertEqual(lit.count, max(1, stage.districts.count), "\(stage.id): a district with no window to light")
        }
    }

    func testPlacementsFollowTheStagesWidth() throws {
        let plan = try XCTUnwrap(CitySkylineModels.plan(forHost: "toronto"))
        let tower = try XCTUnwrap(plan.placements.first { $0.model == "cn_tower" })
        // The drawing is 64 wide and centred on any stage: the tower stands mid-stage on both.
        XCTAssertEqual(CitySkylineModels.worldPosition(tower, worldWidth: 64).x, 30, accuracy: 1e-9)
        XCTAssertEqual(CitySkylineModels.worldPosition(tower, worldWidth: 32).x, 14, accuracy: 1e-9)
    }

    func testOnlyReplacedPiecesLeaveTheDrawing() throws {
        let plan = try XCTUnwrap(CitySkylineModels.plan(forHost: "toronto"))
        let art = try XCTUnwrap(CitySkyline.art(forHost: "toronto"))
        let gone = art.skyline.filter { CitySkylineModels.isReplaced($0, plan: plan) }
        let kept = art.skyline.filter { !CitySkylineModels.isReplaced($0, plan: plan) }
        XCTAssertGreaterThan(gone.count, 20)
        // Every sky strip stays (each district's sky still brightens), and so does the island lighthouse's lamp.
        XCTAssertEqual(kept.filter { $0.topColorHex != nil }.count, art.skyline.filter { $0.topColorHex != nil }.count)
        XCTAssertTrue(kept.contains { $0.group == 2 })
        // Moving groups go as a whole or not at all.
        for group in 1...art.motions.count {
            let members = art.skyline.filter { $0.group == group }
            let left = members.filter { CitySkylineModels.isReplaced($0, plan: plan) }.count
            XCTAssertTrue(left == 0 || left == members.count, "group \(group) half replaced")
        }
        // A model that moves rides a group the drawing really has, and that group's drawing is left out.
        for p in plan.placements where p.group > 0 {
            XCTAssertLessThanOrEqual(p.group, art.motions.count, p.model)
            XCTAssertTrue(plan.replacedGroups.contains(p.group), p.model)
        }
    }

    func testFarCopiesStayInsideTheTriangleBudget() throws {
        let plan = try XCTUnwrap(CitySkylineModels.plan(forHost: "toronto"))
        let kit = try torontoKit()
        let far = try plan.placements.reduce(0) { try $0 + XCTUnwrap(kit.models[$1.model]).far.triangleCount }
        let near = try plan.placements.reduce(0) { try $0 + XCTUnwrap(kit.models[$1.model]).near.triangleCount }
        XCTAssertLessThan(far, 25_000, "the medium tier's skyline")
        XCTAssertLessThan(near, 70_000, "the top tier's skyline")
    }
}
