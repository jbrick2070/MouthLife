import SwiftUI
import MouthLifeCore
#if canImport(AppKit)
import AppKit
#endif

public struct ArcadeHudView: View {
    public let cartridge: WorldCartridge
    public let snapshot: SessionSnapshot
    public let toastMessage: String?
    private let toastIsIntro: Bool
    /// The first-city coach's progress (nil when it does not apply): its line replaces the goal.
    public let coach: FirstCityCoach.State?

    public let onFireFlossSmart: () -> Void
    public let onFireFlossDirection: (Vec2) -> Void
    public let onFireRinse: () -> Void
    public let onFireDisclose: () -> Void
    public let onVirtualStickMove: (Double, Double, Bool) -> Void
    public let onExitToHub: () -> Void
    /// Tells the game the pause card is up or down, so the mission really stops while it shows.
    public let onPauseChanged: (Bool) -> Void
    /// The iPhone Duo's two pages (nil on every other screen): the 3D city and the stick on the first,
    /// the city map and the action buttons on the second.
    public let split: DuoSplit?
    /// The Duo was folded, unfolded or turned (the scene clears any held input).
    public let onLayoutChanged: () -> Void
    /// The stage the controller may pause (Mac, iPad and iPhone; nil where the stage has no controller).
    private let gamepadPauseStage: ObjectIdentifier?
    private let controlsOverlayRequest: ControlLane?
    private let onConsumeControlsOverlayRequest: () -> Void
    /// "Scrub automatically while moving" (the keyboard and mouse mode) is on: the Mac FKA line and the
    /// keyboard legends say so, and the "Auto-scrub on" pill shows by the goal line under a key legend
    /// (web twin: `#hud-auto-scrub-pill`).
    private let autoScrubOn: Bool
    /// The controller's own auto-scrub is on (DESIGN-212 §2.2a): the pill and the move legend read it
    /// under the pad legend.
    private let padAutoScrubOn: Bool
    /// Scrub mode Toggle's latch is on: the "Scrub on" pill shows by the goal line (web twin:
    /// `#hud-scrub-toggle-pill`).
    private let scrubToggleOn: Bool
    /// The legends' context (slice 2.5): the live table, the layout's labels and the controller's
    /// names in the legend scheme now (on iPhone and iPad since 3.3).
    private let legend: StageLegend.Context?
    /// A keyboard or controller press happened in this stage: the goal line names their keys.
    private let keysInUse: Bool
    /// The pause card's Full Keyboard Access toggle turns auto-scrub on or off (Mac only; a no-op on
    /// iPhone and iPad in this release).
    private let onSetAutoScrub: (Bool) -> Void
    /// "Also scrub with Left Shift" is on (Mac only in this release), and the pause card's toggle for it.
    private let leftShiftOn: Bool
    private let onSetLeftShift: (Bool) -> Void
    /// The Controls screen's tutorial: the player's Less Camera Motion and the guide's demo sounds.
    private let reduceMotion: Bool
    private let onTutorialDemoSound: (TutorialPageId) -> Void
    /// A keyboard or controller connected during the stage (K5): the coordinator shows the toast once
    /// per session per kind, never over the Controls screen (the Bool) or a finale.
    private let onInputConnected: (ConnectionToast.Kind, Bool) -> Void

