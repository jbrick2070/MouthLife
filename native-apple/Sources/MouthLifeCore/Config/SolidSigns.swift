import Foundation
import simd

/// The cities' signs for the finale's solid badge, coins and circling signs: one clean outline to a shape,
/// and round things round. The skyline drawings' own signs are made of a few overlapping pieces and
/// twenty-sided circles: fine while they are small and flat, but a raised edge shows every seam and corner.
/// Web twin: models/solidSigns.ts (the same numbers).
public enum SolidSigns {
    public struct Shape: Sendable {
        public let colorHex: UInt32
        public let outline: [SIMD2<Double>]
    }

    /// How thick the large badge is (the sign's own units; the flat one is 0.14), its raised edge and golds.
    public static let depth = 0.22
    public static let bevel = 0.04
    public static let goldHex: UInt32 = 0xF2B53C
    public static let sideHex: UInt32 = 0xA8741C

    private typealias P = SIMD2<Double>

    private static func points(_ v: [Double]) -> [P] {
        stride(from: 0, to: v.count - 1, by: 2).map { P(v[$0], v[$0 + 1]) }
    }

    /// Tips and notches of the maple leaf's right half, from the stem up to the top point; the left half mirrors them.
    private static let leaf = points([
        0, -0.36, 0.3, -0.5, 0.36, -0.4, 0.68, -0.47, 0.56, -0.28, 0.68, -0.2, 0.36, -0.02,
        0.82, -0.04, 0.76, 0.12, 0.98, 0.24, 0.78, 0.32, 0.86, 0.6, 0.6, 0.46, 0.52, 0.56, 0.27, 0.22,
        0.46, 0.62, 0.31, 0.62, 0.3, 0.84, 0.16, 0.78, 0, 1,
    ])
    /// How far the leaf's edges curve in between a tip and a notch, as a share of their length.
    private static let leafBend = 0.1
    /// The leaf's five veins, from its foot toward the lobes.
    private static let veins = points([0, 0.84, 0.7, 0.42, -0.7, 0.42, 0.5, -0.36, -0.5, -0.36])

    /// The fleur-de-lis: outlines as cubic curves, a start point and then three points to a curve.
    private static let fleurPetal = points([
        0, 1, 0.06, 0.82, 0.28, 0.66, 0.28, 0.4, 0.28, 0.18, 0.13, 0.06, 0.11, -0.14,
        0.04, -0.14, -0.04, -0.14, -0.11, -0.14, -0.13, 0.06, -0.28, 0.18, -0.28, 0.4, -0.28, 0.66, -0.06, 0.82, 0, 1,
    ])
    private static let fleurSide = points([
        0.15, -0.14, 0.18, 0.08, 0.3, 0.52, 0.6, 0.52, 0.82, 0.52, 0.95, 0.35, 0.95, 0.14,
        0.95, -0.04, 0.83, -0.14, 0.71, -0.12, 0.59, -0.1, 0.56, 0.03, 0.64, 0.09, 0.69, 0.13, 0.74, 0.14, 0.73, 0.2,
        0.72, 0.27, 0.64, 0.29, 0.58, 0.27, 0.45, 0.23, 0.37, 0.04, 0.35, -0.14,
    ])
    private static let fleurTail = points([
        -0.1, -0.28, -0.03, -0.28, 0.03, -0.28, 0.1, -0.28, 0.11, -0.46, 0.19, -0.58, 0, -0.92,
        -0.19, -0.58, -0.11, -0.46, -0.1, -0.28,
    ])
    private static let fleurFoot = points([
        0.15, -0.28, 0.22, -0.28, 0.28, -0.28, 0.35, -0.28, 0.36, -0.42, 0.43, -0.49, 0.57, -0.47,
        0.54, -0.66, 0.33, -0.72, 0.23, -0.56, 0.18, -0.48, 0.16, -0.4, 0.15, -0.28,
    ])

    private static func mirrored(_ p: [P]) -> [P] { p.map { P(-$0.x, $0.y) } }

