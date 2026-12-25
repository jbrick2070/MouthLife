import Foundation
import simd

/// The lit way up the finale's mountain, laid on the rock. Straight bars between the ledges ran through the
/// crystal columns, and the path showed as floating pieces. Web twin: models/finaleClimbPath.ts.
public enum FinaleClimbPath {
    /// The ribbon's half thickness (stage units), and how far its middle stands off the rock.
    public static let radius = 0.016
    public static let clear = 0.022
    /// Pieces along one stretch between two ledges.
    public static let steps = 24

    /// How far forward the columns reach at stage point (x, y): the front of the rock as it is drawn.
    public static func columnFront(_ columns: [Finale3D.MountainColumn], x: Double, y: Double) -> Double {
        var front = 0.0
        for c in columns {
            // a hexagon standing with a corner toward the viewer
            let dx = abs(x - c.x)
            if dx > c.radius * 0.866 || y > c.top { continue }
            front = max(front, c.z + c.radius - dx * 0.577)
        }
        return front
    }

    /// The points of one stretch, from ledge `a` to ledge `b`, just in front of the rock all the way.
    public static func stretch(_ a: SIMD3<Double>, _ b: SIMD3<Double>, columns: [Finale3D.MountainColumn] = Finale3D.mountainColumns()) -> [SIMD3<Double>] {
        let rock: [Double] = (0...steps).map { i in
            let k = Double(i) / Double(steps)
            let x = a.x + (b.x - a.x) * k
            let y = a.y + (b.y - a.y) * k
            // the ribbon's own width: what stands just beside or below it counts too
            var z = 0.0
            for dx in [-clear, 0, clear] { z = max(z, columnFront(columns, x: x + dx, y: y - clear)) }
            return z + clear
        }
        return rock.enumerated().map { i, z in
            let before = rock[max(0, i - 1)]
            let after = rock[min(steps, i + 1)]
            // eased over the steps of the rock, never back into it
            let k = Double(i) / Double(steps)
            return SIMD3(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, max(z, (before + z + after) / 3))
        }
    }

    public struct Tube: Sendable {
        public var positions: [SIMD3<Double>] = []
        public var normals: [SIMD3<Double>] = []
        /// x runs 0 to 1 along the tube, y round it.
        public var along: [SIMD2<Double>] = []
        public var indices: [UInt16] = []
    }

    /// A six-sided tube through `points`, its faces outward.
    public static func tube(_ points: [SIMD3<Double>], radius: Double) -> Tube {
        var tube = Tube()
        let sides = 6
        for (i, p) in points.enumerated() {
            let tangent = simd_normalize(points[min(points.count - 1, i + 1)] - points[max(0, i - 1)])
            let across = simd_normalize(simd_cross(tangent, SIMD3<Double>(0, 0, 1)))
            let out = simd_cross(across, tangent)
            for k in 0..<sides {
                let a = Double(k) / Double(sides) * 2 * Double.pi
                let n = across * cos(a) + out * sin(a)
                tube.positions.append(p + n * radius)
                tube.normals.append(n)
                tube.along.append(SIMD2(Double(i) / Double(points.count - 1), Double(k) / Double(sides)))
            }
        }
        for i in 0..<(points.count - 1) {
            for k in 0..<sides {
                let a = UInt16(i * sides + k), b = UInt16(i * sides + (k + 1) % sides)
                let c = a + UInt16(sides), d = b + UInt16(sides)
                tube.indices += [a, c, b, b, c, d]
            }
        }
        return tube
    }
}
