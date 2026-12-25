/// Which of a drawing's lights hang free (a lamp's bulb, a searchlight's beam) and which lie on a building (a
/// window). A window that is still off is a dark window; a free light that is off was a dark wedge in the sky.
/// Web twin: models/freeLights.ts.
public enum FreeLights {
    /// Below this level a free light is not drawn yet (its night level is 0.06).
    public static let from = 0.12

    private static func contains(_ t: [Double], _ i: Int, _ x: Double, _ y: Double) -> Bool {
        func side(_ ax: Double, _ ay: Double, _ bx: Double, _ by: Double) -> Double { (bx - ax) * (y - ay) - (by - ay) * (x - ax) }
        let a = side(t[i], t[i + 1], t[i + 2], t[i + 3])
        let b = side(t[i + 2], t[i + 3], t[i + 4], t[i + 5])
        let c = side(t[i + 4], t[i + 5], t[i], t[i + 1])
        return (a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0)
    }

    /// Whether most of light `piece` has none of the drawing's solid pieces behind it.
    public static func isFree(_ piece: SkylinePiece, in drawing: [SkylinePiece]) -> Bool {
        if !piece.isLight { return false }
        let solid = drawing.filter { !$0.isLight && $0.order < piece.order }
        var covered = 0
        var all = 0
        let t = piece.triangles
        var i = 0
        while i + 5 < t.count {
            let x = (t[i] + t[i + 2] + t[i + 4]) / 3
            let y = (t[i + 1] + t[i + 3] + t[i + 5]) / 3
            all += 1
            if solid.contains(where: { p in stride(from: 0, to: p.triangles.count - 5, by: 6).contains { contains(p.triangles, $0, x, y) } }) {
                covered += 1
            }
            i += 6
        }
        return covered * 2 < all
    }
}
