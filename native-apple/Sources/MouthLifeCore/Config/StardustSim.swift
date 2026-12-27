import Foundation
import simd

/// The stardust as a GPU particle simulation (Sprint 11): the web's src/config/stardustSim.ts,
/// number for number (StardustSimTests and tests/stardustSim.test.ts pin the same values).
///
/// Where the device can, the Starlight Sparkle's stardust lives on the GPU (Metal compute here,
/// WebGL2 on the web and Android): it drifts in slow currents in a loose shell round the tooth,
/// never through it, parts round a finger, follows a slow drag, scatters at a tap and swims back,
/// puffs out as a piece seats, and gathers into the city's sign at the prize and into a smile and a
/// constellation of the five cities' stars in the ending. Sprint 10's closed-form swarm stays as the
/// fallback. Everything here is plain arithmetic: emitters, the tooth's stand-ins, every force, the
/// seeds, the fixed step and the CPU reference step (tests only). `StardustMetal.source` is the
/// kernel the app runs; the tests compile it on the Mac's GPU and compare it with the CPU step.
///
/// Space: the molar's own units and axes (x, y across the chewing surface, z up out of it). Each
/// mote is stored relative to its emitter, in that emitter's units; the tooth's surface, the touch
/// and the shapes act in molar units.
public enum StardustSim {
    public typealias Vec3 = SIMD3<Double>

    public enum Tier: String, CaseIterable, Sendable {
        case low, medium, ultra
    }

    public enum Segment: Sendable {
        case city, ending
    }

    /// How a mote swims round its emitter: kind 0 a sphere of radius r round the emitter, kind 1 a
    /// shell r out from the tooth's surface; target speed (emitter units a second), size, brightness.
    public struct Role: Equatable, Sendable {
        public let kind: Int
        public let rMin, rMax, sMin, sMax, size, alpha: Double
    }

    public static let roles: [Role] = [
        Role(kind: 0, rMin: 0.32, rMax: 0.72, sMin: 0.5, sMax: 1.4, size: 1, alpha: 1),
        Role(kind: 0, rMin: 0.32, rMax: 0.52, sMin: 0.2, sMax: 0.45, size: 0.75, alpha: 0.45),
        Role(kind: 1, rMin: 0.3, rMax: 0.9, sMin: 0.6, sMax: 1.6, size: 1.15, alpha: 1),
        Role(kind: 1, rMin: 0.3, rMax: 0.9, sMin: 0.6, sMax: 1.6, size: 1, alpha: 0.6),
        Role(kind: 0, rMin: 0.06, rMax: 0.22, sMin: 0.3, sMax: 0.8, size: 1.1, alpha: 1),
    ]
    public enum RoleIndex {
        public static let pristine = 0, polished = 1, tooth = 2, toothMixed = 3, shape = 4
    }

    /// Five cusps (0...4), the held prize, the whole tooth, the sign.
    public enum Emitter {
        public static let prize = 5, tooth = 6, shape = 7, count = 8
    }

    public struct Caps: Equatable, Sendable {
        public let polished, pristine, tooth, shape: Int
    }

    public static func caps(_ tier: Tier) -> Caps {
        switch tier {
        case .ultra: return Caps(polished: 8, pristine: 48, tooth: 320, shape: 96)
        case .medium: return Caps(polished: 4, pristine: 24, tooth: 160, shape: 64)
        case .low: return Caps(polished: 2, pristine: 12, tooth: 80, shape: 48)
        }
    }

    public static let dt = 1.0 / 60.0
    public static let maxSteps = 2
    public static let toothMixedShare = 0.5625
    public static let shellK = 5.0
    public static let shellDamping = 1.6
    public static let orbitK = 1.6
    public static let damping = 0.7
    public static let maxSpeed = 4.0
    public static let counterShare = 0.2
    public static let tilt = 0.9
    public enum Curl {
        public static let amp = [0.6, 0.14]
        public static let freq = [1.3, 2.9]
        public static let rate = [0.35, 0.6]
        public static let phase: [[Double]] = [[0, 1.7, 2.1, 0.6, 4.2, 3.3], [0.9, 2.6, 5.1, 1.4, 3.7, 0.2]]
    }
    public enum Touch {
        public static let repelRadius = 0.5, repel = 10.0, dragRadius = 0.95, drag = 4.5, maxSpeed = 3.0
        public static let burstRadius = 1.7, burst = 14.0, burstTime = 0.2, maxAccel = 24.0, gate = 2.6, smoothing = 0.5
    }
    public static let seat = 1.8
    public static let morphK = 42.0
    public static let morphDamping = 13.0
    public static let keepOutMargin = 0.1
    public static let keepOutMaxCorrection = 0.08
    /// Within this much of the margin a mote pulled into the tooth by a shape is steered along it.
    public static let slideBand = 0.3
    public static let maxRadius = 3.4
    public static let toothCenter = Vec3(CityFinale.Molar.bodyCenter.x, CityFinale.Molar.bodyCenter.y, -0.3)
    /// The tooth's stand-ins (centre, half-axes): the crown, a lobe under each cusp, one round both roots.
    public static let proxies: [(c: Vec3, r: Vec3)] = [
        (Vec3(0.05, 0, -0.3), Vec3(1.14, 0.89, 0.53)),
        (Vec3(-0.56, -0.3, -0.02), Vec3(0.42, 0.42, 0.4)),
        (Vec3(-0.44, 0.4, -0.02), Vec3(0.42, 0.42, 0.4)),
        (Vec3(0.06, -0.4, -0.02), Vec3(0.42, 0.42, 0.4)),
        (Vec3(0.36, 0.42, -0.02), Vec3(0.42, 0.42, 0.4)),
        (Vec3(0.7, -0.08, -0.02), Vec3(0.42, 0.42, 0.4)),
        (Vec3(0.06, 0.01, -1.08), Vec3(0.86, 0.34, 0.66)),
    ]
    public enum ShapeKind: Sendable { case emblem, smile, constellation }
    static func shapeDepth(_ k: ShapeKind) -> Double { k == .emblem ? -0.4 : (k == .smile ? 1.35 : 1.0) }
    static func shapeScale(_ k: ShapeKind) -> Double { k == .emblem ? 1.25 : (k == .smile ? 0.75 : 0.95) }
    static func shapeLift(_ k: ShapeKind) -> Double { k == .smile ? -0.2 : 0.95 }
    public static let shapeJitter = 0.035
    public static let shapeTint = 0.6
    public static let shapeGrow = 0.25

