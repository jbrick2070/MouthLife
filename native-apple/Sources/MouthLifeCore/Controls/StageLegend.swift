import Foundation

/// The native legends from the live table (DESIGN §2.9, §2.10, §2.13; slice 2.5; twin of the web's
/// src/ui/controlLabels.ts). A legend shows the slot `ControlLegend.slot` picks for the legend scheme;
/// a key's label comes from the layout (the app's `MacKeyLabelProvider`) or the US table, a controller
/// button's from the family table (K10). No key or button name is written into a sentence: each
/// template is translated whole and then filled (A38), and the special key names are translated as
/// names. Pure: the app hands in the table, the scheme, the labels and the translator.
public enum StageLegend {
    /// The tutorial's keycap for the move stick (Swap sticks comes with 2.7).
    static let moveStick = "L-Stick"

    public struct Context: Sendable {
        /// The table legends read, with the legacy right-click Floss added as a slot when in force.
        public let table: BindingTable
        public let scheme: ControlLegend.Scheme
        public let labeler: ControlLabeler
        /// Right-click Flosses (bound, or the fallback while the tables leave it unbound: the adapter's
        /// rule, `ControlBindings.rightClickFallsBackToFloss`).
        public let rightClickFlosses: Bool

        /// `defaults` are the defaults in force (`StageControls.defaultsTable`); missing reads the Mac's
        /// under this version's defaults with no stored preset.
        public init(table: BindingTable, scheme: ControlLegend.Scheme, labeler: ControlLabeler = ControlLabeler(),
                    defaults: BindingTable? = nil) {
            let kbm = table.kbm
            let bound = (kbm[.floss] ?? []).contains("m:2")
            let inForce = defaults ?? StageControls.defaultsTable(model: ControlModel(), platform: .mac)
            let flosses = bound || ControlBindings.rightClickFallsBackToFloss(table: table, defaults: inForce)
            var t = table
            if flosses, !bound { t[.kbm, .floss] = t[.kbm, .floss] + ["m:2"] }
            self.table = t
            self.scheme = scheme
            self.labeler = labeler
            self.rightClickFlosses = flosses
        }

        /// Translates a whole template or a name.
        public func t(_ english: String) -> String { labeler.translate(english) }

        /// The same context in another scheme.
        public func with(scheme: ControlLegend.Scheme) -> Context {
            Context(table: table, scheme: scheme, labeler: labeler, rightClickFlosses: rightClickFlosses)
        }

        /// The same context without the right-click slot (lines that name only keys).
        func withoutRightClickFloss() -> Context {
            var t = table
            t[.kbm, .floss] = t[.kbm, .floss].filter { $0 != "m:2" }
            return Context(table: t, scheme: scheme, labeler: labeler, rightClickFlosses: rightClickFlosses)
        }

        private init(table: BindingTable, scheme: ControlLegend.Scheme, labeler: ControlLabeler, rightClickFlosses: Bool) {
            self.table = table
            self.scheme = scheme
            self.labeler = labeler
            self.rightClickFlosses = rightClickFlosses
        }

        /// Before any provider answers (and on iPhone and iPad in this release): the platform's
        /// table under the defaults in force, US labels, the generic family.
        public static func fallback(platform: ControlPlatform, scheme: ControlLegend.Scheme = .wasd,
                                    translate: @escaping @Sendable (String) -> String = { $0 }) -> Context {
            Context(table: StageControls.table(stored: nil, platform: platform), scheme: scheme,
                    labeler: ControlLabeler(family: .generic, translate: translate),
                    defaults: StageControls.defaultsTable(model: ControlModel(), platform: platform))
        }
    }

    // MARK: Labels

    public static func tokenLabel(_ token: String, _ ctx: Context) -> String {
        ctx.labeler.label(token)
    }

    /// The spoken name for a token's accessibility label (F18): a named key's name, a controller
    /// button's spoken name, else the printed label.
    public static func spokenLabel(_ token: String, labeler: ControlLabeler) -> String {
        if token.hasPrefix("p:"), let glyph = PadGlyphTable.glyph(labeler.family, token: token) {
            return labeler.translate(glyph.spoken)
        }
        let printed = labeler.label(token)
        return ControlLegend.spokenKeyNames[token].map(labeler.translate) ?? printed
    }

    /// The label a legend shows for an action in the context's scheme, or nil with no slot.
    public static func actionLabel(_ action: ControlAction, _ ctx: Context) -> String? {
        ControlLegend.slot(action, scheme: ctx.scheme, table: ctx.table).map { tokenLabel($0, ctx) }
    }

    /// The action's label, or "Not set".
    public static func label(_ action: ControlAction, _ ctx: Context) -> String {
        actionLabel(action, ctx) ?? ctx.t("Not set")
    }

    private static func isArrow(_ token: String) -> Bool { ["k:79", "k:80", "k:81", "k:82"].contains(token) }

    /// The four move keys in Up, Left, Down, Right order ("WASD"; "↑←↓→" for the arrows scheme).
    public static func moveKeysLabel(_ ctx: Context) -> String {
        let dirs: [ControlAction] = [.moveUp, .moveLeft, .moveDown, .moveRight]
        let labels: [String] = dirs.map { d in
            let slots = ctx.table[.kbm, d]
            let pick = (ctx.scheme == .arrows ? slots.first(where: isArrow) : slots.first { !isArrow($0) }) ?? slots.first
            return pick.map { tokenLabel($0, ctx) } ?? ""
        }
        return labels.allSatisfy { $0.count <= 1 } ? labels.joined() : labels.filter { !$0.isEmpty }.joined(separator: " ")
    }

