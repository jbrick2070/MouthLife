import Foundation
import simd

/// Home's balloon as two meshes coloured by their corners: the balloon with its basket, tooth and face, and the hat.
/// The envelope is the finale's balloon (`FinaleBalloonShape`); its basket is wider and hangs lower, on longer ropes,
/// so a tooth can sit in it. Both are one unit tall together from the basket's bottom to the balloon's top, the middle
/// at the origin, +z towards the player. The same shape and numbers as the web edition's `homeBalloonShape.ts`.
public enum HomeBalloonMesh {
    public struct Mesh: Equatable, Sendable {
        /// x, y, z per corner.
        public var positions: [Float] = []
        public var normals: [Float] = []
        /// Linear red, green, blue and 1 per corner.
        public var colors: [Float] = []
        public var indices: [UInt32] = []
        public var triangleCount: Int { indices.count / 3 }
    }

    public struct Parts: Equatable, Sendable {
        public var body: Mesh
        public var hat: Mesh
        /// The balloon's width, in the same units (its height is 1).
        public var width: Double
    }

    /// How much lower the basket hangs, and how much wider it is.
    static let drop = 0.45
    static let wide = 1.7
    /// The envelope's width, and the tooth's share of it.
    static let envelopeWide = 1.6
    static let toothShare = 0.45
    static let rimTop = -1.23 - drop
    static let bottom = -1.56 - drop
    static let top = 0.98
    /// The share of the tooth that is down in the basket.
    static let sunk = 0.3

    /// sRGB paints.
    static let enamel: UInt32 = 0xE6DFCD
    static let ink: UInt32 = 0x422006
    static let glint: UInt32 = 0xF2E6C8
    static let cheek: UInt32 = 0xE58A8F
    static let hatRed: UInt32 = 0xC22A32
    static let cream: UInt32 = 0xE8D9B8