    public struct Cue: Equatable, Sendable {
        public let start, rise, hold, fall: Double
    }
    public enum ShapeCues {
        public static let emblem = Cue(start: CityFinale.meet, rise: 0.45, hold: 1.0, fall: 0.55)
        public static let smile = Cue(start: CityFinale.Ending.finaleStart + 0.4, rise: 0.6, hold: 1.3, fall: 0.6)
        public static let constellation = Cue(start: 65.4, rise: 0.8, hold: 2.0, fall: 0.8)
    }
    public enum Shape {
        public static let smile = StardustShapes.table.count - 2, constellation = StardustShapes.table.count - 1
    }
    public static let touchWindow = (from: CityFinale.Ending.snap + 1.4, to: CityFinale.Ending.end - 0.8)

    public enum KillSwitch {
        public static let stallSec = 0.05, stalls = 2, lateFactor = 1.6, lateShare = 0.02
        public static let windowSec = 10.0, minFrames = 60, warmupSec = 0.3, breakSec = 1.0
    }

    static func clamp(_ v: Double, _ lo: Double, _ hi: Double) -> Double { v < lo ? lo : (v > hi ? hi : v) }

    public static func crossed(_ cue: Double, _ t0: Double, _ t1: Double) -> Bool { cue > t0 && cue <= t1 }

    // MARK: Seeds

    /// The web's stardustSeed: a wrapping 32-bit hash of show (0 a city's, 1 the ending), city,
    /// emitter and mote index.
    public static func seed(show: Int, city: Int, emitter: Int, index: Int) -> UInt32 {
        var h = UInt32(truncatingIfNeeded: show + 1) &* 0x9e37_79b1
        h ^= UInt32(truncatingIfNeeded: city + 11) &* 0x85eb_ca77
        h ^= UInt32(truncatingIfNeeded: emitter + 29) &* 0xc2b2_ae3d
        h ^= UInt32(truncatingIfNeeded: index + 1) &* 0x27d4_eb2f
        h = (h ^ (h >> 16)) &* 0x7feb_352d
        h = (h ^ (h >> 15)) &* 0x846c_a68b
        return h ^ (h >> 16)
    }

    public static func random(_ seed: UInt32, _ n: Int) -> Double {
        CityFinale.hash(Int(Int32(bitPattern: seed)), 9001 + n)
    }

    // MARK: Layout

    /// Every mote of a show part, built once (the web's StardustLayout).
    public struct Layout: Sendable {
        public let segment: Segment
        public let count: Int
        public var roles = [Int](repeating: -1, count: Emitter.count)
        public var seats = [Double](repeating: -1, count: Emitter.count)
        public var keepOut = [Int](repeating: 0, count: Emitter.count)
        public var initSpread = [Double](repeating: 1, count: Emitter.count)
        /// Per emitter: the emitter its motes join (-1: none) and when.
        public var joinOf = [Int](repeating: -1, count: Emitter.count)
        public var joinCueOf = [Double](repeating: -1, count: Emitter.count)
        public var morphEmitter = Emitter.shape
        public var shapes = (0, 0)
        public var home: [Int] = []
        public var join: [Int] = []
        public var joinCue: [Double] = []
        public var seed: [UInt32] = []
        public var u1: [Double] = []
        public var speed: [Double] = []
        public var axis: [Vec3] = []
        public var phase: [Double] = []
        public var size: [Double] = []
        public var alpha: [Double] = []
        public var tint: [Int] = []
        public var twinkle: [Double] = []
        public var shape0: [SIMD2<Double>] = []
        public var shape1: [SIMD2<Double>] = []
        public var shapeColor0: [UInt32] = []
        public var shapeColor1: [UInt32] = []

        init(segment: Segment, count: Int) {
            self.segment = segment
            self.count = count
        }
    }

    static func role(for finish: MolarFinish?) -> Int {
        finish == .pristine ? RoleIndex.pristine : (finish == .polished ? RoleIndex.polished : -1)
    }

    static func schoolCount(_ role: Int, _ tier: Tier) -> Int {
        role == RoleIndex.pristine ? caps(tier).pristine : (role == RoleIndex.polished ? caps(tier).polished : 0)
    }

    public static func endingSeat(_ i: Int) -> Double {
        CityFinale.Ending.firstPiece + Double(i) * CityFinale.Ending.pieceGap + CityFinale.Ending.pieceFlight
    }

