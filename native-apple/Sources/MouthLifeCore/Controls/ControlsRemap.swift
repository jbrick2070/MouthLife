import Foundation

/// The native Controls screen's remap view model (DESIGN §2.13 "Capture", §5.2–§5.5, slice 2.8; web
/// twin: the remap half of src/ui/ControlsOverlay.ts, slice 2.7).
///
/// It holds the stored controls value (`mouthlife.controls.v1`) and the one dialog the screen shows,
/// and every edit goes through the same `ControlBindings.validate` / `apply` the fixture pins (A30).
/// The dialogs are in-screen panels, never system dialogs, so the controller's cursor can reach them
/// (spike S3):
///  - a chip's panel: Change, Remove, Reset this row;
///  - capture: "Press a key, mouse button or controller button for {0}…", Choose from a list…, Cancel;
///  - the list picker: every token `validate` accepts for the action and class (A38);
///  - a warning before Shift or Enter (everywhere) or Space (on the Mac) is placed ("Use {0}", Cancel;
///    DESIGN-212 §6);
///  - the conflict prompt: Swap (on Change only, first), Replace, Cancel (K7);
///  - the reset confirmations, and the Right-hand keys preset's question (§5.5 lists the preset change
///    under Reset: it clears the keyboard's own Floss, Surge and Scan keys).
/// After an edit the overrides are written so that `effectiveTable` gives back exactly the edited
/// table: every action whose slots differ from the defaults is listed, every other one is dropped.
/// The default table in force comes from `ControlModel.defaultsVersion` (never a literal `.legacy`).
public struct ControlsRemap: Equatable, Sendable {
    /// What a capture or the list is for: one action in one class, adding a slot or changing one.
    public struct Target: Equatable, Sendable {
        public var action: ControlAction
        public var cls: BindingClass
        public var mode: ControlBindings.EditMode
        public var oldToken: String?

        public init(action: ControlAction, cls: BindingClass, mode: ControlBindings.EditMode, oldToken: String? = nil) {
            self.action = action
            self.cls = cls
            self.mode = mode
            self.oldToken = oldToken
        }
    }

    /// Why a token or a removal was refused, said with the token's label: "{0} can't be used.",
    /// "{0} can't be used for Mute or Full screen.", "{0} needs at least one key." / "…button.".
    public struct Refusal: Equatable, Sendable {
        public var reason: ControlBindings.RefusalReason
        public var token: String
        public var action: ControlAction
        public var cls: BindingClass

        public init(reason: ControlBindings.RefusalReason, token: String, action: ControlAction, cls: BindingClass) {
            self.reason = reason
            self.token = token
            self.action = action
            self.cls = cls
        }
    }

    /// What a confirmation resets: one input, everything, or (`preset`) the keyboard's Floss, Surge and
    /// Scan for a new Right-hand keys preset (§5.5, DESIGN-212 §6).
    public enum ResetScope: Equatable, Sendable { case input(BindingClass), all, preset(ControlPreset) }

    /// The one dialog open over the screen, or none.
    public enum Panel: Equatable, Sendable {
        case chip(action: ControlAction, cls: BindingClass, token: String, refusal: Refusal?)
        case capture(Target, refusal: Refusal?)
        case list(Target)
        case warning(Target, token: String)
        case conflict(Target, token: String, other: ControlAction, offers: [ControlBindings.ConflictOffer], replaceBlocked: Bool)
        case confirmReset(ResetScope)
    }

    /// What the screen announces after a change (AccessibilityNotification and the visible line).
    public enum Announcement: Equatable, Sendable {
        /// "{0} is now {1}."
        case nowBound(ControlAction, token: String)
        /// "{0} controls are back to the default."
        case inputReset(BindingClass)
        /// "All controls are back to the default."
        case allReset
        /// "Floss, Surge and Scan are now {0}, {1} and {2}." with the keys now in force (DESIGN-212 §6).
        case presetChanged(floss: String, surge: String, scan: String)
    }

    public let platform: ControlPlatform
    public let version: ControlModel.Version
    /// The stored value (nil while nothing has been written).
    public private(set) var raw: String?
    public private(set) var panel: Panel?
    /// What the last stored change should announce, or nil.
    public private(set) var announcement: Announcement?

