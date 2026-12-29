import XCTest
@testable import MouthLifeCore

final class HydraIITests: XCTestCase {
    func testInlaysOnlyFollowIndividualClearsEvenWithMissingRecords() {
        XCTAssertEqual(HydraInlays(worlds: ["world_6": createDefaultWorldRecord(unlocked: true)]), HydraInlays())
        for mask in 0..<8 {
            var worlds: [String: WorldRecord] = [:]
            for (index, id) in WorldRegistry.bonusWorldIds.enumerated() where (mask & (1 << index)) != 0 {
                var record = createDefaultWorldRecord(unlocked: true)
                record.completed = true
                worlds[id] = record
            }
            let inlays = HydraInlays(worlds: worlds)
            XCTAssertEqual(inlays.reef, (mask & 1) != 0)
            XCTAssertEqual(inlays.vault, (mask & 2) != 0)
            XCTAssertEqual(inlays.baltimore, (mask & 4) != 0)
        }
    }

    func testReefWashClockFreezesOnPauseAndResetsOnReplay() throws {
        let city = try XCTUnwrap(WorldRegistry.cartridge(forId: "world_6"))
        let reef = WorldSession(cartridge: city)
        for i in 1...2 {
            for _ in 0..<(12 * 60 - 1) { reef.step(dt: 1 / 60) }
            if i == 1 {
                XCTAssertLessThan(reef.erosionWashAgeSec, 0)
                XCTAssertEqual(reef.erosionWashCount, 0)
            }
            reef.step(dt: 1 / 60)
            XCTAssertEqual(reef.erosionWashCount, i)
            XCTAssertEqual(reef.erosionWashAgeSec, 0)
            reef.setRunning(false)
            reef.step(dt: 1 / 60)
            XCTAssertEqual(reef.erosionWashAgeSec, 0)
            reef.setRunning(true)
        }
        for _ in 0..<36 { reef.step(dt: 1 / 60) }
        XCTAssertEqual(reef.erosionWashAgeSec, 0.6, accuracy: 1e-8)
        reef.loadCartridge(city, save: SaveSystem.createDefaultSave())
        XCTAssertLessThan(reef.erosionWashAgeSec, 0)
        XCTAssertEqual(reef.erosionWashCount, 0)
    }

    func testReefArmorOutlastsTheBrushAndAccraKeepsItsOwnBadge() throws {
        let reef = WorldSession(cartridge: try XCTUnwrap(WorldRegistry.cartridge(forId: "world_6")))
        XCTAssertEqual(formatWorldMechanicPill(for: reef)?.text, "Fluoride armor 0%")
        reef.probePos = try XCTUnwrap(reef.cartridge.salivaSprings.first)
        reef.step(dt: 1 / 60)
        let snap = reef.makeSnapshot()
        XCTAssertGreaterThan(snap.fluorapatiteRatio, 0)
        let pct = Int((snap.fluorapatiteRatio * 100).rounded())
        XCTAssertEqual(formatWorldMechanicPill(for: reef)?.text, "Armor \(pct)% • Brush 9s")
        XCTAssertEqual(reefArmorLabel(ratio: 0.25, infusionSec: 0.01), "Armor 25% • Brush 1s")
        XCTAssertEqual(reefArmorLabel(ratio: 0.25, infusionSec: 0), "Fluoride armor 25%")
        let accra = WorldSession(cartridge: try XCTUnwrap(WorldRegistry.cartridge(forId: "world_4")))
        XCTAssertEqual(formatWorldMechanicPill(for: accra)?.text, "🌺 Hibiscus • 💎 0%")
    }

