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

    /// The flight along the city until its sign goes up, upright: the city stood in the bottom third under an empty sky
    /// (owner 2026-12-29: "it needs to be more full frame"). Its buildings fill the middle, the fireworks the sky over them.
    public static let heroUpright = Adjust(zoom: 1.7, lift: 0.18)
    /// Before that, where no flight opens the show: the ship lights the city from over its roofs, and both are in the
    /// picture.
    public static let waveUpright = Adjust(zoom: 1.2, lift: 0.1)
    /// ...closer still until the fireworks start (`skyOpens`): there is nothing in the sky before them.
    public static let quietUpright = Adjust(zoom: 2.2, lift: 0.3)
    /// The sign and the coin, upright: across most of the width, a little above the middle.
    public static let signUpright = Adjust(zoom: 1.4, lift: 0.17)
    /// The prize the coin lands on, upright: it is wide already, so only higher.
    public static let prizeUpright = Adjust(zoom: 1.04, lift: 0.17)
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
    /// The grand ending's visit to each city, upright: the city larger and higher, under the finished tooth.
    public static let creditsUpright = Adjust(zoom: 1.7, lift: 0.1)
    /// A phone held sideways during the emblem and the prize (14-19.5 s): the city stood half under
    /// the bottom edge, so the picture moves up by about two world units.
    public static let prizeWide = Adjust(zoom: 1, lift: 0.1)

    /// The ship has lit the city and leaves the picture between these show times.
    public static let shipLeaves = (from: 5.2, to: 6.6)
    /// The first fireworks burst between these show times.
    public static let skyOpens = (from: 8.0, to: 9.2)
    /// The coin is seen whole before the prize comes in under it.
    static let prizeLag = 0.3

    /// How long each change of framing takes with motion (seconds); under Reduce Motion it cuts.
    public static let ease = 0.8

    /// The framing at show time `t` on a screen `aspect` (width / height) wide.
    public static func city(t: Double, aspect: Double, reducedMotion: Bool) -> Adjust {
        let upright = aspect < 1
        let wide = aspect > 1.9
        let climb: Adjust = upright ? climbUpright : .none
        let ring: Adjust = upright ? ringUpright : (wide ? ringWide : ringSideways)
        let tall = tallness(aspect)
        // Each stage eases in over `ease` seconds (with motion) from the time it starts; under Reduce
        // Motion it cuts at that time instead, as the still shots do.
        func step(_ at: Double) -> Double {
            if reducedMotion { return t >= at ? 1 : 0 }
            return CityFinale.smooth01((t - at) / ease)
        }
        var a = Adjust.none
        if tall > 0 {
            let opens = reducedMotion ? (t >= skyOpens.from ? 1 : 0) : CityFinale.smooth01((t - skyOpens.from) / (skyOpens.to - skyOpens.from))
            // (under Reduce Motion there is no ship)
            let left = reducedMotion ? 1 : CityFinale.smooth01((t - shipLeaves.from) / (shipLeaves.to - shipLeaves.from))
            a = mix(share(waveUpright, tall), share(quietUpright, tall), left)
            a = mix(a, share(heroUpright, tall), opens)
        }
        // the prize framing: from the emblem rocket's climb to the molar (with motion it hands over to the climb)
        if wide { a = mix(a, prizeWide, step(CityFinale.showEnd) * (1 - step(CityFinale.molarEnd - (reducedMotion ? 0 : 0.4)))) }
        if tall > 0 {
            a = mix(a, share(signUpright, tall), step(CityFinale.showEnd))
            a = mix(a, share(prizeUpright, tall), step(CityFinale.meet + prizeLag))
        }
        // the climb: as the mountain rises
        a = mix(a, climb, step(CityFinale.molarEnd - (reducedMotion ? 0 : 0.4)))
        // the ring: as the camera lifts off the mountain to the portal
        a = mix(a, ring, step(CityFinale.portalOpen))
        return a
    }

    /// The grand ending's framing at its time `t`: tighter while it visits each city on an upright screen.
    public static func ending(t: Double, aspect: Double) -> Adjust {
        t >= CityFinale.Ending.creditsStart && t < CityFinale.Ending.finaleStart ? share(creditsUpright, tallness(aspect)) : .none
    }

    /// Over those cities on an upright screen: the tooth this much larger and higher, and the city's name higher
    /// (stage units).
    public static let credits = (molarGrow: 0.5, molarUp: 0.5, nameUp: 0.26)

    /// That much of a framing.
    static func share(_ of: Adjust, _ k: Double) -> Adjust {
        Adjust(zoom: 1 + (of.zoom - 1) * k, lift: of.lift * k)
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

    /// The city's sign is drawn this much larger than the shared one (55-60% of the width upright), the prize
    /// coin this much.
    public static let signBoost = 1.8
    public static let coinBoost = 1.6
}

