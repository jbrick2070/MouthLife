import MouthLifeCore
import SwiftUI
#if canImport(GameController)
import GameController
#endif
#if canImport(UIKit)
import UIKit
#endif
#if os(macOS)
import AppKit
#endif

/// The Controls screen (DESIGN §2.13, slice 2.2g-c, K1c; web twin: src/ui/ControlsOverlay.ts): one
/// guide-and-options page on iPhone, iPad and Mac. "How buttons work" sits above the input switcher;
/// each input's section has its How to play picture, its action rows (the guide lines) and its options.
///
/// The content comes from the guide model (`ControlsGuide`, A35) and its words from
/// `ControlsScreenCopy`. It is built from standard controls (segmented `Picker`, `Toggle`, `Button`), so
/// roles and states come for free. From Settings it is pushed inside the Settings `NavigationStack`;
/// from the pause card it is a sheet (J5). The Touch picture is the tutorial's still frame with the
/// tutorial's button pictures (K2): no HUD clone, not hit-testable, hidden from accessibility.
struct ControlsScreen: View {
    enum Placement { case sheet, pushed }

    /// Posted when the screen opens, from any entry: the stage lets go of every held key, button and
    /// pointer (§5.6), so nothing held into the screen acts when play comes back.
    static let openedNotification = Notification.Name("mouthlife.controlsScreen.opened")

    let placement: Placement
    /// "Scrub automatically while moving": Scrub is Automatic. The Settings toggle and the pause line
    /// show the same value.
    @Binding var scrubAuto: Bool
    /// "Also scrub with Left Shift" (Mac).
    @Binding var leftShift: Bool
    /// The input to open on when the caller knows it (the pause card opened from a controller).
    let startInput: ControlsGuide.Input?
    let reduceMotion: Bool
    let onDemoSound: (TutorialPageId) -> Void

    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var typeSize
    @AppStorage(DuoSplit.leftHandedKey) private var leftHanded = false
    @AppStorage(DuoSplit.foldSeenKey) private var duoFoldSeen = false
    @State private var chosenInput: ControlsGuide.Input?
    @State private var padName: String?
    @State private var padFamily: PadFamily = .generic
    /// A hardware keyboard is attached (iPad and iPhone: `GCKeyboard.coalesced`, read only for presence).
    @State private var keyboardAttached = ControlsScreen.keyboardPresent
    @State private var tutorialOpen = false
    /// The controller's cursor over this screen (2.8b): the navigator owns it, not `@FocusState`.
    @StateObject private var cursor = PadCursorController()
    /// The remap rows' model (2.8): the stored controls value, the table in force and the open
    /// dialog. The defaults in force are `ControlModel.defaultsVersion`'s, never a literal.
    @State private var remap = ControlsRemap(raw: ControlsScreen.storedRaw(), platform: ControlsScreen.controlPlatform,
                                             version: ControlModel.defaultsVersion)
    /// Which chip (or "+ Add", one past the last chip) left and right have picked in each row.
    @State private var rowSlot: [String: Int] = [:]
    /// Where the cursor goes back to when a dialog closes: the row that opened it.
    @State private var panelReturn: String?
    /// The last change, shown under the rows and announced.
    @State private var lastResult: String?
    #if os(macOS)
    /// Reads keys and mouse buttons only while a dialog is open (capture, and Esc closing a dialog);
    /// a local monitor, removed when the dialog closes (A29: nothing global).
    @State private var captureMonitor: Any?
    #endif
    #if os(macOS)
    /// The Shift warning is open: Left Shift was asked for and is not yet confirmed.
    @State private var shiftWarnOpen = false
    @FocusState private var useLeftShiftFocused: Bool
    @FocusState private var leftShiftToggleFocused: Bool
    #endif

    init(
        placement: Placement,
        scrubAuto: Binding<Bool>,
        leftShift: Binding<Bool>,
        startInput: ControlsGuide.Input? = nil,
        reduceMotion: Bool = false,
        onDemoSound: @escaping (TutorialPageId) -> Void = { _ in }
    ) {
        self.placement = placement
        _scrubAuto = scrubAuto
        _leftShift = leftShift
        self.startInput = startInput
        self.reduceMotion = reduceMotion
        self.onDemoSound = onDemoSound
    }

    private var platform: ControlsGuide.Platform {
        #if os(macOS)
        return .mac
        #else
        return UIDevice.current.userInterfaceIdiom == .pad ? .ipad : .iphone
        #endif
    }

    private var env: ControlsGuide.Env {
        var env = ControlsGuide.Env(platform: platform)
        env.padName = padName
        env.keyboardSeen = platform == .mac || keyboardAttached
        env.lastGameplayInput = startInput
        // iPad and iPhone: Keyboard & Mouse (3.3) and Controller (3.4) beside Touch.
        env.iosKeyboard = true
        env.iosController = true
        return env
    }

    private var inputs: [ControlsGuide.InputEntry] { ControlsGuide.inputs(env) }

    /// The section shown: the one chosen here, else the one in use (§2.13).
    private var input: ControlsGuide.Input {
        if let chosenInput, inputs.contains(where: { $0.input == chosenInput }) { return chosenInput }
        return ControlsGuide.opensOn(env)
    }

    /// The class whose Scrub mode the open section's row shows and writes (DESIGN-212 §2.2a).
    private var scrubClass: BindingClass { input == .pad ? .pad : .kbm }

    /// Scrub's mode: the Controller section's row is the controller's own mode (`padScrubMode`).
    /// Elsewhere Automatic follows the Settings toggle's binding; otherwise the stored Hold or Tap on,
    /// tap off (2.6b).
    private var scrubMode: ScrubMode {
        if scrubClass == .pad { return remap.model.padScrubMode }
        if scrubAuto { return .auto }
        let stored = remap.model.scrubMode
        return stored == .auto ? .hold : stored
    }

    /// "How buttons work" with the stored Floss and Surge modes; Fire when full only while A8 lets it ship.
    private var block: ControlsGuide.HowButtonsWork {
        let model = remap.model
        return ControlsGuide.howButtonsWork(env, input: input, scrubMode: scrubMode, flossMode: model.flossMode, surgeMode: model.surgeMode,
                                            surgeAutoFireAvailable: ControlModel.surgeAutoFireAvailable)
    }

    /// The cursor's ids in focus order (`ControlsScreenIDs`); none while the tutorial covers the screen.
    private var cursorIDs: [String] {
        if tutorialOpen { return [] }
        var screen = ControlsScreenIDs.Screen(
            block: block,
            inputCount: inputs.count,
            input: input,
            options: ControlsGuide.options(input, platform: platform, duoFoldSeen: duoFoldSeen)
        )
        #if os(macOS)
        screen.shiftWarnOpen = shiftWarnOpen && !leftShift
        #endif
        if let cls = remapClass {
            var guide = ControlsGuide.Options(platform: platform, table: table)
            guide.scrubMode = scrubMode
            guide.swapSticks = remap.model.swapSticks
            screen.remapRows = ControlsGuide.rows(input, guide).flatMap(\.rows)
            screen.remapClass = cls
            screen.moveOpen = remap.movesOpen.contains(cls)
            screen.swapSticks = cls == .pad
            screen.buttonNames = cls == .pad
        }
        screen.panel = remap.panel
        if let target = remap.target, case .list = remap.panel { screen.listTokens = remap.listTokens(target) }
        var ids = ControlsScreenIDs.ordered(screen)
        // "Right-hand keys" sits after the options and before the resets (DESIGN-212 §6).
        if remap.panel == nil && showsPreset {
            ids.insert(Self.presetCursorID, at: ids.firstIndex(of: ControlsScreenIDs.resetInput) ?? ids.endIndex)
        }
        return ids
    }

    /// Back, Menu and the bumpers. With the screen open, Menu or B closes only this screen (the
    /// pause card stays; a second Menu resumes there). A dialog or the tutorial closes first.
    private func screenCommand(_ command: MenuCommand) {
        switch command {
        case .back, .menu:
            if remap.panel != nil {
                remap.cancel()
                return
            }
            if tutorialOpen {
                tutorialOpen = false
                return
            }
            #if os(macOS)
            if shiftWarnOpen && !leftShift {
                cancelLeftShift()
                return
            }
            #endif
            dismiss()
        case .prevSection, .nextSection:
            switchInput(by: command == .nextSection ? 1 : -1, wrap: true)
        default:
            break
        }
    }

    /// The bumpers wrap through the inputs; left and right on the switcher stop at the ends. The
    /// switcher's narrow-width menu is never opened from the controller.
    private func switchInput(by delta: Int, wrap: Bool) {
        let list = inputs.map(\.input)
        guard list.count > 1, let at = list.firstIndex(of: input) else { return }
        let next = wrap ? (at + delta + list.count) % list.count : at + delta
        guard list.indices.contains(next), list[next] != input else { return }
        chosenInput = list[next]
        AccessibilityNotification.Announcement(
            ControlsScreenCopy.context(t(ControlsScreenCopy.title), t(ControlsScreenCopy.inputName(list[next])), t: t)
        ).post()
    }

    /// Left and right on a segmented choice: the neighbouring segment, stopping at the ends.
    private static func neighbour<T: Equatable>(_ choices: [T], of value: T, by delta: Int) -> T? {
        guard let at = choices.firstIndex(of: value), choices.indices.contains(at + delta) else { return nil }
        return choices[at + delta]
    }

    /// The table in force: `ControlModel.defaultsVersion`'s defaults with the stored overrides (Left
    /// Shift on Scrub is one of them).
    private var table: BindingTable { remap.table }