    /// The web's stardustLayout: a city's part (each seated piece's school, the prize's school that
    /// joins its cusp at slot, the sign's motes) or the ending (each piece's school, all joining the
    /// tooth's swarm at the snap, and the rest of the swarm within the tooth's cap).
    public static func layout(_ segment: Segment, worldIndex: Int, finishes: [MolarFinish], tier: Tier, signIndex: Int? = nil) -> Layout {
        let wi = Int(clamp(Double(worldIndex), 0, Double(CityFinale.campaignPieces - 1)))
        var roles = [Int](repeating: -1, count: Emitter.count)
        var seats = [Double](repeating: -1, count: Emitter.count)
        var keepOut = [Int](repeating: 0, count: Emitter.count)
        var initSpread = [Double](repeating: 1, count: Emitter.count)
        var groups: [(emitter: Int, count: Int, join: Int, joinCue: Double)] = []
        let shapes: (Int, Int)
        let morph: Int
        let show = segment == .city ? 0 : 1
        let city = segment == .city ? wi : 0
        func finish(_ i: Int) -> MolarFinish? { i < finishes.count ? finishes[i] : nil }
        if segment == .city {
            for i in 0..<CityFinale.campaignPieces {
                let r = role(for: finish(i))
                roles[i] = r
                keepOut[i] = 1
                if i == wi {
                    seats[i] = CityFinale.slot
                    continue
                }
                groups.append((i, schoolCount(r, tier), -1, -1))
            }
            let prizeRole = role(for: finish(wi))
            roles[Emitter.prize] = prizeRole
            seats[Emitter.prize] = CityFinale.meet
            initSpread[Emitter.prize] = 0.3
            groups.append((Emitter.prize, schoolCount(prizeRole, tier), wi, CityFinale.slot))
            roles[Emitter.shape] = RoleIndex.shape
            groups.append((Emitter.shape, caps(tier).shape, -1, -1))
            // A bonus show uses its own emblem on a host team's five-piece prize.
            let sign = signIndex.flatMap { (0..<Shape.smile).contains($0) ? $0 : nil } ?? wi
            shapes = (sign, sign)
            morph = Emitter.shape
        } else {
            let snap = CityFinale.Ending.snap
            var used = 0
            for i in 0..<CityFinale.campaignPieces {
                let r = role(for: finish(i))
                roles[i] = r
                seats[i] = endingSeat(i)
                keepOut[i] = 1
                initSpread[i] = 0.3
                let n = schoolCount(r, tier)
                used += n
                groups.append((i, n, Emitter.tooth, snap))
            }
            let allPristine = finishes.count == CityFinale.campaignPieces && finishes.allSatisfy { $0 == .pristine }
            let total = Int((Double(caps(tier).tooth) * (allPristine ? 1 : toothMixedShare)).rounded())
            roles[Emitter.tooth] = allPristine ? RoleIndex.tooth : RoleIndex.toothMixed
            seats[Emitter.tooth] = snap
            keepOut[Emitter.tooth] = 1
            initSpread[Emitter.tooth] = 0.15
            groups.append((Emitter.tooth, max(0, total - used), -1, -1))
            shapes = (Shape.smile, Shape.constellation)
            morph = Emitter.tooth
        }
        var L = Layout(segment: segment, count: groups.reduce(0) { $0 + $1.count })
        L.roles = roles
        L.seats = seats
        L.keepOut = keepOut
        L.initSpread = initSpread
        L.morphEmitter = morph
        L.shapes = shapes
        for g in groups {
            L.joinOf[g.emitter] = g.join
            L.joinCueOf[g.emitter] = g.joinCue
        }
        var ordinal = 0
        let n = StardustShapes.points
        for g in groups {
            for j in 0..<g.count {
                let s = seed(show: show, city: city, emitter: g.emitter, index: j)
                func u(_ i: Int) -> Double { random(s, i) }
                let role = roles[g.emitter] >= 0 ? Self.roles[roles[g.emitter]] : Self.roles[0]
                L.home.append(g.emitter)
                L.join.append(g.join)
                L.joinCue.append(g.joinCue)
                L.seed.append(s)
                L.u1.append(u(1))
                L.speed.append((0.85 + 0.3 * u(2)) * (u(3) < counterShare ? -1 : 1))
                let tx = (u(4) - 0.5) * tilt
                let ty = (u(5) - 0.5) * tilt
                L.axis.append(Vec3(cos(tx) * sin(ty), -sin(tx), cos(tx) * cos(ty)))
                L.phase.append(Double.pi * 2 * u(6))
                L.size.append(role.size * (0.6 + 0.8 * u(7)))
                L.alpha.append(role.alpha)
                let pick = u(8)
                let cuts = CityFinale.Stardust.tintCuts
                L.tint.append(pick < cuts[0] ? 0 : (pick < cuts[1] ? 1 : (pick < cuts[2] ? 2 : 3)))
                L.twinkle.append(Double.pi * 2 * u(9))
                let final = g.join >= 0 ? g.join : g.emitter
                if final == morph {
                    let q = ordinal % n
                    let extra = ordinal >= n ? shapeJitter : 0
                    let a = Double.pi * 2 * u(10)
                    let r = extra * (0.5 + 0.5 * u(11))
                    let t0 = StardustShapes.table[shapes.0]
                    let t1 = StardustShapes.table[shapes.1]
                    L.shape0.append(SIMD2(t0[q * 3] + r * cos(a), t0[q * 3 + 1] + r * sin(a)))
                    L.shape1.append(SIMD2(t1[q * 3] + r * cos(a), t1[q * 3 + 1] + r * sin(a)))
                    L.shapeColor0.append(UInt32(t0[q * 3 + 2]))
                    L.shapeColor1.append(UInt32(t1[q * 3 + 2]))
                    ordinal += 1
                } else {
                    L.shape0.append(.zero)
                    L.shape1.append(.zero)
                    L.shapeColor0.append(0)
                    L.shapeColor1.append(0)
                }
            }
        }
        return L
    }

