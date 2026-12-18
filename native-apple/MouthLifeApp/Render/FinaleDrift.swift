import MouthLifeCore
import SceneKit

#if canImport(UIKit)
import UIKit
#else
import AppKit
#endif

/// The city's own things drifting through its ending (owner 2026-12-18, from Fable's review): maple
/// leaves over Toronto, Mardi Gras beads and doubloons over New Orleans, cherry blossom over Tokyo,
/// kente streamers over Accra. They fill the sky a wide, low city leaves empty on a tall screen, then
/// keep to the sides and behind the mountain during the climb (never across the route or a ledge),
/// and some settle on the water at the mountain's foot in a band of low mist. Orbit Aurora has no
/// drift (its meteors fill its sky); its mist is the Earth's blue glow from below.
///
/// The leaves are SceneKit particles (one draw each for the sky, the sides and the settled leaves),
/// so they cost the GPU a few hundred small quads and the frame update a handful of opacity changes.
/// The low tier has none. Under Reduce Motion nothing falls or spins: the leaves are a still scatter
/// that cross-fades with the show's cuts.
final class FinaleDrift {
    let root = SCNNode()
    private let sky: SCNNode
    private let sides: SCNNode
    private let settled: SCNNode?
    private let mist: [SCNNode]
    private let mistMaterial: SCNMaterial
    private let glow: SCNNode
    /// Holds the atlas so `prepare` uploads it before the show (the particles share the image).
    private let atlasMaterial: SCNMaterial?
    /// The ring of teeth: this city's pieces spiralling into it, the next city's drifting out of its window.
    private let ringRoot = SCNNode()
    private var ringIn: [RingPiece] = []
    private var ringOut: [RingPiece] = []
    /// When the ring's pieces start and when the last has gone; whether any were placed last frame.
    private var ringFrom = Double.infinity
    private var ringUntil = -Double.infinity
    private var ringPlaced = true
    private var ringMaterials: [SCNMaterial] = []
    private let ring: Ring
    private let reducedMotion: Bool
    private var lastFx = SIMD4<Float>(-1, -1, -1, -1)

    /// The drift's art for city `index` (a 4 x 2 atlas of 256-pixel cells), or nil (Orbit Aurora).
    static func atlas(_ index: Int) -> CGImage? {
        let names = ["toronto", "neworleans", "tokyo", "accra"]
        guard index >= 0, index < names.count,
              let url = Bundle.main.url(forResource: names[index], withExtension: "png", subdirectory: "AppleModels/drift"),
              let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else { return nil }
        return image
    }

    /// The drift for city `index`, or nil on the low tier. `mountainFoot` is where the mountain stands
    /// on the water once risen (world units), `mistTint` the mist's colour underneath (the city's sunset).
    /// Where the ring of teeth stands (world units): its middle, the tunnel's direction away from the
    /// camera, two directions across it, and the window onto the next city at the tunnel's end.
    struct Ring {
        let center: SIMD3<Float>
        let axis: SIMD3<Float>
        let across: SIMD3<Float>
        let up: SIMD3<Float>
        let window: SIMD3<Float>
    }

    /// One piece flying through the ring: `node` faces the camera, `spin` turns the picture in it.
    private struct RingPiece {
        let node: SCNNode
        let spin: SCNNode
        let start: Double
        let phase: Float
        let size: Float
    }