// MARK: - The city's hero shot

/// From the shared path a whole skyline is a thin strip under an empty sky, most of all on a phone held upright.
/// So until the sign goes up the camera flies close along the city instead: beside the ship as it lights the
/// buildings, then slowly back past them all, lit, with the fireworks over them, and on to the middle for the sign
/// (owner 2026-12-18: "give them their hero moment", "a full view of the buildings", on every platform). It circles
/// the point the skyline bends round, so each building is seen straight on and whatever burns behind the city stays
/// in the picture. The browser's twin is finaleFraming.ts; tests/finaleFraming.test.ts compares the numbers.
extension FinaleFraming {
    /// Each key: show time; where along the skyline it looks (0...64); the lens, as in the shared path; then how far in
    /// front of the city the camera stands, its height and the height it looks at, on a phone held upright and on a
    /// wide screen.
    public static let heroKeys: [[Double]] = [
        [0.0, 42, 46, 27, 5, 6.6, 30, 5, 6],
        [1.2, 20, 46, 22, 3, 5.6, 24, 3.4, 5.2],
        [2.5, 2.5, 45, 18, 2.2, 5, 18.5, 2.2, 4.6],
        [4.75, 30.5, 45, 17, 2.2, 4.6, 18, 2.2, 4.6],
        [7.0, 53, 45, 18, 2.3, 5.5, 22, 2.4, 5.1],
        [7.7, 51.5, 45, 17.5, 2.2, 5.7, 20.5, 2.2, 5],
        [12.0, 13, 45, 17.5, 2.2, 5.7, 20, 2.2, 5],
        [14.0, 32, 50, 32, 10, 15, 32, 10, 15],
    ]
    /// The hero shot hands over to the shared path between these times.
    public static let heroOut = (from: 13.7, to: 14.0)
    /// Under Reduce Motion the camera holds still and cuts along the city instead: from when, and where it looks.
    public static let heroStills: [(at: Double, x: Double)] = [(0, 32), (8, 12), (9.9, 32), (11.8, 52)]
    /// ...standing as the keys have it at this time.
    public static let heroStillAt = 10.0

    /// Column `c` of the hero shot's keys at show time `t`: a smooth curve through them (as the shared camera's).
    static func heroKey(_ t: Double, _ c: Int) -> Double {
        let keys = heroKeys
        let last = keys.count - 1
        if t <= keys[0][0] { return keys[0][c] }
        if t >= keys[last][0] { return keys[last][c] }
        var i = 0
        while i < last - 1 && t >= keys[i + 1][0] { i += 1 }
        let k1 = keys[i]
        let k2 = keys[i + 1]
        let dt = k2[0] - k1[0]
        let s = (t - k1[0]) / dt
        let m1 = i == 0 ? 0 : (k2[c] - keys[i - 1][c]) / (k2[0] - keys[i - 1][0]) * dt
        let m2 = i + 1 == last ? 0 : (keys[i + 2][c] - k1[c]) / (keys[i + 2][0] - k1[0]) * dt
        let s2 = s * s
        let s3 = s2 * s
        let from = (2 * s3 - 3 * s2 + 1) * k1[c] + (s3 - 2 * s2 + s) * m1
        return from + (3 * s2 - 2 * s3) * k2[c] + (s3 - s2) * m2
    }

    /// Where along the skyline (0...64) the hero shot looks at show time `t`.
    public static func heroLooksAt(_ t: Double, reducedMotion: Bool) -> Double {
        if !reducedMotion { return heroKey(t, 1) }
        return (heroStills.last { t >= $0.at } ?? heroStills[0]).x
    }

    /// How much of the hero shot there is: all of it until the sign.
    public static func heroShare(_ t: Double, reducedMotion: Bool) -> Double {
        if reducedMotion { return t >= CityFinale.showEnd ? 0 : 1 }
        return 1 - CityFinale.smooth01((t - heroOut.from) / (heroOut.to - heroOut.from))
    }

