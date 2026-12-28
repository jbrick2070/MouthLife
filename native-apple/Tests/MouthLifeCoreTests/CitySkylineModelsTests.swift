import Foundation
import XCTest
@testable import MouthLifeCore

/// Where the 3D models stand in a stage's skyline (docs/apple-models-plan.md, sprint S1: Toronto).
final class CitySkylineModelsTests: XCTestCase {
    private func torontoKit() throws -> ModelKit {
        try ModelFile.decodeKit(Data(contentsOf: ModelFileTests.assets.appendingPathComponent("ride/toronto.mlk")))
    }

    func testEveryStageCityHasAPlan() {
        for host in CitySkylineArt.hostIds {
            XCTAssertNotNil(CitySkylineModels.plan(forHost: host), host)
        }
        for host in ["nowhere"] {
            XCTAssertNil(CitySkylineModels.plan(forHost: host), host)
        }
    }

    func testBonusBuildingsStayNorthOfThePlayField() throws {
        for world in WorldRegistry.bonusWorlds {
            let plan = try XCTUnwrap(CitySkylineModels.plan(forHost: world.hostId))
            XCTAssertEqual(plan.kit, world.hostId)
            XCTAssertFalse(plan.placements.isEmpty, world.hostId)
            let kit = try ModelFile.decodeKit(Data(contentsOf: ModelFileTests.assets.appendingPathComponent("ride/\(plan.kit).mlk")))
            for p in plan.placements {
                let model = try XCTUnwrap(kit.models[p.model], p.model)
                for mesh in [model.near, model.far] {
                    let half = CitySkylineModels.halfDepth(width: Double(mesh.size.x), depth: Double(mesh.size.z), turnDeg: p.turnDeg) * p.size
                    XCTAssertLessThanOrEqual(p.z + half, CitySkylineModels.frontLimitZ + 1e-9, p.model)
                }
                XCTAssertLessThanOrEqual(p.y, CitySkyline.baseY, p.model)
            }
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
    /// QA pass 2026-12-18: on the medium tier New Orleans' bridge hung over a unit above the shore, because
    /// its light copy stops its piers 0.185 of its size short of the foot and the stage placed every copy by
    /// the full copy's foot. A light copy is lowered by its own lowest point, so it touches the foot; a
    /// copy that stands on its foot is not moved, and the top tier's full copies are not asked at all.
    func testALightCopyThatStopsShortOfItsFootIsLoweredToTouchIt() throws {
        XCTAssertEqual(CitySkylineModels.stageGroundingDrop(lowestShare: 0, size: 5), 0)
        XCTAssertEqual(CitySkylineModels.stageGroundingDrop(lowestShare: -0.01, size: 5), 0, "a copy that dips below its foot is not raised")
        XCTAssertEqual(CitySkylineModels.stageGroundingDrop(lowestShare: 0.2, size: 5), 1, accuracy: 1e-12)
        var bridgeDrop = 0.0
        for host in CitySkylineArt.hostIds {
            let plan = try XCTUnwrap(CitySkylineModels.plan(forHost: host))
            let kit = try ModelFile.decodeKit(Data(contentsOf: ModelFileTests.assets.appendingPathComponent("ride/\(plan.kit).mlk")))
            for p in plan.placements {
                let far = try XCTUnwrap(kit.models[p.model], p.model).far
                let low = Double(far.boundsMin.y)
                let drop = CitySkylineModels.stageGroundingDrop(lowestShare: low, size: p.size)
                // the lowest point of the light copy ends up exactly at the placement's foot (or a hair above, for a copy that dips)
                XCTAssertEqual(p.y - drop + low * p.size, p.y + min(0, low) * p.size, accuracy: 1e-9, "\(host) \(p.model)")
                XCTAssertLessThan(drop, 1.2, "\(host) \(p.model): lowered further than the bridge")
                if p.model == "no_bridge" { bridgeDrop = drop }
            }
        }
        XCTAssertGreaterThan(bridgeDrop, 1.0, "the bridge is the case this was found on")
    }
}