    /// The web's stardustStepFlags: per emitter, its seat crossed in the step from t0 (seats[e]) and
    /// its motes joined by the step's end (joined[e]), decided in double precision as the CPU does.
    public static func stepFlags(_ L: Layout, _ t0: Double) -> (seats: [Bool], joined: [Bool]) {
        let t1 = t0 + dt
        return (
            (0..<Emitter.count).map { crossed(L.seats[$0], t0, t1) },
            (0..<Emitter.count).map { L.joinOf[$0] >= 0 && L.joinCueOf[$0] <= t1 }
        )
    }

    public static func emitterAt(_ L: Layout, _ k: Int, _ t: Double) -> Int {
        L.join[k] >= 0 && L.joinCue[k] <= t ? L.join[k] : L.home[k]
    }

    // MARK: The tooth's surface

    /// Distance (molar units, negative inside) to the nearest stand-in and the outward normal there.
    public static func proxy(_ q: Vec3) -> (d: Double, n: Vec3) {
        var best = Double.infinity
        var bestN = Vec3(0, 0, 1)
        for p in proxies {
            let a = (q - p.c) / p.r
            let b = a / p.r
            let k0 = sqrt(a.x * a.x + a.y * a.y + a.z * a.z)
            let k1 = sqrt(b.x * b.x + b.y * b.y + b.z * b.z)
            var d: Double
            var n = Vec3(0, 0, 1)
            if k1 < 1e-6 {
                d = -min(p.r.x, p.r.y, p.r.z)
            } else {
                d = k0 * (k0 - 1) / k1
                n = b / k1
            }
            if d < best {
                best = d
                bestN = n
            }
        }
        return (best, bestN)
    }

    // MARK: The currents

    public static func curl(_ q: Vec3, _ t: Double) -> Vec3 {
        var c = Vec3.zero
        for o in 0..<2 {
            let af = Curl.amp[o] * Curl.freq[o]
            let f = Curl.freq[o]
            let w = Curl.rate[o] * t
            let ph = Curl.phase[o]
            c.x += af * (-sin(f * q.y + ph[5]) - cos(f * q.z + w + ph[2]))
            c.y += af * (-sin(f * q.z + ph[1]) - cos(f * q.x + w + ph[4]))
            c.z += af * (-sin(f * q.x + ph[3]) - cos(f * q.y + w + ph[0]))
        }
        return c
    }

    // MARK: Frames, brightness and shapes

    /// The molar's pose: where it is, world units per molar unit, rotation Rx(pitch) Ry(yaw).
    public struct Pose: Equatable, Sendable {
        public var position: Vec3
        public var scale: Double
        public var pitch: Double
        public var yaw: Double
        public init(position: Vec3, scale: Double, pitch: Double, yaw: Double) {
            self.position = position
            self.scale = scale
            self.pitch = pitch
            self.yaw = yaw
        }
    }

    /// The molar's pose at time t of a part, as both renderers place it (outside the credits).
    public static func molarPose(_ segment: Segment, _ t: Double, reducedMotion: Bool) -> Pose {
        var cx: Double, cy: Double, scale: Double
        var turn: Bool
        var tiltUp = 0.0
        if segment == .city {
            let m = CityFinale.molar(t, reducedMotion: reducedMotion)
            cx = m.x
            cy = m.y
            scale = CityFinale.Molar.scale * m.scale
            turn = t < CityFinale.molarEnd
        } else {
            let p = CityFinale.endingMolarPlace(t, reducedMotion: reducedMotion)
            cx = p.x
            cy = p.y
            scale = p.scale
            turn = true
            tiltUp = CityFinale.smooth01((t - (CityFinale.Ending.face - 1.4)) / 1.2)
        }
        return Pose(
            position: Finale3D.stageWorld(cx, cy, 0.3),
            scale: scale * Finale3D.stageUnit,
            pitch: -1.08 - 0.25 * tiltUp,
            yaw: (turn && !reducedMotion ? sin(t * 0.6) * 0.38 : 0) * (1 - tiltUp)
        )
    }

    /// A world point (or, with `direction`, a direction) in the molar's own units and axes.
    public static func toLocal(_ pose: Pose, _ p: Vec3, direction: Bool) -> Vec3 {
        let d = direction ? p : (p - pose.position) / pose.scale
        let cp = cos(pose.pitch), sp = sin(pose.pitch)
        let y1 = d.y * cp + d.z * sp
        let z1 = -d.y * sp + d.z * cp
        let cy = cos(pose.yaw), sy = sin(pose.yaw)
        return Vec3(d.x * cy - z1 * sy, y1, d.x * sy + z1 * cy)
    }

    /// Where emitter e is (molar units) and its units' size at time t: SIMD4(x, y, z, scale). Plain
    /// values only, so the render thread can ask every frame without allocating.
    public static func emitterFrame(_ e: Int, _ segment: Segment, _ t: Double, worldIndex: Int, reducedMotion: Bool) -> SIMD4<Double> {
        if e >= 0 && e < CityFinale.campaignPieces {
            let top = Finale3D.molarCuspTop(e)
            return SIMD4(top.x, top.y, top.z + CityFinale.Stardust.cuspLift, 1)
        }
        let tc = toothCenter
        if e == Emitter.tooth || segment == .ending { return SIMD4(tc.x, tc.y, tc.z, 1) }
        let wi = Int(clamp(Double(worldIndex), 0, Double(CityFinale.campaignPieces - 1)))
        let piece = CityFinale.piece(t, slotIndex: wi, reducedMotion: reducedMotion)
        if piece.visible {
            let pose = molarPose(.city, t, reducedMotion: reducedMotion)
            let l = toLocal(pose, Finale3D.stageWorld(piece.x, piece.y, 0.8), direction: false)
            let s = CityFinale.pieceRadius * piece.scale * Finale3D.stageUnit / (CityFinale.Molar.cuspRadius * 0.88) / pose.scale
            return SIMD4(l.x, l.y, l.z, max(0.05, s))
        }
        if t >= CityFinale.slot { return emitterFrame(wi, segment, t, worldIndex: wi, reducedMotion: reducedMotion) }
        return SIMD4(0, 0.8, 0.4, 1)
    }

