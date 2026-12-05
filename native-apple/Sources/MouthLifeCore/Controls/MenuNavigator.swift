import Foundation

// The native menu navigator's pure core (DESIGN §2.13, slice 2.8b, K9; spike: docs/controls-2.8b-spike.md).
//
// A controller drives the Controls screen and the pause card with a cursor that the navigator owns,
// not with `@FocusState` (S1: SwiftUI cannot focus or press a button from code with Keyboard
// Navigation off). This file holds everything that can be tested without a controller:
//  - `MenuPadReader` turns controller samples into menu commands with the fixed menu map (never the
//    remap table), the stick hysteresis and button priority of the web's `readMenuGamepad`, repeat
//    after 0.4 s and then every 0.12 s on an injected clock, and a fresh press after entry;
//  - `MenuCursor` holds the screen's ordered ids and wraps from last to first;
//  - `MenuNavigator` routes each command: up and down move the cursor, left/right, increment/
//    decrement and activate go to the control under the cursor, and back, menu and the bumpers go
//    to the screen.
// The shared vectors are tests/fixtures/controlBindings.json, menuNav (the web reads the same
// samples through `readMenuGamepad`).

/// A menu command. The pad map is fixed: D-pad or left stick move, the bottom face button
/// activates, the right face button goes back, the bumpers switch section, Menu is Menu.
public enum MenuCommand: String, Sendable, CaseIterable {
    case up, down, activate, back, left, right, increment, decrement, prevSection, nextSection, menu
}

/// One controller reading for menus: what is held now (levels, not presses). `stickZ` is positive
/// downwards, as on the web.
public struct MenuPadSample: Equatable, Sendable {
    public var connected = true
    public var a = false
    public var b = false
    public var lb = false
    public var rb = false
    public var menu = false
    public var up = false
    public var down = false
    public var left = false
    public var right = false
    public var stickX = 0.0
    public var stickZ = 0.0

    public init(connected: Bool = true, a: Bool = false, b: Bool = false, lb: Bool = false, rb: Bool = false, menu: Bool = false,
                up: Bool = false, down: Bool = false, left: Bool = false, right: Bool = false,
                stickX: Double = 0, stickZ: Double = 0) {
        self.connected = connected
        self.a = a; self.b = b; self.lb = lb; self.rb = rb; self.menu = menu
        self.up = up; self.down = down; self.left = left; self.right = right
        self.stickX = stickX; self.stickZ = stickZ
    }

    public static let neutral = MenuPadSample()

    /// The menu sample from the controller's 16 values in standard order (`PadButtons.Element`), as
    /// the single pad owner already reads them, and the left stick (`stickY` positive up, as
    /// `GCControllerDirectionPad` gives it). Only the fixed menu buttons count: A, B, LB, RB, Menu and
    /// the D-pad, each held at 0.5 or more. Missing values are released.
    public init(padValues values: [Double], stickX: Double, stickY: Double, connected: Bool = true) {
        func held(_ element: PadButtons.Element) -> Bool {
            let i = element.rawValue
            return i < values.count && values[i] >= 0.5
        }
        self.init(connected: connected, a: held(.buttonA), b: held(.buttonB), lb: held(.leftShoulder), rb: held(.rightShoulder),
                  menu: held(.buttonMenu), up: held(.dpadUp), down: held(.dpadDown), left: held(.dpadLeft), right: held(.dpadRight),
                  stickX: stickX, stickZ: -stickY)
    }
}

/// Controller samples to menu commands, one command at most per sample.
public struct MenuPadReader: Equatable, Sendable {
    /// A held direction repeats after this long, then every `repeatInterval` (seconds).
    public static let repeatDelay = 0.4
    public static let repeatInterval = 0.12
    /// The stick engages at this magnitude and lets go below `stickRelease` (the web's values).
    public static let stickEngage = 0.65
    public static let stickRelease = 0.30
    private static let epsilon = 1e-9