    /// Posted on the main thread after the screen stores a change, so whoever plays with the table
    /// (the Mac stage once slice 2.4 routes through it) can read it again and let go.
    public static let changedNotification = Notification.Name("mouthlife.controls.changed")
    /// Classes whose Move row is open as its four direction rows (K8).
    public var movesOpen: Set<BindingClass> = []

    public init(raw: String?, platform: ControlPlatform, version: ControlModel.Version = ControlModel.defaultsVersion) {
        self.raw = raw
        self.platform = platform
        self.version = version
    }

    /// The stored model, its scrub modes in force for this screen's version (DESIGN-212 §2.2).
    public var model: ControlModel { ControlModel.parse(raw, version: version) }

    /// The default table in force: legacy, or the model's preset under the new defaults.
    public var defaults: BindingTable {
        ControlBindings.defaults(version == .legacy ? .legacy : (model.preset == .jkl ? .jkl : .lsemi), platform)
    }

    /// The table in force (the guide rows and every check read this).
    public var table: BindingTable { ControlBindings.effectiveTable(model, platform: platform, version: version) }

    /// Whether a class has slots that differ from the defaults (the "Custom" pill).
    public func isCustom(_ cls: BindingClass) -> Bool {
        let t = table, d = defaults
        return ControlBindings.availableActions(platform).contains { t[cls, $0] != d[cls, $0] }
    }

    /// Whether "+ Add" is offered: fewer than four slots.
    public func canAdd(_ action: ControlAction, _ cls: BindingClass) -> Bool {
        table[cls, action].count < ControlBindings.maxSlots
    }

    // MARK: Opening dialogs

    /// A chip was chosen: its panel offers Change, Remove and Reset this row.
    public mutating func openChip(_ action: ControlAction, _ cls: BindingClass, token: String) {
        guard table[cls, action].contains(token) else { return }
        panel = .chip(action: action, cls: cls, token: token, refusal: nil)
    }

    /// Change one slot: capture, then validate in change mode (Swap is offered).
    public mutating func beginChange(_ action: ControlAction, _ cls: BindingClass, oldToken: String) {
        panel = .capture(Target(action: action, cls: cls, mode: .change, oldToken: oldToken), refusal: nil)
    }

    /// "+ Add": capture, then validate in add mode (no Swap).
    public mutating func beginAdd(_ action: ControlAction, _ cls: BindingClass) {
        guard canAdd(action, cls) else { return }
        panel = .capture(Target(action: action, cls: cls, mode: .add), refusal: nil)
    }

    /// "Choose from a list…" from the capture prompt.
    public mutating func chooseFromList() {
        guard case let .capture(target, _) = panel else { return }
        panel = .list(target)
    }

    /// The capture's target while capture or the list is open.
    public var target: Target? {
        switch panel {
        case let .capture(t, _), let .list(t), let .warning(t, _), let .conflict(t, _, _, _, _): return t
        default: return nil
        }
    }

    /// Every token of a class this version knows, in table order: keys, then mouse buttons; or the
    /// controller's 17 buttons.
    public static func allTokens(_ cls: BindingClass) -> [String] {
        switch cls {
        case .kbm: return ControlBindings.keyRows.map { $0.hid.token } + (0...4).map { "m:\($0)" }
        case .pad: return (0...16).map { "p:\($0)" }
        }
    }

    /// The list picker's choices: exactly the tokens `validate` accepts for the target (A38), which
    /// includes tokens another action holds (they lead to the conflict prompt).
    public func listTokens(_ target: Target) -> [String] {
        let t = table, d = defaults
        return Self.allTokens(target.cls).filter { token in
            switch ControlBindings.validate(t, defaults: d, platform: platform, action: target.action, cls: target.cls,
                                            token: token, mode: target.mode, oldToken: target.oldToken) {
            case .ok, .conflict: return true
            case .refused, .duplicate: return false
            }
        }
    }

    // MARK: Choosing a token

    /// What happened to an edit.
    public enum Outcome: Equatable, Sendable {
        /// Nothing changed (cancelled, a duplicate, or a dialog opened).
        case none
        /// The stored value changed; write `raw` and announce.
        case stored
        /// Refused; the open dialog shows why.
        case refused(Refusal)
    }

