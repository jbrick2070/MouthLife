import Foundation
import XCTest
@testable import MouthLifeCore

/// Where the 3D models stand in a city's ending, along the relief's curve (docs/apple-models-plan.md,
/// sprint S4: Toronto first, then the other four cities).
final class CitySkylineModelsFinaleTests: XCTestCase {
    private static let hosts = ["toronto", "new_orleans", "tokyo", "accra", "orbit_aurora"]

    private func kit(_ host: String) throws -> ModelKit {
        try ModelFile.decodeKit(Data(contentsOf: ModelFileTests.assets.appendingPathComponent("ride/\(host).mlk")))
    }

    func testEveryCityStandsModelsInItsEnding() throws {
        XCTAssertEqual(CitySkylineModels.finaleHosts, Set(Self.hosts))
        XCTAssertEqual(Set(CityFinale.hostIds), Set(Self.hosts))
        for host in Self.hosts {
            let finale = try XCTUnwrap(CitySkylineModels.finalePlan(forHost: host), host)
            XCTAssertEqual(finale, try XCTUnwrap(CitySkylineModels.plan(forHost: host)), "\(host): the ending stands the stage's own plan")
            XCTAssertEqual(CitySkylineModels.victoryPlan(forHost: host), finale)
        }
        XCTAssertNil(CitySkylineModels.finalePlan(forHost: "nowhere"))
    }

    func testBonusVictoriesUseTheirHostPlansOutsideTheCampaignCredits() throws {
        for world in WorldRegistry.bonusWorlds {
            let host = world.hostId
            let victory = try XCTUnwrap(CitySkylineModels.victoryPlan(forHost: host), host)
            XCTAssertEqual(victory, CitySkylineModels.plan(forHost: host), host)
            XCTAssertNil(CitySkylineModels.finalePlan(forHost: host), host)
        }
        XCTAssertNil(CitySkylineModels.victoryPlan(forHost: "nowhere"))
    }

    func testTheEndingLeavesOutTheBareShapesTheCameraComesCloseTo() throws {
        for host in Self.hosts {
            let art = try XCTUnwrap(CitySkyline.art(forHost: host))
            let plan = try XCTUnwrap(CitySkylineModels.finalePlan(forHost: host))
            for box in plan.finaleLeftOutBoxes {
                XCTAssertTrue(art.skyline.contains { CitySkylineModels.isInside($0, box) && CitySkylineModels.isReplacedInFinale($0, plan: plan) }, host)
            }
            for piece in art.skyline where piece.group > 0 && plan.finaleLeftOutGroups.contains(piece.group) {
                XCTAssertTrue(CitySkylineModels.isReplacedInFinale(piece, plan: plan), host)
            }
            // the drawn Earth goes only when the real one is there, and the sky never goes
            let earth = art.skyline.filter { CitySkylineModels.isReplacedInFinale($0, plan: plan, earth: true) && !CitySkylineModels.isReplacedInFinale($0, plan: plan) }
            XCTAssertEqual(!earth.isEmpty, plan.finaleEarthBox != nil, host)
            XCTAssertFalse(art.skyline.contains { $0.topColorHex != nil && CitySkylineModels.isReplacedInFinale($0, plan: plan, earth: true) }, host)
            if let road = plan.finaleRoadside {
                XCTAssertTrue(art.prop.contains { CitySkylineModels.isInside($0, road.box) }, host)
                if let model = road.model { XCTAssertNotNil(try kit(plan.kit).models[model], host) }
            }
            if let sun = plan.finaleSun {
                XCTAssertGreaterThanOrEqual(art.skyline.filter { $0.isLight && $0.group == 0 && CitySkylineModels.isInside($0, sun.box) }.count, 2, host)
                let edge = CitySkylineModels.finaleSunCorners(sun).map { hypot($0.x - sun.x, $0.y - sun.y) }.max() ?? 0
                XCTAssertEqual(edge, sun.radius, accuracy: 1e-9, host)
            }
        }
        let spots = CitySkylineModels.finaleRoadsideSpots()
        XCTAssertEqual(spots.count, 15)
        XCTAssertTrue(spots.allSatisfy { abs($0.x - 32) >= CitySkylineModels.finalePropFreeHalfWidth })
    }

