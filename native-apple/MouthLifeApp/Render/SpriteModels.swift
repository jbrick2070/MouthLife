import Foundation
import SceneKit

/// The stage's germs, sugar crystals and restored colonies as Meshy models (docs/apple-models-plan.md),
/// each cut to a few thousand triangles in Blender with baked colour and detail maps. The germ is curled
/// into a wheel and rolls as it moves (owner, 2026-12-17). Without a file, or in a test build with
/// `--sprites=old`, each is built the old way.
enum SpriteModels {
    /// Test builds only (`--sprites=old`): keep the built-up shapes, to compare.
    static let testUseOld = AppDiagnostics.isTestBuild && ProcessInfo.processInfo.arguments.contains("--sprites=old")
    /// Test builds only (`--colonies=restored`): every colony shows as restored, to look at the model.
    static let testShowRestored = AppDiagnostics.isTestBuild && ProcessInfo.processInfo.arguments.contains("--colonies=restored")

    /// Set when a stage mounts: false on the low quality tier, which keeps the light built-up shapes
    /// (as the skyline keeps its drawing there).
    nonisolated(unsafe) static var useModels = true

    /// Reads the germ's file now, while the stage mounts, so the first germ of a dive does not load it
    /// on the render thread mid-play. The crystal and colony load with the stage itself.
    static func preload() {
        guard useModels, !testUseOld else { return }
        _ = germ
    }

    /// The rolling germ's wheel radius, about the old bead chain's height.
    static let germRadius: Float = 0.55
    /// How far the drawn wheel's centre keeps from a tooth wall: its radius, plus the few percent the
    /// teeth are drawn fuller than their walls.
    static let germClearance: Double = 0.62
    /// The node a germ spins on; its axle is local z, so it rolls along local x.
    static let germRollName = "germ_roll"

    private static let germ = load("germ", largestSide: germRadius * 2, axleAlongZ: true)
    private static let sugar = load("sugar", largestSide: 1.75)
    private static let colony = load("colony", largestSide: 2.1)

    /// `name`.usdz from AppleModels, scaled so its largest side is `largestSide`, centred on x and z with its
    /// foot at y 0. `axleAlongZ` turns it so its thinnest side runs along z.
    private static func load(_ name: String, largestSide: Float, axleAlongZ: Bool = false) -> SCNNode? {
        guard let url = Bundle.main.url(forResource: name, withExtension: "usdz", subdirectory: "AppleModels"),
              let scene = try? SCNScene(url: url, options: [.checkConsistency: false]) else { return nil }
        let model = SCNNode()
        for child in scene.rootNode.childNodes { model.addChildNode(child) }
        model.enumerateHierarchy { node, _ in
            node.castsShadow = true
            for material in node.geometry?.materials ?? [] { gloss(material) }
        }
        let turned = SCNNode()
        turned.addChildNode(model)
        if axleAlongZ {
            let (lo, hi) = turned.boundingBox
            if hi.x - lo.x < hi.z - lo.z { model.simdEulerAngles = SIMD3<Float>(0, .pi / 2, 0) }
        }
        let (lo, hi) = turned.boundingBox
        let size = SIMD3<Float>(Float(hi.x - lo.x), Float(hi.y - lo.y), Float(hi.z - lo.z))
        let largest = max(size.x, size.y, size.z)
        guard largest > 0.0001 else { return nil }
        let scale = largestSide / largest
        let holder = SCNNode()
        holder.name = "\(name)_model"
        holder.addChildNode(turned)
        turned.simdScale = SIMD3<Float>(repeating: scale)
        turned.simdPosition = SIMD3<Float>(
            -Float(lo.x + hi.x) * 0.5 * scale,
            -Float(lo.y) * scale,
            -Float(lo.z + hi.z) * 0.5 * scale
        )
        return holder
    }

    /// Glossy toy finish over the baked colour, with a little glow so the colours hold in the stage's shade.
    private static func gloss(_ material: SCNMaterial) {
        if material.diffuse.contents == nil || material.diffuse.contents is NSNumber,
           let baked = material.emission.contents, !(baked is NSNumber) {
            material.diffuse.contents = baked
        }
        material.emission.contents = material.diffuse.contents
        material.emission.intensity = 0.28
        if material.normal.contents != nil { material.normal.intensity = 1.2 }
        material.lightingModel = .physicallyBased
        material.roughness.contents = NSNumber(value: 0.22)
        material.metalness.contents = NSNumber(value: 0.02)
        material.clearCoat.contents = NSNumber(value: 0.6)
        material.clearCoatRoughness.contents = NSNumber(value: 0.08)
    }

    /// Mixes the world's colour into a model a little, so each city's contrast colours still read.
    private static func tint(_ node: SCNNode, hex: UInt32, amount: CGFloat) {
        let c = RenderBridge.srgbSIMD3(hex: hex)
        let k = Float(amount)
        let m = SIMD3<Float>(repeating: 1 - k) + k * c
        #if os(macOS)
        let mixed = NSColor(srgbRed: CGFloat(m.x), green: CGFloat(m.y), blue: CGFloat(m.z), alpha: 1)
        #else
        let mixed = UIColor(red: CGFloat(m.x), green: CGFloat(m.y), blue: CGFloat(m.z), alpha: 1)
        #endif
        node.enumerateHierarchy { child, _ in
            guard let geometry = child.geometry else { return }
            geometry.materials = geometry.materials.map { original in
                let material = original.copy() as! SCNMaterial
                material.multiply.contents = mixed
                return material
            }
        }
    }

    /// A germ: the rolling wheel in place of the bead chain. `root` sits `rootLift` above the ground.
    /// Returns `true` when the 3D model clone was attached, or `false` when callers should build the fallback.
    @discardableResult
    static func dressGerm(_ root: SCNNode, rootLift: Float) -> Bool {
        guard useModels, !testUseOld, let model = germ?.clone() else { return false }
        for child in root.childNodes { child.removeFromParentNode() }
        let roll = SCNNode()
        roll.name = germRollName
        roll.simdPosition = SIMD3<Float>(0, germRadius - rootLift, 0)
        model.simdPosition = SIMD3<Float>(0, -germRadius, 0)
        roll.addChildNode(model)
        root.addChildNode(roll)
        return true
    }

    /// A sugar crystal: the model in place of the built-up shards and core; the orbit ring stays.
    /// `root` sits `rootLift` above the ground.
    static func dressSugar(_ root: SCNNode, rootLift: Float, tintHex: UInt32) {
        guard useModels, !testUseOld, let model = sugar?.clone() else { return }
        for child in root.childNodes where child.name != "sucrose_orbit_ring" { child.removeFromParentNode() }
        tint(model, hex: tintHex, amount: 0.35)
        model.simdPosition = SIMD3<Float>(0, -rootLift, 0)
        root.addChildNode(model)
    }

    /// A restored colony: the crystal flower in place of the petal halo. `halo` sits `lift` above the ground.
    static func dressColony(_ halo: SCNNode, lift: Float, tintHex: UInt32) {
        guard useModels, !testUseOld, let model = colony?.clone() else { return }
        for child in halo.childNodes { child.removeFromParentNode() }
        tint(model, hex: tintHex, amount: 0.08)
        model.simdPosition = SIMD3<Float>(0, -lift, 0)
        halo.addChildNode(model)
    }
}
