import Foundation
import simd

/// The mountains of Accra's ending: Pikes Peak between two lower peaks, with snow, forest at the foot, pines, the cog
/// railway with its train, and the summit house with its beacon. They stand behind the skyline in place of the
/// drawing's flat ones, which the hero shot comes close to. The same numbers as the web edition's `finaleRange.ts`
/// (compared by tests/finaleModels.test.ts).
public enum FinaleRange {
    public struct Corner: Sendable {
        /// On the drawing, and how far behind it.
        public let x: Double
        public let y: Double
        public let back: Double
        public let colorHex: UInt32
        public let shade: Double
        public let light: Bool
    }

    /// Each peak: its middle, height, half width, how far back its top is and how far its foot comes forward.
    public static let peaks: [(x: Double, top: Double, half: Double, back: Double, forward: Double)] = [
        (53, 6.7, 8.6, 4.5, 4.3),
        (46, 4.2, 5.6, 3.5, 3.2),
        (64, 4.9, 6.2, 3.5, 3.3)
    ]
    public static let from: Double = 40
    public static let to: Double = 70.5
    public static let front: Double = 0.5
    public static let step: Double = 0.5
    public static let rows = 9
    /// The light on them: from the left, above and in front.
    static let light = SIMD3<Double>(-0.56, 0.6, 0.57)
    /// The railway: from the lodge up to the summit house (x and how far back, at each end).
    public static let track: (x0: Double, back0: Double, x1: Double, back1: Double) = (60.4, 1.5, 53.7, 4.2)

    static func trackAt(_ s: Double) -> (x: Double, back: Double) {
        (track.x0 + (track.x1 - track.x0) * s, track.back0 + (track.back1 - track.back0) * s)
    }

    /// How high the smooth mountains are there.
    public static func height(_ x: Double, _ back: Double) -> Double {
        var h = 0.0
        for p in peaks {
            let far = hypot((x - p.x) / p.half, (back - p.back) / p.forward)
            h = max(h, p.top * (1 - pow(far, 0.92)))
        }
        return h
    }