    /// The same number as the web edition's shape (tests/finaleModels.test.ts reads it from here).
    func testTheHotAirBalloonsHaveTheWebEditionsShape() {
        XCTAssertEqual(FinaleBalloonShape.checksum(), 65981.553333, accuracy: 1e-4)
        XCTAssertEqual(FinaleBalloonShape.corners().count, 694 * 3)
    }

    /// The same number as the web edition's shape (tests/finaleModels.test.ts reads it from here).
    func testAccrasMountainsHaveTheWebEditionsShape() {
        XCTAssertEqual(FinaleRange.checksum(), 3683043.0918975, accuracy: 1e-2)
        XCTAssertLessThan(FinaleRange.corners().count / 3, 2_200)
    }

    /// The tallest drawing piece (the drawing's y) the plan's models replace.
    private func tallestReplaced(_ plan: SkylineModelPlan, host: String) throws -> Double {
        let art = try XCTUnwrap(CitySkyline.art(forHost: host))
        var tallest = 0.0
        for piece in art.skyline where CitySkylineModels.isReplaced(piece, plan: plan) {
            var i = 1
            while i < piece.triangles.count {
                tallest = max(tallest, piece.triangles[i])
                i += 2
            }
        }
        return tallest
    }

    func testEveryModelStandsOnTheWaterlineBehindTheShowAndTheProps() throws {
        for host in Self.hosts where host != "orbit_aurora" {
            let plan = try XCTUnwrap(CitySkylineModels.finalePlan(forHost: host))
            XCTAssertFalse(plan.floats, host)
            let kit = try kit(plan.kit)
            let tallest = try tallestReplaced(plan, host: host)
            XCTAssertGreaterThan(tallest, 3, host)
            for p in plan.placements {
                let model = try XCTUnwrap(kit.models[p.model], p.model)
                // the full copy (top tier) and the light copy alike
                for mesh in [model.near, model.far] {
                    let width = Double(mesh.size.x), depth = Double(mesh.size.z)
                    let low = Double(mesh.boundsMin.y)
                    let stand = CitySkylineModels.finaleStand(p, width: width, depth: depth, lowestShare: low, plan: plan)
                    let scale = CitySkylineModels.finaleModelScale[p.model] ?? CitySkylineModels.finaleSizeScale
                    XCTAssertEqual(stand.size, p.size * scale, accuracy: 1e-9, p.model)
                    // the lowest point is on the waterline (a hair below), whatever height the stage gives it
                    XCTAssertEqual(stand.position.y + max(0, low) * stand.size, -CitySkylineModels.finaleFootSink, accuracy: 1e-9, "\(host) \(p.model) at x \(p.x)")
                    // the front stays well behind the show's stage plane and short of the roadside props
                    XCTAssertLessThan(stand.frontOffset, Finale3D.stageOrigin.z - 2, "\(host) \(p.model) at x \(p.x) comes into the show")
                    XCTAssertLessThanOrEqual(stand.frontOffset, CitySkylineModels.finaleFrontLimit(atX: p.x) + 1e-9, "\(host) \(p.model) at x \(p.x) stands in front of the props")
                    // the middle of its footprint stands on the relief line or in front of it, give or take
                    // a share of a broad footprint (a dome: only its front half is seen)
                    let half = CitySkylineModels.halfDepth(width: width, depth: depth, turnDeg: p.turnDeg) * stand.size
                    XCTAssertGreaterThanOrEqual(stand.centreOffset, -CitySkylineModels.finaleMaxBackSink * half - 1e-9, "\(host) \(p.model) at x \(p.x)")
                    // no taller than the drawing it replaces, give or take the beacon
                    XCTAssertLessThanOrEqual(Double(mesh.boundsMax.y) * stand.size, tallest + 0.5, "\(host) \(p.model) at x \(p.x) is too tall")
                }
            }
        }
    }

