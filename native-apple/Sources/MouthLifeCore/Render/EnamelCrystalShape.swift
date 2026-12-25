import Foundation
import simd

/// The opening's enamel crystal and the cut diamond: their shapes and the gem's painted pictures, worked out in code.
/// Swift twin of models/enamelCrystal.ts, cutDiamond.ts and gemPaint.ts, the VR edition's crystal.
public enum EnamelCrystalShape {
    public struct Rod: Sendable {
        public let x, z, baseY, height, radius, heading, leanDeg, twist: Double
    }

    private static let middleHeight = 0.2

    private static func outerRod(_ k: Int, _ share: Double, _ radius: Double, _ leanDeg: Double) -> Rod {
        let heading = Double(k) / 6 * .pi * 2 + 0.26
        return Rod(x: cos(heading) * 0.022, z: sin(heading) * 0.022, baseY: -0.092, height: middleHeight * share,
                   radius: radius, heading: heading, leanDeg: leanDeg, twist: 0.35 + Double(k) * 0.4)
    }

    public static let rods: [Rod] = [
        Rod(x: 0, z: 0, baseY: -0.098, height: middleHeight, radius: 0.028, heading: 0, leanDeg: 0, twist: 0.2),
        outerRod(0, 0.72, 0.021, 17),
        outerRod(1, 0.58, 0.018, 22),
        outerRod(2, 0.8, 0.022, 13),
        outerRod(3, 0.62, 0.019, 20),
        outerRod(4, 0.76, 0.021, 15),
        outerRod(5, 0.55, 0.018, 21),
    ]

    // MARK: Atoms

    public enum Element: Sendable { case calcium, phosphate, oxygen, fluoride }

    /// Ring radii while the atoms gather, and closer once fluoride locks on; wider ones are cut on an upright phone.
    public static let ringRadii: [Double] = [2.7, 3.1, 3.5]
    public static let fluorideRingRadii: [Double] = [2.3, 2.65, 3.0]
    public static let atomRadius = 0.3
    /// The rods are 0.2 units tall as built; on the screen they stand 5.2.
    public static let scale = 26.0

    /// Pitch (about x), roll (about z) and turning speed of each ring.
    public static let orbits: [(pitch: Double, roll: Double, speed: Double)] = [
        (-0.3, 0.5, 0.7), (-0.3, -0.48, -0.55), (-0.42, 0.04, 0.45),
    ]
    public static let slotsPerRing = 8
    private static let ringElements: [Element] = [
        .calcium, .fluoride, .phosphate, .oxygen, .calcium, .fluoride, .phosphate, .oxygen,
    ]
    public static let atoms: [(element: Element, ring: Int, slot: Int)] = (0..<3).flatMap { ring in
        ringElements.enumerated().map { (element: $0.element, ring: ring, slot: $0.offset) }
    }

    /// A place on a ring of radius `radius`, relative to the crystal.
    public static func orbitPoint(ring: Int, angle: Double, radius: Double) -> SIMD3<Double> {
        let o = orbits[ring]
        let x = cos(angle) * radius
        let z = sin(angle) * radius
        let y = -sin(o.pitch) * z
        let c = cos(o.roll), s = sin(o.roll)
        return SIMD3(x * c - y * s, x * s + y * c, z * cos(o.pitch))
    }

    // MARK: Meshes

    /// Flat triangles, no shared corners: x, y, z per vertex, u, v, and linear red, green, blue, alpha.
    public struct Mesh: Sendable {
        public var positions: [Float] = []
        public var normals: [Float] = []
        public var uvs: [Float] = []
        public var colors: [Float] = []

        public init() {}

        public var vertexCount: Int { positions.count / 3 }

        fileprivate mutating func add(_ p: SIMD3<Double>, _ n: SIMD3<Double>, _ uv: SIMD2<Double>, _ c: SIMD3<Double>) {
            positions += [Float(p.x), Float(p.y), Float(p.z)]
            normals += [Float(n.x), Float(n.y), Float(n.z)]
            uvs += [Float(uv.x), Float(uv.y)]
            colors += [Float(c.x), Float(c.y), Float(c.z), 1]
        }
    }

