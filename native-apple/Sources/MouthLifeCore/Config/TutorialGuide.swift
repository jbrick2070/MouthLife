import Foundation

// The How to Play guide: twelve short cards, one idea each, illustrated with real pictures of the
// game (`src/assets/guide/`, photographed from the running game and bundled as the `guide` folder).
//
// Shared word for word with the web edition (`src/config/tutorial.ts`), so both editions teach the
// same thing and use the same translations. Change them together.

public enum TutorialPageId: String, CaseIterable, Identifiable, Sendable {
    case home
    case brush
    case dive
    case cleaner
    case buttons
    case floss
    case surge
    case scan
    case enemies
    case helpers
    case cities
    case ready

    public var id: String { rawValue }
}

/// How the player is controlling the game right now.
public enum TutorialInputScheme: String, CaseIterable, Sendable {
    case touch
    case mouse
    case keys
    case pad
}

/// What a keycap stands for (2.5, twin of the web's 2.3c `TutorialKeyRef`): an action, whose key or
/// button the guide reads from the live table, the layout and the controller's family; `move` is the
/// four move keys, or the move stick. No key or button name is written here (§2.9 item 8).
/// `toggleAutoScrub` is the controller's RB (DESIGN-212 G1).
public enum TutorialKeyRef: String, CaseIterable, Sendable {
    case move
    case scrub
    case floss
    case surge
    case scan
    case pause
    case toggleAutoScrub

    /// The action whose legend slot the keycap shows; nil for `move` (the four keys, or the stick).
    public var action: ControlAction? {
        switch self {
        case .move: nil
        case .scrub: .scrub
        case .floss: .floss
        case .surge: .surge
        case .scan: .scan
        case .pause: .pause
        case .toggleAutoScrub: .toggleAutoScrub
        }
    }
}

public struct TutorialControlHint: Equatable, Sendable {
    /// Drawn as keycaps on the keyboard and controller guides (`StageLegend.tutorialKeycaps`).
    public let caps: [TutorialKeyRef]
    public let label: String
    /// Not drawn when its keycaps come back empty (the action has no key or button in the table).
    public let optional: Bool

    public init(caps: [TutorialKeyRef] = [], label: String, optional: Bool = false) {
        self.caps = caps
        self.label = label
        self.optional = optional
    }
}

/// A picture card's hint as the guide draws it: its live keycaps (none on touch and mouse) and words.
public struct TutorialDrawnHint: Equatable, Sendable {
    public let keys: [StageLegend.Keycap]
    public let label: String

    public init(keys: [StageLegend.Keycap], label: String) {
        self.keys = keys
        self.label = label
    }
}

/// One line of a field-guide card: a real close-up, its name, and what to do about it.
public struct TutorialRow: Equatable, Identifiable, Sendable {
    /// Picture name in the bundled `guide` folder (no extension).
    public let image: String
    public let name: String
    public let tip: String

    public var id: String { image }

    public init(image: String, name: String, tip: String) {
        self.image = image
        self.name = name
        self.tip = tip
    }
}

/// The on-screen controls a dive uses.
public enum TutorialButtonAction: String, CaseIterable, Sendable {
    case move
    case floss
    case surge
    case scan
    case pause
}

public struct TutorialButtonRow: Equatable, Identifiable, Sendable {
    public let action: TutorialButtonAction
    public let name: String
    public let tip: String

    public var id: String { action.rawValue }

    public init(action: TutorialButtonAction, name: String, tip: String) {
        self.action = action
        self.name = name
        self.tip = tip
    }
}

public struct TutorialPage: Equatable, Identifiable, Sendable {
    public let id: TutorialPageId
    public let title: String
    public let body: String
    /// The hints for each scheme; for a card that depends on the scrub mode, the Hold ones.
    public let controls: [TutorialInputScheme: [TutorialControlHint]]
    /// Keyboard and controller hints that change with the scrub mode in force (the Dive card).
    public let scrubControls: [TutorialInputScheme: [ScrubMode: [TutorialControlHint]]]
    /// Real pictures shown one after another, like a flipbook. None = a drawn picture.
    public let frames: [String]
    /// Field-guide rows (Troublemakers, Helpers).
    public let rows: [TutorialRow]
    /// Control rows (Your controls). The picture for each depends on the device in use.
    public let buttonRows: [TutorialButtonRow]