    public static func build(tooth: ModelMesh) -> Parts? {
        let extent = tooth.size
        guard tooth.vertexCount > 0, extent.x > 0, extent.y > 0 else { return nil }
        var body = Mesh()

        // the balloon
        let paints = [HomeBalloon.colors[0], HomeBalloon.colors[1]] + FinaleBalloonShape.paints[2...]
        for (i, corner) in FinaleBalloonShape.corners().enumerated() {
            var p = corner.at
            // the basket, its rim, and the ropes' lower ends
            if corner.paint >= 4 || (corner.paint == 3 && p.y < -1.1) {
                p.x *= wide
                p.z *= wide
                p.y -= drop
            }
            add(&body, at: p, normal: corner.normal, color: linear(paints[corner.paint]))
            body.indices.append(UInt32(i))
        }

        // the tooth
        let size = toothShare * envelopeWide / Double(extent.x)
        let tall = Double(extent.y) * size
        let foot = rimTop - sunk * tall
        let low = SIMD3<Double>(tooth.boundsMin), high = SIMD3<Double>(tooth.boundsMax)
        let base = UInt32(body.positions.count / 3)
        var corners: [SIMD3<Double>] = []
        for i in 0..<tooth.vertexCount {
            let raw = SIMD3<Double>(SIMD3<Float>(tooth.positions[i * 3], tooth.positions[i * 3 + 1], tooth.positions[i * 3 + 2]))
            var p = (raw - (low + high) / 2) * size
            p.y = foot + (raw.y - low.y) * size
            corners.append(p)
            let n = SIMD3<Float>(tooth.normals[i * 3], tooth.normals[i * 3 + 1], tooth.normals[i * 3 + 2])
            // the file's colours are the grooves' baked shade
            let shade = SIMD3<Float>(tooth.colors[i * 3], tooth.colors[i * 3 + 1], tooth.colors[i * 3 + 2])
            add(&body, at: p, normal: SIMD3<Double>(n), color: linear(enamel) * shade)
        }
        body.indices += tooth.indices.map { base + UInt32($0) }

        // the face, laid on the tooth's front: two dark oval eyes with a glint, a smile and rosy cheeks
        let surface = Surface(corners: corners, indices: tooth.indices.map(Int.init))
        let eyes = rimTop + 0.245
        for side in [-1.0, 1.0] {
            oval(&body, on: surface, x: side * 0.12, y: eyes, rx: 0.052, ry: 0.072, lift: 0.03, paint: ink)
            oval(&body, on: surface, x: side * 0.12 - 0.014, y: eyes + 0.024, rx: 0.018, ry: 0.022, lift: 0.042, paint: glint)
            oval(&body, on: surface, x: side * 0.22, y: eyes - 0.105, rx: 0.045, ry: 0.032, lift: 0.026, paint: cheek)
        }
        smile(&body, on: surface, eyes: eyes)

        // the hat: a soft red cone whose tip flops over to one side, with a cream band and pompom
        var hat = Mesh()
        let seat = foot + tall - 0.07
        // the middle of each ring (x, y) and its radius, from the band to the tip
        let spine: [SIMD3<Double>] = [
            [0, 0, 0.21], [0.01, 0.1, 0.15], [0.05, 0.19, 0.1], [0.13, 0.23, 0.065], [0.22, 0.19, 0.035], [0.27, 0.11, 0.012]
        ]
        let sides = 12
        lace(&hat, (0..<spine.count).map { k in
            let here = spine[k], before = spine[max(0, k - 1)], after = spine[min(spine.count - 1, k + 1)]
            let lean = atan2(after.x - before.x, after.y - before.y) // the ring stands square to the spine
            return (0..<sides).map { i in
                let a = Double(i) / Double(sides) * 2 * .pi
                let out = SIMD3<Double>(cos(a) * cos(lean), -cos(a) * sin(lean), sin(a))
                return (SIMD3<Double>(here.x, seat + here.y, 0) + out * here.z, out)
            }
        }, paint: hatRed)
        lace(&hat, (0...6).map { j in
            let v = Double(j) / 6 * 2 * .pi
            return (0..<18).map { i in
                let a = Double(i) / 18 * 2 * .pi
                let out = SIMD3<Double>(cos(v) * cos(a), sin(v), cos(v) * sin(a))
                return (SIMD3<Double>(cos(a) * 0.205, seat + 0.01, sin(a) * 0.205) + out * 0.042, out)
            }
        }, paint: cream)
        ball(&hat, at: [0.28, seat + 0.09, 0], radius: 0.065, paint: cream)

        // one unit tall, the middle at the origin, every face turned the way its normals point
        let unit = 1 / (top - bottom)
        let mid = (top + bottom) / 2
        func finish(_ mesh: inout Mesh) {
            for v in 0..<(mesh.positions.count / 3) {
                mesh.positions[v * 3] *= Float(unit)
                mesh.positions[v * 3 + 1] = Float((Double(mesh.positions[v * 3 + 1]) - mid) * unit)
                mesh.positions[v * 3 + 2] *= Float(unit)
            }
            face(&mesh)
        }
        finish(&body)
        finish(&hat)
        return Parts(body: body, hat: hat, width: envelopeWide * unit)
    }

    static func linear(_ hex: UInt32) -> SIMD3<Float> {
        func channel(_ shift: UInt32) -> Float {
            let c = Float((hex >> shift) & 0xFF) / 255
            return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
        }
        return SIMD3(channel(16), channel(8), channel(0))
    }

    private static func add(_ mesh: inout Mesh, at p: SIMD3<Double>, normal n: SIMD3<Double>, color c: SIMD3<Float>) {
        mesh.positions += [Float(p.x), Float(p.y), Float(p.z)]
        mesh.normals += [Float(n.x), Float(n.y), Float(n.z)]
        mesh.colors += [c.x, c.y, c.z, 1]
    }

    /// Joins rings of corners, each to the next.
    private static func lace(_ mesh: inout Mesh, _ rings: [[(SIMD3<Double>, SIMD3<Double>)]], paint: UInt32) {
        let base = UInt32(mesh.positions.count / 3)
        let n = UInt32(rings[0].count)
        for ring in rings {
            for (at, normal) in ring { add(&mesh, at: at, normal: normal, color: linear(paint)) }
        }
        for r in 0..<UInt32(rings.count - 1) {
            for s in 0..<n {
                let a = base + r * n + s, b = base + r * n + (s + 1) % n
                mesh.indices += [a, b, b + n, a, b + n, a + n]
            }
        }
    }

