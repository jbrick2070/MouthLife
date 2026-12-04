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
}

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
        row("A", 4, "KeyA", 0x00), row("C", 6, "KeyC", 0x08), row("D", 7, "KeyD", 0x02),
        row("E", 8, "KeyE", 0x0E), row("F", 9, "KeyF", 0x03), row("J", 13, "KeyJ", 0x26),
        row("K", 14, "KeyK", 0x28), row("L", 15, "KeyL", 0x25), row("M", 16, "KeyM", 0x2E),
        row("P", 19, "KeyP", 0x23), row("Q", 20, "KeyQ", 0x0C), row("R", 21, "KeyR", 0x0F),
        row("S", 22, "KeyS", 0x01), row("W", 26, "KeyW", 0x0D), row("X", 27, "KeyX", 0x07),
        row("Z", 29, "KeyZ", 0x06),
        row("Enter", 40, "Enter", 0x24), row("Esc", 41, "Escape", 0x35), row("Tab", 43, "Tab", 0x30),
        row("Space", 44, "Space", 0x31), row(";", 51, "Semicolon", 0x29), row("'", 52, "Quote", 0x27),
        row("`", 53, "Backquote", 0x32), row("CapsLock", 57, "CapsLock", 0x39),
        row("Right", 79, "ArrowRight", 0x7C), row("Left", 80, "ArrowLeft", 0x7B),
        row("Down", 81, "ArrowDown", 0x7D), row("Up", 82, "ArrowUp", 0x7E),
        row("ISO§", 100, "IntlBackslash", 0x0A),
        row("LCtrl", 224, "ControlLeft", 0x3B), row("LShift", 225, "ShiftLeft", 0x38),
        row("LAlt", 226, "AltLeft", 0x3A), row("LMeta", 227, "MetaLeft", 0x37),
        row("RCtrl", 228, "ControlRight", 0x3E), row("RShift", 229, "ShiftRight", 0x3C),
        row("RAlt", 230, "AltRight", 0x3D), row("RMeta", 231, "MetaRight", 0x36),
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

    /// The Mac's keyboard table in Ship 1: today's defaults, plus Left Shift scrubbing when the player
    /// added it ("Also scrub with Left Shift", never a default).
    public static func macAction(hid: HID, scrubWithLeftShift: Bool) -> ControlAction? {
        if hid.rawValue == 225 { return scrubWithLeftShift ? .scrub : nil }
        return legacyMacAction(hid: hid)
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

    /// Reads a stored value (nil when the key is missing), repairing what is wrong in it.
    public static func parse(_ raw: String?) -> ControlSettings {
        let object = storedObject(raw)
        return ControlSettings(
            scrubMode: scrubMode(object?["scrubMode"]) ?? .hold,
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

    private static func serialized(_ object: [String: Any]) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys, .withoutEscapingSlashes]),
              let text = String(data: data, encoding: .utf8) else { return #"{"v":1}"# }
        return text
    }

    /// The value to store after turning auto-scrub on or off. Turning it off goes back to the stored
    /// `scrubModeBeforeAuto` (written by later versions) when it is hold or toggle, else to hold.
    public static func withScrubWhileMoving(_ raw: String?, _ on: Bool) -> String {
        var object = storedObject(raw) ?? ["v": 1]
        let current = scrubMode(object["scrubMode"]) ?? .hold
        let next: ScrubMode
        if on {
            next = .auto
        } else if current != .auto {
            next = current
        } else if let before = scrubMode(object["scrubModeBeforeAuto"]), before != .auto {
            next = before
        } else {
            next = .hold
        }
        object["scrubMode"] = next.rawValue
        return serialized(object)
    }

    private static func scrubMode(_ value: Any?) -> ScrubMode? {
        (value as? String).flatMap(ScrubMode.init(rawValue:))
    }

    /// The stored object when it is a version-1 object, or nil (missing, not JSON, not an object,
    /// another version).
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

#if os(macOS)
/// The Mac's controls settings in `UserDefaults` (iPhone and iPad neither read nor write the key in
/// Ship 1). Reading never writes.
public struct ControlSettingsStore {
    public let defaults: UserDefaults

    public init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
    }

    public func read() -> ControlSettings {
        ControlSettings.parse(defaults.string(forKey: ControlSettings.storageKey))
    }

    /// Stores the player's choice by read-modify-write and returns what is now in effect.
    @discardableResult
    public func setScrubWhileMoving(_ on: Bool) -> ControlSettings {
        let next = ControlSettings.withScrubWhileMoving(defaults.string(forKey: ControlSettings.storageKey), on)
        defaults.set(next, forKey: ControlSettings.storageKey)
        return ControlSettings.parse(next)
    }

    /// Adds or removes Left Shift by read-modify-write and returns what is now in effect.
    @discardableResult
    public func setScrubWithLeftShift(_ on: Bool) -> ControlSettings {
        let next = ControlSettings.withScrubWithLeftShift(defaults.string(forKey: ControlSettings.storageKey), on)
        defaults.set(next, forKey: ControlSettings.storageKey)
        return ControlSettings.parse(next)
    }
}
#endif