    public init(
        id: TutorialPageId,
        title: String,
        body: String,
        controls: [TutorialInputScheme: [TutorialControlHint]],
        scrubControls: [TutorialInputScheme: [ScrubMode: [TutorialControlHint]]] = [:],
        frames: [String] = [],
        rows: [TutorialRow] = [],
        buttonRows: [TutorialButtonRow] = []
    ) {
        self.id = id
        self.title = title
        self.body = body
        self.controls = controls
        self.scrubControls = scrubControls
        self.frames = frames
        self.rows = rows
        self.buttonRows = buttonRows
    }

    /// True for the cards that are a list (field guides, controls) rather than one big picture.
    public var isList: Bool {
        !rows.isEmpty || !buttonRows.isEmpty
    }
}

public enum TutorialGuide {
    /// The Home screen offers the guide on this many launches, then leaves it to the ? button.
    public static let maxOffers = 3

    /// Raise this to offer the guide again to everyone, players who already saw or opened it
    /// included. 2 (November 2026): the owner wanted the guide back in front of players.
    /// 3 (2.12): the keys and auto-scrub changed; offered again once in place of the dropped notice.
    /// Web twin: `TUTORIAL_EDITION`.
    public static let edition = 3

    /// Progress saved under an earlier edition starts over, so the new one is offered again.
    public static func progress(offers: Int, opened: Bool, savedEdition: Int) -> TutorialProgress {
        // an edition never written means the first one
        let saved = savedEdition > 0 ? savedEdition : 1
        return saved < edition ? TutorialProgress() : TutorialProgress(offers: offers, opened: opened)
    }

    /// Words on the guide's own buttons and on the Home screen offer.
    public enum Copy {
        public static let buttonLabel = "How to Play"
        public static let skip = "Skip"
        public static let back = "Back"
        public static let next = "Next"
        public static let done = "Done"
        public static let replayDemo = "Play the demo again"
        public static let offerTitle = "How to play"
        public static let offerBody = "A one-minute guide to the games and controls."
        public static let offerAccept = "Show me"
        public static let offerDecline = "Not Now"
        // slice 2.2g-d: the links to the Controls screen (the buttons card and the closing card)
        public static let seeAllControls = "See all controls"
        public static let changeControlsAnyTime = "Change controls any time from Pause."
    }

    private static func all(_ hints: [TutorialControlHint]) -> [TutorialInputScheme: [TutorialControlHint]] {
        [.touch: hints, .mouse: hints, .keys: hints, .pad: hints]
    }

    private static let rubAndTurn: [TutorialControlHint] = [
        TutorialControlHint(label: "Rub the teeth"),
        TutorialControlHint(label: "Drag beside them to turn")
    ]
    private static let handsFree: [TutorialControlHint] = [
        TutorialControlHint(label: "Hands-free: just follow along"),
        TutorialControlHint(label: "Any toothbrush works, electric too")
    ]
    private static let dragOnTooth: [TutorialControlHint] = [
        TutorialControlHint(label: "Drag on the tooth")
    ]
    private static let goldGlow: [TutorialControlHint] = [
        TutorialControlHint(label: "It glows gold when Surge is ready")
    ]
    private static let pickACity: [TutorialControlHint] = [
        TutorialControlHint(label: "Pick a city on the Home screen")
    ]
    private static let findAgain: [TutorialControlHint] = [
        TutorialControlHint(label: "Tap ? on Home to see this again")
    ]
    // The Dive card's keyboard and controller hints, by the scrub mode in force for that class
    // (DESIGN-212 G1, twin of the web's DIVE_KEYS and DIVE_PAD): Hold teaches the scrub key held,
    // Tap on, tap off its latch, and auto-scrub that moving scrubs. The controller also names its
    // Auto-scrub on/off button (RB by default) in every mode, and drops it when nothing is bound to
    // it. Every label is an existing, translated string.
    private static let move = TutorialControlHint(caps: [.move], label: "Move")
    private static let autoScrubButton = TutorialControlHint(caps: [.toggleAutoScrub], label: "Auto-scrub on/off", optional: true)
    private static let diveKeys: [ScrubMode: [TutorialControlHint]] = [
        .hold: [move, TutorialControlHint(caps: [.scrub], label: "Hold to scrub")],
        .toggle: [move, TutorialControlHint(caps: [.scrub], label: "Tap on, tap off")],
        .auto: [TutorialControlHint(caps: [.move], label: "Scrubs while you move")]
    ]
    private static let divePad: [ScrubMode: [TutorialControlHint]] = diveKeys.mapValues { $0 + [autoScrubButton] }

