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
/// - Immediate actions come back from `press`: pause (which also lets go), controlsOverlay,
///   toggleAutoScrub, and on the web the global mute and fullscreen.
/// - While paused, stage presses are ignored; global presses work, and pause itself resumes.
public struct ControlResolver: Sendable {
    public struct Settings: Equatable, Sendable {
        public var scrubMode: ScrubMode
        public var flossMode: FlossMode
        public var surgeMode: SurgeMode
        public init(scrubMode: ScrubMode = .hold, flossMode: FlossMode = .tap, surgeMode: SurgeMode = .press) {
            self.scrubMode = scrubMode
            self.flossMode = flossMode
            self.surgeMode = surgeMode
        }
    }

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
    private var toggleLatch = false
    private var paused = false
    private var clearOnPublish = false
    private var edges = ControlMailbox()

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
        guard let action = actionOf[token] else { return [] }
        if paused, action.scope == .stage, action != .pause { return [] }
        let tokenWasHeld = !(held[token]?.isEmpty ?? true)
        held[token, default: []].insert(lane)
        if tokenWasHeld || actionHeld(action, except: token) { return [] }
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
            }
        case .surge: edges.surgeFire = true
        case .scan: edges.scanFire = true
        case .scrub: if settings.scrubMode == .toggle { toggleLatch.toggle() }
        case .moveUp, .moveDown, .moveLeft, .moveRight: break // a level
        }
        return []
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
        toggleLatch = false
        edges.clearEdges()
        clearOnPublish = true
    }

    /// After toggleAutoScrub: scrub holds and the toggle latch go, movement and other held tokens keep
    /// going. A scrub token still held counts again only once pressed again, unless the new mode is auto.
    public mutating func resetScrub(_ scrubMode: ScrubMode) {
        settings.scrubMode = scrubMode
        toggleLatch = false
        guard scrubMode != .auto else { return }
        for t in tokensOf[.scrub] ?? [] where held[t] != nil { scrubSuppressed.insert(t) }
    }

    /// A new table or settings: implies `letGo()`.
    public mutating func setTable(_ table: BindingTable, settings: Settings) {
        index(table)
        self.settings = settings
        letGo()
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
        if settings.scrubMode == .toggle {
            u.scrubHeld = toggleLatch
        } else {
            u.scrubHeld = (tokensOf[.scrub] ?? []).contains { held[$0] != nil && !scrubSuppressed.contains($0) }
        }
        u.scrubWhileMoving = settings.scrubMode == .auto
        u.flossHeld = settings.flossMode == .repeat && actionHeld(.floss)
        u.surgeAuto = settings.surgeMode == .autoFire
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
        edges.clearEdges()
    }
}