    /// The crystal in screen units, and where each outer rod takes a fluoride atom (near its shoulder).
    public static func crystal() -> (mesh: Mesh, seats: [SIMD3<Double>]) {
        var mesh = Mesh()
        var seats: [SIMD3<Double>] = []
        for (rodIndex, rod) in rods.enumerated() {
            let centre = addRod(rod, rodIndex, to: &mesh)
            guard rodIndex > 0 else { continue }
            let out = SIMD3(cos(rod.heading), 0, sin(rod.heading))
            var seat = (centre + out * rod.radius * 1.05) * scale
            seat.y = (centre.y + rod.height * 0.15) * scale
            seats.append(seat)
        }
        for i in mesh.positions.indices { mesh.positions[i] *= Float(scale) }
        return (mesh, seats)
    }

    private static let shoulder = 0.78
    private static let rings: [(h: Double, r: Double)] = [(0.04, 0.78), (0.45, 1), (shoulder, 1)]
    private static let faceHalf = 26 * Double.pi / 180
    private static let faceShade: [Double] = [1.05, 0.72, 0.95, 0.66, 1.14, 0.82]
    private static let bodyGain = 1.05
    private static let shardYaw = 0.36
    private static let shardPitch = 0.2
    private static let faceBend = 0.16
    private static let shardRows: [Double] = [0.3, 0.64]
    private static let shardStray = 0.13
    private static let edgeGain = 2.6

    public static func linear(_ hex: UInt32) -> SIMD3<Double> {
        func channel(_ v: UInt32) -> Double {
            let c = Double(v & 0xFF) / 255
            return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
        }
        return SIMD3(channel(hex >> 16), channel(hex >> 8), channel(hex))
    }

    private static func chance(_ a: Int, _ b: Int, _ c: Int) -> Double {
        let v = sin(Double(a) * 127.1 + Double(b) * 311.7 + Double(c) * 74.7) * 43758.5453
        return v - v.rounded(.down)
    }

    private struct Corner {
        var p: SIMD3<Double>
        var h, u, s: Double

        func toward(_ o: Corner, _ k: Double, _ s: Double) -> Corner {
            Corner(p: p + (o.p - p) * k, h: h + (o.h - h) * k, u: u + (o.u - u) * k, s: s)
        }
    }

