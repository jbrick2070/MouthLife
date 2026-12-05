import Foundation

/// Which view of the Apple controller the stage reads (slice 2.9, F9; DESIGN §2.11). Pure: the app's
/// adapter (`MacStageGamepad`) asks it on every route change.
///
/// - With no controller overrides in the controls settings, the **mapped** profile
///   (`GCExtendedGamepad`, today's path), so a remap made in System Settings is honoured.
/// - Once the player has any controller override, the **unmapped** view (`controller.input.
///   unmapped`, `GCControllerLiveInput`, macOS 14 and iOS 17), so the system remap and the in-game
///   remap do not stack.
/// - A controller with no unmapped view (`input.unmapped` is nil, as on some older pads) stays mapped.
///
/// The Controller section's note ("Your controller settings in System Settings are not used …")
/// shows only while the unmapped view is in use.
public enum PadInputSource: String, Sendable, Equatable {
    case mapped, unmapped

    public static func choose(padOverrides: Bool, unmappedAvailable: Bool) -> PadInputSource {
        padOverrides && unmappedAvailable ? .unmapped : .mapped
    }

    /// The stored model has controller overrides (an action listed under `pad`; unknown actions are
    /// ignored for the table, so they are none). Remap writes drop overrides equal to the defaults.
    public static func hasPadOverrides(_ model: ControlModel) -> Bool {
        !model.pad.isEmpty
    }

    public static func choose(model: ControlModel, unmappedAvailable: Bool) -> PadInputSource {
        choose(padOverrides: hasPadOverrides(model), unmappedAvailable: unmappedAvailable)
    }

    /// The Controller section's note about System Settings shows (only while the unmapped view is read).
    public var showsSystemSettingsNote: Bool { self == .unmapped }
}

/// The live input's element names and one reading of it as a `PadSampler.Sample` (slice 2.9): the
/// unmapped view reports elements by name, and this maps them to the same 16 standard positions the
/// mapped profile gives (`PadButtons`), so both views feed one sampler, one resolver and one table.
/// The names are the GameController framework's own element names (`GCButtonElementName.a.rawValue`
/// is "Button A"; PadInputSourceTests checks them against the framework).
public enum PadLiveInput {
    /// Every button the stage reads, in standard order 0–11 (the D-pad's 12–15 come from its element).
    public static let buttonNames: [(name: String, element: PadButtons.Element)] = [
        ("Button A", .buttonA), ("Button B", .buttonB), ("Button X", .buttonX), ("Button Y", .buttonY),
        ("Left Shoulder", .leftShoulder), ("Right Shoulder", .rightShoulder),
        ("Left Trigger", .leftTrigger), ("Right Trigger", .rightTrigger),
        ("Button Options", .buttonOptions), ("Button Menu", .buttonMenu),
        ("Left Thumbstick Button", .leftThumbstickButton), ("Right Thumbstick Button", .rightThumbstickButton),
    ]
    public static let directionPadName = "Direction Pad"
    public static let leftStickName = "Left Thumbstick"
    public static let rightStickName = "Right Thumbstick"

    private static let byName: [String: PadButtons.Element] = Dictionary(uniqueKeysWithValues: buttonNames.map { ($0.name, $0.element) })

    /// The standard position for a live-input button name, or nil (Home, Share and the rest are not read).
    public static func element(named name: String) -> PadButtons.Element? { byName[name] }

    public struct Button: Equatable, Sendable {
        public var value: Double
        public var pressed: Bool
        public init(value: Double, pressed: Bool) {
            self.value = value
            self.pressed = pressed
        }
    }

    public struct Directions: Equatable, Sendable {
        public var up, down, left, right: Bool
        public init(up: Bool = false, down: Bool = false, left: Bool = false, right: Bool = false) {
            self.up = up
            self.down = down
            self.left = left
            self.right = right
        }
    }

    /// One reading of the live input: buttons by element name, the D-pad, the sticks (raw, +Y up).
    public struct Reading: Equatable, Sendable {
        public var buttons: [String: Button]
        public var dpad: Directions
        public var leftStick: Vec2
        public var rightStick: Vec2
        public init(buttons: [String: Button] = [:], dpad: Directions = .init(), leftStick: Vec2 = .zero, rightStick: Vec2 = .zero) {
            self.buttons = buttons
            self.dpad = dpad
            self.leftStick = leftStick
            self.rightStick = rightStick
        }
    }

    /// The same sample the mapped profile gives: LT and RT by value (the sampler's hysteresis reads
    /// them), every other button pressed or not, as the system decides; the D-pad at 12–15.
    public static func sample(_ reading: Reading) -> PadSampler.Sample {
        var s = PadSampler.Sample()
        for (name, button) in reading.buttons {
            guard let element = element(named: name) else { continue }
            s[element] = PadButtons.analogTriggers.contains(element.rawValue) ? button.value : (button.pressed ? 1 : 0)
        }
        s[.dpadUp] = reading.dpad.up ? 1 : 0
        s[.dpadDown] = reading.dpad.down ? 1 : 0
        s[.dpadLeft] = reading.dpad.left ? 1 : 0
        s[.dpadRight] = reading.dpad.right ? 1 : 0
        s.leftStick = reading.leftStick
        s.rightStick = reading.rightStick
        return s
    }
}
