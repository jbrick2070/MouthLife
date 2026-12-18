import Foundation
import simd

/// Where one 3D model stands in a stage's skyline (docs/apple-models-plan.md).
public struct SkylineModelPlacement: Equatable, Sendable {
    /// The model's name in the city's kit (`src/quest/assets/ride/<kit>.mlk`).
    public let model: String
    /// Its centre along the horizon, on the skyline drawing's own x axis.
    public let x: Double
    /// World height of its foot.
    public let y: Double
    /// World z of its centre (the play field starts at z = 5; north is smaller z).
    public let z: Double
    /// World length of its largest side (every model fits a box one unit across).
    public let size: Double
    /// Turn about the upright axis, in degrees.
    public let turnDeg: Double
    /// The drawing's moving group (1-based) it moves with; 0 when it stands still.
    public let group: Int
    /// Whether its picture has windows or signs that light up.
    public let hasWindows: Bool
    /// Shown with its full copy on every tier: for a model whose light far copy is broken in the kit
    /// (New Orleans' riverboat, seen 2026-12-18).
    public var fullCopyOnly: Bool = false

    public init(
        _ model: String, x: Double, y: Double, z: Double, size: Double,
        turnDeg: Double = 0, group: Int = 0, hasWindows: Bool = true
    ) {
        self.model = model
        self.x = x
        self.y = y
        self.z = z
        self.size = size
        self.turnDeg = turnDeg
        self.group = group
        self.hasWindows = hasWindows
    }
}

/// A box on the skyline drawing: drawn pieces lying wholly inside it are left out, because a model
/// stands there instead. The drawing files themselves never change.
public struct SkylineDrawingBox: Equatable, Sendable {
    public let minX: Double
    public let minY: Double
    public let maxX: Double
    public let maxY: Double

    public init(_ minX: Double, _ minY: Double, _ maxX: Double, _ maxY: Double) {
        self.minX = minX
        self.minY = minY
        self.maxX = maxX
        self.maxY = maxY
    }
}

public struct SkylineModelPlan: Equatable, Sendable {
    public let kit: String
    public let placements: [SkylineModelPlacement]
    public let replacedBoxes: [SkylineDrawingBox]
    /// Moving groups (1-based) whose drawn pieces are left out.
    public let replacedGroups: Set<Int>
    /// How far what is left of the drawing (sky, sun, water, far-off shapes) moves, to sit behind the models.
    public let backdropShift: SIMD3<Double>
    /// How far every model leans back, in degrees, so the steep stage camera sees its front and
    /// windows as well as its roof (the flat drawing leans back 28.6 for the same reason).
    public let leanDeg: Double
    /// Whether the models hang in the sky (a station in orbit) instead of standing on the ground.
    public var floats: Bool = false
}

public enum CitySkylineModels {
    /// No model's front may come south of this (the drawing's own foot): the gum's collar and the
    /// play field lie beyond it.
    public static let frontLimitZ: Double = CitySkyline.baseZ

    public static func plan(forHost hostId: String) -> SkylineModelPlan? {
        switch hostId {
        case "toronto": return toronto
        case "new_orleans": return newOrleans
        case "tokyo": return tokyo
        case "accra": return accra
        case "orbit_aurora": return orbitAurora
        default: return nil
        }
    }

    /// World position of a placement's foot centre, for a stage `worldWidth` wide.
    public static func worldPosition(_ p: SkylineModelPlacement, worldWidth: Double) -> SIMD3<Double> {
        SIMD3<Double>(p.x + (worldWidth - CitySkyline.artWidth) * 0.5, p.y, p.z)
    }

