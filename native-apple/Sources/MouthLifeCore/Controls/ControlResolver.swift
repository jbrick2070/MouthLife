import Foundation

/// An input lane: where a press of a physical token came from (DESIGN §2.5).
public enum ControlLane: String, Sendable, CaseIterable {
    case dom, mouse, pad, appkit, gckeyboard, uipress, pointer

    /// Polled lanes are unarmed for a token still down at a let-go until it is seen released.
    public var isPolled: Bool { self == .pad || self == .gckeyboard }
}

/// What a press asks the adapter to do at once, on the main thread.
public enum ImmediateAction: String, Sendable {
    case pause, controlsOverlay, toggleAutoScrub, mute, fullscreen
}

/// The controls resolver (DESIGN §2.5; twin: src/engine/controls/controlResolver.ts), pinned by
/// tests/fixtures/controlBindings.json, resolver and pad.
///
/// Main actor only, never the render thread (A24r): input adapters report presses and releases of
/// physical tokens per lane, the resolver turns them into actions with the live table, and
/// `publish(into:)` hands levels and edges to the mailbox the fixed step reads.
/// - A token is held while any lane holds it; an edge happens only when no lane held it before.
/// - One hold per action: a tap action fires again only after all of its tokens are released.
/// - A press that is not fresh (a key repeat; a polled input not yet seen released) does nothing.
/// - On a polled lane an action with a token unarmed by a let-go or baseline waits until all of its
///   tokens on that lane are released (A handing off to RT, or X to RB, is not a fresh press).
/// - A token bound to nothing is held too, so `retable` (the Ship 1 toggles) can bind a key already down.
/// - Edges stay here until `publish(into:)`; each remembers the lanes that raised or joined it, so one
///   lane going away (`letGo(lane:)`, `dropEdges(lane:)`) takes back only what it alone asked for.
/// - Immediate actions come back from `press`: pause (which also lets go), controlsOverlay,
///   toggleAutoScrub, and on the web the global mute and fullscreen.
/// - While paused, stage presses are ignored; global presses work, and pause itself resumes.
/// - Each class has its own scrub mode (DESIGN-212 §2.2a): `scrubMode` for keys and mouse buttons,
///   `padScrubMode` for the controller, each with its own toggle latch and suppressions.
public struct ControlResolver: Sendable {
    public struct Settings: Equatable, Sendable {
        /// The keyboard and mouse scrub mode.
        public var scrubMode: ScrubMode
        public var flossMode: FlossMode
        public var surgeMode: SurgeMode
        /// The controller's scrub mode (DESIGN-212 §2.2a).
        public var padScrubMode: ScrubMode
        public init(scrubMode: ScrubMode = .hold, flossMode: FlossMode = .tap, surgeMode: SurgeMode = .press, padScrubMode: ScrubMode = .hold) {
            self.scrubMode = scrubMode
            self.flossMode = flossMode
            self.surgeMode = surgeMode
            self.padScrubMode = padScrubMode
        }

        /// A class's scrub mode.
        public func scrubMode(_ cls: BindingClass) -> ScrubMode { cls == .pad ? padScrubMode : scrubMode }
    }

    /// A token's class: `p:` is the controller's, `k:` and `m:` the keyboard and mouse's.
    public static func tokenClass(_ token: String) -> BindingClass { token.hasPrefix("p:") ? .pad : .kbm }
    private static let moveActions: [ControlAction] = [.moveUp, .moveDown, .moveLeft, .moveRight]

    /// The analog levels the controller adapter reads itself (after its dead zones).
    public struct Analog: Equatable, Sendable {
        public var stickX = 0.0, stickZ = 0.0, aimX = 0.0, aimZ = 0.0
        public var aimLive = false
        public init(stickX: Double = 0, stickZ: Double = 0, aimX: Double = 0, aimZ: Double = 0, aimLive: Bool = false) {
            self.stickX = stickX
            self.stickZ = stickZ
            self.aimX = aimX
            self.aimZ = aimZ
            self.aimLive = aimLive
        }
    }

    private struct LaneToken: Hashable, Sendable { let lane: ControlLane; let token: String }