    public static let pages: [TutorialPage] = [
        TutorialPage(
            id: .home,
            title: "Welcome home",
            body: "This is your mouth. Rub the teeth to polish them, then pick a game at the bottom.",
            controls: all(rubAndTurn),
            frames: ["home"]
        ),
        TutorialPage(
            id: .brush,
            title: "2-Min Brush",
            body: "Brush your real teeth where the glow shows. A chime means move on. Floss comes next, and a rinse if it is on in Settings.",
            controls: all(handsFree),
            frames: ["brush-1", "brush-2"]
        ),
        TutorialPage(
            id: .dive,
            title: "Dive",
            body: "Steer the tiny ship over a giant tooth and scrub off the plaque. Clean 90% to win.",
            controls: [
                .touch: dragOnTooth,
                .mouse: dragOnTooth,
                .keys: diveKeys[.hold]!,
                .pad: divePad[.hold]!
            ],
            scrubControls: [.keys: diveKeys, .pad: divePad],
            frames: ["dive-1", "dive-2", "dive-3"]
        ),
        TutorialPage(
            id: .cleaner,
            title: "Meet HYDRA-1",
            body: "Your tooth-cleaning ship. The brush on its nose scrubs, and its spools shoot floss through tight gaps.",
            controls: all(goldGlow),
            frames: ["cleaner"]
        ),
        TutorialPage(
            id: .buttons,
            title: "Your controls",
            body: "Four tools clean every tooth.",
            controls: [:],
            buttonRows: [
                TutorialButtonRow(action: .move, name: "Move and scrub", tip: "Steer the ship over the plaque."),
                TutorialButtonRow(action: .floss, name: "Floss", tip: "Shoots thread through tight gaps."),
                TutorialButtonRow(action: .surge, name: "Surge", tip: "A big wave. It fills as you scrub."),
                TutorialButtonRow(action: .scan, name: "Dye Scan", tip: "Shows the plaque you missed."),
                TutorialButtonRow(action: .pause, name: "Pause", tip: "Take a break any time.")
            ]
        ),
        TutorialPage(
            id: .floss,
            title: "Floss",
            body: "Floss cleans the narrow gaps between teeth, where the brush can’t reach.",
            controls: [
                .touch: [TutorialControlHint(label: "Double-tap, or tap FLOSS")],
                .mouse: [TutorialControlHint(label: "Double-click, or click FLOSS")],
                .keys: [TutorialControlHint(caps: [.floss], label: "or right-click")],
                .pad: [TutorialControlHint(caps: [.floss], label: "Fire floss")]
            ],
            frames: ["floss-1", "floss-2", "floss-3"]
        ),
        TutorialPage(
            id: .surge,
            title: "Fluoride Surge",
            body: "Scrubbing fills the Surge meter. At 100%, fire a big wave that washes plaque and acid away.",
            controls: [
                .touch: [TutorialControlHint(label: "Tap SURGE at 100%")],
                .mouse: [TutorialControlHint(label: "Click SURGE at 100%")],
                .keys: [TutorialControlHint(caps: [.surge], label: "Fire at 100%")],
                .pad: [TutorialControlHint(caps: [.surge], label: "Fire at 100%")]
            ],
            frames: ["surge-1", "surge-2", "surge-3"]
        ),
        TutorialPage(
            id: .scan,
            title: "Dye Scan",
            body: "Pink dye shows the plaque you missed.",
            controls: [
                .touch: [TutorialControlHint(label: "Tap SCAN")],
                .mouse: [TutorialControlHint(label: "Click SCAN")],
                .keys: [TutorialControlHint(caps: [.scan], label: "Show the dye")],
                .pad: [TutorialControlHint(caps: [.scan], label: "Show the dye")]
            ],
            frames: ["scan-1", "scan-2"]
        ),
        TutorialPage(
            id: .enemies,
            title: "Troublemakers",
            body: "Know them when you see them.",
            controls: [:],
            rows: [
                TutorialRow(image: "t-plaque", name: "Plaque", tip: "Sticky yellow film. Scrub it off."),
                TutorialRow(image: "t-sugar", name: "Sugar crystal", tip: "It makes slimes. Floss shatters it."),
                TutorialRow(image: "t-slime", name: "Slime", tip: "Leaves plaque and acid. Scrub or floss it."),
                TutorialRow(image: "t-acid", name: "Acid puddle", tip: "Slows you down. Surge washes it away."),
                TutorialRow(image: "t-dome", name: "Slime dome", tip: "Blocks the brush. Crack it with Floss or Surge.")
            ]
        ),
        TutorialPage(
            id: .helpers,
            title: "Helpers",
            body: "Good things to look for.",
            controls: [:],
            rows: [
                TutorialRow(image: "t-helper-asleep", name: "Sleeping helper germs", tip: "Clean around them to wake them."),
                TutorialRow(image: "t-helper-awake", name: "Awake helper germs", tip: "Wake them all to seal the zone."),
                TutorialRow(image: "t-seal", name: "Gold seal", tip: "A gold edge means the zone is sealed."),
                TutorialRow(image: "t-spring", name: "Saliva spring", tip: "Drive through it to wash acid away."),
                TutorialRow(image: "t-beacon", name: "Supply beacon", tip: "Grab it for a Surge boost.")
            ]
        ),
        TutorialPage(
            id: .cities,
            title: "New cities",
            body: "Each city has its own tooth and its own challenge. Win a dive, or earn Stamps with 2-Min Brush, to unlock the next one.",
            controls: all(pickACity),
            frames: ["cities"]
        ),
        TutorialPage(
            id: .ready,
            title: "You’re ready",
            body: "You can’t lose a tooth, so take your time. Not into the games? The brush, floss and rinse timer is fun on its own.",
            controls: all(findAgain)
        )
    ]

