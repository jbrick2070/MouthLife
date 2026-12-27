import simd

extension CitySkylineModels {
    /// Cold-weather cabins, volcanic rocks and the observatory. Leave all three jets clear.
    static let geyserReef = SkylineModelPlan(
        kit: "accra",
        placements: [
            SkylineModelPlacement("ac_lodge", x: -3.2, y: -0.55, z: 0, size: 3.3, turnDeg: 15),
            SkylineModelPlacement("ac_red_rocks", x: 4, y: -0.55, z: 0.2, size: 2.1, turnDeg: -20, hasWindows: false),
            SkylineModelPlacement("ac_lodge", x: 14.1, y: -0.6, z: 0, size: 3.1, turnDeg: -8),
            SkylineModelPlacement("ac_red_rocks", x: 21.5, y: -0.5, z: 0.4, size: 2.8, turnDeg: 13, hasWindows: false),
            SkylineModelPlacement("ac_red_rocks", x: 26.8, y: -0.4, z: 0.2, size: 2.2, turnDeg: 38, hasWindows: false),
            SkylineModelPlacement("ac_red_rocks", x: 37.2, y: -0.4, z: 0.2, size: 2.2, turnDeg: -27, hasWindows: false),
            SkylineModelPlacement("ac_lodge", x: 44, y: -0.7, z: -0.2, size: 3.4, turnDeg: 8),
            SkylineModelPlacement("ac_red_rocks", x: 53, y: -0.5, z: 0.4, size: 2.6, turnDeg: -14, hasWindows: false),
            SkylineModelPlacement("ac_lodge", x: 65, y: -0.7, z: -0.25, size: 3.8, turnDeg: 12),
        ],
        replacedBoxes: [
            SkylineDrawingBox(19.79, 0, 22.9, 1.23),
            SkylineDrawingBox(25.9, 0, 28, 1.1),
            SkylineDrawingBox(36, 0, 38.2, 1.1),
        ],
        replacedGroups: [],
        backdropShift: SIMD3<Double>(0, -1.6, -5.4),
        leanDeg: 0
    )
}