    /// `nextIndex`: the city the ring's window opens onto (-1: none), whose pieces drift out of it.
    init?(cityIndex index: Int, nextIndex: Int, tier: QualityTier, reducedMotion: Bool, mountainFoot: SIMD3<Float>, mistTint: SIMD3<Float>, ring: Ring) {
        guard tier != .low else { return nil }
        self.reducedMotion = reducedMotion
        self.ring = ring
        let art = FinaleDrift.atlas(index)
        atlasMaterial = art.map { image in
            let m = SCNMaterial()
            m.diffuse.contents = image
            return m
        }
        let dense: Float = tier == .ultra ? 1 : 0.7

        // the sky: the whole width over the city, in front of it and behind the sign
        sky = SCNNode()
        sides = SCNNode()
        if let art {
            // born high and falling about 13 units in a life, so few reach the water
            FinaleDrift.drift(into: sky, art, box: SIMD3(72, 16, 26), rate: 16 * dense, seed: 0, reducedMotion: reducedMotion)
            sky.simdPosition = SIMD3<Float>(0, 24, 4)
            // the climb: down both sides of the mountain and behind it, clear of the route
            let side = SCNNode()
            FinaleDrift.drift(into: side, art, box: SIMD3(16, 14, 18), rate: 5 * dense, seed: 1, reducedMotion: reducedMotion)
            side.simdPosition = SIMD3<Float>(-19, 20, 8)
            let other = SCNNode()
            FinaleDrift.drift(into: other, art, box: SIMD3(16, 14, 18), rate: 5 * dense, seed: 2, reducedMotion: reducedMotion)
            other.simdPosition = SIMD3<Float>(19, 20, 8)
            let behind = SCNNode()
            FinaleDrift.drift(into: behind, art, box: SIMD3(30, 10, 4), rate: 4 * dense, seed: 3, reducedMotion: reducedMotion)
            behind.simdPosition = SIMD3<Float>(0, 21, 1)
            sides.addChildNode(side)
            sides.addChildNode(other)
            sides.addChildNode(behind)
            settled = FinaleDrift.settledLeaves(art, around: mountainFoot)
        } else {
            settled = nil
        }

        // low mist along the foot: soft scrolling cards, cool white on top, the sunset glowing underneath
        mistMaterial = SCNMaterial()
        mistMaterial.lightingModel = .constant
        mistMaterial.isDoubleSided = true
        mistMaterial.writesToDepthBuffer = false
        mistMaterial.blendMode = .alpha
        // a plain white texture, so the shader has the card's coordinates
        mistMaterial.diffuse.contents = FinaleDrift.softDisc(tint: SIMD3<Float>(1, 1, 1), plain: true)
        mistMaterial.shaderModifiers = [.fragment: FinaleDrift.mistShader]
        mistMaterial.setValue(NSValue(scnVector4: SCNVector4(0, 0, reducedMotion ? 1 : 0, 0)), forKey: "mistFx")
        let tint = index == 4 ? SIMD3<Float>(0.25, 0.55, 1.0) : mistTint
        mistMaterial.setValue(NSValue(scnVector4: SCNVector4(tint.x, tint.y, tint.z, 1)), forKey: "mistTint")
        var cards: [SCNNode] = []
        for (k, spec) in [(width: 30.0, height: 5.5, dz: 5.5, dy: 0.9), (width: 34.0, height: 4.5, dz: 8.5, dy: 0.3), (width: 40.0, height: 4.0, dz: 11.5, dy: -0.2)].enumerated() {
            let plane = SCNPlane(width: CGFloat(spec.width), height: CGFloat(spec.height))
            plane.materials = [mistMaterial]
            let n = SCNNode(geometry: plane)
            n.simdPosition = mountainFoot + SIMD3<Float>(0, Float(spec.dy), Float(spec.dz))
            n.renderingOrder = 8 + k
            n.castsShadow = false
            cards.append(n)
            root.addChildNode(n)
        }
        mist = cards

        // the mountain's teal light on the water: a soft glow lying on it, not a mirror copy
        glow = SCNNode()
        let glowPlane = SCNPlane(width: 26, height: 14)
        let gm = SCNMaterial()
        gm.lightingModel = .constant
        gm.writesToDepthBuffer = false
        gm.blendMode = .add
        gm.diffuse.contents = FinaleDrift.softDisc(tint: index == 4 ? SIMD3<Float>(0.3, 0.6, 1.0) : SIMD3<Float>(0.35, 0.85, 0.9))
        glowPlane.materials = [gm]
        glow.geometry = glowPlane
        glow.simdEulerAngles = SIMD3<Float>(-.pi / 2, 0, 0)
        glow.simdPosition = SIMD3<Float>(mountainFoot.x, 0.03, mountainFoot.z + 3)
        glow.renderingOrder = 7

        root.addChildNode(sky)
        root.addChildNode(sides)
        if let settled { root.addChildNode(settled) }
        root.addChildNode(glow)
        root.addChildNode(ringRoot)

        // the ring (not under Reduce Motion: its ring is a still cross-fade, and nothing spirals)
        if !reducedMotion {
            if let art {
                ringIn = (0..<16).map { k in
                    makeRingPiece(art, cell: k % 8, start: CityFinale.portalOpen + 0.12 * Double(k), seed: k)
                }
            }
            if nextIndex != index, let nextArt = FinaleDrift.atlas(nextIndex) {
                ringOut = (0..<10).map { k in
                    makeRingPiece(nextArt, cell: (k * 3) % 8, start: CityFinale.portalOpen + 1.0 + 0.18 * Double(k), seed: 50 + k)
                }
            }
            if let first = (ringIn + ringOut).map(\.start).min() {
                ringFrom = first
                ringUntil = max(ringIn.map { $0.start + 1.7 }.max() ?? first, ringOut.map { $0.start + 2.0 }.max() ?? first)
            }
        }
        root.isHidden = true
        update(t: 0, mountainAlpha: 0, camera: SIMD3<Float>(0, 0, 100))
    }

