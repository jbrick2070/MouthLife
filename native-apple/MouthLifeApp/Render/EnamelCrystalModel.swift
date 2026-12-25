import Foundation
import ImageIO
import Metal
import MetalKit
import MouthLifeCore
import SceneKit
import simd

/// The opening's crystal: the VR edition's cluster of enamel rods, the atoms that build it running round on faint
/// rings, a soft glow behind it and the dying star that made them, painted dim. Web twin: models/introCrystal.ts.
/// Render thread only after it is built.
public final class IntroCrystal {
    let crystalNode = SCNNode()
    let orbitNode = SCNNode()
    /// The painted star and the glow: they face the camera and stay behind everything.
    let backdropNode = SCNNode()

    private let atomNodes: [SCNNode]
    private let ringNodes: [SCNNode]
    private let glowMaterial = SCNMaterial()
    private let seats: [SIMD3<Float>]
    private var radii = EnamelCrystalShape.ringRadii
    private var locked: Float = 0
    private var arrived: Float = 0
    private var beat = 0

    private static let elementHex: [EnamelCrystalShape.Element: UInt32] = [
        .calcium: 0xFDE68A, .phosphate: 0xC084FC, .oxygen: 0x38BDF8, .fluoride: 0x2DD4BF,
    ]
    private static let glowHex: [UInt32] = [0x3B82F6, 0x3B82F6, 0x14B8A6]
    private static let glowStrength: [CGFloat] = [0.24, 0.18, 0.26]

    init() {
        let shape = EnamelCrystalShape.crystal()
        seats = shape.seats.map { SIMD3<Float>($0) }
        let rods = IntroArt.geometry(shape.mesh)
        rods.materials = [IntroArt.gemMaterial()]
        crystalNode.name = "IntroEnamelCrystal"
        crystalNode.geometry = rods

        let spot = IntroArt.spot
        var balls: [EnamelCrystalShape.Element: SCNGeometry] = [:]
        var halos: [EnamelCrystalShape.Element: SCNGeometry] = [:]
        for (element, hex) in Self.elementHex {
            let ball = SCNSphere(radius: CGFloat(EnamelCrystalShape.atomRadius))
            ball.segmentCount = 28
            ball.materials = [IntroArt.ballMaterial(hex: hex)]
            balls[element] = ball
            let halo = SCNPlane(width: CGFloat(EnamelCrystalShape.atomRadius * 5), height: CGFloat(EnamelCrystalShape.atomRadius * 5))
            halo.materials = [IntroArt.lightMaterial(spot, hex: hex, strength: 0.2)]
            halos[element] = halo
        }
        atomNodes = EnamelCrystalShape.atoms.map { atom in
            let node = SCNNode(geometry: balls[atom.element])
            let halo = SCNNode(geometry: halos[atom.element])
            halo.constraints = [SCNBillboardConstraint()]
            halo.renderingOrder = 6
            node.addChildNode(halo)
            return node
        }

        // Each ring is drawn once at its gathering radius and scaled from there.
        ringNodes = EnamelCrystalShape.ringRadii.enumerated().map { ring, radius in
            let node = SCNNode(geometry: IntroArt.track(ring: ring, radius: radius))
            node.renderingOrder = 5
            return node
        }
        ringNodes.forEach(orbitNode.addChildNode)
        atomNodes.forEach(orbitNode.addChildNode)

        let face = SCNBillboardConstraint()
        if let picture = IntroArt.picture("dying_star", in: "AppleModels/intro") {
            let plane = SCNPlane(width: 17, height: 17)
            let material = IntroArt.lightMaterial(picture, hex: 0xFFFFFF, strength: 0.48)
            material.blendMode = .alpha
            plane.materials = [material]
            let star = SCNNode(geometry: plane)
            star.simdPosition = SIMD3<Float>(0, 1.4, -7)
            star.constraints = [face]
            star.renderingOrder = -20
            backdropNode.addChildNode(star)
        }
        let plane = SCNPlane(width: 11, height: 11)
        glowMaterial.lightingModel = .constant
        glowMaterial.diffuse.contents = spot
        glowMaterial.multiply.contents = RenderBridge.color(hex: Self.glowHex[0])
        glowMaterial.transparency = Self.glowStrength[0]
        glowMaterial.blendMode = .add
        glowMaterial.writesToDepthBuffer = false
        plane.materials = [glowMaterial]
        let glow = SCNNode(geometry: plane)
        glow.simdPosition = SIMD3<Float>(0, 0.3, -2)
        glow.constraints = [face]
        glow.renderingOrder = -10
        backdropNode.addChildNode(glow)

        update(dt: 0, clock: 0, still: true)
        arrived = 0
    }

