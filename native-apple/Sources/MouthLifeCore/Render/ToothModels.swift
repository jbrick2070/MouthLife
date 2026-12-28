import Foundation
import simd

/// The sculpted teeth of Home, 2-Min Brush and the city stages: where each one stands, and its mesh laid out for the
/// enamel shader. The files are the web's (scripts/web-models/exportTeeth.py). Every tooth fills the exact place and
/// size of the crown it stands in for, so tapping, brushing and collisions stay as they were.
/// Web twin: src/engine/render/models/mouthTeeth.ts.
public enum ToothModels {
    public enum Name: String, CaseIterable, Sendable { case incisor, canine, premolar, molar }

    /// Where one crown stands. `yaw` turns it about +y; the model's lip side (+z) faces out.
    public struct Place: Equatable, Sendable {
        public var name: Name
        public var center: SIMD3<Float>
        public var half: SIMD3<Float>
        public var yaw: Float
        /// The shader's second vertex value: a Brush-Along quadrant, 0 for none, or `rimFlag`.
        public var quadCode: Float
        /// The shader's fourth: the tooth's number, (index + 1) / 20, or 0. Under 0.95.
        public var toothCode: Float
        /// An upper tooth: biting edge down.
        public var flipped: Bool

        public init(
            name: Name, center: SIMD3<Float>, half: SIMD3<Float>, yaw: Float = 0,
            quadCode: Float = 0, toothCode: Float = 0, flipped: Bool = false
        ) {
            self.name = name
            self.center = center
            self.half = half
            self.yaw = yaw
            self.quadCode = quadCode
            self.toothCode = toothCode
            self.flipped = flipped
        }
    }

    /// Vertex data as the enamel shader reads it: `colors` holds shade, quadrant, height up the crown and tooth.
    public struct Buffers: Sendable {
        public var positions: [Float] = []
        public var normals: [Float] = []
        public var uvs: [Float] = []
        public var colors: [Float] = []
        public var indices: [UInt32] = []
        public init() {}
    }

    /// The quadrant value of a crown no plaque reaches: the shader keeps the board's plaque off it.
    public static let rimFlag: Float = -2

    /// A stage crown's tooth number (all the first tooth): it tells the shader a crown from the floor.
    public static let stageCrownCode: Float = 0.05

    /// A stage wall's crowns: their foot under the ground beside them, and their whole height.
    static let wallFoot = 0.75
    static let wallTall = 2.95

    /// Change the crown height above its buried foot. Keep the collision footprint.
    public static func wallHeightScale(_ cartridge: WorldCartridge, wall: AABB2D) -> Double {
        if cartridge.hostId == "geyser_reef" {
            if wall.maxX - wall.minX > 2 * (wall.maxZ - wall.minZ) { return 0.5 }
            // Only the two flanking teeth at each crossing, never the divider.
            for gap in cartridge.interdentalAlleys {
                let a = gap.endpointA, b = gap.endpointB
                guard wall.minX > min(a.x, b.x), wall.maxX < max(a.x, b.x) else { continue }
                if wall.minZ == a.z + gap.width / 2 || wall.maxZ == a.z - gap.width / 2 { return 0.32 }
            }
            return 1
        }
        let canals = cartridge.hostId == "lantern_canals"
        guard canals || cartridge.hostId == "prism_vault" else { return 1 }
        // Match each lock by its inside face. The wings trail across the north landing.
        for gap in cartridge.interdentalAlleys {
            let a = gap.endpointA, b = gap.endpointB
            guard a.x == b.x, wall.minZ > min(a.z, b.z), wall.maxZ < max(a.z, b.z) else { continue }
            if wall.maxX == a.x - gap.width / 2 || wall.minX == a.x + gap.width / 2 { return 0.36 }
        }
        return canals ? 0.65 : 1
    }

    /// The teeth behind the board, where the gum meets the city: low, so the landmarks stand clear above them.
    enum Rim {
        static let out = 0.95, foot = 0.8, tall = 1.95, tallEnds = 2.15, deep = 1.8, wide = 2.5
    }

