import Foundation

/// The pause card's Mac hints and its compact Controls block (slice 2.8b (d); DESIGN §2.13 "Compact
/// Controls block on the pause card and sheet", "Legends and prompts"). DESIGN-212 §6 (lane F4): the keys
/// line and the pointer sentence are templates, translated whole and then filled from the live table and
/// the layout's labels (A38), so they name the keys in play (the 2.12 keys by default).
public enum PauseCardCopy {
    /// The compact block's button: opens the Controls screen on the legend's input.
    public static let allControls = "All controls"

    public static let keysLineTemplate = "Press {0} to Floss, {1} for Surge, {2} to Scan, or {3} to pause or resume."
    public static let macPointerHint = "Click a tooth and drag to steer and scrub. {0} to Floss, or drag the Floss ring to aim."

    /// The keys line, filled with the `wasd` legend slots of Floss, Surge and Scan among their keyboard keys
    /// (never right-click or another mouse button) and Pause's first keyboard key; nil unless all four
    /// have a keyboard key (the legend above it still names them).
    public static func keysLine(_ ctx: StageLegend.Context) -> String? {
        var keys = ctx.table
        for action in [ControlAction.floss, .surge, .scan, .pause] {
            keys[.kbm, action] = keys[.kbm, action].filter { $0.hasPrefix("k:") }
        }
        var labels: [String] = []
        for action in [ControlAction.floss, .surge, .scan] {
            guard let slot = ControlLegend.slot(action, scheme: .wasd, table: keys) else { return nil }
            labels.append(StageLegend.tokenLabel(slot, ctx))
        }
        guard let pause = keys[.kbm, .pause].first else { return nil }
        labels.append(StageLegend.tokenLabel(pause, ctx))
        return ControlLegend.fillLabels(ctx.t(keysLineTemplate), labels)
    }

    /// The Mac pointer hint, translated: the sentence naming Floss's first mouse button (right-click by
    /// default, or the legacy right-click while it falls back to Floss), else the Controls screen's two
    /// fixed mouse rows (dragging steers and scrubs; a double-click Flosses on every Mac).
    public static func macPointerLines(_ ctx: StageLegend.Context) -> [String] {
        if let mouse = ctx.table[.kbm, .floss].first(where: { $0.hasPrefix("m:") }) {
            return [ControlLegend.fillLabels(ctx.t(macPointerHint), [StageLegend.tokenLabel(mouse, ctx)])]
        }
        return [ctx.t(ControlsScreenCopy.fixedText(.mouseDrag)), ctx.t(ControlsScreenCopy.fixedText(.mouseDoubleClick))]
    }
}