    /// Toronto's models stand as the first sprint left them: the front limit never bites there.
    func testTorontoStandsAsItDid() throws {
        let plan = try XCTUnwrap(CitySkylineModels.finalePlan(forHost: "toronto"))
        let kit = try kit(plan.kit)
        for p in plan.placements {
            let mesh = try XCTUnwrap(kit.models[p.model], p.model).far
            let width = Double(mesh.size.x), depth = Double(mesh.size.z)
            let stand = CitySkylineModels.finaleStand(p, width: width, depth: depth, plan: plan)
            let size = p.size * (CitySkylineModels.finaleModelScale[p.model] ?? 1)
            let half = CitySkylineModels.halfDepth(width: width, depth: depth, turnDeg: p.turnDeg) * size
            // back at the relief line, a little further out the further forward the stage has it
            let centre = 0.1 + half + max(0, p.z + 1.2) * 0.3
            XCTAssertEqual(stand.centreOffset, centre, accuracy: 1e-9, p.model)
            XCTAssertEqual(stand.frontOffset, centre + half, accuracy: 1e-9, p.model)
            XCTAssertEqual(stand.position.y, -0.03, accuracy: 1e-9, p.model)
        }
    }

    func testEachModelFacesAlongTheReliefsCurve() throws {
        for host in Self.hosts {
            let plan = try XCTUnwrap(CitySkylineModels.finalePlan(forHost: host))
            let kit = try kit(plan.kit)
            for p in plan.placements {
                let mesh = try XCTUnwrap(kit.models[p.model], p.model).far
                let stand = CitySkylineModels.finaleStand(
                    p, width: Double(mesh.size.x), depth: Double(mesh.size.z), height: Double(mesh.size.y), plan: plan
                )
                // the plan's own turn, plus the arc's facing at that x: the centre faces straight on, the
                // two ends turn in towards the middle of the water
                XCTAssertEqual(stand.turnDeg, p.turnDeg + Finale3D.skylineAngle(p.x) * 180 / .pi, accuracy: 1e-9, "\(host) \(p.model)")
                // and it stands on the arc, its middle as far out from the arc's centre as the bend radius
                // plus its middle's distance in front of the relief line
                let dx = stand.position.x, dz = stand.position.z + Finale3D.skylineBendRadius
                let radius = (dx * dx + dz * dz).squareRoot()
                XCTAssertEqual(radius, Finale3D.skylineBendRadius + stand.centreOffset, accuracy: 1e-6, "\(host) \(p.model)")
                XCTAssertLessThanOrEqual(stand.centreOffset, stand.frontOffset, "\(host) \(p.model)")
            }
        }
    }

    func testTheMovingModelsKeepTheirDrawingsGroups() throws {
        let expected: [String: Set<Int>] = [
            "toronto": [1, 3],        // the sailboat and the streetcar
            "new_orleans": [],        // the streetcar, the notes and the steam stay drawn
            "tokyo": [],
            "accra": [1, 2, 3, 4],    // the canoe and the three swaying palms
            "orbit_aurora": [10]      // the astronaut
        ]
        for host in Self.hosts {
            let plan = try XCTUnwrap(CitySkylineModels.finalePlan(forHost: host))
            let art = try XCTUnwrap(CitySkyline.art(forHost: host))
            let moving = plan.placements.filter { $0.group > 0 }
            XCTAssertEqual(Set(moving.map(\.group)), expected[host], host)
            for p in moving {
                XCTAssertLessThanOrEqual(p.group, art.motions.count, host)
                // the drawn copy of that group stays hidden (the model rides its motion)
                XCTAssertTrue(plan.replacedGroups.contains(p.group), "\(host) group \(p.group)")
            }
        }
    }

