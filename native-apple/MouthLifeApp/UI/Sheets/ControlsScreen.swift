import MouthLifeCore
import SwiftUI
#if canImport(GameController)
import GameController
#endif
#if canImport(UIKit)
import UIKit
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
    @State private var tutorialOpen = false
    /// The controller's cursor over this screen (2.8b): the navigator owns it, not `@FocusState`.
    @StateObject private var cursor = PadCursorController()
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
        env.keyboardSeen = platform == .mac
        env.lastGameplayInput = startInput
        return env
    }

    private var inputs: [ControlsGuide.InputEntry] { ControlsGuide.inputs(env) }

    /// The section shown: the one chosen here, else the one in use (§2.13).
    private var input: ControlsGuide.Input {
        if let chosenInput, inputs.contains(where: { $0.input == chosenInput }) { return chosenInput }
        return ControlsGuide.opensOn(env)
    }

    private var scrubMode: ScrubMode { scrubAuto ? .auto : .hold }

    /// The cursor's ids in focus order (`ControlsScreenIDs`); none while the tutorial covers the screen.
    private var cursorIDs: [String] {
        if tutorialOpen { return [] }
        var screen = ControlsScreenIDs.Screen(
            block: ControlsGuide.howButtonsWork(env, input: input, scrubMode: scrubMode),
            inputCount: inputs.count,
            input: input,
            options: ControlsGuide.options(input, platform: platform, duoFoldSeen: duoFoldSeen)
        )
        #if os(macOS)
        screen.shiftWarnOpen = shiftWarnOpen && !leftShift
        #endif
        return ControlsScreenIDs.ordered(screen)
    }

    /// Back, Menu and the bumpers. With the screen open, Menu or B closes only this screen (the
    /// pause card stays; a second Menu resumes there). A dialog or the tutorial closes first.
    private func screenCommand(_ command: MenuCommand) {
        switch command {
        case .back, .menu:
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

    /// The live table: today's defaults with Left Shift on Scrub when it is on (remap rows come in 2.8).
    private var table: BindingTable {
        var table = ControlBindings.defaults(.legacy, platform == .mac ? .mac : .ios)
        if leftShift { table.kbm[.scrub] = (table.kbm[.scrub] ?? []) + ["k:225"] }
        return table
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
            if tutorialOpen { tutorialOpen = false } else { dismiss() }
        }
        #endif
        .padCursorHost(cursor)
        .onAppear {
            refreshPad(switchTo: false)
            cursor.onScreenCommand = { screenCommand($0) }
            cursor.setOrder(cursorIDs)
        }
        .onChange(of: cursorIDs) { _, ids in cursor.setOrder(ids) }
        #if canImport(GameController)
        .onReceive(NotificationCenter.default.publisher(for: .GCControllerDidConnect)) { _ in refreshPad(switchTo: true) }
        .onReceive(NotificationCenter.default.publisher(for: .GCControllerDidDisconnect)) { _ in refreshPad(switchTo: false) }
        #endif
    }

    // MARK: How buttons work

    private var howButtonsWork: some View {
        let block = ControlsGuide.howButtonsWork(env, input: input, scrubMode: scrubMode)
        return VStack(alignment: .leading, spacing: 8) {
            heading(t("How buttons work"))
            if let scrub = block.scrub {
                HStack(spacing: 10) {
                    Text(t("Scrub"))
                        .font(.system(.subheadline, design: .rounded, weight: .bold))
                        .foregroundStyle(MLTheme.textPrimary)
                        .accessibilityHidden(true)
                    Picker(t("Scrub"), selection: Binding(get: { scrub.value }, set: { scrubAuto = $0 == .auto })) {
                        ForEach(scrub.choices, id: \.self) { mode in
                            Text(t(Self.scrubChoiceName(mode))).tag(mode)
                        }
                    }
                    .pickerStyle(.segmented)
                    .labelsHidden()
                    .padCursor(id: ControlsScreenIDs.howScrub, signature: scrub.value.rawValue, actions: PadCursorActions(
                        left: { if let next = Self.neighbour(scrub.choices, of: scrub.value, by: -1) { scrubAuto = next == .auto } },
                        right: { if let next = Self.neighbour(scrub.choices, of: scrub.value, by: 1) { scrubAuto = next == .auto } }
                    ))
                }
                Text(t("Automatic scrubs whenever you move."))
                    .modifier(HelpText())
            }
            if block.touchLine {
                Text(t("Touch scrubs while you hold."))
                    .modifier(HelpText())
            }
        }
        .mlGlassCard()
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
        let groups = ControlsGuide.rows(input, guide)
        let status = inputs.first { $0.input == input }?.status
        return VStack(alignment: .leading, spacing: 12) {
            if let status {
                Text(ControlsScreenCopy.statusText(status, padName: padName, t: t))
                    .font(.system(.subheadline, design: .rounded, weight: .bold))
                    .foregroundStyle(MLTheme.textPrimary)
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
            if !options.isEmpty {
                heading(t("Options"))
                ForEach(options, id: \.self) { option in
                    optionView(option)
                }
            }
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
        case let .action(action, tokens, scrubsWhileYouMove):
            chipRow(
                name: t(ControlsScreenCopy.actionName(action)),
                groups: tokens.isEmpty ? [] : [tokens],
                spoken: ControlsScreenCopy.spokenList(tokens.map { t(ControlsScreenCopy.chip($0, family: padFamily).spoken) }, t: t),
                note: scrubsWhileYouMove ? t(ControlsScreenCopy.scrubsWhileYouMove) : nil
            )
        case let .fixed(id, _):
            Text(t(ControlsScreenCopy.fixedText(id)))
                .font(.system(.subheadline, design: .rounded))
                .foregroundStyle(MLTheme.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .modifier(RowBackground())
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
        let footerInput: ControlsGuide.Input? = cursor.showsOutline ? .pad : platform == .mac ? .kbm : nil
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

    /// Reads the connected controller. A controller connecting while the screen is open switches it
    /// to the Controller section and says so (§2.13), where the device has one.
    private func refreshPad(switchTo: Bool) {
        #if canImport(GameController)
        let pad = GCController.controllers().first { $0.extendedGamepad != nil }
        padName = pad?.vendorName
        let detected = pad.map { PadGlyphTable.family(productCategory: $0.productCategory) }
        padFamily = PadGlyphTable.resolve(choice: .auto, detected: detected, lastSeen: nil, host: .apple)
        if switchTo, pad != nil, inputs.contains(where: { $0.input == .pad }), input != .pad {
            chosenInput = .pad
            AccessibilityNotification.Announcement(
                ControlsScreenCopy.context(t(ControlsScreenCopy.title), t(ControlsScreenCopy.inputName(.pad)), t: t)
            ).post()
        }
        #endif
    }
}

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

/// The cursor of one screen: the pure navigator (MouthLifeCore `MenuNavigator`), the registered
/// actions and the screen's ordered ids. A controller adapter feeds it samples with `step`; the
/// screen gives it ids with `setOrder` and handles Back, Menu and the bumpers in `onScreenCommand`.
@MainActor
final class PadCursorController: ObservableObject {
    /// The screen on top, for the menu route's controller adapter (2.8b wiring; nil when none).
    static weak var active: PadCursorController?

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
        navigator.cursor.setIds(order.filter { actions[$0] != nil }, prefer: prefer)
        if let prefer, navigator.cursor.current == prefer { self.prefer = nil }
        if current != navigator.cursor.current { current = navigator.cursor.current }
    }

    /// Entry: whatever is held on the controller now needs a fresh press (§5.6).
    func enter(_ sample: MenuPadSample) { navigator.reader.arm(sample) }

    /// One controller sample at `now` (seconds on a steady clock).
    func step(_ sample: MenuPadSample, now: Double) {
        let known = actions
        handle(navigator.step(sample, now: now) { id, command in known[id]?.commands.contains(command) ?? false })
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
    /// and moves VoiceOver with it.
    func padCursorHost(_ controller: PadCursorController) -> some View {
        modifier(PadCursorHost(controller: controller))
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
                .onAppear { PadCursorController.active = controller }
                .onDisappear { if PadCursorController.active === controller { PadCursorController.active = nil } }
        }
    }
}
