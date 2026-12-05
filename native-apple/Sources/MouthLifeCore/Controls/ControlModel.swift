import Foundation

// The controls model (slice 2.1; twin: the model half of src/engine/controls/controlBindings.ts),
// pinned by tests/fixtures/controlBindings.json (bindings.actions … effective, settings.model and
// write): the default tables (today's legacy table, and §4's lsemi and jkl presets that 2.12 switches
// to), the effective table, validation and edits (K6, K7), and the full settings shape.

public enum ControlPlatform: String, Sendable, CaseIterable { case web, mac, ios }
public enum BindingClass: String, Sendable, CaseIterable { case kbm, pad }
public enum DefaultsVersion: String, Sendable { case legacy, lsemi, jkl }
public enum ControlPreset: String, Sendable { case lsemi, jkl }

/// Every action's slots in both classes (an action with no slot has an empty list).
public struct BindingTable: Equatable, Sendable {
    public var kbm: [ControlAction: [String]]
    public var pad: [ControlAction: [String]]

    public init(kbm: [ControlAction: [String]] = [:], pad: [ControlAction: [String]] = [:]) {
        self.kbm = Dictionary(uniqueKeysWithValues: ControlAction.allCases.map { ($0, kbm[$0] ?? []) })
        self.pad = Dictionary(uniqueKeysWithValues: ControlAction.allCases.map { ($0, pad[$0] ?? []) })
    }

    public subscript(cls: BindingClass, action: ControlAction) -> [String] {
        get { (cls == .kbm ? kbm[action] : pad[action]) ?? [] }
        set { if cls == .kbm { kbm[action] = newValue } else { pad[action] = newValue } }
    }

    /// The action holding a token in a class, if any.
    public func holder(_ cls: BindingClass, _ token: String) -> ControlAction? {
        ControlAction.allCases.first { self[cls, $0].contains(token) }
    }
}

extension ControlBindings {
    /// At most this many slots per action per class.
    public static let maxSlots = 4

    /// The actions a platform offers: Mute and Full screen are the browser's, so web only.
    public static func availableActions(_ platform: ControlPlatform) -> [ControlAction] {
        ControlAction.allCases.filter { platform == .web || $0.scope == .stage }
    }

    private static let legacyKbm: [ControlAction: [String]] = [
        .moveUp: ["k:26", "k:82"], .moveDown: ["k:22", "k:81"], .moveLeft: ["k:4", "k:80"], .moveRight: ["k:7", "k:79"],
        .scrub: ["k:44"], .floss: ["k:8"], .surge: ["k:20"], .scan: ["k:21"], .pause: ["k:41", "k:19"], .mute: ["k:16"], .fullscreen: ["k:9"],
    ]
    private static let legacyPad: [ControlAction: [String]] = [
        .moveUp: ["p:12"], .moveDown: ["p:13"], .moveLeft: ["p:14"], .moveRight: ["p:15"],
        .scrub: ["p:0", "p:7"], .floss: ["p:2", "p:5"], .surge: ["p:3", "p:4"], .scan: ["p:1"], .pause: ["p:9"],
    ]
    private static let lsemiKbm: [ControlAction: [String]] = [
        .moveUp: ["k:26", "k:82"], .moveDown: ["k:22", "k:81"], .moveLeft: ["k:4", "k:80"], .moveRight: ["k:7", "k:79"],
        .scrub: ["k:44"], .floss: ["k:15", "k:8", "k:6", "m:2"], .surge: ["k:51", "k:20", "k:27"], .scan: ["k:52", "k:21", "k:29"],
        .pause: ["k:41", "k:19"], .mute: ["k:16"], .fullscreen: ["k:9"],
    ]
    private static let v2Pad: [ControlAction: [String]] = [
        .moveUp: ["p:12"], .moveDown: ["p:13"], .moveLeft: ["p:14"], .moveRight: ["p:15"],
        .scrub: ["p:7"], .floss: ["p:0", "p:4"], .surge: ["p:3", "p:6"], .scan: ["p:2"],
        .pause: ["p:9"], .controlsOverlay: ["p:8"], .toggleAutoScrub: ["p:5"],
    ]