    private var actionOf: [String: ControlAction] = [:]
    private var tokensOf: [ControlAction: [String]] = [:]
    public private(set) var settings: Settings
    private var held: [String: Set<ControlLane>] = [:]
    private var unarmed: Set<LaneToken> = []
    private var scrubSuppressed: Set<String> = []
    /// Each class's "Tap on, tap off" latch.
    private var kbmLatch = false
    private var padLatch = false
    private var paused = false
    private var clearOnPublish = false
    private var edges = ControlMailbox()
    /// The lanes that raised or joined each pending edge (Floss, Surge, Scan), and the Floss aim's lane.
    private var flossLanes: Set<ControlLane> = []
    private var surgeLanes: Set<ControlLane> = []
    private var scanLanes: Set<ControlLane> = []
    private var flossAimLane: ControlLane?

    public init(table: BindingTable, settings: Settings) {
        self.settings = settings
        index(table)
    }

    private mutating func index(_ table: BindingTable) {
        actionOf = [:]
        tokensOf = [:]
        for action in ControlAction.allCases {
            let tokens = table[.kbm, action] + table[.pad, action]
            tokensOf[action] = tokens
            for t in tokens where actionOf[t] == nil { actionOf[t] = action }
        }
    }

    /// The action a token is bound to, or nil.
    public func action(_ token: String) -> ControlAction? { actionOf[token] }

    private func actionHeld(_ action: ControlAction, except: String? = nil) -> Bool {
        (tokensOf[action] ?? []).contains { $0 != except && !(held[$0]?.isEmpty ?? true) }
    }

    /// A press of a physical token on a lane. `aim` is the controller's right-stick direction at the
    /// press, kept by the first Floss before a step. Returns the immediate actions to act on now.
    public mutating func press(_ token: String, lane: ControlLane, fresh: Bool, aim: Vec2? = nil) -> [ImmediateAction] {
        guard fresh else { return [] }
        if lane.isPolled, unarmed.contains(LaneToken(lane: lane, token: token)) { return [] }
        let bound = actionOf[token]
        if paused, bound.map({ $0.scope == .stage && $0 != .pause }) ?? true { return [] }
        if lane.isPolled, let a = bound, (tokensOf[a] ?? []).contains(where: { unarmed.contains(LaneToken(lane: lane, token: $0)) }) {
            // The action is still down from before a let-go on this lane: this token waits with it.
            unarmed.insert(LaneToken(lane: lane, token: token))
            return []
        }
        let tokenWasHeld = !(held[token]?.isEmpty ?? true)
        held[token, default: []].insert(lane)
        guard let action = bound else { return [] }
        if tokenWasHeld || actionHeld(action, except: token) {
            joinPendingEdge(action, lane: lane)
            return []
        }
        switch action {
        case .pause:
            letGo()
            return [.pause]
        case .controlsOverlay: return [.controlsOverlay]
        case .toggleAutoScrub: return [.toggleAutoScrub]
        case .mute: return [.mute]
        case .fullscreen: return [.fullscreen]
        case .floss:
            if !edges.flossFire {
                edges.flossFire = true
                edges.flossAimSet = aim != nil
                edges.flossAimX = aim?.x ?? 0
                edges.flossAimZ = aim?.z ?? 0
                flossAimLane = aim != nil ? lane : nil
            }
            flossLanes.insert(lane)
        case .surge:
            edges.surgeFire = true
            surgeLanes.insert(lane)
        case .scan:
            edges.scanFire = true
            scanLanes.insert(lane)
        case .scrub:
            let cls = Self.tokenClass(token)
            if settings.scrubMode(cls) == .toggle {
                if cls == .pad { padLatch.toggle() } else { kbmLatch.toggle() }
            }
        case .moveUp, .moveDown, .moveLeft, .moveRight: break // a level
        }
        return []
    }

    /// A press of an action already held joins its edge while that edge is still pending.
    private mutating func joinPendingEdge(_ action: ControlAction, lane: ControlLane) {
        switch action {
        case .floss where edges.flossFire: flossLanes.insert(lane)
        case .surge where edges.surgeFire: surgeLanes.insert(lane)
        case .scan where edges.scanFire: scanLanes.insert(lane)
        default: break
        }
    }