    /// A stage's teeth: every wall between two districts as a row of crowns that fills its collision box exactly, and
    /// the dental arch round the far side and both ends of the board (for show: nothing reaches it).
    public static func stagePlaces(_ cartridge: WorldCartridge) -> [Place] {
        var out: [Place] = []
        for w in cartridge.wallBoxes + buildAlleyWalls(cartridge) {
            let tall = wallTall * wallHeightScale(cartridge, wall: w)
            let dx = w.maxX - w.minX
            let dz = w.maxZ - w.minZ
            let alongX = dx >= dz
            let long = max(dx, dz)
            let short = min(dx, dz)
            let n = max(1, Int((long / (short * 1.15) + 0.5).rounded(.down)))
            let ground = sampleTerrainHeight(cartridge: cartridge, x: (w.minX + w.maxX) / 2, z: (w.minZ + w.maxZ) / 2)
            for i in 0..<n {
                let at = (Double(i) + 0.5) / Double(n) * long
                out.append(Place(
                    name: n == 1 ? .premolar : .molar,
                    center: SIMD3<Float>(
                        Float(alongX ? w.minX + at : (w.minX + w.maxX) / 2),
                        Float(ground - wallFoot + tall / 2),
                        Float(alongX ? (w.minZ + w.maxZ) / 2 : w.minZ + at)
                    ),
                    half: SIMD3<Float>(Float(long / Double(n) / 2), Float(tall / 2), Float(short / 2)),
                    yaw: alongX ? 0 : .pi / 2,
                    toothCode: stageCrownCode
                ))
            }
        }
        let boxes = cartridge.playableMaskBoxes
        guard let minX = boxes.map(\.minX).min(), let maxX = boxes.map(\.maxX).max(),
              let minZ = boxes.map(\.minZ).min(), let maxZ = boxes.map(\.maxZ).max() else { return out }
        let seams = ToothSeams.seamsX(cartridge)
        func row(_ from: SIMD2<Double>, _ to: SIMD2<Double>, yaw: Float, ends: Bool) {
            let length = simd_distance(from, to)
            let tall = ends ? Rim.tallEnds : Rim.tall
            let n = max(1, Int((length / Rim.wide + 0.5).rounded(.down)))
            for i in 0..<n {
                let share = (Double(i) + 0.5) / Double(n)
                let at = from + (to - from) * share
                // The gum rises to a point at each seam between teeth: a crown standing there is lifted with it,
                // or only a half-moon of it shows.
                let lift = max(0, 1.05 + 0.75 * GumBed.papilla(seams, x: at.x) - (tall - Rim.foot))
                out.append(Place(
                    name: ends || abs(share - 0.5) * 2 > 0.4 ? .molar : .premolar,
                    center: SIMD3<Float>(Float(at.x), Float(tall / 2 - Rim.foot + lift), Float(at.y)),
                    half: SIMD3<Float>(Float(length / Double(n) / 2), Float(tall / 2), Float(Rim.deep / 2)),
                    yaw: yaw,
                    quadCode: rimFlag,
                    toothCode: stageCrownCode
                ))
            }
        }
        row([minX, minZ - Rim.out], [maxX, minZ - Rim.out], yaw: 0, ends: false)
        if cartridge.hostId == "lantern_canals" {
            // Leave 1.80 units for HYDRA-II's foils, with a break at each harbor lantern.
            // The final lantern ends the arch. The 0.30 units beyond it cannot fit a crown.
            let inset = 2.05, lanternRoom = 0.78
            var start = minZ
            for fraction in CitySkyline.propDepthFractions {
                let lantern = cartridge.worldDepth * fraction
                let end = lantern - lanternRoom
                row([minX - inset, start], [minX - inset, end], yaw: .pi / 2, ends: true)
                row([maxX + inset, start], [maxX + inset, end], yaw: -.pi / 2, ends: true)
                start = lantern + lanternRoom
            }
        } else {
            row([minX - Rim.out, minZ], [minX - Rim.out, maxZ], yaw: .pi / 2, ends: true)
            row([maxX + Rim.out, minZ], [maxX + Rim.out, maxZ], yaw: -.pi / 2, ends: true)
        }
        return out
    }

    /// Adds one crown to `out`.
    public static func append(_ mesh: ModelMesh, at place: Place, to out: inout Buffers) {
        let base = UInt32(out.positions.count / 3)
        let middle = (mesh.boundsMin + mesh.boundsMax) / 2
        let scale = 2 * place.half / simd_max(mesh.size, SIMD3<Float>(repeating: 1e-6))
        let c = cos(place.yaw)
        let s = sin(place.yaw)
        let up: Float = place.flipped ? -1 : 1
        for i in 0..<mesh.vertexCount {
            let p = (SIMD3<Float>(mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2]) - middle) * scale
            let h = (p.y / place.half.y + 1) / 2
            out.positions += [place.center.x + c * p.x + s * p.z, place.center.y + up * p.y, place.center.z - s * p.x + c * p.z]
            var n = SIMD3<Float>(mesh.normals[i * 3], mesh.normals[i * 3 + 1], mesh.normals[i * 3 + 2]) / scale
            n /= max(simd_length(n), 1e-6)
            out.normals += [c * n.x + s * n.z, up * n.y, -s * n.x + c * n.z]
            out.uvs += [0, h]
            // Shade: the grooves' own (baked), then the neck in the gum and the sides that touch the next tooth.
            let neck: Float = h < 0.3 ? 0.55 + 0.45 * (h / 0.3) : 1
            let side = abs(p.x) / place.half.x
            let touch: Float = side > 0.8 ? 1 - 0.8 * (side - 0.8) : 1
            out.colors += [max(0.35, mesh.colors[i * 3] * neck * touch), place.quadCode, min(1, max(0, (h - 0.18) / 0.8)), place.toothCode]
        }
        for t in 0..<mesh.triangleCount {
            let a = base + UInt32(mesh.indices[t * 3])
            let b = base + UInt32(mesh.indices[t * 3 + 1])
            let d = base + UInt32(mesh.indices[t * 3 + 2])
            out.indices += place.flipped ? [a, d, b] : [a, b, d] // a mirrored tooth turns its faces round
        }
    }
}
