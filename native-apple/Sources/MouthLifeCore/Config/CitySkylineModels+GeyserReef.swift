import simd

extension CitySkylineModels {
    /// Shell houses and basalt chimneys frame the three jets. The skiff rides the western inlet.
    static let geyserReef = SkylineModelPlan(
        kit: "geyser_reef",
        placements: [
            SkylineModelPlacement("gr_lodge", x: -2.2, y: -0.59, z: 0, size: 3.8, turnDeg: 20),
            SkylineModelPlacement("gr_vents", x: 3.4, y: -0.45, z: 0, size: 2.9, turnDeg: 8, hasWindows: false),
            SkylineModelPlacement("gr_skiff", x: 9.2, y: -0.42, z: 1.1, size: 3.2, turnDeg: -18, hasWindows: false),
            SkylineModelPlacement("gr_lodge", x: 14.1, y: -0.55, z: 0.1, size: 3.15, turnDeg: -16),
            SkylineModelPlacement("gr_vents", x: 21.2, y: -0.51, z: 0.33, size: 2.9, turnDeg: 21, hasWindows: false),
            SkylineModelPlacement("gr_vents", x: 26.7, y: -0.48, z: 0.1, size: 2.1, turnDeg: -32, hasWindows: false),
            SkylineModelPlacement("gr_vents", x: 37.3, y: -0.45, z: 0, size: 2.75, turnDeg: 18, hasWindows: false),
            SkylineModelPlacement("gr_crown", x: 43.6, y: -0.49, z: -0.21, size: 5.8, turnDeg: -12),
            SkylineModelPlacement("gr_lodge", x: 48.1, y: -0.6, z: 0.32, size: 3.1, turnDeg: -20),
            SkylineModelPlacement("gr_vents", x: 54.4, y: -0.49, z: 0.45, size: 2.6, turnDeg: 38, hasWindows: false),
            SkylineModelPlacement("gr_skiff", x: 59, y: -0.45, z: 1.05, size: 3.5, turnDeg: 162, hasWindows: false),
            SkylineModelPlacement("gr_lodge", x: 64.4, y: -0.58, z: 0, size: 3.5, turnDeg: 16),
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
