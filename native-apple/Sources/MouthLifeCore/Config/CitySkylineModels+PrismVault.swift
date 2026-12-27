import simd

extension CitySkylineModels {
    /// Orbital service modules between the jewel locks. No Earth or station hardware over the keys.
    static let prismVault = SkylineModelPlan(
        kit: "orbit_aurora",
        placements: [
            SkylineModelPlacement("au_cupola", x: 3.8, y: -0.39, z: 0, size: 1.9, turnDeg: 8),
            SkylineModelPlacement("au_module", x: 17.9, y: -0.4, z: -0.3, size: 3.3, turnDeg: 0),
            SkylineModelPlacement("au_module", x: 22.6, y: -0.4, z: -0.5, size: 3.8, turnDeg: 180),
            SkylineModelPlacement("au_cupola", x: 26.7, y: -0.37, z: 0, size: 1.9, turnDeg: -15),
            SkylineModelPlacement("au_cupola", x: 37.3, y: -0.37, z: 0, size: 1.9, turnDeg: 15),
            SkylineModelPlacement("au_module", x: 41.4, y: -0.4, z: -0.5, size: 3.8, turnDeg: 0),
            SkylineModelPlacement("au_module", x: 46.1, y: -0.4, z: -0.3, size: 3.3, turnDeg: 180),
            SkylineModelPlacement("au_cupola", x: 59.3, y: -0.39, z: 0, size: 1.9, turnDeg: -9),
        ],
        replacedBoxes: [
            SkylineDrawingBox(15.1, 1, 25.3, 2.86),
            SkylineDrawingBox(38.78, 1, 48.95, 2.86),
        ],
        replacedGroups: [],
        backdropShift: SIMD3<Double>(0, -1.6, -5.4),
        leanDeg: 0
    )
}