    private static func ball(_ mesh: inout Mesh, at center: SIMD3<Double>, radius: Double, paint: UInt32) {
        let around = 10, high = 6
        lace(&mesh, (0...high).map { h in
            let lat = (Double(h) / Double(high) - 0.5) * .pi
            return (0..<around).map { s in
                let a = Double(s) / Double(around) * 2 * .pi
                let out = SIMD3<Double>(cos(lat) * cos(a), sin(lat), cos(lat) * sin(a))
                return (center + out * radius, out)
            }
        }, paint: paint)
    }

    /// The tooth's front as seen from the player.
    struct Surface {
        let corners: [SIMD3<Double>]
        let indices: [Int]

        /// The nearest point's z over (x, y); nil beside the tooth.
        func front(x: Double, y: Double) -> Double? {
            var best: Double?
            for t in stride(from: 0, to: indices.count - 2, by: 3) {
                let a = corners[indices[t]], b = corners[indices[t + 1]], c = corners[indices[t + 2]]
                let area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)
                if abs(area) < 1e-12 { continue }
                let u = ((x - a.x) * (c.y - a.y) - (c.x - a.x) * (y - a.y)) / area
                let v = ((b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y)) / area
                if u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9 { continue }
                let z = a.z + u * (b.z - a.z) + v * (c.z - a.z)
                if best.map({ z > $0 }) ?? true { best = z }
            }
            return best
        }

        /// A point `lift` proud of the surface (of the tooth's middle beside it).
        func lay(x: Double, y: Double, lift: Double) -> SIMD3<Double> {
            SIMD3(x, y, max(0, front(x: x, y: y) ?? 0) + lift)
        }
    }

    private static func oval(_ mesh: inout Mesh, on surface: Surface, x: Double, y: Double, rx: Double, ry: Double, lift: Double, paint: UInt32) {
        let sides = 10
        lace(&mesh, [0.02, 0.55, 1].map { share in
            (0..<sides).map { s in
                let a = Double(s) / Double(sides) * 2 * .pi
                return (surface.lay(x: x + cos(a) * rx * share, y: y + sin(a) * ry * share, lift: lift), SIMD3<Double>(0, 0, 1))
            }
        }, paint: paint)
    }

    private static func smile(_ mesh: inout Mesh, on surface: Surface, eyes: Double) {
        let steps = 10
        let base = UInt32(mesh.positions.count / 3)
        for i in 0...steps {
            let a = (1.2 + 0.6 * Double(i) / Double(steps)) * .pi
            for off in [-0.018, 0.018] {
                let r = 0.13 + off
                add(&mesh, at: surface.lay(x: cos(a) * r, y: eyes + 0.03 + sin(a) * r, lift: 0.032), normal: [0, 0, 1], color: linear(ink))
            }
        }
        for i in 0..<UInt32(steps) {
            let a = base + i * 2
            mesh.indices += [a, a + 1, a + 3, a, a + 3, a + 2]
        }
    }

    /// Winds every triangle so that its front is where its corners' normals point.
    private static func face(_ mesh: inout Mesh) {
        func at(_ list: [Float], _ i: UInt32) -> SIMD3<Float> {
            SIMD3(list[Int(i) * 3], list[Int(i) * 3 + 1], list[Int(i) * 3 + 2])
        }
        for t in stride(from: 0, to: mesh.indices.count, by: 3) {
            let (a, b, c) = (mesh.indices[t], mesh.indices[t + 1], mesh.indices[t + 2])
            let flat = simd_cross(at(mesh.positions, b) - at(mesh.positions, a), at(mesh.positions, c) - at(mesh.positions, a))
            if simd_dot(flat, at(mesh.normals, a) + at(mesh.normals, b) + at(mesh.normals, c)) < 0 {
                mesh.indices.swapAt(t + 1, t + 2)
            }
        }
    }
}
