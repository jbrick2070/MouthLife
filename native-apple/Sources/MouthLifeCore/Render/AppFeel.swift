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
