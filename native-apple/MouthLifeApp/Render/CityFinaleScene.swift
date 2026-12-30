import Foundation
import Metal
import MetalKit
import ModelIO
import MouthLifeCore
import os
import SceneKit
import SceneKit.ModelIO
import SwiftUI
import simd
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

// The city finale and the grand finale in 3D (native). Everything it shows comes from the shared,
// tested timeline (CityFinale) and its 3D layout (Finale3D); this file only turns those numbers into
// a SceneKit scene. The web twin is src/engine/render/FinaleStage3D.ts.
//
// The look: a glowing cut-paper diorama at night. The skyline drawing becomes a relief, each piece
// cut out and set a little in front of the one behind, bent round the viewer and reflected in dark
// water; a sky dome with an aurora; in front, a stage where the piece, the Starlight Sparkle (a white
// enamel tooth with a socket for each piece, its stardust swimming round it) and a spire of
// hexagonal crystal columns stand as solid shapes. The sparks of the fireworks are drawn over the 3D
// view by the 2D layer (CityFinaleView), projected through the same camera (FinaleLens), so they
// glow like the web edition's.

/// The show's clock and the screen size, shared with SceneKit's render thread.
final class FinaleSceneClock: @unchecked Sendable {
    private let lock = NSLock()
    /// When the show's time is 0, or nil until it begins: the scene holds at `waiting` while SceneKit warms up.
    private var start: Date?
    private var waiting = 0.0
    private var size = CGSize(width: 16, height: 9)

    /// Ending time of the last tap on the finished tooth (its stardust scatters, then swims back).
    private var scatter = -Double.infinity

    /// The show's time while it is paused (the app went away), or nil while it runs.
    private var frozen: Double?

    /// The last moment that is drawn (`FinaleShowTime.lastDrawnTime`).
    private var last = Double.infinity

    /// The show is drawn no later than `t`.
    func setLast(_ t: Double) { lock.withLock { last = t } }
    /// Until the show begins it holds at time `t`, where its opening flight starts.
    func wait(at t: Double) { lock.withLock { waiting = t } }
    /// The show runs from `date` (clears a pause).
    func setStart(_ date: Date) { lock.withLock { start = date; frozen = nil } }
    /// The show holds still at time `t` until the next `setStart`.
    func freeze(at t: Double) { lock.withLock { frozen = t } }
    func setSize(_ s: CGSize) { lock.withLock { size = s } }
    func setScatter(_ at: Double) { lock.withLock { scatter = at } }
    /// The show's time, the screen size and the last tap's ending time, in one go (the render thread
    /// takes this lock once a frame).
    func now() -> (t: Double, size: CGSize, scatter: Double, running: Bool) {
        lock.withLock {
            guard let start else { return (waiting, size, scatter, false) }
            return (min(frozen ?? Date().timeIntervalSince(start), last), size, scatter, frozen == nil)
        }
    }
}

/// The finale camera as a lens: where it is, which way it looks, and how it maps world points to
/// the screen. The 3D scene and the 2D layer both use it, so sparks land where the scene puts them.
struct FinaleLens {
    let pos: SIMD3<Double>
    let target: SIMD3<Double>
    let right: SIMD3<Double>
    let up: SIMD3<Double>
    let forward: SIMD3<Double>
    let vFovDegrees: Double
    let tanHalf: Double
    let w: Double
    let h: Double

    init(_ shot: Finale3D.CameraShot, width: Double, height: Double, framing: FinaleFraming.Adjust = .none) {
        w = max(1, width)
        h = max(1, height)
        // Keep the 16:9 horizontal framing on tall screens by opening the vertical angle.
        let aspect = w / h
        // On a tall screen keep only the middle of the 16:9 width in shot (42% on a phone held
        // upright), so the city and the stage fill the height instead of leaving empty sky and water.
        let coverage = aspect >= 1 ? 1 : min(1, max(0.42, 0.42 + 0.58 * (aspect - 0.45) / 0.55))
        let hTan = tan(shot.fov * Double.pi / 360) * (16.0 / 9.0) * coverage
        var wanted = shot.fov
        if aspect < 16.0 / 9.0 { wanted = max(shot.fov, 2 * atan(min(2.4, hTan / aspect)) * 180 / Double.pi) }
        let opened = min(FinaleLens.maxVFov, wanted)
        let openedTan = tan(opened * Double.pi / 360)
        // past the widest angle, step back along the view instead, keeping the same width in shot
        let back = tan(wanted * Double.pi / 360) / openedTan
        pos = shot.target + (shot.pos - shot.target) * back
        // the Apple edition's tighter framing for tall and very wide screens (FinaleFraming)
        tanHalf = openedTan / max(0.2, framing.zoom)
        vFovDegrees = 2 * atan(tanHalf) * 180 / Double.pi
        // On a tall screen the opened angle shows mostly empty water; aim a little higher so the
        // sky (where the fireworks are) takes the space instead.
        var aim = shot.target
        if aspect < 1 {
            let extra = (opened - shot.fov) * 0.2 * Double.pi / 180
            aim.y += simd_length(shot.target - pos) * tan(extra)
        }
        if framing.lift != 0 {
            // move the picture up by `lift` of the screen's height: aim that much lower at the target's distance
            let f0 = simd_normalize(aim - pos)
            let r0 = simd_normalize(simd_cross(f0, SIMD3<Double>(0, 1, 0)))
            let u0 = simd_cross(r0, f0)
            aim -= u0 * (simd_length(aim - pos) * 2 * tanHalf * framing.lift)
        }
        target = aim
        forward = simd_normalize(aim - pos)
        right = simd_normalize(simd_cross(forward, SIMD3<Double>(0, 1, 0)))
        up = simd_cross(right, forward)
    }

    /// A shot as it is: the opening flight's, which has its own lens for each screen and leans into its turns.
    init(_ shot: FinaleTour.Shot, width: Double, height: Double) {
        w = max(1, width)
        h = max(1, height)
        pos = shot.pos
        target = shot.target
        vFovDegrees = shot.fov
        tanHalf = tan(shot.fov * Double.pi / 360)
        forward = simd_normalize(target - pos)
        let level = simd_normalize(simd_cross(forward, SIMD3<Double>(0, 1, 0)))
        let above = simd_cross(level, forward)
        let a = shot.roll * Double.pi / 180
        right = level * cos(a) + above * sin(a)
        up = above * cos(a) - level * sin(a)
    }

    /// The widest vertical angle on tall screens (degrees); beyond it the camera steps back.
    static let maxVFov = 76.0

    /// A world point on screen (points), with its distance in front of the camera; nil behind it.
    func project(_ p: SIMD3<Double>) -> (x: Double, y: Double, depth: Double)? {
        let v = p - pos
        let z = simd_dot(v, forward)
        if z < 0.05 { return nil }
        let k = (h / 2) / (z * tanHalf)
        return (w / 2 + simd_dot(v, right) * k, h / 2 - simd_dot(v, up) * k, z)
    }

    /// How many points a world length spans at a distance.
    func pixels(_ length: Double, depth: Double) -> Double { length * (h / 2) / (max(0.05, depth) * tanHalf) }
}

/// The molar's pose, shared by the scene and the 2D layer (which puts the ending's face on it).
struct FinaleMolarPose {
    var position: SIMD3<Double>
    var scale: Double
    var pitch: Double
    var yaw: Double

    /// A point in molar units (x, y across the chewing surface, z up out of it) in the world.
    func world(_ p: SIMD3<Double>) -> SIMD3<Double> {
        // rotation = Rx(pitch) * Ry(yaw), as SceneKit's euler angles and three.js's XYZ order
        let cy = cos(yaw), sy = sin(yaw)
        let ry = SIMD3<Double>(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy)
        let cx = cos(pitch), sx = sin(pitch)
        let rx = SIMD3<Double>(ry.x, ry.y * cx - ry.z * sx, ry.y * sx + ry.z * cx)
        return position + rx * scale
    }

    /// Where the ending's face goes: the middle of the front wall once the molar has stood up.
    func faceAnchor() -> (center: SIMD3<Double>, side: SIMD3<Double>) {
        let o = CityFinale.Molar.bodyCenter
        let front = Finale3D.molarOutlineRadius(-Double.pi / 2) * 1.05
        let local = SIMD3<Double>(o.x, o.y - front, -0.16)
        return (world(local), world(local + SIMD3<Double>(1, 0, 0)))
    }
}

enum FinaleLook {
    static func linear(_ hex: UInt32) -> SIMD3<Float> { RenderBridge.linearSIMD3(hex: hex) }

    /// The night sky colour a drawing's black sky top fades into.
    static let nightHex: UInt32 = 0x0B1640

    /// The drawing's sky at five points across the panorama: each point's stacked strips, low to
    /// high, as four colours (horizon glow, two bands, top), and where the bands start as directions
    /// on the dome. Same as skyStops in FinaleStage3D.ts.
    static func skyStops(_ art: CityArt?) -> (colors: [(UInt32, UInt32, UInt32, UInt32)], heights: (Double, Double, Double, Double)) {
        var colors: [(UInt32, UInt32, UInt32, UInt32)] = []
        var heights = (0.0, 0.03, 0.07, 0.13)
        var found = false
        for x in [0.0, 16, 32, 48, 64] {
            var strips: [(p: SkylinePiece, lo: Double, hi: Double)] = []
            for p in art?.skyline ?? [] where p.isLight && p.topColorHex != nil {
                var lo = Double.infinity
                var hi = -Double.infinity
                var i = 0
                while i < p.triangles.count {
                    lo = min(lo, p.triangles[i])
                    hi = max(hi, p.triangles[i])
                    i += 2
                }
                if x < lo - 0.5 || x > hi + 0.5 { continue }
                let span = CitySkyline.pieceSpanY(p)
                strips.append((p, span.minY, span.maxY))
            }
            strips.sort { $0.lo < $1.lo }
            guard let first = strips.first, let last = strips.last else {
                colors.append((0x1E293B, 0x172554, 0x0F172A, nightHex))
                continue
            }
            func top(_ c: UInt32?) -> UInt32 { c == nil || c == 0x000000 ? nightHex : c! }
            let s0 = first.p
            let s1 = strips.count > 1 ? strips[1].p : nil
            let s2 = strips.count > 2 ? strips[2].p : nil
            colors.append((
                s0.colorHex,
                s1?.colorHex ?? top(s0.topColorHex),
                s2?.colorHex ?? (s1.map { top($0.topColorHex) } ?? top(s0.topColorHex)),
                top(last.p.topColorHex)
            ))
            if !found && strips.count >= 3 {
                heights = (strips[0].lo / 55, strips[1].lo / 55, strips[2].lo / 55, last.hi / 55)
                found = true
            }
        }
        return (colors, heights)
    }

    /// How far the molar has stood up for the ending's face (0..1), with every piece Pristine.
    static func faceTilt(_ t: Double, allGold: Bool) -> Double {
        allGold ? CityFinale.smooth01((t - (CityFinale.Ending.face - 1.4)) / 1.2) : 0
    }

    static func molarPose(cx: Double, cy: Double, scale: Double, t: Double, faceTilt: Double, turn: Bool, reducedMotion: Bool) -> FinaleMolarPose {
        let yaw = turn && !reducedMotion ? sin(t * 0.6) * 0.38 : 0
        return FinaleMolarPose(
            position: Finale3D.stageWorld(cx, cy, 0.3),
            scale: scale * Finale3D.stageUnit,
            pitch: -1.08 - 0.25 * faceTilt,
            yaw: yaw * (1 - faceTilt)
        )
    }

    /// During the credits the molar rides at the top of the view: its stage spot mapped onto a
    /// plane 14 units in front of the camera.
    static func pinnedToView(_ lens: FinaleLens, x: Double, y: Double, scale: Double) -> (position: SIMD3<Double>, scale: Double) {
        let depth = 14.0
        let half = lens.tanHalf * depth
        let k = (min(lens.w, lens.h) / lens.h) * half
        // a little higher than its stage spot, so its roots clear the credit's words below it
        // (on an upright screen higher still and larger: the picture above it was empty)
        let tall = FinaleFraming.tallness(lens.w / lens.h)
        let lifted = y + 0.25 * scale / 0.34 + FinaleFraming.credits.molarUp * tall
        return (lens.pos + lens.forward * depth + lens.right * (x * k) + lens.up * (lifted * k), scale * k * (1 + FinaleFraming.credits.molarGrow * tall))
    }
}

// MARK: - Geometry helpers

private struct VertexBucket {
    var positions: [Float] = []
    var colors: [Float] = []
    /// Per-vertex data for the shaders, carried in the normal: (drawing x, light?, shade).
    var data: [Float] = []
}

private func makeGeometry(positions: [Float], normals: [Float], colors: [Float]?, indices: [UInt32]? = nil) -> SCNGeometry? {
    let count = positions.count / 3
    guard count >= 3 else { return nil }
    var sources: [SCNGeometrySource] = []
    sources.append(SCNGeometrySource(
        data: positions.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: .vertex, vectorCount: count,
        usesFloatComponents: true, componentsPerVector: 3, bytesPerComponent: 4, dataOffset: 0, dataStride: 12
    ))
    sources.append(SCNGeometrySource(
        data: normals.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: .normal, vectorCount: count,
        usesFloatComponents: true, componentsPerVector: 3, bytesPerComponent: 4, dataOffset: 0, dataStride: 12
    ))
    if let colors {
        sources.append(SCNGeometrySource(
            data: colors.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: .color, vectorCount: count,
            usesFloatComponents: true, componentsPerVector: 4, bytesPerComponent: 4, dataOffset: 0, dataStride: 16
        ))
    }
    let idx = indices ?? (0..<UInt32(count)).map { $0 }
    let element = SCNGeometryElement(
        data: idx.withUnsafeBufferPointer { Data(buffer: $0) }, primitiveType: .triangles,
        primitiveCount: idx.count / 3, bytesPerIndex: 4
    )
    return SCNGeometry(sources: sources, elements: [element])
}

private func meshGeometry(_ m: Finale3D.MeshData) -> SCNGeometry? {
    makeGeometry(
        positions: m.positions.map { Float($0) },
        normals: m.normals.map { Float($0) },
        colors: nil,
        indices: m.indices.map { UInt32($0) }
    )
}

/// The climb's tube (`FinaleClimbPath.tube`); the texture coordinate's x runs 0 to 1 along it.
private func tubeGeometry(_ points: [SIMD3<Double>], radius: Double) -> SCNGeometry {
    let tube = FinaleClimbPath.tube(points, radius: radius)
    func vectors(_ all: [SIMD3<Double>]) -> [SCNVector3] { all.map { SCNVector3(Float($0.x), Float($0.y), Float($0.z)) } }
    return SCNGeometry(
        sources: [
            SCNGeometrySource(vertices: vectors(tube.positions)), SCNGeometrySource(normals: vectors(tube.normals)),
            SCNGeometrySource(textureCoordinates: tube.along.map { CGPoint(x: $0.x, y: $0.y) }),
        ],
        elements: [SCNGeometryElement(indices: tube.indices, primitiveType: .triangles)]
    )
}

private extension CityFinaleRequest {
    // Cache each team's bonus emblem separately from its campaign emblem.
    var signIndex: Int {
        bonusHostId.flatMap { CitySkylineArt.signHostIds.firstIndex(of: $0) } ?? worldIndex
    }
}

/// A city's emblem as evenly spaced points along its outline, scaled to fit -1...1 (for the
/// fireworks that bloom into the emblem's shape).
enum FinaleEmblemOutline {
    nonisolated(unsafe) private static var cache: [Int: [SIMD2<Double>]] = [:]
    private static let lock = NSLock()

    static func points(_ index: Int, art: CityArt, count: Int = 90) -> [SIMD2<Double>] {
        lock.lock()
        defer { lock.unlock() }
        if let p = cache[index] { return p }
        // the outline of all the pieces together: seams between pieces cancel out
        let edges = boundaryEdges(SolidSigns.pieces(index, drawn: art.emblem).flatMap { $0.triangles })
        let total = edges.reduce(0) { $0 + hypot($1.2 - $1.0, $1.3 - $1.1) }
        var out: [SIMD2<Double>] = []
        if total > 0 {
            let step = total / Double(count)
            var carry = step / 2
            for (x1, y1, x2, y2) in edges {
                let len = hypot(x2 - x1, y2 - y1)
                var d = carry
                while d < len {
                    out.append(SIMD2(x1 + (x2 - x1) * d / len, y1 + (y2 - y1) * d / len))
                    d += step
                }
                carry = d - len
            }
        }
        let reach = max(1e-6, out.reduce(0) { max($0, abs($1.x), abs($1.y)) })
        let scaled = out.map { $0 / reach }
        cache[index] = scaled
        return scaled
    }
}

private func boundaryEdges(_ tris: [Double]) -> [(Double, Double, Double, Double)] {
    func key(_ x: Double, _ y: Double) -> Int64 { Int64((x * 1e4).rounded()) &* 1_000_003 &+ Int64((y * 1e4).rounded()) }
    var count: [String: (n: Int, e: (Double, Double, Double, Double))] = [:]
    var order: [String] = []
    var i = 0
    while i + 5 < tris.count {
        let v = [(tris[i], tris[i + 1]), (tris[i + 2], tris[i + 3]), (tris[i + 4], tris[i + 5])]
        for k in 0..<3 {
            let a = v[k]
            let b = v[(k + 1) % 3]
            let ka = key(a.0, a.1)
            let kb = key(b.0, b.1)
            if ka == kb { continue }
            let id = ka < kb ? "\(ka)|\(kb)" : "\(kb)|\(ka)"
            if let hit = count[id] {
                count[id] = (hit.n + 1, hit.e)
            } else {
                count[id] = (1, (a.0, a.1, b.0, b.1))
                order.append(id)
            }
        }
        i += 6
    }
    return order.compactMap { id in count[id].flatMap { $0.n == 1 ? $0.e : nil } }
}

/// A small equirectangular studio: a bright warm ceiling, two softboxes, a dark floor.
private func studioImage() -> CGImage? {
    let w = 256, h = 128
    guard let ctx = CGContext(
        data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
        space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ) else { return nil }
    let colors = [
        CGColor(red: 1.0, green: 0.97, blue: 0.9, alpha: 1),
        CGColor(red: 0.62, green: 0.6, blue: 0.58, alpha: 1),
        CGColor(red: 0.3, green: 0.3, blue: 0.32, alpha: 1),
        CGColor(red: 0.06, green: 0.06, blue: 0.08, alpha: 1),
    ] as CFArray
    if let g = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors, locations: [0, 0.35, 0.52, 1]) {
        ctx.drawLinearGradient(g, start: CGPoint(x: 0, y: h), end: CGPoint(x: 0, y: 0), options: [])
    }
    ctx.setFillColor(CGColor(red: 1, green: 1, blue: 0.97, alpha: 1))
    ctx.fill(CGRect(x: 40, y: 78, width: 36, height: 22))
    ctx.fill(CGRect(x: 168, y: 82, width: 44, height: 18))
    return ctx.makeImage()
}

private func glowImage() -> CGImage? {
    let size = 64
    guard let ctx = CGContext(
        data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: size * 4,
        space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ) else { return nil }
    let colors = [
        CGColor(red: 1, green: 1, blue: 1, alpha: 1),
        CGColor(red: 1, green: 1, blue: 1, alpha: 0.35),
        CGColor(red: 1, green: 1, blue: 1, alpha: 0),
    ] as CFArray
    guard let gradient = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors, locations: [0, 0.35, 1]) else { return nil }
    let c = CGPoint(x: size / 2, y: size / 2)
    ctx.drawRadialGradient(gradient, startCenter: c, startRadius: 0, endCenter: c, endRadius: CGFloat(size / 2), options: [])
    return ctx.makeImage()
}

/// The soft round dot every spark's glow is drawn with, tinted to its colour: made ready once for a frame, since
/// hundreds of sparks each draw it three times.
@MainActor
final class FinaleSparkDot {
    private static let image = glowImage()
    private var resolved: GraphicsContext.ResolvedImage?

    func ready(in ctx: GraphicsContext) -> GraphicsContext.ResolvedImage? {
        if resolved == nil, let image = Self.image {
            resolved = ctx.resolve(Image(decorative: image, scale: 1).renderingMode(.template))
        }
        return resolved
    }
}

/// The stardust swarm's geometry (the web's StardustSwarm): one camera-facing quad per mote, each
/// mote's fixed parameters (`CityFinale.stardustMote`) in its vertices, built once; the geometry
/// shader modifier swims and faces it. Packing: texcoords 0-6 (r, w), (bob, f), (p1, p2), (p3, p4),
/// (tiltX, tiltY), (size, 0), (corner x, corner y); colour the tint; every position at the origin.
/// The per-frame numbers arrive through three morph targets, pure deltas added by an additive
/// morpher: (0, 0, 1) for the swim's clock (position z), (1, 0, 0) for the spread (x) and
/// (0, 1, 0) for the brightness (y). A weight is a plain number, exact and unclamped, so a frame
/// boxes nothing (scn_frame.time is the system uptime as a 32-bit float, too coarse to swim by).
private func stardustGeometry(_ kind: CityFinale.StardustKind) -> (geometry: SCNGeometry, clock: [SCNGeometry])? {
    let motes = CityFinale.stardustMotes(kind)
    guard !motes.isEmpty else { return nil }
    var col: [Float] = []
    var tex: [[Float]] = Array(repeating: [], count: 7)
    var idx: [UInt32] = []
    let corners: [(Double, Double)] = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    for (k, m) in motes.enumerated() {
        let tint = FinaleLook.linear(CityFinale.Stardust.colors[m.tint])
        for c in corners {
            let pairs: [(Double, Double)] = [(m.r, m.w), (m.bob, m.f), (m.p1, m.p2), (m.p3, m.p4), (m.tiltX, m.tiltY), (m.size, 0), c]
            col += [tint.x, tint.y, tint.z, 1]
            for (ch, pair) in pairs.enumerated() { tex[ch] += [Float(pair.0), Float(pair.1)] }
        }
        let b = UInt32(k * 4)
        idx += [b, b + 1, b + 2, b, b + 2, b + 3]
    }
    let n = motes.count * 4
    func positions(_ v: SIMD3<Float>) -> SCNGeometrySource {
        let data = (0..<n).flatMap { _ in [v.x, v.y, v.z] }
        return SCNGeometrySource(
            data: data.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: .vertex, vectorCount: n,
            usesFloatComponents: true, componentsPerVector: 3, bytesPerComponent: 4, dataOffset: 0, dataStride: 12
        )
    }
    var sources = [positions(.zero)]
    sources.append(SCNGeometrySource(
        data: col.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: .color, vectorCount: n,
        usesFloatComponents: true, componentsPerVector: 4, bytesPerComponent: 4, dataOffset: 0, dataStride: 16
    ))
    for channel in tex {
        sources.append(SCNGeometrySource(
            data: channel.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: .texcoord, vectorCount: n,
            usesFloatComponents: true, componentsPerVector: 2, bytesPerComponent: 4, dataOffset: 0, dataStride: 8
        ))
    }
    let element = SCNGeometryElement(
        data: idx.withUnsafeBufferPointer { Data(buffer: $0) }, primitiveType: .triangles,
        primitiveCount: idx.count / 3, bytesPerIndex: 4
    )
    let g = SCNGeometry(sources: sources, elements: [element])
    // the motes swim far from their quads' resting place: keep the whole swarm inside the bounds
    let reach = Float(kind.rMax * 1.8 * 2.0 + kind.bobMax * 3 + 0.2)
    g.boundingBox = (min: SCNVector3(-reach, -reach, -reach), max: SCNVector3(reach, reach, reach))
    let clock = [SIMD3<Float>(0, 0, 1), SIMD3<Float>(1, 0, 0), SIMD3<Float>(0, 1, 0)].map {
        SCNGeometry(sources: [positions($0)], elements: [element])
    }
    return (g, clock)
}

/// One swarm of stardust in the scene: its node, its material, and its morpher, whose three weights
/// are the swim's clock, the spread and the brightness (see stardustGeometry): plain numbers set
/// each frame, nothing boxed.
private final class StardustSwarm {
    let node: SCNNode
    private let material = SCNMaterial()
    private let morpher = SCNMorpher()
    private let kindAlpha: Double
    private let reducedMotion: Bool

    init(kind: CityFinale.StardustKind, axis: Float, reducedMotion: Bool) {
        kindAlpha = kind.alpha
        self.reducedMotion = reducedMotion
        node = SCNNode()
        material.lightingModel = .constant
        material.blendMode = .add
        material.writesToDepthBuffer = false
        material.readsFromDepthBuffer = true
        material.isDoubleSided = true
        material.shaderModifiers = [.geometry: FinaleShaders.stardustGeometry, .fragment: FinaleShaders.stardustFragment]
        // the swarm's fixed shape, set once: its frame (1: a cusp's school) and its motes' radius
        material.setValue(NSValue(scnVector4: SCNVector4(axis, Float(CityFinale.Stardust.moteSize), 0, 0)), forKey: "stardustShape")
        if let built = stardustGeometry(kind) {
            built.geometry.materials = [material]
            node.geometry = built.geometry
            morpher.targets = built.clock
            morpher.calculationMode = .additive
            node.morpher = morpher
        }
        // Reduce Motion: held still at one moment, set once
        morpher.setWeight(CGFloat(CityFinale.Stardust.stillTime), forTargetAt: 0)
        morpher.setWeight(1, forTargetAt: 1)
        node.renderingOrder = 9
        node.categoryBitMask = 2
        node.isHidden = true
    }

    /// One frame: where the swim is (time), how far out the swarm is (spread) and how bright (0 hides
    /// it). Additive light ignores a parent's opacity, so the caller includes its fade here.
    func set(time: Double, spread: Double, opacity: Double) {
        let a = opacity * kindAlpha
        node.isHidden = a <= 0.004
        if node.isHidden { return }
        if !reducedMotion { morpher.setWeight(CGFloat(time), forTargetAt: 0) }
        morpher.setWeight(CGFloat(spread), forTargetAt: 1)
        morpher.setWeight(CGFloat(a), forTargetAt: 2)
    }
}

/// A finish's school round its piece: Pristine a full one, Polished a few faint motes, Clean none.
private func schoolKind(_ finish: MolarFinish) -> CityFinale.StardustKind? {
    switch finish {
    case .pristine: return CityFinale.Stardust.pristine
    case .polished: return CityFinale.Stardust.polished
    default: return nil
    }
}

// MARK: - Shaders

enum FinaleShaders {
    /// The relief city: wave of light, coloured firework flashes, far twilight haze, and (for the
    /// mirror twin) gentle water-surface wave undulation.
    static func relief(mirror: Bool) -> String {
        let vary = mirror ? "#pragma varyings\nfloat4 reliefInfo;\n" : ""
        let ripple = mirror
            ? """
            if (wp.y < 0.0 && uRm < 0.5) {
                float wd = -wp.y;
                float shift = (sin(wd * 2.6 - uT * 1.8 + wp.x * 0.22) * 0.11 + sin(wd * 5.2 + uT * 1.3 - wp.x * 0.35) * 0.045) * smoothstep(0.0, 1.5, wd);
                _geometry.position.x += shift;
                wp.x += shift;
            }
            out.reliefInfo = float4(uT, uRm, isLight ? 1.0 : 0.0, 0.0);
            """
            : ""
        return """
        #pragma arguments
        float4 showTime;
        float4 cityLook;
        float4 cityHaze;
        float4 burstA;
        float4 burstB;
        \(vary)
        #pragma body
        float uT = showTime.x;
        float uRm = showTime.y;
        float uOverride = showTime.z;
        float uNeon = cityLook.x;
        float uGlow = cityLook.y;
        float cx = _geometry.normal.x;
        bool isLight = _geometry.normal.y > 0.5;
        // 1.25: a light that hangs free of any building (FreeLights)
        bool isFree = _geometry.normal.y > 1.1;
        float shade = _geometry.normal.z;
        float night = isLight ? 0.06 : 0.34;
        float ramp = (isLight ? 0.18 : 0.7) * (uRm > 0.5 ? 3.0 : 1.0);
        float pass = uRm > 0.5 ? \(CityFinale.riseEnd + 1) : \(CityFinale.riseEnd) + (clamp(cx, -3.0, 67.0) + 3.0) / 70.0 * \(CityFinale.waveEnd - CityFinale.riseEnd);
        float age = uT - pass;
        float s = clamp(age / ramp, 0.0, 1.0);
        s = s * s * (3.0 - 2.0 * s);
        float level = age <= 0.0 ? night : night + (1.0 - night) * s;
        float flash = (isLight && age > 0.0 && uRm < 0.5) ? 0.75 * exp(-age / 0.16) : 0.0;
        float showT = uT - \(CityFinale.blazeEnd);
        if (uNeon > 0.5 && isLight && uRm < 0.5 && showT >= 0.0 && uT < \(CityFinale.showEnd)) {
            level *= 0.84 + 0.16 * cos(12.566370614 * showT);
        }
        float d = clamp(uT - 14.0, 0.0, 1.0);
        level *= 1.0 - 0.35 * d * d * (3.0 - 2.0 * d);
        if (uOverride >= 0.0) { level = uOverride; flash = 0.0; }
        if (isLight) { level *= uGlow; }
        float3 wp = (scn_node.modelTransform * float4(_geometry.position.xyz, 1.0)).xyz;
        \(ripple)
        // the drawing's levels were made for screen colours; in linear light their squares match,
        // and lit windows run a little past 1 so the bloom makes them glow
        float3 baseCol = _geometry.color.rgb;
        float3 lit = baseCol * (level * level) * (shade * shade) * (isLight ? 1.3 : 1.0);
        if (!isLight) { lit = min(lit, float3(1.0)); }
        // soft coloured wash from bursting firework shells onto nearby buildings and their reflection
        float hCatch = 0.45 + 0.55 * clamp(abs(wp.y) / 5.5, 0.0, 1.0);
        float dA = (cx - burstA.w) / 15.0;
        float dB = (cx - burstB.w) / 15.0;
        float3 burstWash = burstA.rgb * exp(-dA * dA) + burstB.rgb * exp(-dB * dB);
        float catchAmt = isLight ? 0.14 : (0.44 * hCatch * (0.65 + 0.35 * shade));
        lit += burstWash * catchAmt * (0.35 + 0.65 * baseCol);
        // atmospheric twilight haze on the far skyline so the foreground stage reads crisply in front
        float camDist = length((scn_node.modelViewTransform * float4(_geometry.position.xyz, 1.0)).xyz);
        float distHaze = smoothstep(34.0, 96.0, camDist) * 0.24;
        float sf = clamp((uT - 14.0) / 1.4, 0.0, 1.0);
        float stageFocus = uOverride >= 0.0 ? 0.0 : sf * sf * (3.0 - 2.0 * sf);
        float lowMist = 1.0 - clamp(abs(wp.y) / 7.0, 0.0, 1.0);
        float hazeAmt = clamp((distHaze + stageFocus * (0.34 + 0.14 * lowMist)) * cityHaze.w, 0.0, 0.58);
        if (isLight) { hazeAmt *= 0.62; }
        float hazeLit = uOverride >= 0.0 ? uOverride * uOverride : (0.25 + 0.75 * smoothstep(2.5, 7.5, uT));
        float3 colOut = lit + (float3(1.0) - min(lit, float3(1.0))) * flash;
        _geometry.color = float4(mix(colOut, cityHaze.rgb * hazeLit, hazeAmt), 1.0);
        // not there until it is on: its corners drawn together, so nothing of it shows as a dark wedge
        if (isFree && level < \(FreeLights.from)) { _geometry.position.xyz = float3(0.0); }
        """
    }

