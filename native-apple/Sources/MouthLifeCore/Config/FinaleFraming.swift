import Foundation

/// The Apple edition's framing of a city's ending on tall and very wide screens, on top of the camera
/// path both editions share number for number (`Finale3D.finaleCamera`, pinned by the checksum).
///
/// A wide, low city cannot fill a phone held upright, so the shared lens opens to about 72-76 degrees
/// there and the extra height is sky. During the climb and the ring of teeth this tightens the lens and
/// moves the picture so the mountain and the ring fill the screen (owner 2026-12-18, from Fable's review:
/// the top 40% above the summit and the space round the ring were empty). The lens draws the 3D scene
/// and the 2D sparks alike, so both take the same framing.
public enum FinaleFraming {
    /// `zoom` > 1 narrows the lens about the screen's centre; `lift` moves the picture up by that share
    /// of the screen's height (the camera aims lower).
    public struct Adjust: Equatable, Sendable {
        public let zoom: Double
        public let lift: Double
        public init(zoom: Double, lift: Double) {
            self.zoom = zoom
            self.lift = lift
        }
        public static let none = Adjust(zoom: 1, lift: 0)
    }

    /// The climb (the mountain rises from `CityFinale.molarEnd`): upright, a little tighter and the
    /// picture lifted so the summit sits about a quarter of the way down instead of 42%. Tighter than
    /// this and the lowest ledges' medals are cut by the sides of the screen.
    public static let climbUpright = Adjust(zoom: 1.12, lift: 0.2)
    /// The ring of teeth (from `CityFinale.portalOpen`): upright it spans about 85% of the width,
    /// centred about 40% down.
    public static let ringUpright = Adjust(zoom: 1.45, lift: -0.08)
    /// The ring on a phone held sideways (wider than 1.9:1): it filled about a fifth of the width.
    public static let ringWide = Adjust(zoom: 1.7, lift: 0)
    /// The ring on other sideways screens (an iPad, a Mac window).
    public static let ringSideways = Adjust(zoom: 1.45, lift: 0)
    /// A phone held sideways during the emblem and the prize (14-19.5 s): the city stood half under
    /// the bottom edge, so the picture moves up by about two world units.
    public static let prizeWide = Adjust(zoom: 1, lift: 0.1)

    /// How long each change of framing takes with motion (seconds); under Reduce Motion it cuts.
    public static let ease = 0.8

    /// The framing at show time `t` on a screen `aspect` (width / height) wide.
    public static func city(t: Double, aspect: Double, reducedMotion: Bool) -> Adjust {
        let upright = aspect < 1
        let wide = aspect > 1.9
        let climb: Adjust = upright ? climbUpright : .none
        let ring: Adjust = upright ? ringUpright : (wide ? ringWide : ringSideways)
        let prize: Adjust = wide ? prizeWide : .none
        // Each stage eases in over `ease` seconds (with motion) from the time it starts; under Reduce
        // Motion it cuts at that time instead, as the still shots do.
        func step(_ at: Double) -> Double {
            if reducedMotion { return t >= at ? 1 : 0 }
            return CityFinale.smooth01((t - at) / ease)
        }
        // the prize framing: from the emblem rocket's climb to the molar (with motion it hands over to the climb)
        let prizeIn = step(CityFinale.showEnd) * (1 - step(CityFinale.molarEnd - (reducedMotion ? 0 : 0.4)))
        var a = mix(.none, prize, prizeIn)
        // the climb: as the mountain rises
        a = mix(a, climb, step(CityFinale.molarEnd - (reducedMotion ? 0 : 0.4)))
        // the ring: as the camera lifts off the mountain to the portal
        a = mix(a, ring, step(CityFinale.portalOpen))
        return a
    }

    static func mix(_ a: Adjust, _ b: Adjust, _ k: Double) -> Adjust {
        // whole steps land exactly on the stage's framing (no rounding left over from the one before)
        if k >= 1 { return b }
        if k <= 0 { return a }
        return Adjust(zoom: a.zoom + (b.zoom - a.zoom) * k, lift: a.lift + (b.lift - a.lift) * k)
    }
}

// MARK: - The show on a tall screen

