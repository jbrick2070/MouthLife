import Foundation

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
}