    /// The story's part: 0 the atoms gather, 1 the crystal over the hardness samples, 2 and 3 fluoride locks on.
    func setBeat(_ next: Int) {
        let clamped = min(2, max(0, next))
        guard clamped != beat else { return }
        beat = clamped
        orbitNode.isHidden = beat == 1
        glowMaterial.multiply.contents = RenderBridge.color(hex: Self.glowHex[beat])
        glowMaterial.transparency = Self.glowStrength[beat]
    }

    /// The atoms gather again the next time the story opens.
    func restart() { arrived = 0 }

    /// `still` (Reduce Motion) places everything at once and holds it.
    func update(dt: Float, clock: Float, still: Bool) {
        let t = still ? 0 : clock
        let step: Float = still ? 1 : min(1, dt * 2.5)
        arrived = still ? 1 : min(1, arrived + dt / 1.6)
        for ring in 0..<radii.count {
            let wanted = beat == 2 ? EnamelCrystalShape.fluorideRingRadii[ring] : EnamelCrystalShape.ringRadii[ring]
            radii[ring] += (wanted - radii[ring]) * Double(step)
            ringNodes[ring].simdScale = SIMD3<Float>(repeating: Float(radii[ring] / EnamelCrystalShape.ringRadii[ring]))
        }
        locked += ((beat == 2 ? 1 : 0) - locked) * step
        crystalNode.simdEulerAngles = SIMD3<Float>(0, t * 0.3, sin(t * 0.6) * 0.05)
        // over the line-up the crystal is a little smaller and floats higher, a clear gap over the tooth
        crystalNode.simdPosition.y += ((beat == 1 ? 1.75 : 0) - crystalNode.simdPosition.y) * step
        backdropNode.simdPosition.y = crystalNode.simdPosition.y // the star stays behind the crystal, out of the gap
        crystalNode.simdScale += (SIMD3<Float>(repeating: beat == 1 ? 0.85 : 1) - crystalNode.simdScale) * step

        var fluoride = 0
        for i in 0..<atomNodes.count {
            let atom = EnamelCrystalShape.atoms[i]
            let speed = EnamelCrystalShape.orbits[atom.ring].speed
            let angle = Double(atom.slot) / Double(EnamelCrystalShape.slotsPerRing) * 2 * .pi
                + Double(atom.ring) * 0.33 + Double(t) * speed * 0.7
            var at = SIMD3<Float>(EnamelCrystalShape.orbitPoint(ring: atom.ring, angle: angle, radius: radii[atom.ring]))
            if atom.element == .fluoride {
                let seat = crystalNode.simdOrientation.act(seats[fluoride])
                at += (seat - at) * locked
                fluoride += 1
            }
            atomNodes[i].simdPosition = at
            atomNodes[i].simdScale = SIMD3<Float>(repeating: max(0.001, arrived))
        }
    }
}