    /// A closed outline from cubic curves.
    private static func curves(_ p: [P], steps: Int = 8) -> [P] {
        var out: [P] = []
        var i = 0
        while i + 3 < p.count {
            for s in 0..<steps {
                let t = Double(s) / Double(steps)
                let u = 1 - t
                var q = p[i] * (u * u * u)
                q += p[i + 1] * (3 * u * u * t)
                q += p[i + 2] * (3 * u * t * t)
                q += p[i + 3] * (t * t * t)
                out.append(q)
            }
            i += 3
        }
        if let last = p.last, let first = p.first, simd_distance(last, first) > 1e-6 { out.append(last) }
        return out
    }

    /// The maple leaf's outline, counterclockwise.
    public static func mapleLeafOutline() -> [SIMD2<Double>] {
        let full = leaf + mirrored(Array(leaf[1..<(leaf.count - 1)])).reversed()
        var out: [P] = []
        for (i, a) in full.enumerated() {
            let b = full[(i + 1) % full.count]
            let c = P((a.x + b.x) / 2 - (b.y - a.y) * leafBend, (a.y + b.y) / 2 + (b.x - a.x) * leafBend)
            for t in [0, 0.25, 0.5, 0.75] {
                let u = 1 - t
                var q = a * (u * u)
                q += c * (2 * t * u)
                q += b * (t * t)
                out.append(q)
            }
        }
        return out
    }

    /// Points along a circle from one angle to another, in degrees (6 apart), both ends included.
    private static func round(_ cx: Double, _ cy: Double, _ r: Double, _ from: Double = 0, _ to: Double = 354) -> [P] {
        let n = max(1, Int((abs(to - from) / 6).rounded()))
        return (0...n).map { i in
            let a = (from + (to - from) * Double(i) / Double(n)) * Double.pi / 180
            return P(cx + cos(a) * r, cy + sin(a) * r)
        }
    }

    private static func band(_ r: Double, _ thick: Double, _ from: Double, _ to: Double) -> [P] {
        round(0, 0, r, from, to) + round(0, 0, r - thick, to, from)
    }

    private static func star(_ cx: Double, _ cy: Double, _ r: Double) -> [P] {
        (0..<10).map { i in
            let a = (90 + Double(i) * 36) * Double.pi / 180
            let reach = i % 2 == 0 ? r : r * 0.42
            return P(cx + cos(a) * reach, cy + sin(a) * reach)
        }
    }

    private static func hand(_ x: Double, _ y: Double, _ wide: Double) -> [P] {
        let len = hypot(x, y)
        let n = P((-y / len) * wide * 0.5, (x / len) * wide * 0.5)
        return [n, P(-n.x, -n.y), P(x - n.x, y - n.y), P(x + n.x, y + n.y)]
    }

    /// The crescent: the right half of a disc, with half of a narrower one taken out, turned to face left.
    private static func crescent() -> [P] {
        // short of the points, where the shape would be narrower than its raised edge, with a small round end
        func edge(_ wide: Double) -> [P] { round(0, 0, 0.9, -78, 78).map { P(0.1 - $0.x * wide, -$0.y) } }
        func end(_ y: Double) -> P { P(0.1 - 0.13, y) }
        return edge(1) + [end(-0.905)] + edge(0.5).reversed() + [end(0.905)]
    }

