import Foundation

/// The stage's controls runtime (slice 2.4; DESIGN §2.5, §2.10, §2.11): the one owner of the live
/// table, the resolver and the legend signals for a native stage. Pure and main-actor only: the app
/// keeps one (the Mac's scene controller), every adapter reports physical presses here (the AppKit
/// keyboard on lane `appkit`, the other mouse buttons on `mouse`, the controller on `pad`), and the
/// HUD, the tutorial and the Controls screen read the same table from it.
///
/// The table is always `ControlBindings.effectiveTable(ControlModel.parse(stored), platform,
/// ControlModel.defaultsVersion)`, so slice 2.12 flips the stage, the legends and the screen at once.
///
/// The render thread never sees this type (A24r): `takeUpdate()` gives the plain `ControlMailbox`
/// values to merge under the stage-input lock, and whether that mailbox must be cleared first (after
/// a let-go, so an edge already published but not yet taken is dropped with it).
public struct StageControls: Sendable {
    public let platform: ControlPlatform
    public let version: ControlModel.Version
    public private(set) var model: ControlModel
    public private(set) var table: BindingTable
    public private(set) var resolver: ControlResolver

    // MARK: Legend signals (§2.10; read by 2.5's legends)

    /// The last gameplay press came from the controller (else from the keyboard or mouse).
    public private(set) var lastGameplayFromPad = false
    /// The last move token pressed was an arrow key (else W A S D or the D-pad).
    public private(set) var lastMoveWasArrow = false
    /// When the pointer last pressed or dragged in the stage (milliseconds on the caller's clock).
    public private(set) var lastPointerMs: Double?
    /// A keyboard or controller press happened since the stage was mounted ("in use", 2.5's goal line).
    public private(set) var keysInUse = false

    // MARK: Controller sticks

    /// The sticks after their dead zones, as the adapter last reported them.
    public private(set) var analog = ControlResolver.Analog()
    /// After a let-go the sticks count as centred until the adapter reports them centred once: a stick
    /// held through a pause stays still on Resume until it is let go and pushed again.
    private var sticksLatched = false
    private var needsClear = false

    /// The class of the last token that raised toggleAutoScrub (DESIGN-212 §2.2a): RB writes the
    /// controller's mode, a key or mouse button bound to the action the keyboard's.
    private var lastToggleClass: BindingClass = .kbm

    public init(stored raw: String?, platform: ControlPlatform, version: ControlModel.Version = ControlModel.defaultsVersion) {
        self.platform = platform
        self.version = version
        let model = ControlModel.parse(raw, version: version)
        self.model = model
        let table = ControlBindings.effectiveTable(model, platform: platform, version: version)
        self.table = table
        self.resolver = ControlResolver(table: table, settings: Self.settings(model))
    }

    /// The resolver's settings from a model: the hold options (2.6) in force, each class's scrub mode
    /// (DESIGN-212 §2.2a) included.
    public static func settings(_ model: ControlModel) -> ControlResolver.Settings {
        ControlResolver.Settings(scrubMode: model.scrubMode, flossMode: model.flossMode, surgeMode: model.surgeMode, padScrubMode: model.padScrubMode)
    }

    /// The table a stored value gives on a platform under the defaults in force. The Controls screen
    /// and the legends read this, so they never disagree with the game.
    public static func table(stored raw: String?, platform: ControlPlatform, version: ControlModel.Version = ControlModel.defaultsVersion) -> BindingTable {
        ControlBindings.effectiveTable(ControlModel.parse(raw, version: version), platform: platform, version: version)
    }

    public var settings: ControlResolver.Settings { resolver.settings }

    /// The defaults in force for a stored model: today's (legacy) until 2.12, then the stored preset's.
    /// They say what may never be empty, and whether right-click has a slot at all.
    public static func defaultsTable(model: ControlModel, platform: ControlPlatform, version: ControlModel.Version = ControlModel.defaultsVersion) -> BindingTable {
        ControlBindings.defaults(version == .v2 ? (model.preset == .jkl ? .jkl : .lsemi) : .legacy, platform)
    }