    /// The section's remap class: Keyboard & Mouse or Controller, on the Mac, iPad and iPhone (3.3,
    /// 3.4). Touch is not remappable.
    private var remapClass: BindingClass? {
        switch input {
        case .kbm: return .kbm
        case .pad: return .pad
        case .touch: return nil
        }
    }

    private static var controlPlatform: ControlPlatform {
        #if os(macOS)
        return .mac
        #else
        return .ios
        #endif
    }

    /// The stored controls value (`mouthlife.controls.v1`, this device only), on every OS.
    private static func storedRaw() -> String? {
        UserDefaults.standard.string(forKey: ControlSettings.storageKey)
    }

    /// A hardware keyboard is attached: always on the Mac; on iPad and iPhone `GCKeyboard.coalesced`.
    private static var keyboardPresent: Bool {
        #if os(macOS)
        return true
        #elseif canImport(GameController)
        return GCKeyboard.coalesced != nil
        #else
        return false
        #endif
    }

    private func t(_ english: String) -> String { L10n.t(english) }

    // MARK: Body

    var body: some View {
        switch placement {
        case .sheet:
            NavigationStack {
                content
                    .toolbar {
                        ToolbarItem(placement: .confirmationAction) {
                            Button(t("Done")) { dismiss() }
                                .foregroundStyle(MLTheme.cyanAccent)
                                #if os(macOS)
                                // Esc and Cmd-. close the sheet on a Mac (M11).
                                .keyboardShortcut(.cancelAction)
                                #endif
                        }
                    }
            }
            .preferredColorScheme(.dark)
            #if os(macOS)
            .frame(minWidth: 460, idealWidth: 540, minHeight: 520, idealHeight: 680)
            #endif
        case .pushed:
            content
        }
    }