/// The paints and pictures of the opening: the gem, the glossy atoms, soft lights and the hardness samples.
enum IntroArt {
    /// A soft round light: full in the middle, nothing at the rim.
    static let spot: CGImage? = {
        let px = 64
        var bytes = [UInt8](repeating: 0, count: px * px * 4)
        for y in 0..<px {
            for x in 0..<px {
                let r = hypot(Double(x) + 0.5 - Double(px) / 2, Double(y) + 0.5 - Double(px) / 2) / (Double(px) / 2)
                let a = max(0, 1 - r)
                let v = UInt8((a * a * 255).rounded())
                for c in 0..<4 { bytes[(y * px + x) * 4 + c] = v }
            }
        }
        guard let data = CGDataProvider(data: Data(bytes) as CFData), let space = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
        return CGImage(width: px, height: px, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: px * 4, space: space,
                       bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue), provider: data,
                       decode: nil, shouldInterpolate: true, intent: .defaultIntent)
    }()

    static func picture(_ name: String, in folder: String) -> CGImage? {
        guard let url = Bundle.main.url(forResource: name, withExtension: "webp", subdirectory: folder),
              let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
        else {
            crumb("pictures: no readable \(name); the plain look is used")
            return nil
        }
        return image
    }

    static func lightMaterial(_ image: CGImage?, hex: UInt32, strength: CGFloat) -> SCNMaterial {
        let m = SCNMaterial()
        m.lightingModel = .constant
        m.diffuse.contents = image
        m.diffuse.mipFilter = .linear
        m.multiply.contents = RenderBridge.color(hex: hex)
        m.transparency = strength
        m.blendMode = .add
        m.writesToDepthBuffer = false
        return m
    }

    /// A crystal or diamond mesh as SceneKit geometry, its linear colours left as they are.
    static func geometry(_ mesh: EnamelCrystalShape.Mesh) -> SCNGeometry {
        let indices = (0..<UInt32(mesh.vertexCount)).map { $0 }
        return ProceduralMeshBuilder.makeSCNGeometry(
            positions: mesh.positions, normals: mesh.normals, uvs: mesh.uvs, colors: mesh.colors, indices: indices
        )
    }

    private static let geometryModifier = """
    #pragma varyings
    float4 gemTint;
    float2 gemUv;
    #pragma body
    out.gemTint = _geometry.color;
    out.gemUv = _geometry.texcoords[0];
    _geometry.color = float4(1.0);
    """

    private static func painted(_ surface: String) -> SCNMaterial {
        let m = SCNMaterial()
        m.lightingModel = .constant
        m.diffuse.contents = PlatformColor.black
        m.shaderModifiers = [.geometry: geometryModifier, .surface: surface]
        return m
    }

    private static func texture(_ bytes: [UInt8], _ px: Int) -> MTLTexture? {
        guard let device = MTLCreateSystemDefaultDevice() else { return nil }
        let what = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm_srgb, width: px, height: px, mipmapped: false)
        let texture = device.makeTexture(descriptor: what)
        texture?.replace(region: MTLRegionMake2D(0, 0, px, px), mipmapLevel: 0, withBytes: bytes, bytesPerRow: px * 4)
        return texture
    }

    /// The VR gem's matcap and veils; the matcap's alpha is the highlight, added as there.
    static func gemMaterial() -> SCNMaterial {
        let m = painted("""
        #pragma arguments
        texture2d<float> gemMatcap;
        texture2d<float> gemVeils;
        #pragma body
        constexpr sampler clamped(filter::linear, address::clamp_to_edge);
        constexpr sampler veiled(filter::linear, address::repeat);
        float3 n = normalize(_surface.normal);
        float3 v = normalize(-_surface.position);
        float3 across = normalize(float3(v.z, 0.0, -v.x));
        float3 upward = cross(v, across);
        float4 cap = gemMatcap.sample(clamped, float2(dot(across, n), dot(upward, n)) * 0.495 + 0.5);
        float3 col = in.gemTint.rgb * gemVeils.sample(veiled, in.gemUv).rgb * cap.rgb + float3(0.7, 0.85, 1.0) * cap.a;
        _surface.diffuse = float4(0.0, 0.0, 0.0, 1.0);
        _surface.emission = float4(min(col, float3(0.9)), 1.0);
        """)
        if let cap = texture(EnamelCrystalShape.matcapPixels(), EnamelCrystalShape.matcapSize),
           let veils = texture(EnamelCrystalShape.veilPixels(), EnamelCrystalShape.veilSize) {
            m.setValue(SCNMaterialProperty(contents: cap), forKey: "gemMatcap")
            m.setValue(SCNMaterialProperty(contents: veils), forKey: "gemVeils")
        }
        return m
    }

    /// A glossy ball: two lights, a soft edge glow and one highlight that stays under white.
    static func ballMaterial(hex: UInt32) -> SCNMaterial {
        let m = painted("""
        #pragma arguments
        float3 ballTint;
        #pragma body
        float3 n = normalize(_surface.normal);
        float3 v = normalize(-_surface.position);
        float3 key = normalize(float3(0.45, 0.75, 0.5));
        float3 back = normalize(float3(-0.7, -0.15, -0.3));
        float facing = clamp(dot(n, v), 0.0, 1.0);
        float3 col = ballTint * (0.16 + 0.74 * max(dot(n, key), 0.0) + 0.22 * max(dot(n, back), 0.0));
        col += ballTint * pow(1.0 - facing, 2.4) * 0.6;
        col += float3(0.5) * pow(max(dot(n, normalize(key + v)), 0.0), 60.0);
        _surface.diffuse = float4(0.0, 0.0, 0.0, 1.0);
        _surface.emission = float4(min(col, float3(0.9)), 1.0);
        """)
        let tint = SIMD3<Float>(EnamelCrystalShape.linear(hex))
        m.setValue(NSValue(scnVector3: RenderBridge.scnVec3(tint)), forKey: "ballTint")
        return m
    }

    private static func track(_ points: [SIMD3<Double>]) -> SCNGeometry {
        let vertices = points.map { RenderBridge.scnVec3(SIMD3<Float>($0)) }
        let indices = (0..<points.count).flatMap { [UInt16($0), UInt16(($0 + 1) % points.count)] }
        return SCNGeometry(sources: [SCNGeometrySource(vertices: vertices)],
                           elements: [SCNGeometryElement(indices: indices, primitiveType: .line)])
    }

    static func track(ring: Int, radius: Double) -> SCNGeometry {
        let g = track((0..<96).map { EnamelCrystalShape.orbitPoint(ring: ring, angle: Double($0) / 96 * 2 * .pi, radius: radius) })
        let m = SCNMaterial()
        m.lightingModel = .constant
        m.diffuse.contents = RenderBridge.color(hex: 0x6F93D0)
        m.transparency = 0.34
        m.writesToDepthBuffer = false
        g.materials = [m]
        return g
    }

    // MARK: Home

    /// The night behind Home and the opening: the web page's soft blue glow round the middle (main.css), a shade
    /// dimmer here so the screen is not brighter than before, with a little noise in it so the slow blend shows no bands.
    static let nightSky: CGImage? = {
        let width = 256, height = 512
        let stops: [(at: Double, rgb: SIMD3<Double>)] = [
            (0, SIMD3(19, 42, 57)), (0.68, SIMD3(5, 18, 30)), (1, SIMD3(3, 12, 23)),
        ]
        var bytes = [UInt8](repeating: 255, count: width * height * 4)
        for y in 0..<height {
            for x in 0..<width {
                let dx = (Double(x) + 0.5) / Double(width) - 0.5, dy = (Double(y) + 0.5) / Double(height) - 0.43
                // CSS's ellipse to the farthest corner
                let r = min(1, ((dx / 0.5) * (dx / 0.5) + (dy / 0.57) * (dy / 0.57)).squareRoot() / 2.0.squareRoot())
                let i = r < stops[1].at ? 0 : 1
                let share = (r - stops[i].at) / (stops[i + 1].at - stops[i].at)
                let rgb = stops[i].rgb + (stops[i + 1].rgb - stops[i].rgb) * share
                let dither = Double((x &* 73 &+ y &* 151 &+ (x &* y)) % 16) / 16
                for c in 0..<3 { bytes[(y * width + x) * 4 + c] = UInt8(min(255, rgb[c] + dither)) }
            }
        }
        guard let data = CGDataProvider(data: Data(bytes) as CFData), let space = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
        return CGImage(width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: width * 4, space: space,
                       bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue), provider: data,
                       decode: nil, shouldInterpolate: true, intent: .defaultIntent)
    }()

    /// A city's pin: a drop of its colour standing on its point (+y up), in a pool of its light.
    static func pin(_ hex: UInt32) -> [SCNNode] {
        let drop = SCNNode(geometry: dropGeometry())
        drop.geometry?.materials = [dropMaterial(hex: hex)]
        let plane = SCNPlane(width: 3, height: 3)
        plane.materials = [lightMaterial(spot, hex: hex, strength: 0.7)]
        plane.firstMaterial?.isDoubleSided = true
        let pool = SCNNode(geometry: plane)
        pool.simdEulerAngles.x = -.pi / 2
        pool.simdPosition.y = -0.14
        drop.simdScale = SIMD3<Float>(repeating: 1.2)
        return [drop, pool]
    }

    private static func dropGeometry() -> SCNGeometry {
        let profile: [SIMD2<Float>] = [
            SIMD2(0, -0.62), SIMD2(0.13, -0.38), SIMD2(0.31, -0.08), SIMD2(0.45, 0.2),
            SIMD2(0.49, 0.42), SIMD2(0.43, 0.66), SIMD2(0.27, 0.83), SIMD2(0, 0.9),
        ]
        let around = 18
        var positions: [Float] = [], normals: [Float] = [], indices: [UInt32] = []
        for step in 0...around {
            let a = Float(step) / Float(around) * 2 * .pi
            for (i, p) in profile.enumerated() {
                let along = profile[min(profile.count - 1, i + 1)] - profile[max(0, i - 1)]
                let n = simd_normalize(SIMD2(along.y, -along.x))
                positions += [cos(a) * p.x, p.y, sin(a) * p.x]
                normals += [cos(a) * n.x, n.y, sin(a) * n.x]
            }
        }
        let rows = UInt32(profile.count)
        for step in 0..<UInt32(around) {
            for i in 0..<(rows - 1) {
                let a = step * rows + i, b = a + rows
                indices += [a, a + 1, b, b, a + 1, b + 1]
            }
        }
        let count = positions.count / 3
        return ProceduralMeshBuilder.makeSCNGeometry(
            positions: positions, normals: normals, uvs: [Float](repeating: 0, count: count * 2),
            colors: [Float](repeating: 1, count: count * 4), indices: indices
        )
    }

    /// Its own colour, brighter at the rim, with one small glint.
    private static func dropMaterial(hex: UInt32) -> SCNMaterial {
        let m = painted("""
        #pragma arguments
        float3 ballTint;
        #pragma body
        float3 n = normalize(_surface.normal);
        float3 v = normalize(-_surface.position);
        float facing = clamp(dot(n, v), 0.0, 1.0);
        float glint = pow(max(dot(n, normalize(v + float3(0.35, 0.7, 0.3))), 0.0), 30.0);
        float3 col = ballTint * (0.62 + 0.42 * facing) + ballTint * pow(1.0 - facing, 2.0) * 0.6 + float3(0.4) * glint;
        _surface.diffuse = float4(0.0, 0.0, 0.0, 1.0);
        _surface.emission = float4(min(col, float3(0.92)), 1.0);
        """)
        m.setValue(NSValue(scnVector3: RenderBridge.scnVec3(SIMD3<Float>(EnamelCrystalShape.linear(hex)))), forKey: "ballTint")
        return m
    }

    // MARK: Hardness samples

    /// Half of each sample's height, in scene units.
    static let sampleHalf: Float = 0.82

    /// Gives the line-up its real samples (gold, iron, a tooth, quartz, a cut diamond) in place of the simple
    /// shapes; a sample whose file is missing keeps its shape.
    static func dress(_ specimens: [SCNNode]) {
        guard specimens.count == 5 else { return }
        let looks: [(file: String?, tint: UInt32, metal: Float, clear: Float)] = [
            ("sample_gold", 0xFFFFFF, 1, 0), ("sample_iron", 0xFFFFFF, 0.7, 0), (nil, 0xF1EBDC, 0.12, 0),
            ("sample_quartz", 0xFFFFFF, 0.2, 0.55), (nil, 0xFFFFFF, 0.3, 1),
        ]
        for (i, look) in looks.enumerated() {
            var paint: CGImage?
            var shape: EnamelCrystalShape.Mesh?
            if let file = look.file {
                guard let mesh = sampleMesh(file, "AppleModels/samples"), let image = picture(file, in: "AppleModels/samples") else { continue }
                (shape, paint) = (mesh, image)
            } else if i == 2 {
                guard let mesh = sampleMesh("molar", "AppleModels/teeth") else { continue }
                shape = mesh
            } else {
                shape = EnamelCrystalShape.cutDiamond(radius: 1)
            }
            guard let shape else { continue }
            let g = geometry(sized(shape))
            g.materials = [sampleMaterial(paint, tint: look.tint, metal: look.metal, clear: look.clear)]
            specimens[i].childNodes.forEach { $0.removeFromParentNode() }
            specimens[i].geometry = g
        }
    }

    private static func sampleMesh(_ name: String, _ folder: String) -> EnamelCrystalShape.Mesh? {
        guard let url = Bundle.main.url(forResource: name, withExtension: "mlp", subdirectory: folder),
              let file = try? ModelFile.decodeMesh(Data(contentsOf: url, options: .mappedIfSafe))
        else {
            crumb("opening: no readable \(name); the simple shape is used")
            return nil
        }
        // the file's triangles share corners; unrolled, they go the same way as the diamond's
        var mesh = EnamelCrystalShape.Mesh()
        for index in file.indices {
            let i = Int(index)
            mesh.positions += file.positions[(i * 3)..<(i * 3 + 3)]
            mesh.normals += file.normals[(i * 3)..<(i * 3 + 3)]
            mesh.uvs += file.uvs.map { Array($0[(i * 2)..<(i * 2 + 2)]) } ?? [0, 0]
            mesh.colors += file.colors[(i * 3)..<(i * 3 + 3)]
            mesh.colors.append(1)
        }
        return mesh
    }

    /// Centres a shape and makes it `sampleHalf * 2` tall (a wide one, a little less).
    private static func sized(_ mesh: EnamelCrystalShape.Mesh) -> EnamelCrystalShape.Mesh {
        var lo = SIMD3<Float>(repeating: .greatestFiniteMagnitude), hi = -lo
        for i in stride(from: 0, to: mesh.positions.count, by: 3) {
            let p = SIMD3(mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2])
            lo = simd_min(lo, p)
            hi = simd_max(hi, p)
        }
        let size = hi - lo, middle = (hi + lo) / 2
        let k = sampleHalf * 2 / max(size.y, size.x * 1.1, size.z * 1.1)
        var out = mesh
        for i in out.positions.indices { out.positions[i] = (out.positions[i] - middle[i % 3]) * k }
        return out
    }

    private static func sampleMaterial(_ paint: CGImage?, tint: UInt32, metal: Float, clear: Float) -> SCNMaterial {
        let m = painted("""
        #pragma arguments
        texture2d<float> samplePaint;
        float4 sampleTint;
        float3 sampleKind;
        #pragma body
        constexpr sampler linear(filter::linear, mip_filter::linear, address::clamp_to_edge);
        float3 n = normalize(_surface.normal);
        float3 v = normalize(-_surface.position);
        float3 key = normalize(float3(0.42, 0.85, 0.38));
        float3 paint = in.gemTint.rgb * sampleTint.rgb;
        if (sampleTint.w > 0.5) { paint *= samplePaint.sample(linear, in.gemUv).rgb; }
        float metal = sampleKind.x;
        float facing = clamp(dot(n, v), 0.0, 1.0);
        float3 r = reflect(-v, n);
        // What a shiny thing mirrors here: a soft bright sky above, a dim floor below and a lamp at each side.
        float sky = smoothstep(-0.3, 0.9, r.y) + 0.8 * pow(max(dot(r, normalize(float3(-0.8, 0.2, 0.55))), 0.0), 10.0)
            + 0.5 * pow(max(dot(r, normalize(float3(0.85, -0.1, 0.4))), 0.0), 14.0);
        float lit = 0.3 + 0.7 * max(dot(n, key), 0.0) + 0.2 * max(-n.x, 0.0);
        float3 col = paint * mix(lit, 0.22 + 0.45 * lit + 0.85 * sky, metal);
        col += mix(float3(0.5), paint * 1.3, metal) * pow(max(dot(n, normalize(key + v)), 0.0), mix(40.0, 70.0, metal));
        col += float3(0.25, 0.4, 0.55) * pow(1.0 - facing, 3.0);
        if (sampleKind.y > 0.0) {
            float flash = pow(0.5 + 0.5 * sin(dot(r, float3(5.1, 7.3, 3.7))), 3.0);
            col += sampleKind.y * (paint * sky * 0.35 + (0.5 + 0.5 * cos(6.2831 * (r.x + float3(0.0, 0.33, 0.67)))) * flash * 0.32);
        }
        _surface.diffuse = float4(0.0, 0.0, 0.0, 1.0);
        _surface.emission = float4(min(col, float3(0.92)), 1.0);
        """)
        let colour = SIMD3<Float>(EnamelCrystalShape.linear(tint))
        var texture: MTLTexture?
        if let paint, let device = MTLCreateSystemDefaultDevice() {
            texture = try? MTKTextureLoader(device: device).newTexture(cgImage: paint, options: [.SRGB: true, .generateMipmaps: true])
        }
        // the tooth and the cut diamond have no picture, and a declared texture is never left unset
        if let film = texture ?? Self.texture([255, 255, 255, 255], 1) {
            m.setValue(SCNMaterialProperty(contents: film), forKey: "samplePaint")
        }
        m.setValue(NSValue(scnVector4: RenderBridge.scnVec4(colour.x, colour.y, colour.z, texture == nil ? 0 : 1)), forKey: "sampleTint")
        m.setValue(NSValue(scnVector3: RenderBridge.scnVec3(SIMD3<Float>(metal, clear, 0))), forKey: "sampleKind")
        return m
    }
}
