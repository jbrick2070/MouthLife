import Foundation

// Which screen owns the one controller now (slice 2.8b wiring; DESIGN §2.11, §2.13, §5.6; spike:
// docs/controls-2.8b-spike.md; pre-code nav §1.3). The app has a single pad owner
// (`StageGamepad`, on the Mac, iPad and iPhone); every element handler is set there, for one route at
// a time. This file is the pure part of that owner: the arbitration between its routes, the pause
// card's cursor ids, and the menu sample a route hands its screen's cursor. A change of route
// re-baselines the controller, so whatever is held across it needs a fresh press (§5.6).

/// The route the controller belongs to.
public enum PadRouteChoice: Equatable, Sendable {
    /// No one reads the controller (the app is in the background, a system window is in front, Home).
    case none
    /// A stage at play: presses go through the live table.
    case stage
    /// The mounted pause card: its cursor (Resume, Controls, Exit, the layout notice's buttons).
    case pauseCard
    /// The Controls screen whose window is key, from any entry (pause card, Settings, Home).
    case controls
}

/// What the app knows when it asks. Every field starts false.
public struct PadRouteFacts: Equatable, Sendable {
    /// The app is active and not resigning.
    public var appActive = false
    /// An app-modal window (an alert, an open panel) is up.
    public var modalWindow = false
    /// A Controls screen is showing and its window is key.
    public var controlsWindowKey = false
    /// The stage the viewport plays is the live one (not Home, a brush, a sheet or a finished stage).
    public var stageLive = false
    /// The stage's window is key with no sheet attached or opening.
    public var stageWindowKey = false
    /// A finale covers the stage.
    public var finale = false
    /// The pause card is mounted for this stage.
    public var pauseCardMounted = false
    /// The game is paused.
    public var paused = false
    /// The stage's controller was suspended (Escape, the HUD's pause on its way).
    public var stageSuspended = false

    public init() {}
}

public enum PadRoute {
    /// The one route that owns the controller now. The Controls screen wins over the card under it:
    /// with Controls open, Menu or B closes only Controls, and the card gets the pad back afterwards.
    public static func choose(_ f: PadRouteFacts) -> PadRouteChoice {
        guard f.appActive, !f.modalWindow else { return .none }
        if f.controlsWindowKey { return .controls }
        guard f.stageLive, f.stageWindowKey, !f.finale else { return .none }
        if f.pauseCardMounted { return f.paused ? .pauseCard : .none }
        guard !f.stageSuspended, !f.paused else { return .none }
        return .stage
    }
}

/// The pause card's cursor ids in focus order (the card's own order, top to bottom): the layout
/// notice's OK and "Change controls" while it shows, the Controls block's button, Resume and Exit.
public enum PauseCardIDs {
    public static let noticeOK = "pause.notice.ok"
    public static let noticeChange = "pause.notice.change"
    public static let controls = "pause.controls"
    public static let resume = "pause.resume"
    public static let exit = "pause.exit"

    public static func ordered(noticeShown: Bool) -> [String] {
        (noticeShown ? [noticeOK, noticeChange] : []) + [controls, resume, exit]
    }

    /// Where the cursor starts: the notice's OK while it shows, else Resume (where Return goes).
    public static func focus(noticeShown: Bool) -> String {
        noticeShown ? noticeOK : resume
    }
}

extension MenuPadSample {
    /// The menu reading of the stage sampler's view of the controller (the 16 standard values and the
    /// raw left stick, +Y up): the fixed menu buttons only, never the remap table.
    public init(_ sample: PadSampler.Sample, connected: Bool = true) {
        self.init(padValues: sample.values, stickX: sample.leftStick.x, stickY: sample.leftStick.z, connected: connected)
    }
}