    /// The sign of the city at `index`, back to front; empty for any other.
    public static func shapes(_ index: Int) -> [Shape] {
        func s(_ color: UInt32, _ outline: [P]) -> Shape { Shape(colorHex: color, outline: outline) }
        switch index {
        case 0: // Toronto: the maple leaf on its stem
            return [s(0xB91C1C, points([-0.032, -0.3, -0.045, -0.98, 0.075, -0.98, 0.032, -0.3])), s(0xDC2626, mapleLeafOutline())]
        case 1: // New Orleans: the fleur-de-lis (a touch of difference between the golds keeps each petal's edge)
            return [
                s(0xDFA70A, curves(fleurSide)), s(0xDFA70B, curves(mirrored(fleurSide))),
                s(0xDFA70C, curves(fleurFoot)), s(0xDFA70D, curves(mirrored(fleurFoot))),
                s(0xEAB308, curves(fleurPetal)), s(0xEAB309, curves(fleurTail)),
                s(0xCA8A04, points([-0.44, -0.29, 0.44, -0.29, 0.44, -0.13, -0.44, -0.13])),
            ]
        case 2: // Neo-Tokyo: the neon acid clock, safe side and acid side
            let marks = [0.0, 90, 180, 270].map { a in
                s(0xF8FAFC, round(0.49 * cos(a * Double.pi / 180), 0.49 * sin(a * Double.pi / 180), 0.06))
            }
            return [
                s(0xF472B6, round(0, 0, 0.98)), s(0x1E1B4B, round(0, 0, 0.84)),
                s(0x34D399, band(0.74, 0.12, -90, 90)), s(0xF59E0B, band(0.74, 0.12, 90, 270)),
            ] + marks + [
                s(0xF1F5F9, hand(0, 0.4, 0.09)), s(0xF1F5F9, hand(0.32, -0.185, 0.09)), s(0xFDE047, round(0, 0, 0.1)),
            ]
        case 3: // Accra & Colorado Springs: Ghana's black star in a ring of red, gold and green
            return [
                s(0xDC2626, band(0.98, 0.14, 90, 210)), s(0xFBBF24, band(0.98, 0.14, 210, 330)), s(0x16A34A, band(0.98, 0.14, 330, 450)),
                s(0xFBBF25, star(0, 0.02, 0.86)), s(0x0F172A, star(0, 0.02, 0.7)),
            ]
        case 4: // Station Aurora: a crescent Moon and stars
            return [
                s(0xE2E8F0, crescent()), s(0xFDE047, star(0.42, 0.22, 0.3)),
                s(0x93C5FD, star(0.5, -0.36, 0.16)), s(0xF8FAFC, round(0.18, 0.62, 0.05)),
            ]
        case 5: // Geyser Reef
            return [
                s(0x18B7B1, round(0, 0.12, 0.53, 180, 360) + [P(0, 1)]), s(0xE0FFF9, round(-0.15, 0.08, 0.19)),
                s(0x0E758A, band(0.77, 0.16, 208, 332)), s(0xFA925B, band(1, 0.13, 226, 314)),
            ]
        case 6: // Lantern Canals
            return [
                s(0xD74737, round(0, 0.11, 0.71)), s(0xFFA839, round(0, 0.11, 0.52)),
                s(0xFFF1A1, points([-0.16, -0.47, 0.16, -0.47, 0.16, 0.69, -0.16, 0.69])),
                s(0x843650, points([-0.39, 0.69, 0.39, 0.69, 0.39, 0.88, -0.39, 0.88])),
                s(0x843650, points([-0.39, -0.66, 0.39, -0.66, 0.39, -0.47, -0.39, -0.47])),
                s(0xE16538, points([-0.22, -0.98, 0.22, -0.98, 0.09, -0.66, -0.09, -0.66])),
            ]
        case 7: // Prism Vault
            return [
                s(0x61D9F9, points([-0.87, 0, 0, 1, -0.31, 0])), s(0xD7FBFF, points([-0.31, 0, 0, 1, 0.31, 0])),
                s(0xF298FF, points([0.31, 0, 0, 1, 0.87, 0])), s(0x4851B8, points([-0.87, 0, -0.31, 0, 0, -1])),
                s(0x338CDF, points([-0.31, 0, 0.31, 0, 0, -1])), s(0x8B58CC, points([0.31, 0, 0.87, 0, 0, -1])),
            ]
        default:
            return []
        }
    }

    /// Fine gold lines on a sign's face (the leaf's veins), each a thin four-sided sliver.
    public static func lines(_ index: Int) -> [[SIMD2<Double>]] {
        guard index == 0 else { return [] }
        let f = P(0, -0.34)
        return veins.map { v in
            let d = v - f
            let n = P(-d.y, d.x) / simd_length(d) * 0.017
            let e = n * 0.3
            return [f - n, v - e, v + e, f + n]
        }
    }