    /// Every emitter's frame at time t (the web's stardustEmitterFrames).
    public static func emitterFrames(_ segment: Segment, _ t: Double, worldIndex: Int, reducedMotion: Bool) -> [SIMD4<Double>] {
        (0..<Emitter.count).map { emitterFrame($0, segment, t, worldIndex: worldIndex, reducedMotion: reducedMotion) }
    }

    public static func morphAmount(_ cue: Cue, _ t: Double) -> Double {
        if t <= cue.start { return 0 }
        if t < cue.start + cue.rise { return CityFinale.smooth01((t - cue.start) / cue.rise) }
        let letGo = cue.start + cue.rise + cue.hold
        if t < letGo { return 1 }
        return 1 - CityFinale.smooth01((t - letGo) / cue.fall)
    }

    /// Which shape forms at time t (0 or 1 in the layout's shapes) and how far.
    public static func morph(_ segment: Segment, _ t: Double) -> (amount: Double, shape: Int) {
        if segment == .city { return (morphAmount(ShapeCues.emblem, t), 0) }
        if t < ShapeCues.constellation.start { return (morphAmount(ShapeCues.smile, t), 0) }
        return (morphAmount(ShapeCues.constellation, t), 1)
    }

    /// Where the forming shape stands (molar units): middle, right and up (one emblem unit long),
    /// facing the scripted camera; under Reduce Motion placed once, as at the middle of its hold.
    public static func shapeFrame(_ segment: Segment, _ t: Double, reducedMotion: Bool) -> (c: Vec3, r: Vec3, u: Vec3) {
        let which: ShapeKind = segment == .city ? .emblem : (t < ShapeCues.constellation.start ? .smile : .constellation)
        let cue = which == .emblem ? ShapeCues.emblem : (which == .smile ? ShapeCues.smile : ShapeCues.constellation)
        let at = reducedMotion ? cue.start + cue.rise + cue.hold / 2 : t
        let shot = segment == .city ? Finale3D.finaleCamera(at, reducedMotion: reducedMotion) : Finale3D.endingCamera(at, reducedMotion: reducedMotion)
        let pose = molarPose(segment, at, reducedMotion: reducedMotion)
        var f = shot.target - shot.pos
        let fl = simd_length(f)
        f = fl > 0 ? f / fl : Vec3(0, 0, -1)
        var r = Vec3(-f.z, 0, f.x)
        let rl = simd_length(r)
        r = rl > 0 ? r / rl : Vec3(1, 0, 0)
        let u = Vec3(r.y * f.z - r.z * f.y, r.z * f.x - r.x * f.z, r.x * f.y - r.y * f.x)
        let R = toLocal(pose, r, direction: true)
        let U = toLocal(pose, u, direction: true)
        let F = toLocal(pose, -f, direction: true)
        var anchor: Vec3
        if which == .emblem {
            // where the probe holds the prize up: the sign stays there as the piece flies on
            anchor = toLocal(pose, Finale3D.stageWorld(CityFinale.pieceHeld.x, CityFinale.pieceHeld.y, 0.8), direction: false)
        } else {
            anchor = toothCenter + U * shapeLift(which)
        }
        // the sign keeps its size on screen as the molar pops in under it (its units would shrink)
        let keep = which == .emblem ? CityFinale.Molar.scale * Finale3D.stageUnit / pose.scale : 1
        let scale = shapeScale(which) * keep
        return (anchor + F * (shapeDepth(which) * keep), R * scale, U * scale)
    }

    /// How fast the forming shape's frame moves (the web's stardustShapeFrameVelocity).
    public static func shapeFrameVelocity(_ segment: Segment, _ t: Double, reducedMotion: Bool) -> (c: Vec3, r: Vec3, u: Vec3) {
        if reducedMotion { return (.zero, .zero, .zero) }
        let a = shapeFrame(segment, t, reducedMotion: false)
        let b = shapeFrame(segment, t + dt, reducedMotion: false)
        return ((b.c - a.c) / dt, (b.r - a.r) / dt, (b.u - a.u) / dt)
    }

    public static func shapeAlpha(_ t: Double) -> Double {
        let c = ShapeCues.emblem
        let letGo = c.start + c.rise + c.hold
        return CityFinale.smooth01((t - c.start) / 0.12) * (1 - CityFinale.smooth01((t - letGo - 0.1) / (c.fall - 0.1)))
    }

