import XCTest
@testable import MouthLifeCore

final class HydraIITests: XCTestCase {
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