    /// The keycaps for a dive control on the buttons card (2.5, twin of the web's `tutorialButtonCaps`):
    /// the guide draws the live keys or buttons. Touch and mouse players get a picture of the real
    /// on-screen button instead. With auto-scrub in force the move row drops the scrub key, since
    /// moving scrubs (DESIGN-212 G1).
    public static func buttonCaps(for action: TutorialButtonAction, scrubMode: ScrubMode) -> [TutorialKeyRef] {
        switch action {
        case .move: scrubMode == .auto ? [.move] : [.move, .scrub]
        case .floss: [.floss]
        case .surge: [.surge]
        case .scan: [.scan]
        case .pause: [.pause]
        }
    }

    /// Every picture the guide uses, so a test can check the list against the web edition.
    public static var imageNames: [String] {
        var seen: [String] = []
        for page in pages {
            for name in page.frames + page.rows.map(\.image) where !seen.contains(name) {
                seen.append(name)
            }
        }
        return seen
    }

    public static func pageIndex(of id: TutorialPageId) -> Int {
        pages.firstIndex { $0.id == id } ?? 0
    }

    /// Control hints for one card, for the scrub mode in force for the scheme's class (the keyboard's
    /// for keys, the controller's for pad; touch and mouse ignore it). Unknown schemes fall back to
    /// touch, so a card is never blank by mistake. Web twin: `tutorialControlsFor`.
    public static func controls(for page: TutorialPage, scheme: TutorialInputScheme, scrubMode: ScrubMode) -> [TutorialControlHint] {
        if scheme == .keys || scheme == .pad, let byMode = page.scrubControls[scheme]?[scrubMode] { return byMode }
        return page.controls[scheme] ?? page.controls[.touch] ?? []
    }

    /// A picture card's hints as drawn, with the live keycaps of `legend` (2.5; none on touch and
    /// mouse). An optional hint whose keycaps come back empty is left out (DESIGN-212 G1: the
    /// controller's Auto-scrub on/off with nothing bound to it). Web twin: `tutorialHintsDrawn`.
    public static func drawnHints(for page: TutorialPage, scheme: TutorialInputScheme, scrubMode: ScrubMode, swapSticks: Bool,
                                  _ legend: StageLegend.Context) -> [TutorialDrawnHint] {
        controls(for: page, scheme: scheme, scrubMode: scrubMode).compactMap { hint in
            let keys = StageLegend.tutorialKeycapSlots(hint.caps, scheme: scheme, legend, swapSticks: swapSticks)
            return hint.optional && keys.isEmpty ? nil : TutorialDrawnHint(keys: keys, label: hint.label)
        }
    }

