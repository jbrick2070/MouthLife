import Foundation

/// How high the gum lies round the playable floor: a collar along the floor's edge, with a point at each seam between
/// two teeth, and the fall away behind it. Web twin: CartridgeMeshBuilder.ts.
public enum GumBed {
    /// How far inside the playable floor a point lies (cartridge units; below zero outside it).
    public static func inside(_ boxes: [AABB2D], x: Double, z: Double) -> Double {
        var best = -999.0
        for b in boxes {
            let dx = min(x - b.minX, b.maxX - x)
            let dz = min(z - b.minZ, b.maxZ - z)
            best = max(best, min(dx, dz))
        }
        return best
    }

    /// How near `x` is to a seam between two teeth: 1 at the seam.
    public static func papilla(_ seams: [Double], x: Double) -> Double {
        seams.reduce(0) { most, seam in
            let d = (x - seam) / 1.35
            return max(most, exp(-d * d))
        }
    }

    /// How much of the collar stands at a point: 1 on its crest, just outside the floor.
    public static func collar(inside: Double) -> Double {
        let d = (inside + 0.5) / 1.6
        return exp(-d * d)
    }

    /// The gum's height (cartridge units).
    public static func height(inside: Double, papilla: Double) -> Double {
        let outerFalloff = inside < -2.0 ? max(-2.6, (inside + 2.0) * 0.28) : 0.0
        let insideDip = inside > 0.6 ? -1.4 : 0.0
        return -0.15 + collar(inside: inside) * (0.62 + 0.75 * papilla) + outerFalloff + insideDip
    }
}
