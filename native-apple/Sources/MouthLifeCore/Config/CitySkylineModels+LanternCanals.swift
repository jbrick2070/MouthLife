import simd

extension CitySkylineModels {
    /// A Chesapeake skipjack passes the dental college. Rows of stepped brick houses lead to the lantern bridge.
    static let lanternCanals = SkylineModelPlan(
        kit: "lantern_canals",
        placements: [
            SkylineModelPlacement("lc_row", x: -1.8, y: -0.6, z: 0.1, size: 3.5, turnDeg: 15),
            SkylineModelPlacement("lc_row", x: 2.1, y: -0.55, z: 0.14, size: 3.25, turnDeg: 9),
            SkylineModelPlacement("lc_skipjack", x: 12, y: -0.45, z: 0.92, size: 2.85, turnDeg: 4, group: 4, hasWindows: false),
            SkylineModelPlacement("lc_college", x: 8.8, y: -0.5, z: 0.04, size: 4.45, turnDeg: 4),
            SkylineModelPlacement("lc_row", x: 17.7, y: -0.55, z: 0.12, size: 3.5, turnDeg: -7),
            SkylineModelPlacement("lc_row", x: 22.8, y: -0.52, z: 0.27, size: 3.1, turnDeg: -14),
            SkylineModelPlacement("lc_bridge", x: 32, y: -0.45, z: 0.34, size: 9.2, turnDeg: 0),
            SkylineModelPlacement("lc_row", x: 40.3, y: -0.55, z: 0.22, size: 3.3, turnDeg: 12),
            SkylineModelPlacement("lc_row", x: 45.9, y: -0.57, z: 0.12, size: 4.25, turnDeg: -8),
            SkylineModelPlacement("lc_skipjack", x: 50.1, y: -0.42, z: 0.95, size: 2.6, turnDeg: 177, group: 5, hasWindows: false),
            SkylineModelPlacement("lc_row", x: 59.8, y: -0.55, z: 0.46, size: 3.4, turnDeg: 7),
            SkylineModelPlacement("lc_row", x: 63.6, y: -0.57, z: 0.23, size: 3.25, turnDeg: -12),
        ],
        replacedBoxes: [
            SkylineDrawingBox(2.2, 1.9, 10.9, 7.7),
            SkylineDrawingBox(15.37, 2.37, 20.04, 4.91),
            SkylineDrawingBox(44.04, 2.35, 47.83, 5.2),
        ],
        replacedGroups: [4, 5],
        backdropShift: SIMD3<Double>(0, -1.6, -5.4),
        leanDeg: 0
    )
}
