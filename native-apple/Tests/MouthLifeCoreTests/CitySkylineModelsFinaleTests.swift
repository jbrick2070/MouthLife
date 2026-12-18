import Foundation
import XCTest
@testable import MouthLifeCore

/// Where the 3D models stand in a city's ending, along the relief's curve (docs/apple-models-plan.md,
/// sprint S4: Toronto first).
final class CitySkylineModelsFinaleTests: XCTestCase {
    private func kit(_ host: String) throws -> ModelKit {
        try ModelFile.decodeKit(Data(contentsOf: ModelFileTests.assets.appendingPathComponent("ride/\(host).mlk")))
    }

    func testOnlyTorontoStandsModelsInItsEndingForNow() throws {
        XCTAssertEqual(CitySkylineModels.finaleHosts, ["toronto"])
        let toronto = try XCTUnwrap(CitySkylineModels.finalePlan(forHost: "toronto"))
        XCTAssertEqual(toronto.placements.count, try XCTUnwrap(CitySkylineModels.plan(forHost: "toronto")).placements.count)
        for host in CityFinale.hostIds where host != "toronto" {
            XCTAssertNil(CitySkylineModels.finalePlan(forHost: host), host)
        }
        XCTAssertNil(CitySkylineModels.finalePlan(forHost: "nowhere"))
    }

    func testEveryModelStandsOnTheWaterlineBehindTheShowAndTheProps() throws {
        let plan = try XCTUnwrap(CitySkylineModels.finalePlan(forHost: "toronto"))
        let kit = try kit(plan.kit)
        let art = try XCTUnwrap(CitySkyline.art(forHost: "toronto"))
        // the tallest drawing piece the models replace
        var tallest = 0.0
        for piece in art.skyline where CitySkylineModels.isReplaced(piece, plan: plan) {
            var i = 1
            while i < piece.triangles.count {
                tallest = max(tallest, piece.triangles[i])
                i += 2
            }
        }
        XCTAssertGreaterThan(tallest, 5)
        for p in plan.placements {
            let model = try XCTUnwrap(kit.models[p.model], p.model)
            // the full copy (top tier) and the light copy alike
            for mesh in [model.near, model.far] {
                let width = Double(mesh.size.x), depth = Double(mesh.size.z)
                let stand = CitySkylineModels.finaleStand(p, width: width, depth: depth)
                let scale = CitySkylineModels.finaleModelScale[p.model] ?? CitySkylineModels.finaleSizeScale
                XCTAssertEqual(stand.size, p.size * scale, accuracy: 1e-9, p.model)
                // the foot is on the waterline (a hair below), whatever height the stage gives it
                XCTAssertEqual(stand.position.y, -CitySkylineModels.finaleFootSink, accuracy: 1e-9, "\(p.model) at x \(p.x)")
                // the back stays at or in front of the relief line, the front well behind the show's stage plane
                let half = CitySkylineModels.halfDepth(width: width, depth: depth, turnDeg: p.turnDeg) * stand.size
                XCTAssertGreaterThanOrEqual(stand.frontOffset - 2 * half, CitySkylineModels.finaleRearGap - 1e-9, "\(p.model) at x \(p.x) sinks into the relief")
                XCTAssertLessThan(stand.frontOffset, Finale3D.stageOrigin.z - 2, "\(p.model) at x \(p.x) comes into the show")
                // the roadside props (a row 3.5 in front of the relief) stand outside the middle 18 units
                if abs(p.x - 32) >= 9 {
                    XCTAssertLessThan(stand.frontOffset, 3.5, "\(p.model) at x \(p.x) stands in front of the props")
                }
                // no taller than the drawing it replaces, give or take the beacon
                XCTAssertLessThanOrEqual(Double(mesh.boundsMax.y) * stand.size, tallest + 0.5, "\(p.model) at x \(p.x) is too tall")
            }
        }
    }

    func testEachModelFacesAlongTheReliefsCurve() throws {
        let plan = try XCTUnwrap(CitySkylineModels.finalePlan(forHost: "toronto"))
        let kit = try kit(plan.kit)
        for p in plan.placements {
            let mesh = try XCTUnwrap(kit.models[p.model], p.model).far
            let stand = CitySkylineModels.finaleStand(p, width: Double(mesh.size.x), depth: Double(mesh.size.z))
            // the plan's own turn, plus the arc's facing at that x: the centre faces straight on, the
            // two ends turn in towards the middle of the water
            XCTAssertEqual(stand.turnDeg, p.turnDeg + Finale3D.skylineAngle(p.x) * 180 / .pi, accuracy: 1e-9, p.model)
            // and it stands on the arc (distance from the arc's centre is the bend radius plus its depth)
            let dx = stand.position.x, dz = stand.position.z + Finale3D.skylineBendRadius
            let radius = (dx * dx + dz * dz).squareRoot()
            XCTAssertGreaterThan(radius, Finale3D.skylineBendRadius, p.model)
            XCTAssertLessThan(radius, Finale3D.skylineBendRadius + stand.frontOffset, p.model)
        }
    }

    func testTheMovingModelsKeepTheirDrawingsGroups() throws {
        let plan = try XCTUnwrap(CitySkylineModels.finalePlan(forHost: "toronto"))
        let art = try XCTUnwrap(CitySkyline.art(forHost: "toronto"))
        let moving = plan.placements.filter { $0.group > 0 }
        XCTAssertEqual(Set(moving.map(\.group)), [1, 3], "the sailboat and the streetcar")
        for p in moving {
            XCTAssertLessThanOrEqual(p.group, art.motions.count)
            // the drawn copy of that group stays hidden (the model rides its motion)
            XCTAssertTrue(plan.replacedGroups.contains(p.group), "group \(p.group)")
        }
    }

    /// A city ending draws under 120,000 triangles at any moment (docs/apple-models-plan.md). Measured on
    /// an iPad (SceneKit's statistics, Debug build, 2026-12-18): 115,000 at the most while the full
    /// copies stand (the show, to 14.5 s), 105,000 at the most after the light copies take over, the
    /// mountain included (the models go off at 27 s; the portal dive's own 140,000 has none in it).
    /// This guards the models' share of that: they must not grow.
    func testTheModelsStayInTheirShareOfTheEndingsTriangleBudget() throws {
        let plan = try XCTUnwrap(CitySkylineModels.finalePlan(forHost: "toronto"))
        let kit = try kit(plan.kit)
        var full = 0, handed = 0, light = 0
        for p in plan.placements {
            let model = try XCTUnwrap(kit.models[p.model], p.model)
            full += model.near.triangleCount
            light += model.far.triangleCount
            handed += CitySkylineModels.finaleKeepsFullCopy.contains(p.model) ? model.near.triangleCount : model.far.triangleCount
        }
        // the reflection is always in light copies
        XCTAssertLessThan(full + light, 75_000, "the models and their reflection while the full copies stand")
        XCTAssertLessThan(handed + light, 36_000, "the models and their reflection once the light copies stand")
    }
}