    /// Every corner of every triangle, in order.
    public static func corners() -> [Corner] {
        var out: [Corner] = []
        /// A flat face, lit by the way it faces. z (how far back) grows away from the camera.
        func face(_ points: [SIMD3<Double>], _ color: UInt32, light isLight: Bool = false, gloom: Double = 0.46) {
            let (a, b, c) = (points[0], points[1], points[2])
            let u = SIMD3<Double>(b.x - a.x, b.y - a.y, a.z - b.z)
            let v = SIMD3<Double>(c.x - a.x, c.y - a.y, a.z - c.z)
            let n = simd_cross(u, v)
            let len = max(1e-9, simd_length(n))
            // every face we see is turned to us or upwards
            let turn: Double = n.z + 0.35 * n.y < 0 ? -1 : 1
            let lit = max(0, turn * simd_dot(n, light) / len)
            let shade = isLight ? 1 : gloom + (1.04 - gloom) * lit
            for i in 1..<(points.count - 1) {
                for p in [points[0], points[i], points[i + 1]] {
                    out.append(Corner(x: p.x, y: p.y, back: p.z, colorHex: color, shade: shade, light: isLight))
                }
            }
        }

        let cols = Int(((to - from) / step).rounded())
        func ground(_ col: Int, _ row: Int) -> SIMD3<Double> {
            func rough(_ seed: Int) -> Double { CityFinale.hash(col * 31 + row, seed) - 0.5 }
            let back = front + Double(row) * step
            let x = from + Double(col) * step
            if row == 0 || col == 0 || col == cols { return SIMD3(x, -0.05, back) }
            let h = height(x, back)
            // the rocks are smoothed under the railway, and at the tops
            var free = 1.0
            for s in 0...8 {
                let at = trackAt(Double(s) / 8)
                free = min(free, hypot(x - at.x, back - at.back) / 0.9)
            }
            for p in peaks { free = min(free, hypot(x - p.x, back - p.back) / 0.6) }
            let wild = h <= 0 ? 0 : free * min(1, h / 1.2)
            return SIMD3(
                x + 0.34 * step * rough(901) * wild,
                max(-0.05, h + 0.62 * rough(902) * wild),
                back + 0.34 * step * rough(903) * wild
            )
        }
        func paint(_ a: SIMD3<Double>, _ b: SIMD3<Double>, _ c: SIMD3<Double>, _ seed: Int) -> UInt32 {
            let y = (a.y + b.y + c.y) / 3
            let x = (a.x + b.x + c.x) / 3
            let chance = CityFinale.hash(seed, 904)
            let top = x > 49.5 && x < 58.5 ? 6.7 : 4.5
            if y > top * 0.66 + 0.7 * (chance - 0.5) { return chance > 0.5 ? 0xF8FAFC : 0xE6EDF7 }
            if y < 0.95 + 0.8 * (chance - 0.5) { return chance > 0.5 ? 0x2B6A45 : 0x24593C }
            let rock: [UInt32] = [0x7B88B8, 0x6B78AA, 0x8A93BB, 0x7580A6]
            return rock[Int(chance * 4) % 4]
        }
        for row in 0..<rows {
            for col in 0..<cols {
                let a = ground(col, row), b = ground(col + 1, row), c = ground(col + 1, row + 1), d = ground(col, row + 1)
                if max(a.y, b.y, c.y, d.y) <= 0 { continue }
                let seed = row * 400 + col * 2
                // the fold alternates, so no grid shows
                if (row + col) % 2 == 0 {
                    face([a, b, c], paint(a, b, c, seed))
                    face([a, c, d], paint(a, c, d, seed + 1))
                } else {
                    face([a, b, d], paint(a, b, d, seed))
                    face([b, c, d], paint(b, c, d, seed + 1))
                }
            }
        }

        // the pines at the foot
        let greens: [UInt32] = [0x1C6B3C, 0x17592F, 0x237A47]
        for i in 0..<26 {
            let x = 40.8 + Double(i) * 1.12 + 0.6 * (CityFinale.hash(i, 911) - 0.5)
            let back = 0.55 + 1.5 * CityFinale.hash(i, 912)
            let tall = 1.15 + 0.75 * CityFinale.hash(i, 913)
            let foot = max(-0.05, height(x, back) - 0.15)
            if foot > 1.9 { continue }
            let green = greens[Int(CityFinale.hash(i, 914) * 3) % 3]
            for tier in 0..<3 {
                let low = foot + tall * (0.1 + 0.26 * Double(tier))
                let high = foot + tall * min(1, 0.52 + 0.26 * Double(tier))
                let wide = tall * (0.27 - 0.065 * Double(tier))
                for k in 0..<6 {
                    let p = Double(k) / 6 * 2 * .pi + Double(i), q = Double(k + 1) / 6 * 2 * .pi + Double(i)
                    face([
                        SIMD3(x + cos(p) * wide, low, back + sin(p) * wide),
                        SIMD3(x + cos(q) * wide, low, back + sin(q) * wide),
                        SIMD3(x, high, back)
                    ], green, gloom: 0.4)
                }
            }
        }

        /// An upright box along a line on the drawing: its two ends (the middle of its foot), height and depth.
        func box(_ start: SIMD3<Double>, _ end: SIMD3<Double>, _ height: Double, _ deep: Double, _ color: UInt32, _ roof: UInt32) {
            let f = deep / 2
            let near: [SIMD3<Double>] = [
                SIMD3(start.x, start.y, start.z - f), SIMD3(end.x, end.y, end.z - f),
                SIMD3(end.x, end.y + height, end.z - f), SIMD3(start.x, start.y + height, start.z - f)
            ]
            let rear = near.map { SIMD3($0.x, $0.y, $0.z + deep) }
            face(near, color, gloom: 0.7)
            face([near[3], near[2], rear[2], rear[3]], roof, gloom: 0.7)
            face([near[0], near[3], rear[3], rear[0]], color, gloom: 0.6)
            face([near[1], near[2], rear[2], rear[1]], color, gloom: 0.6)
        }
        /// A lit window on a box's front: its share of the box from its start to its end, and its height.
        func window(_ start: SIMD3<Double>, _ end: SIMD3<Double>, _ deep: Double, _ a: Double, _ b: Double, _ low: Double, _ high: Double, _ color: UInt32) {
            func at(_ s: Double, _ up: Double) -> SIMD3<Double> {
                let p = start + (end - start) * s
                return SIMD3(p.x, p.y + up, p.z - deep / 2 - 0.015)
            }
            face([at(a, low), at(b, low), at(b, high), at(a, high)], color, light: true)
        }
        func onTrack(_ s: Double, _ up: Double) -> SIMD3<Double> {
            let at = trackAt(s)
            return SIMD3(at.x, max(0, height(at.x, at.back)) + up, at.back)
        }
        // the railway on its bed, and its two cars
        for i in 0..<16 { box(onTrack(Double(i) / 16, 0.02), onTrack(Double(i + 1) / 16, 0.02), 0.13, 0.5, 0x8F9BB0, 0xCBD5E1) }
        for s in [0.36, 0.53] {
            let start = onTrack(s, 0.18), end = onTrack(s + 0.145, 0.18)
            box(start, end, 0.5, 0.42, 0xDC2626, 0xF1F5F9)
            for w in [0.1, 0.4, 0.7] { window(start, end, 0.42, w, w + 0.2, 0.2, 0.4, 0xFDE047) }
        }
        // the summit house and its beacon
        let peak = peaks[0]
        let west = SIMD3<Double>(peak.x - 0.75, peak.top - 0.32, peak.back - 0.1), east = SIMD3<Double>(peak.x + 0.75, peak.top - 0.32, peak.back - 0.1)
        box(west, east, 0.5, 0.7, 0xE2E8F0, 0x94A3B8)
        for w in [0.08, 0.3, 0.52, 0.74] { window(west, east, 0.7, w, w + 0.16, 0.14, 0.36, 0xFDE047) }
        box(SIMD3(peak.x - 0.03, peak.top + 0.18, peak.back), SIMD3(peak.x + 0.03, peak.top + 0.18, peak.back), 0.6, 0.06, 0xE2E8F0, 0xE2E8F0)
        let lamp = SIMD3<Double>(peak.x, peak.top + 0.88, peak.back - 0.05)
        for k in 0..<10 {
            let p = Double(k) / 10 * 2 * .pi, q = Double(k + 1) / 10 * 2 * .pi
            face([
                lamp,
                SIMD3(lamp.x + 0.15 * cos(p), lamp.y + 0.15 * sin(p), lamp.z),
                SIMD3(lamp.x + 0.15 * cos(q), lamp.y + 0.15 * sin(q), lamp.z)
            ], 0xF87171, light: true)
        }
        return out
    }

    /// One number for the whole shape, the same in the web edition's test.
    public static func checksum() -> Double {
        corners().enumerated().reduce(0) { sum, e in
            let c = e.element
            return sum + Double(e.offset % 97 + 1) * (0.1 * c.x + c.y + 2 * c.back + 3 * c.shade + Double(c.colorHex % 251) / 251 + (c.light ? 1 : 0))
        }
    }
}
