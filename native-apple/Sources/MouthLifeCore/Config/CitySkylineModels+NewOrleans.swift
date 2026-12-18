import Foundation
import simd

extension CitySkylineModels {
    // MARK: - New Orleans (world_2)

    /// Follows src/config/skylines/new_orleans.txt from west to east: three shotgun houses, a live oak
    /// and the St. Charles streetcar, the Superdome behind the French Quarter townhouses, St. Louis
    /// Cathedral between its two arcaded halls, more townhouses and a jazz club's trumpet, the
    /// riverboat on the Mississippi, and the river bridge.
    /// The drawing's moving groups, in order: 1 bridge beacons (blink), 2 streetcar (slide),
    /// 3 and 4 music notes (sway), 5 riverboat steam (sway), 6 paddle wheel (spin).
    /// No model stands in for the streetcar, the cathedral's two halls or the music notes: they stay drawn.
    static let newOrleans = SkylineModelPlan(
        kit: "new_orleans",
        placements: [
            SkylineModelPlacement("no_shotgun", x: -4.7, y: -0.55, z: 0.9, size: 3.0, turnDeg: 10),
            SkylineModelPlacement("no_shotgun", x: -1.6, y: -0.55, z: 0.9, size: 3.0, turnDeg: -8),
            SkylineModelPlacement("no_shotgun", x: 1.5, y: -0.55, z: 0.9, size: 3.0, turnDeg: 6),
            SkylineModelPlacement("no_oak", x: 4.6, y: -0.5, z: 0.9, size: 3.0, turnDeg: 15, hasWindows: false),
            // Far back, so its dome shows over the townhouses in front of it.
            SkylineModelPlacement("no_superdome", x: 17.6, y: -1.9, z: -3.0, size: 8.0),
            SkylineModelPlacement("no_townhouse", x: 14.0, y: -0.6, z: 0.7, size: 3.0, turnDeg: 6),
            SkylineModelPlacement("no_townhouse_teal", x: 17.5, y: -0.47, z: 1.0, size: 3.0),
            SkylineModelPlacement("no_townhouse", x: 21.0, y: -0.62, z: 0.6, size: 3.0, turnDeg: -8),
            // Live oaks shade Jackson Square in front of the cathedral's two halls.
            SkylineModelPlacement("no_oak", x: 27.4, y: -0.44, z: 1.15, size: 2.4, turnDeg: -20, hasWindows: false),
            SkylineModelPlacement("no_cathedral", x: 32.0, y: -0.8, z: 0.0, size: 3.7),
            SkylineModelPlacement("no_oak", x: 36.6, y: -0.44, z: 1.15, size: 2.4, turnDeg: 160, hasWindows: false),
            SkylineModelPlacement("no_townhouse", x: 42.3, y: -0.6, z: 0.7, size: 3.0, turnDeg: 4),
            SkylineModelPlacement("no_townhouse_teal", x: 45.8, y: -0.47, z: 1.0, size: 3.0, turnDeg: -6),
            SkylineModelPlacement("no_trumpet", x: 48.6, y: -0.4, z: 1.3, size: 2.4, turnDeg: -15, hasWindows: false),
            {
                // Its far copy in the kit is broken (coloured shards on the medium tier): always the full one.
                var boat = SkylineModelPlacement("neworleans_riverboat", x: 55.0, y: -0.62, z: 0.8, size: 5.2)
                boat.fullCopyOnly = true
                return boat
            }(),
            // Set back so its top clears the HUD, and its piers sunk a little: the far copy's piers
            // stop 0.185 of its size above its foot.
            SkylineModelPlacement("no_bridge", x: 63.4, y: -1.75, z: -1.4, size: 5.8, hasWindows: false)
        ],
        replacedBoxes: [
            SkylineDrawingBox(-6.5, 0, 3.2, 2.3),     // the three shotgun houses
            SkylineDrawingBox(2.65, 0, 5.75, 2.95),   // the live oak
            SkylineDrawingBox(12.0, 0, 23.2, 3.95),   // the Superdome and the townhouses in front of it
            SkylineDrawingBox(28.5, 0, 35.5, 7.2),    // St. Louis Cathedral
            SkylineDrawingBox(40.3, 0, 48.1, 3.6),    // the east townhouses and the club's neon trumpet
            SkylineDrawingBox(50.7, 0.1, 60.2, 3.7),  // the riverboat, its paddle wheel and its lights on the water
            SkylineDrawingBox(62.5, 0, 63.2, 2.2),    // the bridge's west pier
            SkylineDrawingBox(67.1, 0, 67.8, 2.2),    // its east pier
            SkylineDrawingBox(60.3, 1.3, 70.0, 3.45)  // its trusses and lamps
        ],
        replacedGroups: [1, 5, 6],
        backdropShift: SIMD3<Double>(0, -2.3, -7.4),
        leanDeg: 0,
        finaleReflectionEndsAtBurst: true
    )
}