    /// A key, button or list choice for the open capture or list.
    public mutating func choose(_ token: String) -> Outcome {
        guard let target, panelIsChoosing else { return .none }
        return place(target, token: token, warned: false)
    }

    private var panelIsChoosing: Bool {
        switch panel {
        case .capture, .list: return true
        default: return false
        }
    }

    private mutating func place(_ target: Target, token: String, warned: Bool) -> Outcome {
        let t = table, d = defaults
        let v = ControlBindings.validate(t, defaults: d, platform: platform, action: target.action, cls: target.cls,
                                         token: token, mode: target.mode, oldToken: target.oldToken)
        switch v {
        case .refused(let reason):
            let refusal = Refusal(reason: reason, token: token, action: target.action, cls: target.cls)
            panel = .capture(target, refusal: refusal)
            return .refused(refusal)
        case .duplicate:
            panel = nil
            return .none
        case .ok(let warning), .conflict(_, _, _, let warning):
            // Shift and Enter warn everywhere, Space on the Mac (§5.2, DESIGN-212 §6); the warning comes first.
            if let warning, Self.showsWarning(warning, platform: platform), !warned {
                panel = .warning(target, token: token)
                return .none
            }
            if case let .conflict(other, offers, blocked, _) = v {
                panel = .conflict(target, token: token, other: other, offers: offers, replaceBlocked: blocked)
                return .none
            }
            return commit(ControlBindings.Edit(op: target.mode == .change ? .change : .add, cls: target.cls, action: target.action,
                                               token: token, oldToken: target.oldToken), announce: .nowBound(target.action, token: token))
        }
    }

    /// Whether a binding's warning is shown before it is placed: Shift and Enter everywhere, Space only
    /// on the Mac (Full Keyboard Access takes it there). Web twin: `remapWarningShown`, which decides
    /// Space by "runs on a Mac".
    public static func showsWarning(_ warning: ControlBindings.BindingWarning, platform: ControlPlatform) -> Bool {
        switch warning {
        case .shift, .enter: return true
        case .space: return platform == .mac
        }
    }

    /// "Use {0}" under a warning.
    public mutating func confirmWarning() -> Outcome {
        guard case let .warning(target, token) = panel else { return .none }
        return place(target, token: token, warned: true)
    }

    /// Swap, Replace or Cancel on the conflict prompt.
    public mutating func resolve(_ offer: ControlBindings.ConflictOffer) -> Outcome {
        guard case let .conflict(target, token, _, offers, _) = panel, offers.contains(offer) else { return .none }
        switch offer {
        case .cancel:
            panel = nil
            return .none
        case .swap, .replace:
            return commit(ControlBindings.Edit(op: target.mode == .change ? .change : .add, cls: target.cls, action: target.action,
                                               token: token, oldToken: target.oldToken, resolve: offer == .swap ? .swap : .replace),
                          announce: .nowBound(target.action, token: token))
        }
    }

    /// "Remove {0} from {1}" (a chip's panel or the row's accessibility action). The last slot of an
    /// action with a default is refused with "{0} needs at least one key." (K6), and the panel then
    /// offers Change.
    public mutating func remove(_ action: ControlAction, _ cls: BindingClass, token: String) -> Outcome {
        let (next, status, reason) = ControlBindings.apply(ControlBindings.Edit(op: .remove, cls: cls, action: action, token: token),
                                                           to: table, defaults: defaults, platform: platform)
        if status == .refused, let reason {
            let refusal = Refusal(reason: reason, token: token, action: action, cls: cls)
            panel = .chip(action: action, cls: cls, token: token, refusal: refusal)
            return .refused(refusal)
        }
        panel = nil
        guard next != table else { return .none }
        write(overrides(next, cls))
        announcement = nil
        return .stored
    }

    /// "Reset this row": the action's slots in that class go back to the defaults.
    public mutating func resetRow(_ action: ControlAction, _ cls: BindingClass) -> Outcome {
        panel = nil
        var changes = ControlChanges()
        let lists: [ControlAction: [String]?] = [action: nil]
        if cls == .kbm { changes.kbm = .update(lists) } else { changes.pad = .update(lists) }
        let before = table
        write(changes)
        announcement = nil
        return before == table ? .none : .stored
    }