    private var content: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(t(ControlsScreenCopy.intro))
                    .font(.system(.subheadline, design: .rounded))
                    .foregroundStyle(MLTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
                howButtonsWork
                switcher
                section
            }
            .padding(16)
            .frame(maxWidth: 640, alignment: .leading)
            .frame(maxWidth: .infinity)
        }
        .safeAreaInset(edge: .bottom) { footer }
        .background(MLTheme.deepOcean.ignoresSafeArea())
        .navigationTitle(t(ControlsScreenCopy.title))
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        #endif
        .overlay {
            if tutorialOpen {
                // On the section's own scheme (2.2g-d); "See all controls" comes back here.
                TutorialView(
                    scheme: ControlsScreenCopy.tutorialScheme(input, platform: platform),
                    reduceMotion: reduceMotion,
                    onDemoSound: onDemoSound,
                    onPageTurn: {},
                    onClose: { tutorialOpen = false },
                    onSeeAllControls: { tutorialOpen = false }
                )
            }
        }
        #if os(macOS)
        .onExitCommand {
            if remap.panel != nil {
                remap.cancel()
            } else if tutorialOpen {
                tutorialOpen = false
            } else {
                dismiss()
            }
        }
        #endif
        .overlay { panelView }
        .padCursorHost(cursor)
        .onAppear {
            NotificationCenter.default.post(name: ControlsScreen.openedNotification, object: nil)
            reloadRemap()
            refreshPad(switchTo: false)
            cursor.onScreenCommand = { screenCommand($0) }
            cursor.setOrder(cursorIDs)
        }
        .onDisappear {
            #if os(macOS)
            stopCapture()
            #endif
        }
        .onChange(of: cursorIDs) { _, ids in cursor.setOrder(ids) }
        .onChange(of: remap.panel) { old, panel in panelChanged(from: old, to: panel) }
        // The Settings toggles and the pause line write the same value: read it again.
        .onChange(of: scrubAuto) { _, _ in reloadRemap() }
        .onChange(of: leftShift) { _, _ in reloadRemap() }
        #if canImport(GameController)
        .onReceive(NotificationCenter.default.publisher(for: .GCControllerDidConnect)) { _ in refreshPad(switchTo: true) }
        .onReceive(NotificationCenter.default.publisher(for: .GCControllerDidDisconnect)) { _ in refreshPad(switchTo: false) }
        #endif
        #if os(iOS)
        // Attaching a keyboard switches the screen to Keyboard & Mouse once and says so (I4).
        .onReceive(NotificationCenter.default.publisher(for: .GCKeyboardDidConnect)) { _ in refreshKeyboard(switchTo: true) }
        .onReceive(NotificationCenter.default.publisher(for: .GCKeyboardDidDisconnect)) { _ in refreshKeyboard(switchTo: false) }
        #endif
    }

    // MARK: How buttons work

    private var howButtonsWork: some View {
        let block = self.block
        return VStack(alignment: .leading, spacing: 8) {
            heading(t("How buttons work"))
            if let scrub = block.scrub {
                choiceRow(t("Scrub"), id: ControlsScreenIDs.howScrub, choice: scrub, name: Self.scrubChoiceName) { mode in
                    edit { $0.setScrubMode(mode, cls: scrubClass) }
                }
                Text(t("Automatic scrubs whenever you move."))
                    .modifier(HelpText())
            }
            if let floss = block.floss {
                choiceRow(t("Floss"), id: ControlsScreenIDs.howFloss, choice: floss, name: ControlsScreenCopy.flossChoiceName) { mode in
                    edit { $0.setFlossMode(mode) }
                }
                Text(t(ControlsScreenCopy.flossHelp))
                    .modifier(HelpText())
            }
            if let surge = block.surge {
                choiceRow(t("Surge"), id: ControlsScreenIDs.howSurge, choice: surge, name: ControlsScreenCopy.surgeChoiceName) { mode in
                    edit { $0.setSurgeMode(mode) }
                }
                Text(t(ControlsScreenCopy.surgeHelp))
                    .modifier(HelpText())
            }
            if block.touchLine {
                Text(t("Touch scrubs while you hold."))
                    .modifier(HelpText())
            }
        }
        .mlGlassCard()
    }

    /// One "How buttons work" row: its name and a segmented choice, one cursor stop whose left and
    /// right pick the neighbouring choice.
    private func choiceRow<Mode: Hashable & Sendable>(
        _ title: String, id: String, choice: ControlsGuide.HowButtonsWork.Choice<Mode>, name: @escaping (Mode) -> String,
        set: @escaping (Mode) -> Void
    ) -> some View {
        HStack(spacing: 10) {
            Text(title)
                .font(.system(.subheadline, design: .rounded, weight: .bold))
                .foregroundStyle(MLTheme.textPrimary)
                .accessibilityHidden(true)
            Picker(title, selection: Binding(get: { choice.value }, set: { set($0) })) {
                ForEach(choice.choices, id: \.self) { mode in
                    Text(t(name(mode))).tag(mode)
                }
            }
            .pickerStyle(.segmented)
            .labelsHidden()
            .padCursor(id: id, signature: "\(choice.value)", actions: PadCursorActions(
                left: { if let next = Self.neighbour(choice.choices, of: choice.value, by: -1) { set(next) } },
                right: { if let next = Self.neighbour(choice.choices, of: choice.value, by: 1) { set(next) } }
            ))
        }
    }

    private static func scrubChoiceName(_ mode: ScrubMode) -> String {
        switch mode {
        case .hold: return "Hold"
        case .toggle: return "Tap on, tap off"
        case .auto: return "Automatic"
        }
    }

    // MARK: Switcher

    /// Every input the device supports, opened on the one in use. It turns into a menu when the
    /// segments do not fit (large text, narrow width). One input shows as a heading.
    @ViewBuilder
    private var switcher: some View {
        if inputs.count > 1 {
            let selection = Binding(get: { input }, set: { chosenInput = $0 })
            ViewThatFits(in: .horizontal) {
                Picker(t(ControlsScreenCopy.title), selection: selection) { inputOptions }
                    .pickerStyle(.segmented)
                    .labelsHidden()
                Picker(t(ControlsScreenCopy.title), selection: selection) { inputOptions }
                    .pickerStyle(.menu)
                    .labelsHidden()
            }
            .padCursor(id: ControlsScreenIDs.switcher, signature: input.rawValue, actions: PadCursorActions(
                left: { switchInput(by: -1, wrap: false) },
                right: { switchInput(by: 1, wrap: false) }
            ))
        } else {
            heading(t(ControlsScreenCopy.inputName(input)))
        }
    }

    private var inputOptions: some View {
        ForEach(inputs.map(\.input), id: \.self) { input in
            Text(t(ControlsScreenCopy.inputName(input))).tag(input)
        }
    }

    // MARK: Section

    private var section: some View {
        let options = ControlsGuide.options(input, platform: platform, duoFoldSeen: duoFoldSeen)
        var guide = ControlsGuide.Options(platform: platform, table: table)
        guide.scrubMode = scrubMode
        guide.duoFoldSeen = duoFoldSeen
        guide.swapSticks = remap.model.swapSticks
        let groups = ControlsGuide.rows(input, guide)
        let status = inputs.first { $0.input == input }?.status
        return VStack(alignment: .leading, spacing: 12) {
            if let status {
                Text(ControlsScreenCopy.statusText(status, padName: padName, t: t))
                    .font(.system(.subheadline, design: .rounded, weight: .bold))
                    .foregroundStyle(MLTheme.textPrimary)
            }
            if let cls = remapClass, remap.isCustom(cls) {
                // Words and a shape, never colour alone.
                Label(t(ControlsScreenCopy.custom), systemImage: "slider.horizontal.3")
                    .font(.system(.caption, design: .rounded, weight: .bold))
                    .foregroundStyle(MLTheme.textPrimary)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 4)
                    .background(Capsule().strokeBorder(MLTheme.cyanAccent, lineWidth: 1.5))
            }
            heading(t("How to play"))
            if input == .touch { touchPicture }
            Button(t("Play the tutorial again")) { tutorialOpen = true }
                .buttonStyle(MLGlassPillButtonStyle())
                .padCursor(id: ControlsScreenIDs.tutorial, actions: PadCursorActions(activate: { tutorialOpen = true }))
            ForEach(Array(groups.enumerated()), id: \.offset) { _, group in
                heading(t(group.group == .play ? "Play" : "Game"))
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(Array(group.rows.enumerated()), id: \.offset) { _, row in
                        rowView(row)
                    }
                }
            }
            if input == .touch && platform == .ipad {
                Text(t(ControlsScreenCopy.pointerNote))
                    .modifier(HelpText())
            }
            if let lastResult, remapClass != nil {
                Text(lastResult)
                    .font(.system(.footnote, design: .rounded, weight: .semibold))
                    .foregroundStyle(MLTheme.mintClean)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if !options.isEmpty || remapClass == .pad || showsPreset {
                heading(t("Options"))
                ForEach(options, id: \.self) { option in
                    optionView(option)
                }
                if showsPreset {
                    presetRow
                }
                if remapClass == .pad {
                    swapSticksRow
                    buttonNamesRow
                    // The system-remap note (F9), only while play reads the unmapped view.
                    if let note = PadSourceNoteProvider.note {
                        Text(note)
                            .modifier(HelpText())
                    }
                }
            }
            if let cls = remapClass { resetButtons(cls) }
            Text(t("Menu buttons do not change."))
                .modifier(HelpText())
        }
    }

    // MARK: Rows

    /// One row is one accessibility element: the action's name, then what it is bound to.
    @ViewBuilder
    private func rowView(_ row: ControlsGuide.Row) -> some View {
        switch row {
        case let .move(tokens, stick):
            let guideRow = Group {
                if let stick {
                    textRow(name: t(ControlsScreenCopy.moveName), lines: [t(ControlsScreenCopy.padMoveText(stick))])
                } else {
                    chipRow(
                        name: t(ControlsScreenCopy.moveName),
                        groups: ControlsScreenCopy.moveGroups(tokens),
                        spoken: ControlsScreenCopy.moveSpoken(tokens, family: padFamily, t: t),
                        note: nil
                    )
                }
            }
            if let cls = remapClass {
                moveRemap(cls, guideRow: guideRow)
            } else {
                guideRow
            }
        case let .action(action, tokens, scrubsWhileYouMove):
            if let cls = remapClass {
                remapRow(action, cls, tokens: tokens, note: scrubsWhileYouMove ? t(ControlsScreenCopy.scrubsWhileYouMove) : nil)
            } else {
                chipRow(
                    name: t(ControlsScreenCopy.actionName(action)),
                    groups: tokens.isEmpty ? [] : [tokens],
                    spoken: ControlsScreenCopy.spokenList(tokens.map { t(ControlsScreenCopy.chip($0, family: padFamily).spoken) }, t: t),
                    note: scrubsWhileYouMove ? t(ControlsScreenCopy.scrubsWhileYouMove) : nil
                )
            }
        case let .fixed(id, stick):
            // With Swap sticks on, the stick rows read "Right stick: move" and "Left stick: aim" (DESIGN-212 §6).
            if let text = ControlsScreenCopy.fixedText(id, stick: stick) {
                Text(t(text))
                    .font(.system(.subheadline, design: .rounded))
                    .foregroundStyle(MLTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .modifier(RowBackground())
            }
        case let .touch(id, steer):
            textRow(name: t(ControlsScreenCopy.touchName(id)), lines: ControlsScreenCopy.touchLines(id, platform: platform, steer: steer).map(t))
        }
    }

    /// Name and chips side by side; stacked at the accessibility text sizes, with the chips wrapping.
    private func chipRow(name: String, groups: [[String]], spoken: String, note: String?) -> some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6)) : AnyLayout(HStackLayout(alignment: .center, spacing: 12))
        return VStack(alignment: .leading, spacing: 4) {
            layout {
                Text(name)
                    .font(.system(.subheadline, design: .rounded, weight: .bold))
                    .foregroundStyle(MLTheme.textPrimary)
                    .frame(minWidth: typeSize.isAccessibilitySize ? nil : 110, alignment: .leading)
                chips(groups)
                Spacer(minLength: 0)
            }
            if let note {
                Text(note)
                    .font(.system(.caption, design: .rounded, weight: .semibold))
                    .foregroundStyle(MLTheme.mintClean)
            }
        }
        .modifier(RowBackground())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(name)
        .accessibilityValue(note.map { "\(spoken). \($0)" } ?? spoken)
    }

    /// Key shapes from the tutorial (`TutorialKeycaps`); two groups read "{0} or {1}" in the
    /// translator's order ("W A S D or the arrow keys").
    @ViewBuilder
    private func chips(_ groups: [[String]]) -> some View {
        let labels = groups.map { $0.map { ControlsScreenCopy.chip($0, family: padFamily).label }.map(t) }
        if labels.isEmpty {
            Text(t(ControlsScreenCopy.notSet))
                .font(.system(.caption, design: .rounded).italic())
                .foregroundStyle(MLTheme.textSecondary)
        } else if labels.count == 1 {
            ChipFlow { TutorialKeycaps(keys: labels[0]) }
        } else {
            ChipFlow {
                ForEach(Array(Self.templateParts(t("{0} or {1}")).enumerated()), id: \.offset) { _, part in
                    switch part {
                    case let .slot(i):
                        if labels.indices.contains(i) { TutorialKeycaps(keys: labels[i]) }
                    case let .text(text):
                        Text(text)
                            .font(.system(.caption, design: .rounded))
                            .foregroundStyle(MLTheme.textSecondary)
                    }
                }
            }
        }
    }

    private enum TemplatePart { case slot(Int), text(String) }

    /// A translated template split into its slots and the words between them.
    private static func templateParts(_ template: String) -> [TemplatePart] {
        var parts: [TemplatePart] = []
        var rest = Substring(template)
        while let open = rest.range(of: "{"), let close = rest[open.upperBound...].range(of: "}"),
              let i = Int(rest[open.upperBound..<close.lowerBound]) {
            let before = rest[..<open.lowerBound].trimmingCharacters(in: .whitespaces)
            if !before.isEmpty { parts.append(.text(before)) }
            parts.append(.slot(i))
            rest = rest[close.upperBound...]
        }
        let tail = rest.trimmingCharacters(in: .whitespaces)
        if !tail.isEmpty { parts.append(.text(tail)) }
        return parts
    }

    private func textRow(name: String, lines: [String]) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(name)
                .font(.system(.subheadline, design: .rounded, weight: .bold))
                .foregroundStyle(MLTheme.textPrimary)
            ForEach(Array(lines.enumerated()), id: \.offset) { _, line in
                Text(line)
                    .font(.system(.subheadline, design: .rounded))
                    .foregroundStyle(MLTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .modifier(RowBackground())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(name)
        .accessibilityValue(lines.joined(separator: " "))
    }

    // MARK: Remap rows (slice 2.8)

    /// Move's guide row with Change, which opens its four direction rows (K8). On the controller the
    /// stick stays fixed; the four D-pad slots are the rows.
    @ViewBuilder
    private func moveRemap(_ cls: BindingClass, guideRow: some View) -> some View {
        let open = remap.movesOpen.contains(cls)
        VStack(alignment: .leading, spacing: 6) {
            guideRow
            Button { toggleMove(cls) } label: {
                Label(t(ControlsScreenCopy.change), systemImage: open ? "chevron.up" : "chevron.down")
            }
            .buttonStyle(MLGlassPillButtonStyle(tint: open ? MLTheme.cyanAccent : MLTheme.textSecondary))
            .accessibilityLabel(Text(verbatim: ControlsScreenCopy.context(t(ControlsScreenCopy.change), t(ControlsScreenCopy.moveName), t: t)))
            .accessibilityAddTraits(open ? .isSelected : [])
            .padCursor(id: ControlsScreenIDs.move(cls), signature: "\(open)", actions: PadCursorActions(activate: { toggleMove(cls) }))
            if open {
                ForEach([ControlAction.moveUp, .moveDown, .moveLeft, .moveRight], id: \.self) { action in
                    remapRow(action, cls, tokens: table[cls, action], note: nil)
                        .padding(.leading, 12)
                }
            }
        }
    }

    private func toggleMove(_ cls: BindingClass) {
        if remap.movesOpen.contains(cls) { remap.movesOpen.remove(cls) } else { remap.movesOpen.insert(cls) }
    }

    /// One remap row: the action's name, its chips as key shapes, then "+ Add". It is one focus stop
    /// and one cursor stop; left and right pick a chip or Add, and activating opens that chip's panel
    /// (Change, Remove, Reset this row) or capture. VoiceOver reads it as one element with a custom
    /// action per chip ("Surge, slot 1, Semicolon") and one for Add.
    private func remapRow(_ action: ControlAction, _ cls: BindingClass, tokens: [String], note: String?) -> some View {
        let id = ControlsScreenIDs.row(cls, action)
        let name = t(ControlsScreenCopy.actionName(action))
        let chips = tokens.map { ControlsScreenCopy.chip($0, family: padFamily) }
        let canAdd = remap.canAdd(action, cls)
        let lastSlot = canAdd ? tokens.count : max(tokens.count - 1, 0)
        let slot = min(rowSlot[id] ?? 0, lastSlot)
        let picking = cursor.showsOutline && cursor.current == id
        let spoken = ControlsScreenCopy.spokenList(chips.map { t($0.spoken) }, t: t)
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6)) : AnyLayout(HStackLayout(alignment: .center, spacing: 12))
        return VStack(alignment: .leading, spacing: 4) {
            layout {
                Text(name)
                    .font(.system(.subheadline, design: .rounded, weight: .bold))
                    .foregroundStyle(MLTheme.textPrimary)
                    .frame(minWidth: typeSize.isAccessibilitySize ? nil : 110, alignment: .leading)
                ChipFlow {
                    if tokens.isEmpty {
                        Text(t(ControlsScreenCopy.notSet))
                            .font(.system(.caption, design: .rounded).italic())
                            .foregroundStyle(MLTheme.textSecondary)
                    }
                    ForEach(Array(tokens.enumerated()), id: \.offset) { index, token in
                        Button {
                            rowSlot[id] = index
                            openPanel(from: id) { $0.openChip(action, cls, token: token) }
                        } label: {
                            TutorialKeycaps(keys: [t(chips[index].label)])
                                .padding(2)
                                .overlay(picked(picking && slot == index))
                        }
                        .buttonStyle(.plain)
                    }
                    if canAdd {
                        Button {
                            rowSlot[id] = tokens.count
                            openPanel(from: id) { $0.beginAdd(action, cls) }
                        } label: {
                            Label(t(ControlsScreenCopy.add), systemImage: "plus")
                                .font(.system(.caption, design: .rounded, weight: .bold))
                                .padding(.horizontal, 8)
                                .padding(.vertical, 4)
                                .overlay(picked(picking && slot == tokens.count))
                        }
                        .buttonStyle(.plain)
                        .foregroundStyle(MLTheme.cyanAccent)
                    }
                }
                Spacer(minLength: 0)
            }
            if let note {
                Text(note)
                    .font(.system(.caption, design: .rounded, weight: .semibold))
                    .foregroundStyle(MLTheme.mintClean)
            }
        }
        .modifier(RowBackground())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(name)
        .accessibilityValue(note.map { "\(spoken). \($0)" } ?? spoken)
        .accessibilityHint(t(ControlsScreenCopy.rowHint))
        .accessibilityAction { activateRow(action, cls, tokens: tokens, slot: slot) }
        .accessibilityActions {
            ForEach(Array(tokens.enumerated()), id: \.offset) { index, token in
                Button(ControlsScreenCopy.slotText(name, slot: index + 1, spoken: t(chips[index].spoken), t: t)) {
                    rowSlot[id] = index
                    openPanel(from: id) { $0.openChip(action, cls, token: token) }
                }
            }
            if canAdd {
                Button(t(ControlsScreenCopy.add)) { openPanel(from: id) { $0.beginAdd(action, cls) } }
            }
        }
        .padCursor(id: id, signature: "\(tokens.joined(separator: ","))|\(slot)|\(canAdd)", actions: PadCursorActions(
            activate: { activateRow(action, cls, tokens: tokens, slot: slot) },
            left: { rowSlot[id] = max(slot - 1, 0) },
            right: { rowSlot[id] = min(slot + 1, lastSlot) }
        ))
    }

    /// The chip or Add that left and right picked, marked with a shape as well as the outline.
    private func picked(_ on: Bool) -> some View {
        RoundedRectangle(cornerRadius: 6, style: .continuous)
            .strokeBorder(on ? Color.white : Color.clear, lineWidth: 2)
            .allowsHitTesting(false)
    }

    private func activateRow(_ action: ControlAction, _ cls: BindingClass, tokens: [String], slot: Int) {
        let id = ControlsScreenIDs.row(cls, action)
        if tokens.indices.contains(slot) {
            openPanel(from: id) { $0.openChip(action, cls, token: tokens[slot]) }
        } else {
            openPanel(from: id) { $0.beginAdd(action, cls) }
        }
    }

    /// The cursor's stop for the Keyboard & Mouse "Right-hand keys" row (DESIGN-212 §6), placed after
    /// the section's options and before its resets.
    static let presetCursorID = "controls.option.preset"

    /// The Keyboard & Mouse section shows "Right-hand keys" under the new defaults.
    private var showsPreset: Bool { remapClass == .kbm && remap.presetShown }

    /// "Right-hand keys" (DESIGN-212 §6): the two presets, named by their keys joined in code ("L ; '",
    /// "J K L"; never translated), and the help line. A choice that would replace the player's own
    /// Floss, Surge or Scan keys asks first; left and right step through the choices.
    private var presetRow: some View {
        let current = remap.preset
        let choices = ControlsScreenCopy.presetChoices
        return VStack(alignment: .leading, spacing: 6) {
            Text(t(ControlsScreenCopy.presetRow))
                .font(.system(.subheadline, design: .rounded, weight: .bold))
                .foregroundStyle(MLTheme.textPrimary)
                .accessibilityAddTraits(.isHeader)
            ChipFlow(spacing: 6) {
                ForEach(choices, id: \.self) { choice in
                    Button { choosePreset(choice) } label: {
                        Text(ControlsScreenCopy.presetName(choice, platform: Self.controlPlatform))
                    }
                    .buttonStyle(MLGlassPillButtonStyle(tint: choice == current ? MLTheme.cyanAccent : MLTheme.textSecondary))
                    .accessibilityLabel(ControlsScreenCopy.presetSpoken(choice, platform: Self.controlPlatform, t: t))
                    .accessibilityAddTraits(choice == current ? .isSelected : [])
                }
            }
            Text(t(ControlsScreenCopy.presetHelp))
                .modifier(HelpText())
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .modifier(RowBackground())
        .padCursor(id: ControlsScreen.presetCursorID, signature: current.rawValue, actions: PadCursorActions(
            left: { if let next = Self.neighbour(choices, of: current, by: -1) { choosePreset(next) } },
            right: { if let next = Self.neighbour(choices, of: current, by: 1) { choosePreset(next) } }
        ))
    }

    /// Switches at once, or opens the question (the cursor comes back to the row when it closes).
    private func choosePreset(_ choice: ControlPreset) {
        panelReturn = ControlsScreen.presetCursorID
        edit { $0.choosePreset(choice) }
    }

    /// "Swap sticks": the right stick moves and the left aims. Stored at once; the stage reads it
    /// when play continues (its route starts again from a fresh baseline).
    private var swapSticksRow: some View {
        let on = remap.model.swapSticks
        return Toggle(t(ControlsScreenCopy.swapSticks), isOn: Binding(get: { remap.model.swapSticks }, set: { setSwapSticks($0) }))
            .font(.system(.subheadline, design: .rounded, weight: .medium))
            .tint(MLTheme.cyanAccent)
            .padCursor(id: ControlsScreenIDs.swapSticks, signature: "\(on)", actions: PadCursorActions(activate: { setSwapSticks(!on) }))
            .modifier(RowBackground())
    }

    private func setSwapSticks(_ on: Bool) {
        edit { $0.setSwapSticks(on) }
    }

    /// "Button names" (K10): Automatic, Xbox, PlayStation, Nintendo, Generic. The brands are never
    /// translated. Left and right step through them.
    private var buttonNamesRow: some View {
        let current = remap.model.padGlyphs
        let choices = ControlsScreenCopy.glyphChoices
        return VStack(alignment: .leading, spacing: 6) {
            Text(t(ControlsScreenCopy.buttonNames))
                .font(.system(.subheadline, design: .rounded, weight: .bold))
                .foregroundStyle(MLTheme.textPrimary)
                .accessibilityAddTraits(.isHeader)
            ChipFlow(spacing: 6) {
                ForEach(choices, id: \.self) { choice in
                    let name = ControlsScreenCopy.glyphChoiceName(choice)
                    Button { setGlyphs(choice) } label: {
                        Text(name.brand ? name.text : t(name.text))
                    }
                    .buttonStyle(MLGlassPillButtonStyle(tint: choice == current ? MLTheme.cyanAccent : MLTheme.textSecondary))
                    .accessibilityAddTraits(choice == current ? .isSelected : [])
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .modifier(RowBackground())
        .padCursor(id: ControlsScreenIDs.buttonNames, signature: current.rawValue, actions: PadCursorActions(
            left: { if let next = Self.neighbour(choices, of: current, by: -1) { setGlyphs(next) } },
            right: { if let next = Self.neighbour(choices, of: current, by: 1) { setGlyphs(next) } }
        ))
    }

    private func setGlyphs(_ choice: PadGlyphs) {
        edit { $0.setPadGlyphs(choice) }
        refreshPad(switchTo: false)
    }

    /// "Reset {0}" for this input and "Reset all controls". Both ask first, then say what happened.
    private func resetButtons(_ cls: BindingClass) -> some View {
        let inputName = t(ControlsScreenCopy.inputName(cls == .kbm ? .kbm : .pad))
        return VStack(alignment: .leading, spacing: 8) {
            Button(ControlsScreenCopy.resetInputText(inputName, t: t)) {
                openPanel(from: ControlsScreenIDs.resetInput) { $0.askReset(.input(cls)) }
            }
            .buttonStyle(MLGlassPillButtonStyle(tint: MLTheme.textSecondary))
            .padCursor(id: ControlsScreenIDs.resetInput, actions: PadCursorActions(activate: {
                openPanel(from: ControlsScreenIDs.resetInput) { $0.askReset(.input(cls)) }
            }))
            Button(t(ControlsScreenCopy.resetAll)) {
                openPanel(from: ControlsScreenIDs.resetAll) { $0.askReset(.all) }
            }
            .buttonStyle(MLGlassPillButtonStyle(tint: MLTheme.textSecondary))
            .padCursor(id: ControlsScreenIDs.resetAll, actions: PadCursorActions(activate: {
                openPanel(from: ControlsScreenIDs.resetAll) { $0.askReset(.all) }
            }))
        }
    }

    // MARK: Dialogs (in the screen, S3)

    /// The open dialog, drawn over the screen as a card: never a system alert, sheet or menu, so the
    /// controller's cursor can outline and press every button in it.
    @ViewBuilder
    private var panelView: some View {
        if let panel = remap.panel {
            ZStack {
                Color.black.opacity(0.55)
                    .ignoresSafeArea()
                    .onTapGesture { remap.cancel() }
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 12) {
                    panelContent(panel)
                }
                .padding(16)
                .frame(maxWidth: 480, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(MLTheme.deepOcean))
                .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Color.white.opacity(0.25), lineWidth: 1))
                .padding(16)
                .accessibilityElement(children: .contain)
                .accessibilityAddTraits(.isModal)
            }
        }
    }

    private func chipLabel(_ token: String) -> String { t(ControlsScreenCopy.chip(token, family: padFamily).label) }
    private func actionName(_ action: ControlAction) -> String { t(ControlsScreenCopy.actionName(action)) }

    @ViewBuilder
    private func panelContent(_ panel: ControlsRemap.Panel) -> some View {
        switch panel {
        case let .chip(action, cls, token, refusal):
            let slot = (table[cls, action].firstIndex(of: token) ?? 0) + 1
            panelText(ControlsScreenCopy.slotText(actionName(action), slot: slot, spoken: t(ControlsScreenCopy.chip(token, family: padFamily).spoken), t: t), title: true)
            if let refusal {
                refusalLine(ControlsScreenCopy.refusalText(refusal, chip: chipLabel(token), action: actionName(action), t: t))
            }
            panelButton(t(ControlsScreenCopy.change), id: ControlsScreenIDs.chipChange, primary: true) {
                remap.beginChange(action, cls, oldToken: token)
            }
            panelButton(ControlsScreenCopy.removeText(chipLabel(token), from: actionName(action), t: t), id: ControlsScreenIDs.chipRemove) {
                edit { $0.remove(action, cls, token: token) }
            }
            panelButton(t(ControlsScreenCopy.resetRow), id: ControlsScreenIDs.chipResetRow) {
                edit { $0.resetRow(action, cls) }
            }
            panelButton(t("Cancel"), id: ControlsScreenIDs.chipCancel) { remap.cancel() }
        case let .capture(target, refusal):
            // Press a key or a mouse button now (the Mac reads them in `startCapture`). Controller
            // buttons come from the one pad owner while this prompt is open for a controller row
            // (`syncPadCapture`, `PadCaptureRequest`); B, Esc, Cmd-. and Cancel cancel.
            panelText(ControlsScreenCopy.capturePrompt(actionName(target.action), t: t), title: true)
            if let refusal {
                refusalLine(ControlsScreenCopy.refusalText(refusal, chip: chipLabel(refusal.token), action: actionName(refusal.action), t: t))
            }
            panelButton(t(ControlsScreenCopy.chooseFromList), id: ControlsScreenIDs.captureList, primary: true) { remap.chooseFromList() }
            panelButton(t("Cancel"), id: ControlsScreenIDs.captureCancel) { remap.cancel() }
            #if os(iOS)
            if target.cls == .kbm {
                // iPad and iPhone read the next key here (3.3); Esc and Cmd-. cancel.
                IOSKeyCapture(choose: { token in edit { $0.choose(token) } }, cancel: { remap.cancel() })
                    .frame(width: 1, height: 1)
                    .accessibilityHidden(true)
            }
            #endif
        case let .list(target):
            panelText(ControlsScreenCopy.listTitle(actionName(target.action), t: t), title: true)
            ScrollView {
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(remap.listTokens(target), id: \.self) { token in
                        let chip = ControlsScreenCopy.chip(token, family: padFamily)
                        Button { edit { $0.choose(token) } } label: {
                            HStack(spacing: 10) {
                                TutorialKeycaps(keys: [t(chip.label)])
                                if chip.spoken != chip.label {
                                    Text(t(chip.spoken))
                                        .font(.system(.subheadline, design: .rounded))
                                        .foregroundStyle(MLTheme.textSecondary)
                                }
                                Spacer(minLength: 0)
                            }
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(t(chip.spoken))
                        .padCursor(id: ControlsScreenIDs.listItem(token), actions: PadCursorActions(activate: { edit { $0.choose(token) } }))
                    }
                }
                .padding(4)
            }
            .frame(maxHeight: 320)
            panelButton(t("Cancel"), id: ControlsScreenIDs.listCancel) { remap.cancel() }
        case let .warning(_, token):
            // Space (Mac) and Enter have their own words (DESIGN-212 §6); Shift keeps the Mac variant.
            if let words = ControlsScreenCopy.warningText(for: token) {
                panelText(t(words), title: false)
            } else {
                #if os(macOS)
                panelText(t(MacShiftWarning.text), title: false)
                #endif
            }
            panelButton(ControlsScreenCopy.useText(chipLabel(token), t: t), id: ControlsScreenIDs.warningUse, primary: true) {
                edit { $0.confirmWarning() }
            }
            panelButton(t("Cancel"), id: ControlsScreenIDs.warningCancel) { remap.cancel() }
        case let .conflict(target, token, other, offers, blocked):
            Label {
                Text(ControlsScreenCopy.conflictText(chipLabel(token), other: actionName(other), t: t))
                    .font(.system(.headline, design: .rounded, weight: .bold))
                    .foregroundStyle(MLTheme.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
            } icon: {
                Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(MLTheme.fluorapatiteGold)
            }
            if blocked {
                refusalLine(ControlsScreenCopy.refusalText(.init(reason: .needsOne, token: token, action: other, cls: target.cls),
                                                           chip: chipLabel(token), action: actionName(other), t: t))
            }
            ForEach(Array(offers.enumerated()), id: \.offset) { index, offer in
                let words = offer == .swap ? t(ControlsScreenCopy.swap) : offer == .replace ? t(ControlsScreenCopy.replace) : t("Cancel")
                panelButton(words, id: ControlsScreenIDs.conflict(offer), primary: index == 0 && offer != .cancel) {
                    edit { $0.resolve(offer) }
                }
            }
        case .confirmReset(let scope):
            switch scope {
            case .input(let cls):
                let inputName = t(ControlsScreenCopy.inputName(cls == .kbm ? .kbm : .pad))
                panelText(ControlsScreenCopy.resetInputConfirm(inputName, t: t), title: true)
                panelButton(ControlsScreenCopy.resetInputText(inputName, t: t), id: ControlsScreenIDs.confirmReset, primary: true) {
                    edit { $0.confirmReset() }
                }
            case .all:
                panelText(t(ControlsScreenCopy.resetAllConfirm), title: true)
                panelButton(t(ControlsScreenCopy.resetAll), id: ControlsScreenIDs.confirmReset, primary: true) {
                    edit { $0.confirmReset() }
                }
            case .preset:
                // A new Right-hand keys preset clears the keyboard's own Floss, Surge and Scan keys (§5.5).
                panelText(t(ControlsScreenCopy.presetConfirm), title: true)
                panelButton(t(ControlsScreenCopy.presetSwitch), id: ControlsScreenIDs.confirmReset, primary: true) {
                    edit { $0.confirmReset() }
                }
            }
            panelButton(t("Cancel"), id: ControlsScreenIDs.confirmCancel) { remap.cancel() }
        }
    }

    private func panelText(_ text: String, title: Bool) -> some View {
        Text(text)
            .font(title ? .system(.headline, design: .rounded, weight: .bold) : .system(.subheadline, design: .rounded))
            .foregroundStyle(MLTheme.textPrimary)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(title ? .isHeader : [])
    }

    /// A refusal, with an icon as well as words.
    private func refusalLine(_ text: String) -> some View {
        Label {
            Text(text)
                .font(.system(.subheadline, design: .rounded, weight: .semibold))
                .foregroundStyle(MLTheme.textPrimary)
                .fixedSize(horizontal: false, vertical: true)
        } icon: {
            Image(systemName: "nosign").foregroundStyle(MLTheme.fluorapatiteGold)
        }
    }

    /// A dialog button, registered with the cursor. The first one is the default (Return).
    @ViewBuilder
    private func panelButton(_ title: String, id: String, primary: Bool = false, action: @escaping () -> Void) -> some View {
        let button = Button(action: action) {
            Text(title)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .buttonStyle(MLGlassPillButtonStyle(tint: primary ? MLTheme.cyanAccent : MLTheme.textSecondary))
        .padCursor(id: id, actions: PadCursorActions(activate: action))
        if primary {
            button.keyboardShortcut(.defaultAction)
        } else {
            button
        }
    }

    // MARK: Remap state

    /// Opens a dialog from a row; the cursor comes back to that row when it closes.
    private func openPanel(from id: String, _ body: (inout ControlsRemap) -> Void) {
        reloadRemap()
        panelReturn = id
        body(&remap)
    }

    /// Runs one edit on the stored value as it is now, then stores and announces the result.
    private func edit(_ body: (inout ControlsRemap) -> ControlsRemap.Outcome) {
        reloadRemap()
        var next = remap
        let outcome = body(&next)
        remap = next
        guard outcome == .stored else { return }
        UserDefaults.standard.set(remap.raw, forKey: ControlSettings.storageKey)
        // The Settings toggles and the pause line show the same stored value: tell their owner.
        let settings = ControlSettings.parse(remap.raw)
        if scrubAuto != settings.scrubWhileMoving { scrubAuto = settings.scrubWhileMoving }
        #if os(macOS)
        if leftShift != settings.scrubWithLeftShift { leftShift = settings.scrubWithLeftShift }
        #endif
        NotificationCenter.default.post(name: ControlsRemap.changedNotification, object: nil)
        if let announcement = remap.announcement {
            let text = ControlsScreenCopy.announcementText(announcement, family: padFamily, t: t)
            lastResult = text
            AccessibilityNotification.Announcement(text).post()
        }
    }

    private func reloadRemap() {
        remap.reload(Self.storedRaw())
    }

    /// A dialog opened, changed or closed: the cursor goes to its first button, or back to the row
    /// that opened it. On the Mac a local key and mouse monitor runs while one is open.
    private func panelChanged(from old: ControlsRemap.Panel?, to panel: ControlsRemap.Panel?) {
        syncPadCapture()
        if let panel {
            let listTokens = remap.target.map { remap.listTokens($0) } ?? []
            cursor.setOrder(cursorIDs, prefer: ControlsScreenIDs.panel(panel, listTokens: listTokens).first)
            #if os(macOS)
            startCapture()
            #endif
        } else {
            cursor.setOrder(cursorIDs, prefer: panelReturn)
            #if os(macOS)
            stopCapture()
            #endif
        }
    }

    /// The capture prompt is open for a controller row: the pad owner reads the next press for it
    /// (`PadCaptureReader`, the view play will read once the override exists), and B cancels. Each
    /// result asks again, so a refused button can be tried again with a fresh press and the prompt
    /// that stays open after a refusal keeps listening. Any other dialog, or none, clears the request.
    private func syncPadCapture() {
        guard case let .capture(target, _) = remap.panel, target.cls == .pad else {
            cursor.padCapture = nil
            return
        }
        cursor.padCapture = PadCaptureRequest(
            choose: { token in
                edit { $0.choose(token) }
                syncPadCapture()
            },
            cancel: {
                remap.cancel()
                syncPadCapture()
            }
        )
    }

    #if os(macOS)
    /// While capture is open, the next key (by physical key, so any layout gives the same token),
    /// Shift, or right, middle, 4th or 5th mouse button is the choice. A key repeat is ignored, so the
    /// Return or Space that opened capture is never captured (it is already down). Esc and Cmd-.
    /// cancel; Esc closes any other dialog too. Left clicks pass through to the buttons.
    private func startCapture() {
        guard captureMonitor == nil else { return }
        captureMonitor = NSEvent.addLocalMonitorForEvents(matching: [.keyDown, .flagsChanged, .rightMouseDown, .otherMouseDown]) { event in
            handleCaptureEvent(event)
        }
    }

    private func stopCapture() {
        if let monitor = captureMonitor { NSEvent.removeMonitor(monitor) }
        captureMonitor = nil
    }

    private func handleCaptureEvent(_ event: NSEvent) -> NSEvent? {
        guard let panel = remap.panel else { return event }
        let capturing: Bool
        if case .capture = panel { capturing = true } else { capturing = false }
        switch event.type {
        case .keyDown:
            let cancel = event.keyCode == 0x35 || (event.modifierFlags.contains(.command) && event.charactersIgnoringModifiers == ".")
            if cancel {
                remap.cancel()
                return nil
            }
            guard capturing else { return event }
            if event.isARepeat { return nil }
            if event.modifierFlags.contains(.command) { return event }
            if let hid = HID(macKeyCode: event.keyCode) { edit { $0.choose(hid.token) } }
            return nil
        case .flagsChanged:
            guard capturing else { return event }
            if let change = ControlBindings.macModifierChange(keyCode: event.keyCode, modifierFlags: UInt(event.modifierFlags.rawValue)) {
                if change.down { edit { $0.choose(change.hid.token) } }
            } else if let hid = HID(macKeyCode: event.keyCode), Self.modifierIsDown(event) {
                // Ctrl, Option, Cmd and Caps Lock: refused, and the prompt says so.
                edit { $0.choose(hid.token) }
            }
            return nil
        case .rightMouseDown:
            guard capturing else { return event }
            edit { $0.choose("m:2") }
            return nil
        case .otherMouseDown:
            guard capturing else { return event }
            // AppKit numbers the middle button 2 (A26: m:1), then 3 and 4.
            let token: String? = switch event.buttonNumber {
            case 2: "m:1"
            case 3: "m:3"
            case 4: "m:4"
            default: nil
            }
            if let token { edit { $0.choose(token) } }
            return nil
        default:
            return event
        }
    }

    private static func modifierIsDown(_ event: NSEvent) -> Bool {
        switch event.keyCode {
        case 0x3B, 0x3E: return event.modifierFlags.contains(.control)
        case 0x3A, 0x3D: return event.modifierFlags.contains(.option)
        case 0x37, 0x36: return event.modifierFlags.contains(.command)
        case 0x39: return event.modifierFlags.contains(.capsLock)
        default: return false
        }
    }
    #endif

    // MARK: Touch picture

    /// Where each numbered callout sits on the still frame (x, y as fractions), with the HUD's own
    /// button picture where it has one: 1 thumbstick, 2 FLOSS, 3 SURGE, 4 SCAN, 5 pause,
    /// 6 double-tap the city, 7 Zip. Mirrored when Left-Handed moves the controls.
    private static let calloutSpots: [(x: CGFloat, y: CGFloat, button: TutorialButtonAction?)] = [
        (0.12, 0.80, .move), (0.90, 0.80, .floss), (0.77, 0.80, .surge), (0.64, 0.80, .scan),
        (0.14, 0.12, .pause), (0.45, 0.48, nil), (0.52, 0.24, nil),
    ]

    private var touchPicture: some View {
        let mirrored = leftHanded && duoFoldSeen
        let callouts = ControlsScreenCopy.callouts(platform).map(t)
        return VStack(alignment: .leading, spacing: 8) {
            Color.clear
                .aspectRatio(16 / 9, contentMode: .fit)
                .overlay { TutorialPicture(name: "dive-1") }
                .overlay {
                    GeometryReader { geo in
                        ForEach(Array(Self.calloutSpots.enumerated()), id: \.offset) { index, spot in
                            callout(index + 1, button: spot.button)
                                .position(x: geo.size.width * (mirrored ? 1 - spot.x : spot.x), y: geo.size.height * spot.y)
                        }
                    }
                }
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(Color.white.opacity(0.18), lineWidth: 1))
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), alignment: .leading)], alignment: .leading, spacing: 4) {
                ForEach(Array(callouts.enumerated()), id: \.offset) { index, name in
                    Text(verbatim: "\(index + 1). \(name)")
                        .font(.system(.caption, design: .rounded))
                        .foregroundStyle(MLTheme.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        // The rows under it are its words: the picture is decorative and nothing in it can be pressed.
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func callout(_ number: Int, button: TutorialButtonAction?) -> some View {
        ZStack(alignment: .topTrailing) {
            if let button {
                TutorialButtonPicture(action: button, scheme: .touch)
                    .scaleEffect(0.72)
                    .frame(width: 36, height: 36)
            } else if number == 7 {
                Text(verbatim: "🧵")
                    .font(.system(size: 14))
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(Capsule().fill(MLTheme.cardBg))
            }
            Text(verbatim: "\(number)")
                .font(.system(size: 11, weight: .heavy, design: .rounded))
                .foregroundStyle(MLTheme.deepOcean)
                .frame(width: 18, height: 18)
                .background(Circle().fill(MLTheme.fluorapatiteGold))
                .offset(x: button == nil ? 0 : 6, y: button == nil ? 0 : -6)
        }
    }

    // MARK: Options

    @ViewBuilder
    private func optionView(_ option: ControlsGuide.Option) -> some View {
        switch option {
        case .leftHanded:
            VStack(alignment: .leading, spacing: 6) {
                Toggle(t("Left-Handed"), isOn: $leftHanded)
                    .font(.system(.subheadline, design: .rounded, weight: .medium))
                    .tint(MLTheme.cyanAccent)
                    .padCursor(id: ControlsScreenIDs.option(.leftHanded), signature: "\(leftHanded)",
                               actions: PadCursorActions(activate: { leftHanded.toggle() }))
                Text(t("With iPhone Duo open flat, cities play on the left page."))
                    .modifier(HelpText())
            }
            .modifier(RowBackground())
        case .leftShift:
            #if os(macOS)
            leftShiftRow
            #else
            EmptyView()
            #endif
        case .steer:
            // Web only: dragging on the tooth to steer (K4).
            EmptyView()
        }
    }

    #if os(macOS)
    /// "Also scrub with Left Shift", as in Settings and on the pause card: removing it happens at once,
    /// adding it shows the Shift warning first (§5.2, the Mac variant).
    private var leftShiftRow: some View {
        VStack(alignment: .leading, spacing: 6) {
            Button(leftShift ? t("✓ Also scrub with Left Shift: ON") : t("Also scrub with Left Shift: OFF")) {
                toggleLeftShift()
            }
            .buttonStyle(MLGlassPillButtonStyle(tint: leftShift ? MLTheme.cyanAccent : MLTheme.textSecondary))
            .accessibilityAddTraits(leftShift ? .isSelected : [])
            .focused($leftShiftToggleFocused)
            .padCursor(id: ControlsScreenIDs.option(.leftShift), signature: "\(leftShift)", actions: PadCursorActions(activate: { toggleLeftShift() }))
            if shiftWarnOpen && !leftShift {
                Text(t(MacShiftWarning.text))
                    .modifier(HelpText())
                HStack(spacing: 8) {
                    // In-screen, not a system alert, so the controller's cursor can reach it (S3).
                    // Keyboard focus moves here where the system allows it; the cursor always does.
                    Button(t("Use Left Shift")) { useLeftShift() }
                        .buttonStyle(MLGlassPillButtonStyle())
                        .focused($useLeftShiftFocused)
                        .onAppear { useLeftShiftFocused = true }
                        .padCursor(id: ControlsScreenIDs.leftShiftUse, actions: PadCursorActions(activate: { useLeftShift() }))
                    Button(t("Cancel")) { cancelLeftShift() }
                        .buttonStyle(MLGlassPillButtonStyle(tint: MLTheme.textSecondary))
                        .padCursor(id: ControlsScreenIDs.leftShiftCancel, actions: PadCursorActions(activate: { cancelLeftShift() }))
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .modifier(RowBackground())
    }

    private func toggleLeftShift() {
        if leftShift {
            shiftWarnOpen = false
            leftShift = false
        } else {
            shiftWarnOpen = true
            cursor.setOrder(cursorIDs, prefer: ControlsScreenIDs.leftShiftUse)
            MacShiftWarning.announce(t(MacShiftWarning.text))
        }
    }

    private func useLeftShift() {
        shiftWarnOpen = false
        leftShift = true
        leftShiftToggleFocused = true
        cursor.setOrder(cursorIDs, prefer: ControlsScreenIDs.option(.leftShift))
    }

    private func cancelLeftShift() {
        shiftWarnOpen = false
        leftShiftToggleFocused = true
        cursor.setOrder(cursorIDs, prefer: ControlsScreenIDs.option(.leftShift))
    }
    #endif

    // MARK: Footer

    /// The menu controls for the input in use, fixed while the page scrolls: the controller's once it
    /// has moved the cursor (2.8b), else the Mac's keyboard; touch has no footer.
    @ViewBuilder
    private var footer: some View {
        let footerInput: ControlsGuide.Input? = cursor.showsOutline ? .pad : keyboardAttached ? .kbm : nil
        if let footerInput, let text = ControlsScreenCopy.footerText(footerInput, family: padFamily, t: t) {
            Text(text)
                .font(.system(.footnote, design: .rounded, weight: .semibold))
                .foregroundStyle(MLTheme.textPrimary)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 8)
                .background(.ultraThinMaterial)
        }
    }

    // MARK: Pieces

    private func heading(_ text: String) -> some View {
        Text(text)
            .font(.system(.headline, design: .rounded, weight: .bold))
            .foregroundStyle(MLTheme.cyanAccent)
            .accessibilityAddTraits(.isHeader)
    }

    /// Reads whether a keyboard is attached (iPad and iPhone). One connecting while the screen is open
    /// switches it to Keyboard & Mouse and says so (§2.13, I4).
    private func refreshKeyboard(switchTo: Bool) {
        keyboardAttached = Self.keyboardPresent
        if switchTo, keyboardAttached, inputs.contains(where: { $0.input == .kbm }), input != .kbm {
            chosenInput = .kbm
            AccessibilityNotification.Announcement(
                ControlsScreenCopy.context(t(ControlsScreenCopy.title), t(ControlsScreenCopy.inputName(.kbm)), t: t)
            ).post()
        }
    }

    /// Reads the connected controller. A controller connecting while the screen is open switches it
    /// to the Controller section and says so (§2.13), where the device has one.
    private func refreshPad(switchTo: Bool) {
        #if canImport(GameController)
        let pad = GCController.controllers().first { $0.extendedGamepad != nil }
        padName = pad?.vendorName
        let detected = pad.map { PadGlyphTable.family(productCategory: $0.productCategory) }
        padFamily = PadGlyphTable.resolve(choice: remap.model.padGlyphs, detected: detected, lastSeen: nil, host: .apple)
        if switchTo, pad != nil, inputs.contains(where: { $0.input == .pad }), input != .pad {
            chosenInput = .pad
            AccessibilityNotification.Announcement(
                ControlsScreenCopy.context(t(ControlsScreenCopy.title), t(ControlsScreenCopy.inputName(.pad)), t: t)
            ).post()
        }
        #endif
    }
}

#if os(iOS)
/// Reads the next key while a keyboard row's capture prompt is open on iPad and iPhone (slice 3.3): by
/// physical key (`HID(uiKeyCode:)`), so any layout gives the same token, and only while the prompt
/// shows (it takes first responder as it appears; nothing is read outside the app). Esc and Cmd-.
/// cancel; other Cmd shortcuts go on up. The press that opened the prompt is already down, so it is
/// never captured.
private struct IOSKeyCapture: UIViewRepresentable {
    let choose: (String) -> Void
    let cancel: () -> Void

    func makeUIView(context: Context) -> CaptureView {
        let view = CaptureView()
        view.choose = choose
        view.cancel = cancel
        return view
    }

    func updateUIView(_ view: CaptureView, context: Context) {
        view.choose = choose
        view.cancel = cancel
    }

    static func dismantleUIView(_ view: CaptureView, coordinator: ()) {
        _ = view.resignFirstResponder()
    }

    final class CaptureView: UIView {
        var choose: (String) -> Void = { _ in }
        var cancel: () -> Void = {}

        override var canBecomeFirstResponder: Bool { true }

        override func didMoveToWindow() {
            super.didMoveToWindow()
            guard window != nil else { return }
            Task { @MainActor [weak self] in _ = self?.becomeFirstResponder() }
        }

        override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
            var passed = Set<UIPress>()
            for press in presses {
                guard let key = press.key else {
                    passed.insert(press)
                    continue
                }
                let command = key.modifierFlags.rawValue & IOSKeyboard.commandMask != 0
                if key.keyCode == .keyboardEscape || (command && key.charactersIgnoringModifiers == ".") {
                    cancel()
                } else if command {
                    passed.insert(press)
                } else if let hid = HID(uiKeyCode: key.keyCode.rawValue) {
                    // Refused keys (Tab, a modifier) come back as a refusal the prompt shows.
                    choose(hid.token)
                }
            }
            if !passed.isEmpty { super.pressesBegan(passed, with: event) }
        }
    }
}
#endif

private struct HelpText: ViewModifier {
    func body(content: Content) -> some View {
        content
            .font(.system(.footnote, design: .rounded))
            .foregroundStyle(MLTheme.textSecondary)
            .fixedSize(horizontal: false, vertical: true)
    }
}

private struct RowBackground: ViewModifier {
    func body(content: Content) -> some View {
        content
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.white.opacity(0.06)))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(Color.white.opacity(0.10), lineWidth: 1))
    }
}

