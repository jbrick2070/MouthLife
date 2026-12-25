import Foundation

/// Small decisions the app's stage and screens make, kept here so tests can run them.
public enum AppFeel {
    /// The stage zoom's next value, moved toward the player's choice by the time that passed, so it
    /// takes as long at 60 frames a second as at 120. Reduce Motion, and the first frame, snap.
    public static func stageZoom(shown: Double, target: Double, dt: Double, reducedMotion: Bool) -> Double {
        if shown <= 0 || reducedMotion || abs(shown - target) < 0.002 { return target }
        return shown + (target - shown) * (1 - exp(-15.3 * max(0, dt)))
    }

    /// Whether a tapped widget may act. Only the Prologue holds it back, and only for a player who
    /// has not seen it: after Erase Save the player is on Home, where the widget must still work.
    public static func widgetMayOpen(inPrologue: Bool, hasSeenIntro: Bool) -> Bool {
        !inPrologue || hasSeenIntro
    }

    /// The size of HYDRA-1's Surge core: it grows as the meter fills and pulses when ready.
    /// Under Reduce Motion it holds still.
    public static func surgeCoreScale(surge: Float, nowSec: Float, audioBass: Float, reducedMotion: Bool) -> Float {
        let s = min(1, max(0, surge))
        let bass = reducedMotion ? 0 : audioBass
        if s >= 0.999 {
            return 1.16 + (reducedMotion ? 0 : 0.16 * sin(nowSec * 8.0)) + 0.12 * bass
        }
        return 0.65 + 0.45 * s + 0.09 * bass
    }
}

extension AppFeel {
    /// The finale's edge smoothing: 2X on phones and on low-level iPads and Macs, else 4X.
    public static func finaleSmoothing(isPhone: Bool, tier: QualityTier) -> SceneAntialiasing {
        isPhone ? .multisampling2X : SceneAntialiasing.antialiasing(for: tier)
    }

    /// The finale's bloom strength. The city stage has no bloom on any level, so the low level
    /// does without it here too.
    public static func finaleBloom(tier: QualityTier) -> Double {
        tier == .low ? 0 : 0.9
    }
}

/// Things made ahead of time and used again: taking one makes a new one only when none is spare.
public struct Spares<Item> {
    private var items: [Item]

    public init(_ items: [Item] = []) { self.items = items }

    public var count: Int { items.count }

    public mutating func take(orMake make: () -> Item) -> Item { items.popLast() ?? make() }

    public mutating func giveBack(_ item: Item) { items.append(item) }
}

extension AppFeel {
    /// How long a popped germ's or shattered crystal's burst lasts.
    public static let popBurstSec = 0.5

    public struct PopBurstPose: Equatable, Sendable {
        /// 0 to 1: how far the pieces have flown out.
        public var spread: Double
        /// 0 to 1: how far they have fallen.
        public var fall: Double
        public var opacity: Double
        /// The ring's size on the enamel, as a share of its full size.
        public var ring: Double
    }

    /// The burst at `age` seconds, nil once it is over. Reduce Motion: a still pose that fades.
    public static func popBurst(age: Double, reducedMotion: Bool) -> PopBurstPose? {
        guard age >= 0, age < popBurstSec else { return nil }
        let p = age / popBurstSec
        let opacity = 1 - p * p
        if reducedMotion { return PopBurstPose(spread: 0.55, fall: 0, opacity: opacity, ring: 0.8) }
        let out = 1 - (1 - p) * (1 - p)
        return PopBurstPose(spread: out, fall: p * p, opacity: opacity, ring: 0.3 + 0.7 * out)
    }

    /// The home and opening sky: a few larger stars, more middling ones, most of them faint.
    public enum StarSize: Sendable { case bright, middle, faint }

    public static func starSize(_ index: Int) -> StarSize {
        if index % 29 == 0 { return .bright }
        return index % 5 == 1 ? .middle : .faint
    }

    /// Where a star stands: a unit direction. Its height and its turn come from two separate hashes, so the sky
    /// fills instead of showing one band or a grid. Web twin: `buildStarGeometry` in models/homeSky.ts.
    public static func starDirection(_ index: Int) -> SIMD3<Double> {
        func hash(_ a: Double, _ b: Double) -> Double {
            let v = sin(Double(index) * a + b) * 43758.5453
            return v - v.rounded(.down)
        }
        let u = 1 - 2 * hash(127.1, 311.7)
        let theta = 2 * Double.pi * hash(269.5, 183.3)
        let s = max(0, 1 - u * u).squareRoot()
        return SIMD3<Double>(cos(theta) * s, u, sin(theta) * s)
    }

    /// A slow, slight twinkle for one of the sky's groups; all hold still under Reduce Motion.
    public static func starTwinkle(group: Int, timeSec: Double, reducedMotion: Bool) -> Double {
        if reducedMotion { return 0.93 }
        return 0.93 + 0.07 * sin(timeSec * (0.7 + 0.23 * Double(group)) + 2.1 * Double(group))
    }
}