    /// The sky's direction from the dome's centre, handed to the fragment stage per pixel.
    static let skyGeometry = """
    #pragma varyings
    float3 skyDir;

    #pragma body
    out.skyDir = _geometry.position.xyz;
    """

    /// The sky: the drawing's sky sampled at five points across the panorama and blended, lit by
    /// the wave, with stars and an aurora of thin folded ribbons.
    static let sky = """
    #pragma arguments
    float4 skyTime;
    float4 auroraA;
    float4 auroraB;
    float4 skyHeights;
    float4 sunData;
    float4 stripFx;
    texture2d<float> skyStrip;
    float4 skyA0;
    float4 skyA1;
    float4 skyA2;
    float4 skyA3;
    float4 skyA4;
    float4 skyB0;
    float4 skyB1;
    float4 skyB2;
    float4 skyB3;
    float4 skyB4;
    float4 skyC0;
    float4 skyC1;
    float4 skyC2;
    float4 skyC3;
    float4 skyC4;
    float4 skyD0;
    float4 skyD1;
    float4 skyD2;
    float4 skyD3;
    float4 skyD4;

    #pragma declaration
    // p is a whole-numbered cell: rounded first, so both sides of a border get the same value on every GPU
    // and no line crosses the aurora. Web twin: hash in FinaleStage3D.ts.
    float finaleSkyHash(float3 p) {
        p = fract(floor(p + 0.5) * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }
    float finaleSkyNoise(float2 p) {
        float2 i = floor(p);
        float2 f = fract(p);
        float2 u = f * f * (3.0 - 2.0 * f);
        float a = finaleSkyHash(float3(i, 1.0));
        float b = finaleSkyHash(float3(i + float2(1.0, 0.0), 1.0));
        float c = finaleSkyHash(float3(i + float2(0.0, 1.0), 1.0));
        float d = finaleSkyHash(float3(i + float2(1.0, 1.0), 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    }
    float finaleSkyFbm(float2 p) {
        float s = 0.0;
        float a = 0.5;
        for (int i = 0; i < 3; i++) { s += a * finaleSkyNoise(p); p *= 2.03; a *= 0.5; }
        return s;
    }
    float finaleSm(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
    // the sky's colour at height h of the dome, lit at 'level': the sea below mirrors it
    float3 finaleSkyAt(float h, float level, float3 c0, float3 c1, float3 c2, float3 c3, float4 H) {
        float3 glowSky = c0;
        glowSky = mix(glowSky, c1, finaleSm((h - H.x) / max(1e-4, H.y - H.x)));
        glowSky = mix(glowSky, c2, finaleSm((h - H.y) / max(1e-4, H.z - H.y)));
        glowSky = mix(glowSky, c3, finaleSm((h - H.z) / max(1e-4, H.w - H.z)));
        float3 night = float3(0.01, 0.022, 0.07);
        float3 space = float3(0.003, 0.006, 0.022);
        float3 col = mix(glowSky * level, night, finaleSm((h - H.w) / 0.14));
        return mix(col, space, finaleSm((h - 0.3) / 0.45));
    }
    // the sun: a soft disc with its middle on the horizon and a small halo. sun: azimuth, radius, whether there is one.
    float3 finaleSunOnSky(float3 col, float az, float up, float level, float4 sun) {
        if (sun.z < 0.5) { return col; }
        float r = length(float2(az - sun.x, up)) / sun.y;
        float3 disc = mix(float3(0.82, 0.62, 0.3), float3(0.8, 0.4, 0.08), finaleSm(r / 0.8));
        disc = mix(disc, float3(0.75, 0.19, 0.04), finaleSm((r - 0.7) / 0.3));
        col += float3(1.0, 0.36, 0.08) * 0.14 * exp(-max(0.0, r - 1.0) * 3.6) * level;
        return mix(col, disc * (0.15 + 0.85 * level), (1.0 - smoothstep(0.94, 1.04, r)) * finaleSm(level * 6.0));
    }
    // and the broken path of light under it, spreading toward the viewer
    float3 finaleSunPath(float az, float depth, float swell, float sparkle, float level, float4 sun) {
        if (sun.z < 0.5) { return float3(0.0); }
        float across = (az - sun.x + (swell - 0.5) * 0.02) / (sun.y * (0.75 + depth * 2.2));
        float broken = smoothstep(0.42, 0.86, swell * 0.55 + sparkle * 0.6);
        return float3(1.0, 0.45, 0.1) * exp(-across * across) * exp(-depth * 6.0) * (0.12 + 0.75 * broken) * level;
    }

    #pragma body
    float uT = skyTime.x;
    float uRm = skyTime.y;
    float uOverride = skyTime.z;
    float uAurora = skyTime.w;
    float uSpace = auroraA.w;
    float3 d = normalize(in.skyDir);
    float h = clamp(d.y, -0.2, 1.0);
    float xd = 32.0 + atan2(d.x, -d.z) * 74.0;
    // behind the viewer (the opening flight looks all round) the two ends of the panorama meet half way
    xd = mix(xd, 32.0, finaleSm((abs(atan2(d.x, -d.z)) - 1.2) / 1.6));
    float f = clamp(xd / 16.0, 0.0, 3.999);
    float w = finaleSm(fract(f));
    float3 sa[5] = { skyA0.rgb, skyA1.rgb, skyA2.rgb, skyA3.rgb, skyA4.rgb };
    float3 sb[5] = { skyB0.rgb, skyB1.rgb, skyB2.rgb, skyB3.rgb, skyB4.rgb };
    float3 sc[5] = { skyC0.rgb, skyC1.rgb, skyC2.rgb, skyC3.rgb, skyC4.rgb };
    float3 sd[5] = { skyD0.rgb, skyD1.rgb, skyD2.rgb, skyD3.rgb, skyD4.rgb };
    int k = int(floor(f));
    float3 c0 = mix(sa[k], sa[k + 1], w);
    float3 c1 = mix(sb[k], sb[k + 1], w);
    float3 c2 = mix(sc[k], sc[k + 1], w);
    float3 c3 = mix(sd[k], sd[k + 1], w);
    float4 H = skyHeights;
    float pass = uRm > 0.5 ? 3.5 : 2.5 + (clamp(xd, -3.0, 67.0) + 3.0) / 70.0 * 4.5;
    float age = uT - pass;
    float level = age <= 0.0 ? 0.16 : 0.16 + 0.84 * finaleSm(age / (uRm > 0.5 ? 3.6 : 1.2));
    level *= 1.0 - 0.3 * finaleSm(uT - 14.0);
    if (uOverride >= 0.0) { level = uOverride; }
    level *= level;
    float3 space = float3(0.003, 0.006, 0.022);
    float3 col = finaleSkyAt(h, level, c0, c1, c2, c3, H);
    float az = atan2(d.x, -d.z);
    // the city's painted clouds, as light on the evening sky (their open sky adds nothing): mirrored round
    // the circle, their horizon on this one, gone into night above. stripFx: from, width, repeats (0: none).
    // Under the horizon the same picture, blurred, is in the water.
    float painted = 0.0;
    float3 strip = float3(0.0);
    if (stripFx.z > 0.5) {
        constexpr sampler stripSampler(filter::linear, mip_filter::linear, address::clamp_to_edge);
        float tri = abs(fract(az * stripFx.z / 12.566370614) * 2.0 - 1.0);
        float up = abs(d.y);
        float2 uv = float2(stripFx.x + stripFx.y * tri, 0.745 * (1.0 - min(up / 0.44, 1.0)));
        strip = skyStrip.sample(stripSampler, uv, bias(d.y < 0.0 ? 3.0 : 0.0)).rgb;
        strip = max(strip - float3(0.07, 0.05, 0.16), 0.0) * 0.14 * level;
        painted = 1.0 - smoothstep(0.198, 0.44, up);
    }
    if (uSpace > 0.5) {
        // in orbit there is no horizon: the glow fades away downwards instead of ending on a line
        col = mix(space, col, finaleSm((d.y + 0.03) / 0.16));
    } else if (d.y >= 0.0) {
        col = finaleSunOnSky(col * (1.0 - 0.22 * painted) + strip * painted * smoothstep(0.0, 0.09, d.y), az, d.y, level, sunData);
    } else {
        // an evening sea: it mirrors the sky's own colours (deeper water looks higher into the sky),
        // dimmer the steeper the view, with drifting glints and the sun's path
        float depth = -d.y;
        float wt = uRm > 0.5 ? 0.0 : uT;
        float wz = 1.0 / (depth + 0.04);
        float midBand = exp(-depth * 4.2);
        float swell = 0.5 + 0.5 * sin(wz * 1.15 - wt * 1.2 + sin(az * 6.0 + wt * 0.35) * 1.4);
        // fine glints, not broad patches: broad ones read as mud
        float sparkle = finaleSkyNoise(float2(az * 110.0 + sin(wz * 0.45 + wt * 0.4) * 0.8, wz * 1.6 - wt * 0.75));
        float glints = smoothstep(0.8, 0.97, sparkle) * (0.4 + 0.6 * swell);
        float3 auroraRefl = mix(auroraA.rgb, auroraB.rgb, 0.45) * uAurora * 0.16 * midBand * (0.55 + 0.45 * swell);
        float share = 0.06 + 0.24 * (0.05 + 0.95 * pow(clamp(1.0 - depth, 0.0, 1.0), 4.0));
        col = float3(0.003, 0.012, 0.034) + finaleSkyAt(depth * 1.15 + 0.012 + (swell - 0.5) * 0.02, level, c0, c1, c2, c3, H) * share
            + c0 * level * 0.08 * midBand * glints
            + finaleSunPath(az, depth, swell, sparkle, level, sunData)
            + auroraRefl;
        col += strip * painted * 0.4 * exp(-depth * 9.0);
        // the web's dark water lies half over all of it (0x020617)
        col = mix(col, float3(0.0006, 0.0018, 0.0086), 0.5);
    }
    // stars: soft round points at a jittered spot in each cell, warm or cool
    float3 g = d * 260.0;
    float3 cell = floor(g);
    float3 off = fract(g) - 0.5 - (float3(finaleSkyHash(cell + 7.0), finaleSkyHash(cell + 13.0), finaleSkyHash(cell + 21.0)) - 0.5) * 0.6;
    float star = step(0.9965, finaleSkyHash(cell)) * (1.0 - smoothstep(0.04, 0.3, length(off))) * (uSpace > 0.5 ? 1.0 : finaleSm((h - 0.02) / 0.18));
    float skyClock = uRm > 0.5 ? 4.0 : uT;
    float tw = 0.6 + 0.4 * sin(skyClock * 2.0 + finaleSkyHash(cell + 3.0) * 40.0);
    float3 tint = mix(float3(1.0, 0.86, 0.7), float3(0.75, 0.85, 1.0), finaleSkyHash(cell + 5.0));
    col += tint * star * tw * 1.3;
    if (uAurora > 0.001 && d.y > 0.12 && d.y < 0.65) {
        float warp = finaleSkyFbm(float2(az * 3.0 + skyClock * 0.04, d.y * 2.0));
        float fold = abs(sin(az * 6.0 + warp * 5.0 + skyClock * 0.15));
        float ribbon = pow(1.0 - fold, 5.0);
        float rays = 0.55 + 0.45 * finaleSkyNoise(float2(az * 140.0, skyClock * 0.6));
        float base = 0.28 + 0.06 * sin(az * 3.0 + warp * 2.0);
        float band = smoothstep(base - 0.04, base + 0.02, d.y) * (1.0 - smoothstep(base + 0.04, base + 0.26, d.y));
        float3 ac = mix(auroraA.rgb, auroraB.rgb, smoothstep(base, base + 0.22, d.y));
        // folded away before the line behind the viewer where its two ends meet
        col += ac * ribbon * rays * band * uAurora * 0.55 * (1.0 - smoothstep(2.4, 3.0, abs(az)));
    }
    _output.color = float4(col, 1.0);
    """

    /// The fractal backdrop: a Mandelbulb in pale starlight blues and whites (#526C91 → #B5D8E8 →
    /// #F2FAFF, rays #DCEFFF) marched inside a sphere, on a plane that faces the camera.
    static let bulb = """
    #pragma transparent
    #pragma arguments
    float4 bulbCenter;
    float4 bulbLook;

    #pragma declaration
    float finaleBulbDE(float3 p, float power, thread float &trap) {
        float3 z = p;
        float dr = 1.0;
        float r = 0.0;
        trap = 10.0;
        for (int i = 0; i < 5; i++) {
            r = length(z);
            if (r > 2.0) { break; }
            float th = acos(clamp(z.y / max(r, 1e-6), -1.0, 1.0)) * power;
            float ph = atan2(z.z, z.x) * power;
            float rp = pow(r, power - 1.0);
            dr = rp * power * dr + 1.0;
            float zr = rp * r;
            z = zr * float3(sin(th) * cos(ph), cos(th), sin(th) * sin(ph)) + p;
            trap = min(trap, dot(z, z));
        }
        return 0.5 * log(max(r, 1e-6)) * r / dr;
    }

    #pragma body
    float3 center = bulbCenter.xyz;
    float radius = bulbCenter.w;
    float spinT = bulbLook.x;
    float alpha = bulbLook.y;
    float power = bulbLook.z;
    if (alpha < 0.003) { discard_fragment(); }
    float3 worldPos = (scn_frame.inverseViewTransform * float4(_surface.position, 1.0)).xyz;
    float3 camPos = scn_frame.inverseViewTransform[3].xyz;
    float3 rd = normalize(worldPos - camPos);
    float3 ro = camPos - center;
    // tangent-plane coordinates round the fractal sun, for soft light rays behind the tooth
    float3 toCenter = -ro;
    float centerDist = length(toCenter);
    float3 centerDir = toCenter / max(centerDist, 0.001);
    float fwdDot = dot(rd, centerDir);
    if (fwdDot <= 0.05) { discard_fragment(); }
    float3 rayRight = normalize(cross(centerDir, float3(0.0, 1.0, 0.0)));
    float3 rayUp = cross(rayRight, centerDir);
    float3 onPlane = rd / fwdDot - centerDir;
    float rx = dot(onPlane, rayRight) * centerDist / max(radius, 0.001);
    float ry = dot(onPlane, rayUp) * centerDist / max(radius, 0.001);
    float rad = length(float2(rx, ry));
    if (rad > 2.35) { discard_fragment(); }
    float ang = atan2(ry, rx);
    // slow colour breathing across slate blue, pale ice and starlight white
    float breath = 0.5 + 0.5 * sin(spinT * 0.65);
    float breath2 = 0.5 + 0.5 * cos(spinT * 0.42 + 1.1);
    float raysA = pow(max(0.5 + 0.5 * sin(ang * 10.0 + spinT * 0.22), 0.0), 3.0);
    float raysB = pow(max(0.5 + 0.5 * sin(ang * 16.0 - spinT * 0.14 + 1.3), 0.0), 4.0);
    float raysC = 0.5 + 0.5 * sin(ang * 6.0 + spinT * 0.09);
    float beams = (0.55 * raysA + 0.45 * raysB) * (0.65 + 0.35 * raysC);
    float rayReach = smoothstep(0.32, 0.85, rad) * (1.0 - smoothstep(0.95, 2.25, rad));
    float halo = exp(-rad * rad * 1.55) * (1.0 - smoothstep(1.5, 2.25, rad));
    float3 rayTint = mix(float3(0.863, 0.937, 1.0), float3(0.949, 0.98, 1.0), breath);
    float3 rayCol = rayTint * (halo * 0.30 + beams * rayReach * 0.52);
    float rayAlpha = clamp(halo * 0.34 + beams * rayReach * 0.42, 0.0, 0.75);
    float b = dot(ro, rd);
    float c = dot(ro, ro) - radius * radius;
    float disc = b * b - c;
    float3 col = float3(0.0);
    float a = 0.0;
    bool hit = false;
    if (disc >= 0.0) {
        float tNear = max(0.0, -b - sqrt(disc));
        float tFar = -b + sqrt(disc);
        float ca = cos(spinT * 0.35), sa = sin(spinT * 0.35);
        float tilt = 0.4 + sin(spinT * 0.2) * 0.2;
        float cb = cos(tilt), sb = sin(tilt);
        float3x3 spinY = float3x3(float3(ca, 0.0, -sa), float3(0.0, 1.0, 0.0), float3(sa, 0.0, ca));
        float3x3 spinX = float3x3(float3(1.0, 0.0, 0.0), float3(0.0, cb, sb), float3(0.0, -sb, cb));
        float3x3 spin = spinY * spinX;
        float t = tNear;
        float trap = 0.0;
        float steps = 0.0;
        for (int i = 0; i < 44; i++) {
            float3 p = spin * ((ro + rd * t) / radius * 1.2);
            float dist = finaleBulbDE(p, power, trap) * radius / 1.2;
            if (dist < 0.003 * t) { hit = true; break; }
            t += dist * 0.9;
            steps += 1.0;
            if (t > tFar) { break; }
        }
        float glow = steps / 44.0;
        if (hit) {
            float3 p = spin * ((ro + rd * t) / radius * 1.2);
            float e = 0.0015 * t / radius;
            float tr;
            float3 n = normalize(float3(
                finaleBulbDE(p + float3(e, 0.0, 0.0), power, tr) - finaleBulbDE(p - float3(e, 0.0, 0.0), power, tr),
                finaleBulbDE(p + float3(0.0, e, 0.0), power, tr) - finaleBulbDE(p - float3(0.0, e, 0.0), power, tr),
                finaleBulbDE(p + float3(0.0, 0.0, e), power, tr) - finaleBulbDE(p - float3(0.0, 0.0, e), power, tr)));
            float3 v = -normalize(spin * rd);
            float3 l = normalize(spin * float3(0.45, 0.8, 0.4));
            float diff = max(dot(n, l), 0.0);
            float rim = pow(max(1.0 - max(dot(n, v), 0.0), 0.0), 3.0);
            float spec = pow(max(dot(reflect(-l, n), v), 0.0), 24.0);
            float ao = 1.0 - glow;
            float3 deepTone = mix(float3(0.322, 0.424, 0.569), float3(0.37, 0.47, 0.62), breath);
            float3 midTone = float3(0.71, 0.847, 0.91);
            float3 brightTone = float3(0.949, 0.98, 1.0);
            float k = clamp(trap * 0.6, 0.0, 1.0);
            float3 base = k < 0.5 ? mix(deepTone, midTone, k * 2.0) : mix(midTone, brightTone, k * 2.0 - 1.0);
            float3 rimTint = mix(float3(0.863, 0.937, 1.0), float3(1.0, 1.0, 1.0), breath2 * 0.24);
            float3 innerLight = float3(0.71, 0.847, 0.91) * glow * (0.12 + 0.14 * breath);
            col = base * (0.32 + 0.68 * diff) * (0.45 + 0.55 * ao) + rimTint * (0.34 * rim + 0.48 * spec) + innerLight;
            a = 1.0;
        } else {
            float3 coronaTint = mix(float3(0.71, 0.847, 0.91), float3(0.863, 0.937, 1.0), breath);
            col = coronaTint * glow * glow * 0.48;
            a = glow;
        }
    }
    // premultiplied, over the starry sky of the opening: mostly solid where it hits (the night still
    // shows through a little), a soft breathing corona and sunbeams around it
    float3 outRgb = hit ? col * 0.8 : (col * a + rayCol);
    float outA = hit ? 0.8 : clamp(a + rayAlpha * 0.35, 0.0, 1.0);
    _output.color = float4(outRgb * alpha, outA * alpha);
    """

    /// The city's reflection in the water: gentle horizontal ripples, crest glints, fading into deep water.
    static let mirror = """
    #pragma transparent
    #pragma body
    float3 wp = (scn_frame.inverseViewTransform * float4(_surface.position, 1.0)).xyz;
    if (wp.y > 0.0) { discard_fragment(); }
    float depth = -wp.y;
    float uT = in.reliefInfo.x;
    float uRm = in.reliefInfo.y;
    float isLight = in.reliefInfo.z;
    float rt = uRm > 0.5 ? 0.0 : uT;
    float w1 = sin(depth * 8.5 + wp.x * 0.45 - rt * 2.1);
    float w2 = sin(depth * 14.5 - wp.x * 0.78 + rt * 1.55);
    float wave = 0.55 * w1 + 0.45 * w2;
    float ripple = 0.72 + 0.28 * wave;
    float depthFade = 1.0 - smoothstep(0.0, 6.2, depth);
    float crest = smoothstep(0.54, 0.96, wave) * depthFade;
    float fade = 0.25 * depthFade * (0.82 + 0.18 * wave);
    float3 refl = _output.color.rgb * ripple + _output.color.rgb * crest * (isLight > 0.5 ? 0.85 : 0.35);
    // over the sea, which shows through where the reflection fades
    _output.color = float4(refl * fade, fade);
    """

    /// Bright enough to bloom: fractal signs grow paler and brighter with depth, catching a cool light
    /// (#DCEFFF) while keeping the city's colours, and glint as they appear (and in the ending's circle).
    static let neon = """
    #pragma arguments
    float4 emblemFx;

    #pragma body
    float depth = emblemFx.x;
    float glint = emblemFx.y;
    float3 base = _output.color.rgb;
    float3 cool = float3(0.86, 0.94, 1.0);
    float lum = dot(base, float3(0.2126, 0.7152, 0.0722));
    float3 tinted = mix(base, max(base, float3(0.08, 0.1, 0.12)) * cool * 1.3 + cool * (0.12 + 0.2 * lum), depth * 0.45);
    float boost = mix(1.42, 2.05, depth);
    _output.color.rgb = tinted * boost + cool * glint * 1.35;
    """

    /// The large sign's face position and view normal, for its light.
    static let badgeGeometry = """
    #pragma varyings
    float3 badgeNormal;
    float2 badgeFace;

    #pragma body
    out.badgeNormal = (scn_node.modelViewTransform * float4(_geometry.normal.xyz, 0.0)).xyz;
    out.badgeFace = _geometry.position.xy;
    """

    /// The large sign: a domed face under a light from up and left, one soft highlight, never white.
    /// The web's ORBIT_FRAG with uSolid.
    static let badge = """
    #pragma arguments
    float badgeGlint;

    #pragma body
    float3 n = normalize(in.badgeNormal);
    // toward the viewer whichever way the outline was wound
    if (n.z < 0.0) { n = -n; }
    n = normalize(n + float3(in.badgeFace * 0.45, 0.0));
    float3 key = normalize(float3(-0.45, 0.6, 0.65));
    float wrap = max(0.0, (dot(n, key) + 0.5) / 1.5);
    float shine = pow(max(0.0, dot(n, normalize(key + float3(0.0, 0.0, 1.0)))), 24.0);
    // its lights fade with it (Reduce Motion fades the sign in and out)
    float3 light = (float3(1.0, 0.9, 0.75) * shine * 0.3 + float3(0.86, 0.94, 1.0) * badgeGlint * 0.45) * _output.color.a;
    float3 col = _output.color.rgb * (0.22 + 1.15 * wrap * wrap) + light;
    _output.color.rgb = min(col, float3(0.82));
    """

    /// Passes local vertex position to surface modifiers (avoids inverseModelTransform per fragment).
    static let localPositionGeometry = """
    #pragma varyings
    float3 localPos;

    #pragma body
    out.localPos = _geometry.position.xyz;
    """

    /// The Clean enamel body: a little warmth on its shaded side, a cool pulse (#DCEFFF) as a piece
    /// clicks in, and the snap's light sweeping across it (#F3FAFF, at most 0.12). The web's
    /// molarBodyClean.
    static let cleanEnamel = """
    #pragma arguments
    float4 molarFx;

    #pragma body
    float3 wp = (scn_frame.inverseViewTransform * float4(_surface.position, 1.0)).xyz;
    float3 lp = in.localPos;
    float3 wn = normalize((scn_frame.inverseViewTransform * float4(_surface.normal, 0.0)).xyz);
    float3 camPos = scn_frame.inverseViewTransform[3].xyz;
    float3 V = normalize(camPos - wp);
    float3 keyDir = normalize(float3(-8.0, 20.0, 30.0));
    float NdotV = clamp(dot(wn, V), 0.0, 1.0);
    float rim = pow(max(1.0 - NdotV, 0.0), 2.2);
    float shaded = pow(clamp(1.0 - max(dot(wn, keyDir), 0.0), 0.0, 1.0), 1.6);
    float3 glow = float3(0.30, 0.20, 0.12) * shaded * 0.06;
    glow += float3(0.716, 0.863, 1.0) * molarFx.x * (0.04 + 0.12 * rim);
    float sweepCoord = lp.x * 0.78 + lp.y * 0.52 + lp.z * 0.25;
    float sd = sweepCoord - molarFx.y;
    glow += float3(0.896, 0.955, 1.0) * exp(-sd * sd * 14.0) * molarFx.z * 0.12;
    _surface.emission.rgb += glow;
    // the studio's bright ceiling lights it from all round: less of that, so its hollows read
    _surface.ambientOcclusion *= 0.3;
    """

    /// The Pristine enamel body: a faint cool edge light (#DCEFFF x 0.06) and the snap's sweep
    /// (#F3FAFF x 0.12). The web's molarBodyPristine.
    static let pristineSweep = """
    #pragma arguments
    float4 molarFx;

    #pragma body
    float3 wp = (scn_frame.inverseViewTransform * float4(_surface.position, 1.0)).xyz;
    float3 lp = in.localPos;
    float3 wn = normalize((scn_frame.inverseViewTransform * float4(_surface.normal, 0.0)).xyz);
    float3 camPos = scn_frame.inverseViewTransform[3].xyz;
    float3 V = normalize(camPos - wp);
    float NdotV = clamp(dot(wn, V), 0.0, 1.0);
    float rim = pow(max(1.0 - NdotV, 0.0), 2.6);
    float sweepCoord = lp.x * 0.78 + lp.y * 0.52 + lp.z * 0.25;
    float sd = sweepCoord - molarFx.y;
    float3 sweep = float3(0.896, 0.955, 1.0) * exp(-sd * sd * 24.0) * molarFx.z * 0.12;
    float3 edge = float3(0.716, 0.863, 1.0) * rim * 0.06;
    _surface.emission.rgb += sweep + edge;
    _surface.ambientOcclusion *= 0.3;
    """

    /// Translucent turquoise-to-ice inner glow in the crystal mountain columns + probe facet catch.
    static let crystalMountain = """
    #pragma arguments
    float4 mountainFx;
    float4 probeLocal;

    #pragma body
    float3 wp = (scn_frame.inverseViewTransform * float4(_surface.position, 1.0)).xyz;
    float3 lp = in.localPos;
    float3 wn = normalize((scn_frame.inverseViewTransform * float4(_surface.normal, 0.0)).xyz);
    float3 camPos = scn_frame.inverseViewTransform[3].xyz;
    float3 V = normalize(camPos - wp);
    float hFrac = clamp((lp.y + 1.1) / 1.6, 0.0, 1.0);
    float NdotV = clamp(abs(dot(wn, V)), 0.0, 1.0);
    float fresnel = pow(max(1.0 - NdotV, 0.0), 2.2);
    float topFace = smoothstep(0.65, 0.95, wn.y);
    float breathe = mountainFx.y > 0.5 ? 0.5 : 0.5 + 0.5 * sin(mountainFx.x * 1.6 - lp.y * 5.0 + lp.x * 2.5);
    float3 deepGlow = float3(0.05, 0.36, 0.52);
    float3 midGlow = float3(0.14, 0.62, 0.72);
    float3 topGlow = float3(0.725, 0.855, 0.918);
    float3 cCol = hFrac < 0.55
        ? mix(deepGlow, midGlow, hFrac / 0.55)
        : mix(midGlow, topGlow, smoothstep(0.55, 0.95, hFrac));
    float3 inner = cCol * (0.11 + 0.28 * fresnel + 0.09 * breathe) * (1.0 - 0.35 * topFace);
    inner += cCol * topFace * (0.07 + 0.14 * hFrac);
    float3 dp = lp - float3(0.0, 0.5, 0.0);
    float peakGlow = exp(-dot(dp, dp) * 3.8);
    inner += float3(0.863, 0.937, 1.0) * peakGlow * (0.24 + 0.45 * mountainFx.z);
    float3 pp = lp - probeLocal.xyz;
    float probeCatch = exp(-dot(pp, pp) * 14.0) * probeLocal.w;
    inner += float3(0.25, 0.92, 0.82) * probeCatch * 0.42;
    _surface.emission.rgb += inner;
    """

    /// Path segment coordinates (0 at lower ledge -> 1 at upper ledge) for the climbing shimmer.
    static let pathGeometry = """
    #pragma varyings
    float pathU;
    float pathRim;

    #pragma body
    // along the tube, from the lower ledge to the upper
    out.pathU = _geometry.texcoords[0].x;
    float3 vp = (scn_node.modelViewTransform * float4(_geometry.position.xyz, 1.0)).xyz;
    float3 vn = normalize((scn_node.modelViewTransform * float4(_geometry.normal.xyz, 0.0)).xyz);
    out.pathRim = clamp(abs(dot(vn, normalize(-vp))), 0.0, 1.0);
    """