    func testDockGoalTracksLocalArmorFromSnapshots() throws {
        let city = try XCTUnwrap(WorldRegistry.cartridge(forId: "world_8"))
        let session = WorldSession(cartridge: city)
        func goal() -> String {
            let snap = session.makeSnapshot()
            XCTAssertEqual(computeObjectiveBreadcrumb(for: session), computeObjectiveBreadcrumb(snapshot: snap, cartridge: city))
            return compactObjectiveBreadcrumb(objectiveInput(snapshot: snap, cartridge: city), keys: false)
        }
        XCTAssertTrue(goal().contains("Crack the dome"))
        for _ in 0..<3 {
            session.step(dt: 1 / 60, input: SessionInputCommand(fireFlossRequested: true))
            for _ in 0..<37 { session.step(dt: 1 / 60) }
            XCTAssertEqual(goal(), "Move closer to the dome")
        }
        for _ in 0..<32 { session.step(dt: 1 / 60, input: SessionInputCommand(moveZ: -1, scrubHeld: true)) }
        XCTAssertEqual(goal(), "Floss around the edges!")
        let partial = session.makeSnapshot()
        let keys = ObjectiveKeys(floss: "L", surge: "P")
        XCTAssertEqual(computeObjectiveBreadcrumb(objectiveInput(snapshot: partial, cartridge: city), keys: keys),
                       "Floss [L] around the edges!")
        session.surgeMeter = 100
        XCTAssertTrue(goal().contains("Surge"))
        session.step(dt: 1 / 60, input: SessionInputCommand(fireRinseRequested: true))
        XCTAssertGreaterThan(session.grid.epsArmorCount, 0)
        XCTAssertEqual(goal(), "Scrub the glowing ring!")
        XCTAssertEqual(computeObjectiveBreadcrumb(snapshot: partial, cartridge: city, keys: false), "Floss around the edges!")
        session.sites[0].restored = true
        XCTAssertEqual(goal(), "Restore 9 colonies")
        session.probePos = Vec2(x: 28, z: 10)
        XCTAssertTrue(goal().contains("Crack the dome"))
    }

    func testVaultGoalsCheckAllFourRimsAndPartialSurge() throws {
        let city = try XCTUnwrap(WorldRegistry.cartridge(forId: "world_8"))
        let session = WorldSession(cartridge: city)
        for dome in try XCTUnwrap(city.epsDomes) {
            session.loadCartridge(city, save: SaveSystem.createDefaultSave())
            session.probePos = Vec2(x: dome.cx, z: dome.cz)
            XCTAssertNil(session.makeSnapshot().vaultGoal)
            _ = session.grid.applyFlossSegment(x0: dome.cx, z0: dome.cz, x1: dome.cx, z1: dome.cz, halfWidth: 0.16)
            XCTAssertEqual(session.makeSnapshot().vaultGoal, .edges)
            session.surgeMeter = 100
            session.step(dt: 1 / 60, input: SessionInputCommand(fireRinseRequested: true))
            XCTAssertEqual(session.makeSnapshot().vaultGoal, .ring)
        }
        session.loadCartridge(city, save: SaveSystem.createDefaultSave())
        session.probePos = Vec2(x: 10, z: 12)
        session.surgeMeter = 100
        session.step(dt: 1 / 60, input: SessionInputCommand(fireRinseRequested: true))
        XCTAssertNil(session.makeSnapshot().vaultGoal)
        session.probePos.z = 20
        XCTAssertEqual(session.makeSnapshot().vaultGoal, .edges)
        session.loadCartridge(WorldRegistry.world5, save: SaveSystem.createDefaultSave())
        session.probePos = Vec2(x: 15.5, z: 16)
        _ = session.grid.applyFlossSegment(x0: 15.5, z0: 16, x1: 15.5, z1: 16, halfWidth: 0.16)
        XCTAssertNil(session.makeSnapshot().vaultGoal)
    }