    /// The shared path's `shot` moved to the hero shot, by its share.
    public static func heroShot(_ shot: Finale3D.CameraShot, t: Double, aspect: Double, reducedMotion: Bool) -> Finale3D.CameraShot {
        let k = heroShare(t, reducedMotion: reducedMotion)
        if k <= 0 { return shot }
        let tall = tallness(aspect)
        let at = reducedMotion ? heroStillAt : t
        func key(_ c: Int) -> Double { heroKey(at, c + 3) + (heroKey(at, c) - heroKey(at, c + 3)) * tall }
        let x = heroLooksAt(t, reducedMotion: reducedMotion)
        let pos = Finale3D.skylineWorld(x, key(4), 0, back: -key(3))
        let target = Finale3D.skylineWorld(x, key(5), 0)
        return Finale3D.CameraShot(
            pos: shot.pos + (pos - shot.pos) * k,
            target: shot.target + (target - shot.target) * k,
            fov: shot.fov + (heroKey(at, 2) - shot.fov) * k
        )
    }

    /// The camera of a city's ending: the shared path, with the hero shot until the sign.
    public static func camera(_ t: Double, aspect: Double, reducedMotion: Bool) -> Finale3D.CameraShot {
        heroShot(Finale3D.finaleCamera(t, reducedMotion: reducedMotion), t: t, aspect: aspect, reducedMotion: reducedMotion)
    }

    /// The show in the hero shot's sky, on a wide screen and on a phone held upright. The shared bursts were 3-4 units
    /// across and hugged the roofs; these burn `back` units behind the city, so they pass slowly as the camera flies by.
    public enum HeroSky {
        public static let back = 26.0
        /// A burst's height: this plus its own in the shared show.
        public static let rise = (wide: 6.0, upright: 6.5)
        /// How far to the side of where the camera looks a burst at the skyline's end goes off (drawing units).
        public static let spread = (wide: 24.0, upright: 5.5)
        /// How much larger bursts are drawn, shells that bloom into the emblem again, and how much thicker the sparks.
        public static let burst = (wide: 2.0, upright: 1.8)
        public static let shape = (wide: 1.5, upright: 1.3)
        public static let spark = (wide: 1.5, upright: 2.1)
    }

    /// One of those pairs of numbers on a screen of this `tall`ness.
    public static func heroSky(_ of: (wide: Double, upright: Double), _ tall: Double) -> Double {
        of.wide + (of.upright - of.wide) * tall
    }

    /// A shell that blooms into the city's emblem climbs and blooms this share of a burst's way out from the
    /// middle, so the whole shape stays on screen.
    public static let shapedBurstDrawIn = 0.5

    /// Where along the city a shell of the hero shot's sky climbs and blooms: for drawing it, and for its light
    /// on the city.
    public static func heroBurstX(_ x: Double, shaped: Bool) -> Double {
        shaped ? 32 + (x - 32) * shapedBurstDrawIn : x
    }

    /// Where along the skyline something over `x` is in the hero shot's sky at show time `at`.
    public static func heroSkyX(_ x: Double, at: Double, tall: Double, reducedMotion: Bool, emblemTime: Double? = nil) -> Double {
        let launch = heroLooksAt(at, reducedMotion: reducedMotion) + (x - 32) / 32 * heroSky(HeroSky.spread, tall)
        guard let emblemTime, tall > 0 else { return launch }
        // Keep the whole HYDRA-II emblem through a pan or a cut, as in finaleFraming.ts.
        let t = max(at, emblemTime)
        let center = 32 + (heroLooksAt(t, reducedMotion: reducedMotion) - 32) * heroShare(t, reducedMotion: reducedMotion)
        let offset = launch - center
        return launch + (4.2 * tanh(offset / 4.2) - offset) * CityFinale.smooth01(tall)
    }

    /// The place in the hero shot's sky of something over the city at `x`, `y` (drawing units) at show time `at`.
    public static func heroSkyAt(_ x: Double, _ y: Double, at: Double, tall: Double, reducedMotion: Bool, emblemTime: Double? = nil) -> Finale3D.Vec3 {
        Finale3D.skylineWorld(heroSkyX(x, at: at, tall: tall, reducedMotion: reducedMotion, emblemTime: emblemTime), y + heroSky(HeroSky.rise, tall), 0, back: HeroSky.back)
    }

    /// The height of a rocket at `y` on its shared climb from `ground` to a burst at `burstY`, moved to climb to
    /// `toY` instead: the same share of the way up from where it starts.
    public static func rocketTo(_ y: Double, ground: Double, burstY: Double, toY: Double) -> Double {
        let rise = burstY - ground
        let share = rise > 0.01 ? (y - ground) / rise : 1
        return ground + (toY - ground) * share
    }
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
