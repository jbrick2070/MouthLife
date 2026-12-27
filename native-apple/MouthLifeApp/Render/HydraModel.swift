import Foundation
import MouthLifeCore
import SceneKit

/// HYDRA-1 as a 3D model (docs/apple-models-plan.md): a Meshy model, cut to 16,000 triangles in
/// Blender (see docs/licenses/apple-models.md), takes the place of the ship's built-up hull, pods, spools, brush and rings. The parts that
/// show game state stay as they were: the Surge Core's pulse, the sweep fan and the floss beam.
/// Without the file, or in a test build with `--hydra=old`, the ship is built the old way.
enum HydraModel {
    /// Test builds only (`--hydra=old`): keep the built-up ship, to compare. Read straight from the
    /// launch arguments, since the stage's ship is built before the coordinator reads its switches.
    static let testUseOld = AppDiagnostics.isTestBuild && ProcessInfo.processInfo.arguments.contains("--hydra=old")

    /// A rim light so the dark hull stands out on yellow plaque and on white enamel alike: cool cyan,
    /// or warm amber-white on Orbit Aurora's mint floor, where cyan on cyan blends in (`hydraRimTint`).
    /// The purple rinse tank glows a little of its own colour, so it reads at 1x (Fable, 2026-12-18).
    private static let rimModifier = """
    #pragma arguments
    float3 hydraRimTint;
    #pragma body
    // Lifts the deep body blue a little (darks more than lights), so its panel detail reads on the stage.
    _surface.diffuse.rgb = pow(max(_surface.diffuse.rgb, float3(0.0)), float3(0.82));
    float hydraRim = pow(1.0 - saturate(dot(_surface.normal, _surface.view)), 2.6);
    _surface.emission.rgb += hydraRimTint * hydraRim * 0.75;
    float3 paint = _surface.diffuse.rgb;
    float hydraTank = saturate((min(paint.r, paint.b) - paint.g) * 3.0);
    _surface.emission.rgb += paint * hydraTank * 0.45;
    """

    static let coolRim = SIMD3<Float>(0.30, 0.82, 1.0)
    static let warmRim = SIMD3<Float>(1.0, 0.80, 0.52)

    /// Where the model sits in the ship's own space (+X forward, +Y up): the old ship's footprint.
    static let length: Float = 2.15
    static let centreX: Float = 0.16
    static let bottomY: Float = -0.62

    private static let template: SCNNode? = {
        guard let url = Bundle.main.url(forResource: "hydra1", withExtension: "usdz", subdirectory: "AppleModels"),
              let scene = try? SCNScene(url: url, options: [.checkConsistency: false]) else { return nil }
        let model = SCNNode()
        for child in scene.rootNode.childNodes { model.addChildNode(child) }
        model.enumerateHierarchy { node, _ in
            node.castsShadow = true
            for material in node.geometry?.materials ?? [] { gloss(material) }
        }
        // The USDZ comes out of Blender with the brush toward -X and its foot at y 0; the ship faces +X.
        let turned = SCNNode()
        turned.addChildNode(model)
        model.simdEulerAngles = SIMD3<Float>(0, .pi, 0)
        let (lo, hi) = turned.boundingBox
        let size = SIMD3<Float>(Float(hi.x - lo.x), Float(hi.y - lo.y), Float(hi.z - lo.z))
        guard size.x > 0.0001 else { return nil }
        let scale = length / size.x
        let holder = SCNNode()
        holder.name = "hydra_model"
        holder.addChildNode(turned)
        turned.simdScale = SIMD3<Float>(repeating: scale)
        turned.simdPosition = SIMD3<Float>(
            centreX - Float(lo.x + hi.x) * 0.5 * scale,
            bottomY - Float(lo.y) * scale,
            -Float(lo.z + hi.z) * 0.5 * scale
        )
        return holder
    }()