    /// How bright emitter e's motes are at time t (plain values: safe every frame on the render thread).
    public static func emitterAlpha(_ e: Int, _ segment: Segment, _ t: Double, worldIndex: Int, finishes: [MolarFinish], reducedMotion: Bool) -> Double {
        let wi = Int(clamp(Double(worldIndex), 0, Double(CityFinale.campaignPieces - 1)))
        if segment == .city {
            if e < CityFinale.campaignPieces {
                return e != wi && e < finishes.count && finishes[e] != .empty ? CityFinale.molar(t, reducedMotion: reducedMotion).alpha : 0
            }
            if e == Emitter.prize {
                if t >= CityFinale.slot { return CityFinale.molar(t, reducedMotion: reducedMotion).alpha }
                let piece = CityFinale.piece(t, slotIndex: wi, reducedMotion: reducedMotion)
                return CityFinale.stardustPuff(t - CityFinale.meet, reducedMotion: reducedMotion).alpha * (piece.visible ? piece.alpha : 0)
            }
            return e == Emitter.shape ? shapeAlpha(t) : 0
        }
        let place = CityFinale.endingMolarPlace(t, reducedMotion: reducedMotion).alpha
        if e < CityFinale.campaignPieces {
            guard CityFinale.endingPiece(e, t: t, reducedMotion: reducedMotion).arrived else { return 0 }
            return CityFinale.stardustPuff(t - endingSeat(e), reducedMotion: reducedMotion).alpha * place
        }
        return e == Emitter.tooth ? CityFinale.stardustJoin(t, reducedMotion: reducedMotion).tooth * place : 0
    }

    /// How bright each emitter's motes are at time t (the web's stardustEmitterAlphas).
    public static func emitterAlphas(_ segment: Segment, _ t: Double, worldIndex: Int, finishes: [MolarFinish], reducedMotion: Bool) -> [Double] {
        (0..<Emitter.count).map { emitterAlpha($0, segment, t, worldIndex: worldIndex, finishes: finishes, reducedMotion: reducedMotion) }
    }

    public static func stillBlend(_ amount: Double, homeIsShape: Bool) -> (rest: Double, shape: Double) {
        (homeIsShape ? 0 : max(0, 1 - 2 * amount), max(0, 2 * amount - 1))
    }

    // MARK: Touch

    public struct Camera: Sendable {
        public var pos, right, up, forward: Vec3
        public var tanHalf, width, height: Double
        public init(pos: Vec3, right: Vec3, up: Vec3, forward: Vec3, tanHalf: Double, width: Double, height: Double) {
            self.pos = pos
            self.right = right
            self.up = up
            self.forward = forward
            self.tanHalf = tanHalf
            self.width = width
            self.height = height
        }
    }

    /// A finger at (sx, sy) points as a ray in the molar's units, where it meets the plane through
    /// the tooth's middle facing the camera, and whether that is within the gate.
    public static func touchRay(_ sx: Double, _ sy: Double, camera cam: Camera, pose: Pose) -> (origin: Vec3, dir: Vec3, hit: Vec3, inside: Bool) {
        let aspect = cam.width / max(1, cam.height)
        let nx = (2 * sx / max(1, cam.width) - 1) * cam.tanHalf * aspect
        let ny = (1 - 2 * sy / max(1, cam.height)) * cam.tanHalf
        var d = cam.forward + cam.right * nx + cam.up * ny
        let dl = simd_length(d)
        d = dl > 0 ? d / dl : cam.forward
        let o = toLocal(pose, cam.pos, direction: false)
        let dir = toLocal(pose, d, direction: true)
        let n = toLocal(pose, cam.forward, direction: true)
        let c = toothCenter
        let denom = simd_dot(dir, n)
        let s = abs(denom) < 1e-6 ? 0 : simd_dot(c - o, n) / denom
        let hit = o + dir * s
        return (o, dir, hit, s > 0 && simd_length(hit - c) <= Touch.gate)
    }

    public static func touchVelocity(prev: Vec3, lastHit: Vec3, hit: Vec3, dt: Double, first: Bool) -> Vec3 {
        if first { return .zero }
        if dt <= 1e-4 { return prev }
        var v = prev + ((hit - lastHit) / dt - prev) * Touch.smoothing
        let sp = simd_length(v)
        if sp > Touch.maxSpeed { v *= Touch.maxSpeed / sp }
        return v
    }

    /// The web's stardustTapBurst: a tap's burst at step time t (1 as it lands, to 0 over burstTime),
    /// decided in double precision; the GPU is handed this number, never the tap's time.
    public static func tapBurst(_ t: Double, tapAt: Double) -> Double {
        let age = t - tapAt
        return age >= 0 && age < Touch.burstTime ? 1 - age / Touch.burstTime : 0
    }

    /// The finger's push on a mote at q moving at w (molar units); touch = [o.xyz, active, d.xyz, tapAt, v.xyz, 0].
    public static func touchAccel(_ q: Vec3, _ w: Vec3, touch: [Double], t: Double) -> Vec3 {
        let active = touch[3] > 0.5
        let burst = tapBurst(t, tapAt: touch[7])
        if !active && burst <= 0 { return .zero }
        let p = q - Vec3(touch[0], touch[1], touch[2])
        let d = Vec3(touch[4], touch[5], touch[6])
        let along = p.x * d.x + p.y * d.y + p.z * d.z
        let rv = p - d * along
        let r = sqrt(rv.x * rv.x + rv.y * rv.y + rv.z * rv.z)
        let inv = r > 1e-5 ? 1 / r : 0
        var a = Vec3.zero
        if active {
            if r < Touch.repelRadius {
                let f = 1 - (r / Touch.repelRadius) * (r / Touch.repelRadius)
                a += rv * (Touch.repel * f * f * inv)
            }
            if r < Touch.dragRadius {
                let f = 1 - (r / Touch.dragRadius) * (r / Touch.dragRadius)
                a += (Vec3(touch[8], touch[9], touch[10]) - w) * (Touch.drag * f * f)
            }
        }
        if burst > 0 && r < Touch.burstRadius {
            let f = 1 - (r / Touch.burstRadius) * (r / Touch.burstRadius)
            a += rv * (Touch.burst * burst * f * f * inv)
        }
        let m = sqrt(a.x * a.x + a.y * a.y + a.z * a.z)
        return m > Touch.maxAccel ? a * (Touch.maxAccel / m) : a
    }