    /// A default table for a platform. `legacy` is today's (Mac: no P; web: plus P, M and F); `lsemi`
    /// and `jkl` are §4's, which 2.12 switches to. Native platforms drop Mute and Full screen.
    public static func defaults(_ version: DefaultsVersion, _ platform: ControlPlatform) -> BindingTable {
        var table: BindingTable
        switch version {
        case .legacy:
            table = BindingTable(kbm: legacyKbm, pad: legacyPad)
            if platform != .web { table.kbm[.pause] = ["k:41"] }
        case .lsemi, .jkl:
            table = BindingTable(kbm: lsemiKbm, pad: v2Pad)
            if version == .jkl {
                table.kbm[.floss]?[0] = "k:13"
                table.kbm[.surge]?[0] = "k:14"
                table.kbm[.scan]?[0] = "k:15"
            }
        }
        if platform != .web {
            table.kbm[.mute] = []
            table.kbm[.fullscreen] = []
        }
        return table
    }

    // MARK: Tokens and validation

    struct ParsedToken { let cls: BindingClass; let kind: Character; let n: Int }

    /// A token this version knows: `k:<hid>` in the key table, `m:0`…`m:4`, `p:0`…`p:16`.
    static func parseToken(_ value: Any?) -> ParsedToken? {
        guard let token = value as? String, token.count >= 3, token.count <= 5 else { return nil }
        let kind = token.first!
        guard token.dropFirst().first == ":", let n = Int(token.dropFirst(2)), String(n) == token.dropFirst(2) else { return nil }
        switch kind {
        case "k": return rowByHID[HID(rawValue: n)] != nil ? ParsedToken(cls: .kbm, kind: kind, n: n) : nil
        case "m": return (0...4).contains(n) ? ParsedToken(cls: .kbm, kind: kind, n: n) : nil
        case "p": return (0...16).contains(n) ? ParsedToken(cls: .pad, kind: kind, n: n) : nil
        default: return nil
        }
    }

    public enum RefusalReason: String, Sendable {
        case unavailable, unknownToken, wrongClass, modifier, capsLock, tab, escPauseOnly
        case leftClick, guide, browserHistory, middleClick, globalReserved, full, needsOne
    }
    public enum BindingWarning: String, Sendable { case space, shift, enter }
    public enum ConflictOffer: String, Sendable { case swap, replace, cancel }

    public enum Validation: Equatable, Sendable {
        case ok(warning: BindingWarning?)
        case refused(RefusalReason)
        case duplicate
        case conflict(other: ControlAction, offers: [ConflictOffer], replaceBlocked: Bool, warning: BindingWarning?)
    }

    public enum EditMode: String, Sendable { case add, change }

    private static let modifierHIDs: Set<Int> = [224, 226, 227, 228, 230, 231]
    private static let globalReservedHIDs: Set<Int> = [44, 40, 41, 43, 79, 80, 81, 82]

    /// Why a token can never go on an action (before looking at the table), or nil.
    static func refusal(_ platform: ControlPlatform, _ action: ControlAction, _ cls: BindingClass, _ token: String) -> RefusalReason? {
        guard availableActions(platform).contains(action) else { return .unavailable }
        guard let t = parseToken(token) else { return .unknownToken }
        guard t.cls == cls else { return .wrongClass }
        switch t.kind {
        case "k":
            if modifierHIDs.contains(t.n) { return .modifier }
            if t.n == 57 { return .capsLock }
            if t.n == 43 { return .tab }
            if t.n == 41 && action != .pause { return .escPauseOnly }
            if action.scope == .global && globalReservedHIDs.contains(t.n) { return .globalReserved }
        case "m":
            if t.n == 0 { return .leftClick }
            if platform == .web && (t.n == 3 || t.n == 4) { return .browserHistory }
            if platform == .web && t.n == 1 { return .middleClick }
        default:
            if t.n == 16 { return .guide }
        }
        return nil
    }

    static func warning(for token: String) -> BindingWarning? {
        switch token {
        case "k:44": .space
        case "k:225", "k:229": .shift
        case "k:40": .enter
        default: nil
        }
    }

    /// An action that has a default in a class can never be left empty there (K6).
    static func needsOne(_ defaults: BindingTable, _ cls: BindingClass, _ action: ControlAction) -> Bool {
        !defaults[cls, action].isEmpty
    }