    /// A piece for the ring: a square of one atlas cell, turned to face the camera.
    private func makeRingPiece(_ art: CGImage, cell: Int, start: Double, seed: Int) -> RingPiece {
        let m = SCNMaterial()
        m.lightingModel = .constant
        m.isDoubleSided = true
        m.writesToDepthBuffer = false
        m.blendMode = .alpha
        m.diffuse.contents = art
        m.diffuse.mipFilter = .linear
        // the cell: scaled to a quarter of the width and half the height, then moved to its place
        var pick = matrix_identity_float4x4
        pick.columns.0.x = 0.25
        pick.columns.1.y = 0.5
        pick.columns.3 = SIMD4<Float>(Float(cell % 4) / 4, Float(cell / 4) / 2, 0, 1)
        m.diffuse.contentsTransform = SCNMatrix4(pick)
        ringMaterials.append(m)
        let plane = SCNPlane(width: 1, height: 1)
        plane.materials = [m]
        let spin = SCNNode(geometry: plane)
        let node = SCNNode()
        let face = SCNBillboardConstraint()
        face.freeAxes = .all
        node.constraints = [face]
        node.addChildNode(spin)
        node.isHidden = true
        // the plane is what draws, so the order goes on it (children don't take their parent's)
        spin.renderingOrder = 9
        ringRoot.addChildNode(node)
        return RingPiece(node: node, spin: spin, start: start,
                         phase: Float(CityFinale.hash(seed, 501)) * 6.283,
                         size: 0.8 + Float(CityFinale.hash(seed, 502)) * 0.45)
    }

    /// Everything SceneKit should prepare before the show.
    var preparables: [Any] {
        var out: [Any] = [mistMaterial]
        out.append(contentsOf: ringMaterials as [Any])
        if let atlasMaterial { out.append(atlasMaterial) }
        if let g = settled?.geometry { out.append(g) }
        out.append(contentsOf: mist.compactMap { $0.geometry })
        return out
    }

    /// One frame at show time `t`; `mountainAlpha` is how far the mountain has faded in (0...1), `camera`
    /// where the camera is now (pieces fade as it comes near, so none fills the screen as it dives).
    func update(t: Double, mountainAlpha: Double, camera: SIMD3<Float>) {
        let s = CityFinale.smooth01
        // the sky: a few during the fly-by, full for the show, gone as the mountain rises
        let skyAlpha: Double
        let sidesAlpha: Double
        let baseAlpha: Double
        if reducedMotion {
            // cross-fades only at the show's cuts
            skyAlpha = t >= CityFinale.riseEnd && t < CityFinale.molarEnd ? (t < CityFinale.blazeEnd ? 0.5 : 1) : 0
            sidesAlpha = t >= CityFinale.molarEnd && t < CityFinale.portalOpen ? 1 : 0
        } else {
            let thin = 0.45 * s((t - CityFinale.riseEnd) / 1.5)
            let full = 0.55 * s((t - CityFinale.blazeEnd) / 2.0)
            skyAlpha = (thin + full) * (1 - s((t - (CityFinale.molarEnd - 0.6)) / 0.8))
            sidesAlpha = s((t - CityFinale.molarEnd) / 0.8) * (1 - s((t - (CityFinale.portalOpen - 1.0)) / 0.8))
        }
        baseAlpha = Self.baseAlpha(t: t, mountainAlpha: mountainAlpha, reducedMotion: reducedMotion)
        sky.isHidden = skyAlpha <= 0.01
        sky.opacity = CGFloat(skyAlpha)
        sides.isHidden = sidesAlpha <= 0.01
        sides.opacity = CGFloat(sidesAlpha)
        let baseHidden = baseAlpha <= 0.01
        settled?.isHidden = baseHidden
        settled?.opacity = CGFloat(baseAlpha)
        glow.isHidden = baseHidden
        glow.opacity = CGFloat(baseAlpha * 0.55)
        for card in mist { card.isHidden = baseHidden }
        let fx = SIMD4<Float>(Float(t), Float(baseAlpha), reducedMotion ? 1 : 0, 0)
        if fx != lastFx {
            lastFx = fx
            mistMaterial.setValue(NSValue(scnVector4: SCNVector4(fx.x, fx.y, fx.z, fx.w)), forKey: "mistFx")
        }
        let ringShown = placeRing(t: t, camera: camera)
        root.isHidden = sky.isHidden && sides.isHidden && baseHidden && !ringShown
    }

