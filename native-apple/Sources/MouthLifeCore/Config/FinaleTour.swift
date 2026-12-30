import Foundation
import simd

/// The flight that opens a city's ending: like a bird, close round its landmarks.
///
/// Each landmark has a circle round it, and each circle touches the next: the camera goes most of the way round one,
/// crosses over where they touch, and goes round the next the other way, climbing past the rooftops and diving to skim
/// the water as it goes. It looks at the landmark, and ahead where it crosses over. The rest of the city's 3D models
/// stand round about. This is a city of its own, in front of the skyline; the flight ends toward the skyline, where the
/// show goes on as before. The ship leads, and the lights come on as it arrives.
///
/// The show's own clock does not move: the flight starts `lead` seconds before it. Without the models there is no
/// flight and no lead. The checked twin of the web edition's `finaleTour.ts` (tests/finaleTour.test.ts).
public enum FinaleTour {
    public typealias Vec3 = SIMD3<Double>

    /// One landmark: its model, the world length of its largest side, the radius of the camera's circle round it, the
    /// camera's height as it comes onto the circle and half way round, the height it looks at, and the height of its foot.
    public struct Stop: Sendable, Equatable {
        public let model: String
        public let size: Double
        public let radius: Double
        public let camY: (Double, Double)
        public let lookY: Double
        public let y: Double
        /// How far the picture moves up round it on a phone held upright, as a share of its height.
        public let lift: Double

        public static func == (a: Stop, b: Stop) -> Bool {
            a.model == b.model && a.size == b.size && a.radius == b.radius && a.camY == b.camY && a.lookY == b.lookY && a.y == b.y && a.lift == b.lift
        }
    }

    /// The rest of the city: `full` when near enough to need the full copy, `y` the height of its foot.
    public struct Scenery: Sendable, Equatable {
        public let model: String
        public let x: Double
        public let z: Double
        public let size: Double
        public let turnDeg: Double
        public let full: Bool
        public let y: Double
    }

    public struct City: Sendable {
        public let firstWay: Double
        public let stops: [Stop]
        public let scenery: [Scenery]
    }

    /// Seconds round each landmark, and how far round it goes (degrees; less for the last).
    public static let perStop: Double = 4.6
    public static let sweepDeg: Double = 250
    public static let lastSweepDeg: Double = 190
    /// Show time when the last circle ends, and when the flight hands over to the hero shot.
    public static let arcsEnd: Double = 5.9
    public static let handOver: (from: Double, to: Double) = (5.2, 7)
    /// Where the last circle ends (world x and z), heading for the skyline; its height there, and the height it looks at.
    public static let exit: (x: Double, z: Double) = (20, 31)
    public static let exitY: (Double, Double) = (4.6, 4.4)
    /// The share of a circle over which the camera turns to the landmark, and away from it again.
    public static let turnIn: Double = 0.3
    public static let turnOut: Double = 0.2
    /// The share of a circle over which the ship comes in from where the circles touch, and goes out to there again.
    public static let crossing: Double = 0.3
    /// Everything is eased over this many seconds either side.
    public static let ease: Double = 0.45
    /// How far it leans into a turn (degrees).
    public static let bankDeg: Double = 6
    /// How bright the sky is as the flight starts and as it ends.
    public static let skyLevel: (Double, Double) = (0.72, 1)
    /// The lens up and down, on a wide screen and on a phone held upright (degrees).
    public static let fov: (Double, Double) = (50, 66)
    /// On a phone held upright the picture moves up by this share of its height between the landmarks, and by each
    /// landmark's own `lift` round it: the low ones stood under an empty sky.
    public static let crossingLift: Double = 0.1
    /// A landmark lights up this long before the camera comes to it.
    public static let lightLead: Double = 2.8
    /// The ship: seconds ahead of the camera, its share of the circle's radius, below the camera, its size, and how low
    /// it may go.
    public static let ship: (ahead: Double, inward: Double, below: Double, scale: Double, lowest: Double) = (0.24, 0.68, 0.75, 0.34, 0.5)

    private static let rad = Double.pi / 180