    /// Checks one binding before it is made (§5.2, K6, K7). `defaults` is the default table in force.
    public static func validate(
        _ table: BindingTable, defaults: BindingTable, platform: ControlPlatform, action: ControlAction,
        cls: BindingClass, token: String, mode: EditMode, oldToken: String? = nil
    ) -> Validation {
        if let reason = refusal(platform, action, cls, token) { return .refused(reason) }
        let slots = table[cls, action]
        if slots.contains(token) { return .duplicate }
        if mode == .add && slots.count >= maxSlots { return .refused(.full) }
        let warn = warning(for: token)
        if let other = table.holder(cls, token), other != action {
            var offers: [ConflictOffer] = []
            if mode == .change, let oldToken, slots.contains(oldToken), refusal(platform, other, cls, oldToken) == nil {
                offers.append(.swap)
            }
            let blocked = table[cls, other].count == 1 && needsOne(defaults, cls, other)
            if !blocked { offers.append(.replace) }
            offers.append(.cancel)
            return .conflict(other: other, offers: offers, replaceBlocked: blocked, warning: warn)
        }
        return .ok(warning: warn)
    }

    public struct Edit: Sendable {
        public enum Op: String, Sendable { case add, change, remove }
        public enum Resolve: String, Sendable { case swap, replace }
        public var op: Op
        public var cls: BindingClass
        public var action: ControlAction
        public var token: String
        public var oldToken: String?
        public var resolve: Resolve?
        public init(op: Op, cls: BindingClass, action: ControlAction, token: String, oldToken: String? = nil, resolve: Resolve? = nil) {
            self.op = op; self.cls = cls; self.action = action; self.token = token; self.oldToken = oldToken; self.resolve = resolve
        }
    }

    public enum EditStatus: String, Sendable { case ok, refused, duplicate, conflict }

    /// Applies one edit from the Controls screen; a refused or unsettled edit returns the table as it was.
    public static func apply(_ edit: Edit, to table: BindingTable, defaults: BindingTable, platform: ControlPlatform)
        -> (table: BindingTable, status: EditStatus, reason: RefusalReason?) {
        let cls = edit.cls, action = edit.action, token = edit.token
        if edit.op == .remove {
            let slots = table[cls, action]
            guard slots.contains(token) else { return (table, .ok, nil) }
            if slots.count == 1 && needsOne(defaults, cls, action) { return (table, .refused, .needsOne) }
            var next = table
            next[cls, action] = slots.filter { $0 != token }
            return (next, .ok, nil)
        }
        let v = validate(table, defaults: defaults, platform: platform, action: action, cls: cls, token: token,
                         mode: edit.op == .change ? .change : .add, oldToken: edit.oldToken)
        var next = table
        func place() {
            var slots = next[cls, action]
            if edit.op == .change, let old = edit.oldToken, let at = slots.firstIndex(of: old) {
                slots[at] = token
            } else {
                slots.append(token)
            }
            next[cls, action] = slots
        }
        switch v {
        case .refused(let reason): return (table, .refused, reason)
        case .duplicate: return (table, .duplicate, nil)
        case .ok:
            place()
            return (next, .ok, nil)
        case .conflict(let other, let offers, _, _):
            if edit.resolve == .swap, offers.contains(.swap), let old = edit.oldToken {
                var theirs = next[cls, other]
                if let at = theirs.firstIndex(of: token) { theirs[at] = old }
                next[cls, other] = theirs
                place()
                return (next, .ok, nil)
            }
            if edit.resolve == .replace {
                guard offers.contains(.replace) else { return (table, .refused, .needsOne) }
                next[cls, other] = next[cls, other].filter { $0 != token }
                place()
                return (next, .ok, nil)
            }
            return (table, .conflict, nil)
        }
    }