    /// How much shows of what stands at the mountain's foot (the mist, the settled leaves, the city's
    /// small landmarks): in with the mountain, out just before the ring; under Reduce Motion a cut at each.
    static func baseAlpha(t: Double, mountainAlpha: Double, reducedMotion: Bool) -> Double {
        if reducedMotion { return mountainAlpha > 0.5 && t < CityFinale.portalOpen ? 1 : 0 }
        return mountainAlpha * (1 - CityFinale.smooth01((t - (CityFinale.portalOpen - 0.4)) / 0.8))
    }

    /// The ring's pieces at show time `t`: this city's spiral in from the screen's edges and away down
    /// the tunnel (26-29.5 s); from 27 s the next city's come out of the window towards the camera.
    /// Returns whether any is showing.
    private func placeRing(t: Double, camera: SIMD3<Float>) -> Bool {
        // nothing to place before the ring opens or once the last piece is gone
        guard t >= ringFrom && t < ringUntil else {
            if ringPlaced {
                for p in ringIn + ringOut { p.node.isHidden = true }
                ringPlaced = false
            }
            return false
        }
        ringPlaced = true
        var any = false
        let s = CityFinale.smooth01
        // all fade as the camera dives through the ring
        let diveFade = 1 - s((t - (CityFinale.dive + 0.2)) / 0.6)
        func show(_ p: RingPiece, at pos: SIMD3<Float>, size: Float, angle: Float, alpha: Double) {
            let near = s(Double(simd_distance(pos, camera) - 1.5) / 2.5)
            let a = alpha * near
            p.node.isHidden = a <= 0.01
            if a <= 0.01 { return }
            any = true
            p.node.simdPosition = pos
            p.node.simdScale = SIMD3<Float>(repeating: size)
            p.spin.simdEulerAngles = SIMD3<Float>(0, 0, angle)
            p.node.opacity = CGFloat(a)
        }
        for p in ringIn {
            let u = Float((t - p.start) / 1.7)
            if u <= 0 || u >= 1 {
                p.node.isHidden = true
                continue
            }
            let r = 4.8 * pow(1 - u, 1.3) + 0.15
            let th = p.phase + 5 * u
            let pos = ring.center + ring.across * (cos(th) * r) + ring.up * (sin(th) * r) + ring.axis * (3 * u * u)
            let alpha = s(Double(u) / 0.12) * (1 - s(Double(u - 0.7) / 0.3)) * diveFade
            show(p, at: pos, size: p.size * (1 - 0.55 * u), angle: p.phase + 4 * u, alpha: alpha)
        }
        for p in ringOut {
            let u = Float((t - p.start) / 2.0)
            if u <= 0 || u >= 1 {
                p.node.isHidden = true
                continue
            }
            // from just outside the window's rim (the window itself is drawn over the 3D scene, so a piece
            // inside it would be hidden), outward as it comes towards the camera: always clear of the window
            let r = Float(Finale3D.Wormhole.windowRadius) * 1.08 + 1.5 * u
            let pos = ring.window + ring.across * (cos(p.phase) * r) + ring.up * (sin(p.phase) * r) - ring.axis * (14 * u)
            let alpha = s(Double(u) / 0.15) * (1 - s(Double(u - 0.75) / 0.25))
            show(p, at: pos, size: p.size, angle: p.phase - 2.5 * u, alpha: alpha)
        }
        return any
    }

    // MARK: Building

    /// Seconds a falling piece lives (so about `rate * life` are in the air at once).
    private static let life: Float = 9

