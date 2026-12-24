#if canImport(SceneKit)
import SceneKit
import XCTest
@testable import MouthLifeCore

/// Reference-model harness for Sprint 17 scene rules (clone-before-fallback and stationary acid-pool placement caching).
/// Note: `MouthLifeApp` is an Xcode app target not linked into SwiftPM (`Package.swift`), so these tests
/// verify the `groundUnder` + `SCNNode` invariants alongside source-level wiring checks in `SceneAntialiasingTests`.
final class Sprint17SceneHarnessTests: XCTestCase {
    private struct PoolFootprint: Equatable {
        let x: Double
        let z: Double
        let radius: Double
    }

    func testCloneBeforeFallbackSkipsProceduralChildrenWhenAvailable() {
        var fallbackBuilt = 0
        func buildNode(cloneAvailable: Bool, useModels: Bool, testUseOld: Bool) -> SCNNode {
            let root = SCNNode()
            root.name = "MutansEntity"
            if useModels && !testUseOld && cloneAvailable {
                let roll = SCNNode()
                roll.name = "mutans_roll"
                let model = SCNNode()
                roll.addChildNode(model)
                root.addChildNode(roll)
                return root
            }
            fallbackBuilt += 1
            let sphere = SCNNode(geometry: SCNSphere(radius: 0.34))
            root.addChildNode(sphere)
            return root
        }

        let cloned = buildNode(cloneAvailable: true, useModels: true, testUseOld: false)
        XCTAssertEqual(fallbackBuilt, 0)
        XCTAssertEqual(cloned.childNodes.first?.name, "mutans_roll")

        let lowTier = buildNode(cloneAvailable: true, useModels: false, testUseOld: false)
        XCTAssertEqual(fallbackBuilt, 1)
        XCTAssertNotNil(lowTier.childNodes.first?.geometry)

        let forcedOld = buildNode(cloneAvailable: true, useModels: true, testUseOld: true)
        XCTAssertEqual(fallbackBuilt, 2)
        XCTAssertNotNil(forcedOld.childNodes.first?.geometry)

        let missingModel = buildNode(cloneAvailable: false, useModels: true, testUseOld: false)
        XCTAssertEqual(fallbackBuilt, 3)
        XCTAssertNotNil(missingModel.childNodes.first?.geometry)
    }

    func testStationaryAcidPoolsQueryGroundOnceAcrossSixtyFrames() {
        let cart = WorldRegistry.cartridgeOrDefault(forId: "world_1")
        var footprints: [Int: PoolFootprint] = [:]
        var nodes: [Int: SCNNode] = [:]
        var heightQueries = 0

        let pools: [(id: Int, x: Double, z: Double, r: Double)] = (0..<8).map { i in
            (i + 1, 10.0 + Double(i) * 4.0, 16.0, GameConfig.acidPoolRadius)
        }

        func sync(_ items: [(id: Int, x: Double, z: Double, r: Double)]) {
            var live = Set<Int>()
            for p in items {
                live.insert(p.id)
                let fp = PoolFootprint(x: p.x, z: p.z, radius: p.r)
                let needsPlace: Bool
                let node: SCNNode
                if let existing = nodes[p.id] {
                    node = existing
                    needsPlace = footprints[p.id] != fp
                } else {
                    let created = SCNNode()
                    nodes[p.id] = created
                    node = created
                    needsPlace = true
                }
                if needsPlace {
                    heightQueries += 1
                    let py = groundUnder(cartridge: cart, x: p.x, z: p.z, radius: p.r) + 0.06
                    node.simdPosition = SIMD3<Float>(Float(p.x), Float(py), Float(p.z))
                    footprints[p.id] = fp
                }
            }
            for id in Array(nodes.keys) where !live.contains(id) {
                nodes.removeValue(forKey: id)
                footprints.removeValue(forKey: id)
            }
        }

        // Frame 0 places all 8 pools.
        sync(pools)
        XCTAssertEqual(heightQueries, 8)
        XCTAssertEqual(nodes.count, 8)

        // Following 60 unchanged frames issue 0 extra ground queries.
        for _ in 0..<60 {
            sync(pools)
        }
        XCTAssertEqual(heightQueries, 8)

        // Moving 1 pool re-queries only that 1 pool.
        var moved = pools
        moved[3].x += 1.0
        sync(moved)
        XCTAssertEqual(heightQueries, 9)

        // Removing a pool drops both node and cached footprint.
        sync(Array(moved.dropLast()))
        XCTAssertEqual(nodes.count, 7)
        XCTAssertEqual(footprints.count, 7)
    }
}
#endif
