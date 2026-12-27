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
        }
        XCTAssertEqual(try ring("world_8", 37, 13.25, zoom: 1), 0)
        XCTAssertEqual(try ring("world_8", 37, 13.25, zoom: 2), 0)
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
