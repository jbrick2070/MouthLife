import Foundation

/// Ship 1 lines the Mac no longer shows since slice 2.5, which builds them from the live table and the
/// keyboard layout (`StageLegend`). Their catalog entries and translations stay until slice 2.12
/// retires them (DESIGN §2.15); listing them here keeps the string extractor, which reads this folder,
/// from dropping them before then. Nothing shows these.
enum ControlsRetiredCopy {
    static let lines: [String] = [
        "Use the arrow keys or WASD to move. Hold Space to scrub.",
        "🧵 Right-click to Zip!",
        "🛡️ Crack the dome: Floss [E] or Surge [Q]!",
        "Almost clean! Fire Fluoride Surge [Q] to seal!",
        "Fire Fluoride Surge [Q] to seal final district!",
        "Scrub enamel → fire Surge [Q] to seal!",
        "Scrub enamel → bring back colonies → Surge [Q]!",
        "Start",
    ]
}