    /// The defaults in force for the live model.
    public var defaultsTable: BindingTable { Self.defaultsTable(model: model, platform: platform, version: version) }

    /// Right-click Flosses by itself toward the pointer (the m:2 gap): the live table leaves it unbound
    /// and the defaults in force give it no slot (today's). The 2.12 defaults list it as a Floss slot,
    /// so the flip ends the fallback with no adapter edit.
    public var rightClickFallsBackToFloss: Bool {
        ControlBindings.rightClickFallsBackToFloss(table: table, defaults: defaultsTable)
    }

    /// The action a token is bound to in the live table, or nil.
    public func action(_ token: String) -> ControlAction? { resolver.action(token) }

    // MARK: Table changes

    /// A setting the player changed that takes effect at once and keeps every hold (the Ship 1 toggles:
    /// auto-scrub, Left Shift; a Left Shift already down starts scrubbing). Publish afterwards.
    public mutating func retable(stored raw: String?) {
        model = ControlModel.parse(raw, version: version)
        table = ControlBindings.effectiveTable(model, platform: platform, version: version)
        resolver.retable(table, settings: Self.settings(model))
    }

    /// A new table from an edit (remap rows, 2.8): lets go of everything. Publish afterwards.
    public mutating func setTable(stored raw: String?) {
        model = ControlModel.parse(raw, version: version)
        table = ControlBindings.effectiveTable(model, platform: platform, version: version)
        resolver.setTable(table, settings: Self.settings(model))
        letGoSticks()
    }

    // MARK: Presses

    private static let arrowTokens: Set<String> = ["k:79", "k:80", "k:81", "k:82"]
    private static let moveActions: Set<ControlAction> = [.moveUp, .moveDown, .moveLeft, .moveRight]

    /// A press of a physical token on a lane (`fresh`: not a key repeat; for the pad, seen released
    /// since its baseline). `aim` is the controller's right stick at the press, for a Floss. Returns
    /// the immediate actions (pause, controlsOverlay, toggleAutoScrub) to act on now.
    public mutating func press(_ token: String, lane: ControlLane, fresh: Bool, aim: Vec2? = nil) -> [ImmediateAction] {
        let out = resolver.press(token, lane: lane, fresh: fresh, aim: aim)
        if out.contains(.pause) { letGoSticks() } // the resolver let go of everything with the pause
        if out.contains(.toggleAutoScrub) { lastToggleClass = ControlResolver.tokenClass(token) }
        if fresh, let action = resolver.action(token), action.scope == .stage {
            lastGameplayFromPad = lane == .pad
            keysInUse = keysInUse || lane == .pad || lane == .appkit || lane == .gckeyboard || lane == .uipress
            if Self.moveActions.contains(action) { lastMoveWasArrow = Self.arrowTokens.contains(token) }
        }
        return out
    }

    public mutating func release(_ token: String, lane: ControlLane) {
        resolver.release(token, lane: lane)
    }

    /// A polled lane (the pad) attaches or recovers with these tokens down: none fires until released.
    public mutating func baseline(_ lane: ControlLane, downTokens: [String]) {
        resolver.baseline(lane, downTokens: downTokens)
    }

    /// The pad is armed again (every control seen at rest): no token on the lane waits any longer.
    public mutating func rearm(_ lane: ControlLane, tokens: [String]) {
        for token in tokens { resolver.release(token, lane: lane) }
    }

    /// The left stick (move) and right stick (aim) after their dead zones.
    public mutating func setSticks(move: Vec2, aim: Vec2) {
        if sticksLatched {
            guard move == .zero, aim == .zero else { return }
            sticksLatched = false
        }
        if move != .zero || aim != .zero { lastGameplayFromPad = true }
        analog = ControlResolver.Analog(stickX: move.x, stickZ: move.z, aimX: aim.x, aimZ: aim.z, aimLive: aim != .zero)
    }

    /// The pointer pressed or dragged in the stage (the legend shows mouse slots for a while).
    public mutating func notePointer(nowMs: Double) {
        lastPointerMs = nowMs
        lastGameplayFromPad = false
    }