    private static func addRod(_ rod: Rod, _ rodIndex: Int, to mesh: inout Mesh) -> SIMD3<Double> {
        let rootColor = linear(0x6A63B8), midColor = linear(0xB4C8F2), tipColor = linear(0xF2F6FF)
        let lean = rod.leanDeg * .pi / 180
        let axis = SIMD3(sin(lean) * cos(rod.heading), cos(lean), sin(lean) * sin(rod.heading))
        let up0 = SIMD3<Double>(0, 1, 0)
        let tilt = lean == 0 ? simd_quatd(ix: 0, iy: 0, iz: 0, r: 1) : simd_quatd(from: up0, to: simd_normalize(axis))
        let q = tilt * simd_quatd(angle: rod.twist, axis: up0)
        let base = SIMD3(rod.x, rod.baseY, rod.z)
        func at(_ x: Double, _ y: Double, _ z: Double) -> SIMD3<Double> { q.act(SIMD3(x, y, z)) + base }
        let up = q.act(up0)
        let uOff = chance(rodIndex, 1, 3)
        let vOff = chance(rodIndex, 5, 2)

        func tri(_ a: Corner, _ b: Corner, _ c: Corner, _ shade: Double, _ edge: Double, yaw: Double = 0,
                 pitch: Double = 0, bend: Double = 0) {
            let flat = simd_normalize(simd_cross(b.p - a.p, c.p - a.p))
            let side = simd_normalize(simd_cross(up, flat))
            for k in [a, b, c] {
                let n = simd_normalize(flat + side * tan(yaw + bend * k.s) + up * tan(pitch))
                let low: Bool = k.h < 0.5
                let from: SIMD3<Double> = low ? rootColor : midColor
                let to: SIMD3<Double> = low ? midColor : tipColor
                let share: Double = min(1.0, (low ? k.h : k.h - 0.5) / 0.5)
                let lift: Double = 1.0 + edge * (edgeGain - 1.0) * (0.35 + 0.65 * k.h)
                let gain: Double = shade * bodyGain * lift
                let col: SIMD3<Double> = (from + (to - from) * share) * gain
                mesh.add(k.p, n, SIMD2(k.u + uOff, k.h * 0.92 + vOff), col)
            }
        }
        func corner(_ a: Double, _ h: Double, _ hr: Double, _ s: Double) -> Corner {
            Corner(p: at(cos(a) * rod.radius * hr, rod.height * h, sin(a) * rod.radius * hr), h: h, u: -a / (.pi * 2), s: s)
        }

        let root = Corner(p: at(0, -0.006, 0), h: 0, u: 0, s: 0)
        let tip = Corner(p: at(0, rod.height, 0), h: 1, u: 0, s: 0)
        // An upright edge from the foot to the shoulder, with the places its rows of shards meet it.
        let edges: [[Corner]] = (0..<12).map { i in
            let mid = -Double(i / 2) / 6 * .pi * 2
            let a = i % 2 == 0 ? mid + faceHalf : mid - faceHalf
            let s: Double = i % 2 == 0 ? -1 : 1
            let ring = rings.map { corner(a, $0.h, $0.r, s) }
            let rows = shardRows.enumerated().map { r, k in
                ring[1].toward(ring[2], k + (chance(rodIndex, i, r + 40) - 0.5) * 2 * shardStray, s)
            }
            return [ring[0], ring[1]] + rows + [ring[2]]
        }

        for f in 0..<6 {
            let left = edges[f * 2]
            let right = edges[f * 2 + 1]
            let shade = faceShade[f]
            let face = rodIndex * 7 + f
            let rows: [[Corner]] = left.enumerated().map { r, l in
                func cut(_ which: Int) -> Corner {
                    let s = (which == 0 ? -0.72 : 0.1) + 0.62 * chance(face, r, which)
                    return l.toward(right[r], (s + 1) / 2, s)
                }
                return [l, cut(0), cut(1), right[r]]
            }
            let top = rows[rows.count - 1]
            let pointShade = faceShade[(f + 3) % 6]
            for c in 0..<3 {
                tri(root, rows[0][c + 1], rows[0][c], shade * 0.7, 0)
                var point = tip
                point.u = top[1].u
                tri(top[c], top[c + 1], point, pointShade * (0.8 + 0.4 * chance(face, c, 51)), 0,
                    yaw: Double(c - 1) * 0.13, bend: faceBend)
            }
            for r in 0..<(rows.count - 1) {
                let lo = rows[r], hi = rows[r + 1]
                for c in 0..<3 {
                    let rising = (r + c + f) % 2 == 0
                    for half in 0..<2 {
                        let id = r * 6 + c * 2 + half
                        let yaw = (chance(face, id, 11) * 2 - 1) * shardYaw
                        let pitch = (chance(face, id, 23) * 2 - 1) * shardPitch
                        // Mostly dim, a few bright: the far facets that happen to catch the light.
                        let tone = shade * (0.55 + 1.5 * pow(chance(face, id, 37), 3))
                        let t: (Corner, Corner, Corner) = rising
                            ? (half == 0 ? (lo[c], lo[c + 1], hi[c + 1]) : (lo[c], hi[c + 1], hi[c]))
                            : (half == 0 ? (lo[c], lo[c + 1], hi[c]) : (lo[c + 1], hi[c + 1], hi[c]))
                        tri(t.0, t.1, t.2, tone, 0, yaw: yaw, pitch: pitch, bend: faceBend)
                    }
                }
            }

            // The bevel between this face and the next: the two edges' rows meet it at different heights.
            let next = edges[(f * 2 + 2) % 12]
            let far = next.map { c -> Corner in
                var c = c
                if f == 5 { c.u += 1 }
                return c
            }
            tri(root, far[0], right[0], 0.8, 0)
            var i = 0, j = 0
            while i < right.count - 1 || j < far.count - 1 {
                if j == far.count - 1 || (i < right.count - 1 && right[i + 1].h <= far[j + 1].h) {
                    tri(right[i], far[j], right[i + 1], 1, 1)
                    i += 1
                } else {
                    tri(right[i], far[j], far[j + 1], 1, 1)
                    j += 1
                }
            }
            var point = tip
            point.u = far[0].u
            tri(right[right.count - 1], far[far.count - 1], point, 1, 1)
        }
        return at(0, rod.height * 0.45, 0)
    }

