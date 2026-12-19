import Foundation
import simd

extension CitySkylineModels {
    // MARK: - Accra (world_4)

    /// Follows src/config/skylines/accra.txt from west to east: palms and a fishing canoe on Labadi
    /// Beach, Jamestown Lighthouse, the Nkrumah Mausoleum, Black Star Gate, a miswak tree, the red rocks
    /// of the Garden of the Gods and the lodge at the foot of Pikes Peak. The sun, the flag, the
    /// mountains, the cog railway, the pines and the balloon stay drawn (no model for them, or they fly).
    /// The drawing's moving groups, in order: 1 canoe (sway), 2-4 palms (sway), 5 lighthouse beam
    /// (sway), 6 summit beacon (blink), 7-8 stars (blink), 9 balloon (slide).
    static let accra = SkylineModelPlan(
        kit: "accra",
        placements: [
            SkylineModelPlacement("ac_palm", x: -2.7, y: -0.45, z: 0.9, size: 2.9, turnDeg: 10, group: 2, hasWindows: false),
            SkylineModelPlacement("ac_palm", x: 1.2, y: -0.45, z: 0.8, size: 2.7, turnDeg: -20, group: 3, hasWindows: false),
            SkylineModelPlacement("accra_canoe", x: 9.5, y: -0.4, z: 1.3, size: 4.4, turnDeg: 0, group: 1, hasWindows: false),
            SkylineModelPlacement("ac_palm", x: 13.6, y: -0.45, z: 0.6, size: 2.9, turnDeg: 35, group: 4, hasWindows: false),
            SkylineModelPlacement("ac_lighthouse", x: 17.0, y: -0.6, z: 0.3, size: 3.7),
            SkylineModelPlacement("ac_memorial", x: 22.9, y: -0.7, z: -0.2, size: 4.2),
            SkylineModelPlacement("ac_gate", x: 32.0, y: -0.8, z: -0.3, size: 4.0),
            SkylineModelPlacement("ac_miswak", x: 38.2, y: -0.45, z: 0.6, size: 3.2, turnDeg: -8, hasWindows: false),
            SkylineModelPlacement("ac_red_rocks", x: 42.9, y: -0.55, z: 0.2, size: 3.2, turnDeg: 20, hasWindows: false),
            SkylineModelPlacement("ac_red_rocks", x: 46.9, y: -0.55, z: 0.0, size: 2.9, turnDeg: -35, hasWindows: false),
            SkylineModelPlacement("ac_lodge", x: 62.5, y: -0.7, z: -0.3, size: 4.4)
        ],
        replacedBoxes: [
            SkylineDrawingBox(16.1, 0, 17.9, 4.5),    // Jamestown Lighthouse
            SkylineDrawingBox(20.9, 0.3, 24.9, 3.7),  // the mausoleum (its pools stay)
            SkylineDrawingBox(28.6, 0, 35.4, 6.6),    // Black Star Gate and its star
            SkylineDrawingBox(36.1, 0, 39.9, 2.5),    // the miswak tree
            SkylineDrawingBox(41.1, 0, 48.9, 2.9),    // the red rocks
            SkylineDrawingBox(59.3, 0, 65.7, 2.6)     // the lodge
        ],
        replacedGroups: [1, 2, 3, 4, 5],
        backdropShift: SIMD3<Double>(0, -1.6, -5.4),
        leanDeg: 0,
        finaleLeftOutBoxes: [
            SkylineDrawingBox(40.4, 0, 69.9, 6.7)
        ],
        finaleLeftOutGroups: [6, 9],
        finaleRange: true,
        finaleRoadside: FinaleRoadside(box: SkylineDrawingBox(-2.1, 0, 2.1, 3.3), model: "ac_palm", size: 3, x: 0),
        finaleSun: FinaleSun(box: SkylineDrawingBox(0.2, 0.25, 7.8, 4.1), x: 4, y: 0.3, radius: 3.7)
    )
}