    /// The legend scheme now (§2.10).
    public func legendScheme(nowMs: Double) -> ControlLegend.Scheme {
        ControlLegend.scheme(lastGameplayFromPad: lastGameplayFromPad, lastMoveWasArrow: lastMoveWasArrow, lastPointerMs: lastPointerMs, nowMs: nowMs)
    }

    // MARK: Let-go (§5.6)

    /// Every let-go trigger: the held set, the toggle latch, every level and pending edge, the sticks.
    public mutating func letGo() {
        resolver.letGo()
        letGoSticks()
    }

    /// One lane goes on its own (the keyboard lost focus; the controller was suspended).
    public mutating func letGo(lane: ControlLane) {
        resolver.letGo(lane: lane)
        if lane == .pad {
            analog = ControlResolver.Analog()
            sticksLatched = true
        }
    }

    /// Edges only this lane raised since the last publish are dropped; its holds stay (a right-click
    /// bound to Floss fires through its own aimed request, not a second mailbox edge).
    public mutating func dropEdges(lane: ControlLane) {
        resolver.dropEdges(lane: lane)
    }

    private mutating func letGoSticks() {
        analog = ControlResolver.Analog()
        sticksLatched = true
        needsClear = true
    }

    /// A new stage: the "in use" signal starts again (the legend signals otherwise carry on).
    public mutating func stageMounted() {
        keysInUse = false
    }

    public mutating func setPaused(_ paused: Bool) {
        resolver.setPaused(paused)
    }

    /// The toggleAutoScrub action (§2.7): the stored value to write, and the new scrub mode of the
    /// class toggled, after `resetScrub` (never a let-go), under this stage's version. The class is
    /// `cls`, or else that of the last token that raised the action (DESIGN-212 §2.2a: RB writes the
    /// controller's mode). The caller stores the value and calls `retable` with it.
    public mutating func toggleAutoScrub(stored raw: String?, cls: BindingClass? = nil) -> (raw: String, scrubMode: ScrubMode) {
        resolver.toggleAutoScrub(stored: raw, version: version, cls: cls ?? lastToggleClass)
    }

    // MARK: Publish

    /// The update for the mailbox and whether the mailbox must be cleared before it is merged. The
    /// caller does both under the stage-input lock: `if clear { mb.clear() }; mb.merge(update)`.
    public mutating func takeUpdate() -> (clear: Bool, update: ControlMailbox) {
        var update = ControlMailbox()
        resolver.publish(into: &update, analog: analog)
        let clear = needsClear
        needsClear = false
        return (clear, update)
    }

    /// Publishes into a mailbox directly (tests and single-threaded callers).
    public mutating func publish(into mailbox: inout ControlMailbox) {
        let (clear, update) = takeUpdate()
        if clear { mailbox.clear() }
        mailbox.merge(update)
    }
}

extension ControlBindings {
    /// True when right-click should Floss by itself (the "m:2 gap", slice 2.2g-b): nothing in the table
    /// in force holds it, and the defaults in force give it no slot at all (today's legacy table).
    /// Under §4's defaults right-click is a Floss slot, so the table plays it, and a player who removed
    /// it keeps it removed. Twin of the web's `rightClickFallsBackToFloss` (src/engine/rightClickFloss.ts).
    public static func rightClickFallsBackToFloss(table: BindingTable, defaults: BindingTable) -> Bool {
        let rightClick = "m:2"
        return !table.kbm.values.contains { $0.contains(rightClick) } && !defaults.kbm.values.contains { $0.contains(rightClick) }
    }

    /// The Mac's `NSEvent.buttonNumber` as a mouse token (§2.3, A26): 1 (right) → m:2, 2 (middle) →
    /// m:1, 3 → m:3, 4 → m:4. The left button (0) is fixed (drag to steer and scrub), and buttons past
    /// 4 are not tokens. The Mac allows m:3 and m:4; only the web refuses them.
    public static func macMouseToken(buttonNumber: Int) -> String? {
        switch buttonNumber {
        case 1: "m:2"
        case 2: "m:1"
        case 3: "m:3"
        case 4: "m:4"
        default: nil
        }
    }
}
