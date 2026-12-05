import Foundation

/// Legends and key labels (DESIGN §2.9, §2.10; twin: src/engine/controls/controlLegend.ts), pinned by
/// tests/fixtures/controlBindings.json, legend and labels.
///
/// Which slot a legend shows for an action, and the printed and spoken label of a token. Labels here
/// are English; the UI translates the special-key names and the spoken names through the catalogs.
/// Printable keys come from the platform's layout (2.3c, 2.5) or are learned; this holds the US
/// fallback and the learning rule.
public enum ControlLegend {
    public enum Scheme: String, Sendable { case pad, arrows, wasdMouse, wasd }

    /// A mouse button or drag within this long makes the legend show mouse slots first.
    public static let pointerWindowMs = 10_000.0

    public static func scheme(lastGameplayFromPad: Bool, lastMoveWasArrow: Bool, lastPointerMs: Double?, nowMs: Double) -> Scheme {
        if lastGameplayFromPad { return .pad }
        if lastMoveWasArrow { return .arrows }
        if let last = lastPointerMs, nowMs - last <= pointerWindowMs { return .wasdMouse }
        return .wasd
    }

    private static func tokens(_ hids: [Int]) -> Set<String> { Set(hids.map { "k:\($0)" }) }
    /// J K L ; ' U I O P H N M , . /
    public static let rightHand = tokens([13, 14, 15, 51, 52, 24, 12, 18, 19, 11, 17, 16, 54, 55, 56])
    /// Q E R T F G Z X C V 1–5
    public static let leftHand = tokens([20, 8, 21, 23, 9, 10, 29, 27, 6, 25, 30, 31, 32, 33, 34])

    /// The token a legend shows for an action: the first slot in the scheme's preferred cluster, else
    /// the first slot; nil when the action has none ("Not set").
    public static func slot(_ action: ControlAction, scheme: Scheme, table: BindingTable) -> String? {
        let slots = scheme == .pad ? table[.pad, action] : table[.kbm, action]
        let prefer: [(String) -> Bool]
        switch scheme {
        case .pad: prefer = []
        case .wasd: prefer = [{ rightHand.contains($0) }]
        case .wasdMouse: prefer = [{ $0.hasPrefix("m:") }, { leftHand.contains($0) }]
        case .arrows: prefer = [{ leftHand.contains($0) }]
        }
        for p in prefer { if let hit = slots.first(where: p) { return hit } }
        return slots.first
    }

    // MARK: Labels

    /// Special keys, from one table (translated by the UI). Arrows are symbols.
    public static let specialKeyLabels: [String: String] = [
        "k:44": "Space", "k:41": "Esc", "k:40": "Enter", "k:43": "Tab", "k:225": "Left Shift", "k:229": "Right Shift",
        "k:82": "↑", "k:81": "↓", "k:80": "←", "k:79": "→",
    ]
    public static let mouseLabels: [String: String] = [
        "m:0": "Left-click", "m:1": "Middle click", "m:2": "Right-click", "m:3": "Mouse 4", "m:4": "Mouse 5",
    ]
    /// Spoken names for accessibility labels (F18); otherwise the printed label is spoken.
    public static let spokenKeyNames: [String: String] = [
        "k:51": "Semicolon", "k:52": "Quote", "k:80": "Left Arrow", "k:79": "Right Arrow", "k:82": "Up Arrow", "k:81": "Down Arrow",
        "k:44": "Space", "k:41": "Escape",
    ]
    private static let usNames: [String: String] = Dictionary(uniqueKeysWithValues: ControlBindings.keyRows.map { ("k:\($0.hid.rawValue)", $0.name) })

    /// The US label of a keyboard or mouse token, or nil for a token this version does not know.
    public static func usKeyLabel(_ token: String) -> String? {
        specialKeyLabels[token] ?? mouseLabels[token] ?? usNames[token]
    }

    /// The printed label: a special key's or mouse button's name, else the label learned from the
    /// layout, else the US table.
    public static func keyLabel(_ token: String, learned: [String: String] = [:]) -> String? {
        specialKeyLabels[token] ?? mouseLabels[token] ?? learned[token] ?? usNames[token]
    }

    /// The spoken name for a token's accessibility label.
    public static func spokenKeyName(_ token: String, printed: String?) -> String? {
        spokenKeyNames[token] ?? printed
    }

    /// The label to learn from a key event (F17), or nil: only with Shift, Alt and AltGraph (Option)
    /// up, only a single printable character that is not Dead. Upper-cased only when that gives exactly
    /// one character that lower-cases back to the key (so "ß" and Turkish "ı" stay as they are).
    public static func learnKeyLabel(_ key: String, shift: Bool = false, alt: Bool = false, altGraph: Bool = false) -> String? {
        if shift || alt || altGraph || key == "Dead" { return nil }
        let scalars = key.unicodeScalars
        guard scalars.count == 1, let cp = scalars.first?.value else { return nil }
        if cp < 0x20 || (cp >= 0x7F && cp < 0xA0) || key.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return nil }
        let upper = key.uppercased()
        return upper.unicodeScalars.count == 1 && upper.lowercased() == key ? upper : key
    }

    /// The Mac's printed label from the keyboard layout's character for a key (no modifiers; a dead key
    /// gives its base character): the same rule as learning (F17), so "ù" shows "Ù", "ß" and Turkish
    /// "ı" stay, and nil (empty, a control character, more than one character) falls back to the US
    /// label. Slice 2.5; the provider is the app's `MacKeyLabelProvider`.
    public static func macKeyLabel(_ translated: String) -> String? {
        learnKeyLabel(translated)
    }

    /// Fills `{0}`, `{1}`… in a (translated) template with labels.
    public static func fillLabels(_ template: String, _ labels: [String]) -> String {
        var out = template
        for (i, label) in labels.enumerated() { out = out.replacingOccurrences(of: "{\(i)}", with: label) }
        return out
    }
}