    /// Path segment fragment: turns glass to a lit pale blue (#A7D8EC) with a white crest (#F3FAFF)
    /// riding up beside the probe.
    static let pathFragment = """
    #pragma transparent
    #pragma arguments
    float4 pathFx;

    #pragma body
    float vU = in.pathU;
    float vRim = in.pathRim;
    float fill = pathFx.x;
    float shimmer = pathFx.y;
    float headGlow = pathFx.z;
    float alpha = pathFx.w;
    float lit = fill <= 0.001 ? 0.0 : (fill >= 0.999 ? 1.0 : 1.0 - smoothstep(fill - 0.08, fill + 0.02, vU));
    float3 glass = float3(0.75, 0.91, 1.0);
    float3 link = float3(0.655, 0.847, 0.925) * (0.55 + 0.4 * vRim);
    float d = (vU - shimmer) * 6.5;
    float crest = exp(-d * d) * headGlow * (lit > 0.02 || abs(vU - fill) < 0.18 ? 1.0 : 0.0);
    float3 col = mix(glass, link, lit) + float3(0.953, 0.98, 1.0) * crest * 0.9;
    float a = mix(0.30, 1.0, clamp(lit + crest * 0.85, 0.0, 1.0)) * alpha;
    if (a < 0.004) { discard_fragment(); }
    _output.color = float4(col * a, a);
    """

    /// The stardust: swims each mote (the same maths as CityFinale.stardustOffset and
    /// stardustTwinkle, and the web's SWARM_VERT) and turns its quad to face the camera. The morph
    /// weights arrive as the position: x the spread, y the brightness, z the clock (see
    /// stardustGeometry). stardustShape: axis (1: a cusp's school, x z y), mote radius (model units).
    static let stardustGeometry = """
    #pragma arguments
    float4 stardustShape;

    #pragma varyings
    float2 moteCorner;
    float3 moteColor;
    float moteAlpha;

    #pragma body
    float spread = _geometry.position.x;
    float opacity = _geometry.position.y;
    float t = _geometry.position.z;
    float2 corner = _geometry.texcoords[6];
    float size = _geometry.texcoords[5].x;
    float2 rw = _geometry.texcoords[0];
    float2 bf = _geometry.texcoords[1];
    float2 p12 = _geometry.texcoords[2];
    float2 p34 = _geometry.texcoords[3];
    float2 tilt = _geometry.texcoords[4];
    float phi = p12.x + rw.y * t + \(CityFinale.Stardust.surge) * sin(\(CityFinale.Stardust.surgeRate) * t + p12.y);
    float3 p = float3(rw.x * cos(phi), bf.x * sin(bf.y * t + p34.x), rw.x * sin(phi));
    float cx = cos(tilt.x);
    float sx = sin(tilt.x);
    p = float3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
    float cy = cos(tilt.y);
    float sy = sin(tilt.y);
    p = float3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy) * spread;
    float3 local = stardustShape.x > 0.5 ? float3(p.x, p.z, p.y) : p;
    float3 right = normalize((scn_node.inverseModelViewTransform * float4(1.0, 0.0, 0.0, 0.0)).xyz);
    float3 up = normalize((scn_node.inverseModelViewTransform * float4(0.0, 1.0, 0.0, 0.0)).xyz);
    float r = size * stardustShape.y;
    _geometry.position = float4(local + (right * corner.x + up * corner.y) * r, 1.0);
    float s = sin(\(CityFinale.Stardust.twinkleRate) * t + p34.y);
    out.moteCorner = corner;
    out.moteColor = _geometry.color.rgb;
    out.moteAlpha = opacity * (0.55 + 0.45 * s * s);
    """

    /// A mote: a soft round dot with a bright core, added onto what is behind it.
    static let stardustFragment = """
    #pragma transparent
    #pragma body
    float r = length(in.moteCorner);
    if (r > 1.0 || in.moteAlpha < 0.004) { discard_fragment(); }
    float glow = 1.0 - smoothstep(0.0, 1.0, r);
    float core = 1.0 - smoothstep(0.0, 0.3, r);
    _output.color = float4(in.moteColor * (0.45 * glow * glow + 0.9 * core) * in.moteAlpha, 1.0);
    """
}

// MARK: - The scene

/// Builds and runs the 3D finale. Its frame update runs on SceneKit's render thread, reading the
/// time from FinaleSceneClock; everything it shows is a pure function of that time.
final class FinaleScene3D: NSObject, SCNSceneRendererDelegate, @unchecked Sendable {
    /// Test builds only (`--finale-hold=`): the show stands still, so a credits city may stand in full view.
    nonisolated(unsafe) static var testHeld = false
    typealias Vec3 = SIMD3<Double>

    let scene = SCNScene()
    let cameraNode = SCNNode()
    private let camera = SCNCamera()
    private let clock: FinaleSceneClock
    private let request: CityFinaleRequest
    private let cityLength: Double
    private let reducedMotion: Bool
    private let allGold: Bool
    private let atTop: Bool
    private let worldIndex: Int
    private let hostIds: [String]
    private let arts: [CityArt?]

    private let skyMaterial = SCNMaterial()
    /// A city's 3D models, where its ending stands them in place of the pushed-out drawing (sprint S4:
    /// Toronto's city finale at the medium and top tiers). Loaded in init, off the render thread.
    private var modelLibrary: CityModelLibrary?
    /// The flight round the landmarks that opens a city's ending (nil: no models, so no flight).
    private let tour: FinaleTour.Plan?
    /// How long before the show's clock it starts.
    var tourLead: Double { tour?.lead ?? 0 }
    /// What the models add, for the test diary, and what SceneKit should prepare for them before the show.
    private(set) var modelDiary = ""
    private var modelPreparables: [Any] = []
    private var skyFor = -2
    private var sunNow: FinaleSun?
    private var sunWritten: SIMD4<Float>?
    /// Each city's painted evening (the stage's strip), for the cities this show looks at; none on the low level.
    private var skyStrips: [Int: SCNMaterialProperty] = [:]
    private var stripWritten = -2
    private var reliefs: [Int: Relief] = [:]
    /// The cleaned city with its 3D models, for its own show; `reliefs` are the drawings.
    private var standing: Relief?
    /// The grand ending's credits: the 3D city on screen, the next one waiting, and the last one asked for. They
    /// are built off the render thread, one at a time; a city that is late keeps its drawing.
    private var creditsCity: (index: Int, relief: Relief)?
    private var creditsNext: (index: Int, relief: Relief)?
    private var creditsAsked = -1
    private var creditsSeen = -1
    private let creditsBox = FinaleCreditsBox()
    private let reliefRoot = SCNNode()

    private var fractalNodes: [SCNNode] = []
    private var fractalMaterials: [SCNMaterial] = []
    private var fractalLastFx: [SIMD2<Float>] = []
    private var fractalFor = -1
    /// The wormhole to the next city: one node per tooth, one Clean tint per ring, and the Polished accents.
    private var wormholeNodes: [SCNNode] = []
    private var wormholeRingGeos: [SCNGeometry] = []
    private var wormholeAccentGeo: SCNGeometry?
    /// Each city's colour down the wormhole that leads to it (starlight for the way to the Starlight
    /// Sparkle), as on the web.
    private static let wormholeTints: [UInt32] = [0xF87171, 0xC084FC, 0xF472B6, 0xFBBF24, 0x67E8F9]
    private var emblemGeometries: [Int: SCNGeometry] = [:]
    /// The same signs with groove-coloured sides, as stamped on the pieces.
    private var coinEmblemGeometries: [Int: SCNGeometry] = [:]
    private var orbitNodes: [SCNNode] = []

    private let probe = SCNNode()
    private var probeRig: HydraProbeRig?
    private let coinRoot = SCNNode()
    private var coinBuilt = false
    private let coinGlow: SCNNode
    private var coinGlowTinted = false
    /// The stardust, made once: a school round each Pristine or Polished cusp (under the molar, so
    /// they move with it; their fade is given with their brightness, as additive light ignores a
    /// parent's opacity), one round the prize the probe holds up, and the finished tooth's big swarm
    /// (upright, following the molar). A frame sets only their three morph weights.
    private var cuspSchools: [StardustSwarm?] = []
    private let prizeSchool: StardustSwarm?
    private let toothSwarm: StardustSwarm?
    private let rays: SCNNode
    private var flyingCoins: [SCNNode?] = Array(repeating: nil, count: CityFinale.campaignPieces)
    private let flyingRoot = SCNNode()

    private let molar = SCNNode()
    private let molarBody: SCNNode
    private var rootNodes: [SCNNode] = []
    /// The molar's body: Clean enamel, or Pristine once every piece is Pristine and it has snapped.
    private let cleanBody = SCNMaterial()
    private let pristineBody = SCNMaterial()
    private var cuspCoins: [SCNNode?] = Array(repeating: nil, count: CityFinale.campaignPieces)
    private var cuspFinish: [MolarFinish] = Array(repeating: .empty, count: CityFinale.campaignPieces)

    private let mountain = SCNNode()
    private let mountainMaterial = SCNMaterial()
    /// The city's own things drifting through its ending, the mist and settled leaves at the mountain's foot.
    private var drift: FinaleDrift?
    /// A soft light behind the city's large sign, in its own colour.
    private var signGlow: SCNNode?
    /// This city's large sign as a thick badge with a gold edge (not on the low level, which keeps the flat one).
    private var signBadge: SCNNode?
    private var badgeMaterials: [SCNMaterial] = []
    private var badgeGlint: Float = -1
    /// This city's tallest landmarks, small, at the mountain's foot during the climb (not on the low tier,
    /// not in orbit).
    private var footLandmarks: [SCNNode] = []

    /// Where the landmarks at the mountain's foot stand, on the water either side of it (world units):
    /// on a phone held upright in front of the foot and in towards the middle, where the tall view sees
    /// them; less tall (an iPad upright) further out and back by the foot. `tallness` 0...1 between.
    private func footLandmarkSpot(_ i: Int, tallness k: Float) -> SIMD3<Float> {
        let foot = Finale3D.stageWorld(0, Finale3D.mountainFootY, 0)
        let side: Float = i % 2 == 0 ? -1 : 1
        let x = 6.4 + (3.4 - 6.4) * k
        let z = 2.5 + (7.5 - 2.5) * k
        return SIMD3<Float>(Float(foot.x) + side * x, 0, Float(foot.z) + z)
    }
    private var ledgeNodes: [SCNNode] = []
    private var ledgeCoins: [SCNNode?] = Array(repeating: nil, count: CityFinale.campaignPieces)
    /// A faint coin on each ledge still to earn, so the climb reads at a glance which cities are done.
    private var ledgeGhosts: [SCNNode?] = Array(repeating: nil, count: CityFinale.campaignPieces)
    private var pathMaterials: [SCNMaterial] = []
    private let ledgeLit = SCNMaterial()
    private let ledgeDim = SCNMaterial()
    private let summitGlow: SCNNode

    private let bulb: SCNNode
    private let bulbMaterial = SCNMaterial()

    /// The GPU stardust (Sprint 11): a Metal part per part of the show, or Reduce Motion's still pose,
    /// under one node that takes the molar's pose. While either draws, the closed-form swarms stay
    /// hidden; the kill switch puts the rest of the show back on them.
    private let stardustRoot = SCNNode()
    private var gpuParts: [StardustMetalPart] = []
    private var stillParts: [StardustStillParts] = []
    /// Render thread only; the main thread reads `latchedForMain`, which the render thread only tries.
    private var stardustLatched = false
    private let latchedForMain = OSAllocatedUnfairLock(initialState: false)
    private var latchUnpublished = false
    private var gpuOn = false
    private var activePart: StardustMetalPart?
    /// What the test diary says about this show's stardust (made once, as the scene is built).
    private(set) var stardustDiary = ""
    /// The finger on the finale, handed in by CityFinaleView (only ever tried, never waited on).
    let touchMailbox = FinaleTouchMailbox()
    private var touchSeen = FinaleTouchMailbox.State()
    private var touchTaps = 0
    private var touchFirst = true
    private var touchLastHit = SIMD3<Double>.zero
    private var touchVel = SIMD3<Double>.zero
    private var touchLastT = 0.0
    private var lastLens: FinaleLens?
    private var lastPose = FinaleMolarPose(position: .zero, scale: 1, pitch: 0, yaw: 0)
    private var killSwitch = StardustSim.KillSwitchState()
    private var lastFrameTime: TimeInterval = -1
    /// Test builds: the finale's own frame meter, for the diary.
    private let frameMeterOn = AppDiagnostics.isTestBuild
    private var frameMeter = FrameMeter()

    /// Whether a finger can touch the GPU stardust in this show (not under Reduce Motion, not latched).
    /// Main thread; gpuParts never changes after init.
    var stardustTouchable: Bool { !latchedForMain.withLock { $0 } && gpuParts.contains { $0.segment == .ending } }

    /// Everything SceneKit should prepare before the show (shaders compiled off the render thread):
    /// FinaleSceneView hands it to SCNView.prepare.
    var stardustPreparables: [Any] {
        gpuParts.flatMap { $0.geoms as [Any] } + stillParts.map { $0.root as Any }
    }

    /// Has SceneKit prepare the whole show in the background: the scene (every finale shader, the
    /// lighting cube, the reliefs and coins built in init) and the stardust. Preparing only the
    /// stardust left the rest to the first frame, a ~150 ms pause at the start of every finale
    /// (agy review BUG-19). `then` runs on the main thread when it is done.
    func prepare(in view: SCNView, then: @escaping () -> Void) {
        creditsBox.view = view
        // the scene as it stands, the materials the frame update swaps in later, and the stardust
        let swappedIn: [Any] = [ledgeLit, ledgeDim, cleanBody, pristineBody]
        view.prepare([scene as Any] + swappedIn + modelPreparables + (drift?.preparables ?? []) + stardustPreparables) { _ in
            DispatchQueue.main.async { then() }
        }
    }
    private var beadNodes: [SCNNode] = []
    /// The colour each bead node was last given.
    private var beadColors: [UInt32?] = []
    private var balloonNodes: [SCNNode] = []
    private let glowContents: CGImage?

    struct Relief {
        let root: SCNNode
        let material: SCNMaterial
        let neon: Float
        let movers: [(motion: SkylineMotion, node: SCNNode, mirror: SCNNode, rest: SIMD3<Float>, normal: SIMD3<Float>, tangent: SIMD3<Float>, material: SCNMaterial, cx: Double)]
        let mirrors: [(SCNMaterial, SCNMaterial)]
        /// The material of the 3D models that stand still (nil when the ending draws only the drawing).
        let modelMaterial: SCNMaterial?
        /// Switches the models' nodes as the show goes on (nil when the ending draws only the drawing).
        let modelShowing: FinaleCityModels.Showing?
        /// A credits city stands, reflection and all, for as long as it is on screen.
        var credits = false
        var preparables: [Any] = []
        /// The sun this city's sky paints (nil: none, or it is drawn as a flat piece).
        var sun: FinaleSun?
        let written = ReliefWritten()
    }

    /// What a relief's materials were last given, so each value is written only when it changes.
    final class ReliefWritten {
        var time: SIMD4<Float>?
        var burstA: SIMD4<Float>?
        var burstB: SIMD4<Float>?
        var glows: [Float?] = []
        var lightsCopied = false
    }

    /// The picture level this show was built for.
    var qualityTier: QualityTier { request.qualityTier }

    init(request: CityFinaleRequest, clock: FinaleSceneClock) {
        self.request = request
        self.clock = clock
        cityLength = request.kind == .ending ? 0 : CityFinale.end
        reducedMotion = request.reducedMotion
        // gold in every city: every piece Pristine, which earns the surprise and the Pristine body
        allGold = request.finishes.count == CityFinale.campaignPieces && request.finishes.allSatisfy { $0 == .pristine }
        atTop = CityFinale.climbStatus(request.campaign).left == 0
        worldIndex = max(0, min(CityFinale.campaignPieces - 1, request.worldIndex))
        var hosts = CityFinale.hostIds
        if let bonus = request.bonusHostId { hosts[worldIndex] = bonus }
        hostIds = hosts
        arts = hosts.map { CitySkyline.art(forHost: $0) }
        // A city's own show stands its models; the grand ending's credits load theirs as they go (prepareCredits).
        modelLibrary = request.kind != .ending
            ? CitySkylineBuilder.models(forHost: hosts[worldIndex], tier: request.qualityTier, victory: true)
            : nil
        tour = request.bonusHostId == nil
            ? modelLibrary.flatMap { FinaleCityModels.tourPlan(worldIndex: request.worldIndex, library: $0) }
            : nil
        glowContents = glowImage()
        coinGlow = SCNNode()
        prizeSchool = (request.kind == .ending ? nil : schoolKind(request.finishes.indices.contains(request.worldIndex) ? request.finishes[request.worldIndex] : .empty))
            .map { StardustSwarm(kind: $0, axis: 1, reducedMotion: request.reducedMotion) }
        let complete = request.finishes.count == CityFinale.campaignPieces && request.finishes.allSatisfy { $0 != .empty }
        toothSwarm = complete
            ? StardustSwarm(kind: request.finishes.allSatisfy { $0 == .pristine } ? CityFinale.Stardust.tooth : CityFinale.Stardust.toothMixed, axis: 0, reducedMotion: request.reducedMotion)
            : nil
        rays = SCNNode()
        molarBody = SCNNode()
        summitGlow = SCNNode()
        bulb = SCNNode()
        super.init()
        build()
        buildStardust()
    }

    /// The GPU stardust, made before the show (pipelines compiled now, every buffer and slot made):
    /// for every part of the show or for none of them.
    private func buildStardust() {
        let segments: [StardustSim.Segment] = request.kind == .city ? [.city] : (request.kind == .ending ? [.ending] : [.city, .ending])
        let device = MTLCreateSystemDefaultDevice()
        let tier = FinaleStardustTier.choose(device: device)
        // the test diary's line: what was chosen, and the heat and Low Power Mode it was chosen from
        func note(_ what: String) {
            guard AppDiagnostics.isTestBuild else { return }
            let info = ProcessInfo.processInfo
            let forced = FinaleStardustTier.forcedChoice.map { $0 == .gpu ? "; forced by --stardust=gpu" : "; forced by --stardust=closed" } ?? ""
            stardustDiary = "stardust \(what) (tier \(tier?.rawValue ?? "none"); heat \(AppDiagnostics.name(info.thermalState)), low power \(info.isLowPowerModeEnabled ? "on" : "off")\(forced))"
        }
        guard let tier, let device else {
            note(device == nil ? "closed form: no Metal" : "closed form: hot, forced or unsupported")
            return
        }
        if reducedMotion {
            stillParts = segments.map { StardustStillParts(segment: $0, worldIndex: worldIndex, finishes: request.finishes, tier: tier, signIndex: request.signIndex) }
            for p in stillParts { stardustRoot.addChildNode(p.root) }
            note("still pose (Reduce Motion)")
        } else {
            let parts = segments.compactMap { StardustMetalPart(device: device, segment: $0, worldIndex: worldIndex, finishes: request.finishes, tier: tier, signIndex: request.signIndex) }
            guard parts.count == segments.count else {
                note("closed form: Metal setup failed")
                return
            }
            gpuParts = parts
            for p in parts { stardustRoot.addChildNode(p.node) }
            note("gpu, \(parts.map { $0.layout.count }.max() ?? 0) motes on \(device.name)")
        }
        scene.rootNode.addChildNode(stardustRoot)
    }

    private func finish(_ i: Int) -> MolarFinish {
        i >= 0 && i < request.finishes.count ? request.finishes[i] : .empty
    }

    // MARK: Building

    private func build() {
        scene.background.contents = PlatformColor.black
        // a soft studio for the enamel and the probe to reflect: warm softboxes over a dark floor (as
        // the web's RoomEnvironment)
        scene.lightingEnvironment.contents = studioImage()
        scene.lightingEnvironment.intensity = 1.1

        camera.zNear = 0.1
        camera.zFar = 900
        camera.projectionDirection = .vertical
        camera.wantsHDR = true
        camera.wantsExposureAdaptation = false
        camera.bloomIntensity = CGFloat(AppFeel.finaleBloom(tier: request.qualityTier))
        camera.bloomThreshold = 1.0
        camera.bloomBlurRadius = 10
        cameraNode.camera = camera
        scene.rootNode.addChildNode(cameraNode)

        // lights for the solid things on the stage
        let ambient = SCNLight()
        ambient.type = .ambient
        ambient.color = RenderBridge.color(hex: 0x8090B0)
        ambient.intensity = 320
        let ambientNode = SCNNode()
        ambientNode.light = ambient
        scene.rootNode.addChildNode(ambientNode)
        for (hex, intensity, pos) in [(UInt32(0xFFF2D6), CGFloat(1900), SIMD3<Float>(-8, 20, 30)), (0x67E8F9, 900, SIMD3<Float>(14, 6, -10))] {
            let light = SCNLight()
            light.type = .directional
            light.color = RenderBridge.color(hex: hex)
            light.intensity = intensity
            let node = SCNNode()
            node.light = light
            node.simdPosition = pos
            node.simdLook(at: SIMD3<Float>(0, 0, 0))
            scene.rootNode.addChildNode(node)
        }

        // far: the sky dome
        let dome = SCNSphere(radius: 400)
        dome.segmentCount = 96
        skyMaterial.lightingModel = .constant
        skyMaterial.cullMode = .front
        skyMaterial.writesToDepthBuffer = false
        skyMaterial.readsFromDepthBuffer = false
        skyMaterial.shaderModifiers = [.geometry: FinaleShaders.skyGeometry, .fragment: FinaleShaders.sky]
        loadSkyStrips()
        dome.materials = [skyMaterial]
        let domeNode = SCNNode(geometry: dome)
        domeNode.simdPosition = SIMD3<Float>(0, 0, 60)
        domeNode.renderingOrder = -10
        domeNode.categoryBitMask = 2
        scene.rootNode.addChildNode(domeNode)
        setSky(-1, aurora: 0, t: 0, override: 1)

        // The water is the dome below the horizon; only the city is mirrored in it (each relief has
        // an upside-down copy, as on the web), so the molar and the mountain stand above it.

        scene.rootNode.addChildNode(reliefRoot)
        buildProbe()
        buildCoinAndRays()
        buildMolar()
        buildWormhole()
        buildMountain()
        if request.kind != .ending {
            let foot = Finale3D.stageWorld(0, Finale3D.mountainFootY, 0)
            func f(_ v: Finale3D.Vec3) -> SIMD3<Float> { SIMD3<Float>(Float(v.x), Float(v.y), Float(v.z)) }
            // the ring's frame, as Finale3D.wormholeTeeth lays its teeth out
            let axis = Finale3D.Wormhole.axis
            let across = Finale3D.Vec3(1, 0, 0)
            let up = Finale3D.Vec3(axis.y * across.z - axis.z * across.y, axis.z * across.x - axis.x * across.z, axis.x * across.y - axis.y * across.x)
            let center = Finale3D.wormholeCenter()
            drift = request.bonusHostId == nil ? FinaleDrift(
                cityIndex: worldIndex, nextIndex: CityFinale.climbStatus(request.campaign).next,
                tier: request.qualityTier, reducedMotion: reducedMotion,
                mountainFoot: f(foot), mistTint: SIMD3<Float>(1.0, 0.52, 0.28),
                ring: FinaleDrift.Ring(center: f(center), axis: f(axis), across: f(across), up: f(up),
                                       window: f(center + axis * Finale3D.wormholeWindowDistance()))
            ) : nil
            if let drift { scene.rootNode.addChildNode(drift.root) }
            if let art = arts[worldIndex] { _ = FinaleEmblemOutline.points(request.signIndex, art: art) }
            let glow = glowNode(arts[worldIndex]?.emblem.first?.colorHex ?? CityFinale.Look.starlight, size: 1)
            glow.isHidden = true
            glow.renderingOrder = 6
            scene.rootNode.addChildNode(glow)
            signGlow = glow
            if request.qualityTier != .low { buildBadge() }
        }
        buildBulb()
        buildShowProps()
        // the ending's circling signs: their own colours with a still, cool glint, set once (they only
        // show in the ending's last scene; the web's orbit material does the same)
        let orbitGlint = NSValue(scnVector4: SCNVector4(0, 0.2, 0, 0))
        for i in 0..<CityFinale.campaignPieces {
            let node = SCNNode()
            node.geometry = emblemGeometry(i)
            node.geometry?.firstMaterial?.setValue(orbitGlint, forKey: "emblemFx")
            node.isHidden = true
            orbitNodes.append(node)
            scene.rootNode.addChildNode(node)
        }
        // Every relief the show will need, built now (this runs off the main thread, before the show
        // starts) rather than on the render thread at each credit of the ending.
        if request.kind != .ending, modelLibrary != nil { standing = makeRelief(worldIndex, models: true) }
        if request.kind != .city {
            for i in 0..<CityFinale.campaignPieces { _ = relief(i) }
        } else if standing == nil {
            _ = relief(worldIndex)
        }
        prebuild()
    }

    private func appendFractalNode(index: Int) {
        let mat = SCNMaterial()
        mat.lightingModel = .constant
        mat.isDoubleSided = true
        mat.shaderModifiers = [.fragment: FinaleShaders.neon]
        mat.setValue(NSValue(scnVector4: SCNVector4(0, 0, 0, 0)), forKey: "emblemFx")
        let copy = emblemGeometry(index)?.copy() as? SCNGeometry
        copy?.materials = [mat]
        let n = SCNNode(geometry: copy)
        n.renderingOrder = 7
        n.isHidden = true
        fractalNodes.append(n)
        fractalMaterials.append(mat)
        fractalLastFx.append(SIMD2<Float>(-1, -1))
        scene.rootNode.addChildNode(n)
    }

    /// Everything the show would otherwise create on a beat (the coins, the fractal's copies).
    private func prebuild() {
        if request.kind != .ending {
            coinRoot.addChildNode(coinNode(worldIndex, finish: finish(worldIndex) == .empty ? .clean : finish(worldIndex)))
            coinBuilt = true
            let count = Finale3D.emblemFractalNodes(worldIndex).count
            fractalFor = worldIndex
            for _ in 0..<count {
                appendFractalNode(index: worldIndex)
            }
        }
        for i in 0..<CityFinale.campaignPieces where finish(i) != .empty {
            let c = coinNode(i, finish: finish(i))
            c.isHidden = true
            cuspCoins[i] = c
            cuspFinish[i] = finish(i)
            molar.addChildNode(c)
        }
        // The climb's ledge coins and the ending's flying coins, built hidden up front too (the
        // frame update only shows them), so no geometry is made on the render thread mid-show.
        for i in 0..<CityFinale.campaignPieces where i == worldIndex || finish(i) != .empty {
            let c = coinNode(i, finish: finish(i) == .empty ? .clean : finish(i))
            c.isHidden = true
            ledgeCoins[i] = c
            mountain.addChildNode(c)
        }
        if request.kind != .ending {
            for i in 0..<CityFinale.campaignPieces where i != worldIndex {
                let g = coinNode(i, finish: .clean)
                g.isHidden = true
                g.opacity = 0.24
                ledgeGhosts[i] = g
                mountain.addChildNode(g)
            }
        }
        if request.kind != .city {
            for i in 0..<CityFinale.campaignPieces {
                let c = coinNode(i, finish: finish(i) == .empty ? .clean : finish(i))
                c.isHidden = true
                flyingCoins[i] = c
                flyingRoot.addChildNode(c)
            }
        }
    }

    private func glowNode(_ hex: UInt32, size: CGFloat) -> SCNNode {
        let plane = SCNPlane(width: size, height: size)
        let m = SCNMaterial()
        m.lightingModel = .constant
        m.diffuse.contents = glowContents
        m.multiply.contents = RenderBridge.color(hex: hex)
        m.blendMode = .add
        m.writesToDepthBuffer = false
        m.isDoubleSided = true
        plane.materials = [m]
        let node = SCNNode(geometry: plane)
        node.constraints = [SCNBillboardConstraint()]
        node.categoryBitMask = 2
        node.renderingOrder = 9
        return node
    }

    private static let haloOpacity: CGFloat = 0.45
    private var probeHalo: SCNNode?

    private func buildProbe() {
        let rig = ProceduralMeshBuilder.buildHydraProbe()
        probeRig = rig
        if request.bonusHostId != nil {
            let foils = HydraFoils(inlays: request.inlays)
            foils.wings.isHidden = false
            rig.hullNode.addChildNode(foils.wings)
        }
        let craft = rig.rootNode
        craft.name = "craft"
        probe.addChildNode(craft)
        let halo = glowNode(0x5EEAD4, size: 3.4)
        halo.opacity = Self.haloOpacity
        probe.addChildNode(halo)
        probeHalo = halo
        probe.isHidden = true
        scene.rootNode.addChildNode(probe)
    }

    private func pbr(_ m: SCNMaterial, hex: UInt32, metal: CGFloat, rough: CGFloat) {
        m.lightingModel = .physicallyBased
        m.diffuse.contents = RenderBridge.color(hex: hex)
        m.metalness.contents = metal
        m.roughness.contents = rough
    }

    /// A city's sign as a thin solid with its own colours, round 0,0, about one unit each way. Its
    /// sides are a darker shade of each colour, or (`stamped`, for the pieces) the groove colour.
    private func emblemGeometry(_ index: Int, stamped: Bool = false) -> SCNGeometry? {
        if let g = stamped ? coinEmblemGeometries[index] : emblemGeometries[index] { return g }
        guard index >= 0, index < arts.count, let art = arts[index] else { return nil }
        let groove = FinaleLook.linear(CityFinale.Look.groove)
        var pos: [Float] = []
        var nor: [Float] = []
        var col: [Float] = []
        let depth = 0.14
        for (k, piece) in SolidSigns.pieces(index == worldIndex ? request.signIndex : index, drawn: art.emblem).enumerated() {
            let c = FinaleLook.linear(piece.colorHex)
            let z = Float(depth / 2 + Double(k) * 0.004)
            let t = piece.triangles
            var i = 0
            while i + 5 < t.count {
                for v in 0..<3 {
                    pos += [Float(t[i + v * 2]), Float(t[i + v * 2 + 1]), z]
                    nor += [0, 0, 1]
                    col += [c.x, c.y, c.z, 1]
                }
                i += 6
            }
            for (x1, y1, x2, y2) in boundaryEdges(t) {
                let len = max(1e-9, hypot(x2 - x1, y2 - y1))
                let nx = Float((y2 - y1) / len)
                let ny = Float(-(x2 - x1) / len)
                let back = Float(-depth / 2)
                for (x, y, zz) in [(x1, y1, z), (x2, y2, z), (x2, y2, back), (x1, y1, z), (x2, y2, back), (x1, y1, back)] {
                    pos += [Float(x), Float(y), zz]
                    nor += [nx, ny, 0]
                    col += stamped ? [groove.x, groove.y, groove.z, 1] : [c.x * 0.6, c.y * 0.6, c.z * 0.6, 1]
                }
            }
        }
        guard let g = makeGeometry(positions: pos, normals: nor, colors: col) else { return nil }
        let m = SCNMaterial()
        m.lightingModel = .constant
        m.isDoubleSided = true
        m.shaderModifiers = [.fragment: FinaleShaders.neon]
        m.setValue(NSValue(scnVector4: SCNVector4(0, 0, 0, 0)), forKey: "emblemFx")
        g.materials = [m]
        if stamped { coinEmblemGeometries[index] = g } else { emblemGeometries[index] = g }
        return g
    }

