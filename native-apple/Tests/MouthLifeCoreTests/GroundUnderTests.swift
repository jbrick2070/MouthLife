import XCTest
@testable import MouthLifeCore

/// Wide things on the hills (the rolling germ, crystals, the ship) stand at the highest ground under
/// their footprint, so they ride up over a bump instead of sinking into its uphill side.
final class GroundUnderTests: XCTestCase {
    func testNeverBelowThePointUnderTheCentreAndEqualToItWithNoRadius() throws {
        for cart in WorldRegistry.allWorlds {
            for x in stride(from: 1.0, to: cart.worldWidth, by: 3.7) {
                for z in stride(from: 1.0, to: cart.worldDepth, by: 2.9) {
                    let point = sampleTerrainHeight(cartridge: cart, x: x, z: z)
                    XCTAssertGreaterThanOrEqual(groundUnder(cartridge: cart, x: x, z: z, radius: 0.6), point, cart.id)
                    XCTAssertEqual(groundUnder(cartridge: cart, x: x, z: z, radius: 0), point, cart.id)
                }
            }
        }
    }

    func testOnTheFlankOfAHillTheFootprintReachesTheUphillGround() throws {
        let cart = try XCTUnwrap(WorldRegistry.allWorlds.first { !$0.heightCuspHills.isEmpty })
        let hill = try XCTUnwrap(cart.heightCuspHills.max { $0.height < $1.height })
        // Halfway down the hill's flank, the uphill rim of a 0.6 footprint is higher than the centre.
        let x = hill.cx + hill.radius * 0.5, z = hill.cz
        let point = sampleTerrainHeight(cartridge: cart, x: x, z: z)
        let uphill = sampleTerrainHeight(cartridge: cart, x: x - 0.6, z: z)
        XCTAssertGreaterThan(uphill, point)
        XCTAssertGreaterThanOrEqual(groundUnder(cartridge: cart, x: x, z: z, radius: 0.6), uphill - 1e-9)
    }
}