    /// Whether a drawn piece is left out under this plan. A sky strip never is.
    public static func isReplaced(_ piece: SkylinePiece, plan: SkylineModelPlan) -> Bool {
        if piece.topColorHex != nil { return false }
        if piece.group > 0 { return plan.replacedGroups.contains(piece.group) }
        guard piece.triangles.count >= 2 else { return false }
        return plan.replacedBoxes.contains { box in
            var i = 0
            while i + 1 < piece.triangles.count {
                let x = piece.triangles[i], y = piece.triangles[i + 1]
                if x < box.minX || x > box.maxX || y < box.minY || y > box.maxY { return false }
                i += 2
            }
            return true
        }
    }

    /// Half the footprint a model covers along z once turned, as a share of its size, given the
    /// model's own width and depth (shares of its largest side).
    public static func halfDepth(width: Double, depth: Double, turnDeg: Double) -> Double {
        let a = turnDeg * .pi / 180
        return 0.5 * (abs(sin(a)) * width + abs(cos(a)) * depth)
    }

    // MARK: - In a city's ending (sprint S4)

    /// The cities whose ending (the 30 s finale) stands the models along the relief's curve. Toronto
    /// first (docs/apple-models-plan.md S4); the other four follow.
    public static let finaleHosts: Set<String> = ["toronto"]

    /// The plan to use in a city's ending, or nil when that city's ending keeps the pushed-out drawing.
    public static func finalePlan(forHost hostId: String) -> SkylineModelPlan? {
        finaleHosts.contains(hostId) ? plan(forHost: hostId) : nil
    }

    /// The stage's sizes already follow the drawn pieces' heights (the bank towers, City Hall, the
    /// stadium, the houses); only the CN Tower and the white bank tower were kept down, to clear the
    /// HUD bar (the drawn CN Tower is 7.4 tall, its stage model 5.6). The ending has no bar and its
    /// camera stands far back, so those two grow to the drawing's height.
    public static let finaleSizeScale: Double = 1.0
    public static let finaleModelScale: [String: Double] = ["cn_tower": 1.3, "bank_tower": 1.2]

    /// Models that keep their full copy on the top tier after the show hands over to light copies: the
    /// stadium's light copy goes lumpy once it is large on screen (the stage cameras, Reduce Motion).
    public static let finaleKeepsFullCopy: Set<String> = ["stadium"]

    /// A model's back stands this far in front of the relief line (the drawing's front face).
    public static let finaleRearGap: Double = 0.1
    /// The foot sits this far below the waterline, so it never shows a gap above its reflection.
    public static let finaleFootSink: Double = 0.03
    /// Models further forward in the stage (larger z) also stand a little further forward in the ending.
    public static let finaleDepthSpread: Double = 0.3

    /// Where and how large one model stands in a city's ending.
    public struct FinaleStand: Equatable, Sendable {
        /// The centre of its foot, in the finale's world (the drawing's x on the relief's curve).
        public let position: SIMD3<Double>
        public let size: Double
        /// Its whole turn about the upright axis: the plan's, plus the relief's facing at that x.
        public let turnDeg: Double
        /// World distance from the relief line to its front, measured along the relief's normal.
        public let frontOffset: Double
    }

    /// Where a placement stands in the ending. `width` and `depth` are the model's own measures as
    /// shares of its largest side (its mesh's `size.x` and `size.z`).
    public static func finaleStand(_ p: SkylineModelPlacement, width: Double, depth: Double) -> FinaleStand {
        let size = p.size * (finaleModelScale[p.model] ?? finaleSizeScale)
        let facing = Finale3D.skylineAngle(p.x) * 180 / .pi
        // the model's footprint along the relief's normal, once turned (the facing carries on from the
        // plan's own turn, which is relative to the normal)
        let half = halfDepth(width: width, depth: depth, turnDeg: p.turnDeg) * size
        let centre = finaleRearGap + half + max(0, p.z + 1.2) * finaleDepthSpread
        let at = Finale3D.skylineWorld(p.x, -finaleFootSink, 0, back: -centre)
        return FinaleStand(position: at, size: size, turnDeg: p.turnDeg + facing, frontOffset: centre + half)
    }

    // MARK: - Toronto (world_1 and Pulp Rescue)