    /// Orbit Aurora's station hangs in the sky: no waterline, no reflection. Each model hangs at the height
    /// of the drawn piece it replaces (`finaleY`, on the drawing's own y), inside the box the drawing drew
    /// the station in, and a flat panel stands on its edge facing the viewer.
    func testTheStationHangsWhereTheDrawingDrewIt() throws {
        let plan = try XCTUnwrap(CitySkylineModels.finalePlan(forHost: "orbit_aurora"))
        XCTAssertTrue(plan.floats)
        let kit = try kit(plan.kit)
        var panels = 0
        for p in plan.placements {
            let mesh = try XCTUnwrap(kit.models[p.model], p.model).near
            let stand = CitySkylineModels.finaleStand(
                p, width: Double(mesh.size.x), depth: Double(mesh.size.z), height: Double(mesh.size.y),
                lowestShare: Double(mesh.boundsMin.y), plan: plan
            )
            let foot = try XCTUnwrap(p.finaleY, "\(p.model) at x \(p.x) has no height in the ending")
            let box = try XCTUnwrap(plan.replacedBoxes.first { p.x >= $0.minX && p.x <= $0.maxX }, "\(p.model) at x \(p.x) stands over no drawn piece")
            // the stand's foot is that height, plus half its depth for a panel on its edge, and never on the waterline
            let lift = p.finaleStandsUp ? 0.5 * Double(mesh.size.z) * stand.size : 0
            XCTAssertEqual(stand.position.y, foot + lift, accuracy: 1e-9, p.model)
            XCTAssertGreaterThan(foot, 0.5, "\(p.model) at x \(p.x) is down at the waterline")
            // within the box the drawing drew its piece in (the astronaut floats a little under the box's foot)
            XCTAssertGreaterThanOrEqual(foot, box.minY - 1.0, "\(p.model) at x \(p.x)")
            let top = p.finaleStandsUp
                ? foot + Double(mesh.size.z) * stand.size
                : foot + Double(mesh.boundsMax.y) * stand.size
            XCTAssertLessThanOrEqual(top, box.maxY + 0.8, "\(p.model) at x \(p.x) is too tall")
            // behind the props and the stage as for any model
            XCTAssertLessThanOrEqual(stand.frontOffset, CitySkylineModels.finaleFrontLimit(atX: p.x) + 1e-9, p.model)
            XCTAssertGreaterThanOrEqual(stand.centreOffset, 0, p.model)
            // a panel on its edge leans forward a quarter turn, and nothing else leans
            XCTAssertEqual(stand.leanDeg, p.finaleStandsUp ? -90 : 0, p.model)
            if p.finaleStandsUp {
                panels += 1
                // it is a flat plate: much thinner than it is wide
                XCTAssertLessThan(Double(mesh.size.y), 0.25 * Double(mesh.size.x), p.model)
            }
        }
        XCTAssertEqual(panels, 2, "the two solar wings")
    }

    /// Cities on the ground stand every model on the waterline: none of them carries a ending-only height
    /// or lean, which would only be read for a floating plan.
    func testOnlyTheStationStandsAnythingOnItsEdge() throws {
        for host in Self.hosts where host != "orbit_aurora" {
            let plan = try XCTUnwrap(CitySkylineModels.finalePlan(forHost: host))
            XCTAssertTrue(plan.placements.allSatisfy { !$0.finaleStandsUp }, host)
        }
    }