    /// The baked colour is the whole look; SceneKit's own light adds the gloss.
    private static func gloss(_ material: SCNMaterial) {
        if material.diffuse.contents == nil || material.diffuse.contents is NSNumber,
           let baked = material.emission.contents, !(baked is NSNumber) {
            material.diffuse.contents = baked
        }
        // A little of the baked colour glows to keep it out of the stage's shade; more than this flattens
        // the shading into one blue shape (owner, 2026-12-17: "not just a blue blob").
        material.emission.contents = material.diffuse.contents
        material.emission.intensity = 0.24
        // The baked normal map carries the raw model's panel lines, vents and bolts.
        if material.normal.contents != nil { material.normal.intensity = 1.25 }
        material.lightingModel = .physicallyBased
        material.roughness.contents = NSNumber(value: 0.16)
        material.metalness.contents = NSNumber(value: 0.04)
        material.isDoubleSided = false
        // A car-paint clear coat: sharp highlights over the colour.
        material.clearCoat.contents = NSNumber(value: 0.85)
        material.clearCoatRoughness.contents = NSNumber(value: 0.06)
        material.shaderModifiers = [.surface: rimModifier]
        material.setValue(NSValue(scnVector3: SCNVector3(coolRim.x, coolRim.y, coolRim.z)), forKey: "hydraRimTint")
    }

    /// The stage's look on this ship: Orbit Aurora gets the warm rim and a darker shadow (Fable,
    /// 2026-12-18); every other stage the cool rim. Each dressed ship has its own materials, so the
    /// stage's choice never reaches the ending's ship.
    static func setStageLook(aurora: Bool, on rig: HydraProbeRig) {
        let tint = aurora ? warmRim : coolRim
        let value = NSValue(scnVector3: SCNVector3(tint.x, tint.y, tint.z))
        rig.hullNode.childNode(withName: "hydra_model", recursively: false)?.enumerateHierarchy { node, _ in
            for material in node.geometry?.materials ?? [] { material.setValue(value, forKey: "hydraRimTint") }
        }
        if let shadow = rig.hullNode.childNode(withName: groundShadowName, recursively: false) {
            shadow.geometry?.firstMaterial?.diffuse.contents = aurora ? darkShadowPicture : shadowPicture
        }
    }

    /// Puts the model on `rig` in place of the built-up shapes; leaves the rig as it was if the file is missing.
    static func dress(_ rig: HydraProbeRig) {
        guard !testUseOld, let model = template?.clone() else { return }
        for part in rig.hullNode.childNodes { part.removeFromParentNode() }
        for part in [rig.outerEmitterRingNode, rig.innerEmitterRingNode, rig.bristleGroupNode] {
            part.enumerateHierarchy { node, _ in node.geometry = nil }
        }
        model.enumerateHierarchy { node, _ in
            guard let geometry = node.geometry?.copy() as? SCNGeometry else { return }
            // its own materials (the clone shares the template's), so one ship's stage look stays its own
            geometry.materials = geometry.materials.map { original in
                let material = original.copy() as? SCNMaterial ?? original
                // set again: a copy may not carry the shader's argument over
                material.setValue(NSValue(scnVector3: SCNVector3(coolRim.x, coolRim.y, coolRim.z)), forKey: "hydraRimTint")
                return material
            }
            node.geometry = geometry
            node.renderingOrder = 41
        }
        rig.hullNode.addChildNode(model)
        rig.hullNode.addChildNode(groundShadow())
    }

    /// The shadow's node name; it starts hidden, and the stage shows it.
    static let groundShadowName = "hydra_ground_shadow"

    /// A soft dark oval under the ship, so it sits on the tooth instead of floating over it.
    private static func groundShadow() -> SCNNode {
        let plane = SCNPlane(width: CGFloat(length * 1.15), height: CGFloat(length * 0.86))
        let material = SCNMaterial()
        material.lightingModel = .constant
        material.diffuse.contents = shadowPicture
        material.writesToDepthBuffer = false
        material.readsFromDepthBuffer = false
        material.blendMode = .multiply
        plane.materials = [material]
        let node = SCNNode(geometry: plane)
        node.name = groundShadowName
        node.isHidden = true
        node.castsShadow = false
        node.simdEulerAngles = SIMD3<Float>(-.pi / 2, 0, 0)
        node.simdPosition = SIMD3<Float>(centreX, bottomY + 0.02, 0)
        // Drawn after the tooth and its plaque film and before the ship (see `dress`), without depth, so plaque bumps never cut it.
        node.renderingOrder = 40
        return node
    }