    /// The drift through a box centred on `node`: falling and tumbling particles, or under Reduce
    /// Motion the same number lying still in the box (one mesh; nothing falls, spins or pops).
    private static func drift(into node: SCNNode, _ art: CGImage, box: SIMD3<Float>, rate: Float, seed: Int, reducedMotion: Bool) {
        if reducedMotion {
            let count = Int((rate * life * 0.6).rounded())
            var quads: [Quad] = []
            for k in 0..<count {
                let h = (0..<5).map { Float(CityFinale.hash(k, 400 + seed * 10 + $0)) }
                quads.append(Quad(
                    center: SIMD3((h[0] - 0.5) * box.x, (h[1] - 0.5) * box.y, (h[2] - 0.5) * box.z),
                    size: 1.0 + (h[3] - 0.5) * 0.9, angle: h[4] * 6.283, cell: k % 8))
            }
            if let still = quadMesh(art, quads, flat: false) { node.addChildNode(still) }
        } else {
            node.addParticleSystem(fall(art, box: SCNVector3(box.x, box.y, box.z), rate: rate))
        }
    }

    /// A falling, tumbling drift through a box (centred on its node), already full when the show starts.
    private static func fall(_ art: CGImage, box: SCNVector3, rate: Float) -> SCNParticleSystem {
        let ps = SCNParticleSystem()
        ps.particleImage = art
        ps.imageSequenceRowCount = 2
        ps.imageSequenceColumnCount = 4
        ps.imageSequenceInitialFrame = 0
        ps.imageSequenceInitialFrameVariation = 7.99
        ps.imageSequenceFrameRate = 0
        ps.imageSequenceAnimationMode = .clamp
        ps.emitterShape = SCNBox(width: CGFloat(box.x), height: CGFloat(box.y), length: CGFloat(box.z), chamferRadius: 0)
        ps.birthLocation = .volume
        ps.birthDirection = .constant
        ps.emittingDirection = SCNVector3(0, -1, 0)
        ps.orientationMode = .billboardScreenAligned
        ps.blendMode = .alpha
        ps.isLightingEnabled = false
        ps.sortingMode = .none
        ps.isAffectedByGravity = false
        ps.particleSize = 1.0
        ps.particleSizeVariation = 0.45
        ps.particleAngleVariation = 360
        ps.particleColor = PlatformColor.white
        ps.birthRate = CGFloat(rate)
        ps.particleLifeSpan = CGFloat(life)
        ps.particleLifeSpanVariation = 2
        ps.particleVelocity = 1.2
        ps.particleVelocityVariation = 0.6
        ps.acceleration = SCNVector3(0.2, -0.06, 0)
        ps.particleAngularVelocity = 70
        ps.particleAngularVelocityVariation = 140
        ps.warmupDuration = CGFloat(life)
        // fade in at birth and out at the end, so none pops
        let fade = CAKeyframeAnimation()
        fade.values = [0.0, 1.0, 1.0, 0.0]
        fade.keyTimes = [0, 0.12, 0.85, 1]
        let controller = SCNParticlePropertyController(animation: fade)
        ps.propertyControllers = [.opacity: controller]
        return ps
    }

    /// One piece of a still scatter: where it lies, how large, turned how far, and which atlas cell.
    private struct Quad {
        let center: SIMD3<Float>
        let size: Float
        let angle: Float
        let cell: Int
    }

    /// Still pieces as one mesh: upright, facing the camera across the water, or `flat` on the water.
    private static func quadMesh(_ art: CGImage, _ quads: [Quad], flat: Bool) -> SCNNode? {
        guard !quads.isEmpty else { return nil }
        var pos: [SCNVector3] = []
        var uv: [CGPoint] = []
        var idx: [UInt32] = []
        for q in quads {
            let (c, s) = (cos(q.angle) * q.size / 2, sin(q.angle) * q.size / 2)
            let base = UInt32(pos.count)
            for (cx, cy) in [(-1, -1), (1, -1), (1, 1), (-1, 1)] as [(Float, Float)] {
                let a = cx * c - cy * s
                let b = cx * s + cy * c
                pos.append(flat ? SCNVector3(q.center.x + a, q.center.y, q.center.z + b) : SCNVector3(q.center.x + a, q.center.y + b, q.center.z))
            }
            let u0 = CGFloat(q.cell % 4) / 4
            let v0 = CGFloat(q.cell / 4) / 2
            uv += [CGPoint(x: u0, y: v0 + 0.5), CGPoint(x: u0 + 0.25, y: v0 + 0.5), CGPoint(x: u0 + 0.25, y: v0), CGPoint(x: u0, y: v0)]
            idx += [base, base + 1, base + 2, base, base + 2, base + 3]
        }
        let g = SCNGeometry(sources: [SCNGeometrySource(vertices: pos), SCNGeometrySource(textureCoordinates: uv)],
                            elements: [SCNGeometryElement(indices: idx, primitiveType: .triangles)])
        let m = SCNMaterial()
        m.lightingModel = .constant
        m.isDoubleSided = true
        m.writesToDepthBuffer = false
        m.blendMode = .alpha
        m.diffuse.contents = art
        if flat {
            // lying in the dusk, a little darker than the ones in the air
            m.multiply.contents = PlatformColor(white: 0.78, alpha: 1)
        }
        g.materials = [m]
        let n = SCNNode(geometry: g)
        n.renderingOrder = 9
        return n
    }