    /// The table in force: the defaults (legacy, or the model's preset under the new defaults), then
    /// the overrides (an action listed replaces its default slots; refused tokens and unavailable
    /// actions are ignored), keeping one action per token per class. An override never takes the last
    /// slot of an action that has a default, and an action with a default left empty gets its
    /// defaults back.
    public static func effectiveTable(_ model: ControlModel, platform: ControlPlatform, version: ControlModel.Version) -> BindingTable {
        let defaults = defaults(version == .legacy ? .legacy : (model.preset == .jkl ? .jkl : .lsemi), platform)
        var table = defaults
        let available = availableActions(platform)
        for cls in BindingClass.allCases {
            let overrides = cls == .kbm ? model.kbm : model.pad
            let listed = ControlAction.allCases.filter { available.contains($0) && overrides[$0] != nil }
            var claimed = Set<String>()
            for a in listed {
                var mine: [String] = []
                for t in overrides[a] ?? [] {
                    if claimed.contains(t) || refusal(platform, a, cls, t) != nil { continue }
                    let holder = ControlAction.allCases.first { !listed.contains($0) && table[cls, $0].contains(t) }
                    if let holder {
                        if table[cls, holder].count == 1 && needsOne(defaults, cls, holder) { continue }
                        table[cls, holder] = table[cls, holder].filter { $0 != t }
                    }
                    mine.append(t)
                    claimed.insert(t)
                }
                table[cls, a] = mine
            }
            for a in ControlAction.allCases where table[cls, a].isEmpty && needsOne(defaults, cls, a) {
                let back = defaults[cls, a].filter { table.holder(cls, $0) == nil }
                table[cls, a] = back
            }
            for a in ControlAction.allCases where !available.contains(a) { table[cls, a] = [] }
        }
        return table
    }
}

// MARK: - The full settings shape

public enum FlossMode: String, Sendable { case tap, `repeat` }
public enum SurgeMode: String, Sendable { case press, autoFire }
public enum PadGlyphs: String, Sendable, CaseIterable { case auto, xbox, playstation, nintendo, generic }

/// Every field of mouthlife.controls.v1 this version knows, repaired.
public struct ControlModel: Equatable, Sendable {
    /// Which default table is in force: today's, or §4's (2.12).
    public enum Version: String, Sendable { case legacy, v2 }

    public var preset: ControlPreset = .lsemi
    public var kbm: [ControlAction: [String]] = [:]
    public var pad: [ControlAction: [String]] = [:]
    /// The keyboard and mouse scrub mode in force for the defaults version (DESIGN-212 §2.2).
    public var scrubMode: ScrubMode = .hold
    /// A deliberate keyboard scrub choice is stored (the flag with a valid stored mode); for tests, no UI reads it.
    public var scrubModeChosen = false
    public var scrubModeBeforeAuto: ScrubMode = .hold
    /// The controller's scrub mode in force (DESIGN-212 §2.2a): hold unless one was chosen.
    public var padScrubMode: ScrubMode = .hold
    public var padScrubModeBeforeAuto: ScrubMode = .hold
    public var flossMode: FlossMode = .tap
    public var surgeMode: SurgeMode = .press
    public var swapSticks = false
    public var padGlyphs: PadGlyphs = .auto
    public var layoutNoticeSeen = 0
    public var fkaOfferShown = false

    public init() {}

    /// The defaults both editions play with: today's (legacy) until slice 2.12 switches to v2. Twin:
    /// `CONTROLS_DEFAULTS_VERSION` in controlBindings.ts (ControlHoldOptionsTests checks they agree).
    /// The Mac stage (2.4) and the Controls screen (2.8) read this and never write `.legacy`.
    public static let defaultsVersion: Version = .legacy

    /// Surge "Fire when full" ships only once A8 passes in both editions (§2.7; it does, so it is on).
    /// While false, a stored `autoFire` still parses and is kept, but acts as press, and the Controls
    /// screens hide the choice. Twin: `SURGE_AUTOFIRE_AVAILABLE`.
    public static let surgeAutoFireAvailable = true

    /// The Surge mode in force: a stored autoFire acts as press while Fire when full is held back.
    public static func surgeModeInForce(_ stored: SurgeMode, available: Bool = surgeAutoFireAvailable) -> SurgeMode {
        stored == .autoFire && available ? .autoFire : .press
    }

    // MARK: The one-time layout notice (A33)

    /// The defaults version a layout notice tells the player about: none under legacy, 2 under the new defaults.
    public static func layoutNoticeVersion(_ version: Version) -> Int { version == .v2 ? 2 : 0 }

    /// `layoutNoticeSeen` in force. `model` is nil when no controls key is stored. With a key, it is
    /// the stored value (0 when missing or bad: Ship 1 never writes it). With no key and no save, a
    /// fresh install starts at the current notice version, so it is never told about a change it never
    /// saw; with no key but a save, it is 0. Read it once at launch, before any controls write: the
    /// first write (which keeps Ship 1's shape and has no layoutNoticeSeen) would otherwise make a
    /// fresh install read as an upgrade, so the caller writes this value along with it when it is not 0.
    public static func initialLayoutNoticeSeen(_ model: ControlModel?, saveExists: Bool, version: Version) -> Int {
        if let model { return model.layoutNoticeSeen }
        return saveExists ? 0 : layoutNoticeVersion(version)
    }

