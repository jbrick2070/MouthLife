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
}