/// Lays its children out left to right and wraps to the next line when the row is full.
private struct ChipFlow: Layout {
    var spacing: CGFloat = 4

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = arrange(width: proposal.width ?? .infinity, subviews: subviews)
        let width = rows.map { $0.width }.max() ?? 0
        let height = rows.reduce(0) { $0 + $1.height } + spacing * CGFloat(max(rows.count - 1, 0))
        return CGSize(width: width, height: height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var y = bounds.minY
        for row in arrange(width: bounds.width, subviews: subviews) {
            var x = bounds.minX
            for index in row.items {
                let size = subviews[index].sizeThatFits(.unspecified)
                subviews[index].place(at: CGPoint(x: x, y: y + (row.height - size.height) / 2), proposal: ProposedViewSize(size))
                x += size.width + spacing
            }
            y += row.height + spacing
        }
    }

    private struct Row { var items: [Int] = []; var width: CGFloat = 0; var height: CGFloat = 0 }

    private func arrange(width: CGFloat, subviews: Subviews) -> [Row] {
        var rows: [Row] = []
        var row = Row()
        for index in subviews.indices {
            let size = subviews[index].sizeThatFits(.unspecified)
            let extra = row.items.isEmpty ? size.width : row.width + spacing + size.width
            if !row.items.isEmpty && extra > width {
                rows.append(row)
                row = Row()
            }
            row.width = row.items.isEmpty ? size.width : row.width + spacing + size.width
            row.height = max(row.height, size.height)
            row.items.append(index)
        }
        if !row.items.isEmpty { rows.append(row) }
        return rows
    }
}

