import Foundation

/// The rest of the city on a stage: a second, farther row made of the city's own buildings, softened by the evening
/// haze, where the drawing had only bare slabs. Web twin: `DISTANT_ROW` in src/engine/render/models/cityStage.ts.
public enum CityDistantRow {
    public struct Building: Equatable, Sendable {
        public let model: String
        /// Its light copy is broken: stand the full one.
        public let full: Bool
    }

    public struct Place: Equatable, Sendable {
        public let building: Building
        public let x: Double
        /// The ground under it; a light copy is lowered by `stageGroundingDrop` to touch it.
        public let y: Double
        public let z: Double
        public let size: Double
        public let turnDeg: Double
    }

    /// How much of the horizon's colour the row takes.
    public static let haze = 0.5

    private static func light(_ names: String...) -> [Building] { names.map { Building(model: $0, full: false) } }

    /// By model kit. A city not named here keeps its drawing's far shapes.
    public static let rows: [String: [Building]] = [
        "toronto": light("glass_tower", "brick_tower", "bank_tower", "glass_tower"),
        "new_orleans": light("no_oak", "no_oak") + [Building(model: "no_shotgun", full: true)] + light("no_oak", "no_oak"),
        "tokyo": light("tk_neon_a", "tk_neon_b", "ch_deco", "tk_neon_b")
    ]

    /// The row, the same every time: sizes and turns come from the place in it.
    public static func places(kit: String) -> [Place] {
        guard let row = rows[kit] else { return [] }
        var out: [Place] = []
        var x = -8.0
        while x <= 72 {
            let i = out.count
            let a = (Double(i) * 0.618034).truncatingRemainder(dividingBy: 1)
            let b = (Double(i) * 0.754878).truncatingRemainder(dividingBy: 1)
            out.append(Place(
                building: row[i % row.count], x: x + (b - 0.5) * 0.9, y: -2.1, z: -3.1 - b * 0.5,
                size: 3.9 + (a - 0.4) * 1.3, turnDeg: (a - 0.5) * 50
            ))
            x += 2.7
        }
        return out
    }

    /// Whether a drawn piece makes way on the stage: for a model, or, as a bare slab, for the distant row.
    public static func makesWay(_ piece: SkylinePiece, plan: SkylineModelPlan) -> Bool {
        if CitySkylineModels.isReplaced(piece, plan: plan) { return true }
        if rows[plan.kit] == nil || piece.topColorHex != nil || piece.group > 0 { return false }
        return plan.finaleLeftOutBoxes.contains { CitySkylineModels.isInside(piece, $0) }
    }
}
