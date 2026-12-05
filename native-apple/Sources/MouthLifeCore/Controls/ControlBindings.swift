import Foundation

/// A key by its physical position: its USB HID keyboard usage (decimal), the same number on every
/// layout and input source. The Mac reads it from `NSEvent.keyCode` (`init(macKeyCode:)`), the web
/// from `KeyboardEvent.code` (twin: `src/engine/controls/controlBindings.ts`), and `GCKeyCode`'s raw
/// value already is one. Stored and compared as the token `k:<usage>`.
public struct HID: RawRepresentable, Hashable, Sendable {
    public let rawValue: Int
    public init(rawValue: Int) { self.rawValue = rawValue }

    /// The key at a Mac virtual key code (Carbon's `kVK_…`), whatever character it types.
    public init?(macKeyCode: UInt16) {
        guard let row = ControlBindings.rowByMacKeyCode[macKeyCode] else { return nil }
        self = row.hid
    }

    /// The key a web `KeyboardEvent.code` names.
    public init?(code: String) {
        guard let row = ControlBindings.rowByCode[code] else { return nil }
        self = row.hid
    }

    public var macKeyCode: UInt16? { ControlBindings.rowByHID[self]?.macKeyCode }
    public var code: String? { ControlBindings.rowByHID[self]?.code }
    public var token: String { "k:\(rawValue)" }
}

/// What a control does in a stage. Names match the web and the shared fixture.
public enum ControlAction: String, CaseIterable, Sendable {
    case moveUp, moveDown, moveLeft, moveRight
    case scrub, floss, surge, scan
    case pause
    /// Opens the pause card at its Controls section (2.8).
    case controlsOverlay
    /// Flips Scrub between its mode and auto (2.6).
    case toggleAutoScrub
    /// The web's global Mute and Full screen (never offered on native).
    case mute, fullscreen

    /// Stage actions count only while the playfield owns input; global ones work on every screen.
    public var scope: ControlScope { self == .mute || self == .fullscreen ? .global : .stage }
}

public enum ControlScope: String, Sendable { case stage, global }

/// The physical key table, shared row for row with the web and pinned by
/// `tests/fixtures/controlBindings.json` (`bindings.keys`).
public enum ControlBindings {
    public struct KeyRow: Sendable {
        public let name: String
        public let hid: HID
        public let code: String
        public let macKeyCode: UInt16
    }

    private static func row(_ name: String, _ hid: Int, _ code: String, _ macKeyCode: UInt16) -> KeyRow {
        KeyRow(name: name, hid: HID(rawValue: hid), code: code, macKeyCode: macKeyCode)
    }