    func testHeadingPointsThroughEveryGapAndReversesOnArrival() throws {
        for id in WorldRegistry.bonusWorldIds {
            let cart = try XCTUnwrap(WorldRegistry.cartridge(forId: id))
            let session = WorldSession(cartridge: cart)
            for gap in cart.interdentalAlleys {
                let a = gap.endpointA, b = gap.endpointB
                for (from, to) in [(a, b), (b, a)] {
                    session.probePos = from
                    let hint = try XCTUnwrap(session.nearestZipMouthHint)
                    XCTAssertTrue(hint.inZipRange && hint.blockedToWalking)
                    XCTAssertEqual(hint.exit, to)
                    let length = hypot(to.x - from.x, to.z - from.z)
                    XCTAssertEqual(cos(hint.heading), (to.x - from.x) / length, accuracy: 1e-8)
                    XCTAssertEqual(sin(hint.heading), (to.z - from.z) / length, accuracy: 1e-8)
                }
            }
        }
    }

    func testReturnZipPromptMatchesTheFirstAcceptedTap() throws {
        for id in ["world_1"] + WorldRegistry.bonusWorldIds {
            let session = WorldSession(cartridge: try XCTUnwrap(WorldRegistry.cartridge(forId: id)))
            let gap = try XCTUnwrap(session.cartridge.interdentalAlleys.first)
            let a = gap.endpointA, b = gap.endpointB
            session.probePos = a
            XCTAssertEqual(session.makeSnapshot().zipPrompt?.exit, b)
            session.step(dt: 1 / 60, input: .init(aimWorldPos: b, fireFlossRequested: true))
            XCTAssertNotNil(session.probeZip)
            XCTAssertNil(session.makeSnapshot().zipPrompt)
            for _ in 0..<30 where session.probeZip != nil { session.step(dt: 1 / 60) }
            XCTAssertNil(session.probeZip)
            for step in 1...6 {
                let snap = session.makeSnapshot()
                let ready = step == 6
                XCTAssertEqual(snap.nearestZipMouth?.exit, a)
                XCTAssertEqual(snap.zipPrompt?.exit, ready ? a : nil)
                session.step(dt: 1 / 60, input: .init(aimWorldPos: a, fireFlossRequested: true))
                XCTAssertEqual(session.probeZip != nil, ready)
            }
        }
    }

    func testLandingClearsTheControlsAtBothVaultZoomsAndStaysAtThePier() throws {
        func ring(_ id: String, _ x: Double, _ z: Double, zoom: Double) throws -> Double {
            let cart = try XCTUnwrap(WorldRegistry.cartridge(forId: id))
            let session = WorldSession(cartridge: cart)
            session.probePos = Vec2(x: x, z: z)
            let p = try XCTUnwrap(session.nearestZipMouthHint).exit
            let h = groundUnder(cartridge: cart, x: p.x, z: p.z, radius: 0.6) + 0.35
            let pose = BrushCamera.stageCamera(probeX: x, probeZ: z, portrait: true, zoom: zoom,
                                               hostId: cart.hostId, aspect: 390 / 844, height: 844, deckTop: 716)
            return BrushCamera.zipLandingOpacity(at: SIMD3(p.x, h, p.z), pose: pose, aspect: 390 / 844, height: 844, deckTop: 716)
        }
        for zoom in [1.0, 2.0] {
            XCTAssertEqual(try ring("world_8", 17.2, 10, zoom: zoom), 1)
            XCTAssertEqual(try ring("world_8", 37, 13.25, zoom: zoom), 1)
            XCTAssertEqual(try ring("world_8", 38, 19.4, zoom: zoom), 1)
            XCTAssertEqual(try ring("world_8", 43.2, 22, zoom: zoom), 1)
        }
        XCTAssertEqual(try ring("world_7", 9, 8.94, zoom: 1), 1)
        XCTAssertEqual(BrushCamera.zipLandingOpacity(rimY: 738, deckTop: 750), 0.5)
        XCTAssertEqual(BrushCamera.zipLandingOpacity(rimY: 746, deckTop: 750), 0)
    }