    /// About twenty of the drift lying on the water in front of the mountain's foot (one mesh).
    private static func settledLeaves(_ art: CGImage, around foot: SIMD3<Float>) -> SCNNode? {
        let quads = (0..<22).map { k -> Quad in
            let h1 = Float(CityFinale.hash(k, 301))
            let h2 = Float(CityFinale.hash(k, 302))
            let h3 = Float(CityFinale.hash(k, 303))
            // a band across the front of the foot
            return Quad(center: SIMD3(foot.x + (h1 - 0.5) * 30, 0.04 + h1 * 0.02, foot.z + 2.5 + h2 * 7.5),
                        size: 0.9 + h3 * 0.8, angle: h3 * 6.283, cell: k % 8)
        }
        return quadMesh(art, quads, flat: true)
    }

    /// A soft round light, brightest in the middle (for the glow on the water).
    private static func softDisc(tint: SIMD3<Float>, plain: Bool = false) -> CGImage? {
        let size = plain ? 4 : 128
        guard let ctx = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: size * 4,
                                  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        let colors = [CGColor(red: CGFloat(tint.x), green: CGFloat(tint.y), blue: CGFloat(tint.z), alpha: 1),
                      CGColor(red: CGFloat(tint.x), green: CGFloat(tint.y), blue: CGFloat(tint.z), alpha: 0)] as CFArray
        guard let gradient = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors, locations: [0, 1]) else { return nil }
        if plain {
            ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
            ctx.fill(CGRect(x: 0, y: 0, width: size, height: size))
            return ctx.makeImage()
        }
        let c = CGPoint(x: size / 2, y: size / 2)
        ctx.drawRadialGradient(gradient, startCenter: c, startRadius: 0, endCenter: c, endRadius: CGFloat(size) / 2, options: [])
        return ctx.makeImage()
    }

    /// The mist: soft drifting noise, fading at the card's edges; the sunset tint glows from below.
    static let mistShader = """
    #pragma transparent
    #pragma arguments
    float4 mistFx;
    float4 mistTint;
    #pragma body
    float2 uv = _surface.diffuseTexcoord;
    float t = mistFx.z > 0.5 ? 0.0 : mistFx.x;
    float2 p = float2(uv.x * 6.0 + t * 0.05, uv.y * 2.0);
    float n = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 3; i++) {
        float2 q = floor(p);
        float2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = fract(sin(dot(q, float2(127.1, 311.7))) * 43758.5453);
        float b = fract(sin(dot(q + float2(1, 0), float2(127.1, 311.7))) * 43758.5453);
        float c = fract(sin(dot(q + float2(0, 1), float2(127.1, 311.7))) * 43758.5453);
        float d = fract(sin(dot(q + float2(1, 1), float2(127.1, 311.7))) * 43758.5453);
        n += amp * mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        p = p * 2.03 + float2(t * 0.03, 0.0);
        amp *= 0.5;
    }
    float edge = smoothstep(0.0, 0.18, uv.x) * smoothstep(1.0, 0.82, uv.x) * smoothstep(0.0, 0.45, uv.y) * smoothstep(1.0, 0.55, uv.y);
    float3 cool = float3(0.86, 0.92, 1.0);
    float3 col = mix(mistTint.rgb, cool, smoothstep(0.25, 0.75, uv.y));
    float a = clamp((n - 0.28) * 1.4, 0.0, 1.0) * edge * 0.42 * mistFx.y;
    if (a < 0.004) { discard_fragment(); }
    _output.color = float4(col * a, a);
    """
}

/// Which of a city's fireworks bloom into its emblem, and for how long.
enum FinaleShapedBursts {
    /// Every third shell (the others stay as the shared show's lower fill).
    static func isShaped(_ index: Int) -> Bool { index % 3 == 2 }
    /// Seconds from the bloom to the last spark fading.
    static let life = 2.4
}
