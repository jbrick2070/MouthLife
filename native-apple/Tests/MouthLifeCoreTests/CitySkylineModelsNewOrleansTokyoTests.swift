import Foundation
import XCTest
@testable import MouthLifeCore

/// Where the 3D models stand in New Orleans' and Tokyo's skylines (docs/apple-models-plan.md, sprint
/// S2): Toronto's checks, run for both cities.
final class CitySkylineModelsNewOrleansTokyoTests: XCTestCase {
    private static let hosts = ["new_orleans", "tokyo"]

    private func kit(_ host: String) throws -> ModelKit {
        try ModelFile.decodeKit(Data(contentsOf: ModelFileTests.assets.appendingPathComponent("ride/\(host).mlk")))
    }

    func testBothCitiesHaveAPlanFromTheirOwnKit() throws {
        for host in Self.hosts {
            let plan = try XCTUnwrap(CitySkylineModels.plan(forHost: host), host)
            XCTAssertEqual(plan.kit, host)
            XCTAssertFalse(plan.placements.isEmpty, host)
        }
    }

    func testEveryModelIsInTheKitAndBehindThePlayField() throws {
        for host in Self.hosts {
            let plan = try XCTUnwrap(CitySkylineModels.plan(forHost: host))
            let kit = try kit(host)
            for p in plan.placements {
                let model = try XCTUnwrap(kit.models[p.model], "\(host): \(p.model)")
                // Its front, once turned, stays north of the drawing's foot, for the far copy and the
                // full one (the top quality tier) alike.
                for mesh in [model.far, model.near] {
                    let half = CitySkylineModels.halfDepth(width: Double(mesh.size.x), depth: Double(mesh.size.z), turnDeg: p.turnDeg) * p.size
                    XCTAssertLessThanOrEqual(p.z + half, CitySkylineModels.frontLimitZ + 1e-9, "\(host): \(p.model) at x \(p.x) comes too far south")
                }
                XCTAssertGreaterThan(p.size, 0.5, "\(host): \(p.model)")
                XCTAssertLessThan(p.size, 9, "\(host): \(p.model)")
                // Seated on the gum's slope, never floating above the drawing's foot.
                XCTAssertLessThanOrEqual(p.y, CitySkyline.baseY, "\(host): \(p.model)")
                // Its top stays below the HUD bar from the stage camera (iPad portrait, 2026-12-18).
                XCTAssertLessThanOrEqual(p.y + Double(model.near.boundsMax.y) * p.size, 3.2, "\(host): \(p.model) at x \(p.x) is too tall")
            }
        }
    }

    func testEveryDistrictOfEveryStageHasWindowsToLight() throws {
        for host in Self.hosts {
            let plan = try XCTUnwrap(CitySkylineModels.plan(forHost: host))
            let stages = WorldRegistry.allWorlds.filter { $0.hostId == host }
            XCTAssertGreaterThanOrEqual(stages.count, 1, "\(host) hosts a stage")
            for stage in stages {
                var lit = Set<Int>()
                for p in plan.placements where p.hasWindows {
                    let world = CitySkylineModels.worldPosition(p, worldWidth: stage.worldWidth)
                    lit.insert(CitySkyline.districtIndex(districts: stage.districts, worldX: world.x))
                }
                XCTAssertEqual(lit.count, max(1, stage.districts.count), "\(stage.id): a district with no window to light")
            }
        }
    }

    func testOnlyReplacedPiecesLeaveTheDrawing() throws {
        for host in Self.hosts {
            let plan = try XCTUnwrap(CitySkylineModels.plan(forHost: host))
            let art = try XCTUnwrap(CitySkyline.art(forHost: host))
            let gone = art.skyline.filter { CitySkylineModels.isReplaced($0, plan: plan) }
            let kept = art.skyline.filter { !CitySkylineModels.isReplaced($0, plan: plan) }
            XCTAssertGreaterThan(gone.count, 20, host)
            // Every sky strip stays (each district's sky still brightens).
            XCTAssertEqual(kept.filter { $0.topColorHex != nil }.count, art.skyline.filter { $0.topColorHex != nil }.count, host)
            for group in 1...art.motions.count {
                let members = art.skyline.filter { $0.group == group }
                let left = members.filter { CitySkylineModels.isReplaced($0, plan: plan) }.count
                // Moving groups go as a whole or not at all, and one no model stands in for keeps moving.
                XCTAssertTrue(left == 0 || left == members.count, "\(host): group \(group) half replaced")
                if !plan.replacedGroups.contains(group) {
                    XCTAssertFalse(members.isEmpty, "\(host): group \(group)")
                    XCTAssertEqual(left, 0, "\(host): group \(group)")
                }
            }
            // A model that moves rides a group the drawing really has, and that group's drawing is left out.
            for p in plan.placements where p.group > 0 {
                XCTAssertLessThanOrEqual(p.group, art.motions.count, "\(host): \(p.model)")
                XCTAssertTrue(plan.replacedGroups.contains(p.group), "\(host): \(p.model)")
            }
        }
    }

    func testWhatNoModelStandsInForKeepsMoving() throws {
        // New Orleans: the streetcar (2) and the music notes (3, 4). Tokyo: the Skytree's beacon (6),
        // the studio's meters (7 to 9), the Palmolive beacon (10) and the "L" train (11).
        let newOrleans = try XCTUnwrap(CitySkylineModels.plan(forHost: "new_orleans"))
        XCTAssertTrue(newOrleans.replacedGroups.isDisjoint(with: [2, 3, 4]))
        let tokyo = try XCTUnwrap(CitySkylineModels.plan(forHost: "tokyo"))
        XCTAssertTrue(tokyo.replacedGroups.isDisjoint(with: [6, 7, 8, 9, 10, 11]))
    }

    func testFarCopiesStayInsideTheTriangleBudget() throws {
        for host in Self.hosts {
            let plan = try XCTUnwrap(CitySkylineModels.plan(forHost: host))
            let kit = try kit(host)
            let far = try plan.placements.reduce(0) { let m = try XCTUnwrap(kit.models[$1.model]); return $0 + ($1.fullCopyOnly ? m.near : m.far).triangleCount }
            let near = try plan.placements.reduce(0) { try $0 + XCTUnwrap(kit.models[$1.model]).near.triangleCount }
            XCTAssertLessThan(far, 25_000, "\(host): the medium tier's skyline")
            XCTAssertLessThan(near, 70_000, "\(host): the top tier's skyline")
        }
    }
}