    private static let shadowPicture = shadowPicture(middle: (0.26, 0.28, 0.40))
    /// A little darker, for Orbit Aurora's pale mint floor.
    private static let darkShadowPicture = shadowPicture(middle: (0.17, 0.19, 0.29))

    private static func shadowPicture(middle tone: (Double, Double, Double)) -> CGImage? {
        let side = 128
        guard let context = CGContext(
            data: nil, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side * 4,
            space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue
        ) else { return nil }
        // Multiplied over the tooth: white leaves it as it is, the blue-grey middle darkens it.
        context.setFillColor(CGColor(srgbRed: 1, green: 1, blue: 1, alpha: 1))
        context.fill(CGRect(x: 0, y: 0, width: side, height: side))
        let colours = [CGColor(srgbRed: tone.0, green: tone.1, blue: tone.2, alpha: 1),
                       CGColor(srgbRed: 1, green: 1, blue: 1, alpha: 1)] as CFArray
        guard let gradient = CGGradient(colorsSpace: CGColorSpace(name: CGColorSpace.sRGB), colors: colours, locations: [0, 1]) else { return nil }
        let middle = CGPoint(x: side / 2, y: side / 2)
        context.drawRadialGradient(gradient, startCenter: middle, startRadius: 0, endCenter: middle, endRadius: CGFloat(side) / 2, options: [])
        return context.makeImage()
    }
}

/// The same faceted HYDRA-II rails as the flat web game. One geometry for both wings and a second
/// for the exhaust. They share the base ship's local axes and add no physics bodies or shadow passes.
final class HydraFoils {
    private struct Rail: Decodable, Sendable {
        let finish: String
        let stations: [[Float]]
        init(from decoder: Decoder) throws {
            var list = try decoder.unkeyedContainer()
            finish = try list.decode(String.self)
            stations = try list.decode([[Float]].self)
        }
    }
    private struct Kit: Decodable, Sendable {
        let finishes: [String: [String]]
        let foils: [Rail]
        let wash: [Rail]
        let canopy: [[Float]]
        let canopyColors: [[String]]
    }

    private static let kit: Kit? = {
        guard let url = Bundle.main.url(forResource: "hydra-ii", withExtension: "json", subdirectory: "AppleModels"),
              let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(Kit.self, from: data)
    }()
    private var inlays: HydraInlays
    let wings = SCNNode()
    private let wash = SCNNode()

    init(inlays: HydraInlays = HydraInlays()) {
        self.inlays = inlays
        wings.name = "hydra_ii"
        wings.isHidden = true
        guard let kit = Self.kit else { return }
        wings.geometry = Self.geometry(kit.foils, kit, inlays: inlays)
        wash.geometry = Self.geometry(kit.wash, kit)
        wash.geometry?.firstMaterial?.writesToDepthBuffer = false
        wash.simdPosition.x = -0.93
        wash.isHidden = true
        for node in [wings, wash] {
            node.castsShadow = false
            node.renderingOrder = 42
        }
        wings.addChildNode(wash)
    }

    // Only at mount or a first clear, under the stage lock. The jets never change.
    func apply(_ marks: HydraInlays) {
        guard marks != inlays, let kit = Self.kit else { return }
        inlays = marks
        wings.geometry = Self.geometry(kit.foils, kit, inlays: marks)
    }

    func drive(speed: Double, zip: Bool, charged: Bool, still: Bool) {
        guard !wings.isHidden else { return }
        let throttle = Float(zip || charged ? 1 : min(1, abs(speed) / 9.2))
        wash.isHidden = still || throttle < 0.08
        if !wash.isHidden {
            wash.simdScale.x = (charged ? 1.35 : 0.88) * throttle
            wash.opacity = CGFloat(0.35 + 0.6 * throttle)
        }
    }