    /// The city's sign as a thick, glossy badge: each shape extruded with its own gold edge (SolidSigns).
    private func buildBadge() {
        let shapes = SolidSigns.shapes(request.signIndex)
        guard !shapes.isEmpty else { return }
        func material(_ hex: UInt32) -> SCNMaterial {
            let m = SCNMaterial()
            m.lightingModel = .constant
            m.isDoubleSided = true
            m.diffuse.contents = RenderBridge.color(hex: hex)
            m.shaderModifiers = [.geometry: FinaleShaders.badgeGeometry, .fragment: FinaleShaders.badge]
            m.setValue(NSNumber(value: Float(0)), forKey: "badgeGlint")
            badgeMaterials.append(m)
            return m
        }
        let gold = material(SolidSigns.goldHex)
        let side = material(SolidSigns.sideHex)
        let root = SCNNode()
        func add(_ outlines: [[SIMD2<Double>]], color: SCNMaterial, depth: Double, z: Double, bevel: Double) {
            for outline in outlines {
                guard let first = outline.first else { continue }
                #if canImport(UIKit)
                let path = UIBezierPath()
                path.move(to: CGPoint(x: first.x, y: first.y))
                for p in outline.dropFirst() { path.addLine(to: CGPoint(x: p.x, y: p.y)) }
                #else
                let path = NSBezierPath()
                path.move(to: CGPoint(x: first.x, y: first.y))
                for p in outline.dropFirst() { path.line(to: CGPoint(x: p.x, y: p.y)) }
                #endif
                path.close()
                path.flatness = 0.002
                let shape = SCNShape(path: path, extrusionDepth: CGFloat(depth))
                shape.chamferMode = .front
                shape.chamferRadius = CGFloat(bevel)
                // front, back, sides, front edge, back edge
                shape.materials = [color, side, side, gold, side]
                let node = SCNNode(geometry: shape)
                node.simdPosition.z = Float(z)
                root.addChildNode(node)
            }
        }
        // a shape lying on another stands proud of it by a little more than the edge, so its own edge shows
        let levels = SolidSigns.levels(shapes)
        let step = SolidSigns.bevel + 0.004
        for (shape, level) in zip(shapes, levels) {
            add([shape.outline], color: material(shape.colorHex), depth: SolidSigns.depth + Double(level) * step, z: Double(level) * step / 2, bevel: SolidSigns.bevel)
        }
        let top = SolidSigns.depth / 2 + Double(levels.max() ?? 0) * step
        add(SolidSigns.lines(request.signIndex), color: gold, depth: 0.006, z: top, bevel: 0)
        root.isHidden = true
        scene.rootNode.addChildNode(root)
        signBadge = root
        modelPreparables.append(root)
    }

    /// A finish as enamel (never metal): `CityFinale.finishEnamel`, with black emission.
    private func enamel(_ m: SCNMaterial, _ finish: MolarFinish) {
        let e = CityFinale.finishEnamel(finish)
        pbr(m, hex: e.base, metal: 0, rough: CGFloat(e.roughness))
        // under the stage's lamps the pale enamel burnt to plain white, and the tooth lost its shape
        m.diffuse.intensity = 0.52
        m.clearCoat.contents = e.clearCoat
        m.clearCoatRoughness.contents = e.clearCoatRoughness
        m.emission.contents = PlatformColor.black
    }

    /// A piece: a short enamel disc in its finish with the city's sign stamped on both faces
    /// (standing just proud of the enamel, its sides the groove colour).
    private func coinNode(_ index: Int, finish: MolarFinish) -> SCNNode {
        let node = SCNNode()
        let body = SCNCylinder(radius: 1, height: 0.16)
        body.radialSegmentCount = 48
        let m = SCNMaterial()
        enamel(m, finish)
        body.materials = [m]
        let bodyNode = SCNNode(geometry: body)
        bodyNode.simdEulerAngles = SIMD3<Float>(Float.pi / 2, 0, 0)
        node.addChildNode(bodyNode)
        if let emblem = emblemGeometry(index, stamped: true)?.copy() as? SCNGeometry {
            let plain = SCNMaterial()
            plain.lightingModel = .constant
            plain.isDoubleSided = true
            emblem.materials = [plain]
            for side: Float in [1, -1] {
                let face = SCNNode(geometry: emblem)
                face.simdScale = SIMD3<Float>(repeating: 0.62)
                face.simdPosition = SIMD3<Float>(0, 0, 0.07 * side)
                if side < 0 { face.simdEulerAngles = SIMD3<Float>(0, Float.pi, 0) }
                node.addChildNode(face)
            }
        }
        return node
    }

    private func buildCoinAndRays() {
        scene.rootNode.addChildNode(coinRoot)
        scene.rootNode.addChildNode(flyingRoot)
        let glow = glowNode(CityFinale.finishGlow(.clean).color, size: 1)
        coinGlow.addChildNode(glow)
        coinGlow.isHidden = true
        scene.rootNode.addChildNode(coinGlow)
        // the held prize's school and the finished tooth's swarm (the cusps' are made with the molar)
        if let school = prizeSchool { scene.rootNode.addChildNode(school.node) }
        if let swarm = toothSwarm { scene.rootNode.addChildNode(swarm.node) }
        // rays that fade out along their length
        var pos: [Float] = []
        var col: [Float] = []
        for k in 0..<12 {
            let a = Float.pi * 2 * Float(k) / 12
            let w: Float = 0.07
            pos += [0, 0, 0, cos(a - w), sin(a - w), 0, cos(a + w), sin(a + w), 0]
            col += [1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0]
        }
        let nor = [Float](repeating: 0, count: pos.count)
        if let g = makeGeometry(positions: pos, normals: nor, colors: col) {
            let m = SCNMaterial()
            m.lightingModel = .constant
            m.multiply.contents = RenderBridge.color(hex: CityFinale.Look.rays)
            m.blendMode = .add
            m.transparency = CGFloat(CityFinale.Look.raysPeak)
            m.writesToDepthBuffer = false
            m.isDoubleSided = true
            g.materials = [m]
            rays.geometry = g
        }
        rays.isHidden = true
        rays.renderingOrder = 8
        scene.rootNode.addChildNode(rays)
    }

    private func buildMolar() {
        // Clean enamel while it assembles (and for a tooth of mixed pieces); Pristine enamel after an
        // all-Pristine snap
        enamel(cleanBody, .clean)
        cleanBody.shaderModifiers = [.geometry: FinaleShaders.localPositionGeometry, .surface: FinaleShaders.cleanEnamel]
        cleanBody.setValue(NSValue(scnVector4: SCNVector4(0, -3, 0, 0)), forKey: "molarFx")
        enamel(pristineBody, .pristine)
        pristineBody.shaderModifiers = [.geometry: FinaleShaders.localPositionGeometry, .surface: FinaleShaders.pristineSweep]
        pristineBody.setValue(NSValue(scnVector4: SCNVector4(0, -3, 0, 0)), forKey: "molarFx")
        if let g = meshGeometry(Finale3D.prizeMolarMesh()) {
            g.materials = [cleanBody]
            molarBody.geometry = g
        }
        molar.addChildNode(molarBody)
        for side in [-1.0, 1.0] {
            guard let g = meshGeometry(Finale3D.molarRootMesh(side: side)) else { continue }
            g.materials = [cleanBody]
            let n = SCNNode(geometry: g)
            rootNodes.append(n)
            molar.addChildNode(n)
        }
        // each socket: a dark recess with a matte lip
        let socketMat = SCNMaterial()
        pbr(socketMat, hex: CityFinale.Look.recess, metal: 0, rough: 0.18)
        socketMat.clearCoat.contents = 1.0
        let bezelMat = SCNMaterial()
        pbr(bezelMat, hex: CityFinale.Look.crownEdge, metal: 0, rough: 0.7)
        for i in 0..<CityFinale.campaignPieces {
            let top = Finale3D.molarCuspTop(i)
            let r = CGFloat(CityFinale.Molar.cuspRadius * 0.98)
            let socket = SCNCylinder(radius: r, height: 0.12 * r)
            socket.radialSegmentCount = 40
            socket.materials = [socketMat]
            let sNode = SCNNode(geometry: socket)
            sNode.simdEulerAngles = SIMD3<Float>(Float.pi / 2, 0, 0)
            sNode.simdPosition = SIMD3<Float>(Float(top.x), Float(top.y), Float(top.z - 0.02))
            let bezel = SCNTorus(ringRadius: r * 1.04, pipeRadius: 0.09 * r)
            bezel.materials = [bezelMat]
            let bNode = SCNNode(geometry: bezel)
            bNode.simdEulerAngles = SIMD3<Float>(Float.pi / 2, 0, 0)
            bNode.simdPosition = SIMD3<Float>(Float(top.x), Float(top.y), Float(top.z + 0.012))
            molar.addChildNode(sNode)
            molar.addChildNode(bNode)
            // a Pristine or Polished piece's school swims just above it
            let school = schoolKind(finish(i)).map { StardustSwarm(kind: $0, axis: 1, reducedMotion: reducedMotion) }
            if let school {
                school.node.simdPosition = SIMD3<Float>(Float(top.x), Float(top.y), Float(top.z + CityFinale.Stardust.cuspLift))
                molar.addChildNode(school.node)
            }
            cuspSchools.append(school)
        }
        molar.isHidden = true
        scene.rootNode.addChildNode(molar)
    }

    /// The wormhole to the next city: rings of little Clean teeth, every third one Polished, crowns
    /// pointing in (Finale3D places every tooth; the window at the far end is drawn by the 2D layer).
    /// A faint light of their own keeps them readable in the dark tunnel.
    private func buildWormhole() {
        guard request.kind != .ending, let base = meshGeometry(Finale3D.wormholeToothMesh()) else { return }
        let next = CityFinale.climbStatus(request.campaign).next
        let tint: UInt32 = next >= 0 && next < Self.wormholeTints.count ? Self.wormholeTints[next] : CityFinale.Look.starlight
        func mix(_ a: UInt32, _ b: UInt32, _ k: Double) -> UInt32 {
            func ch(_ v: UInt32, _ s: UInt32) -> Double { Double((v >> s) & 255) }
            func m(_ s: UInt32) -> UInt32 { UInt32((ch(a, s) + (ch(b, s) - ch(a, s)) * k).rounded()) << s }
            return m(16) | m(8) | m(0)
        }
        let accent = SCNMaterial()
        enamel(accent, .polished)
        // the web's own light: the tooth's full colour at 0.16 (mixed toward black in screen colours it was a tenth of that)
        accent.emission.contents = RenderBridge.color(hex: CityFinale.finishEnamel(.polished).base)
        accent.emission.intensity = 0.16
        if let g = base.copy() as? SCNGeometry {
            g.materials = [accent]
            wormholeAccentGeo = g
        }
        let clean = CityFinale.finishEnamel(.clean)
        for k in 0...(Finale3D.Wormhole.rings + 1) {
            let depth = min(1, Double(k) / Double(Finale3D.Wormhole.rings))
            let shade = mix(clean.base, tint, 0.6 * depth)
            let mat = SCNMaterial()
            enamel(mat, .clean)
            mat.diffuse.contents = RenderBridge.color(hex: shade)
            mat.emission.contents = RenderBridge.color(hex: shade)
            mat.emission.intensity = 0.16
            if let g = base.copy() as? SCNGeometry {
                g.materials = [mat]
                wormholeRingGeos.append(g)
            }
        }
        for _ in 0..<(Finale3D.Wormhole.teeth * (Finale3D.Wormhole.rings + 2)) {
            let n = SCNNode()
            n.isHidden = true
            scene.rootNode.addChildNode(n)
            wormholeNodes.append(n)
        }
    }

    /// The wormhole's teeth, each crown turned toward the tunnel's middle.
    private func placeWormhole(_ t: Double) {
        let teeth = Finale3D.wormholeTeeth(t, reducedMotion: reducedMotion)
        for (i, node) in wormholeNodes.enumerated() {
            guard i < teeth.count, teeth[i].scale > 1e-4, !wormholeRingGeos.isEmpty else {
                node.isHidden = true
                continue
            }
            let w = teeth[i]
            let geo = w.accent ? wormholeAccentGeo : wormholeRingGeos[min(w.ring, wormholeRingGeos.count - 1)]
            if node.geometry !== geo { node.geometry = geo }
            // y = z x x keeps the frame right-handed (crown along z, roots spreading along x)
            let x = SIMD3<Float>(w.tangent) * Float(w.scale)
            let z = SIMD3<Float>(w.inward) * Float(w.scale)
            let y = simd_cross(SIMD3<Float>(w.inward), SIMD3<Float>(w.tangent)) * Float(w.scale)
            node.simdTransform = float4x4(
                SIMD4<Float>(x, 0),
                SIMD4<Float>(y, 0),
                SIMD4<Float>(z, 0),
                SIMD4<Float>(SIMD3<Float>(w.pos), 1)
            )
            node.isHidden = false
        }
    }

    private func buildMountain() {
        // a spire of hexagonal crystal columns, deep teal below and pale ice-blue at the peak, baked into one mesh
        var pos: [Float] = []
        var nor: [Float] = []
        var col: [Float] = []
        let ramp: (UInt32, UInt32, UInt32)
        switch request.bonusHostId {
        case "geyser_reef": ramp = (0x062D58, 0x13B09D, 0xDEFFF1)
        case "prism_vault": ramp = (0x281644, 0x9552DB, 0xFFDDFB)
        case "lantern_canals": ramp = (0x360F46, 0xE26638, 0xFFEFBA)
        default: ramp = (0x1E1B4B, 0x0E7490, CityFinale.Look.summitCrystal)
        }
        let deep = FinaleLook.linear(ramp.0)
        let sea = FinaleLook.linear(ramp.1)
        let ivory = FinaleLook.linear(ramp.2)
        let bottom = Finale3D.mountainFootY - 0.3
        for (i, c) in Finale3D.mountainColumns().enumerated() {
            let f = Float(c.height)
            var base = f < 0.55 ? deep + (sea - deep) * (f / 0.55) : sea + (ivory - sea) * Float(CityFinale.smooth01(Double(f - 0.55) / 0.35))
            if (UInt64(i) &* 2_654_435_761) % (1 << 32) % 17 == 0 { base *= 1.7 }
            let r = Float(c.radius)
            let x0 = Float(c.x)
            let z0 = Float(c.z)
            let top = Float(c.top)
            let bot = Float(bottom)
            // corners pointing along ±z, as the web's six-sided cylinder
            let corners: [SIMD2<Float>] = (0..<6).map { k in
                let a = Float.pi / 3 * Float(k)
                return SIMD2<Float>(x0 + r * sin(a), z0 + r * cos(a))
            }
            let side = base * 0.6
            for k in 0..<6 {
                let a = corners[k]
                let b = corners[(k + 1) % 6]
                let mid = (a + b) * 0.5 - SIMD2<Float>(x0, z0)
                let n = simd_normalize(mid)
                for (p, y) in [(a, top), (b, bot), (b, top), (a, top), (a, bot), (b, bot)] {
                    pos += [p.x, y, p.y]
                    nor += [n.x, 0, n.y]
                    col += [side.x, side.y, side.z, 1]
                }
            }
            for k in 0..<6 {
                let a = corners[k]
                let b = corners[(k + 1) % 6]
                for p in [SIMD2<Float>(x0, z0), a, b] {
                    pos += [p.x, top, p.y]
                    nor += [0, 1, 0]
                    col += [base.x, base.y, base.z, 1]
                }
            }
        }
        if let g = makeGeometry(positions: pos, normals: nor, colors: col) {
            pbr(mountainMaterial, hex: 0xFFFFFF, metal: 0.1, rough: 0.32)
            mountainMaterial.emission.contents = PlatformColor.black
            mountainMaterial.shaderModifiers = [.geometry: FinaleShaders.localPositionGeometry, .surface: FinaleShaders.crystalMountain]
            mountainMaterial.setValue(NSValue(scnVector4: SCNVector4(0, reducedMotion ? 1 : 0, 0, 0)), forKey: "mountainFx")
            mountainMaterial.setValue(NSValue(scnVector4: SCNVector4(0, 0, 0, 0)), forKey: "probeLocal")
            // While the mountain fades in (22.0-22.5 s) it is see-through; drawn plainly, every hidden
            // column face inside it is blended too, and on an iPhone 16 Pro that ran ~12 frames at 30 fps
            // and closed the stardust (measured 2026-12-18). One layer draws only the faces in front.
            mountainMaterial.transparencyMode = .singleLayer
            g.materials = [mountainMaterial]
            mountain.addChildNode(SCNNode(geometry: g))
        }
        // climbed: pale enamel with a faint cool light of its own (#9DDBF4 x 0.14)
        pbr(ledgeLit, hex: CityFinale.Look.ledge, metal: 0, rough: 0.5)
        // under a full key light the pale enamel burnt to plain white
        ledgeLit.diffuse.intensity = 0.55
        ledgeLit.shaderModifiers = [.surface: "#pragma body\n_surface.ambientOcclusion *= 0.3;"]
        ledgeLit.emission.contents = RenderBridge.color(hex: CityFinale.Look.ledgeGlow)
        ledgeLit.emission.intensity = 0.1
        ledgeDim.lightingModel = .constant
        ledgeDim.diffuse.contents = RenderBridge.color(hex: 0xE0F2FE)
        ledgeDim.transparency = 0.32
        ledgeDim.writesToDepthBuffer = false
        for i in 0..<CityFinale.campaignPieces {
            let l = Finale3D.ledge(i)
            let cyl = SCNCylinder(radius: 0.13, height: 0.05)
            cyl.radialSegmentCount = 6
            let n = SCNNode(geometry: cyl)
            n.simdPosition = SIMD3<Float>(Float(l.x), Float(l.y - 0.085), Float(l.z))
            ledgeNodes.append(n)
            mountain.addChildNode(n)
        }
        let stops = [Finale3D.ledge(-1)] + (0..<CityFinale.campaignPieces).map { Finale3D.ledge($0) } + [Finale3D.ledge(CityFinale.campaignPieces)]
        let columns = Finale3D.mountainColumns()
        for k in 0..<(stops.count - 1) {
            let pm = SCNMaterial()
            pm.lightingModel = .constant
            pm.blendMode = .alpha
            pm.writesToDepthBuffer = false
            pm.shaderModifiers = [.geometry: FinaleShaders.pathGeometry, .fragment: FinaleShaders.pathFragment]
            pm.setValue(NSValue(scnVector4: SCNVector4(0, 0, 0, 1)), forKey: "pathFx")
            pathMaterials.append(pm)
            let points = FinaleClimbPath.stretch(SIMD3(stops[k].x, stops[k].y, stops[k].z), SIMD3(stops[k + 1].x, stops[k + 1].y, stops[k + 1].z), columns: columns)
            let tube = tubeGeometry(points, radius: FinaleClimbPath.radius)
            tube.materials = [pm]
            let n = SCNNode(geometry: tube)
            n.renderingOrder = 6
            mountain.addChildNode(n)
        }
        mountain.isHidden = true
        scene.rootNode.addChildNode(mountain)
        summitGlow.addChildNode(glowNode(CityFinale.Look.starlight, size: 1))
        summitGlow.isHidden = true
        scene.rootNode.addChildNode(summitGlow)
    }

    private func buildBulb() {
        bulbMaterial.lightingModel = .constant
        bulbMaterial.blendMode = .alpha
        bulbMaterial.writesToDepthBuffer = false
        bulbMaterial.readsFromDepthBuffer = false
        bulbMaterial.isDoubleSided = true
        bulbMaterial.shaderModifiers = [.fragment: FinaleShaders.bulb]
        let plane = SCNPlane(width: 2, height: 2)
        plane.materials = [bulbMaterial]
        bulb.geometry = plane
        bulb.constraints = [SCNBillboardConstraint()]
        bulb.renderingOrder = -5
        bulb.categoryBitMask = 2
        bulb.isHidden = true
        scene.rootNode.addChildNode(bulb)
    }

    private func buildShowProps() {
        for _ in 0..<60 {
            let s = SCNSphere(radius: 0.2)
            s.segmentCount = 12
            let m = SCNMaterial()
            pbr(m, hex: 0xFFFFFF, metal: 0.4, rough: 0.3)
            s.materials = [m]
            let n = SCNNode(geometry: s)
            n.isHidden = true
            beadNodes.append(n)
            beadColors.append(nil)
            scene.rootNode.addChildNode(n)
        }
        let cloth = SCNMaterial()
        pbr(cloth, hex: 0xFFFFFF, metal: 0, rough: 0.6)
        cloth.isDoubleSided = true
        let shape = FinaleBalloonShape.corners()
        // late in their flight all of them are up
        for balloon in CityFinale.balloons(60) {
            let paints = FinaleBalloonShape.paints.enumerated().map { i, hex in
                FinaleLook.linear(i == 0 ? balloon.colorHex : i == 1 ? balloon.color2Hex : hex)
            }
            let geometry = makeGeometry(
                positions: shape.flatMap { [Float($0.at.x), Float($0.at.y), Float($0.at.z)] },
                normals: shape.flatMap { [Float($0.normal.x), Float($0.normal.y), Float($0.normal.z)] },
                colors: shape.flatMap { [paints[$0.paint].x, paints[$0.paint].y, paints[$0.paint].z, 1] }
            )
            geometry?.materials = [cloth]
            let g = SCNNode(geometry: geometry)
            g.isHidden = true
            balloonNodes.append(g)
            scene.rootNode.addChildNode(g)
        }
    }

    /// The relief city for campaign index `index`, as drawn, built the first time it is needed.
    private func relief(_ index: Int) -> Relief? {
        if let r = reliefs[index] { return r }
        let r = makeRelief(index, models: false)
        reliefs[index] = r
        return r
    }

    /// A relief city, hidden; with `models`, nil when the city has none to stand.
    /// `credits` stands that library's city for the grand ending, touching nothing else of the scene.
    private func makeRelief(_ index: Int, models: Bool, credits: CityModelLibrary? = nil) -> Relief? {
        guard index >= 0, index < arts.count, let art = arts[index], let plan = art.finale else { return nil }
        // Where models stand, the drawn pieces they replace are left out (sky strips, the sun, water,
        // far-off shapes and the moving groups the plan keeps stay).
        let source = credits ?? modelLibrary
        var preparables: [Any] = []
        let modelPlan: SkylineModelPlan? = !models ? nil : source.flatMap { library in
            let host = hostIds[index]
            let candidate = credits == nil ? CitySkylineModels.victoryPlan(forHost: host) : CitySkylineModels.finalePlan(forHost: host)
            guard let candidate, candidate.kit == library.city, !candidate.placements.isEmpty,
                  candidate.placements.allSatisfy({ library.kit.models[$0.model] != nil })
            else { return nil }
            return candidate
        }
        if models && modelPlan == nil { return nil }
        let earthImage = modelPlan?.finaleEarthBox == nil ? nil : FinaleEarth.image()
        let drawn = modelPlan.map { p in art.skyline.filter { !CitySkylineModels.isReplacedInFinale($0, plan: p, earth: earthImage != nil) } } ?? art.skyline
        let prop = modelPlan?.finaleRoadside.map { road in art.prop.filter { !CitySkylineModels.isInside($0, road.box) } } ?? art.prop
        var solid = VertexBucket()
        var moving = Array(repeating: VertexBucket(), count: art.motions.count)
        let rests: [(x: Double, y: Double, world: Vec3)] = art.motions.enumerated().map { i, motion in
            let members = art.skyline.filter { $0.group == i + 1 }
            let pivot = CitySkyline.motionPivot(motion)
            let mx = pivot?.x ?? members.reduce(0) { $0 + $1.centerX } / Double(max(1, members.count))
            let my = pivot?.y ?? 0
            let order = members.first?.order ?? 0
            return (mx, my, Finale3D.skylineWorld(mx, my, order))
        }

        func put(_ b: inout VertexBucket, _ p: Vec3, color: SIMD3<Float>, light: Bool, free: Bool = false, cx: Double, shade: Float) {
            b.positions += [Float(p.x), Float(p.y), Float(p.z)]
            b.colors += [color.x, color.y, color.z, 1]
            b.data += [Float(cx), light ? (free ? 1.25 : 1) : 0, shade]
        }

        // group consecutive pieces of one drawing line, so a window grid lights as one
        var run: [SkylinePiece] = []
        func flush() {
            guard let first = run.first else { return }
            defer { run = [] }
            // the drawing's sky panels become the dome's colours, so no flat panel edges show in 3D
            if first.isLight && first.topColorHex != nil { return }
            var lo = Double.infinity
            var hi = -Double.infinity
            for p in run {
                var i = 0
                while i < p.triangles.count {
                    lo = min(lo, p.triangles[i])
                    hi = max(hi, p.triangles[i])
                    i += 2
                }
            }
            let cx = (lo + hi) / 2
            let g = first.group
            let origin: Vec3 = g > 0 && g <= rests.count ? rests[g - 1].world : Vec3(0, 0, 0)
            for piece in run {
                let foot = FinaleLook.linear(piece.colorHex)
                let top = piece.topColorHex.map(FinaleLook.linear)
                let span = CitySkyline.pieceSpanY(piece)
                func colorAt(_ y: Double) -> SIMD3<Float> {
                    guard let top else { return foot }
                    let f = Float((y - span.minY) / max(1e-6, span.maxY - span.minY))
                    return foot + (top - foot) * f
                }
                let t = piece.triangles
                let free = FreeLights.isFree(piece, in: art.skyline)
                func place(_ x: Double, _ y: Double, _ back: Double) -> Vec3 { Finale3D.skylineWorld(x, y, piece.order, back: back) - origin }
                var i = 0
                while i + 5 < t.count {
                    for v in 0..<3 {
                        let x = t[i + v * 2]
                        let y = t[i + v * 2 + 1]
                        if g > 0 && g <= moving.count {
                            put(&moving[g - 1], place(x, y, 0), color: colorAt(y), light: piece.isLight, free: free, cx: cx, shade: 1)
                        } else {
                            put(&solid, place(x, y, 0), color: colorAt(y), light: piece.isLight, free: free, cx: cx, shade: 1)
                        }
                    }
                    i += 6
                }
                for (x1, y1, x2, y2) in boundaryEdges(t) {
                    // windows and light stripes are thin; buildings get the full cut-paper depth
                    let d = piece.isLight ? 0.02 : Finale3D.reliefDepth
                    let quad: [(Double, Double, Double, Float)] = [(x1, y1, 0, 0.55), (x2, y2, 0, 0.55), (x2, y2, d, 0.4), (x1, y1, 0, 0.55), (x2, y2, d, 0.4), (x1, y1, d, 0.4)]
                    for (x, y, back, shade) in quad {
                        if g > 0 && g <= moving.count {
                            put(&moving[g - 1], place(x, y, back), color: colorAt(y), light: piece.isLight, free: free, cx: cx, shade: shade)
                        } else {
                            put(&solid, place(x, y, back), color: colorAt(y), light: piece.isLight, free: free, cx: cx, shade: shade)
                        }
                    }
                }
            }
        }
        if modelPlan?.finaleRange == true {
            for c in FinaleRange.corners() {
                put(&solid, Finale3D.skylineWorld(c.x, c.y, 0, back: c.back), color: FinaleLook.linear(c.colorHex), light: c.light, cx: c.x, shade: Float(c.shade))
            }
        }
        // the sun behind this city with its models is painted in the sky (FinaleShaders.sky), standing on the sea
        let sun = modelPlan?.finaleSun
        for piece in drawn {
            if let sun, CitySkylineModels.isInside(piece, sun.box), piece.group == 0 { continue }
            if let first = run.first, piece.order != first.order || piece.group != first.group { flush() }
            run.append(piece)
        }
        flush()
        // the near layer: the city's roadside prop along the waterfront, in two staggered rows
        for spot in CitySkylineModels.finaleRoadsideSpots() {
            let row = spot.row
            let cx = spot.x
            let base = Finale3D.skylineWorld(cx, 0, 0)
            let a = Finale3D.skylineAngle(cx)
            let n = Vec3(sin(a), 0, cos(a))
            let tg = Vec3(cos(a), 0, -sin(a))
            let scale = CitySkylineModels.finaleRoadsideScale
            for piece in prop {
                let c = FinaleLook.linear(piece.colorHex)
                let free = FreeLights.isFree(piece, in: prop)
                func place(_ px: Double, _ py: Double, _ back: Double) -> Vec3 {
                    let depth = row + Double(piece.order) * 0.01 - back
                    return Vec3(base.x, 0, base.z) + tg * (px * scale) + Vec3(0, py * scale, 0) + n * depth
                }
                let t = piece.triangles
                var i = 0
                while i + 5 < t.count {
                    for v in 0..<3 { put(&solid, place(t[i + v * 2], t[i + v * 2 + 1], 0), color: c, light: piece.isLight, free: free, cx: cx, shade: 1) }
                    i += 6
                }
                for (x1, y1, x2, y2) in boundaryEdges(t) {
                    for (px, py, back, shade) in [(x1, y1, 0.0, Float(0.55)), (x2, y2, 0, 0.55), (x2, y2, 0.12, 0.4), (x1, y1, 0, 0.55), (x2, y2, 0.12, 0.4), (x1, y1, 0.12, 0.4)] {
                        put(&solid, place(px, py, back), color: c, light: piece.isLight, free: free, cx: cx, shade: shade)
                    }
                }
            }
        }

        let stops = FinaleLook.skyStops(art)
        let midHorizon = FinaleLook.linear(stops.colors[2].0)
        let inSpace = plan.show == .meteors
        var haze = FinaleLook.linear(0x0B1636)
        if !inSpace { haze += midHorizon * 0.045 }
        let hazeW: Float = inSpace ? 0.3 : 1.0
        let hazeVec = NSValue(scnVector4: SCNVector4(haze.x, haze.y, haze.z, hazeW))
        let zeroVec = NSValue(scnVector4: SCNVector4(0, 0, 0, 0))

        func material(glow: Float, mirror: Bool = false) -> SCNMaterial {
            let m = SCNMaterial()
            m.lightingModel = .constant
            m.diffuse.contents = PlatformColor.white
            m.locksAmbientWithDiffuse = false
            m.ambient.contents = PlatformColor.black
            m.isDoubleSided = true
            m.shaderModifiers = mirror
                ? [.geometry: FinaleShaders.relief(mirror: true), .fragment: FinaleShaders.mirror]
                : [.geometry: FinaleShaders.relief(mirror: false)]
            // one layer of reflection over the sea, however many walls stand behind one another
            if mirror { m.transparencyMode = .singleLayer }
            m.setValue(NSValue(scnVector4: SCNVector4(0, reducedMotion ? 1 : 0, -1, 0)), forKey: "showTime")
            m.setValue(NSValue(scnVector4: SCNVector4(plan.show == .neon ? 1 : 0, glow, 0, 0)), forKey: "cityLook")
            m.setValue(hazeVec, forKey: "cityHaze")
            m.setValue(zeroVec, forKey: "burstA")
            m.setValue(zeroVec, forKey: "burstB")
            return m
        }
        // each material's mirror twin shares its show time and burst flashes (set together in updateRelief)
        var mirrors: [(SCNMaterial, SCNMaterial)] = []
        func mirrorOf(_ m: SCNMaterial) -> SCNMaterial {
            let twin = material(glow: 1, mirror: true)
            mirrors.append((m, twin))
            return twin
        }
        let root = SCNNode()
        let mirrorRoot = SCNNode()
        mirrorRoot.simdScale = SIMD3<Float>(1, -1, 1)
        // Station Aurora is in orbit: nothing to reflect it
        mirrorRoot.isHidden = plan.show == .meteors
        root.addChildNode(mirrorRoot)
        let main = material(glow: 1)
        if let g = makeGeometry(positions: solid.positions, normals: solid.data, colors: solid.colors) {
            g.materials = [main]
            root.addChildNode(SCNNode(geometry: g))
            if let flipped = g.copy() as? SCNGeometry {
                flipped.materials = [mirrorOf(main)]
                mirrorRoot.addChildNode(SCNNode(geometry: flipped))
            }
        }
        var movers: [(motion: SkylineMotion, node: SCNNode, mirror: SCNNode, rest: SIMD3<Float>, normal: SIMD3<Float>, tangent: SIMD3<Float>, material: SCNMaterial, cx: Double)] = []
        for (i, motion) in art.motions.enumerated() {
            guard let g = makeGeometry(positions: moving[i].positions, normals: moving[i].data, colors: moving[i].colors) else { continue }
            let m = material(glow: 1)
            g.materials = [m]
            let node = SCNNode(geometry: g)
            root.addChildNode(node)
            let mirrorNode = SCNNode()
            if let flipped = g.copy() as? SCNGeometry {
                flipped.materials = [mirrorOf(m)]
                mirrorNode.geometry = flipped
            }
            mirrorRoot.addChildNode(mirrorNode)
            let rest = rests[i]
            let a = Finale3D.skylineAngle(rest.x)
            movers.append((
                motion, node, mirrorNode,
                SIMD3<Float>(Float(rest.world.x), Float(rest.world.y), Float(rest.world.z)),
                SIMD3<Float>(Float(sin(a)), 0, Float(cos(a))),
                SIMD3<Float>(Float(cos(a)), 0, Float(-sin(a))),
                m, rest.x
            ))
        }
        var modelMaterial: SCNMaterial?
        var modelShowing: FinaleCityModels.Showing?
        let campaignVictory = credits == nil && request.bonusHostId == nil
        if let modelPlan, let library = source,
           let built = FinaleCityModels.build(plan: modelPlan, library: library, art: art, tier: request.qualityTier, haze: hazeVec,
                                              footCount: campaignVictory && request.qualityTier != .low ? 2 : 0, tour: campaignVictory ? tour : nil, handsOver: credits == nil) {
            for node in built.footLandmarks {
                root.addChildNode(node)
                if let geometry = node.geometry { preparables.append(geometry) }
            }
            if credits == nil, !built.footLandmarks.isEmpty { footLandmarks = built.footLandmarks }
            if let node = built.standing {
                root.addChildNode(node)
                if let geometry = node.geometry { preparables.append(geometry) }
            }
            if let node = built.standingLight {
                root.addChildNode(node)
                if let geometry = node.geometry { preparables.append(geometry) }
            }
            if let node = built.standingReflection {
                mirrorRoot.addChildNode(node)
                if let geometry = node.geometry { preparables.append(geometry) }
            }
            mirrors.append((built.standingMaterial, built.standingTwin))
            if let flight = built.tour {
                root.addChildNode(flight.city)
                if let water = flight.water { mirrorRoot.addChildNode(water) }
                for geometry in [flight.city.geometry, flight.water?.geometry].compactMap({ $0 }) { preparables.append(geometry) }
                for m in flight.materials {
                    mirrors.append((built.standingMaterial, m))
                    preparables.append(m)
                }
            }
            modelMaterial = built.standingMaterial
            modelShowing = built.showing
            for m in built.movers {
                root.addChildNode(m.node)
                mirrorRoot.addChildNode(m.mirror)
                mirrors.append((m.material, m.twin))
                movers.append((m.motion, m.node, m.mirror, m.rest, m.normal, m.tangent, m.material, m.cx))
                if let geometry = m.node.childNodes.first?.geometry { preparables.append(geometry) }
            }
            preparables.append(built.standingMaterial)
            preparables.append(built.standingTwin)
            if let earthImage, let earth = FinaleEarth.build(image: earthImage, haze: hazeVec) {
                for node in earth.nodes {
                    root.addChildNode(node)
                    if let geometry = node.geometry { preparables.append(geometry) }
                }
                for m in earth.materials {
                    mirrors.append((built.standingMaterial, m))
                    preparables.append(m)
                }
            }
            if credits == nil { modelDiary = "ending models: \(modelPlan.kit), \(request.qualityTier.rawValue) tier, \(built.triangles.models) triangles standing and \(built.triangles.reflection) in the reflection\(built.tour.map { ", \($0.triangles) in the opening flight" } ?? "")\(built.standingLight == nil ? "" : ", \(built.triangles.afterHandover) once the light copies take over")\(built.footTriangles > 0 ? ", \(built.footTriangles) in the landmarks at the foot" : "")" }
        }
        if models && modelMaterial == nil { return nil }
        root.isHidden = true
        if credits == nil {
            reliefRoot.addChildNode(root)
            modelPreparables += preparables
        }
        return Relief(root: root, material: main, neon: plan.show == .neon ? 1 : 0, movers: movers, mirrors: mirrors, modelMaterial: modelMaterial, modelShowing: modelShowing, credits: credits != nil, preparables: preparables, sun: sun)
    }