    /// Sizes keep the tallest tops below the HUD bar from the stage camera (iPad portrait, 2026-12-17).
    /// Follows src/config/skylines/toronto.txt from west to east: houses and maples, the streetcar,
    /// City Hall, the stadium, the CN Tower, the bank towers, and a sailboat on the lake.
    /// The drawing's moving groups, in order: 1 sailboat (sway), 2 island lighthouse (blink),
    /// 3 streetcar (slide), 4 CN Tower beacon (blink), 5 bank tower beacon (blink).
    static let toronto = SkylineModelPlan(
        kit: "toronto",
        placements: [
            SkylineModelPlacement("row_house", x: -4.9, y: -0.55, z: 0.9, size: 2.1, turnDeg: 8),
            SkylineModelPlacement("row_house", x: -2.0, y: -0.6, z: 0.6, size: 2.5, turnDeg: -10),
            SkylineModelPlacement("maple_tree", x: 1.0, y: -0.45, z: 1.0, size: 2.2, turnDeg: 15, hasWindows: false),
            SkylineModelPlacement("maple_tree", x: 3.2, y: -0.45, z: 1.15, size: 1.9, turnDeg: -25, hasWindows: false),
            SkylineModelPlacement("brick_tower", x: 5.3, y: -0.7, z: 0.5, size: 2.6),
            SkylineModelPlacement("glass_tower", x: 7.4, y: -0.8, z: 0.2, size: 3.0),
            SkylineModelPlacement("streetcar", x: 11.3, y: -0.35, z: 1.5, size: 4.2, group: 3),
            SkylineModelPlacement("city_hall", x: 18.2, y: -0.8, z: 0.0, size: 4.3),
            SkylineModelPlacement("stadium", x: 25.4, y: -1.1, z: -0.8, size: 5.4),
            SkylineModelPlacement("cn_tower", x: 30.0, y: -0.9, z: -0.2, size: 5.6, turnDeg: 15),
            SkylineModelPlacement("glass_tower", x: 33.15, y: -1.0, z: -0.6, size: 4.0, turnDeg: 90),
            SkylineModelPlacement("bank_tower", x: 35.8, y: -1.2, z: -1.2, size: 4.6),
            SkylineModelPlacement("brick_tower", x: 38.45, y: -1.0, z: -0.9, size: 4.2),
            SkylineModelPlacement("glass_tower", x: 41.2, y: -0.9, z: -0.5, size: 3.8),
            SkylineModelPlacement("row_house", x: 44.0, y: -0.6, z: 0.6, size: 2.6, turnDeg: 6),
            SkylineModelPlacement("toronto_watertower", x: 47.6, y: -0.8, z: -0.2, size: 3.4, turnDeg: 20, hasWindows: false),
            SkylineModelPlacement("row_house", x: 50.6, y: -0.6, z: 0.7, size: 2.2, turnDeg: -12),
            SkylineModelPlacement("sailboat", x: 58.3, y: -0.5, z: 0.9, size: 2.3, group: 1, hasWindows: false)
        ],
        replacedBoxes: [
            SkylineDrawingBox(-6.5, 0, -0.5, 2.4),    // the two houses and their windows
            SkylineDrawingBox(0, 0, 4.0, 2.4),        // the two maples
            SkylineDrawingBox(4.2, 0, 8.3, 2.5),      // the low blocks behind the streetcar stop
            SkylineDrawingBox(15.3, 0, 21.1, 3.9),    // City Hall
            SkylineDrawingBox(22.5, 0, 28.2, 1.8),    // the stadium
            SkylineDrawingBox(28.9, 0, 31.1, 7.4),    // the CN Tower
            SkylineDrawingBox(31.9, 0, 45.3, 6.5)     // the bank towers and the block east of them
        ],
        replacedGroups: [1, 3, 4, 5],
        backdropShift: SIMD3<Double>(0, -1.6, -5.4),
        leanDeg: 0
    )
}