    func testCrossingHistoryTracksBothEndsEvenAtFullCharge() throws {
        for id in WorldRegistry.bonusWorldIds {
            let cart = try XCTUnwrap(WorldRegistry.cartridge(forId: id))
            let session = WorldSession(cartridge: cart)
            var counts: [Int] = []
            session.events.subscribe { event in
                if case let .gapExplored(count, total) = event {
                    counts.append(count)
                    XCTAssertEqual(total, cart.interdentalAlleys.count)
                }
            }
            for (index, gap) in cart.interdentalAlleys.enumerated() {
                for reverse in [false, true] {
                    let (a, b) = reverse ? (gap.endpointB, gap.endpointA) : (gap.endpointA, gap.endpointB)
                    let k = 0.8 / hypot(a.x - b.x, a.z - b.z)
                    session.probePos = Vec2(x: a.x + (a.x - b.x) * k, z: a.z + (a.z - b.z) * k)
                    XCTAssertEqual(session.makeSnapshot().nearestGapCrossed, reverse)
                    session.surgeMeter = 100
                    session.step(dt: 1 / 60, input: .init(aimWorldPos: b, fireFlossRequested: true))
                    XCTAssertNotNil(session.probeZip)
                    XCTAssertEqual(session.makeSnapshot().hydraCharge, 0)
                    XCTAssertEqual(counts, Array(1...(index + 1)))
                    for _ in 0..<60 { session.step(dt: 1 / 60) }
                    XCTAssertTrue(session.makeSnapshot().nearestGapCrossed)
                }
            }
            session.loadCartridge(cart, save: SaveSystem.createDefaultSave())
            session.probePos = cart.interdentalAlleys[0].endpointA
            XCTAssertFalse(session.makeSnapshot().nearestGapCrossed)
        }
    }

    func testOnlyFirstVisitsChargeInEachDive() throws {
        for id in WorldRegistry.bonusWorldIds {
            let cart = try XCTUnwrap(WorldRegistry.cartridge(forId: id))
            let session = WorldSession(cartridge: cart)
            func zip(_ gap: Int, reverse: Bool = false) {
                let g = session.cartridge.interdentalAlleys[gap]
                let (a, b) = reverse ? (g.endpointB, g.endpointA) : (g.endpointA, g.endpointB)
                let k = 0.8 / hypot(a.x - b.x, a.z - b.z)
                session.probePos = Vec2(x: a.x + (a.x - b.x) * k, z: a.z + (a.z - b.z) * k)
                session.step(dt: 1 / 60, input: .init(aimWorldPos: b, fireFlossRequested: true))
                XCTAssertNotNil(session.probeZip)
            }
            func rest() {
                for _ in 0..<120 { session.step(dt: 1 / 60) }
                session.surgeMeter = 0
            }
            XCTAssertTrue(session.hydraII)
            zip(0)
            XCTAssertEqual(session.makeSnapshot().hydraCharge, 6)
            rest()
            zip(0, reverse: true)
            XCTAssertEqual(session.makeSnapshot().hydraCharge, 0)
            rest()
            zip(1)
            XCTAssertEqual(session.makeSnapshot().hydraCharge, 6)
            session.loadCartridge(cart, save: SaveSystem.createDefaultSave())
            XCTAssertEqual(session.makeSnapshot().hydraCharge, 0)
            session.surgeMeter = 99
            zip(0)
            XCTAssertEqual(session.surgeMeter, 100)
            XCTAssertLessThanOrEqual(session.makeSnapshot().hydraCharge, 1)
            rest()
            zip(0)
            XCTAssertEqual(session.makeSnapshot().hydraCharge, 0)
            session.loadCartridge(cart, save: SaveSystem.createDefaultSave())
            zip(0, reverse: true)
            XCTAssertEqual(session.makeSnapshot().hydraCharge, 6)
            session.loadCartridge(try XCTUnwrap(WorldRegistry.cartridge(forId: "world_1")), save: SaveSystem.createDefaultSave())
            zip(0)
            XCTAssertFalse(session.hydraII)
            XCTAssertEqual(session.makeSnapshot().hydraCharge, 0)
        }
    }
}