    /// Each city's ending draws under 120,000 triangles at any moment (docs/apple-models-plan.md). Measured
    /// on an iPad (SceneKit's statistics, whole screen, Debug build, 2026-12-18; the plan's S4 section has
    /// the figures): without the models the show peaks well under the budget, so the models must stay in
    /// the share each city's measurement left them. They must not grow.
    func testTheModelsStayInTheirShareOfTheEndingsTriangleBudget() throws {
        // (while the top tier's copies stand + the reflection, once the light copies stand + the reflection)
        let limits: [String: (full: Int, handed: Int)] = [
            "toronto": (110_000, 49_000), // 34,500 and 15,000 of these are the 15 trees, as are 30,000 and 15,000 of Accra's
            "new_orleans": (78_000, 45_000),
            "tokyo": (70_000, 45_000),
            "accra": (68_000, 33_000),
            "orbit_aurora": (30_000, 30_000)
        ]
        for host in Self.hosts {
            let plan = try XCTUnwrap(CitySkylineModels.finalePlan(forHost: host))
            let kit = try kit(plan.kit)
            var full = 0, handed = 0, light = 0
            for p in plan.placements {
                let model = try XCTUnwrap(kit.models[p.model], p.model)
                let fullOnly = CitySkylineModels.finaleUsesFullCopyOnly(p)
                full += CitySkylineModels.finaleStartsFull(p, fullTier: true) ? model.near.triangleCount : model.far.triangleCount
                light += fullOnly ? model.near.triangleCount : model.far.triangleCount
                handed += fullOnly || CitySkylineModels.finaleKeepsFullCopy.contains(p.model) ? model.near.triangleCount : model.far.triangleCount
            }
            if let name = plan.finaleRoadside?.model {
                let tree = try XCTUnwrap(kit.models[name], name), count = CitySkylineModels.finaleRoadsideSpots().count
                full += count * tree.near.triangleCount
                handed += count * tree.far.triangleCount
                light += count * tree.far.triangleCount
            }
            // the reflection is always in light copies, and a station in orbit has none
            let reflection = plan.floats ? 0 : light
            let limit = try XCTUnwrap(limits[host])
            XCTAssertLessThan(full + reflection, limit.full, "\(host): the models and their reflection while the full copies stand")
            XCTAssertLessThan(handed + reflection, limit.handed, "\(host): the models and their reflection once the light copies stand")
        }
    }

    /// New Orleans' riverboat (its light copy is broken in the kit) keeps its full copy in the ending on every
    /// tier, in the water too, and a bridge whose light copy stops its piers short is lowered to meet the water.
    func testTheRiverboatKeepsItsFullCopyAndTheBridgeMeetsTheWater() throws {
        let plan = try XCTUnwrap(CitySkylineModels.finalePlan(forHost: "new_orleans"))
        let kit = try kit(plan.kit)
        let boat = try XCTUnwrap(plan.placements.first { $0.model == "neworleans_riverboat" })
        XCTAssertTrue(boat.fullCopyOnly)
        XCTAssertTrue(CitySkylineModels.finaleUsesFullCopyOnly(boat))
        XCTAssertTrue(CitySkylineModels.finaleStartsFull(boat, fullTier: false), "even on the medium tier")
        XCTAssertTrue(CitySkylineModels.finaleStartsFull(boat, fullTier: true))
        // the other models follow the tier
        let house = try XCTUnwrap(plan.placements.first { $0.model == "no_townhouse" })
        XCTAssertFalse(CitySkylineModels.finaleStartsFull(house, fullTier: false))
        XCTAssertTrue(CitySkylineModels.finaleStartsFull(house, fullTier: true))
        // the bridge's light copy stops its piers 0.185 of its size above its foot: it comes down to the water
        let bridge = try XCTUnwrap(plan.placements.first { $0.model == "no_bridge" })
        let far = try XCTUnwrap(kit.models["no_bridge"]).far
        XCTAssertGreaterThan(far.boundsMin.y, 0.15)
        let lowered = CitySkylineModels.finaleStand(
            bridge, width: Double(far.size.x), depth: Double(far.size.z), lowestShare: Double(far.boundsMin.y), plan: plan
        )
        let level = CitySkylineModels.finaleStand(bridge, width: Double(far.size.x), depth: Double(far.size.z), plan: plan)
        XCTAssertEqual(level.position.y - lowered.position.y, Double(far.boundsMin.y) * bridge.size, accuracy: 1e-9)
        XCTAssertGreaterThan(level.position.y - lowered.position.y, 1.0)
    }

    /// The two cities whose emblem bursts into 80,000 to 100,000 triangles of shards (measured 2026-12-18:
    /// New Orleans 149,000 and Tokyo 129,000 at 15 s with no models at all) drop the models' reflection at
    /// the burst, so the models add only their light copies to that moment; the others keep it until the lift-off.
    func testOnlyTheBigBurstCitiesDropTheReflectionAtTheBurst() throws {
        for host in CitySkylineModels.finaleHosts.sorted() {
            let plan = try XCTUnwrap(CitySkylineModels.finalePlan(forHost: host), host)
            XCTAssertEqual(plan.finaleReflectionEndsAtBurst, host == "new_orleans" || host == "tokyo", host)
        }
    }

