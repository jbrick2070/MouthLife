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

    /// The fixed rows' English as the stick rows read unswapped (left to move, right to aim).
    public static func fixedText(_ id: ControlsGuide.FixedID) -> String {
        switch id {
        case .mouseDrag: return "Drag: steer and scrub"
        case .mouseDoubleClick: return "Double-click: Floss"
        case .stickMove: return "Left stick: move"
        case .stickAim: return "Right stick: aim"
        }
    }

    /// A fixed row's English for the stick the guide gives it: with Swap sticks on, "Right stick:
    /// move" and "Left stick: aim" (DESIGN-212 §6). Optional for the screen's call site; every row
    /// has its English now.
    public static func fixedText(_ id: ControlsGuide.FixedID, stick: ControlsGuide.Stick?) -> String? {
        switch id {
        case .stickMove: return stick == .right ? "Right stick: move" : fixedText(id)
        case .stickAim: return stick == .left ? "Left stick: aim" : fixedText(id)
        case .mouseDrag, .mouseDoubleClick: return fixedText(id)
        }
    }

    public static let swapSticks = "Swap sticks"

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

    // MARK: Remap rows (slice 2.8)

    /// The remap row's accessibility hint.
    public static let rowHint = "Double-tap to change"
    public static let add = "Add"
    public static let change = "Change"
    public static let swap = "Swap"
    public static let replace = "Replace"
    public static let custom = "Custom"
    public static let chooseFromList = "Choose from a list…"
    public static let resetRow = "Reset this row"
    public static let resetAll = "Reset all controls"
    public static let resetAllConfirm = "Reset every control and control option to the default? Your other settings stay."
    public static let resetAllDone = "All controls are back to the default."
    public static let buttonNames = "Button names"

    /// "Remove E from Floss": a chip's label and the action's name, translated whole, then filled.
    public static func removeText(_ chip: String, from action: String, t: (String) -> String = { $0 }) -> String {
        ControlLegend.fillLabels(t("Remove {0} from {1}"), [chip, action])
    }

    /// A chip read aloud: "Surge, slot 1, Semicolon" (X9).
    public static func slotText(_ action: String, slot: Int, spoken: String, t: (String) -> String = { $0 }) -> String {
        ControlLegend.fillLabels(t("{0}, slot {1}, {2}"), [action, "\(slot)", spoken])
    }

    /// The capture prompt for an action.
    public static func capturePrompt(_ action: String, t: (String) -> String = { $0 }) -> String {
        ControlLegend.fillLabels(t("Press a key, mouse button or controller button for {0}…"), [action])
    }

    /// The list picker's title.
    public static func listTitle(_ action: String, t: (String) -> String = { $0 }) -> String {
        ControlLegend.fillLabels(t("Choose for {0}"), [action])
    }

    /// The remap warnings for Space (shown on the Mac only) and Enter (everywhere), DESIGN-212 §6.
    public static let warnSpace = "With Full Keyboard Access on, a Mac uses Space to press the selected item, so Space may not reach the game."
    public static let warnEnter = "Enter also presses the button that has focus."

    /// A warning panel's words for the token it is about, or nil for Shift, whose words are the app's
    /// own Mac variant (`MacShiftWarning`), and for a token with no warning.
    public static func warningText(for token: String) -> String? {
        switch ControlBindings.warning(for: token) {
        case .space: return warnSpace
        case .enter: return warnEnter
        case .shift, .none: return nil
        }
    }

    /// The confirm button under a warning: "Use Left Shift".
    public static func useText(_ chip: String, t: (String) -> String = { $0 }) -> String {
        ControlLegend.fillLabels(t("Use {0}"), [chip])
    }

    /// "F is already Full screen." (K7): the token's label and the other action's name.
    public static func conflictText(_ chip: String, other: String, t: (String) -> String = { $0 }) -> String {
        ControlLegend.fillLabels(t("{0} is already {1}."), [chip, other])
    }

    /// The announcement after a capture or list choice: "Floss is now L."
    public static func nowBoundText(_ action: String, chip: String, t: (String) -> String = { $0 }) -> String {
        ControlLegend.fillLabels(t("{0} is now {1}."), [action, chip])
    }

    /// "Reset Keyboard & Mouse", its question and its result.
    public static func resetInputText(_ input: String, t: (String) -> String = { $0 }) -> String {
        ControlLegend.fillLabels(t("Reset {0}"), [input])
    }

    public static func resetInputConfirm(_ input: String, t: (String) -> String = { $0 }) -> String {
        ControlLegend.fillLabels(t("Reset all {0} controls to the default?"), [input])
    }

    public static func resetInputDone(_ input: String, t: (String) -> String = { $0 }) -> String {
        ControlLegend.fillLabels(t("{0} controls are back to the default."), [input])
    }

    /// Why a token or a removal was refused. `chip` is the token's label, `action` the action's name.
    public static func refusalText(_ refusal: ControlsRemap.Refusal, chip: String, action: String, t: (String) -> String = { $0 }) -> String {
        switch refusal.reason {
        case .needsOne:
            return ControlLegend.fillLabels(t(refusal.cls == .kbm ? "{0} needs at least one key." : "{0} needs at least one button."), [action])
        case .globalReserved:
            return ControlLegend.fillLabels(t("{0} can't be used for Mute or Full screen."), [chip])
        default:
            return ControlLegend.fillLabels(t("{0} can't be used."), [chip])
        }
    }

    /// The words of an announcement.
    public static func announcementText(_ a: ControlsRemap.Announcement, family: PadFamily, t: (String) -> String = { $0 }) -> String {
        switch a {
        case let .nowBound(action, token):
            return nowBoundText(t(actionName(action)), chip: t(chip(token, family: family).spoken), t: t)
        case .inputReset(let cls):
            return resetInputDone(t(inputName(cls == .kbm ? .kbm : .pad)), t: t)
        case .allReset:
            return t(resetAllDone)
        case let .presetChanged(floss, surge, scan):
            return presetDone(t(chip(floss, family: family).spoken), t(chip(surge, family: family).spoken), t(chip(scan, family: family).spoken), t: t)
        }
    }

    // MARK: Right-hand keys (DESIGN-212 §6)

    public static let presetRow = "Right-hand keys"
    public static let presetHelp = "Floss, Surge and Scan, left to right."
    public static let presetConfirm = "This replaces your own Floss, Surge and Scan keys. Switch?"
    public static let presetSwitch = "Switch"
    /// The preset choices in order. Their names are the live key labels joined in code (no translatable text).
    public static let presetChoices: [ControlPreset] = [.lsemi, .jkl]

    /// The keys a preset places for Floss, Surge and Scan (its first slots), left to right.
    public static func presetTokens(_ preset: ControlPreset, platform: ControlPlatform) -> [String] {
        let d = ControlBindings.defaults(preset == .jkl ? .jkl : .lsemi, platform)
        return ControlsRemap.presetActions.compactMap { d[.kbm, $0].first }
    }

    /// A preset's name: its keys' labels joined in code ("L ; '", "J K L").
    public static func presetName(_ preset: ControlPreset, platform: ControlPlatform) -> String {
        presetTokens(preset, platform: platform).map { chip($0, family: .generic).label }.joined(separator: " ")
    }

    /// A preset's name read aloud: "L, Semicolon, Quote".
    public static func presetSpoken(_ preset: ControlPreset, platform: ControlPlatform, t: (String) -> String = { $0 }) -> String {
        presetTokens(preset, platform: platform).map { t(chip($0, family: .generic).spoken) }.joined(separator: ", ")
    }

    /// The announcement after a preset change: "Floss, Surge and Scan are now J, K and L."
    public static func presetDone(_ floss: String, _ surge: String, _ scan: String, t: (String) -> String = { $0 }) -> String {
        ControlLegend.fillLabels(t("Floss, Surge and Scan are now {0}, {1} and {2}."), [floss, surge, scan])
    }

    // MARK: How buttons work (2.6b)

    /// Floss's and Surge's choices in order (Scrub's names are the screen's own).
    public static let flossChoices: [FlossMode] = [.tap, .repeat]
    public static let surgeChoices: [SurgeMode] = [.press, .autoFire]
    public static let flossHelp = "Hold to keep flossing without tapping."
    public static let surgeHelp = "Fires by itself as soon as the meter fills."

    public static func flossChoiceName(_ mode: FlossMode) -> String {
        switch mode {
        case .tap: return "Tap"
        case .repeat: return "Hold to repeat"
        }
    }

    public static func surgeChoiceName(_ mode: SurgeMode) -> String {
        switch mode {
        case .press: return "Press"
        case .autoFire: return "Fire when full"
        }
    }

    /// The "Button names" choices (K10) in order. The family names are brands and stay as they are.
    public static let glyphChoices: [PadGlyphs] = [.auto, .xbox, .playstation, .nintendo, .generic]

    /// A "Button names" choice's words, and whether they are a brand that is never translated (the
    /// brands live with the remap model, outside the translated copy).
    public static func glyphChoiceName(_ choice: PadGlyphs) -> (text: String, brand: Bool) {
        if let brand = ControlsRemap.brandName(choice) { return (brand, true) }
        return (choice == .generic ? "Generic" : "Automatic", false)
    }
}