    enum Button: CaseIterable { case a, b, lb, rb, menu }

    /// Whether this menu switches sections with the bumpers (the Controls screen does).
    public var sections: Bool
    private var held: Set<Button> = []
    /// Buttons held at entry: they count only after they are let go.
    private var waiting: Set<Button> = []
    private var directionHeld = false
    /// A direction held at entry: nothing moves until the stick and D-pad are back at rest.
    private var directionWaiting = false
    private var repeating: MenuCommand?
    private var nextRepeatAt = 0.0
    private var wasConnected = false

    public init(sections: Bool = true) { self.sections = sections }

    private static func buttons(_ s: MenuPadSample) -> Set<Button> {
        var out: Set<Button> = []
        if s.a { out.insert(.a) }
        if s.b { out.insert(.b) }
        if s.lb { out.insert(.lb) }
        if s.rb { out.insert(.rb) }
        if s.menu { out.insert(.menu) }
        return out
    }

    /// Entry (a menu took the controller, or the controller reconnected): whatever is held now does
    /// nothing until it is let go and pressed again (§5.6).
    public mutating func arm(_ sample: MenuPadSample) {
        held = Self.buttons(sample)
        waiting = held
        let magnitude = hypot(sample.stickX, sample.stickZ)
        directionHeld = sample.up || sample.down || sample.left || sample.right || magnitude > Self.stickRelease
        directionWaiting = directionHeld
        repeating = nil
        wasConnected = sample.connected
    }

    /// The command for this sample at `now` (seconds on any steady clock), or nil.
    public mutating func read(_ sample: MenuPadSample, now: Double) -> MenuCommand? {
        guard sample.connected else {
            wasConnected = false
            held = []
            waiting = []
            directionHeld = false
            repeating = nil
            return nil
        }
        if !wasConnected {
            arm(sample)
            return nil
        }

        let nowHeld = Self.buttons(sample)
        waiting.formIntersection(nowHeld)
        let pressed = nowHeld.subtracting(held).subtracting(waiting)
        held = nowHeld

        let dpad = [sample.up, sample.down, sample.left, sample.right].filter { $0 }.count
        let magnitude = hypot(sample.stickX, sample.stickZ)
        let stickHeld = directionHeld ? magnitude > Self.stickRelease : magnitude >= Self.stickEngage
        directionHeld = dpad > 0 || stickHeld
        if !directionHeld { directionWaiting = false }

        if pressed.contains(.b) { return stop(.back) }
        if pressed.contains(.menu) { return stop(.menu) }
        if sections {
            let lb = pressed.contains(.lb), rb = pressed.contains(.rb)
            if lb != rb { return stop(lb ? .prevSection : .nextSection) }
            if lb { return stop(nil) }
        }

        guard directionHeld else {
            repeating = nil
            return pressed.contains(.a) ? .activate : nil
        }
        // A held direction (even a blocked one) holds back the face button, as on the web.
        if directionWaiting { return nil }
        let direction: MenuCommand?
        if dpad > 0 {
            direction = dpad == 1 ? (sample.up ? .up : sample.down ? .down : sample.left ? .left : .right) : nil
        } else {
            let horizontal = abs(sample.stickX) >= abs(sample.stickZ)
            direction = horizontal ? (sample.stickX < 0 ? .left : .right) : (sample.stickZ < 0 ? .up : .down)
        }
        // Opposed or diagonal D-pad: nothing, and the repeat timeline waits.
        guard let direction else { return nil }
        if direction != repeating {
            repeating = direction
            nextRepeatAt = now + Self.repeatDelay
            return direction
        }
        if now + Self.epsilon >= nextRepeatAt {
            nextRepeatAt += Self.repeatInterval
            if nextRepeatAt <= now + Self.epsilon { nextRepeatAt = now + Self.repeatInterval }
            return direction
        }
        return nil
    }