    // MARK: The CPU reference step (tests only)

    /// What a step needs besides the motes (the web's StardustEnv).
    public struct Env: Sendable {
        public var t0: Double
        public var emitters: [SIMD4<Double>]
        public var morph: Double
        public var shape: Int
        public var shapeFrame: (c: Vec3, r: Vec3, u: Vec3)
        public var shapeVel: (c: Vec3, r: Vec3, u: Vec3)
        public var touch: [Double]
        public init(t0: Double, emitters: [SIMD4<Double>], morph: Double, shape: Int, shapeFrame: (c: Vec3, r: Vec3, u: Vec3), shapeVel: (c: Vec3, r: Vec3, u: Vec3), touch: [Double]) {
            self.t0 = t0
            self.emitters = emitters
            self.morph = morph
            self.shape = shape
            self.shapeFrame = shapeFrame
            self.shapeVel = shapeVel
            self.touch = touch
        }
    }

    /// A mote's state: position and velocity in its emitter's units, and that emitter.
    public struct State: Equatable, Sendable {
        public var p: Vec3
        public var v: Vec3
        public var emitter: Int
    }

    /// The resting pose at time t (the web's stardustInit); the still pose under Reduce Motion.
    public static func initial(_ L: Layout, _ t: Double) -> [State] {
        var out: [State] = []
        out.reserveCapacity(L.count)
        let tc = toothCenter
        for k in 0..<L.count {
            let e = emitterAt(L, k, t)
            let role = roles[max(0, L.roles[e])]
            let spread = L.seats[e] > t ? L.initSpread[e] : 1
            let R = role.rMin + (role.rMax - role.rMin) * L.u1[k]
            let a = L.axis[k]
            var b1 = Vec3(1 - a.x * a.x, -a.x * a.y, -a.x * a.z)
            let bl = simd_length(b1)
            b1 = bl > 0 ? b1 / bl : Vec3(1, 0, 0)
            let b2 = Vec3(a.y * b1.z - a.z * b1.y, a.z * b1.x - a.x * b1.z, a.x * b1.y - a.y * b1.x)
            let d = b1 * cos(L.phase[k]) + b2 * sin(L.phase[k])
            var r: Double
            if role.kind == 0 {
                r = R * spread
            } else {
                let want = R * spread
                var lo = 0.0, hi = 4.0
                for _ in 0..<30 {
                    let mid = (lo + hi) / 2
                    if proxy(tc + d * mid).d < want { lo = mid } else { hi = mid }
                }
                r = (lo + hi) / 2
            }
            let sp = (role.sMax - (role.sMax - role.sMin) * L.u1[k]) * L.speed[k]
            let tangent = Vec3(a.y * d.z - a.z * d.y, a.z * d.x - a.x * d.z, a.x * d.y - a.y * d.x)
            out.append(State(p: d * r, v: tangent * sp, emitter: e))
        }
        return out
    }

    /// One fixed step for every mote: the same law, in the same order, as the web's stardustStep and
    /// the Metal kernel.
    public static func step(_ L: Layout, _ state: inout [State], env: Env) {
        let t0 = env.t0
        let t1 = t0 + dt
        let em = env.emitters
        for k in 0..<L.count {
            var s = state[k]
            var p = s.p
            var v = s.v
            var e = s.emitter
            let want = emitterAt(L, k, t1)
            if want != e {
                let s0 = em[e].w, s1 = em[want].w
                let c0 = Vec3(em[e].x, em[e].y, em[e].z)
                let c1 = Vec3(em[want].x, em[want].y, em[want].z)
                p = (c0 + p * s0 - c1) / s1
                v *= s0 / s1
                e = want
            }
            let c = Vec3(em[e].x, em[e].y, em[e].z)
            let sc = em[e].w
            let role = roles[max(0, L.roles[e])]
            let q = c + p * sc
            let R = role.rMin + (role.rMax - role.rMin) * L.u1[k]
            var n: Vec3
            var off: Double
            // the tooth's surface near the mote (for a shell round the tooth, or to steer a shape round it)
            let near = role.kind == 1 || L.keepOut[e] == 1 ? proxy(q) : (d: Double.infinity, n: Vec3(0, 0, 1))
            if role.kind == 0 {
                let d = sqrt(p.x * p.x + p.y * p.y + p.z * p.z)
                n = d > 1e-6 ? p / d : Vec3(1, 0, 0)
                off = d - R
            } else {
                n = near.n
                off = (near.d - R) / sc
            }
            if crossed(L.seats[e], t0, t1) { v += n * seat }
            let vn = v.x * n.x + v.y * n.y + v.z * n.z
            var a = n * (-shellK * off) - n * (shellDamping * vn)
            let ax = L.axis[k]
            var tg = Vec3(ax.y * n.z - ax.z * n.y, ax.z * n.x - ax.x * n.z, ax.x * n.y - ax.y * n.x)
            let tl = sqrt(tg.x * tg.x + tg.y * tg.y + tg.z * tg.z)
            let swims = tl > 1e-3
            if swims {
                tg /= tl
                let target = (role.sMax - (role.sMax - role.sMin) * L.u1[k]) * L.speed[k]
                a += tg * (orbitK * (target - (v.x * tg.x + v.y * tg.y + v.z * tg.z)))
            }
            a += curl(q, t0) - v * damping
            a += touchAccel(q, v * sc, touch: env.touch, t: t0) / sc
            if e == L.morphEmitter && env.morph > 0 {
                let sh = env.shape == 1 ? L.shape1[k] : L.shape0[k]
                let f = env.shapeFrame
                let g = f.c + f.r * sh.x + f.u * sh.y
                let fv = env.shapeVel
                let gv = fv.c + fv.r * sh.x + fv.u * sh.y
                let m = env.morph
                var mm = ((g - q) * morphK + (gv - v * sc) * morphDamping) / sc
                // pulled into the tooth: steered along its surface instead, as strongly
                if L.keepOut[e] == 1 && near.d < keepOutMargin + slideBand {
                    let inward = mm.x * near.n.x + mm.y * near.n.y + mm.z * near.n.z
                    if inward < 0 {
                        let mag = sqrt(mm.x * mm.x + mm.y * mm.y + mm.z * mm.z)
                        var side = mm - near.n * inward
                        let sl = sqrt(side.x * side.x + side.y * side.y + side.z * side.z)
                        if sl > 1e-4 {
                            side *= mag / sl
                        } else if swims {
                            side = tg * mag
                        }
                        mm = side
                    }
                }
                a = a * (1 - m) + mm * m
            }
            v += a * dt
            let speed = sqrt(v.x * v.x + v.y * v.y + v.z * v.z) * sc
            if speed > maxSpeed { v *= maxSpeed / speed }
            p += v * dt
            if L.keepOut[e] == 1 {
                let w = c + p * sc
                let pr = proxy(w)
                if pr.d < keepOutMargin {
                    let corr = min(keepOutMargin - pr.d, keepOutMaxCorrection)
                    p = (w + pr.n * corr - c) / sc
                    let inward = v.x * pr.n.x + v.y * pr.n.y + v.z * pr.n.z
                    if inward < 0 { v -= pr.n * inward }
                }
            }
            let r = sqrt(p.x * p.x + p.y * p.y + p.z * p.z)
            if r > maxRadius {
                p *= maxRadius / r
                let outward = (v.x * p.x + v.y * p.y + v.z * p.z) / maxRadius
                if outward > 0 { v -= p * (outward / maxRadius) }
            }
            s.p = p
            s.v = v
            s.emitter = e
            state[k] = s
        }
    }