    // MARK: Frame update

    func renderer(_ renderer: any SCNSceneRenderer, updateAtTime time: TimeInterval) {
        let updateStart = AppDiagnostics.logsEveryFrameWindow ? CACurrentMediaTime() : 0
        defer {
            if AppDiagnostics.logsEveryFrameWindow {
                let ms = (CACurrentMediaTime() - updateStart) * 1000
                if ms > 6 { print("UPDATE t=\(String(format: "%.2f", clock.now().t)) ms=\(String(format: "%.1f", ms))") }
            }
        }
        let now = clock.now()
        let w = Double(max(1, now.size.width))
        let h = Double(max(1, now.size.height))
        let inCity = request.kind != .ending && now.t < cityLength
        let segment: StardustSim.Segment = inCity ? .city : .ending
        // the kill switch first: a latch shows the closed-form swarm this same frame. Frames before
        // the show begins (SceneKit warming up) or while it is paused are not watched, so the warm-up
        // and a return from the background never count as stalls.
        if now.running { watchFrames(time, showT: now.t) } else { lastFrameTime = -1 }
        gpuOn = !stardustLatched && (gpuParts.contains { $0.segment == segment } || stillParts.contains { $0.segment == segment })
        if inCity {
            renderCity(now.t, w: w, h: h)
        } else {
            renderEnding(now.t - cityLength, w: w, h: h, scatterAt: now.scatter)
        }
        updateStardust(segment, inCity ? now.t : now.t - cityLength)
    }

    /// The GPU stardust's frame (render thread): the root takes the molar's pose, the finger becomes a
    /// ray in the molar's units, and the part for this part of the show works out its steps.
    private func updateStardust(_ segment: StardustSim.Segment, _ t: Double) {
        activePart = nil
        if gpuParts.isEmpty && stillParts.isEmpty { return }
        for part in stillParts {
            if part.segment == segment && !stardustLatched { _ = part.update(t) } else { part.root.isHidden = true }
        }
        for part in gpuParts where part.segment != segment || stardustLatched { part.node.isHidden = true }
        let part = stardustLatched ? nil : gpuParts.first { $0.segment == segment }
        // the finger: the latest the main thread left, if its lock is free this moment
        var ray: (origin: SIMD3<Double>, dir: SIMD3<Double>, velocity: SIMD3<Double>)?
        var tapRay: (origin: SIMD3<Double>, dir: SIMD3<Double>)?
        var tap = false
        if let part, let lens = lastLens {
            if let seen = touchMailbox.peek() { touchSeen = seen }
            let inWindow = segment == .ending && t >= StardustSim.touchWindow.from && t < StardustSim.touchWindow.to
            tap = inWindow && touchSeen.taps != touchTaps
            touchTaps = touchSeen.taps
            // the ray, under this frame's pose: the slot these steps write is drawn under it
            let camera = StardustSim.Camera(lens)
            let pose = StardustSim.Pose(lastPose)
            if tap {
                let r = StardustSim.touchRay(touchSeen.beganX, touchSeen.beganY, camera: camera, pose: pose)
                tapRay = (r.origin, r.dir)
            }
            if inWindow, touchSeen.down {
                let r = StardustSim.touchRay(touchSeen.x, touchSeen.y, camera: camera, pose: pose)
                touchVel = StardustSim.touchVelocity(prev: touchVel, lastHit: touchLastHit, hit: r.hit, dt: t - touchLastT, first: touchFirst)
                touchLastHit = r.hit
                touchLastT = t
                touchFirst = false
                ray = (r.origin, r.dir, touchVel)
            } else {
                touchFirst = true
            }
            part.update(t, pose: lastPose, ray: ray, tap: tap, tapRay: tapRay)
            activePart = part
        }
        // the root takes the pose the drawn slot was worked out under (Reduce Motion: this frame's)
        let p = part?.drawPose ?? lastPose
        stardustRoot.simdPosition = SIMD3<Float>(Float(p.position.x), Float(p.position.y), Float(p.position.z))
        stardustRoot.simdScale = SIMD3<Float>(repeating: Float(p.scale))
        stardustRoot.simdEulerAngles = SIMD3<Float>(Float(p.pitch), Float(p.yaw), 0)
    }

    /// The finale's own frame meter and kill switch (render thread, plain numbers), run before the
    /// frame is drawn: two pauses over 50 ms within one 10 s window while the GPU stardust was on
    /// screen, or 2% late frames in 10 s, and the closed-form swarm draws from this very frame on.
    /// Test builds note it, and every 10 s's frames.
    private func watchFrames(_ time: TimeInterval, showT: Double) {
        let gap = lastFrameTime < 0 ? 0 : time - lastFrameTime
        lastFrameTime = time
        // `--frame-log` (test builds): each late frame with the show time, to find what it lines up with.
        if AppDiagnostics.logsEveryFrameWindow, gap > 0.025 {
            print("LATE t=\(String(format: "%.2f", showT)) gap=\(Int((gap * 1000).rounded()))ms")
        }
        if frameMeterOn, gap > 0, let summary = frameMeter.add(gapSec: gap, at: time) {
            DispatchQueue.main.async { AppDiagnostics.shared.noteFrames(summary, screen: "finale", haptics: 0) }
        }
        if latchUnpublished { publishLatch() }
        let onScreen = activePart?.visible ?? false
        if killSwitch.frame(gap: gap, now: time, visible: onScreen) {
            if AppDiagnostics.logsEveryFrameWindow { print("LATCH t=\(String(format: "%.2f", showT)) reason=\(killSwitch.reason)") }
            latchStardust(killSwitch.reason == 1 ? "two pauses over 50 ms" : "2% late frames")
        }
    }

    private func latchStardust(_ why: String) {
        stardustLatched = true
        activePart = nil
        for part in gpuParts { part.node.isHidden = true }
        publishLatch()
        if AppDiagnostics.isTestBuild { DispatchQueue.main.async { crumb("stardust latched to closed form (\(why))") } }
    }

    /// Tells the main thread (stardustTouchable) without ever waiting: tried now, or next frame.
    private func publishLatch() {
        latchUnpublished = latchedForMain.withLockIfAvailable { $0 = true } == nil
    }

    /// willRenderScene: this frame's stardust compute, on SceneKit's own device and queue.
    func renderer(_ renderer: any SCNSceneRenderer, willRenderScene scene: SCNScene, atTime time: TimeInterval) {
        guard let part = activePart, !stardustLatched else { return }
        guard let queue = renderer.commandQueue, let device = renderer.device, device === part.device else {
            latchStardust("not SceneKit's device")
            return
        }
        part.encode(queue)
    }

    /// The opening flight's camera in place of the hero shot's, and handing over to it (FinaleTour).
    private func flyTour(_ t: Double, from lens: FinaleLens, aspect: Double) -> FinaleLens {
        guard let tour else { return lens }
        let k = FinaleTour.share(t, reducedMotion: reducedMotion)
        guard k > 0 else { return lens }
        let shot = FinaleTour.handOver(
            FinaleTour.shot(tour, t, aspect: aspect, reducedMotion: reducedMotion),
            pos: lens.pos, target: lens.target, fov: lens.vFovDegrees, k
        )
        let flown = FinaleLens(shot, width: lens.w, height: lens.h)
        camera.fieldOfView = CGFloat(flown.vFovDegrees)
        func column(_ v: SIMD3<Double>) -> SIMD3<Float> { SIMD3<Float>(Float(v.x), Float(v.y), Float(v.z)) }
        cameraNode.simdPosition = column(flown.pos)
        cameraNode.simdOrientation = simd_quatf(simd_float3x3(column(flown.right), column(flown.up), column(-flown.forward)))
        return flown
    }

    /// The ship leads the opening flight, ahead of the camera, and then flies on to its place over the skyline.
    private func leadWithShip(_ t: Double) {
        guard let tour else { return }
        let k = FinaleTour.share(t, reducedMotion: reducedMotion)
        guard k > 0 else { return }
        if reducedMotion {
            // still pictures, of the landmarks alone
            probe.isHidden = true
            return
        }
        let ship = FinaleTour.shipAt(tour, t)
        // on an upright screen it flew half out of the picture: kept inside, as the camera now sees it
        var kept = ship.pos
        if let lens = lastLens {
            kept = ShipInPicture.keep(kept, camera: lens.pos, forward: lens.forward, right: lens.right, fovDegrees: lens.vFovDegrees, aspect: lens.w / lens.h, t: t)
        }
        let at = SIMD3<Float>(Float(kept.x), Float(kept.y), Float(kept.z))
        // its nose is along +x
        let turn = simd_quatf(angle: Float((ship.heading - 90) * Double.pi / 180), axis: SIMD3<Float>(0, 1, 0))
        let j = probe.isHidden ? 1 : Float(k)
        probe.simdPosition += (at - probe.simdPosition) * j
        probe.simdScale += (SIMD3<Float>(repeating: Float(FinaleTour.ship.scale)) - probe.simdScale) * j
        if let craft = probeRig?.rootNode { craft.simdOrientation = simd_slerp(craft.simdOrientation, turn, j) }
        // this close its glow is only a hint
        probeHalo?.opacity = Self.haloOpacity * (1 - 0.8 * CGFloat(j))
        probe.isHidden = false
    }

    private func setCamera(_ shot: Finale3D.CameraShot, w: Double, h: Double, framing: FinaleFraming.Adjust = .none) -> FinaleLens {
        let lens = FinaleLens(shot, width: w, height: h, framing: framing)
        camera.fieldOfView = CGFloat(lens.vFovDegrees)
        cameraNode.simdPosition = SIMD3<Float>(Float(lens.pos.x), Float(lens.pos.y), Float(lens.pos.z))
        cameraNode.simdLook(at: SIMD3<Float>(Float(lens.target.x), Float(lens.target.y), Float(lens.target.z)), up: SIMD3<Float>(0, 1, 0), localFront: SIMD3<Float>(0, 0, -1))
        return lens
    }

    /// Loads the painted skies now, off the render thread: this city's own, or every one for a show with the grand ending.
    private func loadSkyStrips() {
        if let blank = CGContext(data: nil, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
                                 space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)?.makeImage() {
            skyMaterial.setValue(SCNMaterialProperty(contents: blank), forKey: "skyStrip")
        }
        skyMaterial.setValue(NSValue(scnVector4: SCNVector4(0, 0, 0, 0)), forKey: "stripFx")
        guard request.qualityTier != .low else { return }
        let loader = MTLCreateSystemDefaultDevice().map { MTKTextureLoader(device: $0) }
        for i in 0..<CityFinale.campaignPieces where request.kind != .city || i == worldIndex {
            let host = hostIds[i]
            guard FinaleSky.lays[host] != nil, let image = CityStageSky.picture(host: host) else { continue }
            // decoded and mipmapped here: handed the lazy picture, SceneKit did both on the render thread in the
            // first frame that showed the city
            let texture = try? loader?.newTexture(
                cgImage: image, options: [.SRGB: true, .generateMipmaps: true, .textureStorageMode: MTLStorageMode.private.rawValue]
            )
            let property = SCNMaterialProperty(contents: texture.map { $0 as Any } ?? image)
            property.mipFilter = .linear
            skyStrips[i] = property
        }
    }

    /// The sky over city `index` (-1: plain night), lit as at show time `t` or at `override`.
    private func setSky(_ index: Int, aurora: Double, t: Double, override: Double) {
        skyMaterial.setValue(NSValue(scnVector4: SCNVector4(Float(t), reducedMotion ? 1 : 0, Float(override), Float(aurora))), forKey: "skyTime")
        // its azimuth as the panorama lies on the dome; a little wider than drawn, so it reads against the glow
        let sun = index >= 0 ? sunNow.map { SIMD4<Float>(Float(($0.x - 32) / 74), Float($0.radius / 74 * 1.4), 1, 0) } ?? .zero : .zero
        if sunWritten != sun {
            sunWritten = sun
            skyMaterial.setValue(NSValue(scnVector4: SCNVector4(sun.x, sun.y, sun.z, 0)), forKey: "sunData")
        }
        let stripNow = skyStrips[index] == nil ? -1 : index
        if stripWritten != stripNow {
            stripWritten = stripNow
            var fx = SCNVector4(0, 0, 0, 0)
            if let strip = skyStrips[stripNow], let lay = FinaleSky.lays[hostIds[stripNow]] {
                skyMaterial.setValue(strip, forKey: "skyStrip")
                fx = SCNVector4(Float(lay.from), Float(lay.wide), Float(lay.repeats), 0)
            }
            skyMaterial.setValue(NSValue(scnVector4: fx), forKey: "stripFx")
        }
        guard skyFor != index else { return }
        skyFor = index
        let art = index >= 0 && index < arts.count ? arts[index] : nil
        let stops = FinaleLook.skyStops(art)
        for (k, c) in stops.colors.enumerated() {
            for (letter, hex) in zip(["A", "B", "C", "D"], [c.0, c.1, c.2, c.3]) {
                let v = FinaleLook.linear(hex)
                skyMaterial.setValue(NSValue(scnVector4: SCNVector4(v.x, v.y, v.z, 1)), forKey: "sky\(letter)\(k)")
            }
        }
        let hs = stops.heights
        skyMaterial.setValue(NSValue(scnVector4: SCNVector4(Float(hs.0), Float(hs.1), Float(hs.2), Float(hs.3))), forKey: "skyHeights")
        // Station Aurora is in orbit: no water, stars all round (carried in auroraA.w)
        let inSpace: Float = art?.finale?.show == .meteors ? 1 : 0
        let a = FinaleLook.linear(0x2DD4BF)
        let b = FinaleLook.linear(art?.finale?.bursts.first?.colorHex ?? 0xA78BFA)
        skyMaterial.setValue(NSValue(scnVector4: SCNVector4(a.x, a.y, a.z, inSpace)), forKey: "auroraA")
        skyMaterial.setValue(NSValue(scnVector4: SCNVector4(b.x, b.y, b.z, 1)), forKey: "auroraB")
    }

    /// Shows city `index` alone (-1: none): as a drawing, or the cleaned city's own show (`show`) with its models.
    private func showOnly(_ index: Int, show: Bool = false) -> Relief? {
        let own = show ? standing : nil
        standing?.root.isHidden = own == nil
        sunNow = nil
        let credits = !show && creditsCity?.index == index ? creditsCity?.relief : nil
        creditsCity?.relief.root.isHidden = credits == nil
        for (i, r) in reliefs { r.root.isHidden = own != nil || credits != nil || i != index }
        sunNow = (own ?? credits)?.sun
        if let own = own ?? credits { return own }
        guard index >= 0, let r = relief(index) else { return nil }
        r.root.isHidden = false
        return r
    }

    /// `hero`: how tall the screen is (FinaleFraming.tallness) when the bursts are in the hero shot's sky, nil in the credits.
    private func computeBurstFlash(_ plan: CityFinalePlan?, showT: Double, dim: Double, hero: Double? = nil) -> (SCNVector4, SCNVector4) {
        let zero = SCNVector4(0, 0, 0, 0)
        guard let plan, !reducedMotion, showT >= 0, dim > 0.004 else { return (zero, zero) }
        let delay = plan.show == .meteors ? 0.0 : 0.9
        var bestA = 0.0
        var bestB = 0.0
        var outA = zero
        var outB = zero
        // the hero shot's light falls under the shell where drawCity3DOverlay draws it
        let shapes = hero != nil && arts[worldIndex].map { !FinaleEmblemOutline.points(request.signIndex, art: $0).isEmpty } ?? false
        for (b, burst) in plan.bursts.enumerated() {
            let age = showT - burst.t - delay
            if age < 0 || age > 0.72 { continue }
            let str = CityFinale.smooth01(age / 0.04) * exp(-age / 0.24) * 0.55 * dim
            if str <= bestB { continue }
            let c = FinaleLook.linear(burst.colorHex)
            let s = Float(str)
            let shaped = shapes && FinaleShapedBursts.isShaped(b)
            let from = FinaleFraming.heroBurstX(burst.x, shaped: shaped)
            let emblemTime = shaped && request.bonusHostId != nil ? CityFinale.blazeEnd + showT : nil
            let x = hero.map { FinaleFraming.heroSkyX(from, at: CityFinale.blazeEnd + burst.t + delay, tall: $0, reducedMotion: false, emblemTime: emblemTime) } ?? burst.x
            let v = SCNVector4(c.x * s, c.y * s, c.z * s, Float(x))
            if str > bestA {
                bestB = bestA
                outB = outA
                bestA = str
                outA = v
            } else {
                bestB = str
                outB = v
            }
        }
        return (outA, outB)
    }

    private func updateRelief(_ r: Relief, t: Double, override: Double, motionAll: Double?, burstA: SCNVector4, burstB: SCNVector4) {
        // Boxed and set only when it changed: every `setValue` costs an object on the render thread.
        let written = r.written
        let time = SIMD4<Float>(Float(t), reducedMotion ? 1 : 0, Float(override), 0)
        let flashA = SIMD4<Float>(Float(burstA.x), Float(burstA.y), Float(burstA.z), Float(burstA.w))
        let flashB = SIMD4<Float>(Float(burstB.x), Float(burstB.y), Float(burstB.z), Float(burstB.w))
        let timeVal = written.time == time ? nil : NSValue(scnVector4: SCNVector4(time.x, time.y, time.z, time.w))
        let valA = written.burstA == flashA ? nil : NSValue(scnVector4: burstA)
        let valB = written.burstB == flashB ? nil : NSValue(scnVector4: burstB)
        written.time = time
        written.burstA = flashA
        written.burstB = flashB
        func write(_ material: SCNMaterial) {
            if let timeVal { material.setValue(timeVal, forKey: "showTime") }
            if let valA { material.setValue(valA, forKey: "burstA") }
            if let valB { material.setValue(valB, forKey: "burstB") }
        }
        write(r.material)
        r.modelShowing?.update(t: r.credits ? FinaleTour.handOver.to : t, reducedMotion: reducedMotion)
        if let models = r.modelMaterial { write(models) }
        // the mirrors copy each source's lights the first time and whenever a mover's changed
        var lightsChanged = !written.lightsCopied || written.glows.count != r.movers.count
        if written.glows.count != r.movers.count { written.glows = Array(repeating: nil, count: r.movers.count) }
        written.lightsCopied = true
        for (i, m) in r.movers.enumerated() {
            var time: Double?
            if !reducedMotion {
                if let motionAll {
                    time = motionAll
                } else {
                    let pass = CityFinale.passTime(m.cx, reducedMotion: false)
                    time = t > pass ? t - pass : nil
                }
            }
            let state = CitySkyline.motionState(m.motion, timeSec: time)
            write(m.material)
            let glow = Float(state.glow)
            if written.glows[i] != glow {
                written.glows[i] = glow
                lightsChanged = true
                m.material.setValue(NSValue(scnVector4: SCNVector4(r.neon, glow, 0, 0)), forKey: "cityLook")
            }
            m.node.simdPosition = m.rest + m.tangent * Float(state.dx)
            m.node.simdOrientation = simd_quatf(angle: Float(state.angleRad), axis: m.normal)
            m.mirror.simdPosition = m.node.simdPosition
            m.mirror.simdOrientation = m.node.simdOrientation
        }
        for (source, twin) in r.mirrors {
            write(twin)
            if lightsChanged { twin.setValue(source.value(forKey: "cityLook"), forKey: "cityLook") }
        }
    }

    private func hideStage() {
        molar.isHidden = true
        mountain.isHidden = true
        summitGlow.isHidden = true
        coinRoot.isHidden = true
        flyingRoot.isHidden = true
        coinGlow.isHidden = true
        prizeSchool?.set(time: 0, spread: 1, opacity: 0)
        toothSwarm?.set(time: 0, spread: 1, opacity: 0)
        rays.isHidden = true
        probe.isHidden = true
        bulb.isHidden = true
        for n in orbitNodes { n.isHidden = true }
        for n in fractalNodes { n.isHidden = true }
        for n in wormholeNodes { n.isHidden = true }
        drift?.root.isHidden = true
        signGlow?.isHidden = true
        signBadge?.isHidden = true
        for node in footLandmarks { node.isHidden = true }
    }

    /// The molar and its seated pieces with their schools of stardust (children of the molar, so they
    /// move with it, fading with `alpha` given explicitly). `pristine`: the snapped tooth of all-Pristine pieces (Pristine enamel).
    /// `endingSeats`: the pieces seat as in the ending (each school puffs out as its piece clicks in),
    /// else as in a city's show (this city's at `slot`, the rest already there). `schools` dims every
    /// school as they join the tooth's swarm; `scatter` spreads them after a tap.
    private func placeMolar(_ pose: FinaleMolarPose, alpha: Double, t: Double, placed: (Int) -> MolarFinish, shineIndex: Int, shine: Double, pristine: Bool, endingSeats: Bool, schools: Double, scatter: Double) {
        molar.isHidden = alpha <= 0.01
        if molar.isHidden { return }
        molar.simdPosition = SIMD3<Float>(Float(pose.position.x), Float(pose.position.y), Float(pose.position.z))
        molar.simdScale = SIMD3<Float>(repeating: Float(pose.scale))
        molar.simdEulerAngles = SIMD3<Float>(Float(pose.pitch), Float(pose.yaw), 0)
        molar.opacity = CGFloat(alpha)
        let body = pristine ? pristineBody : cleanBody
        if molarBody.geometry?.firstMaterial !== body {
            molarBody.geometry?.materials = [body]
            for r in rootNodes { r.geometry?.materials = [body] }
        }
        typealias E = CityFinale.Ending
        for i in 0..<CityFinale.campaignPieces {
            let f = placed(i)
            if let school = cuspSchools[i] {
                let seat: Double? = endingSeats ? E.firstPiece + Double(i) * E.pieceGap + E.pieceFlight : (i == worldIndex ? CityFinale.slot : nil)
                let puff = seat.map { CityFinale.stardustPuff(t - $0, reducedMotion: reducedMotion) } ?? (spread: 1, alpha: 1)
                school.set(time: t, spread: puff.spread * scatter, opacity: f == .empty || gpuOn ? 0 : puff.alpha * schools * alpha)
            }
            if f == .empty {
                cuspCoins[i]?.isHidden = true
                continue
            }
            if cuspCoins[i] == nil || cuspFinish[i] != f {
                cuspCoins[i]?.removeFromParentNode()
                let c = coinNode(i, finish: f)
                cuspCoins[i] = c
                cuspFinish[i] = f
                molar.addChildNode(c)
            }
            guard let coin = cuspCoins[i] else { continue }
            coin.isHidden = false
            let top = Finale3D.molarCuspTop(i)
            coin.simdPosition = SIMD3<Float>(Float(top.x), Float(top.y), Float(top.z + 0.03))
            coin.simdScale = SIMD3<Float>(repeating: Float(CityFinale.Molar.cuspRadius * 0.88 * (i == shineIndex ? 1 + 0.25 * shine : 1)))
        }
    }

