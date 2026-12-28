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
    /// In a city's ending, for a plan whose models float (`SkylineModelPlan.floats`): where the model's
    /// foot hangs, as a height on the skyline drawing itself (the drawing's y), since the ending has no
    /// waterline to stand it on. The stage's own `y` is tuned for its camera and the leaning drawing.
    public var finaleY: Double?
    /// In the ending, a flat panel (a solar wing, modelled lying flat for the stage's steep camera) is
    /// stood on its edge facing the viewer, as the drawing shows it: the ending's camera looks level.
    public var finaleStandsUp: Bool = false

    public init(
        _ model: String, x: Double, y: Double, z: Double, size: Double,
        turnDeg: Double = 0, group: Int = 0, hasWindows: Bool = true, finaleY: Double? = nil, finaleStandsUp: Bool = false
    ) {
        self.model = model
        self.x = x
        self.y = y
        self.z = z
        self.size = size
        self.turnDeg = turnDeg
        self.group = group
        self.hasWindows = hasWindows
        self.finaleY = finaleY
        self.finaleStandsUp = finaleStandsUp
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
    /// In the city's ending, whether the models' reflection in the water goes off at the emblem burst
    /// instead of when the camera lifts off the mountain. For the cities whose burst is the biggest thing
    /// on the screen (New Orleans' and Tokyo's emblems shatter into 80,000 to 100,000 triangles of shards
    /// over the second and a half after 14 s), where the reflection's share would take the frame well past
    /// the flat ending's own peak. The city has gone dim and soft behind the stage by then.
    public var finaleReflectionEndsAtBurst: Bool = false
    /// Left out of the ending too, where the camera comes close: plain slabs and other bare shapes.
    public var finaleLeftOutBoxes: [SkylineDrawingBox] = []
    public var finaleLeftOutGroups: Set<Int> = []
    /// Left out of the ending when the real Earth is there (`FinaleEarth`).
    public var finaleEarthBox: SkylineDrawingBox?
    /// The ending has 3D mountains (`FinaleRange`) in place of the drawn ones.
    public var finaleRange: Bool = false
    /// What stands along the ending's waterfront instead of the drawn roadside prop.
    public var finaleRoadside: FinaleRoadside?
    /// The ending's sun: round and glowing, in place of the drawing's (whose straight edges show this close).
    public var finaleSun: FinaleSun?
}

public struct FinaleSun: Equatable, Sendable {
    /// The drawn pieces it stands for.
    public let box: SkylineDrawingBox
    public let x: Double
    public let y: Double
    public let radius: Double
}