    public static let keyRows: [KeyRow] = [
        row("A", 4, "KeyA", 0x00), row("B", 5, "KeyB", 0x0B), row("C", 6, "KeyC", 0x08),
        row("D", 7, "KeyD", 0x02), row("E", 8, "KeyE", 0x0E), row("F", 9, "KeyF", 0x03),
        row("G", 10, "KeyG", 0x05), row("H", 11, "KeyH", 0x04), row("I", 12, "KeyI", 0x22),
        row("J", 13, "KeyJ", 0x26), row("K", 14, "KeyK", 0x28), row("L", 15, "KeyL", 0x25),
        row("M", 16, "KeyM", 0x2E), row("N", 17, "KeyN", 0x2D), row("O", 18, "KeyO", 0x1F),
        row("P", 19, "KeyP", 0x23), row("Q", 20, "KeyQ", 0x0C), row("R", 21, "KeyR", 0x0F),
        row("S", 22, "KeyS", 0x01), row("T", 23, "KeyT", 0x11), row("U", 24, "KeyU", 0x20),
        row("V", 25, "KeyV", 0x09), row("W", 26, "KeyW", 0x0D), row("X", 27, "KeyX", 0x07),
        row("Y", 28, "KeyY", 0x10), row("Z", 29, "KeyZ", 0x06), row("1", 30, "Digit1", 0x12),
        row("2", 31, "Digit2", 0x13), row("3", 32, "Digit3", 0x14), row("4", 33, "Digit4", 0x15),
        row("5", 34, "Digit5", 0x17), row("6", 35, "Digit6", 0x16), row("7", 36, "Digit7", 0x1A),
        row("8", 37, "Digit8", 0x1C), row("9", 38, "Digit9", 0x19), row("0", 39, "Digit0", 0x1D),
        row("Enter", 40, "Enter", 0x24), row("Esc", 41, "Escape", 0x35), row("Backspace", 42, "Backspace", 0x33),
        row("Tab", 43, "Tab", 0x30), row("Space", 44, "Space", 0x31), row("-", 45, "Minus", 0x1B),
        row("=", 46, "Equal", 0x18), row("[", 47, "BracketLeft", 0x21), row("]", 48, "BracketRight", 0x1E),
        row("\\", 49, "Backslash", 0x2A), row(";", 51, "Semicolon", 0x29), row("'", 52, "Quote", 0x27),
        row("`", 53, "Backquote", 0x32), row(",", 54, "Comma", 0x2B), row(".", 55, "Period", 0x2F),
        row("/", 56, "Slash", 0x2C), row("CapsLock", 57, "CapsLock", 0x39), row("F1", 58, "F1", 0x7A),
        row("F2", 59, "F2", 0x78), row("F3", 60, "F3", 0x63), row("F4", 61, "F4", 0x76),
        row("F5", 62, "F5", 0x60), row("F6", 63, "F6", 0x61), row("F7", 64, "F7", 0x62),
        row("F8", 65, "F8", 0x64), row("F9", 66, "F9", 0x65), row("F10", 67, "F10", 0x6D),
        row("F11", 68, "F11", 0x67), row("F12", 69, "F12", 0x6F), row("Insert", 73, "Insert", 0x72),
        row("Home", 74, "Home", 0x73), row("PageUp", 75, "PageUp", 0x74), row("Delete", 76, "Delete", 0x75),
        row("End", 77, "End", 0x77), row("PageDown", 78, "PageDown", 0x79), row("Right", 79, "ArrowRight", 0x7C),
        row("Left", 80, "ArrowLeft", 0x7B), row("Down", 81, "ArrowDown", 0x7D), row("Up", 82, "ArrowUp", 0x7E),
        row("NumLock", 83, "NumLock", 0x47), row("Num/", 84, "NumpadDivide", 0x4B), row("Num*", 85, "NumpadMultiply", 0x43),
        row("Num-", 86, "NumpadSubtract", 0x4E), row("Num+", 87, "NumpadAdd", 0x45), row("NumEnter", 88, "NumpadEnter", 0x4C),
        row("Num1", 89, "Numpad1", 0x53), row("Num2", 90, "Numpad2", 0x54), row("Num3", 91, "Numpad3", 0x55),
        row("Num4", 92, "Numpad4", 0x56), row("Num5", 93, "Numpad5", 0x57), row("Num6", 94, "Numpad6", 0x58),
        row("Num7", 95, "Numpad7", 0x59), row("Num8", 96, "Numpad8", 0x5B), row("Num9", 97, "Numpad9", 0x5C),
        row("Num0", 98, "Numpad0", 0x52), row("Num.", 99, "NumpadDecimal", 0x41), row("ISO§", 100, "IntlBackslash", 0x0A),
        row("Num=", 103, "NumpadEqual", 0x51), row("IntlRo", 135, "IntlRo", 0x5E), row("IntlYen", 137, "IntlYen", 0x5D),
        row("Lang1", 144, "Lang1", 0x68), row("Lang2", 145, "Lang2", 0x66), row("LCtrl", 224, "ControlLeft", 0x3B),
        row("LShift", 225, "ShiftLeft", 0x38), row("LAlt", 226, "AltLeft", 0x3A), row("LMeta", 227, "MetaLeft", 0x37),
        row("RCtrl", 228, "ControlRight", 0x3E), row("RShift", 229, "ShiftRight", 0x3C), row("RAlt", 230, "AltRight", 0x3D),
        row("RMeta", 231, "MetaRight", 0x36),
    ]

    static let rowByMacKeyCode: [UInt16: KeyRow] = Dictionary(uniqueKeysWithValues: keyRows.map { ($0.macKeyCode, $0) })
    static let rowByCode: [String: KeyRow] = Dictionary(uniqueKeysWithValues: keyRows.map { ($0.code, $0) })
    static let rowByHID: [HID: KeyRow] = Dictionary(uniqueKeysWithValues: keyRows.map { ($0.hid, $0) })

    /// The Mac's keyboard defaults as they are today, read by physical key: W A S D and the arrows
    /// move, Space scrubs, E Flosses, Q Surges, R Scans, Esc pauses. Any other key does nothing.
    /// (`bindings.legacyMac` in the fixture.)
    public static func legacyMacAction(hid: HID) -> ControlAction? {
        switch hid.rawValue {
        case 26, 82: .moveUp       // W, Up
        case 4, 80: .moveLeft      // A, Left
        case 22, 81: .moveDown     // S, Down
        case 7, 79: .moveRight     // D, Right
        case 44: .scrub            // Space
        case 8: .floss             // E
        case 20: .surge            // Q
        case 21: .scan             // R
        case 41: .pause            // Esc
        default: nil
        }
    }
}

