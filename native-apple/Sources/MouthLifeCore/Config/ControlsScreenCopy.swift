import Foundation

/// The Controls screen's words (DESIGN §2.13, slice 2.2g-c; web twin: src/ui/controlsScreen.ts).
///
/// The guide model (`ControlsGuide`) gives rows of actions, tokens and ids; this turns them into the
/// English the screen shows, from the design's Controls screen string list. Strings are translated
/// by the screen with `L10n.t`; a template with slots goes through the translator whole and is
/// filled afterwards (A38), so functions that fill one take the translator as `t`.
public enum ControlsScreenCopy {
    public static let title = "Controls"
    public static let intro = "How to play with each way you can control MouthLife, and the options for each."
    public static let scrubsWhileYouMove = "Scrubs while you move"
    public static let notSet = "Not set"

    public static func inputName(_ input: ControlsGuide.Input) -> String {
        switch input {
        case .touch: return "Touch"
        case .kbm: return "Keyboard & Mouse"
        case .pad: return "Controller"
        }
    }

    public static func actionName(_ action: ControlAction) -> String {
        switch action {
        case .moveUp: return "Move up"
        case .moveDown: return "Move down"
        case .moveLeft: return "Move left"
        case .moveRight: return "Move right"
        case .scrub: return "Scrub"
        case .floss: return "Floss"
        case .surge: return "Surge"
        case .scan: return "Scan"
        case .pause: return "Pause"
        case .controlsOverlay: return "Controls"
        case .toggleAutoScrub: return "Auto-scrub on/off"
        case .mute: return "Mute"
        case .fullscreen: return "Full screen"
        }
    }

    public static let moveName = "Move"

    /// Swap sticks comes in 2.7: until then the stick rows read left to move, right to aim.
    public static func fixedText(_ id: ControlsGuide.FixedID) -> String {
        switch id {
        case .mouseDrag: return "Drag: steer and scrub"
        case .mouseDoubleClick: return "Double-click: Floss"
        case .stickMove: return "Left stick: move"
        case .stickAim: return "Right stick: aim"
        }
    }

    public static func padMoveText(_ stick: ControlsGuide.Stick) -> String {
        stick == .right ? "Right stick or D-pad" : "Left stick or D-pad"
    }

    public static func touchName(_ id: ControlsGuide.TouchID) -> String {
        switch id {
        case .touchSteer: return "Steer and scrub"
        case .touchFloss: return "Floss"
        case .touchZip: return "Zip"
        case .touchSurge: return "Surge"
        case .touchScan: return "Scan"
        case .touchPause: return "Pause"
        // A product name, the same in every language.
        case .touchDuo: return "iPhone Duo"
        }
    }

    /// The lines of a touch row. Each names the HUD's own control and, where there is a gesture, the
    /// way without one (XAG 107). Native rows say "the city"; the web's say "the tooth" and "the pad".
    public static func touchLines(_ id: ControlsGuide.TouchID, platform: ControlsGuide.Platform, steer: Bool?) -> [String] {
        let web = platform == .web
        switch id {
        case .touchSteer:
            if web {
                return ["Use the pad: drag to move. Holding it scrubs, even when you rest."]
                    + (steer == true ? ["Drag on the tooth to steer and scrub. Turn this off with Steer."] : [])
            }
            return [
                "Touch and hold the city. The brush heads for your finger and scrubs while your finger is down.",
                "Or use the thumbstick: drag to move. Holding it scrubs, even when you rest.",
                "One finger steers at a time.",
            ]
        case .touchFloss:
            return [web
                ? "Tap the Floss ring, or drag from it to aim. Double-tap the tooth for a quick Floss."
                : "Tap FLOSS for a Floss that aims itself, or drag from FLOSS to aim, then let go. Double-tap the city for a quick Floss."]
        case .touchZip:
            return ["When \"Tap to Zip!\" shows near a narrow gap, tap it to floss through. Until then it reads \"Closer to Zip\"."]
        case .touchSurge: return ["Tap SURGE when it is full. It shows how full it is."]
        case .touchScan: return ["Tap SCAN. It counts down while it recharges."]
        case .touchPause: return ["Tap the pause button at the top. The house button pauses first, then offers the way out."]
        case .touchDuo: return ["With iPhone Duo open flat, the stick and buttons sit at the outer edges. Left-Handed swaps the pages."]
        }
    }