    private mutating func clearEdges() {
        edges.clearEdges()
        flossLanes = []
        surgeLanes = []
        scanLanes = []
        flossAimLane = nil
    }

    /// A release of a physical token on a lane. A release on a polled lane arms that token again.
    public mutating func release(_ token: String, lane: ControlLane) {
        unarmed.remove(LaneToken(lane: lane, token: token))
        guard held[token]?.remove(lane) != nil else { return }
        if held[token]?.isEmpty == true {
            held[token] = nil
            scrubSuppressed.remove(token)
        }
    }

    /// A polled lane attaches or recovers with these tokens already down: none fires until released.
    public mutating func baseline(_ lane: ControlLane, downTokens: [String]) {
        for t in downTokens { unarmed.insert(LaneToken(lane: lane, token: t)) }
    }

    /// Every let-go trigger (§5.6): held set, toggle latch, levels and edges go; polled lanes re-baseline.
    public mutating func letGo() {
        for (token, lanes) in held {
            for lane in lanes where lane.isPolled { unarmed.insert(LaneToken(lane: lane, token: token)) }
        }
        held = [:]
        scrubSuppressed = []
        kbmLatch = false
        padLatch = false
        clearEdges()
        clearOnPublish = true
    }

    /// One lane goes on its own while the others stay (the controller is suspended): its tokens are
    /// released, unarmed if it is polled, and the edges only it raised or joined since the last
    /// publish are dropped.
    public mutating func letGo(lane: ControlLane) {
        for (token, lanes) in held where lanes.contains(lane) {
            var rest = lanes
            rest.remove(lane)
            if lane.isPolled { unarmed.insert(LaneToken(lane: lane, token: token)) }
            if rest.isEmpty {
                held[token] = nil
                scrubSuppressed.remove(token)
            } else {
                held[token] = rest
            }
        }
        // a scrub the controller tapped on ends with it: nothing is left to tap it off
        if lane == .pad { padLatch = false }
        dropEdges(lane: lane)
    }

    /// The edges only this lane raised or joined since the last publish are dropped; its holds stay.
    public mutating func dropEdges(lane: ControlLane) {
        if flossLanes.remove(lane) != nil, flossLanes.isEmpty {
            edges.flossFire = false
            clearFlossAim()
        } else if flossAimLane == lane {
            clearFlossAim()
        }
        if surgeLanes.remove(lane) != nil, surgeLanes.isEmpty { edges.surgeFire = false }
        if scanLanes.remove(lane) != nil, scanLanes.isEmpty { edges.scanFire = false }
    }

    private mutating func clearFlossAim() {
        edges.flossAimSet = false
        edges.flossAimX = 0
        edges.flossAimZ = 0
        flossAimLane = nil
    }

    /// After toggleAutoScrub: that class's scrub holds and toggle latch go; movement, the other class's
    /// scrub and other held tokens keep going. A scrub token of the class still held counts again only
    /// once pressed again, unless the new mode is auto.
    public mutating func resetScrub(_ scrubMode: ScrubMode, cls: BindingClass = .kbm) {
        if cls == .pad {
            settings.padScrubMode = scrubMode
            padLatch = false
        } else {
            settings.scrubMode = scrubMode
            kbmLatch = false
        }
        guard scrubMode != .auto else { return }
        for t in tokensOf[.scrub] ?? [] where Self.tokenClass(t) == cls && held[t] != nil { scrubSuppressed.insert(t) }
    }

    /// The toggleAutoScrub action (§2.7, F5), in this order: the read-modify-write of the stored value
    /// (`raw`, nil when no key is stored) under the defaults version, for the class of the token
    /// pressed (DESIGN-212 §2.2a), first; then `resetScrub` of that class with its new mode, never a
    /// let-go. The adapter stores the returned value and shows the toast that names the way back.
    public mutating func toggleAutoScrub(stored raw: String?, version: ControlModel.Version = ControlModel.defaultsVersion,
                                         cls: BindingClass = .kbm) -> (raw: String, scrubMode: ScrubMode) {
        let next = ControlSettings.withToggledAutoScrub(raw, version: version, cls: cls)
        let model = ControlModel.parse(next, version: version)
        let mode = cls == .pad ? model.padScrubMode : model.scrubMode
        resetScrub(mode, cls: cls)
        return (next, mode)
    }