    /// Reduce Motion (QA pass 2026-12-18): the camera holds still and cuts between four framings
    /// (`Finale3D.stillShots`), so the models change over only at a cut, where nothing can pop on a held
    /// view. The bursting cities' reflection used to go at the emblem burst (14 s), half a second after the
    /// cut to the stage at 13.5 s, with nothing else happening on the screen.
    func testReduceMotionChangesTheModelsOnlyWhenTheCameraCuts() {
        let cuts = Finale3D.stillShots.map(\.at)
        XCTAssertEqual(cuts, [0, CityFinale.showEnd, CityFinale.gatherEnd, CityFinale.portalOpen])
        let changes: [(name: String, at: Double)] = [
            ("handover", CitySkylineModels.finaleHandoverTime(reducedMotion: true)),
            ("reflection at the burst", CitySkylineModels.finaleReflectionGoneTime(reducedMotion: true, atBurst: true)),
            ("reflection at the lift-off", CitySkylineModels.finaleReflectionGoneTime(reducedMotion: true, atBurst: false)),
            ("models gone", CitySkylineModels.finaleGoneTime(reducedMotion: true))
        ]
        for change in changes {
            XCTAssertTrue(cuts.contains(change.at), "\(change.name) at \(change.at) s is not at a camera cut")
            let before = Finale3D.finaleCamera(change.at - 0.01, reducedMotion: true)
            let after = Finale3D.finaleCamera(change.at, reducedMotion: true)
            XCTAssertNotEqual(before, after, "\(change.name): the camera does not move at \(change.at) s")
        }
        // the light copies and the reflection's end go together at the cut to the stage; the models stay to the portal's cut
        XCTAssertEqual(changes[0].at, CityFinale.showEnd)
        XCTAssertEqual(changes[1].at, changes[0].at)
        XCTAssertEqual(changes[2].at, CityFinale.portalOpen)
        XCTAssertEqual(changes[3].at, CityFinale.portalOpen)
    }

    /// The normal show's times are as they were: the handover half a second into the burst's haze, the burst
    /// cities' reflection at the burst, the others' at the lift-off, the models a second later.
    func testTheNormalShowsModelTimesAreUnchanged() {
        XCTAssertEqual(CitySkylineModels.finaleHandoverTime(reducedMotion: false), CityFinale.emblemBurst + 0.5)
        XCTAssertEqual(CitySkylineModels.finaleReflectionGoneTime(reducedMotion: false, atBurst: true), CityFinale.emblemBurst)
        XCTAssertEqual(CitySkylineModels.finaleReflectionGoneTime(reducedMotion: false, atBurst: false), CityFinale.portalOpen)
        XCTAssertEqual(CitySkylineModels.finaleGoneTime(reducedMotion: false), CityFinale.portalOpen + 1)
        XCTAssertEqual(CityFinale.emblemBurst, 14.0)
        XCTAssertEqual(CityFinale.portalOpen, 26.0)
    }

    /// The models whose light copy is used from the start are the ones named, and each really has a light copy.
    func testLightFromStartModelsBelongToTheirCitys() throws {
        var found = Set<String>()
        for host in Self.hosts {
            let plan = try XCTUnwrap(CitySkylineModels.finalePlan(forHost: host))
            let kit = try kit(plan.kit)
            for p in plan.placements where CitySkylineModels.finaleLightFromStart.contains(p.model) {
                let model = try XCTUnwrap(kit.models[p.model])
                XCTAssertLessThan(model.far.triangleCount, model.near.triangleCount, p.model)
                XCTAssertFalse(CitySkylineModels.finaleStartsFull(p, fullTier: true), p.model)
                found.insert(p.model)
            }
        }
        XCTAssertEqual(found, CitySkylineModels.finaleLightFromStart, "every model named stands in some city")
    }
}
