import Foundation
import SceneKit
import simd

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

    /// A sleeping helper colony: the same creature as the awake one, dim, small and in the beacon's colour, with
    /// its foot at y 0. Nil where the built-up shape is kept.
    static func sleepingColony(tintHex: UInt32) -> SCNNode? {
        guard useModels, !testUseOld, let model = colony?.clone() else { return nil }
        // a clone shares its geometry with every other: the sleeper takes its own, or its tint and dimming
        // would show on the awake colonies too
        model.enumerateHierarchy { node, _ in
            if let own = node.geometry?.copy() as? SCNGeometry { node.geometry = own }
        }
        tint(model, hex: tintHex, amount: 0.7)
        model.enumerateHierarchy { node, _ in
            for material in node.geometry?.materials ?? [] { material.emission.intensity = 0.05 }
        }
        model.simdScale = SIMD3<Float>(repeating: 0.72)
        let holder = SCNNode()
        holder.addChildNode(model)
        return holder
    }

    /// The supply beacon as a cut stone `radius` wide at its girdle: each facet its own shade of the beacon's
    /// colour, bright beside dark, so it glitters as it turns. The cut is the VR edition's (cutDiamond.ts).
    static func beaconGem(radius: Float, hex: UInt32) -> SCNGeometry {
        let sides = 8
        let tableRadius: Float = 0.56, tableY: Float = 0.36, culetY: Float = -0.84
        let flash: [Float] = [1.3, 0.55, 1.05, 0.72, 1.45, 0.48, 0.9]
        let midY = (tableY + culetY) / 2
        let base = RenderBridge.srgbSIMD3(hex: hex)
        var positions: [SCNVector3] = []
        var normals: [SCNVector3] = []
        var colors: [Float] = []
        func at(_ step: Float, _ r: Float, _ y: Float) -> SIMD3<Float> {
            let a = -step / Float(sides) * 2 * .pi
            return SIMD3<Float>(cos(a) * r, y - midY, sin(a) * r) * radius
        }
        func facet(_ a: SIMD3<Float>, _ b: SIMD3<Float>, _ c: SIMD3<Float>, _ shade: Float) {
            let n = simd_normalize(simd_cross(b - a, c - a))
            // a bright facet leans toward white, a dark one toward black; the hue stays the beacon's
            var rgb = base * min(shade, 1)
            rgb += (SIMD3<Float>(repeating: 1) - rgb) * max(0, shade - 1) * 0.9
            // vertex colours reach the renderer as linear values
            let lit = SIMD3<Float>(pow(rgb.x, 2.2), pow(rgb.y, 2.2), pow(rgb.z, 2.2))
            for p in [a, b, c] {
                positions.append(SCNVector3(p.x, p.y, p.z))
                normals.append(SCNVector3(n.x, n.y, n.z))
                colors += [lit.x, lit.y, lit.z, 1]
            }
        }
        let top = at(0, 0, tableY), culet = at(0, 0, culetY)
        for k in 0..<sides {
            let step = Float(k)
            let t0 = at(step, tableRadius, tableY), t1 = at(step + 1, tableRadius, tableY)
            let g0 = at(step, 1, 0), gm = at(step + 0.5, 1, 0), g1 = at(step + 1, 1, 0)
            func light(_ i: Int) -> Float { flash[(k * 4 + i) % flash.count] }
            facet(top, t0, t1, 1.15)
            facet(t0, gm, t1, light(0))
            facet(t0, g0, gm, light(1))
            facet(t1, gm, g1, light(2))
            facet(g0, culet, gm, light(3))
            facet(gm, culet, g1, light(4))
        }
        let colorSource = SCNGeometrySource(
            data: colors.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: .color, vectorCount: positions.count,
            usesFloatComponents: true, componentsPerVector: 4, bytesPerComponent: 4, dataOffset: 0, dataStride: 16
        )
        let indices = (0..<UInt32(positions.count)).map { $0 }
        let geometry = SCNGeometry(
            sources: [SCNGeometrySource(vertices: positions), SCNGeometrySource(normals: normals), colorSource],
            elements: [SCNGeometryElement(indices: indices, primitiveType: .triangles)]
        )
        let material = SCNMaterial()
        material.lightingModel = .constant
        material.diffuse.contents = RenderBridge.color(hex: 0xFFFFFF)
        material.locksAmbientWithDiffuse = false
        material.ambient.contents = RenderBridge.color(hex: 0x000000)
        // a glint on whichever facet turns toward the light from the upper left
        material.shaderModifiers = [.fragment: """
        #pragma body
        float glint = pow(max(dot(normalize(_surface.normal), normalize(float3(-0.35, 0.55, 0.76))), 0.0), 24.0);
        _output.color.rgb += float3(0.55) * glint;
        """]
        geometry.materials = [material]
        return geometry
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