    /// "Reset {0}" and "Reset all controls" ask first.
    public mutating func askReset(_ scope: ResetScope) { panel = .confirmReset(scope) }

    /// The reset confirmed. One input resets its own bindings only (§5.5); everything resets every
    /// binding and every control option (preset, hold options, Swap sticks, Button names), and keeps
    /// the rest (the layout notice, the FKA offer, unknown fields). The keyboard scrub mode goes back to
    /// the default for the version (a repaired hold with no `scrubModeChosen`), and the controller's
    /// mode is removed, so it holds again (DESIGN-212 §2.2 rule 6, §2.2a).
    public mutating func confirmReset() -> Outcome {
        guard case let .confirmReset(scope) = panel else { return .none }
        panel = nil
        var changes = ControlChanges()
        switch scope {
        case .input(let cls):
            if cls == .kbm { changes.kbm = .removeAll } else { changes.pad = .removeAll }
            announcement = .inputReset(cls)
        case .preset(let preset):
            changes.preset = preset
            changes.kbm = .update(Dictionary(uniqueKeysWithValues: Self.presetActions.map { ($0, [String]?.none) }))
        case .all:
            let m = model, fresh = ControlModel()
            changes.kbm = .removeAll
            changes.pad = .removeAll
            changes.scrubMode = fresh.scrubMode
            changes.scrubModeChosen = false
            changes.clearsPadScrubMode = true
            if m.preset != fresh.preset { changes.preset = fresh.preset }
            if m.scrubModeBeforeAuto != fresh.scrubModeBeforeAuto { changes.scrubModeBeforeAuto = fresh.scrubModeBeforeAuto }
            if m.flossMode != fresh.flossMode { changes.flossMode = fresh.flossMode }
            if m.surgeMode != fresh.surgeMode { changes.surgeMode = fresh.surgeMode }
            if m.swapSticks != fresh.swapSticks { changes.swapSticks = fresh.swapSticks }
            if m.padGlyphs != fresh.padGlyphs { changes.padGlyphs = fresh.padGlyphs }
            announcement = .allReset
        }
        write(changes)
        if case .preset = scope { announcement = presetAnnouncement }
        return .stored
    }

    // MARK: Right-hand keys (DESIGN-212 §6)

    /// The actions a preset places, left to right; choosing a preset clears the keyboard's own keys for them.
    public static let presetActions: [ControlAction] = [.floss, .surge, .scan]

    /// The row shows only under the new defaults (under legacy the stored preset is ignored).
    public var presetShown: Bool { version != .legacy }

    /// The preset in force.
    public var preset: ControlPreset { model.preset }

    /// A Right-hand keys choice. When Floss, Surge or Scan have keys of the player's own it asks first
    /// (the question is a reset, `.confirmReset(.preset)`), because the preset clears them (§5.5);
    /// otherwise it switches at once.
    public mutating func choosePreset(_ choice: ControlPreset) -> Outcome {
        guard presetShown, choice != preset else { return .none }
        let t = table, d = defaults
        panel = .confirmReset(.preset(choice))
        if Self.presetActions.contains(where: { t[.kbm, $0] != d[.kbm, $0] }) { return .none }
        return confirmReset()
    }

    /// The keys now in force for Floss, Surge and Scan (their first keyboard slots).
    private var presetAnnouncement: Announcement {
        let t = table
        let first = Self.presetActions.map { t[.kbm, $0].first ?? "" }
        return .presetChanged(floss: first[0], surge: first[1], scan: first[2])
    }

    /// Cancel, Esc, Cmd-. or B: one step back. The list goes back to its capture; everything else closes.
    public mutating func cancel() {
        if case let .list(target) = panel {
            panel = .capture(target, refusal: nil)
        } else {
            panel = nil
        }
    }

    // MARK: How buttons work (2.6b)