    private func placeMountain(_ t: Double) -> Double {
        let m = CityFinale.mountain(t, reducedMotion: reducedMotion)
        mountain.isHidden = m.alpha <= 0.01
        if mountain.isHidden {
            summitGlow.isHidden = true
            return m.dy
        }
        let o = Finale3D.stageWorld(0, m.dy, 0)
        mountain.simdPosition = SIMD3<Float>(Float(o.x), Float(o.y), Float(o.z))
        mountain.simdScale = SIMD3<Float>(repeating: Float(Finale3D.stageUnit))
        mountain.opacity = CGFloat(m.alpha)
        let summitBlaze = atTop && t >= CityFinale.summitHop ? min(1, 0.55 + exp(-(t - CityFinale.summitHop) / 0.55)) : 0
        mountainMaterial.setValue(NSValue(scnVector4: SCNVector4(Float(t), reducedMotion ? 1 : 0, Float(summitBlaze), 0)), forKey: "mountainFx")
        let probeNow = CityFinale.probe(t, reducedMotion: reducedMotion, climbTo: worldIndex, summit: atTop)
        if probeNow.space == .stage && probeNow.alpha > 0.01 && t >= CityFinale.molarEnd {
            let py = probeNow.y - m.dy
            let pz = Finale3D.mountainFront(probeNow.x, py) + 0.08
            mountainMaterial.setValue(NSValue(scnVector4: SCNVector4(Float(probeNow.x), Float(py), Float(pz), Float(probeNow.alpha))), forKey: "probeLocal")
        } else {
            mountainMaterial.setValue(NSValue(scnVector4: SCNVector4(0, 0, 0, 0)), forKey: "probeLocal")
        }
        func earned(_ i: Int) -> Bool { i == worldIndex ? t >= CityFinale.climbHop : finish(i) != .empty }
        // on a tall screen the ledges and their coins read larger (the climb is framed tighter there too)
        let ledgeBoost = Float(1 + 0.5 * FinaleFraming.tallness((lastLens?.w ?? 1) / max(1, lastLens?.h ?? 1)))
        for (i, node) in ledgeNodes.enumerated() {
            let on = earned(i)
            let ledgeMat = on ? ledgeLit : ledgeDim
            if node.geometry?.firstMaterial !== ledgeMat { node.geometry?.materials = [ledgeMat] }
            node.simdScale = SIMD3<Float>(ledgeBoost, 1, ledgeBoost)
            if let ghost = ledgeGhosts[i] {
                ghost.isHidden = on
                if !on {
                    let p = Finale3D.ledge(i)
                    let side: Double = p.x < 0 ? -1 : 1
                    ghost.simdPosition = SIMD3<Float>(Float(p.x + side * 0.17), Float(p.y + 0.02), Float(p.z + 0.02))
                    ghost.simdScale = SIMD3<Float>(repeating: 0.072 * ledgeBoost)
                }
            }
            if on && ledgeCoins[i] == nil {
                let c = coinNode(i, finish: finish(i) == .empty ? .clean : finish(i))
                ledgeCoins[i] = c
                mountain.addChildNode(c)
            }
            if let coin = ledgeCoins[i] {
                coin.isHidden = !on
                let p = Finale3D.ledge(i)
                let side: Double = p.x < 0 ? -1 : 1
                let pop = i == worldIndex && !reducedMotion ? min(1, max(0, (t - CityFinale.climbHop) / 0.35)) : 1
                coin.simdPosition = SIMD3<Float>(Float(p.x + side * 0.17), Float(p.y + 0.02), Float(p.z + 0.02))
                coin.simdScale = SIMD3<Float>(repeating: Float(0.072 * (0.4 + 0.6 * pop)) * ledgeBoost)
                coin.simdEulerAngles = SIMD3<Float>(0, reducedMotion ? 0 : Float(t * 0.8 + Double(i)), 0)
            }
        }
        let hopStart = CityFinale.climbHop - 0.8
        let summitStart = CityFinale.summitHop - 0.8
        for (k, pm) in pathMaterials.enumerated() {
            var fill = 0.0
            var shimmer = 0.0
            var headGlow = 0.0
            let rawPhase = t * 0.65 - Double(k) * 0.22
            let phase = rawPhase - floor(rawPhase)
            if k < CityFinale.campaignPieces {
                if k == worldIndex {
                    if t >= CityFinale.climbHop {
                        fill = 1
                        shimmer = phase
                        headGlow = reducedMotion ? 0 : 0.35 + 0.65 * exp(-(t - CityFinale.climbHop) / 0.5)
                    } else if t >= hopStart && !reducedMotion {
                        let s = CityFinale.smooth01((t - hopStart) / 0.8)
                        fill = s
                        shimmer = s
                        headGlow = 1
                    }
                } else if earned(k) {
                    fill = 1
                    shimmer = phase
                    headGlow = reducedMotion ? 0 : 0.35
                }
            } else if atTop {
                if t >= CityFinale.summitHop {
                    let sRaw = t * 0.75 - Double(k) * 0.22
                    fill = 1
                    shimmer = sRaw - floor(sRaw)
                    headGlow = reducedMotion ? 0 : 0.45 + 0.75 * exp(-(t - CityFinale.summitHop) / 0.6)
                } else if t >= summitStart && !reducedMotion {
                    let s = CityFinale.smooth01((t - summitStart) / 0.8)
                    fill = s
                    shimmer = s
                    headGlow = 1
                }
            }
            pm.setValue(NSValue(scnVector4: SCNVector4(Float(fill), Float(shimmer), Float(headGlow), Float(m.alpha))), forKey: "pathFx")
        }
        let top = Finale3D.stageWorld(0, 0.66 + m.dy, -0.5)
        summitGlow.isHidden = false
        summitGlow.simdPosition = SIMD3<Float>(Float(top.x), Float(top.y), Float(top.z))
        let blaze = atTop && t >= CityFinale.summitHop ? 1.6 : 0.8 + (reducedMotion ? 0 : 0.15 * sin(t * 3))
        summitGlow.simdScale = SIMD3<Float>(repeating: Float(5 * blaze))
        summitGlow.opacity = CGFloat(m.alpha * 0.7)
        return m.dy
    }

    /// The probe's place in the world, at time `at` (city space over the skyline, stage space after).
    static func probeWorld(_ p: CityFinale.Probe, at: Double, mountainDy: Double) -> Vec3 {
        if p.space == .city {
            let w = Finale3D.skylineWorld(p.x, p.y, 0)
            return Vec3(w.x, w.y, w.z + 3.5)
        }
        let depth = at >= CityFinale.molarEnd ? Finale3D.mountainFront(p.x, p.y - mountainDy) * Finale3D.stageUnit + 0.45 : 0.6
        return Finale3D.stageWorld(p.x, p.y, depth)
    }

    private func placeProbe(_ t: Double, mountainDy: Double) {
        let p = CityFinale.probe(t, reducedMotion: reducedMotion, climbTo: worldIndex, summit: atTop)
        if p.space == .hidden || p.alpha <= 0.01 {
            probe.isHidden = true
            return
        }
        probe.isHidden = false
        probeHalo?.opacity = Self.haloOpacity
        let now = Self.probeWorld(p, at: t, mountainDy: mountainDy)
        probe.simdPosition = SIMD3<Float>(Float(now.x), Float(now.y), Float(now.z))
        probe.simdScale = SIMD3<Float>(repeating: p.space == .city ? 1.5 : 0.62)
        // face the way it is flying: nose along +x going right, -x going left, toward you hovering
        // (the mean of the last moments: turned by each one alone it snapped round where it stops and starts)
        var s = 0.0
        if !reducedMotion {
            let count = 7
            for k in 0..<count {
                let at = t - Double(k) * 0.06
                let here = CityFinale.probe(at, reducedMotion: false, climbTo: worldIndex, summit: atTop)
                let before = CityFinale.probe(at - 0.15, reducedMotion: false, climbTo: worldIndex, summit: atTop)
                guard here.space == p.space, before.space == p.space else { continue }
                let went = Self.probeWorld(here, at: at, mountainDy: mountainDy).x - Self.probeWorld(before, at: at - 0.15, mountainDy: mountainDy).x
                s += max(-1, min(1, went / (p.space == .city ? 1.6 : 0.5))) / Double(count)
            }
        }
        if let craft = probeRig?.rootNode {
            // a nod hello at the wormhole's ring of teeth (its tiny double in the next city nods back)
            let nod = CityFinale.nod(t, at: CityFinale.hello, reducedMotion: reducedMotion)
            craft.simdEulerAngles = SIMD3<Float>(0, Float(-Double.pi / 2 + Double.pi / 2 * s), Float(-0.25 * abs(s) + (reducedMotion ? 0 : 0.05 * sin(t * 3.1)) - 0.55 * nod))
            craft.simdPosition = SIMD3<Float>(0, reducedMotion ? 0 : Float(0.06 * sin(t * 2.3)), 0)
        }
        let spin = Float(reducedMotion ? 0 : t * 7)
        probeRig?.outerEmitterRingNode.simdEulerAngles = SIMD3<Float>(spin, 0, 0)
        probeRig?.innerEmitterRingNode.simdEulerAngles = SIMD3<Float>(-spin * 1.35, 0, 0)
    }

    /// `fadeByOpacity`: the copies fade by opacity at a fixed size instead of shrinking (the Apple
    /// edition's sign under Reduce Motion).
    private func placeFractal(_ index: Int, t: Double, only: [Finale3D.EmblemInstance]? = nil, fadeByOpacity: Bool = false) {
        let list = only ?? Finale3D.emblemFractal(index, t, reducedMotion: reducedMotion)
        if fractalFor != index {
            fractalFor = index
            for (k, n) in fractalNodes.enumerated() {
                if let copy = emblemGeometry(index)?.copy() as? SCNGeometry {
                    copy.materials = [fractalMaterials[k]]
                    n.geometry = copy
                }
                fractalLastFx[k] = SIMD2<Float>(-1, -1)
            }
        }
        while fractalNodes.count < list.count {
            appendFractalNode(index: index)
        }
        for (k, n) in fractalNodes.enumerated() {
            guard k < list.count else {
                n.isHidden = true
                continue
            }
            let e = list[k]
            n.isHidden = false
            n.simdPosition = SIMD3<Float>(Float(e.x), Float(e.y), Float(e.z))
            n.simdEulerAngles = SIMD3<Float>(0, Float(e.yaw), Float(e.roll))
            if fadeByOpacity {
                n.simdScale = SIMD3<Float>(repeating: Float(e.scale))
                n.opacity = CGFloat(e.alpha)
            } else {
                n.simdScale = SIMD3<Float>(repeating: Float(e.scale * max(0.001, e.alpha)))
                if n.opacity != 1 { n.opacity = 1 }
            }
            let depth = Float(min(1.0, Double(e.level) / 3.0))
            let glint = Float(e.glint)
            let last = fractalLastFx[k]
            if abs(depth - last.x) > 0.004 || abs(glint - last.y) > 0.004 {
                fractalLastFx[k] = SIMD2<Float>(depth, glint)
                fractalMaterials[k].setValue(NSValue(scnVector4: SCNVector4(depth, glint, 0, 0)), forKey: "emblemFx")
            }
        }
    }

    private func placeShowProps(_ city: CityArt?, showT: Double) {
        let plan = city?.finale
        let beads = plan?.show == .beads && !reducedMotion && showT >= 0 ? CityFinale.beads(showT) : []
        for (i, node) in beadNodes.enumerated() {
            guard i < beads.count else {
                node.isHidden = true
                continue
            }
            let b = beads[i]
            let p = Finale3D.skylineWorld(b.x, b.y, 0)
            node.isHidden = false
            node.simdPosition = SIMD3<Float>(Float(p.x), Float(p.y), Float(p.z + 3 + Double(i % 5) * 0.6))
            // the list compacts as beads go, so a node's colour can change: written only then
            if beadColors[i] != b.colorHex {
                beadColors[i] = b.colorHex
                node.geometry?.firstMaterial?.diffuse.contents = RenderBridge.color(hex: b.colorHex)
            }
        }
        let balloons = plan?.show == .balloons && !reducedMotion && showT >= 0 ? CityFinale.balloons(showT) : []
        for (i, node) in balloonNodes.enumerated() {
            guard i < balloons.count else {
                node.isHidden = true
                continue
            }
            let b = balloons[i]
            let p = Finale3D.skylineWorld(b.x, b.y, 0)
            node.isHidden = false
            node.simdPosition = SIMD3<Float>(Float(p.x), Float(p.y), Float(p.z + 4 + Double(i) * 0.7))
            node.simdEulerAngles = SIMD3<Float>(0, Float(0.25 * showT + Double(i)), 0)
        }
    }

    private func renderCity(_ t: Double, w: Double, h: Double) {
        guard let relief = showOnly(worldIndex, show: true), let art = arts[worldIndex] else { return }
        hideStage()
        let aspect = w / max(1, h)
        let lens = setCamera(FinaleFraming.camera(t, aspect: aspect, reducedMotion: reducedMotion), w: w, h: h, framing: FinaleFraming.city(t: t, aspect: aspect, reducedMotion: reducedMotion))
        lastLens = flyTour(t, from: lens, aspect: aspect)
        let dim = 1 - 0.35 * CityFinale.smooth01((t - 14.0) / 1.0)
        let flash = computeBurstFlash(art.finale, showT: t - CityFinale.blazeEnd, dim: dim, hero: FinaleFraming.tallness(aspect))
        updateRelief(relief, t: t, override: -1, motionAll: nil, burstA: flash.0, burstB: flash.1)
        // The aurora belongs over Toronto and Orbit Aurora only; there it is brighter and rises again behind
        // the summit for the climb. Over New Orleans, Tokyo and Accra it was faint blobs against the sunset.
        let auroraHere = FinaleFraming.hasAurora(worldIndex)
        let climbGlow = 0.45 * CityFinale.smooth01((t - CityFinale.molarEnd) / 1.0)
        let aurora = auroraHere ? (CityFinale.smooth01((t - CityFinale.waveEnd) / 1.2) * (t < CityFinale.showEnd ? 1.3 : 0.7) + climbGlow) : 0
        // and over them from the start of the opening flight
        let early = auroraHere && tour != nil ? 1 - CityFinale.smooth01((t - CityFinale.waveEnd) / 1.2) : 0
        setSky(worldIndex, aurora: max(aurora, early) * (reducedMotion ? 0.6 : 1), t: t, override: tour.map { FinaleTour.sky($0, t) } ?? -1)
        placeShowProps(art, showT: t - CityFinale.blazeEnd)
        // the city's sign: its emblem alone and large (the shared fractal of copies read as a blocky column)
        let sign = Finale3D.signEmblem(t, reducedMotion: reducedMotion, boost: FinaleFraming.signBoost)
        placeFractal(worldIndex, t: t, only: signBadge == nil ? (sign.map { [$0] } ?? []) : [], fadeByOpacity: reducedMotion)
        if let badge = signBadge {
            badge.isHidden = sign == nil
            if let e = sign {
                badge.simdPosition = SIMD3<Float>(Float(e.x), Float(e.y), Float(e.z))
                badge.simdEulerAngles = SIMD3<Float>(0, Float(e.yaw), Float(e.roll))
                badge.simdScale = SIMD3<Float>(repeating: Float(e.scale * (reducedMotion ? 1 : max(0.001, e.alpha))))
                badge.opacity = reducedMotion ? CGFloat(e.alpha) : 1
                let glint = Float(e.glint)
                if abs(glint - badgeGlint) > 0.004 {
                    badgeGlint = glint
                    for m in badgeMaterials { m.setValue(NSNumber(value: glint), forKey: "badgeGlint") }
                }
            }
        }
        if let glow = signGlow {
            glow.isHidden = sign == nil
            if let e = sign {
                glow.simdPosition = SIMD3<Float>(Float(e.x), Float(e.y), Float(e.z - 0.5))
                glow.simdScale = SIMD3<Float>(repeating: Float(e.scale * 2.6))
                glow.opacity = CGFloat(e.alpha * 0.5)
            }
        }

        let finishHere = finish(worldIndex) == .empty ? .clean : finish(worldIndex)
        let piece = CityFinale.piece(t, slotIndex: worldIndex, reducedMotion: reducedMotion)
        if piece.visible {
            if !coinBuilt {
                coinRoot.addChildNode(coinNode(worldIndex, finish: finishHere))
                coinBuilt = true
            }
            coinRoot.isHidden = false
            let p = Finale3D.stageWorld(piece.x, piece.y, 0.8)
            coinRoot.simdPosition = SIMD3<Float>(Float(p.x), Float(p.y), Float(p.z))
            let coinBoost = FinaleFraming.coinBoost
            coinRoot.simdScale = SIMD3<Float>(repeating: Float(CityFinale.pieceRadius * piece.scale * Finale3D.stageUnit * coinBoost))
            coinRoot.opacity = CGFloat(piece.alpha)
            coinRoot.simdEulerAngles = SIMD3<Float>(0, Float(piece.spin), 0)
            coinGlow.isHidden = false
            coinGlow.simdPosition = SIMD3<Float>(Float(p.x), Float(p.y), Float(p.z - 0.3))
            coinGlow.simdScale = SIMD3<Float>(repeating: Float(CityFinale.pieceRadius * Finale3D.stageUnit * 5 * piece.glow * (1 + (coinBoost - 1) * 0.4)))
            let glow = CityFinale.finishGlow(finishHere)
            coinGlow.opacity = CGFloat(piece.alpha * glow.peak)
            if !coinGlowTinted {
                // the finish is fixed for the whole show: tint the glow once
                (coinGlow.childNodes.first?.geometry?.firstMaterial)?.multiply.contents = RenderBridge.color(hex: glow.color)
                coinGlowTinted = true
            }
            if let school = prizeSchool {
                // its school puffs out as the probe takes it, and swims round it in the piece's own units
                let puff = CityFinale.stardustPuff(t - CityFinale.meet, reducedMotion: reducedMotion)
                school.node.simdPosition = SIMD3<Float>(Float(p.x), Float(p.y), Float(p.z))
                school.node.simdScale = SIMD3<Float>(repeating: Float(CityFinale.pieceRadius * piece.scale * Finale3D.stageUnit * coinBoost / (CityFinale.Molar.cuspRadius * 0.88)))
                school.set(time: t, spread: puff.spread, opacity: gpuOn ? 0 : puff.alpha * piece.alpha)
            }
            if t >= CityFinale.meet && t < CityFinale.prizeEnd && !reducedMotion {
                rays.isHidden = false
                rays.simdPosition = SIMD3<Float>(Float(p.x), Float(p.y), Float(p.z - 0.5))
                rays.simdScale = SIMD3<Float>(repeating: Float(CityFinale.pieceRadius * Finale3D.stageUnit * 3.4 * coinBoost))
                rays.simdEulerAngles = SIMD3<Float>(0, 0, Float(t * 0.6))
            }
        }

        let dy = placeMountain(t)
        if !footLandmarks.isEmpty {
            // they fade in where they stand as the mountain comes, and out with the mist before the ring;
            // they fill a tall screen's empty foreground, so a wide one (where the city's own skyline already
            // lines the mountain's foot) leaves them out
            let tall = FinaleFraming.tallness(w / max(1, h))
            let alpha = FinaleDrift.baseAlpha(t: t, mountainAlpha: CityFinale.mountain(t, reducedMotion: reducedMotion).alpha, reducedMotion: reducedMotion)
                * CityFinale.smooth01(tall / 0.35)
            let k = Float(tall)
            for (i, node) in footLandmarks.enumerated() {
                node.isHidden = alpha <= 0.01
                if node.isHidden { continue }
                node.opacity = CGFloat(alpha)
                node.simdPosition = footLandmarkSpot(i, tallness: k)
            }
        }
        drift?.update(t: t, mountainAlpha: CityFinale.mountain(t, reducedMotion: reducedMotion).alpha, camera: cameraNode.simdWorldPosition)
        let m = CityFinale.molar(t, reducedMotion: reducedMotion)
        let slotShine = CityFinale.slotShine(t)
        cleanBody.setValue(NSValue(scnVector4: SCNVector4(Float(slotShine), -3, 0, 0)), forKey: "molarFx")
        let pose = FinaleLook.molarPose(cx: m.x, cy: m.y, scale: CityFinale.Molar.scale * m.scale, t: t, faceTilt: 0, turn: t < CityFinale.molarEnd, reducedMotion: reducedMotion)
        lastPose = pose
        placeMolar(
            pose, alpha: m.alpha,
            t: t,
            placed: { i in i == self.worldIndex ? (t >= CityFinale.slot ? finishHere : .empty) : self.finish(i) },
            shineIndex: worldIndex, shine: slotShine, pristine: false,
            endingSeats: false, schools: 1, scatter: 1
        )
        placeProbe(t, mountainDy: dy)
        leadWithShip(t)
        placeWormhole(t)
    }

    /// One frame of the grand finale; `scatterAt`: ending time of the last tap on the finished tooth.
    /// Asks for the next credits city while the last one is shown, and swaps it in where the screen is dark
    /// between two cities, so nothing changes in view.
    private func prepareCredits(_ t: Double, _ credit: (index: Int, alpha: Double)) {
        let held = Self.testHeld
        // the first frame of a city, however late it comes: nothing of it has been seen yet
        let unseen = credit.index != creditsSeen
        creditsSeen = credit.index
        if credit.index >= 0, let own = standing {
            // the city's own show is over: its models make room for the credits'
            own.root.removeFromParentNode()
            standing = nil
            modelLibrary = nil
            modelPreparables = []
        }
        if let ready = creditsBox.take() {
            if ready.index >= credit.index {
                reliefRoot.addChildNode(ready.relief.root)
                creditsNext = ready
            }
        }
        if let next = creditsNext, next.index <= credit.index {
            creditsNext = nil
            if next.index == credit.index && (unseen || credit.alpha < 0.05 || held) {
                creditsCity?.relief.root.removeFromParentNode()
                creditsCity = next
            } else {
                next.relief.root.removeFromParentNode()
            }
        }
        if t >= CityFinale.Ending.finaleStart {
            creditsCity?.relief.root.removeFromParentNode()
            creditsCity = nil
            return
        }
        let wanted = held ? max(0, credit.index) : credit.index + 1
        guard request.qualityTier != .low, wanted > creditsAsked, wanted < CityFinale.campaignPieces else { return }
        creditsAsked = wanted
        let box = creditsBox
        box.ifOpen { [self] in
            guard let plan = CitySkylineModels.finalePlan(forHost: CityFinale.hostIds[wanted]),
                  let library = CityModelLibrary.read(city: plan.kit),
                  let relief = makeRelief(wanted, models: true, credits: library)
            else { return }
            box.prepare(relief.preparables) { box.put((wanted, relief)) }
        }
    }

    private func renderEnding(_ t: Double, w: Double, h: Double, scatterAt: Double) {
        typealias E = CityFinale.Ending
        hideStage()
        let credit = CityFinale.endingCredit(t)
        let lens = setCamera(Finale3D.endingCamera(t, reducedMotion: reducedMotion), w: w, h: h, framing: FinaleFraming.ending(t: t, aspect: w / max(1, h)))
        lastLens = lens
        prepareCredits(t, credit)
        if credit.index >= 0 {
            let within = t - E.creditsStart - Double(credit.index) * E.creditSeconds
            let art = credit.index < arts.count ? arts[credit.index] : nil
            if let relief = showOnly(credit.index) {
                let flash = computeBurstFlash(art?.finale, showT: within - 0.6, dim: credit.alpha)
                updateRelief(relief, t: CityFinale.end, override: credit.alpha, motionAll: reducedMotion ? nil : t, burstA: flash.0, burstB: flash.1)
            }
            setSky(credit.index, aurora: credit.alpha * 0.6, t: t, override: credit.alpha)
            placeShowProps(art, showT: within - 0.6)
        } else {
            _ = showOnly(-1)
            setSky(-1, aurora: t >= E.finaleStart ? 1 : 0.35, t: t, override: 1)
            placeShowProps(nil, showT: -1)
        }

        let place = CityFinale.endingMolarPlace(t, reducedMotion: reducedMotion)
        let snapped = t >= E.snap
        let isPristine = snapped && allGold
        var sweepPos = -3.0
        var sweepStr = 0.0
        if snapped {
            let snapAge = t - E.snap
            if reducedMotion {
                sweepPos = 0
                sweepStr = exp(-snapAge / 0.85) * (isPristine ? 0.5 : 0.35)
            } else if snapAge < 1.35 {
                let s = snapAge / 1.35
                sweepPos = -1.7 + 3.5 * CityFinale.smooth01(s)
                sweepStr = sin(s * Double.pi) * (isPristine ? 1.0 : 0.65)
            } else if isPristine && t >= E.face && t - E.face < 1.2 {
                let s = (t - E.face) / 1.2
                sweepPos = -1.5 + 3.1 * CityFinale.smooth01(s)
                sweepStr = sin(s * Double.pi) * 0.55
            }
        }
        let fxVal = NSValue(scnVector4: SCNVector4(Float(isPristine ? (t >= E.finaleStart ? 1.0 : 0.45) : 0.0), Float(sweepPos), Float(sweepStr), 0))
        (isPristine ? pristineBody : cleanBody).setValue(fxVal, forKey: "molarFx")
        var pose = FinaleLook.molarPose(cx: place.x, cy: place.y, scale: place.scale, t: t, faceTilt: FinaleLook.faceTilt(t, allGold: true), turn: true, reducedMotion: reducedMotion)
        if credit.index >= 0 {
            let pinned = FinaleLook.pinnedToView(lens, x: place.x, y: place.y, scale: place.scale)
            pose.position = pinned.position
            pose.scale = pinned.scale
        }
        lastPose = pose
        // the stardust: each school puffs out as its piece clicks in; once the tooth snaps together
        // they join into one swarm round the whole tooth, which a tap scatters for a moment
        let join = CityFinale.stardustJoin(t, reducedMotion: reducedMotion)
        let scatter = CityFinale.stardustScatter(t - scatterAt, reducedMotion: reducedMotion)
        placeMolar(
            pose, alpha: place.alpha, t: t,
            placed: { i in CityFinale.endingPiece(i, t: t, reducedMotion: self.reducedMotion).arrived ? self.finish(i) : .empty },
            shineIndex: -1, shine: 0, pristine: isPristine,
            endingSeats: true, schools: toothSwarm == nil ? 1 : join.cusps, scatter: scatter
        )
        if let swarm = toothSwarm, !molar.isHidden {
            // upright round the crown's middle, following the molar
            let middle = pose.world(SIMD3<Double>(CityFinale.Molar.bodyCenter.x, CityFinale.Molar.bodyCenter.y, -0.3))
            swarm.node.simdPosition = SIMD3<Float>(Float(middle.x), Float(middle.y), Float(middle.z))
            swarm.node.simdScale = SIMD3<Float>(repeating: Float(pose.scale))
            swarm.set(time: t, spread: join.spread * scatter, opacity: gpuOn ? 0 : join.tooth * place.alpha)
        }
        // the pieces in flight
        flyingRoot.isHidden = false
        for i in 0..<CityFinale.campaignPieces {
            let p = CityFinale.endingPiece(i, t: t, reducedMotion: reducedMotion)
            if p.arrived || p.alpha <= 0 {
                flyingCoins[i]?.isHidden = true
                continue
            }
            if flyingCoins[i] == nil {
                let c = coinNode(i, finish: finish(i) == .empty ? .clean : finish(i))
                flyingCoins[i] = c
                flyingRoot.addChildNode(c)
            }
            guard let coin = flyingCoins[i] else { continue }
            coin.isHidden = false
            // Over the last part of the flight the coin eases into its socket's own place, turn and
            // size on the tilted 3D molar, so it is already exactly there when it clicks in.
            let flight = max(0, min(1, (t - (E.firstPiece + Double(i) * E.pieceGap)) / E.pieceFlight))
            let k = reducedMotion ? 1 : CityFinale.smooth01((flight - 0.55) / 0.45)
            let top = Finale3D.molarCuspTop(i)
            let socket = pose.world(SIMD3<Double>(top.x, top.y, top.z + 0.03))
            let fly = Finale3D.stageWorld(p.x, p.y, 1)
            let at = fly + (socket - fly) * k
            coin.simdPosition = SIMD3<Float>(Float(at.x), Float(at.y), Float(at.z))
            let flyScale = CityFinale.Molar.cuspRadius * place.scale * p.scale * Finale3D.stageUnit
            let socketScale = CityFinale.Molar.cuspRadius * 0.88 * pose.scale
            coin.simdScale = SIMD3<Float>(repeating: Float(flyScale + (socketScale - flyScale) * k))
            let flyTurn = simd_quatf(angle: Float(p.spin), axis: SIMD3<Float>(0, 1, 0))
            coin.simdOrientation = simd_slerp(flyTurn, molar.simdOrientation, Float(k))
            coin.opacity = CGFloat(p.alpha)
        }

        // the last scene: the fractal of starlight rising behind the molar, the signs circling (with
        // the ending's still, cool glint, set once when they are built)
        if t >= E.finaleStart {
            let local = t - E.finaleStart
            let grow = reducedMotion ? CityFinale.smooth01(local / 1.0) : CityFinale.smooth01(local / 1.6)
            let fade = 1 - CityFinale.smooth01((t - (E.end - 0.8)) / 0.8)
            let c = Finale3D.stageWorld(place.x, place.y + 0.15, -10)
            let radius = reducedMotion ? 5.2 : 5.2 * (0.2 + 0.8 * grow)
            bulb.isHidden = false
            bulb.simdPosition = SIMD3<Float>(Float(c.x), Float(c.y), Float(c.z))
            bulb.simdScale = SIMD3<Float>(repeating: Float(radius * 2.4))
            bulbMaterial.setValue(NSValue(scnVector4: SCNVector4(Float(c.x), Float(c.y), Float(c.z), Float(radius))), forKey: "bulbCenter")
            let power = reducedMotion ? 8 : 6 + 2 * CityFinale.smooth01(local / 3)
            bulbMaterial.setValue(NSValue(scnVector4: SCNVector4(Float(reducedMotion ? 0 : local), Float(grow * fade), Float(power), 0)), forKey: "bulbLook")
            for i in 0..<CityFinale.campaignPieces {
                let o = CityFinale.endingEmblemOrbit(i, t: t, reducedMotion: reducedMotion)
                let n = orbitNodes[i]
                n.isHidden = o.alpha <= 0.01
                let wp = Finale3D.stageWorld(o.x, o.y, 1.2)
                n.simdPosition = SIMD3<Float>(Float(wp.x), Float(wp.y), Float(wp.z))
                n.simdScale = SIMD3<Float>(repeating: Float(0.11 * Finale3D.stageUnit * o.alpha))
                n.simdEulerAngles = SIMD3<Float>(0, reducedMotion ? 0 : Float(local * 1.2 + Double(i)), 0)
            }
        }
    }
}

// MARK: - The view

#if canImport(UIKit)
struct FinaleSceneView: UIViewRepresentable {
    let stage: FinaleScene3D
    /// Called on the main thread once SceneKit has prepared the scene (shaders, buffers, textures),
    /// so the show's clock and song start with a smooth first frame.
    var onReady: () -> Void = {}

    func makeUIView(context: Context) -> SCNView {
        let view = SCNView(frame: .zero, options: [SCNView.Option.preferredRenderingAPI.rawValue: SCNRenderingAPI.metal.rawValue])
        configure(view)
        return view
    }

    func updateUIView(_ uiView: SCNView, context: Context) {}

