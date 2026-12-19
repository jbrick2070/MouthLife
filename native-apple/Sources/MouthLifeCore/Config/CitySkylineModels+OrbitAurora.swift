import Foundation
import simd

extension CitySkylineModels {
    // MARK: - Orbit Aurora (world_5)

    /// Follows src/config/skylines/orbit_aurora.txt from west to east: Station Aurora's solar wings,
    /// its crew modules with the cupola underneath, an astronaut on a spacewalk, the far wings, then
    /// Skylab. Everything here is in orbit, so the models float over the Earth's curve instead of
    /// standing on the ground (`floats`). The Earth, the Moon, the aurora, the stars, the tooth-shaped
    /// constellation and the small satellite stay drawn.
    /// The drawing's moving groups, in order: 1-3 aurora (sway), 4-6 stars (blink), 7 satellite
    /// (slide), 8-9 truss running lights (blink), 10 astronaut (sway), 11 Skylab's windmill (spin).
    static let orbitAurora = SkylineModelPlan(
        kit: "orbit_aurora",
        placements: [
            // In the ending (`finaleY`, the drawing's own y of each foot, from the pieces they replace): the
            // wings stand on their edge facing the viewer from y 2.1 up (the drawn panels run 2.1 to 5.25),
            // the modules sit on the hull's line (3.2 to 4.0), the cupola hangs under it (2.7 to 3.2), the
            // astronaut floats a little under the airlock (1.1 up) and Skylab over the limb.
            SkylineModelPlacement("au_wing", x: 14.6, y: -0.2, z: -0.6, size: 5.2, turnDeg: 0, finaleY: 2.1, finaleStandsUp: true),
            SkylineModelPlacement("au_cupola", x: 20.6, y: -0.6, z: -0.4, size: 1.8, turnDeg: 0, finaleY: 2.55),
            SkylineModelPlacement("au_module", x: 24.8, y: -0.5, z: -0.8, size: 4.0, turnDeg: 0, finaleY: 2.7),
            SkylineModelPlacement("au_module", x: 29.2, y: -0.5, z: -0.8, size: 3.8, turnDeg: 180, finaleY: 2.75),
            SkylineModelPlacement("au_astronaut", x: 35.6, y: -0.4, z: -0.2, size: 1.4, turnDeg: -20, group: 10, hasWindows: false, finaleY: 1.15),
            SkylineModelPlacement("au_wing", x: 40.4, y: -0.2, z: -0.6, size: 5.2, turnDeg: 180, finaleY: 2.1, finaleStandsUp: true),
            SkylineModelPlacement("au_skylab", x: 55.2, y: -0.5, z: -0.9, size: 5.4, turnDeg: 90, finaleY: 1.95)
        ],
        replacedBoxes: [
            SkylineDrawingBox(11.1, 2.0, 44.0, 5.3),  // the truss, the solar wings, the hull, cupola, arm and airlock
            SkylineDrawingBox(49.3, 1.8, 62.0, 6.0)   // Skylab, its wing and the Apollo capsule
        ],
        replacedGroups: [8, 9, 10, 11],
        backdropShift: SIMD3<Double>(0, -1.6, -5.4),
        leanDeg: 0,
        floats: true,
        // the bent aurora lines (real curtains hang behind), and the little satellites on masts
        finaleLeftOutGroups: [1, 2, 3],
        finaleEarthBox: SkylineDrawingBox(-24.2, -6.1, 88.2, 2.8),
        finaleRoadside: FinaleRoadside(box: SkylineDrawingBox(-1.8, 0, 1.8, 3.1))
    )
}
