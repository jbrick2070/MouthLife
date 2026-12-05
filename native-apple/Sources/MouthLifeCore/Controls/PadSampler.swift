import Foundation

/// The Apple controller's stage sampler (slice 2.4; replaces the Ship 1 `MacStageGamepadState`
/// policy). Pure and cross-OS: the app reads `GCExtendedGamepad` on the main actor and reports each
/// element change here; this keeps the buttons in the standard positional order (`PadButtons`, the
/// same `p:<i>` tokens as the web), the trigger hysteresis, the stick dead zones and the arming rule,
/// and hands back presses and releases of tokens for the resolver. Which action a button does comes
/// only from the live table (`StageControls`), never from here.
///
/// Arming (kept from Ship 1): after a baseline, nothing counts until every control has been seen at
/// rest, the sticks included (the resolver alone only unarms buttons). A baseline can arm, never fire.
public struct PadSampler: Sendable {
    /// Move stick dead zone and aim stick dead zone (the Mac's proven values).
    public static let moveDeadzone = 0.18
    public static let aimDeadzone = 0.30

    /// Every button value in standard order (0–15): digital buttons 0 or 1, LT and RT 0…1.
    public struct Sample: Equatable, Sendable {
        public var values = [Double](repeating: 0, count: 16)
        /// Raw stick coordinates, with positive Y pointing up.
        public var leftStick = Vec2.zero
        public var rightStick = Vec2.zero
        public init() {}

        public subscript(_ element: PadButtons.Element) -> Double {
            get { values[element.rawValue] }
            set { values[element.rawValue] = newValue }
        }
    }

    public enum Change: Sendable {
        case button(PadButtons.Element, Double)
        /// Several buttons at once (a profile capture, or tests).
        case buttons([PadButtons.Element], Double)
        /// The whole pad at once (the unmapped live input reports elements by name; slice 2.9).
        case sample(Sample)
        case leftStick(Vec2)
        case rightStick(Vec2)
    }

    /// One update: the token presses and releases since the last one, in index order, and the sticks
    /// after their dead zones (move with Y turned to the game's +Z down the screen).
    public struct Output: Equatable, Sendable {
        public var changes: [Edge] = []
        public var move = Vec2.zero
        public var aim = Vec2.zero
        public init() {}
    }

    public struct Edge: Equatable, Sendable {
        public let token: String
        public let down: Bool
        public init(_ token: String, down: Bool) {
            self.token = token
            self.down = down
        }
    }

    public private(set) var sample = Sample()
    public private(set) var held: UInt16 = 0
    public private(set) var isArmed = false
    /// Swap sticks (DESIGN §2.13, the Controller options): the right stick moves and the left aims.
    /// Set from the stored model when a stage route starts (a change re-primes the route).
    public var swapSticks = false

    public init() {}

    /// Initial attachment and recovery: the controls as they are now. Arms only if all are at rest.
    public mutating func baseline(_ sample: Sample) {
        self.sample = sample
        held = PadButtons.nextHeld(0, values: sample.values)
        let sticks = Self.rawSticks(sample, swap: swapSticks)
        isArmed = held == 0
            && sample[.leftTrigger] <= PadButtons.triggerRelease && sample[.rightTrigger] <= PadButtons.triggerRelease
            && hypot(sticks.move.x, sticks.move.z) <= Self.moveDeadzone
            && hypot(sticks.aim.x, sticks.aim.z) <= Self.aimDeadzone
        if !isArmed { held = 0 }
    }

    /// One element change. Nil while unarmed (the change re-baselines, which may arm: see `isArmed`).
    public mutating func update(_ change: Change) -> Output? {
        switch change {
        case let .button(element, value): sample[element] = value
        case let .buttons(elements, value): for e in elements { sample[e] = value }
        case let .sample(whole): sample = whole
        case let .leftStick(value): sample.leftStick = value
        case let .rightStick(value): sample.rightStick = value
        }
        guard isArmed else {
            baseline(sample)
            return nil
        }
        let next = PadButtons.nextHeld(held, values: sample.values)
        var out = Output()
        out.changes = PadButtons.changes(from: held, to: next).map { Edge($0.token, down: $0.down) }
        held = next
        (out.move, out.aim) = Self.gameplaySticks(sample, swap: swapSticks)
        return out
    }

    /// The raw move and aim sticks: left moves and right aims, or the other way round when swapped.
    public static func rawSticks(_ sample: Sample, swap: Bool) -> (move: Vec2, aim: Vec2) {
        swap ? (sample.rightStick, sample.leftStick) : (sample.leftStick, sample.rightStick)
    }

    /// Move and aim after their dead zones, in game coordinates (twin of `gameplaySticks` in
    /// src/engine/GamepadInput.ts; tests/fixtures/controlBindings.json, swapSticks).
    public static func gameplaySticks(_ sample: Sample, swap: Bool) -> (move: Vec2, aim: Vec2) {
        let raw = rawSticks(sample, swap: swap)
        return (stickVector(raw.move, deadzone: moveDeadzone), stickVector(raw.aim, deadzone: aimDeadzone))
    }

    /// Past the dead zone, rescaled to 0…1 from its edge, with Y turned to the game's +Z.
    public static func stickVector(_ raw: Vec2, deadzone: Double) -> Vec2 {
        let magnitude = hypot(raw.x, raw.z)
        guard magnitude.isFinite, magnitude > deadzone else { return .zero }
        let factor = min(1, (magnitude - deadzone) / (1 - deadzone)) / magnitude
        return Vec2(x: raw.x * factor, z: -raw.z * factor)
    }

    /// Every pad token, for re-arming the resolver's lane once the controls are at rest.
    public static let allTokens: [String] = PadButtons.Element.allCases.map(\.token)
}

extension StageControls {
    /// Applies one sampler output on lane `pad`. A fresh press bound to Pause is handled first and ends
    /// the update: a Menu press beats gameplay input arriving with it, and nothing else in that update
    /// counts (the pause lets go of everything). A Floss press carries the aim stick when it is past
    /// its dead zone; the resolver keeps the first pending Floss's aim. Returns the immediate actions.
    public mutating func applyPad(_ out: PadSampler.Output) -> [ImmediateAction] {
        let pauses = out.changes.filter { $0.down && action($0.token) == .pause }
        if let first = pauses.first {
            return press(first.token, lane: .pad, fresh: true)
        }
        var immediate: [ImmediateAction] = []
        for edge in out.changes {
            if edge.down {
                immediate += press(edge.token, lane: .pad, fresh: true, aim: out.aim == .zero ? nil : out.aim)
            } else {
                release(edge.token, lane: .pad)
            }
        }
        setSticks(move: out.move, aim: out.aim)
        return immediate
    }
}