    /// The guide's cards for the input in use (`ControlsGuide.opensOn`, the Controls screen's rule, so
    /// the two screens never disagree; F5.1). Web twin: `tutorialSchemeFor`.
    public static func scheme(for input: ControlsGuide.Input) -> TutorialInputScheme {
        switch input {
        case .touch: .touch
        case .kbm: .keys
        case .pad: .pad
        }
    }

    /// Which picture of a flipbook to show at a given moment, and how visible each one is.
    /// Each picture holds for `holdSec`, then fades into the next over `fadeSec`.
    public static func flipbookOpacities(
        count: Int,
        elapsedSec: Double,
        holdSec: Double = 1.6,
        fadeSec: Double = 0.35
    ) -> [Double] {
        guard count > 0 else { return [] }
        guard count > 1, holdSec > 0, elapsedSec.isFinite else {
            return [1] + Array(repeating: 0, count: max(0, count - 1))
        }
        let period = holdSec * Double(count)
        var t = elapsedSec.truncatingRemainder(dividingBy: period)
        if t < 0 { t += period }
        let index = min(count - 1, Int(t / holdSec))
        let into = t - Double(index) * holdSec
        let fade = min(max(0, fadeSec), holdSec)
        // The next picture fades in over the last `fade` seconds of this one.
        let blend = fade > 0 ? max(0, (into - (holdSec - fade)) / fade) : 0
        var out = Array(repeating: 0.0, count: count)
        out[index] = 1
        out[(index + 1) % count] = max(out[(index + 1) % count], blend)
        return out
    }

    /// With motion off, the picture that best shows the action: the middle of three, else the last.
    public static func stillFrameIndex(count: Int) -> Int {
        if count >= 3 { return 1 }
        return max(0, count - 1)
    }
}

// MARK: - When to offer it

public struct TutorialProgress: Equatable, Sendable {
    /// Launches on which the offer has been shown.
    public var offers: Int
    /// True once the player has opened the guide, from the offer or the ? button.
    public var opened: Bool

    public init(offers: Int = 0, opened: Bool = false) {
        self.offers = max(0, min(TutorialGuide.maxOffers, offers))
        self.opened = opened
    }

    public var shouldOffer: Bool {
        !opened && offers < TutorialGuide.maxOffers
    }

    public func afterOffer() -> TutorialProgress {
        TutorialProgress(offers: offers + 1, opened: opened)
    }

    public func afterOpening() -> TutorialProgress {
        TutorialProgress(offers: offers, opened: true)
    }
}

/// Decides, for one launch of the app, whether the Home screen shows the offer.
/// The offer counts once per launch, and goes away for that launch as soon as the player answers
/// it or starts a game. Mirrors `TutorialGate` in the web edition.
public struct TutorialGate: Equatable, Sendable {
    public private(set) var progress: TutorialProgress
    public private(set) var isOfferVisible: Bool = false
    private var countedThisLaunch: Bool = false

    public init(progress: TutorialProgress = TutorialProgress()) {
        self.progress = progress
    }

    /// Call each time the Home screen appears. Returns true when `progress` changed and needs saving.
    @discardableResult
    public mutating func enterHome() -> Bool {
        guard !countedThisLaunch else { return false }
        countedThisLaunch = true
        guard progress.shouldOffer else { return false }
        isOfferVisible = true
        progress = progress.afterOffer()
        return true
    }

    public mutating func dismissOffer() {
        isOfferVisible = false
    }

    /// The player opened the guide: never offer it again. Returns true when `progress` needs saving.
    @discardableResult
    public mutating func markOpened() -> Bool {
        isOfferVisible = false
        guard !progress.opened else { return false }
        progress = progress.afterOpening()
        return true
    }
}

// MARK: - Drawing timing

/// Small pure helpers for the closing card's drawing (twinkles and a gentle pulse).
public enum TutorialMotion {
    /// Where a looping animation is in its cycle, from 0 up to (not including) 1.
    public static func loopPhase(elapsedSec: Double, periodSec: Double) -> Double {
        guard periodSec > 0, elapsedSec.isFinite else { return 0 }
        let p = (elapsedSec / periodSec).truncatingRemainder(dividingBy: 1)
        return p < 0 ? p + 1 : p
    }

    /// A soft 0 to 1 to 0 pulse, once per whole number of `x`.
    public static func twinkle(_ x: Double) -> Double {
        0.5 - 0.5 * cos(2 * Double.pi * x)
    }
}