extension ControlBindings {
    /// A modifier key going down or up, worked out from AppKit's `flagsChanged` (A27).
    public struct ModifierChange: Equatable, Sendable {
        public let hid: HID
        public let down: Bool
        public init(hid: HID, down: Bool) {
            self.hid = hid
            self.down = down
        }
    }

    /// Left Shift (key code 56) or Right Shift (60) from `flagsChanged`: the device bit for that side
    /// in the raw modifier flags (NX_DEVICELSHIFTKEYMASK 0x02, NX_DEVICERSHIFTKEYMASK 0x04) says it is
    /// down, so the other Shift being held does not hide a release. Other keys give nil.
    public static func macModifierChange(keyCode: UInt16, modifierFlags: UInt) -> ModifierChange? {
        switch keyCode {
        case 56: ModifierChange(hid: HID(rawValue: 225), down: modifierFlags & 0x02 != 0)
        case 60: ModifierChange(hid: HID(rawValue: 229), down: modifierFlags & 0x04 != 0)
        default: nil
        }
    }
}

// MARK: - Settings (mouthlife.controls.v1)

/// The stored scrub mode. Frozen values: `hold`, `toggle` and `auto`.
public enum ScrubMode: String, Sendable, CaseIterable {
    case hold, toggle, auto
}

/// This device's controls settings (twin: the settings half of src/engine/controls/controlBindings.ts),
/// pinned by tests/fixtures/controlBindings.json, settings. Kept beside the other comfort settings in
/// `UserDefaults.standard` (the web keeps the same JSON in localStorage); never in the save, a Sync
/// Code, `SaveStorageBackend` or the App Group. Frozen: the key, `v: 1`, the scrubMode values and HID
/// tokens (`k:225`). Ship 1 owns only `scrubMode` and Left Shift in `kbm.scrub`. Every write is
/// read-modify-write: fields this version does not know are kept as they were, and nothing is
/// written until the player changes a setting.
public struct ControlSettings: Equatable, Sendable {
    public static let storageKey = "mouthlife.controls.v1"

    public var scrubMode: ScrubMode = .hold
    /// "Scrub automatically while moving": scrubMode is auto.
    public var scrubWhileMoving: Bool { scrubMode == .auto }
    /// "Also scrub with Left Shift" (slice 1.5): `kbm.scrub` lists `k:225`.
    public var scrubWithLeftShift = false

    public init(scrubMode: ScrubMode = .hold, scrubWithLeftShift: Bool = false) {
        self.scrubMode = scrubMode
        self.scrubWithLeftShift = scrubWithLeftShift
    }

    private static let leftShiftToken = "k:225"
    /// Scrub's default keyboard slots (Space).
    private static let defaultKbmScrub = ["k:44"]

    /// The keyboard and mouse scrub mode a player who never chose one plays with (DESIGN-212 §2.2):
    /// hold under legacy, auto under v2.
    public static func defaultScrubMode(_ version: ControlModel.Version) -> ScrubMode { version == .v2 ? .auto : .hold }

    /// The keyboard and mouse scrub mode in force (DESIGN-212 §2.2; twin: `scrubModeInForce` in
    /// controlBindings.ts). A stored toggle or auto is kept (only a deliberate writer stores them). A
    /// stored hold counts only with `scrubModeChosen` the JSON boolean true, because every generic write
    /// also stores a repaired hold; anything else is the version's default. `object` is the stored
    /// version-1 object, or nil.
    public static func scrubModeInForce(_ object: [String: Any]?, version: ControlModel.Version = ControlModel.defaultsVersion) -> ScrubMode {
        let m = scrubMode(object?["scrubMode"])
        if m == .toggle || m == .auto { return m! }
        if m == .hold, isTrue(object?["scrubModeChosen"]) { return .hold }
        return defaultScrubMode(version)
    }

    /// The JSON boolean true (a number 1 or a string is not).
    static func isTrue(_ value: Any?) -> Bool {
        guard let n = value as? NSNumber, CFGetTypeID(n) == CFBooleanGetTypeID() else { return false }
        return n.boolValue
    }