    static func dismantleUIView(_ uiView: SCNView, coordinator: ()) {
        uiView.isPlaying = false
        uiView.delegate = nil
        uiView.scene = nil
    }

    private func configure(_ view: SCNView) {
        view.scene = stage.scene
        view.pointOfView = stage.cameraNode
        stage.prepare(in: view, then: onReady)
        view.delegate = stage
        view.preferredFramesPerSecond = 60
        view.rendersContinuously = true
        view.isPlaying = true
        view.antialiasingMode = SCNAntialiasingMode(AppFeel.finaleSmoothing(isPhone: UIDevice.current.userInterfaceIdiom == .phone, tier: stage.qualityTier))
        view.backgroundColor = .black
        view.isUserInteractionEnabled = false
        view.showsStatistics = FinaleClock.testShowsStatistics
    }
}
#elseif canImport(AppKit)
struct FinaleSceneView: NSViewRepresentable {
    let stage: FinaleScene3D
    /// Called on the main thread once SceneKit has prepared the scene (see the iOS twin above).
    var onReady: () -> Void = {}

    func makeNSView(context: Context) -> SCNView {
        let view = SCNView(frame: .zero, options: [SCNView.Option.preferredRenderingAPI.rawValue: SCNRenderingAPI.metal.rawValue])
        view.scene = stage.scene
        view.pointOfView = stage.cameraNode
        stage.prepare(in: view, then: onReady)
        view.delegate = stage
        view.preferredFramesPerSecond = 60
        view.rendersContinuously = true
        view.isPlaying = true
        view.antialiasingMode = SCNAntialiasingMode(AppFeel.finaleSmoothing(isPhone: false, tier: stage.qualityTier))
        view.backgroundColor = .black
        return view
    }

    func updateNSView(_ nsView: SCNView, context: Context) {}

    static func dismantleNSView(_ nsView: SCNView, coordinator: ()) {
        nsView.isPlaying = false
        nsView.delegate = nil
        nsView.scene = nil
    }
}
#endif

// MARK: - The 2D layer over the 3D show

extension FinalePainter {
    /// Over the 3D city finale: the fireworks' sparks with their tails, rockets, the probe's trail,
    /// shooting stars, the host and their words, and the fades.
    func draw3DOverlay(_ ctx: inout GraphicsContext, t: Double) {
        if request.kind != .ending && t < clock.cityLength {
            drawCity3DOverlay(&ctx, t: t)
        } else {
            drawEnding3DOverlay(&ctx, t: t - clock.cityLength)
        }
    }

    /// How much longer a firework spark's tail is drawn than the way it flew in its last moment.
    private static var sparkTail: Double { 1.9 }

    /// A burst's colour made more its own, so a streak reads as that colour and not as white.
    private func vividSpark(_ c: SIMD3<Double>) -> SIMD3<Double> {
        let linear = SIMD3(pow(c.x, 2.2), pow(c.y, 2.2), pow(c.z, 2.2))
        let lum = simd_dot(linear, SIMD3(0.2126, 0.7152, 0.0722))
        let v = simd_clamp(SIMD3(repeating: lum) + (linear - SIMD3(repeating: lum)) * 1.9, .zero, SIMD3(repeating: 1))
        return SIMD3(pow(v.x, 1 / 2.2), pow(v.y, 1 / 2.2), pow(v.z, 1 / 2.2))
    }

    /// A thin spark that swells toward its head inside a soft glow of its own colour; one that is not moving
    /// is a soft round dot.
    private func sparkStroke(_ ctx: inout GraphicsContext, lens: FinaleLens, head: SIMD3<Double>, tail: SIMD3<Double>, color: Color, size: Double, alpha: Double) {
        guard alpha > 0.004, let a = lens.project(head), var dot = sparkDot.ready(in: ctx) else { return }
        let b = lens.project(tail) ?? a
        let px = max(1.2, lens.pixels(size, depth: a.depth))
        var c = ctx
        c.blendMode = .plusLighter
        func soft(_ radius: Double, _ shade: Color, _ opacity: Double) {
            dot.shading = .color(shade)
            c.opacity = opacity
            c.draw(dot, in: CGRect(x: a.x - radius, y: a.y - radius, width: radius * 2, height: radius * 2))
        }
        soft(px * 2.6, color, alpha * 0.3)
        let length = hypot(a.x - b.x, a.y - b.y)
        let moving = length > px * 0.6
        if moving {
            let nx = -(a.y - b.y) / length
            let ny = (a.x - b.x) / length
            func wedge(_ width: Double, _ opacity: Double) {
                // an eighth as wide at the tail as at the head
                let h = width / 2, t = h * 0.12
                var path = Path()
                path.move(to: CGPoint(x: b.x + nx * t, y: b.y + ny * t))
                path.addLine(to: CGPoint(x: a.x + nx * h, y: a.y + ny * h))
                path.addLine(to: CGPoint(x: a.x - nx * h, y: a.y - ny * h))
                path.addLine(to: CGPoint(x: b.x - nx * t, y: b.y - ny * t))
                path.closeSubpath()
                c.opacity = opacity
                c.fill(path, with: .linearGradient(
                    Gradient(stops: [.init(color: color.opacity(0), location: 0), .init(color: color, location: 0.7), .init(color: color, location: 1)]),
                    startPoint: CGPoint(x: b.x, y: b.y), endPoint: CGPoint(x: a.x, y: a.y)
                ))
            }
            wedge(px * 1.7, alpha * 0.3)
            wedge(px * 0.7, alpha * 0.9)
        }
        soft(px * (moving ? 1.1 : 1.5), color, alpha * (moving ? 0.7 : 0.95))
        soft(px * 0.6, Color(red: 1, green: 0.95, blue: 0.85), alpha * 0.25)
    }

    /// One burst's sparks, each drawn as a tapered streak from its previous position to its head.
    private func paintBurst3D(_ ctx: inout GraphicsContext, lens: FinaleLens, burst: FinaleBurst, index b: Int, showT: Double, show: FinaleShow, center: SIMD3<Double>, scale: Double, size: (Double, Double), dim: Double) {
        let delay = show == .meteors ? 0.0 : 0.9
        let age = showT - burst.t - delay
        let c1 = finaleRGB(burst.colorHex)
        let c2 = finaleRGB(burst.color2Hex)
        if age >= 0 && age < 0.28, let s = lens.project(center) {
            let coreAlpha = 0.52 * dim * CityFinale.smooth01(age / 0.025) * exp(-age / 0.08)
            let coreRadius = lens.pixels(2.2 * scale * (0.45 + 1.3 * CityFinale.smooth01(age / 0.12)), depth: s.depth)
            paintGlow(&ctx, x: s.x, y: s.y, radius: coreRadius, color: finaleColor(c1 + (c2 - c1) * 0.35), alpha: coreAlpha)
        }
        let now = Finale3D.burstSparks(burst, b, showT: showT, show: show, center: center, scale: scale)
        if now.isEmpty { return }
        let v1 = vividSpark(c1)
        let v2 = vividSpark(c2)
        for s in now {
            let color = finaleColor(v1 + (v2 - v1) * s.mix)
            // drawn with a longer tail than it flew in one step, so it reads as a spark and not as a dash
            let head = SIMD3(s.x, s.y, s.z)
            let tail = head + (SIMD3(s.px, s.py, s.pz) - head) * Self.sparkTail
            sparkStroke(&ctx, lens: lens, head: head, tail: tail, color: color, size: s.gen == 0 ? size.0 : size.1, alpha: s.alpha * dim)
        }
    }

    /// A shell that blooms into the city's emblem: its sparks fly out to points along the emblem's
    /// outline, hold the shape, twinkle and droop, then fade. `still` (Reduce Motion): the shape fades
    /// in fully formed and out again, with no flight, twinkle or droop.
    private func paintShapedBurst(_ ctx: inout GraphicsContext, lens: FinaleLens, outline: [SIMD2<Double>], center: SIMD3<Double>, radius: Double, age: Double, colors: (SIMD3<Double>, SIMD3<Double>), size: Double, dim: Double, still: Bool) {
        let life = FinaleShapedBursts.life
        guard age >= 0, age < life else { return }
        let fade: Double
        let fly: Double
        let lag: Double
        let droop: Double
        if still {
            fade = sin(Double.pi * age / life)
            fly = 1
            lag = 1
            droop = 0
        } else {
            if age < 0.28, let s = lens.project(center) {
                let core = 0.5 * dim * CityFinale.smooth01(age / 0.025) * exp(-age / 0.08)
                paintGlow(&ctx, x: s.x, y: s.y, radius: lens.pixels(radius * 0.9, depth: s.depth), color: finaleColor(colors.0 + (colors.1 - colors.0) * 0.4), alpha: core)
            }
            fade = 1 - CityFinale.smooth01((age - 1.3) / 1.0)
            fly = 1 - pow(1 - min(1, age / 0.42), 3)
            lag = 1 - pow(1 - min(1, max(0, age - 0.07) / 0.42), 3)
            droop = 0.3 * pow(max(0, age - 0.5), 2)
        }
        for (i, o) in outline.enumerated() {
            let twinkle = still ? 1 : 0.72 + 0.28 * sin(age * 12 + Double(i) * 2.4)
            let head = SIMD3(center.x + o.x * radius * fly, center.y + o.y * radius * fly - droop, center.z)
            let tail = SIMD3(center.x + o.x * radius * lag, center.y + o.y * radius * lag - droop * 0.8, center.z)
            let color = i % 4 == 0 ? colors.1 : colors.0
            sparkStroke(&ctx, lens: lens, head: head, tail: tail, color: finaleColor(color), size: size, alpha: fade * twinkle * dim)
        }
    }

    /// Reduce Motion: no rocket climbs; a still light swells and fades where the shell would burst.
    private func stillBurstLight(_ ctx: inout GraphicsContext, lens: FinaleLens, burst: FinaleBurst, center: SIMD3<Double>, showT: Double, show: FinaleShow, dim: Double, scale: Double = 1) {
        let delay = show == .meteors ? 0.0 : 0.9
        let still = (showT - burst.t - delay) / 1.6
        guard still >= 0, still < 1, let s = lens.project(center) else { return }
        paintGlow(&ctx, x: s.x, y: s.y, radius: lens.pixels(2.6 * scale, depth: s.depth), color: finaleColor(finaleRGB(burst.colorHex)), alpha: 0.7 * dim * sin(Double.pi * still))
    }

    /// Station Aurora's shooting stars, each a fading line from its head back along its tail.
    private func paintMeteors(_ ctx: inout GraphicsContext, lens: FinaleLens, showT: Double, alpha: Double) {
        for m in CityFinale.meteors(showT) {
            let a = Finale3D.skylineWorld(m.x, m.y, 0)
            let b = Finale3D.skylineWorld(m.tailX, m.tailY, 0)
            guard let pa = lens.project(SIMD3(a.x, a.y, a.z - 4)), let pb = lens.project(SIMD3(b.x, b.y, b.z - 4)) else { continue }
            var line = Path()
            line.move(to: CGPoint(x: pa.x, y: pa.y))
            line.addLine(to: CGPoint(x: pb.x, y: pb.y))
            ctx.stroke(line, with: .linearGradient(
                Gradient(colors: [Color.white.opacity(m.alpha * alpha), Color.white.opacity(0)]),
                startPoint: CGPoint(x: pa.x, y: pa.y), endPoint: CGPoint(x: pb.x, y: pb.y)
            ), style: StrokeStyle(lineWidth: 2, lineCap: .round))
        }
    }

    private func drawCity3DOverlay(_ ctx: inout GraphicsContext, t: Double) {
        guard let city else { return }
        let plan = city.plan
        let aspect = w / max(1, h)
        let lens = FinaleLens(FinaleFraming.camera(t, aspect: aspect, reducedMotion: rm), width: w, height: h, framing: FinaleFraming.city(t: t, aspect: aspect, reducedMotion: rm))
        var glow = ctx
        glow.blendMode = .plusLighter
        let showT = t - CityFinale.blazeEnd
        let dim = 1 - 0.35 * CityFinale.smooth01((t - 14.0) / 1.0)
        // the bursts are large, in the hero shot's sky behind the city (FinaleFraming)
        let tall = FinaleFraming.tallness(aspect)
        let scale = FinaleFraming.heroSky(FinaleFraming.HeroSky.burst, tall)
        let shapeRadius = 2.1 * scale * FinaleFraming.heroSky(FinaleFraming.HeroSky.shape, tall)
        let thick = FinaleFraming.heroSky(FinaleFraming.HeroSky.spark, tall)
        let delay = CityFinale.burstDelay(plan.show)
        // every third shell blooms into the city's emblem, in its colour
        let outline = FinaleEmblemOutline.points(request.signIndex, art: city.art)
        let emblemColor = finaleRGB(city.art.emblem.first?.colorHex ?? CityFinale.Look.starlight)
        if showT >= 0 {
            for (b, burst) in plan.bursts.enumerated() {
                let shared = Finale3D.burstWorld(burst, b)
                // a shaped shell climbs and blooms nearer the middle, so the whole shape stays on screen
                let shaped = FinaleShapedBursts.isShaped(b) && !outline.isEmpty
                let from = FinaleFraming.heroBurstX(burst.x, shaped: shaped)
                let emblemTime = shaped && request.bonusHostId != nil ? t : nil
                let center = FinaleFraming.heroSkyAt(from, burst.y, at: CityFinale.blazeEnd + burst.t + delay, tall: tall, reducedMotion: rm, emblemTime: emblemTime)
                if rm {
                    if shaped {
                        // under Reduce Motion the shape fades in fully formed and out again
                        paintShapedBurst(&glow, lens: lens, outline: outline, center: center, radius: shapeRadius, age: showT - burst.t - delay, colors: (emblemColor, finaleRGB(burst.color2Hex)), size: 0.15 * thick, dim: dim, still: true)
                    } else {
                        stillBurstLight(&glow, lens: lens, burst: burst, center: center, showT: showT, show: plan.show, dim: dim, scale: scale)
                    }
                    continue
                }
                if let r = CityFinale.rocket(burst, showT: showT, show: plan.show) {
                    let y = FinaleFraming.rocketTo(r.y, ground: 0, burstY: shared.y, toY: center.y)
                    let tail = FinaleFraming.rocketTo(max(0, r.y - 1.35), ground: 0, burstY: shared.y, toY: center.y)
                    let head = SIMD3(center.x, y, center.z)
                    sparkStroke(&glow, lens: lens, head: head, tail: SIMD3(center.x, tail, center.z), color: Color(red: 1, green: 0.95, blue: 0.78), size: 0.14 * thick, alpha: 0.95 * dim)
                    if let s = lens.project(head) {
                        paintGlow(&glow, x: s.x, y: s.y, radius: lens.pixels(0.75 * thick, depth: s.depth), color: Color(red: 1, green: 0.95, blue: 0.78), alpha: 0.9 * dim)
                    }
                }
                if !rm {
                    if shaped {
                        paintShapedBurst(&glow, lens: lens, outline: outline, center: center, radius: shapeRadius, age: showT - burst.t - delay, colors: (emblemColor, finaleRGB(burst.color2Hex)), size: 0.15 * thick, dim: dim, still: false)
                    } else {
                        paintBurst3D(&glow, lens: lens, burst: burst, index: b, showT: showT, show: plan.show, center: center, scale: scale, size: (0.16 * thick, 0.11 * thick), dim: dim)
                    }
                }
            }
            if plan.show == .meteors && !rm {
                for m in CityFinale.meteors(showT) {
                    let a = FinaleFraming.heroSkyAt(m.x, m.y, at: t, tall: tall, reducedMotion: false)
                    let b = FinaleFraming.heroSkyAt(m.tailX, m.tailY, at: t, tall: tall, reducedMotion: false)
                    guard let pa = lens.project(SIMD3(a.x, a.y, a.z - 4)), let pb = lens.project(SIMD3(b.x, b.y, b.z - 4)) else { continue }
                    var line = Path()
                    line.move(to: CGPoint(x: pa.x, y: pa.y))
                    line.addLine(to: CGPoint(x: pb.x, y: pb.y))
                    glow.stroke(line, with: .linearGradient(
                        Gradient(colors: [Color.white.opacity(m.alpha), Color.white.opacity(0)]),
                        startPoint: CGPoint(x: pa.x, y: pa.y), endPoint: CGPoint(x: pb.x, y: pb.y)
                    ), style: StrokeStyle(lineWidth: 2.5 + tall, lineCap: .round))
                }
            }
        }
        // the emblem rocket climbing to the burst
        if let rocket = CityFinale.emblemRocket(t), !rm {
            let p = Finale3D.stageWorld(rocket.x, rocket.y, 0)
            let k = min(1, max(0, (t - CityFinale.showEnd) / (CityFinale.emblemBurst - CityFinale.showEnd)))
            let y = p.y - 6 + (Finale3D.emblemCenter.y - (p.y - 6)) * k
            let head = SIMD3(0, y, Finale3D.emblemCenter.z)
            sparkStroke(&glow, lens: lens, head: head, tail: SIMD3(0, y - 1.6, Finale3D.emblemCenter.z), color: Color(red: 1, green: 0.95, blue: 0.78), size: 0.18, alpha: 1)
            if let s = lens.project(head) {
                paintGlow(&glow, x: s.x, y: s.y, radius: lens.pixels(1.0, depth: s.depth), color: Color(red: 1, green: 0.95, blue: 0.78), alpha: 0.95)
            }
        }
        // the probe's trail and brief touchdown sparkle ring on the climbed ledge
        if !rm {
            let m = CityFinale.mountain(t, reducedMotion: rm)
            let dy = m.dy
            // (in the opening flight the ship is close by, with no trail)
            let flying = clock.lead > 0 && FinaleTour.share(t, reducedMotion: false) > 0
            for k in 1...7 where !flying {
                let past = CityFinale.probe(t - Double(k) * 0.04, reducedMotion: false, climbTo: request.worldIndex, summit: atTop)
                if past.space == .hidden { continue }
                let wp = FinaleScene3D.probeWorld(past, at: t, mountainDy: dy)
                guard let s = lens.project(wp) else { continue }
                paintGlow(&glow, x: s.x, y: s.y, radius: lens.pixels(past.space == .city ? 0.8 : 0.22, depth: s.depth), color: Color(red: 0.37, green: 0.92, blue: 0.83), alpha: 0.6 * (1 - Double(k) / 8))
            }
            func paintTouchdown(at: Double, ledgeIdx: Int) {
                let age = t - at
                guard m.alpha > 0.01, age >= 0, age <= 0.5 else { return }
                let l = Finale3D.ledge(ledgeIdx)
                let w0 = Finale3D.stageWorld(l.x, l.y + dy, l.z * Finale3D.stageUnit)
                let r = 0.25 + 1.3 * CityFinale.smooth01(age / 0.45)
                let fade = (1 - age / 0.5) * m.alpha * 0.85
                for j in 0..<10 {
                    let a = (Double.pi * 2 * Double(j)) / 10 + age * 1.4
                    let wp = SIMD3(w0.x + cos(a) * r, w0.y + sin(a) * r * 0.45 + age * 0.6, w0.z + 0.15)
                    guard let s = lens.project(wp) else { continue }
                    paintGlow(&glow, x: s.x, y: s.y, radius: lens.pixels(0.22, depth: s.depth), color: finaleHex(CityFinale.Look.starlight), alpha: fade)
                }
            }
            paintTouchdown(at: CityFinale.climbHop, ledgeIdx: request.worldIndex)
            if atTop { paintTouchdown(at: CityFinale.summitHop, ledgeIdx: CityFinale.campaignPieces) }
        }
        // where there is no aurora, the city's shape goes off once behind the summit as the probe lands
        // (not under Reduce Motion: its still climb shot is framed tight on the mountain, with no sky
        // over the summit to hold it)
        if !FinaleFraming.hasAurora(request.worldIndex), !rm, !outline.isEmpty {
            let m = CityFinale.mountain(t, reducedMotion: rm)
            if m.alpha > 0.01 {
                let l = Finale3D.ledge(CityFinale.campaignPieces)
                let top = Finale3D.stageWorld(l.x, l.y + m.dy, l.z * Finale3D.stageUnit)
                // high over the summit, clear of the prize tooth, under the top of the screen
                let center = SIMD3(top.x, top.y + 4.2, top.z - 6)
                paintShapedBurst(&glow, lens: lens, outline: outline, center: center, radius: 1.9, age: t - CityFinale.climbHop, colors: (emblemColor, SIMD3(1, 0.97, 0.9)), size: 0.11, dim: m.alpha, still: false)
            }
        }
        // the climb ends at the stars: a few twinkling round the summit, just behind the peak (still
        // under Reduce Motion), as the web's placeMountain draws them
        let mountainNow = CityFinale.mountain(t, reducedMotion: rm)
        if mountainNow.alpha > 0.01 {
            for (k, star) in CityFinale.summitStars.enumerated() {
                let wp = Finale3D.stageWorld(star.x, star.y + mountainNow.dy, 0)
                guard let s = lens.project(SIMD3(wp.x, wp.y, wp.z - 0.6)) else { continue }
                let twinkle = CityFinale.summitStarTwinkle(k, t: t, reducedMotion: rm)
                let hex: UInt32 = k % 2 == 0 ? CityFinale.Look.starlight : 0xFFFFFF
                paintGlow(&glow, x: s.x, y: s.y, radius: lens.pixels(0.32 * star.size, depth: s.depth), color: finaleHex(hex), alpha: mountainNow.alpha * twinkle * 0.9)
            }
            // and specks of stardust drift down from the stars beside the tooth (held still under Reduce Motion)
            for j in 0..<CityFinale.summitMotes {
                let mote = CityFinale.summitMote(j, t: t, reducedMotion: rm)
                let wp = Finale3D.stageWorld(mote.x, mote.y + mountainNow.dy, 0)
                guard let s = lens.project(SIMD3(wp.x, wp.y, wp.z - 0.6)) else { continue }
                let hex: UInt32 = j % 2 == 0 ? CityFinale.Look.starlight : 0xFFFFFF
                paintGlow(&glow, x: s.x, y: s.y, radius: lens.pixels(0.2 * mote.size, depth: s.depth), color: finaleHex(hex), alpha: mountainNow.alpha * mote.alpha)
            }
        }
        // the window at the end of the wormhole: the next city, with little wormholes in its sky
        if let win = Finale3D.wormholeWindow(t, reducedMotion: rm) {
            let cover = hypot(w, h)
            let next = CityFinale.climbStatus(request.campaign).next
            if let s = lens.project(win.center), s.depth > 0.08 {
                paintWormholeWindow(&ctx, x: s.x, y: s.y, r: min(lens.pixels(win.radius, depth: s.depth), cover * 4), cityIndex: next, depth: 2, t: t, alpha: win.alpha, withProbe: true)
            } else {
                paintWormholeWindow(&ctx, x: w / 2, y: h / 2, r: cover, cityIndex: next, depth: 2, t: t, alpha: win.alpha, withProbe: true)
            }
            // Reduce Motion: the next city cross-fades up to fill the screen instead of the dive
            if win.fill > 0.01 {
                paintWormholeWindow(&ctx, x: w / 2, y: h / 2, r: cover, cityIndex: next, depth: 2, t: t, alpha: win.fill, withProbe: true)
            }
        }
        let host = CityFinale.host(t, reducedMotion: rm)
        paintHost(&ctx, city, onLeft: plan.hostOnLeft, rise: host.rise, wave: host.wave)
        // in 3D the bloom carries the moment the probe takes the piece; only a soft flash
        let flash = t >= CityFinale.meet && !rm ? exp(-(t - CityFinale.meet) / 0.12) * 0.22 : 0
        let endingFollows = clock.total > clock.cityLength
        // only the last moment fades, so the next city at the end of the wormhole stays in sight
        let toLight = endingFollows ? 0 : CityFinale.smooth01((t - (CityFinale.end - 0.3)) / 0.3)
        let toDark = endingFollows ? CityFinale.smooth01((t - (CityFinale.end - 0.3)) / 0.3) : 0
        fillScreen(&ctx, color: finaleHex(CityFinale.Look.flash), alpha: flash)
        fillScreen(&ctx, color: Color(red: 0.9, green: 1, blue: 0.98), alpha: toLight)
        fillScreen(&ctx, color: Color(red: 0.004, green: 0.012, blue: 0.047), alpha: toDark)
    }

    private func drawEnding3DOverlay(_ ctx: inout GraphicsContext, t: Double) {
        typealias E = CityFinale.Ending
        let lens = FinaleLens(Finale3D.endingCamera(t, reducedMotion: rm), width: w, height: h, framing: FinaleFraming.ending(t: t, aspect: w / max(1, h)))
        var glow = ctx
        glow.blendMode = .plusLighter
        let credit = CityFinale.endingCredit(t)
        if credit.index >= 0, let c = FinaleModels.city(credit.index) {
            let within = t - E.creditsStart - Double(credit.index) * E.creditSeconds
            for (b, burst) in c.plan.bursts.enumerated() {
                let center = Finale3D.burstWorld(burst, b)
                if rm {
                    stillBurstLight(&glow, lens: lens, burst: burst, center: center, showT: within - 0.6, show: c.plan.show, dim: credit.alpha)
                    continue
                }
                if let r = CityFinale.rocket(burst, showT: within - 0.6, show: c.plan.show) {
                    let p = Finale3D.skylineWorld(r.x, r.y, 0)
                    let tail = Finale3D.skylineWorld(r.x, max(0, r.y - 1.35), 0)
                    let head = SIMD3(p.x, p.y, center.z)
                    sparkStroke(&glow, lens: lens, head: head, tail: SIMD3(tail.x, tail.y, center.z), color: Color(red: 1, green: 0.95, blue: 0.78), size: 0.14, alpha: 0.95 * credit.alpha)
                    if let s = lens.project(head) {
                        paintGlow(&glow, x: s.x, y: s.y, radius: lens.pixels(0.75, depth: s.depth), color: Color(red: 1, green: 0.95, blue: 0.78), alpha: 0.9 * credit.alpha)
                    }
                }
                if !rm {
                    paintBurst3D(&glow, lens: lens, burst: burst, index: b, showT: within - 0.6, show: c.plan.show, center: center, scale: 1, size: (0.16, 0.11), dim: credit.alpha)
                }
            }
            if c.plan.show == .meteors && !rm {
                paintMeteors(&glow, lens: lens, showT: within - 0.6, alpha: credit.alpha)
            }
            paintHost(&ctx, c, onLeft: c.plan.hostOnLeft, rise: credit.alpha, wave: rm ? 0 : 0.5 * sin(Double.pi * 2 * 1.4 * t))
        }
        // every city the player cleaned, in a little bubble over its own piece: all five inside one tooth
        let homes = CityFinale.endingCityBubbles(t)
        if homes > 0.01 {
            let place = CityFinale.endingMolarPlace(t, reducedMotion: rm)
            let pose = FinaleLook.molarPose(cx: place.x, cy: place.y, scale: place.scale, t: t, faceTilt: FinaleLook.faceTilt(t, allGold: true), turn: true, reducedMotion: rm)
            var bubbles: [(index: Int, x: Double, y: Double, r: Double)] = []
            for i in 0..<CityFinale.campaignPieces {
                guard let s = lens.project(pose.world(Finale3D.cuspBubbleLocal(i))) else { continue }
                bubbles.append((i, s.x, s.y, lens.pixels(CityFinale.Molar.cuspRadius * Finale3D.cuspBubble.radius * pose.scale, depth: s.depth)))
            }
            // on a narrow screen the crown of bubbles draws in toward the middle so none is cut off
            let mid = bubbles.reduce(0) { $0 + $1.x } / Double(max(1, bubbles.count))
            let reach = max(1, bubbles.map { abs($0.x - mid) }.max() ?? 1)
            let widest = bubbles.map { $0.r }.max() ?? 0
            let fit = max(0.3, min(1, (min(mid, w - mid) - widest * 1.1 - 6) / reach))
            for b in bubbles {
                let x = mid + (b.x - mid) * fit
                paintWormholeWindow(&ctx, x: x, y: b.y, r: b.r, cityIndex: b.index, depth: 0, t: t, alpha: homes)
                paintBubbleRim(&ctx, x: x, y: b.y, r: b.r, alpha: homes)
            }
        }
        // every few seconds a ribbon of stardust spirals up from the finished tooth toward the stars and
        // fades back into space (the web's renderEnding; none with Reduce Motion)
        let join = CityFinale.stardustJoin(t, reducedMotion: rm)
        let complete = request.finishes.count == CityFinale.campaignPieces && request.finishes.allSatisfy { $0 != .empty }
        if complete && !rm && join.tooth > 0.01 {
            let place = CityFinale.endingMolarPlace(t, reducedMotion: rm)
            var pose = FinaleLook.molarPose(cx: place.x, cy: place.y, scale: place.scale, t: t, faceTilt: FinaleLook.faceTilt(t, allGold: true), turn: true, reducedMotion: rm)
            if CityFinale.endingCredit(t).index >= 0 {
                let pinned = FinaleLook.pinnedToView(lens, x: place.x, y: place.y, scale: place.scale)
                pose.position = pinned.position
                pose.scale = pinned.scale
            }
            let middle = pose.world(SIMD3<Double>(CityFinale.Molar.bodyCenter.x, CityFinale.Molar.bodyCenter.y, -0.3))
            let starlight = finaleHex(CityFinale.Look.starlight)
            for j in 0..<CityFinale.Stardust.ribbonCount {
                let r = CityFinale.stardustRibbon(j, t: t, reducedMotion: rm)
                // drawn over the 3D view: skip the few still low behind the tooth, which it would hide
                if r.alpha <= 0.004 || (r.z < 0 && abs(r.x) < 1.1 && r.y < 1.0) { continue }
                guard let s = lens.project(middle + SIMD3(r.x, r.y, r.z) * pose.scale) else { continue }
                paintGlow(&glow, x: s.x, y: s.y, radius: lens.pixels(2 * CityFinale.Stardust.moteSize * 1.1 * pose.scale, depth: s.depth), color: j % 2 == 0 ? starlight : .white, alpha: r.alpha * join.tooth * place.alpha)
            }
        }
        if t >= E.finaleStart {
            let local = t - E.finaleStart
            if !rm {
                for (b, burst) in CityFinale.endingBursts.enumerated() {
                    let center = Finale3D.stageWorld(burst.x, burst.y, -2 + Double(b % 3))
                    paintBurst3D(&glow, lens: lens, burst: burst, index: b, showT: local, show: .fireworks, center: center, scale: CityFinale.endingBurstScale * Finale3D.stageUnit * 0.5, size: (0.06, 0.045), dim: 1)
                }
            }
            // the happy tooth: its face (for everyone who finishes; the wink only for all gold), then "a hug for you"
            let face = CityFinale.endingFace(t, allGold: allGold)
            if face.alpha > 0 {
                let place = CityFinale.endingMolarPlace(t, reducedMotion: rm)
                let pose = FinaleLook.molarPose(cx: place.x, cy: place.y, scale: place.scale, t: t, faceTilt: FinaleLook.faceTilt(t, allGold: true), turn: true, reducedMotion: rm)
                let anchor = pose.faceAnchor()
                if let a = lens.project(anchor.center), let b = lens.project(anchor.side) {
                    let u = hypot(b.x - a.x, b.y - a.y) * 0.78
                    let hug = CityFinale.endingHug(t, reducedMotion: rm)
                    paintFaceAt(&ctx, x: a.x, y: a.y, u: u, alpha: face.alpha, wink: face.wink, happy: hug.happyEyes)
                    paintHugArms(&ctx, x: a.x, y: a.y, u: u, hug: hug, alpha: face.alpha, pristine: allGold)
                    paintHearts(&ctx, x: a.x, y: a.y, u: u, t: t, amount: hug.hearts)
                }
            }
            if allGold {
                if face.alpha > 0 {
                    if !rm {
                        // starlight rain over everything as delicate falling streaks, a few of them starlight blue
                        let rainCol = finaleHex(CityFinale.Look.rain)
                        let starCol = finaleHex(CityFinale.Look.starlight)
                        for k in 0..<120 {
                            let age = t - E.face - 0.03 * Double(k)
                            if age < 0 { continue }
                            let fall = (age * (0.9 + 0.7 * Double((k * 37) % 11) / 11)).truncatingRemainder(dividingBy: 5)
                            let x = (Double((k * 53) % 97) / 97 - 0.5) * 30
                            let y = 22 - fall * 4.4
                            let z = Double((k * 29) % 41) / 41 * 12
                            sparkStroke(&glow, lens: lens, head: SIMD3(x, y, z), tail: SIMD3(x, y + 0.65, z), color: k % 6 == 0 ? starCol : rainCol, size: 0.055, alpha: 0.8)
                        }
                    }
                }
            }
        }
        let snapFlash = t >= E.snap && !rm ? exp(-(t - E.snap) / 0.15) * 0.22 : 0
        fillScreen(&ctx, color: finaleHex(CityFinale.Look.flash), alpha: snapFlash)
        fillScreen(&ctx, color: Color(red: 0.004, green: 0.012, blue: 0.047), alpha: CityFinale.smooth01((t - (E.end - 0.6)) / 0.6))
    }
}

