import simd

extension CitySkylineModels {
    /// Crystal pylons flank the locks. Two light ferries run in opposite directions along the guideway.
    static let prismVault = SkylineModelPlan(
        kit: "prism_vault",
        placements: [
            SkylineModelPlacement("pv_spire", x: 3.4, y: -0.45, z: 0, size: 3.55, turnDeg: 20),
            SkylineModelPlacement("pv_gate", x: 17.85, y: -0.46, z: -0.4, size: 4.2, turnDeg: 9),
            SkylineModelPlacement("pv_lens", x: 22.5, y: -0.47, z: -0.42, size: 3.2, turnDeg: 16),
            SkylineModelPlacement("pv_spire", x: 26.8, y: -0.37, z: 0, size: 2.65, turnDeg: -13),
            SkylineModelPlacement("pv_ferry", x: 16.6, y: -0.35, z: 0.18, size: 2.85, turnDeg: 155, group: 3),
            SkylineModelPlacement("pv_ferry", x: 47, y: -0.35, z: 0.18, size: 2.8, turnDeg: -23, group: 4),
            SkylineModelPlacement("pv_spire", x: 37.2, y: -0.37, z: 0, size: 2.65, turnDeg: 13),
            SkylineModelPlacement("pv_lens", x: 41.5, y: -0.45, z: -0.45, size: 3.2, turnDeg: -18),
            SkylineModelPlacement("pv_gate", x: 46.15, y: -0.45, z: -0.42, size: 4.2, turnDeg: -9),
            SkylineModelPlacement("pv_spire", x: 59.7, y: -0.47, z: 0, size: 3.85, turnDeg: -25),
        ],
        replacedBoxes: [
            SkylineDrawingBox(15.1, 1, 25.3, 2.86),
            SkylineDrawingBox(38.78, 1, 48.95, 2.86),
        ],
        replacedGroups: [3, 4],
        backdropShift: SIMD3<Double>(0, -1.6, -5.4),
        leanDeg: 0,
        floats: true
    )
}
