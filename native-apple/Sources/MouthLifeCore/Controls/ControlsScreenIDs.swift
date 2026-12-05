import Foundation

/// The Controls screen's cursor ids in focus order (DESIGN §2.13 "Focus and navigation", slice 2.8b,
/// K9): How buttons work, the switcher, the picture's tutorial button, the rows, the options, the
/// resets. The navigator moves over these ids (only those the screen has registered), so the order
/// is the screen model's, not the layout's.
public enum ControlsScreenIDs {
    public static let howScrub = "controls.how.scrub"
    public static let switcher = "controls.switcher"
    public static let tutorial = "controls.tutorial"
    public static let leftShiftUse = "controls.option.leftShift.use"
    public static let leftShiftCancel = "controls.option.leftShift.cancel"

    public static func option(_ option: ControlsGuide.Option) -> String { "controls.option.\(option.rawValue)" }

    /// What the screen shows right now.
    public struct Screen: Equatable, Sendable {
        public var block: ControlsGuide.HowButtonsWork
        public var inputCount: Int
        public var input: ControlsGuide.Input
        public var options: [ControlsGuide.Option]
        /// The Mac's Shift warning is open under "Also scrub with Left Shift".
        public var shiftWarnOpen = false

        public init(block: ControlsGuide.HowButtonsWork, inputCount: Int, input: ControlsGuide.Input, options: [ControlsGuide.Option]) {
            self.block = block
            self.inputCount = inputCount
            self.input = input
            self.options = options
        }
    }

    /// Every control's id, in focus order.
    public static func ordered(_ s: Screen) -> [String] {
        var ids: [String] = []
        if s.block.scrub != nil { ids.append(howScrub) }
        if s.inputCount > 1 { ids.append(switcher) }
        ids.append(tutorial)
        for option in s.options where option != .steer {
            ids.append(Self.option(option))
            if option == .leftShift && s.shiftWarnOpen { ids += [leftShiftUse, leftShiftCancel] }
        }
        return ids
    }
}
