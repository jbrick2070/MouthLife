import Foundation

/// The painted evening behind a city stage and, over Station Aurora, the real Earth.
/// One picture strip a city, on one flat piece that stands where the drawing does; each district's part of it
/// brightens as that district's teeth get clean. Web twin: models/stageSky.ts and stageEarth.ts.
public enum StageSky {
    /// On low the journey keeps the painted strip behind the drawn buildings. The
    /// original cities retain the plain drawing. A nil size means no thumbnail.
    public static func compactWidth(for worldID: String) -> Int? {
        WorldRegistry.bonusWorldIds.contains(worldID) ? 1024 : nil
    }

    /// Where the picture lies, in the drawing's units: the horizon is the drawing's foot, the strip's sky reaches
    /// `top` above it and its water `deep` below. `wide` units hold the strip once across; it mirrors beyond.
    public static let wide = 66.0
    public static let top = 8.5
    public static let deep = 14.0
    /// How much of the camera's sideways travel the picture follows: 0 none, 1 all of it.
    public static let follow = 0.6
    /// How far past the stage the piece reaches to the left and right, and how high.
    public static let beside = 48.0
    public static let above = 16.0
    /// How bright the picture is for an untouched district, as a share of its brightness at light level 1.
    public static let dim = 0.42
    /// How far each side of a district's edge its light blends into the next.
    public static let blend = 3.0

    /// The strip's brightness for a district's light level.
    public static func gain(_ level: Double) -> Double { dim + (1 - dim) * level }

    /// The drawn sun, moon and water the strip has of its own (drawing units).
    public static let drawnUnderSky: [String: [SkylineDrawingBox]] = [
        "geyser_reef": [SkylineDrawingBox(17, 2.9, 20.8, 6.6)],
        "lantern_canals": [SkylineDrawingBox(39.1, 4.4, 42.1, 7.3)],
        "toronto": [SkylineDrawingBox(48.5, 0.15, 57.5, 4.7), SkylineDrawingBox(45.4, 0, 70, 0.56)],
        "new_orleans": [SkylineDrawingBox(17, 4.4, 20, 6.8), SkylineDrawingBox(48.7, 0, 70, 0.55)],
        "tokyo": [SkylineDrawingBox(11.6, 5.2, 13.4, 7)],
        "accra": [SkylineDrawingBox(0.2, 0.25, 7.8, 4.1), SkylineDrawingBox(-7.1, 0, 14.1, 0.5)],
    ]

    /// The haze the far row of buildings stands in: the strip's colour just over its horizon at half light. The
    /// cartridge's own horizon colour belongs to the drawing. Web twin: `STRIP_HAZE` in stageSky.ts.
    public static let stripHaze: [String: UInt32] = ["toronto": 0x937474, "new_orleans": 0x7F4C5D, "tokyo": 0x863C7B]

    /// How deep the plaque's two laid-over pictures read on ultra. Accra's gold plaque under two pictures looked
    /// alight, so its folds are shallower. Web twin: `setStageSky` in stageSurface.ts.
    public static func folds(host: String) -> Double { host == "accra" ? 0.5 : 1 }

    /// Whether the painted sky stands in for this drawn piece: a sky band, or a drawn sun, moon or water line.
    public static func covers(_ piece: SkylinePiece, host: String) -> Bool {
        if piece.group > 0 { return false }
        if piece.isLight && piece.topColorHex != nil { return true }
        return drawnUnderSky[host]?.contains { CitySkylineModels.isInside(piece, $0) } ?? false
    }

    /// What stood in the drawn water and comes down to the painted one, whose line is the drawing's foot: Toronto's
    /// island with its trees, lighthouse and lamp, which hung in the sky.
    public static let loweredUnderSky: [String: (box: SkylineDrawingBox, by: Double)] = [
        "toronto": (SkylineDrawingBox(60.7, 0.49, 69.9, 2.5), 0.5),
    ]

    /// How far a drawn piece comes down when the painted sky stands (drawing units).
    public static func lowers(_ piece: SkylinePiece, host: String) -> Double {
        guard let low = loweredUnderSky[host], CitySkylineModels.isInside(piece, low.box) else { return 0 }
        return low.by
    }

    /// The real Earth's middle under the stage: far below and a little behind the board.
    public static let earthCenter = SIMD3<Double>(32, -99, -24)
    /// How far each side of a district's edge its towns blend into the next's: softer than the sky, as they lie
    /// farther off.
    public static let townBlend = 6.0

    /// How brightly the towns along a district burn (0...1): the drawn lights' four steps together, so a few more
    /// towns' worth of light with each, and all of it once the district is sealed. 0 is the few that burn from the start.
    public static func townLevel(cleanRatio: Double, sealed: Bool) -> Double {
        let sum = (0..<CitySkyline.lightSteps).reduce(0.0) {
            $0 + CitySkyline.stepLevel(cleanRatio: cleanRatio, sealed: sealed, step: $1)
        }
        return (sum / Double(CitySkyline.lightSteps) - CitySkyline.stepOff) / (1 - CitySkyline.stepOff)
    }

    /// The districts from west to east, the order the shaders blend them in, and where one gives way to the next.
    public static func districtsAcross(_ districts: [DistrictDef]) -> (order: [Int], edges: SIMD3<Float>) {
        let order = districts.indices.sorted { districts[$0].bounds.minX < districts[$1].bounds.minX }
        var edges = SIMD3<Float>(repeating: 1e6)
        for i in 0..<3 where i + 1 < order.count {
            edges[i] = Float((districts[order[i]].bounds.maxX + districts[order[i + 1]].bounds.minX) / 2)
        }
        return (order, edges)
    }

    /// Over Station Aurora the Earth stands, so the flat one, its ribbons, square stars (the
    /// blinking ones too) and stick tooth go. Web twin: `makesWayOnStage` in models/cityStage.ts.
    public static func makesWayForEarth(_ piece: SkylinePiece, plan: SkylineModelPlan) -> Bool {
        guard let box = plan.finaleEarthBox else { return false }
        if piece.group > 0, plan.finaleLeftOutGroups.contains(piece.group) { return true }
        var minX = Double.infinity, maxX = -Double.infinity, minY = Double.infinity, maxY = -Double.infinity
        for i in stride(from: 0, to: piece.triangles.count - 1, by: 2) {
            minX = min(minX, piece.triangles[i])
            maxX = max(maxX, piece.triangles[i])
            minY = min(minY, piece.triangles[i + 1])
            maxY = max(maxY, piece.triangles[i + 1])
        }
        let small = maxX - minX <= 0.15 && maxY - minY <= 0.15
        if (small && piece.colorHex == 0xF8FAFC) || piece.colorHex == 0x93C5FD { return true }
        return piece.group == 0 && CitySkylineModels.isInside(piece, box)
    }

    /// Without a painted sky (low quality) the lowest band of the drawn sky goes on this far below its foot:
    /// it ended in a straight edge over the bare background.
    public static let skirtDepth = 14.0

    /// A colour (0xRRGGBB) at a share of its brightness.
    public static func darker(_ hex: UInt32, _ share: Double) -> UInt32 {
        func channel(_ shift: UInt32) -> UInt32 { UInt32((Double((hex >> shift) & 255) * share).rounded()) << shift }
        return channel(16) | channel(8) | channel(0)
    }
}
