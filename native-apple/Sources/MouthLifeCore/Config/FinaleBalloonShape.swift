import Foundation
import simd

/// The hot-air balloons over Accra's ending: twelve gores in the balloon's two colours with a checked band round the
/// middle, the burner's glow in the mouth, four ropes and a wicker basket. The same numbers as the web edition's
/// `finaleBalloon.ts` (compared by tests/finaleModels.test.ts).
public enum FinaleBalloonShape {
    public static let profile: [(r: Double, y: Double)] = [
        (0, 0.98), (0.26, 0.94), (0.52, 0.81), (0.71, 0.58), (0.8, 0.28), (0.8, 0), (0.71, -0.28), (0.54, -0.54), (0.36, -0.76), (0.24, -0.92)
    ]
    public static let gores = 12
    public static let steps = 3
    /// How far a gore is drawn in at its seams.
    public static let seam: Double = 0.09
    /// The rings whose gores swap colours.
    public static let band = 4..<6

    /// What a corner is painted with: 0 and 1 the balloon's own two colours, then the glow, the ropes, the basket and its rim.
    public static let paints: [UInt32] = [0, 0, 0xFFD98A, 0xE2E8F0, 0xA16A3A, 0x5B3A1E]

    public struct Corner: Equatable, Sendable {
        public let at: SIMD3<Double>
        public let normal: SIMD3<Double>
        public let paint: Int
    }

    /// Every corner of every triangle, in order.
    public static func corners() -> [Corner] {
        var out: [Corner] = []
        func skin(_ ring: Int, _ gore: Int, _ step: Int, _ paint: Int) -> Corner {
            let here = profile[ring]
            let above = profile[max(0, ring - 1)]
            let below = profile[min(profile.count - 1, ring + 1)]
            let u = Double(step) / Double(steps)
            let a = (Double(gore) + u) / Double(gores) * 2 * .pi
            let puff = 1 - seam * (1 - sin(.pi * u))
            let lean = seam * .pi * cos(.pi * u) * Double(gores) / (2 * .pi) / puff
            let (c, s) = (cos(a), sin(a))
            let up = ring == 0 ? 1 : below.r - above.r
            let flat = ring == 0 ? 0 : above.y - below.y
            let n = SIMD3<Double>(c * flat + s * flat * lean, up, s * flat - c * flat * lean)
            return Corner(at: SIMD3<Double>(c * here.r * puff, here.y, s * here.r * puff), normal: simd_normalize(n), paint: paint)
        }
        for ring in 0..<(profile.count - 1) {
            for gore in 0..<gores {
                let paint = (gore + (band.contains(ring) ? 1 : 0)) % 2
                for step in 0..<steps {
                    let a = skin(ring, gore, step, paint), b = skin(ring, gore, step + 1, paint)
                    let c = skin(ring + 1, gore, step + 1, paint), d = skin(ring + 1, gore, step, paint)
                    if ring > 0 { out += [a, b, c] }
                    out += [a, c, d]
                }
            }
        }
        func flatFace(_ corners: [SIMD3<Double>], _ normal: SIMD3<Double>, _ paint: Int) {
            for i in 1..<(corners.count - 1) {
                for at in [corners[0], corners[i], corners[i + 1]] { out.append(Corner(at: at, normal: normal, paint: paint)) }
            }
        }
        // the burner's glow in the mouth
        let mouth = profile[profile.count - 1]
        flatFace((0..<12).map { i in
            let a = Double(i) / 12 * 2 * .pi
            return SIMD3<Double>(cos(a) * mouth.r * 0.95, mouth.y + 0.02, sin(a) * mouth.r * 0.95)
        }, SIMD3<Double>(0, -1, 0), 2)
        /// A four-sided piece from one square to another: the basket, its rim and (thin) a rope.
        func post(_ low: SIMD3<Double>, _ lowHalf: Double, _ high: SIMD3<Double>, _ highHalf: Double, _ paint: Int) {
            let around: [(x: Double, z: Double)] = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
            let lo = around.map { low + SIMD3<Double>($0.x * lowHalf, 0, $0.z * lowHalf) }
            let hi = around.map { high + SIMD3<Double>($0.x * highHalf, 0, $0.z * highHalf) }
            let sides: [SIMD3<Double>] = [SIMD3(0, 0, -1), SIMD3(1, 0, 0), SIMD3(0, 0, 1), SIMD3(-1, 0, 0)]
            for (i, normal) in sides.enumerated() { flatFace([lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]], normal, paint) }
            flatFace(lo, SIMD3(0, -1, 0), paint)
            flatFace(hi, SIMD3(0, 1, 0), paint)
        }
        for (x, z) in [(-1.0, -1.0), (1.0, -1.0), (1.0, 1.0), (-1.0, 1.0)] {
            post(SIMD3(x * 0.18, -1.26, z * 0.18), 0.012, SIMD3(x * 0.15, -0.9, z * 0.15), 0.012, 3)
        }
        post(SIMD3(0, -1.56, 0), 0.16, SIMD3(0, -1.28, 0), 0.2, 4)
        post(SIMD3(0, -1.29, 0), 0.225, SIMD3(0, -1.23, 0), 0.225, 5)
        return out
    }

    /// One number for the whole shape, the same in the web edition's test.
    public static func checksum() -> Double {
        corners().enumerated().reduce(0) { sum, e in
            let (i, c) = (Double(e.offset % 97 + 1), e.element)
            return sum + i * (c.at.x + 2 * c.at.y + 3 * c.at.z + 0.5 * c.normal.x + 0.25 * c.normal.y + 0.125 * c.normal.z + Double(c.paint))
        }
    }
}