    /// The Floss ring's drag; resets by itself if the touch is cancelled.
    @GestureState private var flossDragOffset: CGSize = .zero
    /// The thumbstick's drag from where the thumb landed (nil = no thumb). Resets by itself when the
    /// touch ends or is cancelled (pause card, app to background, the HUD going away).
    @GestureState private var stickTranslation: CGSize?
    /// Set when the stick is let go while a thumb is still down (pause, focus lost): the rest of that
    /// touch does nothing until it is lifted, as on the web (`releaseThumbPad`).
    @State private var stickLatched: Bool = false
    @State private var pauseCard: UUID?
    /// The Controls screen is open over the pause card (a sheet, on every OS; slice 2.2g-c).
    @State private var controlsOpen = false
    /// The pause card was opened by a controller's Menu button: the Controls screen opens on the
    /// Controller section (§2.13, the input in use).
    @State private var pausedByPad = false
    /// The pause card's controller cursor (2.8b): Controls, Resume and Exit. The Mac's pad owner drives
    /// it while the card owns the controller.
    @StateObject private var pauseCursor = PadCursorController()
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.verticalSizeClass) private var verticalSizeClass
    /// The stage's keyboard and controller hub (the Mac's keyboard focus; iPad and iPhone since 3.3).
    @Environment(\.arcadeInputFocus) private var keyboardFocus
    #if os(macOS)
    @FocusState private var resumeFocused: Bool
    /// Focus comes back to the Controls button when the Controls screen closes.
    @FocusState private var controlsFocused: Bool
    /// "Why?" on the Full Keyboard Access line is open.
    @State private var fkaWhyOpen = false
    /// The Shift warning is open: Left Shift was asked for and is not yet confirmed.
    @State private var shiftWarnOpen = false
    /// Where keyboard focus goes as the Shift warning opens and closes (Ship 1 review F5).
    @FocusState private var useLeftShiftFocused: Bool
    @FocusState private var leftShiftToggleFocused: Bool
    #endif

    private static let stickReach: CGFloat = 30
    private var isPausedSheet: Bool { pauseCard != nil }

    /// The knob's offset inside the ring, clamped to its reach.
    private var stickKnobOffset: CGSize {
        guard let t = stickTranslation, !stickLatched, !isPausedSheet else { return .zero }
        let dist = hypot(t.width, t.height)
        let k = dist > Self.stickReach ? Self.stickReach / dist : 1.0
        return CGSize(width: t.width * k, height: t.height * k)
    }

    /// Tells the game what the stick is doing now (zero and not held when there is no live thumb).
    private func pushStick() {
        let o = stickKnobOffset
        let live = stickTranslation != nil && !stickLatched && !isPausedSheet
        onVirtualStickMove(Double(o.width / Self.stickReach), Double(o.height / Self.stickReach), live)
    }

    /// Lets go of the stick; a thumb still down stays ignored until it lifts.
    private func releaseStick() {
        if stickTranslation != nil { stickLatched = true }
        onVirtualStickMove(0, 0, false)
    }

    /// The stage's pause card: one place, so the stick always lets go with it.
    private func openPauseCard() {
        guard !isPausedSheet else { return }
        keyboardFocus?.suspendPlayfield()
        #if os(macOS)
        shiftWarnOpen = false
        #endif
        releaseStick()
        pausedByPad = false
        pauseCard = UUID()
    }

    private func closePauseCard() {
        if let pauseCard { keyboardFocus?.unmountPauseCard(pauseCard) }
        #if os(macOS)
        // No SwiftUI focus is left on the card's buttons as it goes, so nothing hands it to a HUD button
        // over the playfield taking the keyboard back (lane X).
        resumeFocused = false
        controlsFocused = false
        useLeftShiftFocused = false
        leftShiftToggleFocused = false
        #endif
        pauseCard = nil
    }

    /// The mission must not run unattended (web: `visibilityHandler` / `blurHandler`).
    private func pauseIfUnattended() {
        if !isPausedSheet { openPauseCard() }
    }

    /// "All controls": the Controls screen over the card, on the legend's input (the controller when
    /// the controller pressed it, or the legend shows its buttons).
    private func openAllControls(fromPad: Bool) {
        if fromPad || macLegend.scheme == .pad { pausedByPad = true }
        controlsOpen = true
    }

    /// The legends' context, or the legacy table with US labels before the app hands one in (the
    /// name is the Mac's; iPad and iPhone read their own table through it since 3.3).
    private var macLegend: StageLegend.Context {
        #if os(macOS)
        legend ?? StageLegend.Context.fallback(platform: .mac, translate: { L10n.t($0) })
        #else
        legend ?? StageLegend.Context.fallback(platform: .ios, translate: { L10n.t($0) })
        #endif
    }

    /// Key and button legends show: always on the Mac; on iPad and iPhone only while a keyboard is
    /// attached or the controller was the last gameplay input, else the touch hints (§2.11).
    private var showsKeyLegends: Bool {
        #if os(macOS)
        return true
        #else
        return IOSKeyboard.showsLegends(keyboardAttached: keyboardFocus?.keyboardAttached ?? false, padLastUsed: macLegend.scheme == .pad)
        #endif
    }

    /// Auto-scrub for the legend's class (DESIGN-212 §2.2a): the controller's mode under the pad legend,
    /// the keyboard's otherwise. The pill and the pause card's move legend read it; the Mac FKA line and
    /// the keyboard focus pill stay the keyboard's.
    private var legendAutoScrubOn: Bool {
        macLegend.scheme == .pad ? padAutoScrubOn : autoScrubOn
    }

    #if os(macOS)

    /// The move and scrub legend in a keyboard scheme (the focus pill is about the keyboard).
    private var keyboardMoveHint: String {
        let ctx = macLegend.scheme == .pad ? macLegend.with(scheme: .wasd) : macLegend
        return StageLegend.moveHint(ctx, scrubAuto: autoScrubOn)
    }

    /// The Zip prompt in range: the live Floss slot (the legacy right-click with a mouse).
    private var zipReadyLine: String { StageLegend.zipReadyText(macLegend) }

    private func handlePauseEscape(_ press: KeyPress) -> KeyPress.Result {
        guard press.modifiers.intersection([.command, .control, .option, .shift]).isEmpty else { return .ignored }
        if press.phase == .down { closePauseCard() }
        return .handled
    }
    #else
    private static let pauseHint = "Touch any tooth to steer and scrub. Double-tap to Floss, or drag the Floss ring to aim."
    private static let zipReadyText = "🧵 Tap to Zip!"
    /// The Zip prompt in range: the live Floss key or button while legends show, else the tap.
    private var zipReadyLine: String { showsKeyLegends ? StageLegend.zipReadyText(macLegend) : L10n.t(Self.zipReadyText) }
    #endif

    public init(
        cartridge: WorldCartridge,
        snapshot: SessionSnapshot,
        toastMessage: String?,
        toastIsIntro: Bool = false,
        coach: FirstCityCoach.State? = nil,
        onFireFlossSmart: @escaping () -> Void,
        onFireFlossDirection: @escaping (Vec2) -> Void,
        onFireRinse: @escaping () -> Void,
        onFireDisclose: @escaping () -> Void,
        onVirtualStickMove: @escaping (Double, Double, Bool) -> Void,
        onExitToHub: @escaping () -> Void,
        onPauseChanged: @escaping (Bool) -> Void = { _ in },
        split: DuoSplit? = nil,
        onLayoutChanged: @escaping () -> Void = {},
        gamepadPauseStage: ObjectIdentifier? = nil,
        controlsOverlayRequest: ControlLane? = nil,
        onConsumeControlsOverlayRequest: @escaping () -> Void = {},
        autoScrubOn: Bool = false,
        padAutoScrubOn: Bool = false,
        scrubToggleOn: Bool = false,
        legend: StageLegend.Context? = nil,
        keysInUse: Bool = false,
        onSetAutoScrub: @escaping (Bool) -> Void = { _ in },
        leftShiftOn: Bool = false,
        onSetLeftShift: @escaping (Bool) -> Void = { _ in },
        reduceMotion: Bool = false,
        onTutorialDemoSound: @escaping (TutorialPageId) -> Void = { _ in },
        onInputConnected: @escaping (ConnectionToast.Kind, Bool) -> Void = { _, _ in }
    ) {
        self.onInputConnected = onInputConnected
        self.reduceMotion = reduceMotion
        self.onTutorialDemoSound = onTutorialDemoSound
        self.autoScrubOn = autoScrubOn
        self.padAutoScrubOn = padAutoScrubOn
        self.scrubToggleOn = scrubToggleOn
        self.legend = legend
        self.keysInUse = keysInUse
        self.onSetAutoScrub = onSetAutoScrub
        self.leftShiftOn = leftShiftOn
        self.onSetLeftShift = onSetLeftShift
        self.split = split
        self.onLayoutChanged = onLayoutChanged
        self.gamepadPauseStage = gamepadPauseStage
        self.controlsOverlayRequest = controlsOverlayRequest
        self.onConsumeControlsOverlayRequest = onConsumeControlsOverlayRequest
        self.cartridge = cartridge
        self.snapshot = snapshot
        self.toastMessage = toastMessage
        self.toastIsIntro = toastIsIntro
        self.coach = coach
        self.onFireFlossSmart = onFireFlossSmart
        self.onFireFlossDirection = onFireFlossDirection
        self.onFireRinse = onFireRinse
        self.onFireDisclose = onFireDisclose
        self.onVirtualStickMove = onVirtualStickMove
        self.onExitToHub = onExitToHub
        self.onPauseChanged = onPauseChanged
    }

    private var timerState: TimerPillState {
        buildTimerPill(
            mode: snapshot.activeMode,
            elapsedSec: snapshot.elapsedSec,
            parSec: cartridge.parTimeSec,
            remainingRescueSec: snapshot.remainingRescueSec
        )
    }
    /// The stage's goal: the single next thing it still needs (web twin: `#hud-objective`). Read
    /// from the HUD's snapshot, never from the live session. A phone gets the short line.
    private func goalText(compact: Bool) -> String {
        // A new player's city 1: the coach's one thing to try replaces the stage's goal while it has one.
        if let step = coachStep {
            return "🎯 " + L10n.t(FirstCityCoach.line(step, short: compact))
        }
        let input = objectiveInput(snapshot: snapshot, cartridge: cartridge)
        // The keys appear once a keyboard or controller is in use in this stage (2.5); with only a
        // pointer or touch so far, the lines without keys. A filled line translates by pattern.
        // On iPad and iPhone only while a keyboard is attached or the controller was last used.
        let keys = StageLegend.goalKeys(keysInUse: keysInUse && showsKeyLegends, macLegend)
        let english = compact ? compactObjectiveBreadcrumb(input, keys: keys) : computeObjectiveBreadcrumb(input, keys: keys)
        return "🎯 " + L10n.t(english)
    }
    /// The coach's step to show now (nil: the stage's own goal line).
    private var coachStep: FirstCityCoach.Step? {
        guard let coach else { return nil }
        // "Floss through the gap" only where a cast will really zip, never beside "Closer to Zip".
        let mouth = snapshot.probeZip == nil ? snapshot.nearestZipMouth : nil
        let nearGap = (mouth?.blockedToWalking ?? false) && (mouth?.inZipRange ?? false)
        return FirstCityCoach.currentStep(coach, .init(surgeReady: surgeReady, nearGap: nearGap))
    }
    /// Where the nearest helper spot (or, during Scan, anything left) is, once it is worth pointing at.
    private var wayfinder: WayfinderArrow? {
        // Hidden only once HYDRA-1 is on top of it: the goal line can say "follow ➤" at any distance.
        guard let arrow = computeWayfinder(snapshot: snapshot, cartridge: cartridge), arrow.distance > 2.5 else { return nil }
        return arrow
    }
    /// A phone on its side has little height: the goal goes into the top strip's free space
    /// instead of taking a row of its own over the tooth.
    private var goalInStrip: Bool { verticalSizeClass == .compact && split == nil }
    /// A city stage draws one bar segment per zone; the rescue stage keeps its single bar.
    private var showsZoneBar: Bool { snapshot.activeMode != .pulpRescue && cartridge.districts.count > 1 }
    private var cleanPct: Int { Int((snapshot.worldCleanRatio * 100.0).rounded()) }
    private var targetPct: Int { snapshot.activeMode == .pulpRescue ? 85 : 90 }
    /// Full means full: the same test the game uses before it lets Surge fire.
    private var surgeReady: Bool { snapshot.surgeMeter >= GameConfig.surgeMax }

    public var body: some View {
        ZStack {
            stageHUD
                #if os(macOS)
                .disabled(isPausedSheet)
                .accessibilityHidden(isPausedSheet)
                #endif

            if let pauseCard {
                Color.black.opacity(0.55)
                    .ignoresSafeArea()
                    .onTapGesture { closePauseCard() }

                VStack(spacing: 14) {
                    Text(L10n.t(cartridge.title))
                        .font(.system(.title3, design: .rounded, weight: .heavy))
                        .foregroundStyle(MLTheme.textPrimary)
                    Text(goalText(compact: false))
                        .font(.system(.subheadline, design: .rounded, weight: .bold))
                        .foregroundStyle(MLTheme.textPrimary)
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                    #if os(macOS)
                    // The pointer hint naming Floss's mouse button, else the Controls screen's mouse rows
                    // (translated and filled by PauseCardCopy, DESIGN-212 §6).
                    ForEach(PauseCardCopy.macPointerLines(macLegend), id: \.self) { line in
                        Text(line)
                            .font(.system(.footnote, design: .rounded))
                            .foregroundStyle(MLTheme.textSecondary)
                            .multilineTextAlignment(.center)
                    }
                    #else
                    if !showsKeyLegends {
                        Text(L10n.t(Self.pauseHint))
                            .font(.system(.footnote, design: .rounded))
                            .foregroundStyle(MLTheme.textSecondary)
                            .multilineTextAlignment(.center)
                    }
                    #endif

                    // The compact Controls block (§2.13): the legend for the current input, the FKA line
                    // (Mac) and "All controls", which opens every control and its options as a sheet over
                    // the card (on that input), which stays up.
                    VStack(spacing: 8) {
                        Label(L10n.t("Controls"), systemImage: "gamecontroller.fill")
                            .font(.system(.subheadline, design: .rounded, weight: .bold))
                            .foregroundStyle(MLTheme.textPrimary)
                            .accessibilityAddTraits(.isHeader)
                        if showsKeyLegends {
                            VStack(spacing: 4) {
                                // The live keys or buttons in the legend scheme (2.5); the controller's line
                                // names its Floss, Surge, Scan and Pause buttons too. The keys line names the
                                // live keys, translated and filled (PauseCardCopy.keysLine, DESIGN-212 §6).
                                Text(StageLegend.moveHint(macLegend, scrubAuto: legendAutoScrubOn))
                                if macLegend.scheme != .pad,
                                   let keys = PauseCardCopy.keysLine(macLegend) {
                                    Text(keys)
                                }
                            }
                            .font(.system(.footnote, design: .rounded))
                            .foregroundStyle(MLTheme.textSecondary)
                            .multilineTextAlignment(.center)
                        }
                        #if os(macOS)
                        fkaLine
                        #endif

                        Button(L10n.t(PauseCardCopy.allControls)) { openAllControls(fromPad: false) }
                        .buttonStyle(MLGlassPillButtonStyle())
                        .padCursor(id: PauseCardIDs.controls, actions: PadCursorActions(activate: {
                            // Pressed with the controller: the screen opens on the Controller section.
                            openAllControls(fromPad: true)
                        }))
                        #if os(macOS)
                        .focused($controlsFocused)
                        .onKeyPress(.escape, phases: [.down, .repeat], action: handlePauseEscape)
                        #endif
                    }

                    HStack(spacing: 12) {
                        Button(L10n.t("Resume")) {
                            closePauseCard()
                        }
                        .buttonStyle(MLPrimaryButtonStyle(accent: MLTheme.cyanAccent))
                        .padCursor(id: PauseCardIDs.resume, actions: PadCursorActions(activate: { closePauseCard() }))
                        #if os(macOS)
                        .focused($resumeFocused)
                        .keyboardShortcut(.defaultAction)
                        .onKeyPress(.escape, phases: [.down, .repeat], action: handlePauseEscape)
                        #endif

                        Button {
                            closePauseCard()
                            onExitToHub()
                        } label: {
                            Label(L10n.t("Exit to Hub"), systemImage: "house.fill")
                        }
                        .buttonStyle(MLHomeButtonStyle())
                        .padCursor(id: PauseCardIDs.exit, actions: PadCursorActions(activate: {
                            closePauseCard()
                            onExitToHub()
                        }))
                        #if os(macOS)
                        .onKeyPress(.escape, phases: [.down, .repeat], action: handlePauseEscape)
                        #endif
                    }
                }
                // The controller's cursor over the card: its own outline, VoiceOver following it.
                .padCursorHost(pauseCursor, publishesActive: false)
                .onAppear { pauseCursor.setOrder(PauseCardIDs.ordered, prefer: PauseCardIDs.focus) }
                .mlGlassCard(cornerRadius: 24, padding: 20)
                .padding(split == nil ? 28 : 16)
                // on the Duo the card sits on the 3D page; the dimming covers both pages
                .placed(inOptional: split?.sceneRect)
                #if os(macOS)
                .accessibilityAddTraits(.isModal)
                #endif
                .onAppear {
                    guard self.pauseCard == pauseCard else { return }
                    #if os(macOS)
                    resumeFocused = true
                    #endif
                    keyboardFocus?.mountPauseCard(pauseCard, for: gamepadPauseStage, cursor: pauseCursor)
                }
                .onDisappear { keyboardFocus?.unmountPauseCard(pauseCard) }
                .id(pauseCard)
            }
        }
        // The game hears of the pause from the one value that puts the card on screen. It used to
        // hear from the dimming appearing and going away, and a "going away" that never came
        // would have left the next stage paused with no card to resume it.
        .onChange(of: isPausedSheet) { _, paused in
            onPauseChanged(paused)
            // Mount and the coordinator pause can arrive in either order.
            if paused { keyboardFocus?.refreshGamepad() }
            else { keyboardFocus?.resumePlayfield() }
        }
        // A HUD built anew starts with its card closed, so the stage must not be paused under it
        // (the coordinator ignores this when nothing is paused).
        .onAppear {
            onPauseChanged(false)
            keyboardFocus?.resumeGamepad()
        }
        .onChange(of: stickTranslation) { _, now in
            // A lifted (or cancelled) thumb clears the latch for the next touch.
            if now == nil { stickLatched = false }
            pushStick()
        }
        // Folding, unfolding, turning the Duo or the Left-Handed switch moves the controls: let go
        // of everything held (any change of the pages, not only of the fold's direction).
        .onChange(of: split) { _, _ in
            releaseStick()
            onLayoutChanged()
        }
        // Leaving the screen (Home button, call, lock, another app) pauses the stage; the HUD going
        // away (finale, score) always lets go of the stick.
        .onChange(of: scenePhase) { _, phase in
            if phase != .active { pauseIfUnattended() }
        }
        #if os(macOS)
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didResignActiveNotification)) { _ in
            pauseIfUnattended()
        }
        #else
        // K5: a keyboard or controller connecting during the stage says where the controls are.
        .onChange(of: keyboardFocus?.keyboardConnects) { _, _ in onInputConnected(.keys, controlsOpen) }
        .onChange(of: keyboardFocus?.padConnects) { _, _ in onInputConnected(.pad, controlsOpen) }
        #endif
        .onChange(of: keyboardFocus?.pauseRequest) { _, _ in
            if !isPausedSheet { openPauseCard() }
        }
        .onChange(of: keyboardFocus?.gamepadPauseRequest) { _, _ in
            if !isPausedSheet, keyboardFocus?.consumeGamepadPauseRequest(for: gamepadPauseStage) == true {
                openPauseCard()
                pausedByPad = true
            }
        }
        .onChange(of: keyboardFocus?.gamepadResumeRequest) { _, _ in
            if let pauseCard,
               keyboardFocus?.consumeGamepadResumeRequest(for: gamepadPauseStage, card: pauseCard) == true {
                closePauseCard()
            }
        }
        .onChange(of: controlsOverlayRequest) { _, lane in
            guard let lane else { return }
            onConsumeControlsOverlayRequest()
            guard !isPausedSheet else { return }
            openPauseCard()
            openAllControls(fromPad: lane == .pad)
        }
        .onDisappear { onVirtualStickMove(0, 0, false) }
        .sheet(isPresented: $controlsOpen, onDismiss: {
            // The cursor, like keyboard focus, comes back to the Controls button.
            pauseCursor.focus(PauseCardIDs.controls)
            #if os(macOS)
            if isPausedSheet { controlsFocused = true }
            #endif
            // Closed with the card already gone (a controller's Resume): the keyboard comes back to play
            // (the playfield asks `PlayfieldFocus`; nothing happens while the card is still up; lane X).
            keyboardFocus?.focusPlayfield()
        }) {
            ControlsScreen(
                placement: .sheet,
                scrubAuto: Binding(get: { autoScrubOn }, set: { onSetAutoScrub($0) }),
                leftShift: Binding(get: { leftShiftOn }, set: { onSetLeftShift($0) }),
                startInput: pausedByPad ? .pad : nil,
                reduceMotion: reduceMotion,
                onDemoSound: onTutorialDemoSound
            )
        }
        // The card closing (Resume by a controller, the stage ending) takes the screen with it.
        .onChange(of: isPausedSheet) { _, paused in
            if !paused {
                controlsOpen = false
            }
        }
    }

    @ViewBuilder
    private var stageHUD: some View {
        if let split {
            duoLayout(split)
        } else {
            // Keep the opening hint, controller greeting and Vault feedback
            // off the gem at Star Dock. Other events use the usual toast position.
            let dockHint = toastIsIntro && toastMessage != nil && cartridge.hostId == "prism_vault" && snapshot.activeMode == .arcade
            let below = dockHint && !goalInStrip && horizontalSizeClass == .compact
            VStack(spacing: 8) {
                topStrip
                if !goalInStrip { goalLine }
                // On a landscape phone, stacking the armor and scrub labels
                // puts them over HYDRA-II on a hill. Leave the Zip button in
                // its usual place and let long translations use two rows.
                if goalInStrip && snapshot.activeMode == .arcade && WorldRegistry.bonusWorldIds.contains(cartridge.id) && !showsZipPill {
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 8) { stageStatus }
                        VStack(spacing: 8) { stageStatus }
                    }
                } else {
                    stageStatus
                }
                if dockHint && goalInStrip {
                    toastPill
                        .frame(maxWidth: 190)
                        .frame(maxWidth: .infinity, alignment: .leading)
                } else if !below {
                    toastPill
                }
                #if os(macOS)
                if let keyboardFocus {
                    Button {
                        keyboardFocus.focusPlayfield()
                    } label: {
                        Text(keyboardMoveHint)
                            .font(.system(.caption, design: .rounded, weight: .semibold))
                            .foregroundStyle(MLTheme.textPrimary)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 5)
                    }
                    .buttonStyle(.bordered)
                    .accessibilityLabel(L10n.t("Focus the playfield"))
                    .accessibilityHint(keyboardMoveHint)
                }
                #endif

                Spacer()

                if below { toastPill }
                HStack(alignment: .bottom) {
                    stick
                    Spacer()
                    actionCluster
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 12)
            }
        }
    }

    /// The Duo's two pages. Open like a book: the 3D city takes the right page (the left one for a
    /// left-handed player, Settings), with the stick at its outer edge, and the other thumb acts
    /// beside the map on the other page. Tabletop: the map and the readouts stand upright, where the eyes are; the
    /// 3D city lies on the flat page with the stick and the buttons on it, so the thumbs steer it
    /// where it lies (the owner, 1 December: reaching over the flat page to touch the upright one is
    /// awkward).
    @ViewBuilder
    private func duoLayout(_ split: DuoSplit) -> some View {
        switch split.axis {
        case .sideBySide:
            // each control at the outer edge of its page, under the thumb holding that side
            let playsOnRight = split.scenePage == .second
            VStack(spacing: 8) {
                compactTopStrip
                toastPill
                Spacer()
                HStack {
                    if playsOnRight { Spacer() }
                    stick
                    if !playsOnRight { Spacer() }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 12)
            }
            .placed(in: split.sceneRect)
            VStack(spacing: 12) {
                StageMapView(cartridge: cartridge, snapshot: snapshot)
                    .padding(.top, 14)
                missionPanel
                Spacer(minLength: 0)
                HStack {
                    if !playsOnRight { Spacer() }
                    actionCluster(flossFirst: playsOnRight)
                    if playsOnRight { Spacer() }
                }
                .padding(.bottom, 12)
            }
            .padding(.horizontal, 14)
            .placed(in: split.panelRect)
        case .stacked:
            VStack(spacing: 10) {
                StageMapView(cartridge: cartridge, snapshot: snapshot)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                missionPanel
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .placed(in: split.panelRect)
            VStack(spacing: 8) {
                compactTopStrip
                toastPill
                Spacer()
                HStack(alignment: .bottom) {
                    stick
                    Spacer()
                    actionCluster
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 12)
            }
            .placed(in: split.sceneRect)
        }
    }

    @ViewBuilder
    private var topStrip: some View {
        // Top Telemetry Strip
        HStack(spacing: 6) {
            homeButton
            pauseButton
            zoomButton
            cleanGauge
                .frame(maxWidth: 165)
            if goalInStrip {
                goalText
                    .frame(maxWidth: .infinity)
            } else {
                Spacer(minLength: 4)
            }
            synergyPill
            timerPill
        }
        .modifier(StripBackground())
    }

    /// The Duo's 3D page keeps only the way out and the pause; the readouts move beside the map.
    private var compactTopStrip: some View {
        HStack(spacing: 6) {
            homeButton
            pauseButton
            zoomButton
        }
        .modifier(StripBackground())
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// The way back to the main menu: the one bright button, always the house. It pauses first, so a
    /// stray thumb never ends a dive; the pause card then offers the same house beside Resume.
    private var homeButton: some View {
        Button {
            openPauseCard()
        } label: {
            Image(systemName: "house.fill")
                .font(.system(size: 12, weight: .bold))
                .foregroundStyle(MLTheme.deepOcean)
                .frame(width: 28, height: 28)
                .background(Circle().fill(Color.white))
                .overlay(Circle().stroke(MLTheme.mintClean.opacity(0.75), lineWidth: 2))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(L10n.t("Exit to Hub"))
    }

    private var pauseButton: some View {
        Button {
            openPauseCard()
        } label: {
            Image(systemName: "pause.circle.fill")
                .font(.system(size: 22))
                .foregroundStyle(MLTheme.textPrimary)
        }
        .buttonStyle(.plain)
        // A37: the Controls screen's Touch section calls it the pause button.
        .accessibilityLabel(L10n.t("Pause"))
    }

    /// The city camera's zoom: each tap switches between 1x and 2x (owner, 2026-12-17); kept between launches.
    @AppStorage(MouthLifeSceneController.stageZoomKey) private var stageZoom: Double = 1

    private var zoomButton: some View {
        Button {
            let levels = BrushCamera.stageZoomLevels
            let next = levels[((levels.firstIndex(of: stageZoom) ?? 0) + 1) % levels.count]
            stageZoom = next
            MouthLifeSceneController.stageZoomChoice = next
        } label: {
            HStack(spacing: 2) {
                Image(systemName: "magnifyingglass")
                    .font(.system(size: 11, weight: .bold))
                Text(verbatim: "\(Int(stageZoom))×")
                    .font(.system(size: 12, weight: .heavy, design: .rounded))
                    .monospacedDigit()
            }
            .foregroundStyle(MLTheme.textPrimary)
            .padding(.horizontal, 7)
            .frame(height: 26)
            .background(Capsule().fill(Color.white.opacity(0.14)))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(L10n.t("Camera zoom"))
        .accessibilityValue(Text(verbatim: "\(Int(stageZoom))×"))
        .onAppear {
            if !BrushCamera.stageZoomLevels.contains(stageZoom) { stageZoom = 1 }
            MouthLifeSceneController.stageZoomChoice = stageZoom
        }
    }

    /// How clean the city is, over the zone bar (one segment per zone).
    private var cleanGauge: some View {
        cleanGauge(zones: showsZoneBar)
    }

    /// `zones: false` draws one bar for the whole stage: the rescue stage, and the Duo's book page,
    /// whose zone cards sit right under it.
    private func cleanGauge(zones: Bool) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(L10n.t("\(cleanPct)% / \(targetPct)% CLEAN"))
                .font(.system(size: 11, weight: .heavy, design: .rounded))
                .monospacedDigit()
                .lineLimit(1)
                .minimumScaleFactor(0.75)
                .foregroundStyle(cleanPct >= targetPct ? MLTheme.mintClean : MLTheme.textPrimary)

            if zones {
                zoneBar
            } else {
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Color.white.opacity(0.14))
                        Capsule()
                            .fill(Self.cleanGradient)
                            .frame(width: geo.size.width * CGFloat(min(1.0, snapshot.worldCleanRatio / (Double(targetPct) / 100.0))))
                    }
                }
                .frame(height: 6)
            }
        }
        .frame(maxWidth: 165)
    }

    private static let cleanGradient = LinearGradient(
        colors: [MLTheme.cyanAccent, MLTheme.mintClean],
        startPoint: .leading,
        endPoint: .trailing
    )

    /// The zone bar (web twin: `#hud-clean-progress.zone-bar`): one segment per zone, as wide as
    /// its zone, left to right. A segment fills as its zone gets clean, turns gold with a check once
    /// sealed, and wears a white ring while HYDRA-1 is in that zone.
    private var zoneBar: some View {
        let here = zoneIndexAt(x: snapshot.probePos.x, z: snapshot.probePos.z, districts: cartridge.districts)
        let bar = zoneBarModel(districtClean: snapshot.districtCleanRatios, sealed: snapshot.sealedDistricts, hereIndex: here)
        let widths = bar.indices.map { i -> Double in
            guard i < cartridge.districts.count else { return 1 }
            return max(1, cartridge.districts[i].bounds.maxX - cartridge.districts[i].bounds.minX)
        }
        let total = max(1, widths.reduce(0, +))
        let gap: CGFloat = 3
        return GeometryReader { geo in
            let usable = max(0, geo.size.width - gap * CGFloat(max(0, bar.count - 1)))
            HStack(spacing: gap) {
                ForEach(bar.indices, id: \.self) { i in
                    let width = usable * CGFloat(widths[i] / total)
                    ZStack(alignment: .leading) {
                        // the fill is clipped to the track, so a sliver of it never pokes past the round end
                        ZStack(alignment: .leading) {
                            Capsule().fill(Color.white.opacity(0.14))
                            Rectangle()
                                .fill(bar[i].sealed ? AnyShapeStyle(MLTheme.fluorapatiteGold) : AnyShapeStyle(Self.cleanGradient))
                                .frame(width: width * CGFloat(bar[i].fill))
                        }
                        .clipShape(Capsule())
                        if bar[i].sealed {
                            // told by shape too, not only by colour
                            Image(systemName: "checkmark")
                                .font(.system(size: 6, weight: .black))
                                .foregroundStyle(MLTheme.deepOcean)
                                .frame(width: width)
                        }
                        if bar[i].here {
                            Capsule().strokeBorder(Color.white, lineWidth: 1.5)
                        }
                    }
                    .frame(width: width)
                }
            }
        }
        .frame(height: 9)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(zoneBarSpokenText(bar))
    }

    /// VoiceOver: each zone by name with its share, "sealed" once sealed, and where HYDRA-1 is
    /// (web twin: the bar's `aria-valuetext`).
    private func zoneBarSpokenText(_ bar: [ZoneBarSegment]) -> String {
        bar.indices.map { i -> String in
            let name = i < cartridge.districts.count ? L10n.t(cartridge.districts[i].name) : ""
            let clean = i < snapshot.districtCleanRatios.count ? snapshot.districtCleanRatios[i] : 0
            let pct = Int((min(1, max(0, clean)) * 100).rounded())
            let line = bar[i].sealed ? L10n.t("\(name): sealed") : L10n.t("\(name): \(pct)% clean")
            return bar[i].here ? "\(line) (\(L10n.t("you are here")))" : line
        }.joined(separator: ", ")
    }

    /// The goal's words. A touch that starts on them goes through to the tooth underneath.
    private var goalText: some View {
        let words = goalText(compact: horizontalSizeClass == .compact || goalInStrip)
        return Text(words)
            .font(.system(size: 12, weight: .bold, design: .rounded))
            .foregroundStyle(MLTheme.textPrimary)
            // one line where it fits; a long language may take a second rather than lose its end
            .lineLimit(2)
            .multilineTextAlignment(.center)
            .minimumScaleFactor(0.8)
            .fixedSize(horizontal: false, vertical: true)
            // VoiceOver reads the goal, not its target icon
            .accessibilityLabel(String(words.drop(while: { !$0.isLetter && !$0.isNumber })))
            .allowsHitTesting(false)
    }

    @ViewBuilder
    private var stageStatus: some View {
        // Only with key or button legends (touch already scrubs while it moves), in the legend's class.
        if showsKeyLegends && legendAutoScrubOn { autoScrubPill }
        if scrubToggleOn { scrubTogglePill }
        subPills
    }

    /// "Auto-scrub on", beside the goal line while moving scrubs by itself (the legends then read
    /// "Scrubs while you move").
    private var autoScrubPill: some View {
        statePill(Text(L10n.t("Auto-scrub on")))
    }

    /// Scrub mode Toggle's latch (§2.7): scrubbing goes on until the scrub key is pressed again.
    private var scrubTogglePill: some View {
        statePill(Text(L10n.t("Scrub on")))
    }

    private func statePill(_ text: Text) -> some View {
        text
            .font(.system(.caption, design: .rounded, weight: .semibold))
            .foregroundStyle(MLTheme.textPrimary)
            .padding(.horizontal, 10)
            .padding(.vertical, 4)
            .background(Capsule().fill(Color.black.opacity(0.45)))
            .overlay(Capsule().stroke(MLTheme.cyanAccent.opacity(0.5), lineWidth: 1))
            .accessibilityAddTraits(.isStaticText)
    }

    #if os(macOS)
    /// The "Why?" paragraph, default variant (controls §2.15). The WASD variant replaces it only if
    /// check M3-pre finds Full Keyboard Access takes the arrow keys.
    private static let fkaWhyBody = "On a Mac, Full Keyboard Access uses Space to press the selected item, so Space may not reach the game. Turn on Scrub automatically, and moving will scrub. You can also keep Full Keyboard Access and play with Pass-Through: press Control-Option-Command-P to turn it on and again to turn it off. Or change its Select key in System Settings, Accessibility, Keyboard. MouthLife never changes your system settings."

    /// The pause card's permanent Full Keyboard Access line (controls §2.12; web twin `#pause-fka`).
    /// Full Keyboard Access can take Space for "press the selected item", and the app cannot tell
    /// that it is on, so the line is always there: the question, one toggle that turns auto-scrub on
    /// and off without leaving the stage, and "Why?". The app never changes the system setting.
    private var fkaLine: some View {
        VStack(spacing: 8) {
            HStack(spacing: 8) {
                Text(autoScrubOn ? L10n.t("Auto-scrub is on. Moving scrubs.") : L10n.t("Space not scrubbing?"))
                    .font(.system(.footnote, design: .rounded, weight: .semibold))
                    .foregroundStyle(MLTheme.textPrimary)
                Button(autoScrubOn ? L10n.t("✓ Scrub automatically: ON") : L10n.t("Scrub automatically: OFF")) {
                    onSetAutoScrub(!autoScrubOn)
                }
                .buttonStyle(MLGlassPillButtonStyle(tint: autoScrubOn ? MLTheme.cyanAccent : MLTheme.textSecondary))
                .accessibilityAddTraits(autoScrubOn ? .isSelected : [])
                .onKeyPress(.escape, phases: [.down, .repeat], action: handlePauseEscape)
                Button(L10n.t("Why?")) { fkaWhyOpen.toggle() }
                    .buttonStyle(MLGlassPillButtonStyle())
                    .accessibilityAddTraits(fkaWhyOpen ? .isSelected : [])
                    .onKeyPress(.escape, phases: [.down, .repeat], action: handlePauseEscape)
            }
            // Slice 1.5: the second toggle. Removing Left Shift happens at once; adding it shows the
            // Shift warning first (§5.2, the Mac variant: the Sticky Keys sentence only).
            Button(leftShiftOn ? L10n.t("✓ Also scrub with Left Shift: ON") : L10n.t("Also scrub with Left Shift: OFF")) {
                if leftShiftOn {
                    shiftWarnOpen = false
                    onSetLeftShift(false)
                } else {
                    shiftWarnOpen = true
                    MacShiftWarning.announce(L10n.t(MacShiftWarning.text))
                }
            }
            .buttonStyle(MLGlassPillButtonStyle(tint: leftShiftOn ? MLTheme.cyanAccent : MLTheme.textSecondary))
            .accessibilityAddTraits(leftShiftOn ? .isSelected : [])
            .focused($leftShiftToggleFocused)
            .onKeyPress(.escape, phases: [.down, .repeat], action: handlePauseEscape)
            if shiftWarnOpen && !leftShiftOn {
                VStack(spacing: 6) {
                    Text(L10n.t(MacShiftWarning.text))
                        .font(.system(.footnote, design: .rounded))
                        .foregroundStyle(MLTheme.textSecondary)
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                    HStack(spacing: 8) {
                        Button(L10n.t("Use Left Shift")) {
                            shiftWarnOpen = false
                            onSetLeftShift(true)
                            leftShiftToggleFocused = true
                        }
                        .buttonStyle(MLGlassPillButtonStyle())
                        .focused($useLeftShiftFocused)
                        .onAppear { useLeftShiftFocused = true }
                        .onKeyPress(.escape, phases: [.down, .repeat], action: handlePauseEscape)
                        Button(L10n.t("Cancel")) {
                            shiftWarnOpen = false
                            leftShiftToggleFocused = true
                        }
                        .buttonStyle(MLGlassPillButtonStyle(tint: MLTheme.textSecondary))
                        .onKeyPress(.escape, phases: [.down, .repeat], action: handlePauseEscape)
                    }
                }
                .accessibilityElement(children: .contain)
            }
            if fkaWhyOpen {
                Text(L10n.t(Self.fkaWhyBody))
                    .font(.system(.footnote, design: .rounded))
                    .foregroundStyle(MLTheme.textSecondary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }
    #endif

    /// The goal, in a row of its own under the top strip.
    private var goalLine: some View {
        goalText
            .padding(.horizontal, 12)
            .padding(.vertical, 5)
            .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(MLTheme.cardBg))
            .padding(.horizontal, 12)
            .allowsHitTesting(false)
    }

    private var synergyPill: some View {
        // Synergy Pill
        Text(L10n.t(String(format: "%.2gx", snapshot.synergyMultiplier)))
            .font(.system(size: 11, weight: .heavy, design: .rounded))
            .monospacedDigit()
            .foregroundStyle(snapshot.synergyMultiplier >= 2.0 ? MLTheme.fluorapatiteGold : MLTheme.cyanAccent)
            .padding(.horizontal, 8)
            .padding(.vertical, 5)
            .background(Capsule().fill(MLTheme.cardBg))
    }

    private var timerPill: some View {
        // Timer Pill
        Text(L10n.t(timerState.text))
            .font(.system(size: 11, weight: .bold, design: .rounded))
            .monospacedDigit()
            .lineLimit(1)
            .fixedSize()
            .foregroundStyle(timerState.warn ? MLTheme.amberWarn : MLTheme.textPrimary)
            .padding(.horizontal, 9)
            .padding(.vertical, 5)
            .background(Capsule().fill(MLTheme.cardBg))
    }

    /// The Duo's mission panel under the map (open like a book): how clean the city is, each
    /// district with its own share and a gold seal, the timer, the multiplier and the city's own
    /// readout (helper germs, gum comfort...), where the open page has room for them.
    private var missionPanel: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(goalText(compact: false))
                .font(.system(size: 13, weight: .bold, design: .rounded))
                .foregroundStyle(MLTheme.textPrimary)
                .lineLimit(2)
                .minimumScaleFactor(0.75)
                .fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 8) {
                cleanGauge(zones: false)
                Spacer(minLength: 4)
                synergyPill
                timerPill
            }
            // the rescue stage has one goal and no zones, as on a single screen (`showsZoneBar`)
            if showsZoneBar {
                HStack(alignment: .top, spacing: 6) {
                    ForEach(cartridge.districts.indices, id: \.self) { i in
                        districtChip(i)
                    }
                }
            }
            subPills
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(12)
        .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(MLTheme.cardBg))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(MLTheme.cyanAccent.opacity(0.25), lineWidth: 1))
    }

    /// One district: its name, how clean it is, and a gold seal once sealed.
    private func districtChip(_ i: Int) -> some View {
        let clean = i < snapshot.districtCleanRatios.count ? min(1, max(0, snapshot.districtCleanRatios[i])) : 0
        let sealed = i < snapshot.sealedDistricts.count && snapshot.sealedDistricts[i]
        return VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 4) {
                if sealed {
                    Image(systemName: "checkmark.seal.fill")
                        .font(.system(size: 11, weight: .bold))
                        .foregroundStyle(MLTheme.fluorapatiteGold)
                }
                Text("\(Int((clean * 100).rounded()))%")
                    .font(.system(size: 13, weight: .heavy, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(sealed ? MLTheme.fluorapatiteGold : MLTheme.textPrimary)
            }
            Text(L10n.t(cartridge.districts[i].name))
                .font(.system(size: 10, weight: .semibold, design: .rounded))
                .foregroundStyle(MLTheme.textSecondary)
                .lineLimit(2)
                .minimumScaleFactor(0.65)
                .fixedSize(horizontal: false, vertical: true)
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(Color.white.opacity(0.14))
                    Capsule()
                        .fill(sealed ? MLTheme.fluorapatiteGold : MLTheme.mintClean)
                        .frame(width: geo.size.width * CGFloat(clean))
                }
            }
            .frame(height: 4)
        }
        .padding(8)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.white.opacity(sealed ? 0.10 : 0.05)))
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private var subPills: some View {
        // World Mechanic / Capillary Zip / Toast Sub-Pill
        HStack(spacing: 8) {
            if let mech = worldMechanicBadge, !goalRepeatsBadge, !showsZipPill {
                Text(L10n.t(mech.label))
                    .font(.system(size: 11, weight: .bold, design: .rounded))
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
                    .foregroundStyle(mech.warn ? MLTheme.amberWarn : MLTheme.cyanAccent)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background(Capsule().fill(MLTheme.cardBg))
            }

            if let arrow = wayfinder {
                HStack(spacing: 5) {
                    // The camera never turns, so a direction on the tooth is the same direction on screen.
                    Image(systemName: "arrow.right")
                        .font(.system(size: 11, weight: .black))
                        .rotationEffect(.radians(arrow.worldAngleRad))
                        .accessibilityHidden(true) // it turns: its built-in name would say "right"
                    Text(L10n.t(arrow.target.label))
                        .font(.system(size: 11, weight: .bold, design: .rounded))
                        .lineLimit(1)
                        .minimumScaleFactor(0.75)
                }
                .foregroundStyle(MLTheme.mintClean)
                .padding(.horizontal, 10)
                .padding(.vertical, 5)
                .background(Capsule().fill(MLTheme.cardBg))
                .accessibilityElement(children: .combine)
                .allowsHitTesting(false)
            }

            // Only for a gap too narrow to drive through, and not mid-zip: "closer" until the
            // floss can reach, then the button (web twin: `tickZipPrompt`).
            if showsZipPill, let zipHint = snapshot.nearestZipMouth {
                let ready = zipHint.inZipRange
                let showHeading = ready && snapshot.activeMode == .arcade && WorldRegistry.bonusWorldIds.contains(cartridge.id)
                let line = ready ? zipReadyLine : L10n.t("🦷 Closer to Zip")
                Button {
                    onFireFlossSmart()
                } label: {
                    HStack(spacing: 5) {
                        if showHeading {
                            Image(systemName: "arrow.right.circle.fill")
                                .font(.system(size: 16, weight: .heavy))
                                .rotationEffect(.radians(zipHint.heading))
                                .accessibilityHidden(true)
                        }
                        Text(showHeading && line.hasPrefix("🧵 ") ? String(line.dropFirst(2)) : line)
                        if showHeading && snapshot.nearestGapCrossed {
                            Image(systemName: "checkmark")
                                .accessibilityHidden(true)
                        }
                    }
                    .font(.system(size: 11, weight: .heavy, design: .rounded))
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
                    .foregroundStyle(ready ? MLTheme.deepOcean : MLTheme.textPrimary)
                    .padding(.horizontal, 11)
                    .padding(.vertical, 5)
                    .background(Capsule().fill(ready ? MLTheme.fluorapatiteGold : MLTheme.cardBg))
                }
                .buttonStyle(.plain)
                .accessibilityValue(Text(verbatim: showHeading ? zipDirectionName(zipHint) : ""))
                .disabled(!ready)
            }
        }
    }

    private func zipDirectionName(_ hint: ZipMouthHint) -> String {
        let dx = hint.exit.x - hint.entry.x, dz = hint.exit.z - hint.entry.z
        let move: ControlAction = abs(dx) > abs(dz) ? (dx > 0 ? .moveRight : .moveLeft) : (dz > 0 ? .moveDown : .moveUp)
        let heading = L10n.t(ControlsScreenCopy.actionName(move))
        return snapshot.nearestGapCrossed ? heading + " • " + L10n.t("Already crossed") : heading
    }

    @ViewBuilder
    private var toastPill: some View {
        if let toastMessage {
            Text(L10n.t(toastMessage))
                .font(.system(.caption, design: .rounded, weight: .bold))
                .foregroundStyle(MLTheme.textPrimary)
                .padding(.horizontal, 14)
                .padding(.vertical, 6)
                .background(Capsule().fill(MLTheme.cardElevated))
                .overlay(Capsule().strokeBorder(MLTheme.cyanAccent.opacity(0.45), lineWidth: 1))
        }
    }

    private var stick: some View {
        // Left Floating Scrub Stick (optional alternative to direct touch-on-tooth steering!)
        ZStack {
            Circle()
                .fill(MLTheme.cardBg)
                .frame(width: 82, height: 82)
                .overlay(Circle().strokeBorder(MLTheme.cyanAccent.opacity(0.32), lineWidth: 1.2))

            Circle()
                .fill(MLTheme.cyanAccent.opacity(0.85))
                .frame(width: 34, height: 34)
                .offset(stickKnobOffset)
        }
        .gesture(
            DragGesture(minimumDistance: 0)
                .updating($stickTranslation) { val, state, _ in
                    state = val.translation
                }
        )
        .accessibilityLabel(L10n.t("Brush Thumbstick"))
    }

    /// Scan, Surge and Floss, with Floss (the one used most) at the outer edge under the thumb:
    /// the right by default, the left when the cluster sits on the Duo's left page.
    private var actionCluster: some View { actionCluster(flossFirst: false) }

    private func actionCluster(flossFirst: Bool) -> some View {
        HStack(alignment: .bottom, spacing: 12) {
            if flossFirst {
                flossRing
                surgeButton
                scanButton
            } else {
                scanButton
                surgeButton
                flossRing
            }
        }
    }

    private var scanButton: some View {
        // Disclosing Dye Sonar Scan (#ff2ea8)
        let isCoolingDown = snapshot.discloseCooldown > 0.05
        let seconds = Int(snapshot.discloseCooldown.rounded(.up))
        let cooldownValue = isCoolingDown
            ? L10n.t(seconds == 1 ? "1 second remaining" : "\(seconds) seconds remaining")
            : ""
        return Button {
            onFireDisclose()
        } label: {
            VStack(spacing: 2) {
                Image(systemName: "waveform.path.ecg")
                    .font(.system(size: 18, weight: .bold))
                Text(L10n.t(isCoolingDown ? String(format: "%.1fs", snapshot.discloseCooldown) : "SCAN"))
                    .font(.system(size: 9, weight: .heavy, design: .rounded))
                    .monospacedDigit()
            }
            .foregroundStyle(isCoolingDown ? MLTheme.textMuted : MLTheme.discloseMagenta)
            .frame(width: 54, height: 54)
            .background(Circle().fill(MLTheme.cardElevated))
            .overlay(Circle().strokeBorder(MLTheme.discloseMagenta.opacity(0.55), lineWidth: 1.4))
            // the coach names Scan: a gold ring until it is tried (web twin: `.coach-pulse`)
            .overlay(Circle().strokeBorder(MLTheme.fluorapatiteGold, lineWidth: 3).opacity(coachStep == .scan ? 1 : 0))
            .shadow(color: coachStep == .scan ? MLTheme.fluorapatiteGold.opacity(0.7) : .clear, radius: 10)
        }
        .buttonStyle(.plain)
        .disabled(isCoolingDown)
        .accessibilityLabel(Text(verbatim: L10n.t("SCAN")))
        .accessibilityValue(Text(verbatim: cooldownValue))
    }

    private var surgeButton: some View {
        // Ion Rinse Surge Wave
        let chargePercent = min(99, Int(snapshot.surgeMeter.rounded()))
        return Button {
            onFireRinse()
        } label: {
            VStack(spacing: 2) {
                Image(systemName: "drop.triangle.fill")
                    .font(.system(size: 20, weight: .bold))
                Text(L10n.t(surgeReady ? "SURGE!" : "\(chargePercent)%"))
                    .font(.system(size: 9, weight: .heavy, design: .rounded))
                    .monospacedDigit()
            }
            .foregroundStyle(surgeReady ? MLTheme.deepOcean : MLTheme.cyanAccent)
            .frame(width: 62, height: 62)
            .background(
                Circle().fill(
                    surgeReady ? MLTheme.mintClean : MLTheme.cardElevated
                )
            )
            .overlay(
                Circle().strokeBorder(
                    surgeReady ? Color.white : MLTheme.cyanAccent.opacity(0.45),
                    lineWidth: surgeReady ? 2.2 : 1.3
                )
            )
            .overlay(alignment: .top) {
                if snapshot.hydraCharge >= 1 {
                    Text(verbatim: "+\(Int(snapshot.hydraCharge))%")
                        .font(.caption.bold()).foregroundStyle(MLTheme.deepOcean)
                        .padding(.horizontal, 6).background(MLTheme.fluorapatiteGold, in: Capsule())
                        .offset(y: -12).allowsHitTesting(false)
                }
            }
            .shadow(color: surgeReady ? MLTheme.mintClean.opacity(0.75) : .clear, radius: 12)
        }
        .buttonStyle(.plain)
        .disabled(!surgeReady)
        .accessibilityLabel(Text(verbatim: L10n.t("Surge")))
        .accessibilityValue(Text(verbatim: surgeReady ? "" : L10n.t("Charging, \(chargePercent)%")))
    }

    private var flossRing: some View {
        // Smart Tap + Drag-Aim Polymer Floss Ring
        ZStack {
            Circle()
                .fill(
                    LinearGradient(
                        colors: [MLTheme.fluorapatiteGold, MLTheme.cyanAccent],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                )
                .frame(width: 72, height: 72)
                .shadow(color: MLTheme.cyanAccent.opacity(0.45), radius: 10)

            VStack(spacing: 2) {
                Image(systemName: "line.diagonal.arrow")
                    .font(.system(size: 22, weight: .heavy))
                Text(L10n.t("FLOSS"))
                    .font(.system(size: 10, weight: .heavy, design: .rounded))
            }
            .foregroundStyle(MLTheme.deepOcean)
            .offset(flossDragOffset)
        }
        .gesture(
            DragGesture(minimumDistance: 0)
                .updating($flossDragOffset) { val, state, _ in
                    let maxR: CGFloat = 24
                    let dx = val.translation.width
                    let dy = val.translation.height
                    let dist = hypot(dx, dy)
                    let scale = dist > maxR ? maxR / dist : 1.0
                    state = CGSize(width: dx * scale, height: dy * scale)
                }
                .onEnded { val in
                    let dx = Double(val.translation.width)
                    let dz = Double(val.translation.height)
                    let dist = hypot(dx, dz)
                    if dist < 12.0 {
                        onFireFlossSmart()
                    } else {
                        onFireFlossDirection(Vec2(x: dx / dist, z: dz / dist))
                    }
                }
        )
        // VoiceOver, Switch Control and Full Keyboard Access get the tap (the smart floss): the
        // drag-to-aim gesture alone gave them no way to fire it (review, 30 November).
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L10n.t("Floss & Floss Zip"))
        .accessibilityAddTraits(.isButton)
        .accessibilityAction { onFireFlossSmart() }
    }

    /// The Zip pill: only for a gap too narrow to drive through, and not mid-zip. Three pills do
    /// not fit a phone in German or Spanish, so the city's badge gives way while this one shows.
    private var showsZipPill: Bool {
        guard let mouth = snapshot.nearestZipMouth else { return false }
        return mouth.blockedToWalking && snapshot.probeZip == nil
    }

    /// The goal line already says what the city's badge would (the acid clock, the slime dome, the
    /// helper germs still to wake): one of the two is enough.
    private var goalRepeatsBadge: Bool {
        guard coachStep == nil, snapshot.activeMode != .pulpRescue else { return false }
        let input = objectiveInput(snapshot: snapshot, cartridge: cartridge)
        guard input.sealed.contains(false) else { return false }
        switch cartridge.bChannelMode {
        case .localPh: return (cartridge.stephanSipIntervalSec ?? 0) > 0 && input.acidLockSec > 0
        case .epsArmor: return input.acidLockSec <= 0 && input.domesRemaining
        case .marginDensity: return input.acidLockSec <= 0 && !input.domesRemaining && input.sitesLeftOpen > 0
        case .gumIrritation: return false
        }
    }

    private var worldMechanicBadge: (label: String, warn: Bool)? {
        switch cartridge.bChannelMode {
        case .gumIrritation:
            let pct = Int(((1.0 - min(1.0, Double(snapshot.maxGumIrritation))) * 100.0).rounded())
            return ("Gum Comfort \(pct)% • Sweep Gently", snapshot.maxGumIrritation >= GameConfig.gumTenderThreshold * 0.85)
        case .localPh:
            if cartridge.id == "world_6" {
                return (reefArmorLabel(ratio: snapshot.fluorapatiteRatio, infusionSec: snapshot.fluorapatiteInfusionSec), false)
            }
            if cartridge.id == "world_4" {
                let faPct = Int((snapshot.fluorapatiteRatio * 100.0).rounded())
                let inf = snapshot.fluorapatiteInfusionSec > 0 ? String(format: " • Miswak %.0fs", snapshot.fluorapatiteInfusionSec) : ""
                return ("Fluoride armor \(faPct)%\(inf)", false)
            } else {
                if snapshot.stephanTimerSec > 0.1 {
                    return (String(format: "Acid %.0fs • Hit Saliva Spring!", snapshot.stephanTimerSec), true)
                }
                return ("Plaque pH Safe (≥ 5.5)", false)
            }
        case .epsArmor:
            let rem = Int((snapshot.epsArmorRemainingRatio * 100.0).rounded())
            // every dome open: the short line the web shows, not a 0% and an instruction
            if snapshot.epsArmorRemainingRatio <= 0 { return ("✓ Domes Cracked!", false) }
            return ("Slime dome \(rem)% • Crack it with Floss or Surge", rem > 25)
        case .marginDensity:
            let restored = snapshot.sites.filter(\.restored).count
            return ("Helper Germs \(restored)/\(snapshot.sites.count)", false)
        }
    }
}