    /// One landmark's circle: its middle, where the camera comes onto it (degrees round from +z to +x), which way it goes
    /// (1 or -1) and how far round (degrees).
    public struct Circle: Sendable, Equatable {
        public var x: Double
        public var z: Double
        public var radius: Double
        public var from: Double
        public var way: Double
        public var sweep: Double
    }

    public struct Plan: Sendable {
        public let city: City
        public let circles: [Circle]
        /// Show time when the flight starts (negative).
        public let start: Double
        /// The show time when the lights come on at a place: `x * light.x + z * light.y + light.z`.
        public let light: Vec3
        /// How long before the show's own clock it starts.
        public var lead: Double { -start }
    }

    public static func lead(stops: Int) -> Double { Double(stops) * perStop - arcsEnd }

    /// The circles of a city's flight, each touching the next, turned and moved so that the last ends at `exit`.
    public static func plan(_ city: City) -> Plan {
        var raw: [Circle] = []
        var x = 0.0
        var z = 0.0
        var from = 0.0
        var way = city.firstWay
        for (i, stop) in city.stops.enumerated() {
            let last = i == city.stops.count - 1
            let sweep = last ? lastSweepDeg : sweepDeg
            raw.append(Circle(x: x, z: z, radius: stop.radius, from: from, way: way, sweep: sweep))
            let out = from + way * sweep
            let reach = stop.radius + (last ? 0 : city.stops[i + 1].radius)
            x += reach * sin(out * rad)
            z += reach * cos(out * rad)
            from = out + 180 * way
            way = -way
        }
        // (x, z) is now where the last circle ends; there the camera heads along the circle
        let last = raw[raw.count - 1]
        let heading = last.from + last.way * (last.sweep + 90)
        let turn = 180 - heading
        let s = sin(turn * rad)
        let c = cos(turn * rad)
        let circles = raw.map { o -> Circle in
            var placed = o
            let dx = o.x - x
            let dz = o.z - z
            placed.x = exit.x + dx * c + dz * s
            placed.z = exit.z - dx * s + dz * c
            placed.from = o.from + turn
            return placed
        }
        let start = -lead(stops: circles.count)
        // the lights: a straight front that moves from the first landmark to the last in step with the camera
        let a = circles[0]
        let b = circles[circles.count - 1]
        let dx = b.x - a.x
        let dz = b.z - a.z
        let perUnit = perStop * Double(circles.count - 1) / max(1e-6, dx * dx + dz * dz)
        let px = dx * perUnit
        let pz = dz * perUnit
        return Plan(city: city, circles: circles, start: start, light: Vec3(px, pz, start - lightLead + 0.6 - (a.x * px + a.z * pz)))
    }

    /// How a landmark is turned: its front to the middle of the camera's way round it (degrees).
    public static func stopTurn(_ plan: Plan, _ i: Int) -> Double {
        let o = plan.circles[i]
        return o.from + o.way * o.sweep / 2
    }

    /// The camera at a moment: its place, the way it faces (degrees, unwrapped), its lean, the heights, and how far ahead
    /// it looks.
    private struct Moment {
        var x = 0.0
        var z = 0.0
        var face = 0.0
        var lean = 0.0
        var y = 0.0
        var lookY = 0.0
        var reach = 0.0
        /// How far the picture moves up on a phone held upright, as a share of its height.
        var lift = 0.0

        mutating func add(_ o: Moment, _ w: Double) {
            x += o.x * w
            z += o.z * w
            face += o.face * w
            lean += o.lean * w
            y += o.y * w
            lookY += o.lookY * w
            reach += o.reach * w
            lift += o.lift * w
        }
    }