    /// A round brilliant cut `radius` wide at its girdle, centred, each facet its own flat shade.
    public static func cutDiamond(radius: Double) -> Mesh {
        let sides = 8.0, tableRadius = 0.56, tableY = 0.36, culetY = -0.84
        let flashes: [Double] = [1.3, 0.55, 1.05, 0.72, 1.45, 0.48, 0.9]
        let ice = linear(0xDBEAFE), deep = linear(0x60A5FA)
        var mesh = Mesh()
        func at(_ step: Double, _ r: Double, _ y: Double) -> SIMD3<Double> {
            let a = -(step / sides) * .pi * 2
            return SIMD3(cos(a) * r, y - (tableY + culetY) / 2, sin(a) * r) * radius
        }
        func facet(_ a: SIMD3<Double>, _ b: SIMD3<Double>, _ c: SIMD3<Double>, _ shade: Double, _ depth: Double) {
            let n = simd_normalize(simd_cross(b - a, c - a))
            let color = (ice + (deep - ice) * depth) * shade
            for p in [a, b, c] { mesh.add(p, n, .zero, color) }
        }
        let top = at(0, 0, tableY), culet = at(0, 0, culetY)
        for k in 0..<8 {
            let d = Double(k)
            let t0 = at(d, tableRadius, tableY), t1 = at(d + 1, tableRadius, tableY)
            let g0 = at(d, 1, 0), gm = at(d + 0.5, 1, 0), g1 = at(d + 1, 1, 0)
            func flash(_ i: Int) -> Double { flashes[(k * 4 + i) % flashes.count] }
            facet(top, t0, t1, 1.15, 0)
            facet(t0, gm, t1, flash(0), 0.1)
            facet(t0, g0, gm, flash(1), 0.35)
            facet(t1, gm, g1, flash(2), 0.35)
            facet(g0, culet, gm, flash(3), 0.6)
            facet(gm, culet, g1, flash(4), 0.6)
        }
        return mesh
    }

    // MARK: The gem's pictures

    public static let matcapSize = 128
    public static let veilSize = 256
    /// The most the highlight may add (linear): bright on sapphire, never white.
    public static let highlight = 0.34

    private static func clamp01(_ v: Double) -> Double { max(0, min(1, v)) }
    private static func smooth(_ a: Double, _ b: Double, _ x: Double) -> Double {
        let t = clamp01((x - a) / (b - a))
        return t * t * (3 - 2 * t)
    }
    private static func toSrgb(_ v: Double) -> Double { v <= 0.0031308 ? v * 12.92 : 1.055 * pow(v, 1 / 2.4) - 0.055 }
    private static func byte(_ v: Double) -> UInt8 { UInt8((clamp01(v) * 255).rounded()) }

    /// What a facet shows for the way it faces, RGBA (row 0 at the bottom): colour in sRGB, highlight in alpha.
    public static func matcapPixels(size px: Int = matcapSize) -> [UInt8] {
        var out = [UInt8](repeating: 0, count: px * px * 4)
        func spot(_ x: Double, _ y: Double, _ cx: Double, _ cy: Double, _ k: Double) -> Double {
            exp(-((x - cx) * (x - cx) + (y - cy) * (y - cy)) * k)
        }
        for j in 0..<px {
            for i in 0..<px {
                var x = (Double(i) + 0.5) / Double(px) * 2 - 1
                var y = (Double(j) + 0.5) / Double(px) * 2 - 1
                let r0 = hypot(x, y)
                if r0 > 0.999 {
                    x /= r0 / 0.999
                    y /= r0 / 0.999
                }
                let r = min(r0, 0.999)
                let lit = smooth(-0.75, 0.7, y * 0.8 - x * 0.45)
                var c = SIMD3(0.008 + 0.03 * lit, 0.03 + 0.26 * lit, 0.2 + 0.72 * lit)
                c += SIMD3(0.05, 0.52, 0.8) * spot(x, y, 0.3, -0.42, 5.5)
                c += SIMD3(0, 0.3, 0.2) * spot(x, y, -0.72, -0.1, 7)
                c += SIMD3(0.3, 0.04, 0.16) * spot(x, y, 0.72, 0.08, 7)
                c += SIMD3(0.5, 0.85, 0.8) * pow(smooth(0.78, 0.98, r), 1.4)
                let star = smooth(0.34, 0.66, y) * smooth(0.62, 0.92, r)
                c += (SIMD3(1, 0.52, 0.16) - c) * star
                let nz = max(0, 1 - x * x - y * y).squareRoot()
                let facing = x * -0.4 + y * 0.5 + nz * 0.768
                func strip(_ cx: Double, _ half: Double) -> Double {
                    pow(1 - smooth(0, half, abs(x - cx)), 2) * (1 - smooth(0.35, 0.8, abs(y - 0.05)))
                }
                let shine = max(smooth(0.95, 0.99, facing), 0.85 * strip(-0.47, 0.07), 0.6 * strip(0.52, 0.06))
                let k = (j * px + i) * 4
                out[k] = byte(toSrgb(clamp01(c.x)))
                out[k + 1] = byte(toSrgb(clamp01(c.y)))
                out[k + 2] = byte(toSrgb(clamp01(c.z)))
                out[k + 3] = byte(highlight * shine)
            }
        }
        return out
    }

