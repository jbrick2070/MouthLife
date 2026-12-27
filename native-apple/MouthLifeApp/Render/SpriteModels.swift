import Foundation
import ImageIO
import MouthLifeCore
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

    /// The full models are off on Low. HYDRA-II can still use the compact crystal, wheel and flower.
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
    static func dressGerm(_ root: SCNNode, rootLift: Float, compact: SCNGeometry?) -> Bool {
        guard !testUseOld else { return false }
        let model: SCNNode
        if let compact {
            // The light mesh is already centered on its axle. Only the full
            // USDZ has its origin at ground level.
            model = SCNNode(geometry: compact)
        } else {
            guard useModels, let full = germ?.clone() else { return false }
            model = full
            model.simdPosition = SIMD3<Float>(0, -germRadius, 0)
        }
        for child in root.childNodes { child.removeFromParentNode() }
        let roll = SCNNode()
        roll.name = germRollName
        roll.simdPosition = SIMD3<Float>(0, germRadius - rootLift, 0)
        roll.addChildNode(model)
        root.addChildNode(roll)
        return true
    }

    /// The Quest meshes are sized for the flat stage. Load at mount, once
    /// per asset. A missing file leaves just that sprite on its fallback.
    static let lightGerm = compactGeometry("vr_germ_light")
    private static let lightColony = compactGeometry("vr_colony_light")
    private static let lightSugar = compactGeometry("vr_sugar_light")

    private static func compactGeometry(_ name: String) -> SCNGeometry? {
        func picture(_ name: String) -> CGImage? {
            guard let url = Bundle.main.url(forResource: name, withExtension: "webp"),
                  let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
            return CGImageSourceCreateImageAtIndex(source, 0, nil)
        }
        guard let url = Bundle.main.url(forResource: name, withExtension: "mlp"),
              let mesh = try? ModelFile.decodeMesh(Data(contentsOf: url, options: .mappedIfSafe)), mesh.uvs != nil,
              let colour = picture(name), let normal = picture(name + "_normal") else { return nil }
        let geometry = StreetPropModels.geometry(mesh)
        let material = SCNMaterial()
        material.diffuse.contents = colour
        material.diffuse.mipFilter = .linear
        material.normal.contents = normal
        material.normal.mipFilter = .linear
        gloss(material)
        geometry.materials = [material]
        return geometry
    }

    /// A sugar crystal: the model in place of the built-up shards and core; the orbit ring stays.
    /// `root` sits `rootLift` above the ground.
    static func dressSugar(_ root: SCNNode, rootLift: Float, tintHex: UInt32, journey: Bool) {
        guard !testUseOld else { return }
        let model: SCNNode
        if useModels {
            guard let full = sugar?.clone() else { return }
            model = full
        } else {
            guard journey, let geometry = lightSugar?.copy() as? SCNGeometry else { return }
            model = SCNNode(geometry: geometry)
            model.name = "sugar_light"
        }
        for child in root.childNodes where child.name != "sucrose_orbit_ring" { child.removeFromParentNode() }
        tint(model, hex: tintHex, amount: 0.35)
        model.simdPosition = SIMD3<Float>(0, -rootLift, 0)
        root.addChildNode(model)
    }

    /// A cut stone `radius` wide at its girdle, for a sleeping helper colony and for a supply beacon (web:
    /// stageGems.ts and cutDiamond.ts). The facets are neutral greys, so the material's diffuse colour alone says
    /// which of the two it is; it is lit as the web lights it.
    static func cutStone(radius: Float, hex: UInt32) -> SCNGeometry {
        let sides = 8
        let tableRadius: Float = 0.56, tableY: Float = 0.36, culetY: Float = -0.84
        let flash: [Float] = [1.3, 0.55, 1.05, 0.72, 1.45, 0.48, 0.9]
        let midY = (tableY + culetY) / 2
        var positions: [SCNVector3] = []
        var normals: [SCNVector3] = []
        var colors: [Float] = []
        func at(_ step: Float, _ r: Float, _ y: Float) -> SIMD3<Float> {
            let a = -step / Float(sides) * 2 * .pi
            return SIMD3<Float>(cos(a) * r, y - midY, sin(a) * r) * radius
        }
        func facet(_ a: SIMD3<Float>, _ b: SIMD3<Float>, _ c: SIMD3<Float>, _ shade: Float, _ depth: Float) {
            let n = simd_normalize(simd_cross(b - a, c - a))
            let grey = min(1, shade / 1.3 * (1 - 0.3 * depth))
            for p in [a, b, c] {
                positions.append(SCNVector3(p.x, p.y, p.z))
                normals.append(SCNVector3(n.x, n.y, n.z))
                colors += [grey, grey, grey, 1]
            }
        }
        let top = at(0, 0, tableY), culet = at(0, 0, culetY)
        for k in 0..<sides {
            let step = Float(k)
            let t0 = at(step, tableRadius, tableY), t1 = at(step + 1, tableRadius, tableY)
            let g0 = at(step, 1, 0), gm = at(step + 0.5, 1, 0), g1 = at(step + 1, 1, 0)
            func light(_ i: Int) -> Float { flash[(k * 4 + i) % flash.count] }
            facet(top, t0, t1, 1.15, 0)
            facet(t0, gm, t1, light(0), 0.1)
            facet(t0, g0, gm, light(1), 0.35)
            facet(t1, gm, g1, light(2), 0.35)
            facet(g0, culet, gm, light(3), 0.6)
            facet(gm, culet, g1, light(4), 0.6)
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
        material.diffuse.contents = RenderBridge.color(hex: hex)
        material.locksAmbientWithDiffuse = false
        material.ambient.contents = RenderBridge.color(hex: 0x000000)
        material.shaderModifiers = [.fragment: """
        #pragma body
        float3 n = normalize((scn_frame.inverseViewTransform * float4(normalize(_surface.normal), 0.0)).xyz);
        float3 v = normalize((scn_frame.inverseViewTransform * float4(normalize(_surface.view), 0.0)).xyz);
        float3 l = normalize(float3(0.42, 0.85, 0.38));
        float spec = pow(max(dot(n, normalize(l + v)), 0.0), 46.0) * 0.65;
        float rim = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.5) * 0.38;
        float wrap = max(0.0, (dot(n, l) + 0.5) / 1.5);
        float3 albedo = pow(max(_output.color.rgb, float3(0.0)), float3(1.0 / 2.2));
        float3 lit = albedo * (0.38 + 0.72 * wrap + 0.12) + float3(0.88, 0.98, 1.0) * (spec + rim);
        _output.color.rgb = pow(clamp(lit, 0.0, 1.0), float3(2.2));
        """]
        geometry.materials = [material]
        return geometry
    }

    /// Prepare the flower once for the stage, before cloning it for each helper.
    /// Each stage owns its finish. The stored USDZ and compact geometry keep their original paint.
    static func colonyHalo(lift: Float, tintHex: UInt32, discovery: UInt32?) -> SCNNode? {
        guard !testUseOld else { return nil }
        let model: SCNNode
        if useModels {
            guard let full = colony?.clone() else { return nil }
            model = full
        } else {
            guard discovery != nil, let geometry = lightColony else { return nil }
            model = SCNNode(geometry: geometry)
        }
        model.enumerateHierarchy { child, _ in
            if let geometry = child.geometry { child.geometry = geometry.copy() as? SCNGeometry }
        }
        if let discovery {
            glazeFlower(model, accent: RenderBridge.linearSIMD3(hex: discovery))
        } else {
            tint(model, hex: tintHex, amount: 0.08)
        }
        model.simdPosition = SIMD3<Float>(0, -lift, 0)
        let halo = SCNNode()
        halo.addChildNode(model)
        return halo
    }

    /// Paint in the grounded, 2.1-unit flower's coordinates. The USDZ carries a scale and
    /// translation under its root, while the compact mesh is already in these coordinates.
    private static func glazeFlower(_ model: SCNNode, accent: SIMD3<Float>) {
        let toFlower = model.simdWorldTransform.inverse
        let dye = NSValue(scnVector3: RenderBridge.scnVec3(accent.x, accent.y, accent.z))
        model.enumerateHierarchy { child, _ in
            guard let geometry = child.geometry else { return }
            let local = NSValue(scnMatrix4: SCNMatrix4(toFlower * child.simdWorldTransform))
            geometry.materials = geometry.materials.map { original in
                let material = original.copy() as! SCNMaterial
                material.shaderModifiers = [.geometry: flowerGeometry, .surface: flowerSurface]
                material.setValue(local, forKey: "toFlower")
                material.setValue(dye, forKey: "flowerAccent")
                return material
            }
        }
    }

    private static let flowerGeometry = """
    #pragma arguments
    float4x4 toFlower;
    #pragma varyings
    float3 flowerPos;
    #pragma body
    out.flowerPos = (toFlower * _geometry.position).xyz;
    """

    // Same pearl petals, city tips and gold centre as flowerGlaze in spriteLook.ts.
    private static let flowerSurface = """
    #pragma arguments
    float3 flowerAccent;
    #pragma body
    float3 p = in.flowerPos;
    float r2 = dot(p.xz, p.xz);
    float3 dye = flowerAccent * flowerAccent;
    float3 gold = float3(1.00, 0.52, 0.065);
    float band = 1.0 - smoothstep(0.012, 0.034, abs(p.y - 0.113));
    float3 base = mix(float3(0.024, 0.04, 0.11) + dye * 0.21, gold, band);
    float3 petals = mix(float3(1.03, 1.00, 0.95), dye * 1.18, smoothstep(0.21, 0.87, r2));
    float heart = 1.0 - smoothstep(0.046, 0.088, r2);
    float3 flower = mix(base, mix(petals, gold * 1.25, heart), smoothstep(0.185, 0.27, p.y));
    float3 enamel = flower * (0.26 + _surface.diffuse.g);
    _surface.diffuse.rgb = enamel;
    _surface.emission.rgb = enamel * 0.28;
    """
}
