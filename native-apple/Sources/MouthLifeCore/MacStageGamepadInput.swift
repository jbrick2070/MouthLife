#if os(macOS)
import Foundation

/// Controller data crosses from AppKit to the fixed simulation step as values only.
public struct MacStageGamepadInput: Equatable, Sendable {
    public var move = Vec2.zero
    public var scrub = false
    public var floss = false
    public var surge = false
    public var scan = false
    public var flossDirection: Vec2?

    public init() {}

    public mutating func merge(_ update: Self) {
        move = update.move
        scrub = update.scrub
        // The first queued Floss owns its aim, even if it chose the existing smart aim.
        if update.floss, !floss {
            floss = true
            flossDirection = update.flossDirection
        }
        surge = surge || update.surge
        scan = scan || update.scan
    }

    public mutating func clearActions() {
        floss = false
        surge = false
        scan = false
        flossDirection = nil
    }

    /// The caller has already applied keyboard movement and the HUD/pointer input.
    public func apply(to command: inout SessionInputCommand, probe: Vec2, keyboardMoves: Bool) {
        if !keyboardMoves, move != .zero {
            command.moveX = move.x
            command.moveZ = move.z
        }
        command.scrubHeld = command.scrubHeld || scrub
        if floss, !command.fireFlossRequested {
            // Existing directed Floss requests keep their own aim. An active mouse drag is a
            // fallback aim for pad Floss and takes priority over the controller's right stick.
            command.aimWorldPos = command.directTargetWorldPos ?? flossDirection.map {
                Vec2(x: probe.x + $0.x * GameConfig.flossLength,
                     z: probe.z + $0.z * GameConfig.flossLength)
            }
        }
        command.fireFlossRequested = command.fireFlossRequested || floss
        command.fireRinseRequested = command.fireRinseRequested || surge
        command.fireDiscloseRequested = command.fireDiscloseRequested || scan
    }
}

/// Policy for Xbox-compatible extended profiles. AppKit supplies captured runtime events on main.
public struct MacStageGamepadState {
    public struct Buttons: OptionSet, Sendable {
        public let rawValue: UInt16
        public init(rawValue: UInt16) { self.rawValue = rawValue }

        public static let a = Self(rawValue: 1 << 0)
        public static let b = Self(rawValue: 1 << 1)
        public static let x = Self(rawValue: 1 << 2)
        public static let y = Self(rawValue: 1 << 3)
        public static let leftShoulder = Self(rawValue: 1 << 4)
        public static let rightShoulder = Self(rawValue: 1 << 5)
        public static let left = Self(rawValue: 1 << 6)
        public static let right = Self(rawValue: 1 << 7)
        public static let up = Self(rawValue: 1 << 8)
        public static let down = Self(rawValue: 1 << 9)
        public static let menu = Self(rawValue: 1 << 10)
    }

    public struct Sample {
        public var buttons: Buttons = []
        /// Raw native stick coordinates, with positive Y pointing up.
        public var leftStick = Vec2.zero
        public var rightStick = Vec2.zero
        public var rightTrigger: Float = 0

        public init() {}
    }

    public enum Change {
        case button(Buttons, Bool)
        case leftStick(Vec2)
        case rightStick(Vec2)
        case rightTrigger(Float)
    }

    private static let moveDeadzone = 0.18
    private static let aimDeadzone = 0.30
    private static let triggerEngage: Float = 0.35
    private static let triggerRelease: Float = 0.25
    private static let flossButtons: Buttons = [.x, .rightShoulder]
    private static let surgeButtons: Buttons = [.y, .leftShoulder]

    private var sample = Sample()
    private var triggerHeld = false
    public private(set) var isArmed = false
    public private(set) var requestedPause = false

    public init() {}

    /// Used for both initial attachment and recovery. A baseline can only arm, never fire.
    public mutating func baseline(_ sample: Sample) {
        self.sample = sample
        triggerHeld = false
        requestedPause = false
        isArmed = sample.buttons.isEmpty
            && sample.rightTrigger <= Self.triggerRelease
            && hypot(sample.leftStick.x, sample.leftStick.z) <= Self.moveDeadzone
            && hypot(sample.rightStick.x, sample.rightStick.z) <= Self.aimDeadzone
    }

    public mutating func update(_ change: Change) -> MacStageGamepadInput {
        let previous = sample.buttons
        switch change {
        case let .button(button, pressed):
            if pressed { sample.buttons.insert(button) } else { sample.buttons.remove(button) }
        case let .leftStick(value): sample.leftStick = value
        case let .rightStick(value): sample.rightStick = value
        case let .rightTrigger(value): sample.rightTrigger = value
        }

        var input = MacStageGamepadInput()
        guard isArmed else {
            baseline(sample)
            return input
        }
        requestedPause = !previous.contains(.menu) && sample.buttons.contains(.menu)
        if requestedPause { return input }

        if sample.rightTrigger > Self.triggerEngage {
            triggerHeld = true
        } else if sample.rightTrigger <= Self.triggerRelease {
            triggerHeld = false
        }
        input.scrub = sample.buttons.contains(.a) || triggerHeld
        let stick = Self.stickVector(sample.leftStick, deadzone: Self.moveDeadzone)
        let dx = Double((sample.buttons.contains(.right) ? 1 : 0) - (sample.buttons.contains(.left) ? 1 : 0))
        let dz = Double((sample.buttons.contains(.down) ? 1 : 0) - (sample.buttons.contains(.up) ? 1 : 0))
        let x = stick.x + dx
        let z = stick.z + dz
        let scale = max(1, hypot(x, z))
        input.move = Vec2(x: x / scale, z: z / scale)

        input.floss = previous.isDisjoint(with: Self.flossButtons) && !sample.buttons.isDisjoint(with: Self.flossButtons)
        input.surge = previous.isDisjoint(with: Self.surgeButtons) && !sample.buttons.isDisjoint(with: Self.surgeButtons)
        input.scan = !previous.contains(.b) && sample.buttons.contains(.b)
        if input.floss {
            let aim = Self.stickVector(sample.rightStick, deadzone: Self.aimDeadzone)
            if aim != .zero { input.flossDirection = aim }
        }
        return input
    }

    private static func stickVector(_ raw: Vec2, deadzone: Double) -> Vec2 {
        let magnitude = hypot(raw.x, raw.z)
        guard magnitude.isFinite, magnitude > deadzone else { return .zero }
        let factor = min(1, (magnitude - deadzone) / (1 - deadzone)) / magnitude
        return Vec2(x: raw.x * factor, z: -raw.z * factor)
    }
}
#endif
