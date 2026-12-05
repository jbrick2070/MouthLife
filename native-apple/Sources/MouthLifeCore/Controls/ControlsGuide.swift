import Foundation

/// The Controls screen's content model (DESIGN §2.13, K1a; twin: src/engine/controls/controlsGuide.ts),
/// pinned by tests/fixtures/controlBindings.json, guide (A35).
///
/// Which inputs a device shows, the one the screen opens on, each input's status line, the shared
/// "How buttons work" block, the action rows in their groups and the options per input. No strings:
/// rows carry actions, tokens and ids, and the screens turn them into words with the label provider.
/// An empty token list reads "Not set".
public enum ControlsGuide {
    public enum Input: String, Sendable, CaseIterable { case touch, kbm, pad }
    public enum Platform: String, Sendable { case iphone, ipad, mac, web }

    public struct Env: Equatable, Sendable {
        public var platform: Platform
        /// Web: `(pointer: coarse)`, `(pointer: fine)` and `navigator.maxTouchPoints`.
        public var coarse = false
        public var fine = true
        public var maxTouchPoints = 0
        /// A keyboard has been seen (web: a keydown; iOS: `GCKeyboard.coalesced`).
        public var keyboardSeen = false
        /// The connected controller's name, or nil.
        public var padName: String?
        public var lastGameplayInput: Input?
        /// iOS: the keyboard (3.3) and controller (3.4) sections have landed.
        public var iosKeyboard = false
        public var iosController = false

        public init(platform: Platform) { self.platform = platform }
    }

    public enum Status: String, Sendable { case noKeyboard, noController, padName }

    public struct InputEntry: Equatable, Sendable {
        public let input: Input
        public let status: Status?
    }

    private static func isIOS(_ p: Platform) -> Bool { p == .iphone || p == .ipad }

    /// Every input the platform supports, in switcher order, with its status line.
    public static func inputs(_ env: Env) -> [InputEntry] {
        let padStatus: Status = env.padName == nil ? .noController : .padName
        var out: [InputEntry] = []
        if isIOS(env.platform) {
            out.append(.init(input: .touch, status: nil))
            if env.iosKeyboard { out.append(.init(input: .kbm, status: env.keyboardSeen ? nil : .noKeyboard)) }
            if env.iosController { out.append(.init(input: .pad, status: padStatus)) }
        } else if env.platform == .mac {
            out.append(.init(input: .kbm, status: nil))
            out.append(.init(input: .pad, status: padStatus))
        } else {
            if env.maxTouchPoints > 0 { out.append(.init(input: .touch, status: nil)) }
            let touchOnly = env.coarse && !env.fine
            out.append(.init(input: .kbm, status: touchOnly && !env.keyboardSeen ? .noKeyboard : nil))
            out.append(.init(input: .pad, status: padStatus))
        }
        return out
    }

    /// The input the screen opens on: the last gameplay input, else Touch on touch-first devices,
    /// else Keyboard & Mouse.
    public static func opensOn(_ env: Env) -> Input {
        let offered = inputs(env).map(\.input)
        if let last = env.lastGameplayInput, offered.contains(last) { return last }
        let touchFirst = isIOS(env.platform) || (env.platform == .web && env.coarse && !env.fine)
        if touchFirst, offered.contains(.touch) { return .touch }
        return offered.contains(.kbm) ? .kbm : offered[0]
    }

    public struct HowButtonsWork: Equatable, Sendable {
        public struct Choice<Mode: Equatable & Sendable>: Equatable, Sendable {
            public let choices: [Mode]
            public let value: Mode
        }
        /// The Scrub choice, or nil where only the touch line shows (iOS before 3.3/3.4).
        public let scrub: Choice<ScrubMode>?
        /// The Floss choice (2.6), nil where Scrub is.
        public let floss: Choice<FlossMode>?
        /// The Surge choice (2.6), nil where Scrub is and while "Fire when full" is held back (A8).
        public let surge: Choice<SurgeMode>?
        /// "Touch scrubs while you hold."
        public let touchLine: Bool
    }