// MARK: - The controller's cursor (slice 2.8b, K9; spike: docs/controls-2.8b-spike.md)

/// What a control does when the controller's cursor is on it: `activate`, plus `left`/`right` and
/// `increment`/`decrement` where they apply (segmented choices, chips). The navigator calls these;
/// it never presses a SwiftUI control through focus (S1).
struct PadCursorActions {
    var activate: (() -> Void)?
    var left: (() -> Void)?
    var right: (() -> Void)?
    var increment: (() -> Void)?
    var decrement: (() -> Void)?

    init(activate: (() -> Void)? = nil, left: (() -> Void)? = nil, right: (() -> Void)? = nil,
         increment: (() -> Void)? = nil, decrement: (() -> Void)? = nil) {
        self.activate = activate
        self.left = left
        self.right = right
        self.increment = increment
        self.decrement = decrement
    }

    var commands: Set<MenuCommand> {
        var out: Set<MenuCommand> = []
        if activate != nil { out.insert(.activate) }
        if left != nil { out.insert(.left) }
        if right != nil { out.insert(.right) }
        if increment != nil { out.insert(.increment) }
        if decrement != nil { out.insert(.decrement) }
        return out
    }

    func run(_ command: MenuCommand) {
        switch command {
        case .activate: activate?()
        case .left: left?()
        case .right: right?()
        case .increment: increment?()
        case .decrement: decrement?()
        default: break
        }
    }
}