    /// A button command also ends any repeat, so the held direction needs a fresh press.
    private mutating func stop(_ command: MenuCommand?) -> MenuCommand? {
        if directionHeld { directionWaiting = true }
        repeating = nil
        return command
    }
}

/// The screen's ordered ids and the one under the cursor. Lists wrap from last to first (XAG 112).
public struct MenuCursor: Equatable, Sendable {
    public private(set) var ids: [String]
    public private(set) var current: String?

    public init(ids: [String] = [], current: String? = nil) {
        self.ids = ids
        self.current = current.flatMap { ids.contains($0) ? $0 : nil } ?? ids.first
    }

    /// New ids (the screen changed). The cursor stays where it was when that id is still there;
    /// else it goes to `prefer`; else to the id now at its old place; else to the first.
    public mutating func setIds(_ next: [String], prefer: String? = nil) {
        let oldIndex = current.flatMap { ids.firstIndex(of: $0) }
        ids = next
        if let current, next.contains(current) { return }
        if let prefer, next.contains(prefer) {
            current = prefer
        } else if let oldIndex, !next.isEmpty {
            current = next[min(oldIndex, next.count - 1)]
        } else {
            current = next.first
        }
    }

    /// Puts the cursor on an id the screen shows (a pointer or a returning dialog chose it).
    public mutating func focus(_ id: String) {
        if ids.contains(id) { current = id }
    }

    /// Moves by `delta` places, wrapping.
    public mutating func move(_ delta: Int) {
        guard !ids.isEmpty else { current = nil; return }
        let index = current.flatMap { ids.firstIndex(of: $0) } ?? (delta > 0 ? -1 : 0)
        let n = ids.count
        current = ids[((index + delta) % n + n) % n]
    }
}

/// What a command does on the screen.
public enum MenuNavEffect: Equatable, Sendable {
    case none
    /// The cursor moved to this id.
    case moved(String)
    /// Run this registered action of the control under the cursor.
    case control(String, MenuCommand)
    /// Back, Menu or a bumper: the screen decides (close a dialog, close the screen, switch input).
    case screen(MenuCommand)
}

/// The reader and the cursor together.
public struct MenuNavigator: Equatable, Sendable {
    public var reader: MenuPadReader
    public var cursor: MenuCursor

    public init(ids: [String] = [], sections: Bool = true) {
        reader = MenuPadReader(sections: sections)
        cursor = MenuCursor(ids: ids)
    }

    /// Entry: the screen's ids, and every held button needs a fresh press.
    public mutating func enter(ids: [String], focus: String? = nil, sample: MenuPadSample) {
        cursor = MenuCursor(ids: ids, current: focus)
        reader.arm(sample)
    }

    /// Reads one sample and performs its command.
    public mutating func step(_ sample: MenuPadSample, now: Double, supports: (String, MenuCommand) -> Bool) -> MenuNavEffect {
        guard let command = reader.read(sample, now: now) else { return .none }
        return perform(command, supports: supports)
    }

    /// Performs a command. `supports(id, command)` says which actions a control registered.
    public mutating func perform(_ command: MenuCommand, supports: (String, MenuCommand) -> Bool) -> MenuNavEffect {
        switch command {
        case .up, .down:
            cursor.move(command == .up ? -1 : 1)
            return cursor.current.map(MenuNavEffect.moved) ?? .none
        case .back, .menu, .prevSection, .nextSection:
            return .screen(command)
        case .activate, .left, .right, .increment, .decrement:
            guard let id = cursor.current else { return .none }
            // Left and right fall back to decrement and increment, and the other way round.
            let fallback: MenuCommand? = switch command {
            case .left: .decrement
            case .right: .increment
            case .decrement: .left
            case .increment: .right
            default: nil
            }
            if supports(id, command) { return .control(id, command) }
            if let fallback, supports(id, fallback) { return .control(id, fallback) }
            return .none
        }
    }
}