    /// A new table or settings: implies `letGo()`.
    public mutating func setTable(_ table: BindingTable, settings: Settings) {
        index(table)
        self.settings = settings
        letGo()
    }

    /// A new table or settings that keeps every hold: the Ship 1 toggles (auto-scrub, Left Shift),
    /// which take effect at once, even on a key already down. A change of a class's scrub mode turns
    /// that class's toggle latch off.
    public mutating func retable(_ table: BindingTable, settings: Settings) {
        index(table)
        if settings.scrubMode != self.settings.scrubMode { kbmLatch = false }
        if settings.padScrubMode != self.settings.padScrubMode { padLatch = false }
        self.settings = settings
    }

    /// A class's part of the scrub level: its latch in toggle mode, else one of its scrub tokens held
    /// and not suppressed.
    private func scrubPart(_ cls: BindingClass) -> Bool {
        if settings.scrubMode(cls) == .toggle { return cls == .pad ? padLatch : kbmLatch }
        return (tokensOf[.scrub] ?? []).contains { Self.tokenClass($0) == cls && held[$0] != nil && !scrubSuppressed.contains($0) }
    }

    /// A move token of the class is held.
    private func moveHeld(_ cls: BindingClass) -> Bool {
        Self.moveActions.contains { a in (tokensOf[a] ?? []).contains { Self.tokenClass($0) == cls && !(held[$0]?.isEmpty ?? true) } }
    }

    /// Auto-scrub applies to the move in use (DESIGN-212 §2.2a): the keyboard mode is auto and a key or
    /// mouse button moves, or the controller mode is auto and the D-pad or the stick moves. With no key
    /// or button move and the stick centred (the touch stick, pointer steering, which scrub by
    /// themselves), the keyboard and mouse mode applies, as the device's own setting.
    private func autoScrubLevel(_ analog: Analog) -> Bool {
        let kbmMove = moveHeld(.kbm)
        let padMove = moveHeld(.pad) || analog.stickX != 0 || analog.stickZ != 0
        if !kbmMove, !padMove { return settings.scrubMode == .auto }
        return (settings.scrubMode == .auto && kbmMove) || (settings.padScrubMode == .auto && padMove)
    }

    public mutating func setPaused(_ paused: Bool) { self.paused = paused }

    /// The levels now, edges excluded.
    public func levels(_ analog: Analog = Analog()) -> ControlMailbox {
        var u = ControlMailbox()
        let h = { (a: ControlAction) -> Double in actionHeld(a) ? 1 : 0 }
        u.moveX = h(.moveRight) - h(.moveLeft)
        u.moveZ = h(.moveDown) - h(.moveUp)
        u.stickX = analog.stickX
        u.stickZ = analog.stickZ
        u.aimX = analog.aimX
        u.aimZ = analog.aimZ
        u.aimLive = analog.aimLive
        u.scrubHeld = scrubPart(.kbm) || scrubPart(.pad)
        u.scrubWhileMoving = autoScrubLevel(analog)
        u.flossHeld = settings.flossMode == .repeat && actionHeld(.floss)
        u.surgeAuto = ControlModel.surgeModeInForce(settings.surgeMode) == .autoFire
        return u
    }

    /// Hands levels and pending edges to the mailbox. After a let-go the mailbox is cleared first.
    public mutating func publish(into mailbox: inout ControlMailbox, analog: Analog = Analog()) {
        if clearOnPublish {
            mailbox.clear()
            clearOnPublish = false
        }
        var u = levels(analog)
        u.flossFire = edges.flossFire
        u.flossAimSet = edges.flossAimSet
        u.flossAimX = edges.flossAimX
        u.flossAimZ = edges.flossAimZ
        u.surgeFire = edges.surgeFire
        u.scanFire = edges.scanFire
        mailbox.merge(u)
        clearEdges()
    }
}