    private static func noise(_ x: Double, _ y: Double, _ wx: Int, _ wy: Int, _ seed: Int) -> Double {
        let xi = Int(x.rounded(.down)), yi = Int(y.rounded(.down))
        func h(_ i: Int, _ j: Int) -> Double {
            let a = UInt32(((i % wx) + wx) % wx), b = UInt32(((j % wy) + wy) % wy)
            var v = (a &+ 1) &* 374_761_393 ^ (b &+ 1) &* 668_265_263 ^ UInt32(seed + 1) &* 1_274_126_177
            v = (v ^ (v >> 13)) &* 1_274_126_177
            return Double(v ^ (v >> 16)) / 4_294_967_295
        }
        let fx = x - Double(xi), fy = y - Double(yi)
        let ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
        let a = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * ux
        let b = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * ux
        return a + (b - a) * uy
    }

    /// What is inside the stone, sRGB RGBA: `u` once round a rod, `v` up it, both repeating.
    public static func veilPixels(size px: Int = veilSize) -> [UInt8] {
        var out = [UInt8](repeating: 255, count: px * px * 4)
        for j in 0..<px {
            for i in 0..<px {
                let u = (Double(i) + 0.5) / Double(px)
                let v = (Double(j) + 0.5) / Double(px)
                let warp = noise(u * 6, v * 5, 6, 5, 3) - 0.5
                let warp2 = noise(u * 14, v * 9, 14, 9, 5) - 0.5
                let cloud = noise(u * 9 + warp * 1.6, v * 6 + warp2, 9, 6, 7) * 0.6 + noise(u * 24 + warp2 * 2, v * 14, 24, 14, 9) * 0.4
                let sheet = noise(u * 10 + v * 2 + warp * 1.2, v * 3 + warp2 * 0.5, 10, 3, 11)
                let grain = noise(u * 40 + v * 8 + warp * 4, v * 7, 40, 7, 13)
                let veil = pow(smooth(0.5, 0.95, sheet), 1.4) * (0.45 + 0.55 * grain)
                let ridge = 1 - min(1, abs(noise(u * 16 + v * 3 + warp * 2, v * 3, 16, 3, 17) - 0.5) * 16)
                let thread = ridge * ridge * cloud
                let s1 = u * 3 + v * 2 + warp * 0.12
                let s2 = u * 4 - v * 3 + warp2 * 0.1
                let plane = pow(s1 - s1.rounded(.down), 5) * 0.8 + pow(s2 - s2.rounded(.down), 7) * 0.6
                let face = abs((u * 6).truncatingRemainder(dividingBy: 1) - 0.5) * 2
                let g = (v + face * 0.07) * 4
                let chevron = 1 - min(1, abs(g - g.rounded(.down) - 0.5) * 14)
                let ghost = chevron * chevron * (0.4 + 0.6 * pow(sin(u * .pi * 2), 2))
                let light = 0.3 + 0.24 * cloud + 0.62 * veil + 0.24 * thread + 0.36 * plane + 0.26 * ghost
                let ice = clamp01((light - 0.4) * 1.4)
                let k = (j * px + i) * 4
                out[k] = byte(toSrgb(clamp01(light * (0.62 + 0.38 * ice))))
                out[k + 1] = byte(toSrgb(clamp01(light * (0.8 + 0.2 * ice))))
                out[k + 2] = byte(toSrgb(clamp01(light)))
            }
        }
        return out
    }
}