    // MARK: The HUD's lines

    /// The move and scrub legend (the pause card, the focus pill): keys and scrub, or the controller's
    /// buttons, by the legend scheme. With auto-scrub on, Scrub reads "Scrubs while you move".
    public static func moveHint(_ ctx: Context, scrubAuto: Bool) -> String {
        if ctx.scheme == .pad {
            let rest = [label(.floss, ctx), label(.surge, ctx), label(.scan, ctx), label(.pause, ctx)]
            return scrubAuto
                ? ControlLegend.fillLabels(ctx.t("🎮 Stick: Scrubs while you move • {0} Floss • {1} Surge • {2} Scan • {3} Pause"), rest)
                : ControlLegend.fillLabels(ctx.t("🎮 Stick + {0}: Scrub • {1} Floss • {2} Surge • {3} Scan • {4} Pause"), [label(.scrub, ctx)] + rest)
        }
        return scrubAuto
            ? ControlLegend.fillLabels(ctx.t("{0}: Scrubs while you move"), [moveKeysLabel(ctx)])
            : ControlLegend.fillLabels(ctx.t("{0} + Click/{1}: Scrub"), [moveKeysLabel(ctx), label(.scrub, ctx)])
    }

    /// The Zip prompt in range, on a Mac (keys, a mouse or a controller).
    public static func zipReadyText(_ ctx: Context) -> String {
        ControlLegend.fillLabels(ctx.t("🧵 {0} to Zip!"), [label(.floss, ctx)])
    }

    /// The labels the goal line inserts: only once a keyboard or controller has been used in this
    /// stage ("in use"); pointer-only so far gives none (the lines without keys).
    public static func goalKeys(keysInUse: Bool, _ ctx: Context) -> ObjectiveKeys? {
        keysInUse ? ObjectiveKeys(floss: label(.floss, ctx), surge: label(.surge, ctx)) : nil
    }

    /// An action's keyboard slots in the locale's list form ("Esc or P"), or nil with none.
    public static func bindingList(_ action: ControlAction, _ ctx: Context) -> String? {
        let labels = ctx.table[.kbm, action].map { tokenLabel($0, ctx) }
        guard var out = labels.first else { return nil }
        let or = ctx.t("{0} or {1}")
        for next in labels.dropFirst() { out = ControlLegend.fillLabels(or, [out, next]) }
        return out
    }

    // MARK: The layout notice (A33)

    /// The one-time layout notice's text: the template translated whole, then filled with live labels
    /// (twin of the web's `layoutNoticeText`, src/ui/controlsUi.ts). The keys it names as "still work"
    /// are today's layout's (the legacy table), whatever the defaults in force.
    public static func layoutNoticeText(table: BindingTable, platform: ControlPlatform, labeler: ControlLabeler) -> String {
        let previous = ControlBindings.defaults(.legacy, platform)
        func slot(_ from: BindingTable, _ cls: BindingClass, _ action: ControlAction) -> String {
            from[cls, action].first.map { labeler.label($0) } ?? ""
        }
        let labels = [
            slot(table, .kbm, .floss), slot(table, .kbm, .surge), slot(table, .kbm, .scan),
            slot(previous, .kbm, .floss), slot(previous, .kbm, .surge), slot(previous, .kbm, .scan),
            slot(table, .pad, .floss), slot(table, .pad, .scan), slot(table, .pad, .toggleAutoScrub),
        ]
        return ControlLegend.fillLabels(labeler.translate(ControlsNoticeCopy.layoutNotice), labels)
    }

    // MARK: The tutorial

    /// One keycap: its printed label, and the controller token it shows (for the controller's own
    /// symbol; nil for keys and the move stick).
    public struct Keycap: Equatable, Sendable {
        public let label: String
        public let token: String?
        public init(label: String, token: String? = nil) {
            self.label = label
            self.token = token
        }
    }

    /// The keycaps for a tutorial line: move is the four keys (or the stick), the rest the legend's
    /// slot. The keyboard's Floss leaves out right-click (the card says "or right-click"). Touch and
    /// mouse draw the on-screen buttons instead (no keycaps).
    public static func tutorialKeycaps(_ refs: [TutorialKeyRef], scheme: TutorialInputScheme, _ ctx: Context) -> [String] {
        tutorialKeycapSlots(refs, scheme: scheme, ctx).map(\.label)
    }

    public static func tutorialKeycapSlots(_ refs: [TutorialKeyRef], scheme: TutorialInputScheme, _ ctx: Context) -> [Keycap] {
        guard scheme == .keys || scheme == .pad else { return [] }
        let c = ctx.with(scheme: scheme == .pad ? .pad : .wasd)
        var out: [Keycap] = []
        for ref in refs {
            guard let action = ref.action else {
                if scheme == .pad {
                    out.append(Keycap(label: ctx.t(moveStick)))
                } else {
                    for d in [ControlAction.moveUp, .moveLeft, .moveDown, .moveRight] {
                        let slots = c.table[.kbm, d]
                        if let slot = slots.first(where: { !isArrow($0) }) ?? slots.first { out.append(Keycap(label: tokenLabel(slot, c))) }
                    }
                }
                continue
            }
            let lineCtx = scheme == .keys && action == .floss ? c.withoutRightClickFloss() : c
            if let slot = ControlLegend.slot(action, scheme: lineCtx.scheme, table: lineCtx.table) {
                out.append(Keycap(label: tokenLabel(slot, lineCtx), token: scheme == .pad ? slot : nil))
            }
        }
        return out
    }
}