/// One registered control. Equal when the id, the signature (what the closures act on, such as a
/// chip's token) and the commands are, so the registry updates when any of those change.
struct PadCursorEntry: Equatable {
    let id: String
    let signature: String
    let actions: PadCursorActions

    static func == (a: PadCursorEntry, b: PadCursorEntry) -> Bool {
        a.id == b.id && a.signature == b.signature && a.actions.commands == b.actions.commands
    }
}

/// Collects every `.padCursor` control under the host, in view order.
struct PadCursorRegistryKey: PreferenceKey {
    static var defaultValue: [PadCursorEntry] { [] }
    static func reduce(value: inout [PadCursorEntry], nextValue: () -> [PadCursorEntry]) {
        value.append(contentsOf: nextValue())
    }
}

/// A Controls screen's open controller capture (slice 2.8b (b); DESIGN §2.13 "Capture (F14)"): the pad
/// owner reads the capture source with `PadCaptureReader` and hands it the choice or B's cancel. A new
/// id is a new capture (the prompt reopened after a refusal), so held buttons wait for a fresh press.
struct PadCaptureRequest {
    let id = UUID()
    let choose: (String) -> Void
    let cancel: () -> Void
}

/// The cursor of one screen: the pure navigator (MouthLifeCore `MenuNavigator`), the registered
/// actions and the screen's ordered ids. A controller adapter feeds it samples with `step`; the
/// screen gives it ids with `setOrder` and handles Back, Menu and the bumpers in `onScreenCommand`.
@MainActor
final class PadCursorController: ObservableObject {
    /// Posted when the screen on top changes or learns its window: the pad owner routes again.
    static let activeDidChange = Notification.Name("mouthlife.padCursor.activeDidChange")