    /// The area inside a closed outline.
    public static func area(_ outline: [SIMD2<Double>]) -> Double { abs(signedArea(outline)) }

    private static func signedArea(_ p: [P]) -> Double {
        var sum = 0.0
        for (i, a) in p.enumerated() {
            let b = p[(i + 1) % p.count]
            sum += a.x * b.y - b.x * a.y
        }
        return sum / 2
    }

    /// How many shapes lie under each one: 0 for the ones at the back. Shapes that only touch are side by side.
    public static func levels(_ shapes: [Shape]) -> [Int] {
        let cut = shapes.map { triangles($0.outline) }
        func covers(_ t: [Double], _ p: P) -> Bool {
            stride(from: 0, to: t.count - 5, by: 6).contains { k in
                let a = P(t[k], t[k + 1]), b = P(t[k + 2], t[k + 3]), c = P(t[k + 4], t[k + 5])
                func side(_ u: P, _ v: P) -> Double { (v.x - u.x) * (p.y - u.y) - (v.y - u.y) * (p.x - u.x) }
                let x = side(a, b), y = side(b, c), z = side(c, a)
                let e = 1e-9
                return (x > e && y > e && z > e) || (x < -e && y < -e && z < -e)
            }
        }
        var out: [Int] = []
        for (i, mine) in cut.enumerated() {
            // in small typed steps: as one expression it is too much for Swift 6.1's type checker
            let middles: [P] = stride(from: 0, to: mine.count - 5, by: 6).map { (k: Int) -> P in
                let x: Double = mine[k] + mine[k + 2] + mine[k + 4]
                let y: Double = mine[k + 1] + mine[k + 3] + mine[k + 5]
                return P(x / 3, y / 3)
            }
            var level = 0
            // lying on it, or (a thin stem under a leaf) with its end poking in underneath
            for j in 0..<i where middles.contains(where: { covers(cut[j], $0) }) || shapes[j].outline.contains(where: { covers(mine, $0) }) {
                level = max(level, out[j] + 1)
            }
            out.append(level)
        }
        return out
    }

    /// A simple outline cut into triangles, six numbers each (by cutting off ears).
    public static func triangles(_ outline: [SIMD2<Double>]) -> [Double] {
        var p: [P] = []
        for q in outline where p.last.map({ simd_distance($0, q) > 1e-7 }) ?? true { p.append(q) }
        if let first = p.first, p.count > 1, simd_distance(first, p[p.count - 1]) <= 1e-7 { p.removeLast() }
        if signedArea(p) < 0 { p.reverse() }
        var out: [Double] = []
        func cross(_ a: P, _ b: P, _ c: P) -> Double { (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) }
        var i = 0
        var misses = 0
        while p.count > 2 && misses <= p.count {
            let n = p.count
            let a = p[(i + n - 1) % n], b = p[i % n], c = p[(i + 1) % n]
            let turn = cross(a, b, c)
            let ear = turn > 1e-12 && !p.contains { q in
                q != a && q != b && q != c && cross(a, b, q) >= 0 && cross(b, c, q) >= 0 && cross(c, a, q) >= 0
            }
            if ear { out += [a.x, a.y, b.x, b.y, c.x, c.y] }
            if ear || abs(turn) <= 1e-12 {
                p.remove(at: i % n)
                misses = 0
                i = i % max(1, p.count)
            } else {
                i = (i + 1) % n
                misses += 1
            }
        }
        return out
    }

    /// The sign of the city at `index` as pieces like the skyline drawing's; `drawn` (that drawing's sign) for any other.
    public static func pieces(_ index: Int, drawn: [SkylinePiece]) -> [SkylinePiece] {
        let shapes = shapes(index)
        guard let like = drawn.first, !shapes.isEmpty else { return drawn }
        return shapes.map {
            SkylinePiece(
                isLight: like.isLight, colorHex: $0.colorHex, order: like.order, centerX: like.centerX,
                triangles: triangles($0.outline), group: like.group
            )
        }
    }
}