    /// The shared block above the switcher: Scrub "Hold · Tap on, tap off · Automatic", Floss
    /// "Tap · Hold to repeat" and Surge "Press · Fire when full" (2.6; Surge only while
    /// `surgeAutoFireAvailable`, A8). Twin: `howButtonsWork` in controlsGuide.ts.
    public static func howButtonsWork(_ env: Env, input: Input, scrubMode: ScrubMode, flossMode: FlossMode = .tap,
                                      surgeMode: SurgeMode = .press,
                                      surgeAutoFireAvailable: Bool = ControlModel.surgeAutoFireAvailable) -> HowButtonsWork {
        let iosTouchOnly = isIOS(env.platform) && !env.iosKeyboard && !env.iosController
        if iosTouchOnly { return HowButtonsWork(scrub: nil, floss: nil, surge: nil, touchLine: input == .touch) }
        return HowButtonsWork(
            scrub: .init(choices: [.hold, .toggle, .auto], value: scrubMode),
            floss: .init(choices: [.tap, .repeat], value: flossMode),
            surge: surgeAutoFireAvailable
                ? .init(choices: [.press, .autoFire], value: ControlModel.surgeModeInForce(surgeMode, available: true))
                : nil,
            touchLine: input == .touch
        )
    }

    public enum TouchID: String, Sendable { case touchSteer, touchFloss, touchZip, touchSurge, touchScan, touchPause, touchDuo }
    public enum FixedID: String, Sendable { case mouseDrag, mouseDoubleClick, stickMove, stickAim }
    public enum Stick: String, Sendable { case left, right }

    public enum Row: Equatable, Sendable {
        /// Move: one guide row; tokens for moveUp, moveDown, moveLeft, moveRight; the stick on the controller.
        case move(tokens: [ControlAction: [String]], stick: Stick?)
        /// An action and its chips; `scrubsWhileYouMove` with Automatic on.
        case action(ControlAction, tokens: [String], scrubsWhileYouMove: Bool)
        case fixed(FixedID, stick: Stick?)
        /// A touch row; `steer` on the web says whether dragging on the tooth steers.
        case touch(TouchID, steer: Bool?)
    }

    public enum Group: String, Sendable { case play, game }

    public struct Options: Sendable {
        public var platform: Platform
        public var table: BindingTable
        public var scrubMode: ScrubMode = .hold
        public var swapSticks = false
        public var steer = false
        public var duoFoldSeen = false
        public init(platform: Platform, table: BindingTable) {
            self.platform = platform
            self.table = table
        }
    }

    /// The action rows of one input: Play (Move, Scrub, Floss, Surge, Scan), then Game.
    public static func rows(_ input: Input, _ o: Options) -> [(group: Group, rows: [Row])] {
        if input == .touch {
            var rows: [Row] = [.touch(.touchSteer, steer: o.platform == .web ? o.steer : nil)]
            rows += [TouchID.touchFloss, .touchZip, .touchSurge, .touchScan, .touchPause].map { .touch($0, steer: nil) }
            if o.platform == .iphone, o.duoFoldSeen { rows.append(.touch(.touchDuo, steer: nil)) }
            return [(.play, rows)]
        }
        let cls: BindingClass = input == .pad ? .pad : .kbm
        let moves: [ControlAction] = [.moveUp, .moveDown, .moveLeft, .moveRight]
        let moveTokens = Dictionary(uniqueKeysWithValues: moves.map { ($0, o.table[cls, $0]) })
        let moveStick: Stick = o.swapSticks ? .right : .left
        let aimStick: Stick = o.swapSticks ? .left : .right
        func action(_ a: ControlAction) -> Row {
            .action(a, tokens: o.table[cls, a], scrubsWhileYouMove: a == .scrub && o.scrubMode == .auto)
        }
        var play: [Row] = [.move(tokens: moveTokens, stick: input == .pad ? moveStick : nil)]
        play += [ControlAction.scrub, .floss, .surge, .scan].map(action)
        play += input == .pad
            ? [.fixed(.stickMove, stick: moveStick), .fixed(.stickAim, stick: aimStick)]
            : [.fixed(.mouseDrag, stick: nil), .fixed(.mouseDoubleClick, stick: nil)]
        var game: [ControlAction] = [.pause, .controlsOverlay, .toggleAutoScrub]
        if o.platform == .web { game += [.mute, .fullscreen] }
        return [(.play, play), (.game, game.map(action))]
    }

    public enum Option: String, Sendable { case steer, leftHanded, leftShift }

    /// The option rows 2.2g shows per input (2.6-2.9 add theirs).
    public static func options(_ input: Input, platform: Platform, duoFoldSeen: Bool) -> [Option] {
        switch input {
        case .touch:
            if platform == .web { return [.steer] }
            return platform == .iphone && duoFoldSeen ? [.leftHanded] : []
        case .kbm: return platform == .mac || platform == .web ? [.leftShift] : []
        case .pad: return []
        }
    }

    /// K4: dragging on the tooth steers when stored on; when unset (auto), on a coarse pointer.
    public static func steerEnabled(stored: String?, coarse: Bool) -> Bool {
        stored == "on" || (stored != "off" && coarse)
    }
}