    private static func paint(_ finish: String, sign: Float, inlays: HydraInlays) -> String {
        // Port is -Z. Keep the marks on the same physical wing through a turn.
        if sign < 0 && inlays.reef {
            return finish == "iris" ? "lagoon" : finish == "pearl" ? "foam" : finish
        }
        if sign > 0 && inlays.baltimore {
            return finish == "iris" ? "amber" : finish == "pearl" ? "sun" : finish
        }
        return finish
    }

    private static func geometry(_ rails: [Rail], _ kit: Kit, inlays: HydraInlays = HydraInlays()) -> SCNGeometry {
        let profile: [(Float, Float)] = [(-0.6,1),(0.6,1),(1,0.55),(1,-0.55),(0.6,-1),(-0.6,-1),(-1,-0.55),(-1,0.55)]
        var points: [SCNVector3] = []
        var colors: [Float] = []
        for rail in rails {
            let stations = rail.stations
            guard stations.count >= 2, stations.allSatisfy({ $0.count == 5 }) else { continue }
            for sign: Float in [-1, 1] {
                let finish = Self.paint(rail.finish, sign: sign, inlays: inlays)
                guard let swatch = kit.finishes[finish], swatch.count == 5 else { continue }
                let tints = swatch.map { RenderBridge.linearSIMD3(hex: UInt32($0, radix: 16) ?? 0xffffff) }
                func emit(_ index: Int, _ side: Int, _ tint: Int) {
                    let s = stations[index], (u, v) = profile[side % 8], c = tints[tint]
                    points.append(SCNVector3(s[0], s[1] + s[3] * v, sign * (s[2] + s[4] * u)))
                    colors += [c.x, c.y, c.z, 1]
                }
                for i in 0..<8 {
                    let t = min(i, 8 - i)
                    for j in 1..<stations.count {
                        emit(j-1,i,t); emit(j-1,i+1,t); emit(j,i,t)
                        emit(j,i,t); emit(j-1,i+1,t); emit(j,i+1,t)
                    }
                    if i > 0 && i < 7 {
                        for end in [0, stations.count - 1] {
                            emit(end,0,1); emit(end,i,1); emit(end,i+1,1)
                        }
                    }
                }
            }
        }
        // Match the two creases in hydraII.ts. The jewel sits outside the live Surge Core.
        if inlays.vault, kit.canopy.count >= 2, kit.canopy.allSatisfy({ $0.count == 5 }),
           kit.canopyColors.count == 4, kit.canopyColors.allSatisfy({ $0.count == kit.canopy.count }) {
            let enamel = kit.canopyColors.map { row in
                row.map { RenderBridge.linearSIMD3(hex: UInt32($0, radix: 16) ?? 0xffffff) }
            }
            for sign: Float in [-1, 1] {
                for side: Float in [-1, 1] {
                    func emit(_ index: Int, _ edge: Int) {
                        let s = kit.canopy[index], e = Float(edge)
                        let c = enamel[side < 0 ? 1 - edge : 2 + edge][index]
                        points.append(SCNVector3(s[0], s[1] - e * s[3], sign * (s[2] + e * side * s[4])))
                        colors += [c.x, c.y, c.z, 1]
                    }
                    for i in 1..<kit.canopy.count {
                        emit(i-1,0); emit(i-1,1); emit(i,0)
                        emit(i,0); emit(i-1,1); emit(i,1)
                    }
                }
            }
        }
        let color = SCNGeometrySource(
            data: colors.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: .color, vectorCount: points.count,
            usesFloatComponents: true, componentsPerVector: 4, bytesPerComponent: 4, dataOffset: 0, dataStride: 16
        )
        let faces = SCNGeometryElement(indices: Array(0..<UInt32(points.count)), primitiveType: .triangles)
        let geometry = SCNGeometry(sources: [SCNGeometrySource(vertices: points), color], elements: [faces])
        let paint = SCNMaterial()
        paint.lightingModel = .constant
        paint.diffuse.contents = RenderBridge.color(hex: 0xffffff)
        paint.isDoubleSided = true
        geometry.materials = [paint]
        return geometry
    }
}