/// What stands along an ending's waterfront instead of the pieces of the drawn roadside prop inside `box`.
public struct FinaleRoadside: Equatable, Sendable {
    public let box: SkylineDrawingBox
    /// Nil: the pieces are only left out.
    public var model: String?
    public var size: Double = 1
    /// Its place in the prop's own drawing.
    public var x: Double = 0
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
        case "geyser_reef": return geyserReef
        case "lantern_canals": return lanternCanals
        case "prism_vault": return prismVault
        default: return nil
        }
    }

    /// On the stage, how far a model's light copy is lowered so that its lowest point stands where the
    /// full copy's foot does. Most light copies reach the foot, but New Orleans' bridge stops its piers
    /// short (0.185 of its size, over a unit high at its stage size) and hung in the air on the medium
    /// tier until the QA pass of 2026-12-18; the Accra miswak tree's is 0.07. The full copies all start
    /// within a hair of the foot, so the top tier does not use this (its pictures do not change).
    public static func stageGroundingDrop(lowestShare: Double, size: Double) -> Double {
        max(0, lowestShare) * size
    }

    /// World position of a placement's foot centre, for a stage `worldWidth` wide.
    public static func worldPosition(_ p: SkylineModelPlacement, worldWidth: Double) -> SIMD3<Double> {
        SIMD3<Double>(p.x + (worldWidth - CitySkyline.artWidth) * 0.5, p.y, p.z)
    }

    /// Whether a drawn piece is left out under this plan. A sky strip never is.
    public static func isReplaced(_ piece: SkylinePiece, plan: SkylineModelPlan) -> Bool {
        if piece.topColorHex != nil { return false }
        if piece.group > 0 { return plan.replacedGroups.contains(piece.group) }
        return plan.replacedBoxes.contains { isInside(piece, $0) }
    }

    /// Whether a drawn piece lies wholly inside a box.
    public static func isInside(_ piece: SkylinePiece, _ box: SkylineDrawingBox) -> Bool {
        guard piece.triangles.count >= 2 else { return false }
        var i = 0
        while i + 1 < piece.triangles.count {
            let x = piece.triangles[i], y = piece.triangles[i + 1]
            if x < box.minX || x > box.maxX || y < box.minY || y > box.maxY { return false }
            i += 2
        }
        return true
    }

    /// Whether a drawn piece is left out of the ending under this plan. `earth`: the real Earth is there.
    public static func isReplacedInFinale(_ piece: SkylinePiece, plan: SkylineModelPlan, earth: Bool = false) -> Bool {
        if isReplaced(piece, plan: plan) { return true }
        if piece.topColorHex != nil { return false }
        if piece.group > 0 { return plan.finaleLeftOutGroups.contains(piece.group) }
        if earth, let box = plan.finaleEarthBox, isInside(piece, box) { return true }
        return plan.finaleLeftOutBoxes.contains { isInside(piece, $0) }
    }

    /// Where the roadside props stand along the ending's waterfront: drawing x, and how far in front of the city.
    public static func finaleRoadsideSpots() -> [(x: Double, row: Double)] {
        var spots: [(x: Double, row: Double)] = []
        for row in [3.5, 6.5] {
            for x in stride(from: -36.0, through: 36.0, by: 8.0) {
                let dx = x + (row == 6.5 ? 4 : 0)
                // the middle is left open for the stage
                if abs(dx) >= 9 { spots.append((32 + dx, row)) }
            }
        }
        return spots
    }

    /// The ending's sun from its middle to its edge: how far out, and the colour there.
    public static let finaleSunRings: [(share: Double, colorHex: UInt32)] = [(0, 0xFFF7D6), (0.5, 0xFFE9A3), (0.8, 0xFFC857), (1, 0xFF8F3C)]
    public static let finaleSunSteps = 90

    /// The sun as triangles on the drawing: x, y and colour of every corner.
    public static func finaleSunCorners(_ sun: FinaleSun) -> [(x: Double, y: Double, colorHex: UInt32)] {
        func corner(_ step: Int, _ ring: Int) -> (x: Double, y: Double, colorHex: UInt32) {
            let a = Double(step) / Double(finaleSunSteps) * .pi
            let r = finaleSunRings[ring]
            return (sun.x + cos(a) * sun.radius * r.share, sun.y + sin(a) * sun.radius * r.share, r.colorHex)
        }
        var out: [(x: Double, y: Double, colorHex: UInt32)] = []
        for k in 0..<finaleSunSteps {
            for ring in 1..<finaleSunRings.count {
                let a = corner(k, ring - 1), b = corner(k, ring), c = corner(k + 1, ring), d = corner(k + 1, ring - 1)
                out += [a, b, c]
                if ring > 1 { out += [a, c, d] }
            }
        }
        return out
    }

    /// The roadside props are drawn this much of their size.
    public static let finaleRoadsideScale: Double = 0.8

    /// Half the footprint a model covers along z once turned, as a share of its size, given the
    /// model's own width and depth (shares of its largest side).
    public static func halfDepth(width: Double, depth: Double, turnDeg: Double) -> Double {
        let a = turnDeg * .pi / 180
        return 0.5 * (abs(sin(a)) * width + abs(cos(a)) * depth)
    }

    // MARK: - In a city's ending (sprint S4)

    /// The cities whose ending (the 30 s finale) stands the models along the relief's curve. Toronto
    /// first (docs/apple-models-plan.md S4), then the other four. The grand ending's credits keep the
    /// pushed-out drawings, also right after a city's own show (`.cityThenEnding`).
    public static let finaleHosts: Set<String> = ["toronto", "new_orleans", "tokyo", "accra", "orbit_aurora"]

    /// The campaign plan used in a city's victory and in the grand ending's credits.
    public static func finalePlan(forHost hostId: String) -> SkylineModelPlan? {
        finaleHosts.contains(hostId) ? plan(forHost: hostId) : nil
    }

    /// The victory skyline comes from the host city, including expeditions that share a campaign slot.
    public static func victoryPlan(forHost hostId: String) -> SkylineModelPlan? {
        guard finaleHosts.contains(hostId) || WorldRegistry.bonusWorlds.contains(where: { $0.hostId == hostId })
        else { return nil }
        return plan(forHost: hostId)
    }

    /// The stage's sizes already follow the drawn pieces' heights (the bank towers, City Hall, the
    /// stadium, the houses); only the landmarks that were kept down to clear the HUD bar grow in the
    /// ending (the drawn CN Tower is 7.4 tall, its stage model 5.6). The ending has no bar and its
    /// camera stands far back, so each such landmark grows towards the drawing's height, as far as its
    /// footprint still stands inside the front limit (`finaleFrontLimit`).
    public static let finaleSizeScale: Double = 1.0
    public static let finaleModelScale: [String: Double] = [
        // Toronto
        "cn_tower": 1.3, "bank_tower": 1.2,
        // New Orleans: the cathedral's spire stands over the French Quarter (drawn 7.2 tall)
        "no_cathedral": 1.7,
        // Tokyo: the tower (drawn 7.4), the acid clock building (5.5), the Board of Trade (6.0), the
        // Wrigley tower (6.35), the pagoda (4.0) and the silver Shibuya block (4.75)
        "tk_tower": 1.8, "tk_clock": 1.35, "ch_deco": 1.5, "ch_clock": 1.6, "tk_pagoda": 1.2, "tk_neon_b": 1.3,
        // Accra: the lighthouse (drawn 4.5 and its lamp) and the Black Star Gate (drawn 6.6 with its star)
        "ac_lighthouse": 1.35, "ac_gate": 1.4, "ac_memorial": 1.15,
        // Orbit Aurora: a wing stood on its edge is as tall as it was deep (4.6 at the stage's size), the
        // drawn wings are 3.15 tall
        "au_wing": 0.8
    ]

    /// Models that keep their full copy on the top tier after the show hands over to light copies: the
    /// stadium's light copy goes lumpy once it is large on screen (the stage cameras, Reduce Motion).
    public static let finaleKeepsFullCopy: Set<String> = ["stadium"]

    /// Models that stand their light copy from the first moment on every tier, to keep a city's ending
    /// under its triangle budget while HYDRA-1 and the full copies of everything else are on screen
    /// (Tokyo measured 121,000 and New Orleans 119,000 with every full copy). Each is a model whose light
    /// copy still reads well close up (captured beside the full copy, 2026-12-18): trees, a lattice tower,
    /// a bullet train and the two Chicago towers. The glass and neon blocks, the pagoda, the clock tower,
    /// the townhouses and the Superdome keep their full copy: their light copies go to cracked shards or
    /// a crumpled sheet.
    public static let finaleLightFromStart: Set<String> = [
        "no_oak", "tk_cherry", "tk_bullet", "tk_tower", "ch_deco", "ch_clock"
    ]

    /// Whether a placement stands its full copy at the start of the ending on the top tier (`fullTier`).
    public static func finaleStartsFull(_ p: SkylineModelPlacement, fullTier: Bool) -> Bool {
        finaleUsesFullCopyOnly(p) || (fullTier && !finaleLightFromStart.contains(p.model))
    }

    /// Models whose light copy is a different shape from the full one (a bridge whose piers stop short,
    /// so its deck sits lower), which would jump at the handover and ripple wrongly in the water: the
    /// ending keeps their full copy throughout, as for a placement flagged `fullCopyOnly`.
    public static let finaleFullCopyOnly: Set<String> = []

    public static func finaleUsesFullCopyOnly(_ p: SkylineModelPlacement) -> Bool {
        p.fullCopyOnly || finaleFullCopyOnly.contains(p.model)
    }

    // MARK: When the ending's models change (pure, so Reduce Motion can be pinned)

    /// When the light copies take over from the full ones: with the camera cut to the stage at the end
    /// of the show under Reduce Motion (`Finale3D.stillShots`), else halfway through the haze and dimming
    /// that start at the emblem burst, when the city has gone soft behind the stage.
    public static func finaleHandoverTime(reducedMotion: Bool) -> Double {
        reducedMotion ? CityFinale.showEnd : CityFinale.emblemBurst + 0.5
    }

    /// When the reflection goes off: the camera is lifting off the mountain towards the portal (under
    /// Reduce Motion it has cut to the portal), and the water's lower corners are all that shows of it. For a
    /// plan with `finaleReflectionEndsAtBurst` it goes at the emblem burst, when the city has gone dim; under
    /// Reduce Motion there is no burst to hide it, so it goes with the camera's cut to the stage at the end of
    /// the show, the same moment as the handover (found 2026-12-18: at 14 s it popped out on a still camera).
    public static func finaleReflectionGoneTime(reducedMotion: Bool, atBurst: Bool) -> Double {
        guard atBurst else { return CityFinale.portalOpen }
        return reducedMotion ? CityFinale.showEnd : CityFinale.emblemBurst
    }

    /// When the models go off altogether: only slivers of the city are left at the screen's lower
    /// corners (under Reduce Motion the camera has cut to the portal).
    public static func finaleGoneTime(reducedMotion: Bool) -> Double {
        reducedMotion ? CityFinale.portalOpen : CityFinale.portalOpen + 1.0
    }

    /// A model's back stands this far in front of the relief line (the drawing's front face).
    public static let finaleRearGap: Double = 0.1
    /// The foot sits this far below the waterline, so it never shows a gap above its reflection.
    public static let finaleFootSink: Double = 0.03
    /// Models further forward in the stage (larger z) also stand a little further forward in the ending.
    public static let finaleDepthSpread: Double = 0.3
    /// The city's roadside props stand in two rows 3.5 and 6.5 in front of the relief line, outside the
    /// middle `finalePropFreeHalfWidth` * 2 drawing units; a model out there keeps its front short of them.
    public static let finalePropFreeHalfWidth: Double = 9
    public static let finaleFrontLimitByProps: Double = 3.4
    /// In the middle, where no props stand, a model's front may come as far as this (the show's stage
    /// plane is 8 in front of the relief line).
    public static let finaleFrontLimitInMiddle: Double = 6.0

    /// A model too deep for the limit may stand with its middle behind the relief line by up to this
    /// share of its half footprint (a dome: only its front half is ever seen).
    public static let finaleMaxBackSink: Double = 0.2

    /// How far in front of the relief line a model's front may come at drawing x.
    public static func finaleFrontLimit(atX x: Double) -> Double {
        abs(x - 32) >= finalePropFreeHalfWidth ? finaleFrontLimitByProps : finaleFrontLimitInMiddle
    }

    /// Where and how large one model stands in a city's ending.
    public struct FinaleStand: Equatable, Sendable {
        /// The centre of its foot, in the finale's world (the drawing's x on the relief's curve).
        public let position: SIMD3<Double>
        public let size: Double
        /// Its whole turn about the upright axis: the plan's, plus the relief's facing at that x.
        public let turnDeg: Double
        /// World distance from the relief line to its front, measured along the relief's normal.
        public let frontOffset: Double
        /// World distance from the relief line to the middle of its footprint (a model with a broad
        /// footprint may have its back half behind the line, where only sky stands).
        public let centreOffset: Double
        /// The relief's facing at that x alone (`turnDeg` less the plan's turn).
        public let facingDeg: Double
        /// A lean about its own x axis, applied before the facing: -90 stands a flat panel on its edge.
        public let leanDeg: Double
    }

    /// Where a placement stands in the ending. `width` and `depth` are the model's own measures as
    /// shares of its largest side (its mesh's `size.x` and `size.z`); `height` is its `size.y` (a panel
    /// stood on its edge is as thick as it is deep, and as tall as it is deep). `lowestShare` is where its
    /// lowest point is above its foot, as a share of its size (a light copy of a bridge stops its piers
    /// short), so the copy in use is lowered to touch the water. `plan` says whether the model floats.
    public static func finaleStand(
        _ p: SkylineModelPlacement, width: Double, depth: Double, height: Double = 0, lowestShare: Double = 0,
        plan: SkylineModelPlan? = nil
    ) -> FinaleStand {
        let size = p.size * (finaleModelScale[p.model] ?? finaleSizeScale)
        let facing = Finale3D.skylineAngle(p.x) * 180 / .pi
        // the model's footprint along the relief's normal, once turned (the facing carries on from the
        // plan's own turn, which is relative to the normal). A panel on its edge is as thick as the
        // model's own height.
        let standsUp = p.finaleStandsUp
        let half = halfDepth(width: width, depth: standsUp ? height : depth, turnDeg: p.turnDeg) * size
        var centre = finaleRearGap + half + max(0, p.z + 1.2) * finaleDepthSpread
        // a broad footprint comes no further forward than the props or the show allow; its back half
        // then stands behind the relief line (a dome seen from the front), but its middle stays on it
        let limit = finaleFrontLimit(atX: p.x)
        if centre + half > limit { centre = max(-half * finaleMaxBackSink, limit - half) }
        let floats = plan?.floats ?? false
        var foot = floats ? (p.finaleY ?? p.y) : -finaleFootSink - (max(0, lowestShare) * size)
        // stood on its edge, its depth becomes its height, centred on the foot: lift it by half
        if standsUp { foot += 0.5 * depth * size }
        let at = Finale3D.skylineWorld(p.x, foot, 0, back: -centre)
        return FinaleStand(
            position: at, size: size, turnDeg: p.turnDeg + facing, frontOffset: centre + half, centreOffset: centre,
            facingDeg: facing, leanDeg: standsUp ? -90 : 0
        )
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
        leanDeg: 0,
        finaleLeftOutBoxes: [  // the far-off towers
            SkylineDrawingBox(14.7, 0, 17.3, 2.7), SkylineDrawingBox(21.3, 0, 23.5, 3.2), SkylineDrawingBox(31.1, 0, 32.9, 3.9)
        ],
        finaleRoadside: FinaleRoadside(box: SkylineDrawingBox(-1.9, 0, 0, 2.3), model: "maple_tree", size: 2.3, x: -0.9),
        finaleSun: FinaleSun(box: SkylineDrawingBox(48.5, 0.15, 57.5, 4.7), x: 53, y: 0.2, radius: 4.4)
    )
}
