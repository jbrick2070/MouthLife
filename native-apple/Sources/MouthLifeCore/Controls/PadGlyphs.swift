import Foundation

/// A controller family for button names (DESIGN §2.9, K10).
public enum PadFamily: String, Sendable, CaseIterable { case xbox, playstation, nintendo, generic }

/// One button's names: printed in legends, hints and toasts; read by screen readers; drawn.
public struct PadGlyph: Equatable, Sendable {
    public let label: String
    public let spoken: String
    public let symbol: String
}

/// Controller button names by family (twin: src/engine/controls/padGlyphs.ts), pinned by
/// tests/fixtures/controlBindings.json, glyphs.
///
/// One positional table, family × standard index 0–15. Tokens stay `p:<i>`: only the label changes,
/// and bindings never move with the family. PlayStation shapes and the generic face buttons have
/// spoken names and never rely on colour; the generic face buttons are drawn as a four-dot diamond
/// with one dot filled (`symbol`), never a letter. Natively the connected pad's own element symbols
/// and names come first (2.5); this table is the fallback and gives the words.
public enum PadGlyphTable {
    private static func rows(_ entries: [(String, String, String?)]) -> [PadGlyph] {
        let dpad = [("D-pad up", "↑"), ("D-pad down", "↓"), ("D-pad left", "←"), ("D-pad right", "→")]
        return entries.map { PadGlyph(label: $0.0, spoken: $0.1, symbol: $0.2 ?? $0.0) }
            + dpad.map { PadGlyph(label: $0.0, spoken: $0.0, symbol: $0.1) }
    }

    public static let table: [PadFamily: [PadGlyph]] = [
        .xbox: rows([
            ("A", "A", nil), ("B", "B", nil), ("X", "X", nil), ("Y", "Y", nil), ("LB", "Left bumper", nil), ("RB", "Right bumper", nil),
            ("LT", "Left trigger", nil), ("RT", "Right trigger", nil), ("View", "View", nil), ("Menu", "Menu", nil),
            ("LS", "Left stick press", nil), ("RS", "Right stick press", nil),
        ]),
        .playstation: rows([
            ("✕", "Cross", nil), ("○", "Circle", nil), ("□", "Square", nil), ("△", "Triangle", nil), ("L1", "L1", nil), ("R1", "R1", nil),
            ("L2", "L2", nil), ("R2", "R2", nil), ("Create", "Create", nil), ("Options", "Options", nil), ("L3", "L3", nil), ("R3", "R3", nil),
        ]),
        .nintendo: rows([
            ("B", "B", nil), ("A", "A", nil), ("Y", "Y", nil), ("X", "X", nil), ("L", "L", nil), ("R", "R", nil), ("ZL", "ZL", nil), ("ZR", "ZR", nil),
            ("−", "Minus", nil), ("+", "Plus", nil), ("LS", "Left stick press", nil), ("RS", "Right stick press", nil),
        ]),
        .generic: rows([
            ("bottom face button", "bottom face button", "diamond.bottom"),
            ("right face button", "right face button", "diamond.right"),
            ("left face button", "left face button", "diamond.left"),
            ("top face button", "top face button", "diamond.top"),
            ("L1", "L1", nil), ("R1", "R1", nil), ("L2", "L2", nil), ("R2", "R2", nil),
            ("left menu button", "left menu button", nil), ("right menu button", "right menu button", nil), ("L3", "L3", nil), ("R3", "R3", nil),
        ]),
    ]

    /// The glyph for a standard index 0–15, or nil.
    public static func glyph(_ family: PadFamily, _ index: Int) -> PadGlyph? {
        guard let rows = table[family], rows.indices.contains(index) else { return nil }
        return rows[index]
    }

    /// The glyph for a `p:<i>` token, or nil.
    public static func glyph(_ family: PadFamily, token: String) -> PadGlyph? {
        guard token.hasPrefix("p:"), let i = Int(token.dropFirst(2)) else { return nil }
        return glyph(family, i)
    }

    /// The family from a web `Gamepad.id` (twinned for the fixture; the native app reads
    /// `productCategory`). Only standard-mapping pads are detected; others are generic.
    public static func family(gamepadID id: String, mapping: String = "standard") -> PadFamily {
        guard mapping == "standard" else { return .generic }
        let s = id.lowercased()
        func has(_ words: [String]) -> Bool { words.contains { s.contains($0) } }
        if has(["054c", "dualsense", "dualshock", "playstation", "ps4", "ps5"]) { return .playstation }
        if has(["057e", "switch", "joy-con", "pro controller"]) { return .nintendo }
        if has(["045e", "xbox", "xinput"]) { return .xbox }
        return .generic
    }

    /// The family from `GCController.productCategory`.
    public static func family(productCategory category: String) -> PadFamily {
        if category == "DualSense" || category == "DualShock 4" { return .playstation }
        if category == "Xbox One" { return .xbox }
        let s = category.lowercased()
        if s.contains("switch") || s.contains("joy-con") { return .nintendo }
        return .generic
    }

    public enum Host: String, Sendable { case windows, electron, android, apple, other }

    /// The family legends use: the manual choice, else the connected controller's, else the last one
    /// seen this session, else xbox on Windows, Electron and Android and generic elsewhere.
    public static func resolve(choice: PadGlyphs, detected: PadFamily?, lastSeen: PadFamily?, host: Host) -> PadFamily {
        if choice != .auto, let manual = PadFamily(rawValue: choice.rawValue) { return manual }
        if let detected { return detected }
        if let lastSeen { return lastSeen }
        return host == .windows || host == .electron || host == .android ? .xbox : .generic
    }
}
