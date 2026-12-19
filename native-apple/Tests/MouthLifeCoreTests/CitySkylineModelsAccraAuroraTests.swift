import Foundation
import XCTest
@testable import MouthLifeCore

/// Accra's and Orbit Aurora's skylines from 3D models (docs/apple-models-plan.md, sprint S2): the same
/// checks as Toronto's in CitySkylineModelsTests.
final class CitySkylineModelsAccraAuroraTests: XCTestCase {
    private let hosts = ["accra", "orbit_aurora"]

    private func kit(_ name: String) throws -> ModelKit {
        try ModelFile.decodeKit(Data(contentsOf: ModelFileTests.assets.appendingPathComponent("ride/\(name).mlk")))
    }

    func testEveryModelIsInTheKitAndBehindThePlayField() throws {
        for host in hosts {
            let plan = try XCTUnwrap(CitySkylineModels.plan(forHost: host), host)
            let kit = try kit(plan.kit)
            XCTAssertEqual(plan.kit, host)
            XCTAssertFalse(plan.placements.isEmpty, host)
            for p in plan.placements {
                let model = try XCTUnwrap(kit.models[p.model], "\(host) \(p.model)")
                let half = CitySkylineModels.halfDepth(width: Double(model.far.size.x), depth: Double(model.far.size.z), turnDeg: p.turnDeg) * p.size
                XCTAssertLessThanOrEqual(p.z + half, CitySkylineModels.frontLimitZ + 1e-9, "\(host) \(p.model) at x \(p.x) comes too far south")
                XCTAssertGreaterThan(p.size, 0.5, p.model)
                XCTAssertLessThan(p.size, 9, p.model)
                // Seated on the gum's slope, unless the whole city is in orbit.
                if !plan.floats { XCTAssertLessThanOrEqual(p.y, CitySkyline.baseY, "\(host) \(p.model)") }
            }
        }
    }

    func testEveryDistrictHasWindowsToLight() throws {
        for host in hosts {
            let plan = try XCTUnwrap(CitySkylineModels.plan(forHost: host))
            let stages = WorldRegistry.allWorlds.filter { $0.hostId == host }
            XCTAssertFalse(stages.isEmpty, host)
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
        for host in hosts {
            let plan = try XCTUnwrap(CitySkylineModels.plan(forHost: host))
            let art = try XCTUnwrap(CitySkyline.art(forHost: host))
            let gone = art.skyline.filter { CitySkylineModels.isReplaced($0, plan: plan) }
            let kept = art.skyline.filter { !CitySkylineModels.isReplaced($0, plan: plan) }
            XCTAssertGreaterThan(gone.count, 10, host)
            XCTAssertEqual(kept.filter { $0.topColorHex != nil }.count, art.skyline.filter { $0.topColorHex != nil }.count, host)
            for group in 1...art.motions.count {
                let members = art.skyline.filter { $0.group == group }
                let left = members.filter { CitySkylineModels.isReplaced($0, plan: plan) }.count
                XCTAssertTrue(left == 0 || left == members.count, "\(host): group \(group) half replaced")
            }
            for p in plan.placements where p.group > 0 {
                XCTAssertLessThanOrEqual(p.group, art.motions.count, "\(host) \(p.model)")
                XCTAssertTrue(plan.replacedGroups.contains(p.group), "\(host) \(p.model)")
            }
        }
    }

    func testTheMovingGroupsAreTheOnesTheNotesName() throws {
        // Accra: 1 canoe, 2-4 palms, 5 lighthouse beam; Aurora: 10 astronaut, 11 Skylab's windmill.
        let accra = try XCTUnwrap(CitySkyline.art(forHost: "accra"))
        XCTAssertEqual(accra.motions.count, 9)
        let aurora = try XCTUnwrap(CitySkyline.art(forHost: "orbit_aurora"))
        XCTAssertEqual(aurora.motions.count, 11)
    }

    func testFarCopiesStayInsideTheTriangleBudget() throws {
        for host in hosts {
            let plan = try XCTUnwrap(CitySkylineModels.plan(forHost: host))
            let kit = try kit(plan.kit)
            let far = try plan.placements.reduce(0) { try $0 + XCTUnwrap(kit.models[$1.model]).far.triangleCount }
            let near = try plan.placements.reduce(0) { try $0 + XCTUnwrap(kit.models[$1.model]).near.triangleCount }
            XCTAssertLessThan(far, 25_000, host)
            XCTAssertLessThan(near, 70_000, host)
        }
    }
}