    /// The Controls screen on top, for the pad owner's Controls route (2.8b wiring; nil when none).
    /// The pause card's cursor is not published here: the card hands it to the owner when it mounts.
    static weak var active: PadCursorController? {
        didSet { if active !== oldValue { NotificationCenter.default.post(name: activeDidChange, object: nil) } }
    }

    #if os(macOS)
    /// The window the screen is in: its Controls route is live only while this window is key.
    weak var window: NSWindow? {
        didSet { if window !== oldValue { NotificationCenter.default.post(name: Self.activeDidChange, object: nil) } }
    }
    #endif

    /// The screen's capture prompt is open for a controller row: the pad owner reads the next press
    /// for it (slice 2.8b (b)) instead of moving the cursor. Nil when no controller capture is open.
    var padCapture: PadCaptureRequest?

    @Published private(set) var current: String?
    /// The outline shows once the controller has been used on this screen.
    @Published private(set) var showsOutline = false
    private(set) var navigator = MenuNavigator()
    private var actions: [String: PadCursorActions] = [:]
    private var order: [String] = []
    private var prefer: String?
    var onScreenCommand: (MenuCommand) -> Void = { _ in }

    /// The ids the screen has registered, in the screen model's order.
    var ids: [String] { navigator.cursor.ids }

    func register(_ entries: [PadCursorEntry]) {
        actions = Dictionary(entries.map { ($0.id, $0.actions) }, uniquingKeysWith: { _, last in last })
        apply()
    }