extension FinaleFraming {
    /// How tall the screen is, 0 (square or wider) to 1 (a phone held upright, 0.45:1 or taller).
    public static func tallness(_ aspect: Double) -> Double {
        min(1, max(0, (1 - aspect) / 0.55))
    }

    /// Where a firework bursts on a tall screen, and how far its sparks reach (owner 2026-12-18): upright
    /// the shared bursts were 3-4 units across in a view about 66 tall and hugged the horizon, so they
    /// are drawn twice the size, drawn in towards the middle and lifted into the empty sky.
    public static func burst(_ center: SIMD3<Double>, aspect: Double) -> (center: SIMD3<Double>, scale: Double) {
        let k = tallness(aspect)
        if k <= 0 { return (center, 1) }
        return (SIMD3(center.x * (1 - 0.4 * k), center.y + burstLift * k, center.z), 1 + k)
    }

    /// How far up the bursts move on a phone held upright (world units).
    public static let burstLift = 11.0

    /// A point on a rocket's climb to burst `center`, moved to climb to the tall screen's burst instead:
    /// the same share of the way up from where it starts (`ground`).
    public static func rocket(_ p: SIMD3<Double>, ground: Double, center: SIMD3<Double>, aspect: Double) -> SIMD3<Double> {
        let moved = burst(center, aspect: aspect).center
        let rise = center.y - ground
        let share = rise > 0.01 ? (p.y - ground) / rise : 1
        return SIMD3(moved.x, ground + (moved.y - ground) * share, p.z)
    }

    /// The city's sign on a tall screen is drawn this much larger than the shared one (55-60% of the
    /// width upright instead of about a third), and the prize coin `coinBoost` times larger.
    public static func signBoost(_ aspect: Double) -> Double { 1 + 0.8 * tallness(aspect) }
    public static func coinBoost(_ aspect: Double) -> Double { 1 + 0.6 * tallness(aspect) }
}

extension Finale3D {
    /// The Apple edition's sign at the emblem burst: the city's emblem alone, large and facing the
    /// camera (a slow sway), then folding into the coin as the shared fractal does. Under Reduce Motion
    /// it is still at full size and only fades in and out (`alpha`; the scene fades it by opacity). The shared fractal of copies read as a blocky column on a phone (Fable 2026-12-18).
    public static func signEmblem(_ t: Double, reducedMotion: Bool, boost: Double) -> EmblemInstance? {
        typealias T = CityFinale
        let gatherDone = T.emblemEnd + 0.6 * (T.gatherEnd - T.emblemEnd)
        if t < T.emblemBurst || t >= gatherDone { return nil }
        let grow = reducedMotion ? CityFinale.smooth01((t - T.emblemBurst - 0.1) / 0.4) : backOut((t - T.emblemBurst) / 0.45)
        if grow <= 0 { return nil }
        let c = emblemCenter
        let coin = coinFormWorld()
        var x = c.x
        var y = c.y
        var z = c.z
        var scale = emblemUnit * boost * (reducedMotion ? 1 : grow)
        var alpha = reducedMotion ? grow : 1
        if t >= T.emblemEnd {
            let g = (t - T.emblemEnd) / (gatherDone - T.emblemEnd)
            if reducedMotion {
                alpha *= 1 - CityFinale.smooth01(g)
            } else {
                let e = easeInCubic(g)
                x = lerp(x, coin.x, e)
                y = lerp(y, coin.y, e)
                z = lerp(z, coin.z, e)
                scale *= 1 - e
            }
        }
        let age = t - T.emblemBurst
        let glint = reducedMotion ? 0 : CityFinale.smooth01(age / 0.08) * exp(-max(0, age - 0.05) / 0.18)
        let sway = reducedMotion ? 0 : 0.22 * sin(age * 1.3)
        return EmblemInstance(x: x, y: y, z: z, roll: 0, yaw: sway, scale: scale, alpha: alpha, level: 0, glint: glint)
    }
}

extension FinaleFraming {
    /// Whether city `index`'s ending has an aurora in its sky: Toronto (0) and Orbit Aurora (4).
    public static func hasAurora(_ index: Int) -> Bool { index == 0 || index == 4 }
}