    /// Whether the one-time layout notice is due (A33; shown at the first stage with keyboard or
    /// controller input; OK and "Change controls" write `layoutNoticeSeen = layoutNoticeVersion(version)`).
    /// Never under legacy defaults.
    public static func layoutNoticeDue(_ model: ControlModel?, saveExists: Bool, version: Version) -> Bool {
        let current = layoutNoticeVersion(version)
        return current > 0 && initialLayoutNoticeSeen(model, saveExists: saveExists, version: version) < current
    }

    /// The controller's scrub mode in force (DESIGN-212 §2.2a; twin: `padScrubModeInForce` in
    /// controlBindings.ts): the stored `padScrubMode` when it is valid, else hold, under both versions.
    /// No generic write repairs it, so it needs no "chosen" mark.
    public static func padScrubModeInForce(_ object: [String: Any]?) -> ScrubMode {
        ControlSettings.scrubMode(object?["padScrubMode"]) ?? .hold
    }

    /// Reads a stored value (nil when the key is missing), repairing every known field. The scrub
    /// modes are the ones in force for the defaults version (`ControlSettings.scrubModeInForce`,
    /// `padScrubModeInForce`).
    public static func parse(_ raw: String?, version: Version = defaultsVersion) -> ControlModel {
        var m = ControlModel()
        let found = ControlSettings.storedObjectForModel(raw)
        m.scrubMode = ControlSettings.scrubModeInForce(found, version: version)
        guard let obj = found else { return m }
        m.preset = (obj["preset"] as? String).flatMap(ControlPreset.init(rawValue:)) ?? .lsemi
        m.kbm = overrides(obj["kbm"], .kbm)
        m.pad = overrides(obj["pad"], .pad)
        m.scrubModeChosen = isTrue(obj["scrubModeChosen"]) && ControlSettings.scrubMode(obj["scrubMode"]) != nil
        let before = (obj["scrubModeBeforeAuto"] as? String).flatMap(ScrubMode.init(rawValue:))
        m.scrubModeBeforeAuto = before == .toggle ? .toggle : .hold
        m.padScrubMode = padScrubModeInForce(obj)
        let padBefore = (obj["padScrubModeBeforeAuto"] as? String).flatMap(ScrubMode.init(rawValue:))
        m.padScrubModeBeforeAuto = padBefore == .toggle ? .toggle : .hold
        m.flossMode = (obj["flossMode"] as? String).flatMap(FlossMode.init(rawValue:)) ?? .tap
        m.surgeMode = (obj["surgeMode"] as? String).flatMap(SurgeMode.init(rawValue:)) ?? .press
        m.swapSticks = isTrue(obj["swapSticks"])
        m.padGlyphs = (obj["padGlyphs"] as? String).flatMap(PadGlyphs.init(rawValue:)) ?? .auto
        if let n = obj["layoutNoticeSeen"] as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID(),
           n.doubleValue >= 0, n.doubleValue == n.doubleValue.rounded(), n.doubleValue < 1e9 {
            m.layoutNoticeSeen = n.intValue
        }
        m.fkaOfferShown = (obj["fkaOffer"] as? String) == "shown"
        return m
    }

    private static func isTrue(_ value: Any?) -> Bool { ControlSettings.isTrue(value) }

    /// Known actions with their valid tokens of the class, de-duplicated and capped.
    private static func overrides(_ value: Any?, _ cls: BindingClass) -> [ControlAction: [String]] {
        guard let obj = value as? [String: Any] else { return [:] }
        var out: [ControlAction: [String]] = [:]
        for action in ControlAction.allCases {
            guard let list = obj[action.rawValue] as? [Any] else { continue }
            var tokens: [String] = []
            for item in list {
                if tokens.count >= ControlBindings.maxSlots { break }
                if let p = ControlBindings.parseToken(item), p.cls == cls, let t = item as? String, !tokens.contains(t) {
                    tokens.append(t)
                }
            }
            out[action] = tokens
        }
        return out
    }
}

