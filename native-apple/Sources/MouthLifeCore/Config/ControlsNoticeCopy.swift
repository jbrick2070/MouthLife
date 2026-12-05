import Foundation

/// Controls copy that the Mac lane shows or hands to the Controls screen (DESIGN §2.15). The English is
/// final and translated in all 7 languages (it came through src/config/controlsCopyPending.ts); these
/// literals are its callers, so the string extractor keeps it. Translated whole, then filled (A38).
public enum ControlsNoticeCopy {
    /// The Controller section's note while the unmapped controller view is in use (slice 2.9, F9).
    public static let padSourceNoteEnglish = "Your controller settings in System Settings are not used while you have custom controller buttons here."

    /// The note for a controller input source, translated, or nil when it does not show (the mapped
    /// profile honours System Settings, so there is nothing to say).
    public static func padSourceNote(_ source: PadInputSource, translate: (String) -> String) -> String? {
        source.showsSystemSettingsNote ? translate(padSourceNoteEnglish) : nil
    }

    /// The one-time layout notice on the pause card (A33, dormant until 2.12; §2.13, Q8, F6). Every
    /// slot is a live label (`StageLegend.layoutNoticeText`): the first keyboard slots of Floss, Surge
    /// and Scan now, the keys they had before, and the controller's Floss, Scan and Auto-scrub on/off
    /// buttons in the family's names (K10). Its buttons are "OK" and "Change controls" (ArcadeHudView).
    public static let layoutNotice =
        "Controls changed: {0}, {1} and {2} now Floss, Surge and Scan ({3}, {4} and {5} still work). Controller: {6} Floss, {7} Scan, {8} turns Auto-scrub on and off."
}
