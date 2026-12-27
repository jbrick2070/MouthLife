import simd

extension CitySkylineModels {
    /// Brick quay, deciduous trees and the sailing sloop on the lower canal. Keep the central arch open.
    static let lanternCanals = SkylineModelPlan(
        kit: "toronto",
        placements: [
            SkylineModelPlacement("brick_tower", x: -1.5, y: -0.65, z: 0.1, size: 3.5, turnDeg: 8),
            SkylineModelPlacement("maple_tree", x: 2.2, y: -0.5, z: 0.75, size: 2.1, turnDeg: -23, hasWindows: false),
            SkylineModelPlacement("sailboat", x: 12, y: -0.45, z: 0.85, size: 3, turnDeg: 0, group: 4, hasWindows: false),
            SkylineModelPlacement("brick_tower", x: 17.7, y: -0.6, z: 0.1, size: 4.1, turnDeg: 5),
            SkylineModelPlacement("maple_tree", x: 21, y: -0.45, z: 0.82, size: 2.35, turnDeg: 25, hasWindows: false),
            SkylineModelPlacement("row_house", x: 24, y: -0.6, z: 0.63, size: 2.4, turnDeg: -8),
            SkylineModelPlacement("row_house", x: 40, y: -0.6, z: 0.62, size: 2.6, turnDeg: 10),
            SkylineModelPlacement("brick_tower", x: 46, y: -0.65, z: 0.1, size: 4, turnDeg: -9),
            SkylineModelPlacement("maple_tree", x: 51.1, y: -0.46, z: 0.7, size: 2.33, turnDeg: 30, hasWindows: false),
            SkylineModelPlacement("row_house", x: 60.4, y: -0.53, z: 0.55, size: 2.6, turnDeg: 5),
            SkylineModelPlacement("row_house", x: 63.2, y: -0.55, z: 0.5, size: 2.5, turnDeg: -12),
        ],
        replacedBoxes: [
            SkylineDrawingBox(15.37, 2.37, 20.04, 4.91),
            SkylineDrawingBox(44.04, 2.35, 47.83, 5.2),
        ],
        replacedGroups: [4],
        backdropShift: SIMD3<Double>(0, -1.6, -5.4),
        leanDeg: 0
    )
}