    /// Turning auto off goes back to the saved mode when it is hold or toggle, else to hold.
    static func modeBeforeAuto(_ value: Any?) -> ScrubMode {
        let before = scrubMode(value)
        return before != nil && before != .auto ? before! : .hold
    }

    /// Reads a stored value (nil when the key is missing), repairing what is wrong in it. `scrubMode`
    /// is the keyboard and mouse mode in force for the defaults version (`scrubModeInForce`).
    public static func parse(_ raw: String?, version: ControlModel.Version = ControlModel.defaultsVersion) -> ControlSettings {
        let object = storedObject(raw)
        return ControlSettings(
            scrubMode: scrubModeInForce(object, version: version),
            scrubWithLeftShift: kbmScrub(object)?.contains { ($0 as? String) == leftShiftToken } ?? false
        )
    }

    /// The value to store after adding or removing Left Shift. Adding writes kbm.scrub =
    /// [k:44, k:225] (or adds k:225 to a list a later version wrote); removing takes k:225 out and
    /// drops kbm.scrub when what is left equals the default, and kbm when that leaves it empty.
    /// Everything else is kept; scrubMode is written too (repaired to hold if bad).
    public static func withScrubWithLeftShift(_ raw: String?, _ on: Bool) -> String {
        var object = storedObject(raw) ?? ["v": 1]
        object["scrubMode"] = (scrubMode(object["scrubMode"]) ?? .hold).rawValue
        let current = kbmScrub(object)
        if on {
            var kbm = object["kbm"] as? [String: Any] ?? [:]
            var list = current ?? defaultKbmScrub
            if !list.contains(where: { ($0 as? String) == leftShiftToken }) { list.append(leftShiftToken) }
            kbm["scrub"] = list
            object["kbm"] = kbm
        } else if let current, var kbm = object["kbm"] as? [String: Any] {
            let list = current.filter { ($0 as? String) != leftShiftToken }
            if list.count == defaultKbmScrub.count, zip(list, defaultKbmScrub).allSatisfy({ ($0 as? String) == $1 }) {
                kbm.removeValue(forKey: "scrub")
            } else {
                kbm["scrub"] = list
            }
            if kbm.isEmpty { object.removeValue(forKey: "kbm") } else { object["kbm"] = kbm }
        }
        return serialized(object)
    }

    /// kbm.scrub when it is a list (its entries are kept as they are), else nil.
    private static func kbmScrub(_ object: [String: Any]?) -> [Any]? {
        (object?["kbm"] as? [String: Any])?["scrub"] as? [Any]
    }

    static func serializedShared(_ object: [String: Any]) -> String { serialized(object) }

    private static func serialized(_ object: [String: Any]) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys, .withoutEscapingSlashes]),
              let text = String(data: data, encoding: .utf8) else { return #"{"v":1}"# }
        return text
    }

    /// The value to store after turning auto-scrub on or off (the keyboard and mouse mode: Settings'
    /// row and the Mac pause card). Turning it off goes back to the stored `scrubModeBeforeAuto` when it
    /// is hold or toggle, else to hold. The current mode is the one in force for `version`, and the
    /// choice is marked with `scrubModeChosen: true` (DESIGN-212 §2.2, rule 1).
    public static func withScrubWhileMoving(_ raw: String?, _ on: Bool, version: ControlModel.Version = ControlModel.defaultsVersion) -> String {
        var object = storedObject(raw) ?? ["v": 1]
        let current = scrubModeInForce(object, version: version)
        let next: ScrubMode
        if on {
            next = .auto
        } else if current != .auto {
            next = current
        } else {
            next = modeBeforeAuto(object["scrubModeBeforeAuto"])
        }
        object["scrubMode"] = next.rawValue
        object["scrubModeChosen"] = true
        return serialized(object)
    }

    /// The value to store after the toggleAutoScrub action (pad RB after 2.12; §2.7), by
    /// read-modify-write, for the class of the token pressed (DESIGN-212 §2.2a): `.kbm` (a key or mouse
    /// button bound to it) toggles `scrubMode`, `.pad` toggles the controller's `padScrubMode`. From
    /// auto, back to the saved mode before auto (hold when it is missing or not hold or toggle, which is
    /// then kept as it was); otherwise the mode in force is saved there and the mode becomes auto. The
    /// keyboard write is marked with `scrubModeChosen: true`; the controller's needs no mark. Everything
    /// else is kept. Twin: `withToggledAutoScrub` in controlBindings.ts.
    public static func withToggledAutoScrub(_ raw: String?, version: ControlModel.Version = ControlModel.defaultsVersion,
                                            cls: BindingClass = .kbm) -> String {
        var object = storedObject(raw) ?? ["v": 1]
        if cls == .pad {
            object["scrubMode"] = (scrubMode(object["scrubMode"]) ?? .hold).rawValue
            let current = ControlModel.padScrubModeInForce(object)
            if current == .auto {
                object["padScrubMode"] = modeBeforeAuto(object["padScrubModeBeforeAuto"]).rawValue
            } else {
                object["padScrubModeBeforeAuto"] = current.rawValue
                object["padScrubMode"] = ScrubMode.auto.rawValue
            }
            return serialized(object)
        }
        let current = scrubModeInForce(object, version: version)
        if current == .auto {
            object["scrubMode"] = modeBeforeAuto(object["scrubModeBeforeAuto"]).rawValue
        } else {
            object["scrubModeBeforeAuto"] = current.rawValue
            object["scrubMode"] = ScrubMode.auto.rawValue
        }
        object["scrubModeChosen"] = true
        return serialized(object)
    }

    static func scrubMode(_ value: Any?) -> ScrubMode? {
        (value as? String).flatMap(ScrubMode.init(rawValue:))
    }

    /// The stored object when it is a version-1 object, or nil (missing, not JSON, not an object,
    /// another version).
    static func storedObjectShared(_ raw: String?) -> [String: Any]? { storedObject(raw) }

    private static func storedObject(_ raw: String?) -> [String: Any]? {
        guard let raw, !raw.isEmpty,
              let parsed = try? JSONSerialization.jsonObject(with: Data(raw.utf8), options: [.fragmentsAllowed]),
              let object = parsed as? [String: Any],
              let v = object["v"] as? NSNumber,
              CFGetTypeID(v) != CFBooleanGetTypeID(),
              v.doubleValue == 1 else { return nil }
        return object
    }
}

