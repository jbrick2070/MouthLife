import Foundation
import simd

extension CitySkylineModels {
    // MARK: - Tokyo (world_3)

    /// Follows src/config/skylines/tokyo.txt from west to east: a neon side street under Mount Fuji,
    /// the bullet train, the pagoda between two cherry trees, Shibuya's neon and its silver cylinder,
    /// Tokyo Tower, the neon acid clock and its neighbours, the music studio and the Skytree; then
    /// 1940 Chicago: a stone block, the Board of Trade, the Wrigley clock tower, the Palmolive Building
    /// and the "L" train by the river.
    /// The drawing's moving groups, in order: 1 and 2 Shibuya signs (blink), 3 Tokyo Tower beacon
    /// (blink), 4 and 5 the acid clock's hands (spin), 6 Skytree beacon (blink), 7 to 9 the studio's
    /// level meters (blink), 10 Palmolive beacon (sway), 11 "L" train (slide).
    /// Mount Fuji, the music studio, the Skytree, the stone block, the Palmolive Building and the river
    /// have no model and stay drawn.
    static let tokyo = SkylineModelPlan(
        kit: "tokyo",
        placements: [
            SkylineModelPlacement("tk_neon_a", x: -4.8, y: -0.6, z: 0.6, size: 2.8, turnDeg: 20),
            SkylineModelPlacement("tk_neon_a", x: -2.3, y: -0.6, z: 0.6, size: 3.0, turnDeg: -15),
            // Turned to point east, as in the drawing.
            SkylineModelPlacement("tk_bullet", x: 2.6, y: -0.4, z: 1.3, size: 6.5, turnDeg: 180),
            SkylineModelPlacement("tk_cherry", x: 7.4, y: -0.5, z: 1.0, size: 2.6, turnDeg: 15, hasWindows: false),
            SkylineModelPlacement("tk_pagoda", x: 10.3, y: -0.62, z: 0.6, size: 3.2, turnDeg: 10),
            SkylineModelPlacement("tk_cherry", x: 12.5, y: -0.48, z: 0.9, size: 2.2, turnDeg: 40, hasWindows: false),
            SkylineModelPlacement("tk_neon_a", x: 14.2, y: -0.62, z: 0.6, size: 3.0, turnDeg: 10),
            SkylineModelPlacement("tk_neon_b", x: 16.8, y: -0.62, z: 0.6, size: 3.2),
            SkylineModelPlacement("tk_neon_a", x: 19.4, y: -0.62, z: 0.6, size: 2.8, turnDeg: 30),
            SkylineModelPlacement("tk_tower", x: 23.0, y: -1.0, z: -0.6, size: 4.0),
            SkylineModelPlacement("tk_neon_a", x: 28.4, y: -0.62, z: 0.6, size: 3.0, turnDeg: -10),
            // Two set back either side of the clock fill out the drawing's wide clock building.
            SkylineModelPlacement("tk_neon_b", x: 30.1, y: -1.1, z: -1.0, size: 2.6, turnDeg: 25),
            SkylineModelPlacement("tk_neon_a", x: 34.9, y: -1.1, z: -1.0, size: 2.8, turnDeg: 15),
            SkylineModelPlacement("tk_clock", x: 32.5, y: -0.8, z: 0.0, size: 4.0),
            SkylineModelPlacement("tk_neon_a", x: 36.6, y: -0.62, z: 0.6, size: 2.8, turnDeg: -25),
            SkylineModelPlacement("ch_deco", x: 50.5, y: -0.9, z: -0.2, size: 3.8),
            SkylineModelPlacement("ch_clock", x: 54.5, y: -0.8, z: 0.0, size: 3.8, hasWindows: false)
        ],
        replacedBoxes: [
            SkylineDrawingBox(-6.1, 0, -1.1, 2.5),    // the neon side street
            SkylineDrawingBox(-1.1, 0.4, 6.6, 1.1),   // the bullet train (its track stays)
            SkylineDrawingBox(6.5, 0, 8.6, 2.15),     // the west cherry tree
            SkylineDrawingBox(8.7, 0, 11.9, 4.0),     // the pagoda
            SkylineDrawingBox(11.55, 0, 12.85, 1.7),  // the east cherry tree
            SkylineDrawingBox(12.75, 0, 20.8, 4.75),  // Shibuya and its silver cylinder
            SkylineDrawingBox(21.0, 0, 25.0, 7.4),    // Tokyo Tower
            SkylineDrawingBox(26.7, 0, 35.65, 5.5),   // the neon acid clock and its west neighbour
            SkylineDrawingBox(35.55, 0, 38.05, 2.25), // its east neighbour
            SkylineDrawingBox(48.3, 0, 52.7, 6.0),    // the Board of Trade
            SkylineDrawingBox(53.0, 0, 56.0, 6.35)    // the Wrigley clock tower
        ],
        replacedGroups: [1, 2, 3, 4, 5],
        backdropShift: SIMD3<Double>(0, -2.3, -7.4),
        leanDeg: 0,
        finaleReflectionEndsAtBurst: true
    )
}