/// A change to the stored settings (only the fields set are written).
public struct ControlChanges: Sendable {
    /// Under kbm or pad: drop the whole object, or set (or, with nil, drop) some actions' lists.
    public enum Overrides: Sendable {
        case removeAll
        case update([ControlAction: [String]?])
    }
    public var preset: ControlPreset?
    public var scrubMode: ScrubMode?
    /// true marks a deliberate keyboard scrub choice, false removes the mark (Reset all). A change of
    /// `scrubMode` that leaves this nil writes true (DESIGN-212 §2.2, rule 2).
    public var scrubModeChosen: Bool?
    public var scrubModeBeforeAuto: ScrubMode?
    /// The controller's scrub mode and the mode it had before auto (DESIGN-212 §2.2a).
    public var padScrubMode: ScrubMode?
    public var padScrubModeBeforeAuto: ScrubMode?
    /// true removes `padScrubMode` and `padScrubModeBeforeAuto` (Reset all: the controller holds again).
    public var clearsPadScrubMode = false
    public var flossMode: FlossMode?
    public var surgeMode: SurgeMode?
    public var swapSticks: Bool?
    public var padGlyphs: PadGlyphs?
    public var layoutNoticeSeen: Int?
    /// true writes `fkaOffer: "shown"`, false removes it.
    public var fkaOfferShown: Bool?
    public var kbm: Overrides?
    public var pad: Overrides?
    public init() {}
}

extension ControlSettings {
    static func storedObjectForModel(_ raw: String?) -> [String: Any]? { storedObjectShared(raw) }

    /// The value to store after a change, by read-modify-write: only the changed fields are written,
    /// everything else (unknown fields, other overrides) is kept, scrubMode is written (repaired) so
    /// the Ship 1 shape holds, and an emptied kbm or pad object goes. A change that sets scrubMode and
    /// leaves `scrubModeChosen` nil also writes `scrubModeChosen: true` (DESIGN-212 §2.2, rule 2); other
    /// changes never write it.
    public static func withChanges(_ raw: String?, _ changes: ControlChanges) -> String {
        var object = storedObjectShared(raw) ?? ["v": 1]
        object["scrubMode"] = ((object["scrubMode"] as? String).flatMap(ScrubMode.init(rawValue:)) ?? .hold).rawValue
        if let v = changes.preset { object["preset"] = v.rawValue }
        if let v = changes.scrubMode { object["scrubMode"] = v.rawValue }
        switch changes.scrubModeChosen {
        case .some(true): object["scrubModeChosen"] = true
        case .some(false): object.removeValue(forKey: "scrubModeChosen")
        case .none: if changes.scrubMode != nil { object["scrubModeChosen"] = true }
        }
        if let v = changes.scrubModeBeforeAuto { object["scrubModeBeforeAuto"] = v.rawValue }
        if changes.clearsPadScrubMode {
            object.removeValue(forKey: "padScrubMode")
            object.removeValue(forKey: "padScrubModeBeforeAuto")
        }
        if let v = changes.padScrubMode { object["padScrubMode"] = v.rawValue }
        if let v = changes.padScrubModeBeforeAuto { object["padScrubModeBeforeAuto"] = v.rawValue }
        if let v = changes.flossMode { object["flossMode"] = v.rawValue }
        if let v = changes.surgeMode { object["surgeMode"] = v.rawValue }
        if let v = changes.swapSticks { object["swapSticks"] = v }
        if let v = changes.padGlyphs { object["padGlyphs"] = v.rawValue }
        if let v = changes.layoutNoticeSeen { object["layoutNoticeSeen"] = v }
        if let v = changes.fkaOfferShown {
            if v { object["fkaOffer"] = "shown" } else { object.removeValue(forKey: "fkaOffer") }
        }
        for (key, change) in [("kbm", changes.kbm), ("pad", changes.pad)] {
            guard let change else { continue }
            switch change {
            case .removeAll:
                object.removeValue(forKey: key)
            case .update(let lists):
                var target = object[key] as? [String: Any] ?? [:]
                for (action, list) in lists {
                    if let list { target[action.rawValue] = list } else { target.removeValue(forKey: action.rawValue) }
                }
                if target.isEmpty { object.removeValue(forKey: key) } else { object[key] = target }
            }
        }
        return serializedShared(object)
    }
}