/// This device's controls settings in `UserDefaults.standard` (the Mac's stage reads and writes them;
/// iPhone and iPad neither read nor write the key until their keyboard and controller slices, 3.3 and
/// 3.4). Reading never writes.
public struct ControlSettingsStore {
    public let defaults: UserDefaults
    /// The launch `layoutNoticeSeen` (`ControlsLaunchNotice`): every write that has none yet stores it
    /// when it is not 0, so a fresh install under the new defaults never reads as an upgrade (A33).
    public let launchNoticeSeen: Int

    public init(defaults: UserDefaults = .standard, launchNoticeSeen: Int? = nil) {
        self.defaults = defaults
        self.launchNoticeSeen = launchNoticeSeen ?? ControlsLaunchNotice.shared.value
    }

    /// The keyboard and mouse settings in force under the defaults version.
    public func read() -> ControlSettings {
        ControlSettings.parse(raw())
    }

    /// The stored value as it is (nil when the key is missing), for the full model
    /// (`ControlModel.parse`) and the stage's live table (`StageControls`).
    public func raw() -> String? {
        defaults.string(forKey: ControlSettings.storageKey)
    }

    /// Stores a value already built by read-modify-write (`ControlSettings.withChanges`, the
    /// toggleAutoScrub action).
    public func write(_ raw: String) {
        defaults.set(ControlSettings.withLaunchNoticeSeen(raw, launchNoticeSeen), forKey: ControlSettings.storageKey)
    }

    /// Stores the player's choice by read-modify-write and returns what is now in effect.
    @discardableResult
    public func setScrubWhileMoving(_ on: Bool) -> ControlSettings {
        let next = ControlSettings.withScrubWhileMoving(defaults.string(forKey: ControlSettings.storageKey), on)
        write(next)
        return ControlSettings.parse(next)
    }

    /// Adds or removes Left Shift by read-modify-write and returns what is now in effect.
    @discardableResult
    public func setScrubWithLeftShift(_ on: Bool) -> ControlSettings {
        let next = ControlSettings.withScrubWithLeftShift(defaults.string(forKey: ControlSettings.storageKey), on)
        write(next)
        return ControlSettings.parse(next)
    }

    /// OK or "Change controls" on the layout notice: stored as seen for this defaults version (no write
    /// under legacy defaults, which have no notice).
    public func markLayoutNoticeSeen(version: ControlModel.Version) {
        let seen = ControlModel.layoutNoticeVersion(version)
        guard seen > 0 else { return }
        var changes = ControlChanges()
        changes.layoutNoticeSeen = seen
        write(ControlSettings.withChanges(raw(), changes))
    }
}