    public static let pointerNote = "A pointer works like a finger: click to tap, drag to steer."

    /// The touch picture's numbered callouts, in order (1 thumbstick … 7 Zip).
    public static func callouts(_ platform: ControlsGuide.Platform) -> [String] {
        ["Thumbstick", "Floss ring", "Surge", "Scan", "Pause", platform == .web ? "Double-tap the tooth" : "Double-tap the city", "Tap to Zip"]
    }

    /// The How to Play scheme for an input section (2.2g-d): Touch is touch, Controller is the pad
    /// guide, and Keyboard & Mouse is the Mac's own pointer guide there and the keys guide on iPad.
    public static func tutorialScheme(_ input: ControlsGuide.Input, platform: ControlsGuide.Platform) -> TutorialInputScheme {
        switch input {
        case .touch: return .touch
        case .pad: return .pad
        case .kbm: return platform == .mac ? .mouse : .keys
        }
    }

    // MARK: Chips

    /// One key or button: the label drawn on its key shape and the name a screen reader says (F18).
    public struct Chip: Equatable, Sendable {
        public let label: String
        public let spoken: String
        public init(label: String, spoken: String) {
            self.label = label
            self.spoken = spoken
        }
    }

    public static func chip(_ token: String, family: PadFamily) -> Chip {
        if token.hasPrefix("p:") {
            let glyph = PadGlyphTable.glyph(family, token: token)
            return Chip(label: glyph?.label ?? token, spoken: glyph?.spoken ?? glyph?.label ?? token)
        }
        let label = ControlLegend.keyLabel(token) ?? token
        return Chip(label: label, spoken: ControlLegend.spokenKeyName(token, printed: label) ?? label)
    }

    /// Names read as one phrase: "Space", "Space or Left Shift", "E, F or G"; "Not set" for none.
    public static func spokenList(_ names: [String], t: (String) -> String = { $0 }) -> String {
        guard let last = names.last else { return t(notSet) }
        if names.count == 1 { return last }
        return ControlLegend.fillLabels(t("{0} or {1}"), [names.dropLast().joined(separator: ", "), last])
    }

    /// Move's guide row: each direction's first slot (W A S D), then each one's second (the arrows).
    public static func moveGroups(_ tokens: [ControlAction: [String]]) -> [[String]] {
        let order = [ControlAction.moveUp, .moveLeft, .moveDown, .moveRight].map { tokens[$0] ?? [] }
        let groups = (0..<ControlBindings.maxSlots).map { i in order.compactMap { $0.indices.contains(i) ? $0[i] : nil } }
        return groups.filter { !$0.isEmpty }
    }

    /// Move read aloud: "W A S D or Up Arrow Left Arrow Down Arrow Right Arrow".
    public static func moveSpoken(_ tokens: [ControlAction: [String]], family: PadFamily, t: (String) -> String = { $0 }) -> String {
        let groups = moveGroups(tokens).map { $0.map { t(chip($0, family: family).spoken) }.joined(separator: " ") }
        return spokenList(groups, t: t)
    }

    // MARK: Status and footer

    public static func statusText(_ status: ControlsGuide.Status, padName: String?, t: (String) -> String = { $0 }) -> String {
        switch status {
        case .noKeyboard: return t("No keyboard detected")
        case .noController: return t("No controller connected")
        case .padName: return ControlLegend.fillLabels(t("{0} connected"), [padName ?? ""])
        }
    }

    /// The fixed footer for the input in use: the family's labels for 0, 1, 4 and 5 on a controller,
    /// the keyboard's keys otherwise; touch has none.
    public static func footerText(_ input: ControlsGuide.Input, family: PadFamily, t: (String) -> String = { $0 }) -> String? {
        switch input {
        case .touch: return nil
        case .kbm: return t("Tab Move · Enter Change · Esc Close")
        case .pad:
            let labels = [0, 1, 4, 5].map { PadGlyphTable.glyph(family, $0)?.label ?? "" }
            return ControlLegend.fillLabels(t("{0} Change · {1} Back · {2}/{3} Switch input"), labels)
        }
    }

    /// The announcement when the section changes by itself (a controller connected): screen, input.
    public static func context(_ screen: String, _ input: String, t: (String) -> String = { $0 }) -> String {
        ControlLegend.fillLabels(t("{0}, {1}"), [screen, input])
    }
}