/// The city from above, on the Duo's second page: where the scrubber is, how clean each district is
/// (dim to mint, a gold check once sealed) and Scan's ring. Read-only, and oriented like the stage
/// camera, which sits behind the scrubber looking ahead (`computeCameraTargets`): the city's x runs
/// to the right and its z downward, so "up" on the map is "ahead" in 3D. It redraws with the HUD (the
/// game's snapshot, about 20 times a second), never in the 3D render loop.
struct StageMapView: View {
    let cartridge: WorldCartridge
    let snapshot: SessionSnapshot

    var body: some View {
        let area = Self.area(cartridge)
        Canvas { c, size in
            let w = area.maxX - area.minX, d = area.maxZ - area.minZ
            guard w > 0, d > 0 else { return }
            // all in Double: Swift 6.1 finds mixed CGFloat/Double arithmetic here ambiguous
            let width = Double(size.width), height = Double(size.height)
            let scale: Double = min(width / w, height / d)
            let ox: Double = (width - w * scale) / 2 - area.minX * scale
            let oy: Double = (height - d * scale) / 2 - area.minZ * scale
            func pt(_ x: Double, _ z: Double) -> CGPoint { CGPoint(x: ox + x * scale, y: oy + z * scale) }
            func rect(_ b: AABB2D) -> CGRect {
                CGRect(x: ox + b.minX * scale, y: oy + b.minZ * scale, width: (b.maxX - b.minX) * scale, height: (b.maxZ - b.minZ) * scale)
            }
            // the ground the scrubber can reach
            var ground = Path()
            for b in cartridge.playableMaskBoxes {
                ground.addRoundedRect(in: rect(b), cornerSize: CGSize(width: 3, height: 3))
            }
            c.fill(ground, with: .color(Color.white.opacity(0.10)))
            // districts, clipped to the ground: dim to mint as they get clean, gold once sealed
            c.drawLayer { layer in
                layer.clip(to: ground)
                for (i, district) in cartridge.districts.enumerated() {
                    let clean = i < snapshot.districtCleanRatios.count ? snapshot.districtCleanRatios[i] : 0
                    let sealed = i < snapshot.sealedDistricts.count && snapshot.sealedDistricts[i]
                    let tint = sealed ? MLTheme.fluorapatiteGold.opacity(0.42) : MLTheme.mintClean.opacity(0.08 + 0.42 * min(1, max(0, clean)))
                    layer.fill(Path(rect(district.bounds)), with: .color(tint))
                }
            }
            for (i, district) in cartridge.districts.enumerated() {
                let r = rect(district.bounds)
                c.stroke(Path(roundedRect: r.insetBy(dx: 1, dy: 1), cornerRadius: 4), with: .color(Color.white.opacity(0.18)), lineWidth: 1)
                guard i < snapshot.sealedDistricts.count, snapshot.sealedDistricts[i] else { continue }
                // a gold check in the middle of a sealed district
                let s = max(10, min(r.width, r.height) * 0.28)
                var check = Path()
                check.move(to: CGPoint(x: r.midX - s * 0.5, y: r.midY))
                check.addLine(to: CGPoint(x: r.midX - s * 0.12, y: r.midY + s * 0.38))
                check.addLine(to: CGPoint(x: r.midX + s * 0.55, y: r.midY - s * 0.4))
                c.stroke(check, with: .color(MLTheme.fluorapatiteGold), style: StrokeStyle(lineWidth: max(2.5, s * 0.16), lineCap: .round, lineJoin: .round))
            }
            // the walls: dividers, sideways walls, a walled core (where the scrubber cannot go)
            c.drawLayer { layer in
                layer.clip(to: ground)
                for wall in cartridge.wallBoxes + buildAlleyWalls(cartridge) {
                    layer.fill(Path(roundedRect: rect(wall), cornerRadius: 2), with: .color(Color.white.opacity(0.5)))
                }
            }
            // the gaps between teeth (floss zips)
            for alley in cartridge.interdentalAlleys {
                var line = Path()
                line.move(to: pt(alley.endpointA.x, alley.endpointA.z))
                line.addLine(to: pt(alley.endpointB.x, alley.endpointB.z))
                c.stroke(line, with: .color(MLTheme.cyanAccent.opacity(0.35)), style: StrokeStyle(lineWidth: max(1.5, alley.width * scale * 0.5), lineCap: .round))
            }
            // Scan's ring grows from where it was fired, as in 3D
            if snapshot.discloseActiveRemaining > 0 {
                let progress = 1 - snapshot.discloseActiveRemaining / GameConfig.discloseDurationSec
                let r = max(0, progress) * GameConfig.discloseWaveRadius * scale
                let o = pt(snapshot.discloseOrigin.x, snapshot.discloseOrigin.z)
                c.stroke(Path(ellipseIn: CGRect(x: o.x - r, y: o.y - r, width: r * 2, height: r * 2)),
                         with: .color(MLTheme.discloseMagenta.opacity(0.85 * (1 - max(0, progress) * 0.6))), lineWidth: 3)
            }
            // the scrubber, pointing where it heads
            let p = pt(snapshot.probePos.x, snapshot.probePos.z)
            let heading = CGPoint(x: cos(snapshot.probeFacingRad), y: sin(snapshot.probeFacingRad))
            let r = max(6, scale * 1.1)
            var wedge = Path()
            wedge.move(to: CGPoint(x: p.x + heading.x * r * 2.1, y: p.y + heading.y * r * 2.1))
            wedge.addLine(to: CGPoint(x: p.x - heading.y * r * 0.9, y: p.y + heading.x * r * 0.9))
            wedge.addLine(to: CGPoint(x: p.x + heading.y * r * 0.9, y: p.y - heading.x * r * 0.9))
            wedge.closeSubpath()
            c.fill(wedge, with: .color(MLTheme.cyanAccent.opacity(0.75)))
            c.fill(Path(ellipseIn: CGRect(x: p.x - r, y: p.y - r, width: r * 2, height: r * 2)), with: .color(MLTheme.cyanAccent))
            c.stroke(Path(ellipseIn: CGRect(x: p.x - r, y: p.y - r, width: r * 2, height: r * 2)), with: .color(Color.white), lineWidth: 2)
        }
        .aspectRatio((area.maxX - area.minX) / max(1, area.maxZ - area.minZ), contentMode: .fit)
        .padding(10)
        .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(MLTheme.cardBg))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(MLTheme.cyanAccent.opacity(0.25), lineWidth: 1))
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .allowsHitTesting(false)
        // the HUD's top strip already says how clean the city is
        .accessibilityHidden(true)
    }

    /// The part of the city worth showing: the ground the scrubber can reach (the whole world if the
    /// city lists none), with a little margin.
    static func area(_ cartridge: WorldCartridge) -> AABB2D {
        guard let first = cartridge.playableMaskBoxes.first else {
            return AABB2D(minX: 0, minZ: 0, maxX: max(1, cartridge.worldWidth), maxZ: max(1, cartridge.worldDepth))
        }
        var a = first
        for b in cartridge.playableMaskBoxes.dropFirst() {
            a = AABB2D(minX: min(a.minX, b.minX), minZ: min(a.minZ, b.minZ), maxX: max(a.maxX, b.maxX), maxZ: max(a.maxZ, b.maxZ))
        }
        return AABB2D(minX: a.minX - 1, minZ: a.minZ - 1, maxX: a.maxX + 1, maxZ: a.maxZ + 1)
    }
}

/// The stage's glass strip behind the top readouts.
private struct StripBackground: ViewModifier {
    func body(content: Content) -> some View {
        content
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .background(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .fill(.ultraThinMaterial)
                    .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(MLTheme.cardBg))
            )
            .padding(.horizontal, 10)
            .padding(.top, 4)
    }
}

#if os(macOS)
/// The Mac's Shift warning (slice 1.5), on the pause card and in Settings. As on the web, when it opens
/// keyboard focus moves to "Use Left Shift", and VoiceOver hears the warning at once (Ship 1 review F5).
@MainActor
enum MacShiftWarning {
    static let text = "If Sticky Keys is on, or turns on when you press Shift five times, Shift can stay held after you let go. Turn Sticky Keys off if the brush keeps scrubbing."
    /// Speaks the warning; the offscreen harness swaps it to record what was said.
    static var announce: (String) -> Void = { AccessibilityNotification.Announcement($0).post() }
}
#endif
