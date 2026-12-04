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