    /// Before easing. `inward`: the share of the circle's radius (the ship flies inside the camera). Where two circles
    /// touch it is out on the circle itself: that is the only place both have, and staying inside it jumped from one
    /// circle into the next.
    private static func raw(_ plan: Plan, _ t: Double, inward: Double) -> Moment {
        let n = plan.circles.count
        let along = (t - plan.start) / perStop
        let i = min(n - 1, max(0, Int(along.rounded(.down))))
        let u = along - Double(i)
        let o = plan.circles[i]
        let turned = o.from + o.way * o.sweep * min(1, u)
        let edge = min(i == 0 ? 1 : u / crossing, (1 - u) / crossing)
        let r = o.radius * mix(1, inward, CityFinale.smooth01(edge))
        let s = sin(turned * rad)
        let c = cos(turned * rad)
        var out = Moment()
        out.x = o.x + r * s
        out.z = o.z + r * c
        let past = max(0, u - 1)
        if past > 0 {
            // the way out: straight on, at the speed it had
            let go = past * o.sweep * rad * o.radius * o.way
            out.x = o.x + o.radius * s + go * c
            out.z = o.z + o.radius * c - go * s
        }
        // 1: facing the landmark, 0: facing the way it flies. The first one is faced from the start.
        let toward = i == 0 ? 1 : min(1, max(0, u / turnIn))
        let away = min(1, max(0, (1 - u) / turnOut))
        let facing = min(toward, away)
        out.face = turned + 90 * o.way * (1 + facing)
        out.lean = o.way * bankDeg * facing
        out.reach = o.radius
        // the heights: at the start, the middle and the end of each circle
        let stop = plan.city.stops[i]
        let next = i + 1 < n ? plan.city.stops[i + 1] : nil
        let half = u < 0.5
        let k = CityFinale.smooth01(half ? u * 2 : u * 2 - 1)
        let endY = next?.camY.0 ?? exitY.0
        let endLook = next.map { ($0.camY.0 + $0.lookY) / 2 } ?? exitY.1
        let startLook = i == 0 ? stop.lookY : (stop.camY.0 + stop.lookY) / 2
        out.y = half ? mix(stop.camY.0, stop.camY.1, k) : mix(stop.camY.1, endY, k)
        out.lookY = half ? mix(startLook, stop.lookY, k) : mix(stop.lookY, endLook, k)
        out.lift = half ? mix(i == 0 ? stop.lift : crossingLift, stop.lift, k) : mix(stop.lift, crossingLift, k)
        return out
    }

    private static func mix(_ a: Double, _ b: Double, _ k: Double) -> Double { a + (b - a) * k }

    /// The flight, eased: the mean of moments round about.
    private static func eased(_ plan: Plan, _ t: Double, inward: Double) -> Moment {
        let steps = 12
        var sum = Moment()
        for k in -steps...steps {
            let w = Double(steps + 1 - abs(k)) / Double((steps + 1) * (steps + 1))
            sum.add(raw(plan, t + Double(k) / Double(steps) * ease, inward: inward), w)
        }
        return sum
    }

    /// Where the camera is, what it looks at, its lean (degrees) and its lens (up and down, degrees) on this screen.
    public struct Shot: Sendable, Equatable {
        public var pos: Vec3
        public var target: Vec3
        public var roll: Double
        public var fov: Double
    }

    public static func shot(_ plan: Plan, _ t: Double, aspect: Double, reducedMotion: Bool) -> Shot {
        let e = eased(plan, reducedMotion ? still(plan, t) : t, inward: 1)
        let tall = FinaleFraming.tallness(aspect)
        let lens = mix(fov.0, fov.1, tall)
        let drop = e.lift * tall * 2 * tan(lens * rad / 2) * e.reach
        return Shot(
            pos: Vec3(e.x, e.y, e.z),
            target: Vec3(e.x + e.reach * sin(e.face * rad), e.lookY - drop, e.z + e.reach * cos(e.face * rad)),
            roll: reducedMotion ? 0 : e.lean,
            fov: lens
        )
    }

    /// Under Reduce Motion the camera does not fly: it cuts, from one side of each landmark to the other.
    public static func still(_ plan: Plan, _ t: Double) -> Double {
        let along = max(0, (t - plan.start) / perStop)
        let i = Double(min(plan.circles.count - 1, Int(along.rounded(.down))))
        return plan.start + (i + (along - i < 0.5 ? 0.36 : 0.64)) * perStop
    }