// MARK: - The GPU stardust (Sprint 11)
//
// The stardust as a Metal particle simulation beside SceneKit (StardustSim, StardustMetal; the web's
// twin is FinaleStardustGpu.ts). The spike that cleared it: a probe draw encoded inside SceneKit's own
// frame command buffer read the slot SceneKit drew on every one of 598 frames (SCNView and
// SCNRenderer, 4x MSAA, compute slowed to 2 ms), so:
//  - everything is built before the show: pipelines (compiled once per app run), state buffers,
//    three output slots, each with its own buffer-backed geometry; FinaleSceneView asks SceneKit to
//    prepare their shaders, and each part draws invisibly for its first half second;
//  - renderer(_:updateAtTime:) works out the frame (steps, uniforms, the finger) and points the
//    swarm at the slot the GPU wrote last frame, under the molar's pose of that frame;
//  - renderer(_:willRenderScene:atTime:) commits one command buffer on SceneKit's own queue (the
//    fixed steps, then the quads into the next slot), only on frames that step while the stardust
//    shows or is about to, and in the warm-up: a frame with no step draws the last slot again (the
//    finale runs at 60 fps, so that is only clock jitter).
// So frame n draws slot (n - 1) % 3, written by a command buffer committed during frame n - 1, before
// frame n's command buffer exists: same queue, tracked buffers, so the write lands before the read;
// and the slot written now was last drawn two frames ago, which Metal finishes first. Nothing on the
// render thread allocates, waits or locks (the finger's mailbox is only ever tried).

/// Hands a finished credits city from the thread that built it to the render thread. Its shaders are prepared first.
final class FinaleCreditsBox: @unchecked Sendable {
    typealias City = (index: Int, relief: FinaleScene3D.Relief)
    private let lock = NSLock()
    private var ready: City?
    /// The show's view, touched on the main thread only.
    weak var view: SCNView?

    /// Does `work` in the background, unless the show's view is gone: then no more cities are needed.
    func ifOpen(_ work: @escaping () -> Void) {
        nonisolated(unsafe) let work = work
        DispatchQueue.main.async { [self] in
            guard view != nil else { return }
            DispatchQueue.global(qos: .utility).async { work() }
        }
    }

    func put(_ city: City) { lock.withLock { ready = city } }

    /// Never waits: a frame that finds the lock taken looks again the next time.
    func take() -> City? {
        guard lock.try() else { return nil }
        defer { lock.unlock() }
        defer { ready = nil }
        return ready
    }

    func prepare(_ objects: [Any], then: @escaping () -> Void) {
        nonisolated(unsafe) let objects = objects
        nonisolated(unsafe) let then = then
        DispatchQueue.main.async { [self] in
            view?.prepare(objects) { _ in then() }
        }
    }
}

/// A finger on the finale, from the main thread to the render thread: where it is (points, in the
/// full-screen view's space), whether it is down, how many touches have begun (each one a tap) and
/// where the last one began, so a tap that lands and lifts between two frames still bursts there.
final class FinaleTouchMailbox: @unchecked Sendable {
    struct State: Sendable {
        var down = false
        var x = 0.0
        var y = 0.0
        var taps = 0
        var beganX = 0.0
        var beganY = 0.0
    }

    private let lock = OSAllocatedUnfairLock(initialState: State())

    func begin(_ p: CGPoint) {
        lock.withLock {
            $0.down = true
            $0.x = Double(p.x)
            $0.y = Double(p.y)
            $0.beganX = Double(p.x)
            $0.beganY = Double(p.y)
            $0.taps &+= 1
        }
    }

    func move(_ p: CGPoint) { lock.withLock { $0.x = Double(p.x); $0.y = Double(p.y) } }
    func end() { lock.withLock { $0.down = false } }
    /// The render thread: the latest state if the lock is free right now, else nil (it keeps its last).
    func peek() -> State? { lock.withLockIfAvailable { $0 } }
}

/// The GPU stardust's tier for a show, chosen once as it starts: QualityGovernor's from heat and
/// Low Power Mode, capped by the GPU family (Apple 9, the iPhone 15 Pro and 16 Pro: Ultra; Apple 7
/// and 8: Medium; older: Low); nil (the closed-form swarm) when hot or without Metal. Test builds
/// can force either way with a launch argument (`--stardust=gpu`: Ultra whatever the heat or Low
/// Power Mode; `--stardust=closed`), set by AppCoordinator before any show.
enum FinaleStardustTier {
    enum Force: Sendable {
        case gpu, closed
    }

    private static let forced = OSAllocatedUnfairLock<Force?>(initialState: nil)

    /// Test builds only (AppCoordinator checks): the launch argument's choice.
    static func force(_ f: Force?) { forced.withLock { $0 = f } }
    static var forcedChoice: Force? { forced.withLock { $0 } }

    static func heat() -> QualityGovernor.Heat {
        switch ProcessInfo.processInfo.thermalState {
        case .nominal: return .nominal
        case .fair: return .fair
        case .serious: return .serious
        case .critical: return .critical
        @unknown default: return .fair
        }
    }

    static func choose(device: MTLDevice?) -> StardustSim.Tier? {
        guard let device else { return nil }
        switch forcedChoice {
        case .gpu: return .ultra
        case .closed: return nil
        case nil: break
        }
        let heat = heat()
        let lowPower = ProcessInfo.processInfo.isLowPowerModeEnabled
        let base = QualityGovernor.tier(heat: heat, lowPowerMode: lowPower)
        let cap: StardustSim.Tier? = device.supportsFamily(.apple9) ? .ultra : (device.supportsFamily(.apple7) ? .medium : .low)
        return StardustSim.tier(base: base, heat: heat, lowPower: lowPower, deviceCap: cap)
    }
}

/// The stardust kernels' pipelines, compiled once per app run (per device) and kept: a show's
/// parts share them, and a second show compiles nothing.
private final class StardustPipelines: @unchecked Sendable {
    let step: MTLComputePipelineState
    let output: MTLComputePipelineState

    private init(step: MTLComputePipelineState, output: MTLComputePipelineState) {
        self.step = step
        self.output = output
    }

    private static let cache = OSAllocatedUnfairLock<[UInt64: StardustPipelines]>(uncheckedState: [:])

    static func shared(_ device: MTLDevice) -> StardustPipelines? {
        if let hit = cache.withLock({ $0[device.registryID] }) { return hit }
        guard let lib = try? device.makeLibrary(source: StardustMetal.source, options: nil),
              let stepFn = lib.makeFunction(name: "stardust_step"), let outFn = lib.makeFunction(name: "stardust_output"),
              let step = try? device.makeComputePipelineState(function: stepFn),
              let output = try? device.makeComputePipelineState(function: outFn)
        else { return nil }
        let made = StardustPipelines(step: step, output: output)
        cache.withLock { $0[device.registryID] = made }
        return made
    }
}

private enum StardustDraw {
    /// The quads: each mote's place, brightness, size and colour come from its slot (GPU path) or its
    /// texture coordinates (Reduce Motion's still pose); the quad turns to face the camera.
    static let gpuGeometry = """
    #pragma varyings
    float2 moteCorner;
    float4 moteLook;
    #pragma body
    float2 corner = _geometry.texcoords[0];
    float2 lookAS = _geometry.texcoords[1];
    float3 right = normalize((scn_node.inverseModelViewTransform * float4(1.0, 0.0, 0.0, 0.0)).xyz);
    float3 up = normalize((scn_node.inverseModelViewTransform * float4(0.0, 1.0, 0.0, 0.0)).xyz);
    float r = lookAS.y * \(CityFinale.Stardust.moteSize);
    _geometry.position = float4(_geometry.position.xyz + (right * corner.x + up * corner.y) * r, 1.0);
    out.moteCorner = corner;
    out.moteLook = float4(_geometry.color.rgb, lookAS.x);
    """

    /// Reduce Motion: a still pose; the node's one morph weight is its brightness (a plain number
    /// set per frame, nothing boxed), arriving as the position's y (every base position is zero).
    static let stillGeometry = """
    #pragma varyings
    float2 moteCorner;
    float4 moteLook;
    #pragma body
    float bright = _geometry.position.y;
    float3 p = float3(_geometry.texcoords[0].xy, _geometry.texcoords[1].x);
    float size = _geometry.texcoords[1].y;
    float2 corner = _geometry.texcoords[2];
    float own = _geometry.texcoords[3].x;
    float3 right = normalize((scn_node.inverseModelViewTransform * float4(1.0, 0.0, 0.0, 0.0)).xyz);
    float3 up = normalize((scn_node.inverseModelViewTransform * float4(0.0, 1.0, 0.0, 0.0)).xyz);
    _geometry.position = float4(p + (right * corner.x + up * corner.y) * size * \(CityFinale.Stardust.moteSize), 1.0);
    out.moteCorner = corner;
    out.moteLook = float4(_geometry.color.rgb, bright * own);
    """

    static let fragment = """
    #pragma transparent
    #pragma body
    float r = length(in.moteCorner);
    if (r > 1.0 || in.moteLook.a < 0.004) { discard_fragment(); }
    float glow = 1.0 - smoothstep(0.0, 1.0, r);
    float core = 1.0 - smoothstep(0.0, 0.3, r);
    _output.color = float4(in.moteLook.rgb * (0.45 * glow * glow + 0.9 * core) * in.moteLook.a, 1.0);
    """

    static func material(_ geometry: String) -> SCNMaterial {
        let m = SCNMaterial()
        m.lightingModel = .constant
        m.blendMode = .add
        m.writesToDepthBuffer = false
        m.readsFromDepthBuffer = true
        m.isDoubleSided = true
        m.shaderModifiers = [.geometry: geometry, .fragment: fragment]
        return m
    }

    static func source(_ values: [Float], semantic: SCNGeometrySource.Semantic, components: Int) -> SCNGeometrySource {
        SCNGeometrySource(
            data: values.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: semantic, vectorCount: values.count / components,
            usesFloatComponents: true, componentsPerVector: components, bytesPerComponent: 4, dataOffset: 0, dataStride: components * 4
        )
    }

    static func quads(_ n: Int) -> (corners: [Float], element: SCNGeometryElement) {
        var corners: [Float] = []
        var idx: [UInt32] = []
        corners.reserveCapacity(n * 8)
        idx.reserveCapacity(n * 6)
        for k in 0..<n {
            corners += [-1, -1, 1, -1, 1, 1, -1, 1]
            let b = UInt32(k * 4)
            idx += [b, b + 1, b + 2, b, b + 2, b + 3]
        }
        let element = SCNGeometryElement(data: idx.withUnsafeBufferPointer { Data(buffer: $0) }, primitiveType: .triangles, primitiveCount: idx.count / 3, bytesPerIndex: 4)
        return (corners, element)
    }
}

/// One part of a show's stardust on the GPU (a city's, or the ending's): its buffers, three output
/// slots and their geometry, all made in init (the pipelines are shared). `update` runs in
/// updateAtTime, `encode` in willRenderScene; neither allocates.
final class StardustMetalPart {
    let node = SCNNode()
    let layout: StardustSim.Layout
    let segment: StardustSim.Segment
    let device: MTLDevice
    private let worldIndex: Int
    private let finishes: [MolarFinish]
    private let pipelines: StardustPipelines
    private let pos: MTLBuffer
    private let vel: MTLBuffer
    private let motes: MTLBuffer
    private var slots: [MTLBuffer] = []
    private(set) var geoms: [SCNGeometry] = []
    /// The molar's pose each slot was written for: the swarm is drawn under it, so a slot's motes and
    /// its world-anchored shapes sit exactly where they were worked out.
    private var slotPose = [FinaleMolarPose](repeating: FinaleMolarPose(position: .zero, scale: 1, pitch: 0, yaw: 0), count: 3)
    private var framePose = FinaleMolarPose(position: .zero, scale: 1, pitch: 0, yaw: 0)
    private var u: StardustMetal.Uniforms
    private var simT = 0.0
    private var steps = 0
    private var stepFrom = 0.0
    private var written = -1
    private var frame = 0
    private var wantsEncode = false
    private let activeFrom: Double
    private var tapAt = -100.0
    /// Shows its motes this frame (the kill switch counts only those frames).
    private(set) var visible = false

    init?(device: MTLDevice, segment: StardustSim.Segment, worldIndex: Int, finishes: [MolarFinish], tier: StardustSim.Tier, signIndex: Int) {
        let L = StardustSim.layout(segment, worldIndex: worldIndex, finishes: finishes, tier: tier, signIndex: signIndex)
        guard L.count > 0, let pipelines = StardustPipelines.shared(device) else { return nil }
        self.device = device
        self.layout = L
        self.segment = segment
        self.worldIndex = worldIndex
        self.finishes = finishes
        self.pipelines = pipelines
        activeFrom = segment == .city ? CityFinale.meet - 1 : 0
        let st = StardustMetal.state(StardustSim.initial(L, 0))
        let m = StardustMetal.motes(L) { FinaleLook.linear($0) }
        guard let pos = device.makeBuffer(bytes: st.pos, length: L.count * 16, options: .storageModeShared),
              let vel = device.makeBuffer(bytes: st.vel, length: L.count * 16, options: .storageModeShared),
              let motes = device.makeBuffer(bytes: m, length: L.count * MemoryLayout<StardustMetal.Mote>.stride, options: .storageModeShared)
        else { return nil }
        self.pos = pos
        self.vel = vel
        self.motes = motes
        u = StardustMetal.uniforms(L)
        let (corners, element) = StardustDraw.quads(L.count)
        let cornerSrc = StardustDraw.source(corners, semantic: .texcoord, components: 2)
        let material = StardustDraw.material(StardustDraw.gpuGeometry)
        let n = L.count * StardustMetal.verticesPerMote
        for _ in 0..<3 {
            guard let buf = device.makeBuffer(length: n * StardustMetal.vertexStride, options: .storageModeShared) else { return nil }
            let place = SCNGeometrySource(buffer: buf, vertexFormat: .float3, semantic: .vertex, vertexCount: n, dataOffset: 0, dataStride: StardustMetal.vertexStride)
            let brightSize = SCNGeometrySource(buffer: buf, vertexFormat: .float2, semantic: .texcoord, vertexCount: n, dataOffset: 12, dataStride: StardustMetal.vertexStride)
            let color = SCNGeometrySource(buffer: buf, vertexFormat: .float3, semantic: .color, vertexCount: n, dataOffset: 20, dataStride: StardustMetal.vertexStride)
            let g = SCNGeometry(sources: [place, cornerSrc, brightSize, color], elements: [element])
            g.materials = [material]
            // the motes swim round the tooth and gather into shapes: keep the whole reach in bounds
            let reach = SCNFloat(StardustSim.maxRadius * 2.5 + 3)
            g.boundingBox = (min: SCNVector3(-reach, -reach, -reach), max: SCNVector3(reach, reach, reach))
            slots.append(buf)
            geoms.append(g)
        }
        node.renderingOrder = 9
        node.categoryBitMask = 2
        node.isHidden = true
    }

    /// The pose to draw this frame's slot under (the one it was written for).
    var drawPose: FinaleMolarPose? { written >= 0 ? slotPose[written] : nil }

    /// The frame's work in updateAtTime, under the molar's pose `pose`: the steps it will run, the
    /// frame's numbers, the finger (a ray in the molar's units under the same pose, or nil; `tap`
    /// when a touch has begun since the last frame, its burst along `tapRay`), and whether
    /// willRenderScene needs to encode anything.
    func update(
        _ t: Double, pose: FinaleMolarPose,
        ray: (origin: SIMD3<Double>, dir: SIMD3<Double>, velocity: SIMD3<Double>)?,
        tap: Bool, tapRay: (origin: SIMD3<Double>, dir: SIMD3<Double>)?
    ) {
        typealias S = StardustSim
        framePose = pose
        if t < activeFrom { simT = t }
        let adv = S.advance(simT: simT, now: t, reducedMotion: false)
        steps = adv.steps
        stepFrom = adv.simT
        simT = adv.simT + Double(adv.steps) * S.dt
        var any = 0.0
        var soon = 0.0
        for e in 0..<S.Emitter.count {
            let f = S.emitterFrame(e, segment, t, worldIndex: worldIndex, reducedMotion: false)
            u.setEmitter(e, SIMD4(Float(f.x), Float(f.y), Float(f.z), Float(f.w)))
            let a = S.emitterAlpha(e, segment, t, worldIndex: worldIndex, finishes: finishes, reducedMotion: false)
            u.setAlpha(e, Float(a))
            any = max(any, a)
            // a fade about to rise: keep the slots fresh a moment ahead of it
            if any <= 0.004 { soon = max(soon, S.emitterAlpha(e, segment, t + 0.25, worldIndex: worldIndex, finishes: finishes, reducedMotion: false)) }
        }
        let m = S.morph(segment, t)
        u.time = SIMD4(Float(stepFrom), Float(S.dt), Float(m.amount), Float(m.shape))
        if m.amount > 0 {
            // the shape's place matters only while one forms
            let sf = S.shapeFrame(segment, t, reducedMotion: false)
            u.shapeC = SIMD4(Float(sf.c.x), Float(sf.c.y), Float(sf.c.z), 0)
            u.shapeR = SIMD4(Float(sf.r.x), Float(sf.r.y), Float(sf.r.z), 0)
            u.shapeU = SIMD4(Float(sf.u.x), Float(sf.u.y), Float(sf.u.z), 0)
            if steps > 0 {
                let fv = S.shapeFrameVelocity(segment, t, reducedMotion: false)
                u.shapeCv = SIMD4(Float(fv.c.x), Float(fv.c.y), Float(fv.c.z), 0)
                u.shapeRv = SIMD4(Float(fv.r.x), Float(fv.r.y), Float(fv.r.z), 0)
                u.shapeUv = SIMD4(Float(fv.u.x), Float(fv.u.y), Float(fv.u.z), 0)
            }
        }
        u.frame = SIMD4(Float(simT), Float(adv.alpha), Float(t), 0)
        if tap { tapAt = t }
        if let r = ray {
            u.touch0 = SIMD4(Float(r.origin.x), Float(r.origin.y), Float(r.origin.z), 1)
            u.touch1 = SIMD4(Float(r.dir.x), Float(r.dir.y), Float(r.dir.z), 0)
            u.touch2 = SIMD4(Float(r.velocity.x), Float(r.velocity.y), Float(r.velocity.z), 0)
        } else {
            u.touch0.w = 0
            if tap, let r = tapRay {
                // landed and lifted between two frames: the burst still goes where it landed
                u.touch0 = SIMD4(Float(r.origin.x), Float(r.origin.y), Float(r.origin.z), 0)
                u.touch1 = SIMD4(Float(r.dir.x), Float(r.dir.y), Float(r.dir.z), 0)
            }
        }
        // the first half second draws invisibly, so SceneKit has set the swarm up long before it shows
        // (the opening flight before it is far longer than that takes)
        let warming = t < 0.5 && frame < 90
        visible = any > 0.004 && written >= 0
        wantsEncode = warming || (steps > 0 && (any > 0.004 || soon > 0.004))
        if written >= 0, node.geometry !== geoms[written] { node.geometry = geoms[written] }
        node.isHidden = !(visible || (warming && written >= 0))
        if warming && any <= 0.004 { for e in 0..<S.Emitter.count { u.setAlpha(e, 0) } }
    }

    /// willRenderScene: one command buffer on SceneKit's own queue, the steps then this frame's quads
    /// (only when update asked for it).
    func encode(_ queue: MTLCommandQueue) {
        guard wantsEncode, let cb = queue.makeCommandBuffer(), let enc = cb.makeComputeCommandEncoder() else { return }
        enc.setBuffer(pos, offset: 0, index: 0)
        enc.setBuffer(vel, offset: 0, index: 1)
        enc.setBuffer(motes, offset: 0, index: 2)
        let grid = MTLSize(width: layout.count, height: 1, depth: 1)
        let group = MTLSize(width: min(64, pipelines.step.maxTotalThreadsPerThreadgroup), height: 1, depth: 1)
        let size = MemoryLayout<StardustMetal.Uniforms>.stride
        enc.setComputePipelineState(pipelines.step)
        for s in 0..<steps {
            let t0 = stepFrom + Double(s) * StardustSim.dt
            u.setStep(layout, t0: t0)
            u.touch1.w = Float(StardustSim.tapBurst(t0, tapAt: tapAt))
            enc.setBytes(&u, length: size, index: 3)
            enc.dispatchThreads(grid, threadsPerThreadgroup: group)
        }
        let slot = frame % 3
        enc.setComputePipelineState(pipelines.output)
        enc.setBytes(&u, length: size, index: 3)
        enc.setBuffer(slots[slot], offset: 0, index: 4)
        enc.dispatchThreads(grid, threadsPerThreadgroup: group)
        enc.endEncoding()
        cb.commit()
        slotPose[slot] = framePose
        written = slot
        frame &+= 1
    }
}

/// Reduce Motion's stardust: the seeded still pose, no compute at all. A node per emitter (its
/// motes resting in its own units, moved with it) and one per shape (its motes at their places in
/// that shape, placed once as at the middle of its hold); each node's brightness is its one morph
/// weight. A shape cross-fades in place: the resting motes fade out, then the shape fades in.
final class StardustStillParts {
    let root = SCNNode()
    let segment: StardustSim.Segment
    private let layout: StardustSim.Layout
    private let worldIndex: Int
    private let finishes: [MolarFinish]
    private var rest: [(emitter: Int, node: SCNNode, morpher: SCNMorpher, shaped: Bool)] = []
    private var shapes: [(node: SCNNode, morpher: SCNMorpher)] = []

    init(segment: StardustSim.Segment, worldIndex: Int, finishes: [MolarFinish], tier: StardustSim.Tier, signIndex: Int) {
        typealias S = StardustSim
        self.segment = segment
        self.worldIndex = worldIndex
        self.finishes = finishes
        let L = S.layout(segment, worldIndex: worldIndex, finishes: finishes, tier: tier, signIndex: signIndex)
        layout = L
        let still = S.initial(L, 0)
        let twinkle = CityFinale.Stardust.twinkleRate * CityFinale.Stardust.stillTime
        func own(_ k: Int) -> Float {
            let s = sin(twinkle + L.twinkle[k])
            return Float(L.alpha[k] * (0.55 + 0.45 * s * s))
        }
        func build(_ ks: [Int], place: (Int) -> SIMD3<Double>, tint: (Int) -> SIMD3<Float>) -> (SCNNode, SCNMorpher)? {
            guard !ks.isEmpty else { return nil }
            var t0: [Float] = [], t1: [Float] = [], t3: [Float] = [], col: [Float] = []
            for k in ks {
                let p = place(k)
                let c = tint(k)
                for _ in 0..<4 {
                    t0 += [Float(p.x), Float(p.y)]
                    t1 += [Float(p.z), Float(L.size[k])]
                    t3 += [own(k), 0]
                    col += [c.x, c.y, c.z, 1]
                }
            }
            let (corners, element) = StardustDraw.quads(ks.count)
            let zero = StardustDraw.source([Float](repeating: 0, count: ks.count * 12), semantic: .vertex, components: 3)
            let g = SCNGeometry(sources: [
                zero,
                StardustDraw.source(t0, semantic: .texcoord, components: 2),
                StardustDraw.source(t1, semantic: .texcoord, components: 2),
                StardustDraw.source(corners, semantic: .texcoord, components: 2),
                StardustDraw.source(t3, semantic: .texcoord, components: 2),
                StardustDraw.source(col, semantic: .color, components: 4),
            ], elements: [element])
            g.materials = [StardustDraw.material(StardustDraw.stillGeometry)]
            let reach = SCNFloat(StardustSim.maxRadius * 2.5 + 3)
            g.boundingBox = (min: SCNVector3(-reach, -reach, -reach), max: SCNVector3(reach, reach, reach))
            let morpher = SCNMorpher()
            morpher.targets = [SCNGeometry(sources: [StardustDraw.source((0..<(ks.count * 4)).flatMap { _ in [Float(0), 1, 0] }, semantic: .vertex, components: 3)], elements: [element])]
            morpher.calculationMode = .additive
            let node = SCNNode(geometry: g)
            node.morpher = morpher
            morpher.setWeight(0, forTargetAt: 0)
            node.renderingOrder = 9
            node.categoryBitMask = 2
            node.isHidden = true
            return (node, morpher)
        }
        let tintOf = { (k: Int) -> SIMD3<Float> in FinaleLook.linear(CityFinale.Stardust.colors[L.tint[k]]) }
        for e in 0..<S.Emitter.count {
            let ks = (0..<L.count).filter { still[$0].emitter == e }
            let shaped = ks.first.map { (L.join[$0] >= 0 ? L.join[$0] : L.home[$0]) == L.morphEmitter } ?? false
            if let built = build(ks, place: { still[$0].p }, tint: tintOf) {
                root.addChildNode(built.0)
                rest.append((e, built.0, built.1, shaped))
            }
        }
        let participants = (0..<L.count).filter { (L.join[$0] >= 0 ? L.join[$0] : L.home[$0]) == L.morphEmitter }
        let cueTimes: [Double] = segment == .city ? [S.ShapeCues.emblem.start] : [S.ShapeCues.smile.start, S.ShapeCues.constellation.start + 0.01]
        for (which, at) in cueTimes.enumerated() {
            let f = S.shapeFrame(segment, at, reducedMotion: true)
            let built = build(participants, place: { k in
                let sh = which == 0 ? L.shape0[k] : L.shape1[k]
                return f.c + f.r * sh.x + f.u * sh.y
            }, tint: { k in
                let c = FinaleLook.linear(which == 0 ? L.shapeColor0[k] : L.shapeColor1[k])
                return tintOf(k) + (c - tintOf(k)) * Float(S.shapeTint)
            })
            if let built {
                root.addChildNode(built.0)
                shapes.append(built)
            }
        }
        root.isHidden = true
    }

    /// One frame: each emitter's node where its emitter is, each node's brightness.
    func update(_ t: Double) -> Bool {
        typealias S = StardustSim
        let m = S.morph(segment, t)
        var any = false
        for r in rest {
            let f = S.emitterFrame(r.emitter, segment, t, worldIndex: worldIndex, reducedMotion: true)
            r.node.simdPosition = SIMD3<Float>(Float(f.x), Float(f.y), Float(f.z))
            r.node.simdScale = SIMD3<Float>(repeating: Float(f.w))
            let blend = r.shaped ? S.stillBlend(m.amount, homeIsShape: r.emitter == S.Emitter.shape).rest : 1
            let a = S.emitterAlpha(r.emitter, segment, t, worldIndex: worldIndex, finishes: finishes, reducedMotion: true) * blend
            r.node.isHidden = a <= 0.004
            if !r.node.isHidden { r.morpher.setWeight(CGFloat(a), forTargetAt: 0) }
            any = any || !r.node.isHidden
        }
        let shapeAlpha = segment == .city
            ? S.shapeAlpha(t)
            : S.emitterAlpha(S.Emitter.tooth, segment, t, worldIndex: worldIndex, finishes: finishes, reducedMotion: true)
        for (i, s) in shapes.enumerated() {
            let a = i == m.shape ? shapeAlpha * S.stillBlend(m.amount, homeIsShape: false).shape : 0
            s.node.isHidden = a <= 0.004
            if !s.node.isHidden { s.morpher.setWeight(CGFloat(a), forTargetAt: 0) }
            any = any || !s.node.isHidden
        }
        root.isHidden = !any
        return any
    }
}

extension StardustSim.Camera {
    /// The finale lens as the shared touch rule wants it.
    init(_ lens: FinaleLens) {
        self.init(pos: lens.pos, right: lens.right, up: lens.up, forward: lens.forward, tanHalf: lens.tanHalf, width: lens.w, height: lens.h)
    }
}

extension StardustSim.Pose {
    init(_ pose: FinaleMolarPose) {
        self.init(position: pose.position, scale: pose.scale, pitch: pose.pitch, yaw: pose.yaw)
    }
}
