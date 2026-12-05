import Foundation

/// The printed label of a token for the native HUD's toasts, pills and legends (DESIGN §2.9, §2.10).
///
/// Keyboard and mouse tokens: a special key's or mouse button's name (translated), else the label the
/// layout gives (`learned`, from the platform's keyboard layout provider), else the US table.
/// Controller tokens: the family's button name (`PadGlyphTable`; the generic face buttons' words are
/// translated). A token this version does not know prints as itself.
public struct ControlLabeler: Sendable {
    public var family: PadFamily
    /// Printable labels from the keyboard layout, by token (`k:<HID>`).
    public var learned: [String: String]
    /// The catalog lookup for the English names (the app passes `L10n.t`).
    public var translate: @Sendable (String) -> String

    public init(family: PadFamily = .generic, learned: [String: String] = [:], translate: @escaping @Sendable (String) -> String = { $0 }) {
        self.family = family
        self.learned = learned
        self.translate = translate
    }

    public func label(_ token: String) -> String {
        if token.hasPrefix("p:") {
            guard let glyph = PadGlyphTable.glyph(family, token: token) else { return token }
            return translate(glyph.label)
        }
        if let named = ControlLegend.specialKeyLabels[token] ?? ControlLegend.mouseLabels[token] {
            return translate(named)
        }
        return ControlLegend.keyLabel(token, learned: learned) ?? token
    }
}
