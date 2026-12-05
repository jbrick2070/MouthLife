import Foundation

/// The pause card's fixed Mac hints and its compact Controls block (slice 2.8b (d); DESIGN §2.13
/// "Compact Controls block on the pause card and sheet", "Legends and prompts"). The keys line and the
/// pointer sentence have no templated English yet (no "{0}" form exists in any language), so each is
/// shown only while the live table and the layout's labels make it true; otherwise the card leaves it
/// out, or uses the Controls screen's own fixed rows, which are true on every Mac.
public enum PauseCardCopy {
    /// The compact block's button: opens the Controls screen on the legend's input.
    public static let allControls = "All controls"

    public static let keysLineEnglish = "Press E to Floss, Q for Surge, R to Scan, or Escape to pause or resume."
    public static let macPointerHint = "Click a tooth and drag to steer and scrub. Right-click to Floss, or drag the Floss ring to aim."

    /// The keys line, while E Flosses, Q Surges, R Scans and Escape pauses in the live table and those
    /// keys print E, Q and R on this layout; nil otherwise (the legend above it still names the keys).
    public static func keysLine(table: BindingTable, labeler: ControlLabeler) -> String? {
        let named: [(ControlAction, String, String)] = [(.floss, "k:8", "E"), (.surge, "k:20", "Q"), (.scan, "k:21", "R")]
        let keysTrue = named.allSatisfy { action, token, printed in
            table[.kbm, action].contains(token) && labeler.label(token) == printed
        }
        return keysTrue && table[.kbm, .pause].contains("k:41") ? keysLineEnglish : nil
    }

    /// The Mac pointer hint: the sentence while right-click Flosses, else the Controls screen's two
    /// fixed mouse rows (dragging steers and scrubs; a double-click Flosses on every Mac).
    public static func macPointerLines(rightClickFlosses: Bool) -> [String] {
        rightClickFlosses
            ? [macPointerHint]
            : [ControlsScreenCopy.fixedText(.mouseDrag), ControlsScreenCopy.fixedText(.mouseDoubleClick)]
    }
}