    // MARK: The clock

    /// The web's stardustAdvance: steps this frame (at most maxSteps, the rest dropped), the
    /// simulation time they start from, and how far the frame is into the next step.
    public static func advance(simT: Double, now: Double, reducedMotion: Bool) -> (steps: Int, simT: Double, alpha: Double) {
        if reducedMotion || now <= simT { return (0, simT, reducedMotion ? 1 : 0) }
        var start = simT
        var n = Int(floor((now - simT) / dt + 1e-6))
        if n > maxSteps {
            start = simT + Double(n - maxSteps) * dt
            n = maxSteps
        }
        return (n, start, clamp((now - (start + Double(n) * dt)) / dt, 0, 1))
    }

    public static func renderPos(_ p: Vec3, _ v: Vec3, alpha: Double) -> Vec3 { p + v * (dt * (alpha - 1)) }

    // MARK: Tier and kill switch

    /// The web's stardustTier: nil (the closed-form swarm) when hot or unsupported.
    public static func tier(base: QualityTier, heat: QualityGovernor.Heat, lowPower: Bool, deviceCap: Tier?) -> Tier? {
        guard let cap = deviceCap, heat != .serious, heat != .critical else { return nil }
        let order: [Tier] = [.low, .medium, .ultra]
        var i = base == .low ? 0 : (base == .medium ? 1 : 2)
        if lowPower { i = min(i, 1) }
        i = min(i, order.firstIndex(of: cap) ?? 0)
        return order[max(0, i)]
    }

    /// The kill switch's record (the web's StardustKillSwitch). Plain stored numbers: safe on the render thread.
    public struct KillSwitchState: Sendable {
        public var latched = false
        public var reason = 0 // 1 stalls, 2 late
        var stretchStart = -1.0
        var stalls = 0
        var windowStart = -1.0
        var frames = 0
        var late = 0
        var usualGap = 0.0
        public init() {}

        /// One frame `gap` after the last at `now`, with the GPU stardust on screen or not; true on
        /// the frame it latches.
        public mutating func frame(gap: Double, now: Double, visible: Bool) -> Bool {
            typealias K = KillSwitch
            if latched { return false }
            if !visible || gap >= K.breakSec || gap <= 0 {
                stretchStart = -1
                stalls = 0
                windowStart = -1
                return false
            }
            if stretchStart < 0 {
                stretchStart = now
                windowStart = now
                frames = 0
                late = 0
                usualGap = 0
                return false
            }
            if now - stretchStart < K.warmupSec {
                usualGap = usualGap == 0 ? gap : min(usualGap, gap)
                windowStart = now
                return false
            }
            if usualGap == 0 { usualGap = gap }
            frames += 1
            if gap > usualGap * K.lateFactor { late += 1 }
            if gap > K.stallSec { stalls += 1 }
            usualGap += (min(gap, usualGap * 2) - usualGap) * 0.02
            if stalls >= K.stalls {
                latched = true
                reason = 1
                return true
            }
            if now - windowStart >= K.windowSec {
                if frames >= K.minFrames && Double(late) / Double(frames) >= K.lateShare {
                    latched = true
                    reason = 2
                    return true
                }
                windowStart = now
                frames = 0
                late = 0
                // two pauses count only within one window: an old hiccup is forgotten as it rolls
                stalls = 0
            }
            return false
        }
    }
}
