import Foundation

/// The Controls screen's cursor ids in focus order (DESIGN §2.13 "Focus and navigation", slice 2.8b,
/// K9): How buttons work, the switcher, the picture's tutorial button, the rows, the options, the
/// resets. The navigator moves over these ids (only those the screen has registered), so the order
/// is the screen model's, not the layout's.
public enum ControlsScreenIDs {
    public static let howScrub = "controls.how.scrub"
    public static let howFloss = "controls.how.floss"
    public static let howSurge = "controls.how.surge"
    public static let switcher = "controls.switcher"
    public static let tutorial = "controls.tutorial"
    public static let leftShiftUse = "controls.option.leftShift.use"
    public static let leftShiftCancel = "controls.option.leftShift.cancel"

    public static let swapSticks = "controls.option.swapSticks"
    public static let buttonNames = "controls.option.buttonNames"
    /// The Keyboard & Mouse "Right-hand keys" preset row (DESIGN-212 §6).
    public static let preset = "controls.option.preset"
    public static let resetInput = "controls.reset.input"
    public static let resetAll = "controls.reset.all"

    public static func option(_ option: ControlsGuide.Option) -> String { "controls.option.\(option.rawValue)" }
    /// A remap row: one cursor stop whose chips and "+ Add" are reached with left and right.
    public static func row(_ cls: BindingClass, _ action: ControlAction) -> String { "controls.\(cls.rawValue).\(action.rawValue)" }
    /// Move's guide row; its Change opens the four direction rows (K8).
    public static func move(_ cls: BindingClass) -> String { "controls.\(cls.rawValue).move" }

    // The dialogs, drawn in the screen (S3). While one is open, only its ids are offered.
    public static let chipChange = "controls.chip.change"
    public static let chipRemove = "controls.chip.remove"
    public static let chipResetRow = "controls.chip.resetRow"
    public static let chipCancel = "controls.chip.cancel"
    public static let captureList = "controls.capture.list"
    public static let captureCancel = "controls.capture.cancel"
    public static let listCancel = "controls.list.cancel"
    public static let warningUse = "controls.warning.use"
    public static let warningCancel = "controls.warning.cancel"
    public static let confirmReset = "controls.confirm.reset"
    public static let confirmCancel = "controls.confirm.cancel"
    public static func listItem(_ token: String) -> String { "controls.list.\(token)" }
    public static func conflict(_ offer: ControlBindings.ConflictOffer) -> String { "controls.conflict.\(offer.rawValue)" }

    /// The ids of an open dialog, in order (the first is where the cursor lands).
    public static func panel(_ panel: ControlsRemap.Panel, listTokens: [String] = []) -> [String] {
        switch panel {
        case .chip: return [chipChange, chipRemove, chipResetRow, chipCancel]
        case .capture: return [captureList, captureCancel]
        case .list: return listTokens.map(listItem) + [listCancel]
        case .warning: return [warningUse, warningCancel]
        case let .conflict(_, _, _, offers, _): return offers.map(conflict)
        case .confirmReset: return [confirmReset, confirmCancel]
        }
    }

    /// What the screen shows right now.
    public struct Screen: Equatable, Sendable {
        public var block: ControlsGuide.HowButtonsWork
        public var inputCount: Int
        public var input: ControlsGuide.Input
        public var options: [ControlsGuide.Option]
        /// The Mac's Shift warning is open under "Also scrub with Left Shift".
        public var shiftWarnOpen = false
        /// The section's remap rows (slice 2.8): the guide rows of a keyboard or controller section
        /// that the player can change, or nil where the section is read-only (Touch).
        public var remapRows: [ControlsGuide.Row]?
        public var remapClass: BindingClass = .kbm
        /// Move shows its four direction rows (K8).
        public var moveOpen = false
        /// The Controller section's "Swap sticks" row.
        public var swapSticks = false
        /// The Controller section's "Button names" row (K10).
        public var buttonNames = false
        /// The Keyboard & Mouse section's "Right-hand keys" row (DESIGN-212 §6), shown under the new defaults.
        public var preset = false
        /// The open dialog and, for the list, its choices.
        public var panel: ControlsRemap.Panel?
        public var listTokens: [String] = []

        public init(block: ControlsGuide.HowButtonsWork, inputCount: Int, input: ControlsGuide.Input, options: [ControlsGuide.Option]) {
            self.block = block
            self.inputCount = inputCount
            self.input = input
            self.options = options
        }
    }

    /// Every control's id, in focus order. An open dialog offers only its own ids.
    public static func ordered(_ s: Screen) -> [String] {
        if let panel = s.panel { return Self.panel(panel, listTokens: s.listTokens) }
        var ids: [String] = []
        if s.block.scrub != nil { ids.append(howScrub) }
        if s.block.floss != nil { ids.append(howFloss) }
        if s.block.surge != nil { ids.append(howSurge) }
        if s.inputCount > 1 { ids.append(switcher) }
        ids.append(tutorial)
        let cls = s.remapClass
        for row in s.remapRows ?? [] {
            switch row {
            case .move:
                ids.append(move(cls))
                if s.moveOpen { ids += [ControlAction.moveUp, .moveDown, .moveLeft, .moveRight].map { Self.row(cls, $0) } }
            case let .action(action, _, _):
                ids.append(Self.row(cls, action))
            case .fixed, .touch:
                break
            }
        }
        for option in s.options where option != .steer {
            ids.append(Self.option(option))
            if option == .leftShift && s.shiftWarnOpen { ids += [leftShiftUse, leftShiftCancel] }
        }
        if s.swapSticks { ids.append(swapSticks) }
        if s.buttonNames { ids.append(buttonNames) }
        // "Right-hand keys" sits after the options and before the resets (DESIGN-212 §6).
        if s.preset { ids.append(preset) }
        if s.remapRows != nil { ids += [resetInput, resetAll] }
        return ids
    }
}