    /// How much of the camera is still the flight's: 1 until it hands over to the hero shot, then 0.
    public static func share(_ t: Double, reducedMotion: Bool) -> Double {
        if reducedMotion { return t < handOver.from ? 1 : 0 }
        return 1 - CityFinale.smooth01((t - handOver.from) / (handOver.to - handOver.from))
    }

    /// The flight's shot handing over to the show's lens (`pos`, `target`, `fov`): the places and the lenses mixed, and the
    /// way they face turned from one to the other the short way round. `k`: how much is still the flight's (`share`).
    public static func handOver(_ shot: Shot, pos: Vec3, target: Vec3, fov: Double, _ k: Double) -> Shot {
        func facing(_ from: Vec3, _ to: Vec3) -> (yaw: Double, pitch: Double) {
            let d = to - from
            return (atan2(d.x, d.z), atan2(d.y, hypot(d.x, d.z)))
        }
        let a = facing(pos, target)
        let b = facing(shot.pos, shot.target)
        var swing = b.yaw - a.yaw
        swing -= (swing / (Double.pi * 2)).rounded() * Double.pi * 2
        let yaw = a.yaw + swing * k
        let pitch = mix(a.pitch, b.pitch, k)
        let at = pos + (shot.pos - pos) * k
        return Shot(
            pos: at,
            target: at + Vec3(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)),
            roll: shot.roll * k,
            fov: mix(fov, shot.fov, k)
        )
    }

    /// How bright the sky is over the flight (its own wave of light only comes with the show), or -1 once it is over.
    public static func sky(_ plan: Plan, _ t: Double) -> Double {
        if t >= handOver.to { return -1 }
        return skyLevel.0 + (skyLevel.1 - skyLevel.0) * CityFinale.smooth01((t - plan.start) / (handOver.from - plan.start))
    }

    /// The ship, ahead of the camera and inside its circle: its place, and the way it flies (degrees round from +z to +x).
    public static func shipAt(_ plan: Plan, _ t: Double) -> (pos: Vec3, heading: Double) {
        let now = eased(plan, t + ship.ahead, inward: ship.inward)
        let then = eased(plan, t + ship.ahead + 0.1, inward: ship.inward)
        // levels off softly over the water
        let y = ship.lowest + log1p(exp((now.y - ship.below - ship.lowest) * 4)) / 4
        return (Vec3(now.x, y, now.z), atan2(then.x - now.x, then.z - now.z) / rad)
    }

    /// The chord under each landmark, in steps above the city's home note: home, sixth, fourth, fifth.
    private static let chords: [[Int]] = [[0, 7, 16], [-3, 4, 12], [-7, 5, 9], [-5, 7, 11]]

    /// What is heard in the flight until the show's own music starts: a soft chord under each landmark, and a little run
    /// of bells as its lights come on. `lead`: how long before the show's clock it starts.
    public static func notes(tonic: Int, lead: Double, reducedMotion: Bool) -> [FinaleNote] {
        var notes: [FinaleNote] = []
        if !reducedMotion { notes.append(FinaleNote(t: -lead + 0.1, voice: .whoosh, midi: 0, dur: 1.6, vel: 0.5, pan: 0)) }
        var i = 0
        while Double(i) * perStop < lead {
            let at = -lead + Double(i) * perStop
            let chord = chords[i % chords.count]
            let left = min(perStop, -at)
            for (k, step) in chord.enumerated() {
                notes.append(FinaleNote(t: at + 0.05, voice: .pad, midi: tonic - 12 + step, dur: left + 0.3, vel: 0.26, pan: Double(k - 1) * 0.3))
            }
            for k in 0..<6 {
                let t = at + 0.5 + Double(k) * 0.16
                if t < -0.1 {
                    notes.append(FinaleNote(
                        t: t, voice: .marimba, midi: tonic + 12 + chord[k % 3] + (k > 2 ? 12 : 0), dur: 0.5,
                        vel: 0.3 + 0.03 * Double(k), pan: (Double(k) - 2.5) * 0.16
                    ))
                }
            }
            i += 1
        }
        return notes.enumerated().sorted { $0.element.t == $1.element.t ? $0.offset < $1.offset : $0.element.t < $1.element.t }.map(\.element)
    }
}