    /// Scrub's choice, for the Keyboard & Mouse section (`.kbm`, `scrubMode`) or the Controller section
    /// (`.pad`, `padScrubMode`; DESIGN-212 §2.2a), compared with the mode in force for this screen's
    /// version. Automatic remembers the mode it replaced, so the auto-scrub button goes back to it
    /// (§2.7); the Settings toggle's later write keeps Hold or Tap on, tap off as chosen. A keyboard
    /// choice is marked with `scrubModeChosen` (by `withChanges`).
    public mutating func setScrubMode(_ mode: ScrubMode, cls: BindingClass = .kbm) -> Outcome {
        let m = model
        let current = cls == .pad ? m.padScrubMode : m.scrubMode
        guard current != mode else { return .none }
        var changes = ControlChanges()
        if cls == .pad {
            changes.padScrubMode = mode
            if mode == .auto { changes.padScrubModeBeforeAuto = current }
        } else {
            changes.scrubMode = mode
            if mode == .auto { changes.scrubModeBeforeAuto = current }
        }
        write(changes)
        announcement = nil
        return .stored
    }

    /// Floss's choice: Tap or Hold to repeat.
    public mutating func setFlossMode(_ mode: FlossMode) -> Outcome {
        guard model.flossMode != mode else { return .none }
        var changes = ControlChanges()
        changes.flossMode = mode
        write(changes)
        announcement = nil
        return .stored
    }

    /// Surge's choice: Press or Fire when full (offered only while `surgeAutoFireAvailable`).
    public mutating func setSurgeMode(_ mode: SurgeMode) -> Outcome {
        guard model.surgeMode != mode else { return .none }
        var changes = ControlChanges()
        changes.surgeMode = mode
        write(changes)
        announcement = nil
        return .stored
    }

    /// "Button names" (K10): Automatic, Xbox, PlayStation, Nintendo or Generic.
    public mutating func setPadGlyphs(_ choice: PadGlyphs) -> Outcome {
        guard model.padGlyphs != choice else { return .none }
        var changes = ControlChanges()
        changes.padGlyphs = choice
        write(changes)
        return .stored
    }

    /// Swap sticks (DESIGN §2.13, the Controller options): the right stick moves and the left aims.
    public mutating func setSwapSticks(_ on: Bool) -> Outcome {
        guard model.swapSticks != on else { return .none }
        var changes = ControlChanges()
        changes.swapSticks = on
        write(changes)
        return .stored
    }

    /// A "Button names" family's brand, the same in every language; nil for Automatic and Generic.
    public static func brandName(_ choice: PadGlyphs) -> String? {
        switch choice {
        case .xbox: return "Xbox"
        case .playstation: return "PlayStation"
        case .nintendo: return "Nintendo"
        case .auto, .generic: return nil
        }
    }

    /// Another part of the app changed the stored value (the Settings toggles): read it again.
    public mutating func reload(_ raw: String?) { self.raw = raw }

    // MARK: Writing

    private mutating func commit(_ edit: ControlBindings.Edit, announce: Announcement) -> Outcome {
        let (next, status, reason) = ControlBindings.apply(edit, to: table, defaults: defaults, platform: platform)
        switch status {
        case .ok:
            panel = nil
            write(overrides(next, edit.cls))
            announcement = announce
            return .stored
        case .refused:
            let refusal = Refusal(reason: reason ?? .needsOne, token: edit.token, action: edit.action, cls: edit.cls)
            if let target { panel = .capture(target, refusal: refusal) }
            return .refused(refusal)
        case .duplicate, .conflict:
            panel = nil
            return .none
        }
    }

    /// The overrides that make `effectiveTable` give `next` back for one class.
    private func overrides(_ next: BindingTable, _ cls: BindingClass) -> ControlChanges {
        let d = defaults
        var lists: [ControlAction: [String]?] = [:]
        for action in ControlBindings.availableActions(platform) {
            lists[action] = next[cls, action] == d[cls, action] ? .some(nil) : .some(next[cls, action])
        }
        var changes = ControlChanges()
        if cls == .kbm { changes.kbm = .update(lists) } else { changes.pad = .update(lists) }
        return changes
    }

    private mutating func write(_ changes: ControlChanges) {
        raw = ControlSettings.withChanges(raw, changes)
    }
}
