import Foundation

/// The controller's buttons in the standard positional order 0–15 (DESIGN §2.9 table, §2.11), so the
/// Apple pad and the web's standard mapping share one token space (`p:<i>`). Pure: the app reads
/// `GCExtendedGamepad` and reports element values here (2.4); twin of `nextPadHeld` in
/// src/engine/controls/controlResolver.ts, pinned by tests/fixtures/controlBindings.json, pad.
public enum PadButtons {
    /// `GCExtendedGamepad` elements in standard order.
    public enum Element: Int, Sendable, CaseIterable {
        case buttonA = 0, buttonB, buttonX, buttonY, leftShoulder, rightShoulder, leftTrigger, rightTrigger
        case buttonOptions, buttonMenu, leftThumbstickButton, rightThumbstickButton
        case dpadUp, dpadDown, dpadLeft, dpadRight

        public var token: String { "p:\(rawValue)" }
    }

    /// Trigger hysteresis (the Mac's proven values, adopted by the web): press above 0.35, release at
    /// or below 0.25.
    public static let triggerEngage = 0.35
    public static let triggerRelease = 0.25
    /// Read through the hysteresis: LT and RT.
    public static let analogTriggers: Set<Int> = [6, 7]

    public static func nextTriggerHeld(_ held: Bool, value: Double) -> Bool {
        if value > triggerEngage { return true }
        if value <= triggerRelease { return false }
        return held
    }

    /// Which buttons are held, as a bit mask, from their values: LT and RT through the hysteresis,
    /// every other button at 0.5 or more.
    public static func nextHeld(_ previous: UInt16, values: [Double]) -> UInt16 {
        var mask: UInt16 = 0
        for i in 0..<16 {
            let v = i < values.count ? values[i] : 0
            let on = analogTriggers.contains(i) ? nextTriggerHeld(previous & (1 << i) != 0, value: v) : v >= 0.5
            if on { mask |= 1 << i }
        }
        return mask
    }

    /// The presses and releases between two masks, in index order.
    public static func changes(from old: UInt16, to new: UInt16) -> [(token: String, down: Bool)] {
        (0..<16).compactMap { i in
            let was = old & (1 << i) != 0, now = new & (1 << i) != 0
            return was == now ? nil : ("p:\(i)", now)
        }
    }
}