    /// The screen's ids in focus order; `prefer` is where the cursor goes when its id is gone (a
    /// dialog opened or closed). It waits until that control has registered.
    func setOrder(_ ids: [String], prefer: String? = nil) {
        order = ids
        if let prefer { self.prefer = prefer }
        apply()
    }

    private func apply() {
        let registered = order.filter { actions[$0] != nil }
        navigator.cursor.setIds(registered, prefer: prefer)
        // The preferred control goes under the cursor as soon as it has registered (a dialog's first
        // button, the row a dialog came from, the pause card's Resume when the card opens).
        if let prefer, registered.contains(prefer) {
            navigator.cursor.focus(prefer)
            self.prefer = nil
        }
        if current != navigator.cursor.current { current = navigator.cursor.current }
    }

    /// Entry: whatever is held on the controller now needs a fresh press (§5.6).
    func enter(_ sample: MenuPadSample) { navigator.reader.arm(sample) }

    /// One controller sample at `now` (seconds on a steady clock). Returns what it did, so the pad
    /// owner can act on Back and Menu where the screen leaves them to it (the pause card's resume).
    @discardableResult
    func step(_ sample: MenuPadSample, now: Double) -> MenuNavEffect {
        let known = actions
        let effect = navigator.step(sample, now: now) { id, command in known[id]?.commands.contains(command) ?? false }
        handle(effect)
        return effect
    }

    /// Puts the cursor on a control the screen shows (a dialog or the Controls sheet closed).
    func focus(_ id: String) {
        navigator.cursor.focus(id)
        if current != navigator.cursor.current { current = navigator.cursor.current }
    }

    /// One command, as if the controller had sent it.
    func perform(_ command: MenuCommand) {
        let known = actions
        handle(navigator.perform(command) { id, command in known[id]?.commands.contains(command) ?? false })
    }

    private func handle(_ effect: MenuNavEffect) {
        switch effect {
        case .none: return
        case .moved(let id): current = id
        case let .control(id, command): actions[id]?.run(command)
        case .screen(let command): onScreenCommand(command)
        }
        if !showsOutline { showsOutline = true }
    }
}

private struct PadCursorControllerKey: EnvironmentKey {
    static var defaultValue: PadCursorController? { nil }
}

private struct PadCursorFocusKey: EnvironmentKey {
    static var defaultValue: AccessibilityFocusState<String?>.Binding? { nil }
}

extension EnvironmentValues {
    fileprivate var padCursorController: PadCursorController? {
        get { self[PadCursorControllerKey.self] }
        set { self[PadCursorControllerKey.self] = newValue }
    }
    fileprivate var padCursorFocus: AccessibilityFocusState<String?>.Binding? {
        get { self[PadCursorFocusKey.self] }
        set { self[PadCursorFocusKey.self] = newValue }
    }
}

extension View {
    /// Registers a control with the controller's cursor under this id.
    func padCursor(id: String, signature: String = "", actions: PadCursorActions) -> some View {
        modifier(PadCursorModifier(id: id, signature: signature, actions: actions))
    }

    /// The screen that owns a cursor: collects the registry, scrolls the outlined control into view
    /// and moves VoiceOver with it. A Controls screen publishes itself as `PadCursorController.active`;
    /// the pause card does not (it hands its cursor to the pad owner when it mounts).
    func padCursorHost(_ controller: PadCursorController, publishesActive: Bool = true) -> some View {
        modifier(PadCursorHost(controller: controller, publishesActive: publishesActive))
    }
}

private struct PadCursorModifier: ViewModifier {
    let id: String
    let signature: String
    let actions: PadCursorActions
    @Environment(\.padCursorController) private var controller
    @Environment(\.padCursorFocus) private var focus

    func body(content: Content) -> some View {
        let entry = PadCursorEntry(id: id, signature: signature, actions: actions)
        focused(content)
            .overlay {
                if let controller { PadCursorOutline(controller: controller, id: id) }
            }
            .id(id)
            .transformPreference(PadCursorRegistryKey.self) { $0.insert(entry, at: 0) }
    }

    @ViewBuilder
    private func focused(_ content: Content) -> some View {
        if let focus {
            content.accessibilityFocused(focus, equals: id)
        } else {
            content
        }
    }
}

/// The cursor's own outline: white over black, so it shows on any background, thicker with
/// Increase Contrast, and with no material, so Reduce Transparency changes nothing.
private struct PadCursorOutline: View {
    @ObservedObject var controller: PadCursorController
    let id: String
    @Environment(\.colorSchemeContrast) private var contrast

    var body: some View {
        if controller.showsOutline && controller.current == id {
            let width: CGFloat = contrast == .increased ? 4 : 3
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .strokeBorder(Color.black, lineWidth: width + 2)
                .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(Color.white, lineWidth: width).padding(1))
                .padding(-4)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
        }
    }
}

private struct PadCursorHost: ViewModifier {
    @ObservedObject var controller: PadCursorController
    let publishesActive: Bool
    @AccessibilityFocusState private var focus: String?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        ScrollViewReader { proxy in
            content
                .environment(\.padCursorController, controller)
                .environment(\.padCursorFocus, $focus)
                .onPreferenceChange(PadCursorRegistryKey.self) { entries in
                    MainActor.assumeIsolated { controller.register(entries) }
                }
                .onChange(of: controller.current) { _, id in
                    guard let id, controller.showsOutline else { return }
                    if reduceMotion {
                        proxy.scrollTo(id)
                    } else {
                        withAnimation(.easeOut(duration: 0.15)) { proxy.scrollTo(id) }
                    }
                    focus = id
                }
                #if os(macOS)
                .background(PadCursorWindowReader(controller: controller))
                #endif
                .onAppear { if publishesActive { PadCursorController.active = controller } }
                .onDisappear { if publishesActive, PadCursorController.active === controller { PadCursorController.active = nil } }
        }
    }
}

#if os(macOS)
/// Tells the cursor which window its screen is in (the pad owner's Controls route needs it key).
private struct PadCursorWindowReader: NSViewRepresentable {
    let controller: PadCursorController

    func makeNSView(context: Context) -> WindowView {
        let view = WindowView()
        view.controller = controller
        return view
    }

    func updateNSView(_ view: WindowView, context: Context) {
        view.controller = controller
        if controller.window !== view.window { controller.window = view.window }
    }

    final class WindowView: NSView {
        weak var controller: PadCursorController?

        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            let window = self.window
            // The window changes outside a SwiftUI update; tell the cursor on the next turn of main.
            Task { @MainActor [weak self] in
                guard let controller = self?.controller, controller.window !== window else { return }
                controller.window = window
            }
        }

        override func hitTest(_ point: NSPoint) -> NSView? { nil }
    }
}
#endif
