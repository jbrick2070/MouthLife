import MouthLifeCore
import SwiftUI

public struct RootContentView: View {
    @Bindable public var coordinator: AppCoordinator
    /// The system's Reduce Motion setting; the game follows it (the in-app switch can still turn it on).
    @Environment(\.accessibilityReduceMotion) private var systemReduceMotion
    /// On a wide screen the 2-minute brush shows the whole mouth beside the 3D close-up (the "duo");
    /// one tap folds it away for a full-screen close-up, and the choice is remembered.
    @AppStorage("mouthlife.brushOverview") private var showBrushOverview = true
    /// Settings' Left-Handed switch: open like a book, the iPhone Duo plays a stage on the left page
    /// instead of the right (this device only).
    @AppStorage(DuoSplit.leftHandedKey) private var leftHanded = false
    /// Set the first time the screen reports a fold, so Settings only offers Left-Handed on a Duo.
    @AppStorage(DuoSplit.foldSeenKey) private var duoFoldSeen = false
    #if os(iOS)
    /// The iPhone Duo's hinge (nil on every other device), for Home's mouth.
    @State private var hinge: DuoHingeReading?
    #endif
    /// The stage's keyboard and controller hub (the Mac's keyboard focus; iPad and iPhone since 3.3).
    @State private var arcadeKeyboardFocus = ArcadeInputFocus()

    public init(coordinator: AppCoordinator) {
        self.coordinator = coordinator
    }

    public var body: some View {
        GeometryReader { geo in
            // The iPhone Duo's inner screen: two pages, each doing its own job (nil everywhere else).
            let split = Self.duoSplit(geo, mode: coordinator.mode, finale: coordinator.finale != nil, leftHanded: leftHanded)
            let wide = split == nil && coordinator.mode == .brushAlong && geo.size.width >= 900 && geo.size.width > geo.size.height * 1.15
            let panel: CGFloat = wide && showBrushOverview ? min(460, geo.size.width * 0.36) : 0
            let viewport = split.map { EdgeInsets(top: $0.viewportTop, leading: $0.viewportLeading, bottom: $0.viewportBottom, trailing: $0.viewportTrailing) }
                ?? EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: panel)
            ZStack(alignment: .trailing) {
                modes(viewport: viewport, split: split)
                if let split, coordinator.mode == .brushAlong {
                    // "where": the whole mouth on the second page, beside (or below) the 3D "how". It
                    // takes no touches (in Tabletop it lies flat by the sink, where splashes land).
                    duoBrushPage(split)
                        .placed(in: split.secondRect)
                        .allowsHitTesting(false)
                }
                if wide {
                    if showBrushOverview {
                        BrushOverviewPanel(
                            elapsedSec: coordinator.pacerElapsedSec,
                            pacerStage: coordinator.pacerStage,
                            mouthwashDurationSec: coordinator.mouthwashDurationStyle.durationSec,
                            isPaused: coordinator.pacerIsPaused,
                            language: coordinator.coachLanguage,
                            awaiting: coordinator.pacerAwaitingStage,
                            onHide: { showBrushOverview = false }
                        )
                        .frame(width: panel - 24)
                        .padding(.vertical, 16)
                        .padding(.trailing, 16)
                        .transition(.move(edge: .trailing).combined(with: .opacity))
                    } else {
                        // a tab on the edge brings the overview back
                        Button { showBrushOverview = true } label: {
                            Image(systemName: "arrow.left.to.line")
                                .font(.system(size: 17, weight: .bold))
                                .foregroundStyle(MLTheme.textSecondary)
                                .frame(width: 44, height: 64)
                                .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.black.opacity(0.45)))
                        }
                        .buttonStyle(.plain)
                        .padding(.trailing, 10)
                        .accessibilityLabel(L10n.t("Whole mouth"))
                        .transition(.opacity)
                    }
                }
            }
            .animation(systemReduceMotion ? nil : .easeInOut(duration: 0.3), value: panel)
            .background(MLTheme.deepOcean.ignoresSafeArea())
            .onChange(of: split != nil, initial: true) { _, hasFold in
                if hasFold && !duoFoldSeen { duoFoldSeen = true }
            }
            // Fold, unfold or turn: the tilt reading (the rinse's swish, the wet-enamel glint)
            // follows the screen the app is now on.
            .onChange(of: geo.size) { _, _ in MotionTiltMonitor.shared.screenGeometryChanged() }
        }
        .ignoresSafeArea(.keyboard)
        #if os(iOS)
        // iPhone Duo: Home's mouth opens with the phone.
        .modifier(DuoHingeReader(reading: $hinge))
        .onChange(of: hingeMouthPose, initial: true) { _, pose in coordinator.sceneController.setHingeMouth(pose) }
        #endif
        // a Home Screen or Lock Screen widget was tapped
        .onOpenURL { coordinator.openFromWidget($0) }
        #if os(iOS)
        // a new time zone or a clock change: the widgets' timeline moves with it
        .onReceive(NotificationCenter.default.publisher(for: .NSSystemTimeZoneDidChange)) { _ in coordinator.clockChangedForWidgets() }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.significantTimeChangeNotification)) { _ in coordinator.clockChangedForWidgets() }
        #endif
    }

    #if os(iOS)
    /// Home's mouth for the hinge: only on Home, only partly open, never with less motion.
    private var hingeMouthPose: DuoHingeMouth.Pose {
        guard coordinator.mode == .hub, coordinator.finale == nil, let hinge else { return .away }
        return DuoHingeMouth.pose(status: hinge.status, angleDegrees: hinge.angleDegrees, reducedMotion: coordinator.reducedMotion)
    }
    #endif

    /// The 2-Minute Brush's second page on the Duo: the whole mouth; in Tabletop also the words of the
    /// step (which leave the upright page there).
    @ViewBuilder
    private func duoBrushPage(_ split: DuoSplit) -> some View {
        let panel = BrushOverviewPanel(
            elapsedSec: coordinator.pacerElapsedSec,
            pacerStage: coordinator.pacerStage,
            mouthwashDurationSec: coordinator.mouthwashDurationStyle.durationSec,
            isPaused: coordinator.pacerIsPaused,
            language: coordinator.coachLanguage,
            awaiting: coordinator.pacerAwaitingStage,
            onHide: nil
        )
        if split.axis == .stacked {
            HStack(alignment: .center, spacing: 14) {
                panel
                // On a Start card the rows show the stage waiting to start, at its first step, as the
                // map beside them does (not the finished stage parked at its end).
                let rowStage = coordinator.pacerAwaitingStage ?? coordinator.pacerStage
                let rowElapsed = coordinator.pacerAwaitingStage == nil ? coordinator.pacerElapsedSec : 0
                BrushCueRows(
                    phase: BrushPhaseState.evaluate(
                        elapsedSec: rowElapsed,
                        stage: rowStage,
                        mouthwashDurationSec: coordinator.mouthwashDurationStyle.durationSec
                    ),
                    stage: rowStage,
                    flossToolStyle: coordinator.flossToolStyle,
                    gyro: coordinator.mouthwashGyro,
                    elapsedSec: rowElapsed,
                    language: coordinator.coachLanguage,
                    showsTitle: true,
                    reducedMotion: coordinator.reducedMotion
                )
                .mlGlassCard(cornerRadius: 22)
                .frame(maxWidth: .infinity)
            }
            .padding(12)
        } else {
            panel.padding(12)
        }
    }

    /// The Duo's two pages for the modes that use them (Home, the 2-Minute Brush, a city stage). A
    /// city's finale and the ending play on one big screen across both pages (the split is off while
    /// they run, so the scene behind them is whole too); the Prologue, the score and the sheets keep
    /// the whole screen as well. A stage plays under the steering hand (`forStage(leftHanded:)`).
    private static func duoSplit(_ geo: GeometryProxy, mode: AppMode, finale: Bool, leftHanded: Bool) -> DuoSplit? {
        if finale { return nil }
        switch mode {
        case .hub, .brushAlong, .arcade, .pulpRescue: break
        default: return nil
        }
        // `reservedRegions` is in the iOS 27.1 SDK (Xcode 27, Swift 6.4). Older Xcodes, such as
        // GitHub's Mac runner, build without the Duo split so the rest of the app is still checked.
        #if os(iOS) && compiler(>=6.4)
        if #available(iOS 27.1, *) {
            let folds = geo.reservedRegions(kind: .division, options: .includeInactive, layoutDirectionBehavior: .fixed).map(\.frame)
            let split = DuoSplit.make(
                folds: folds, size: geo.size,
                safeTrailing: geo.safeAreaInsets.trailing, safeBottom: geo.safeAreaInsets.bottom,
                safeTop: geo.safeAreaInsets.top, safeLeading: geo.safeAreaInsets.leading
            )
            return mode == .arcade || mode == .pulpRescue ? split?.forStage(leftHanded: leftHanded) : split
        }
        #endif
        return nil
    }

    /// The 3D scene with the overlay for the current mode. `viewport` pads the scene down to its part
    /// of the screen (left of the brush overview on a wide screen; the first page on the Duo). Only its
    /// frame changes, so the 3D view is never rebuilt.
    @ViewBuilder
    private func modes(viewport: EdgeInsets, split: DuoSplit?) -> some View {
        ZStack {
            // Full-screen 120Hz Native Metal SceneKit 3D Viewport
            sceneViewport
                .overlay {
                    if coordinator.mode == .hub, let count = coordinator.brushResult?.rinseStars, count > 0 {
                        RinseConstellation(count: count, reducedMotion: coordinator.reducedMotion)
                    }
                }
                .padding(viewport)
                .ignoresSafeArea()

            overlays(trailingInset: viewport.trailing, split: split)
                // Rebuild every screen when the language changes, so all text is translated again
                // (the overlays only: the 3D view stays as it is).
                .id(coordinator.coachLanguage)
                .environment(\.arcadeInputFocus, arcadeKeyboardFocus)
                .overlay(alignment: .top) {
                    if coordinator.erasePending {
                        Button {
                            coordinator.retryPendingErase()
                        } label: {
                            Text(L10n.t("Could not confirm erase. Some data may remain."))
                                .font(.footnote.weight(.semibold))
                                .foregroundStyle(MLTheme.textPrimary)
                                .padding(.horizontal, 16)
                                .frame(minHeight: 44)
                                .background(.ultraThinMaterial, in: Capsule())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(L10n.t("Could not confirm erase. Some data may remain."))
                        .accessibilityHint(L10n.t("🔄 Erase Save"))
                        .padding(.top, 12)
                    }
                }
        }
        #if os(macOS)
        .overlay {
            if arcadeKeyboardFocus.playfieldFocused {
                RoundedRectangle(cornerRadius: 12)
                    .strokeBorder(MLTheme.cyanAccent, lineWidth: 3)
                    .padding(4)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
        }
        #endif
        .allowsHitTesting(!coordinator.healthPermissionInFlight)
        .accessibilityHidden(coordinator.healthPermissionInFlight)
        .preferredColorScheme(.dark)
        .coachTypesetting(coordinator.coachLanguage)
        .sheet(item: $coordinator.activeSheet, onDismiss: { coordinator.healthAskMayShow() }) { sheet in
            sheetContent(sheet)
                .coachTypesetting(coordinator.coachLanguage)
                .presentationDetents(Self.sheetDetents(sheet))
                .presentationDragIndicator(.visible)
                .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { reportPanel($0) }
        }
        .onChange(of: coordinator.activeSheet == nil) { _, closed in
            if closed { coordinator.sceneController.homeSky.withLock { $0.panelTop = nil } }
        }
        // "Save brushes to Apple Health?": a plain Yes / Not Now; Yes brings up Apple's Health sheet.
        // On the iPhone Duo the same question is a card on the page that asked (`HealthAskCard`):
        // the system's alert would sit on whichever page iOS picks.
        .alert(
            L10n.t("Save brushes to Apple Health?"),
            isPresented: Binding(
                get: { coordinator.healthPrompt != nil && split == nil },
                // Only the buttons answer (`answerHealthPrompt`): a Duo folding or unfolding hides
                // the alert to show the card (or back) and must not drop the question.
                set: { _ in }
            ),
            presenting: coordinator.healthPrompt
        ) { prompt in
            switch prompt {
            case .ask:
                Button(L10n.t("Yes, Save to Health")) { coordinator.answerHealthPrompt(true) }
                Button(L10n.t("Not Now"), role: .cancel) { coordinator.answerHealthPrompt(false) }
            case .denied:
                Button(L10n.t("Done"), role: .cancel) { coordinator.answerHealthPrompt(false) }
            }
        } message: { prompt in
            Text(L10n.t(prompt == .ask
                ? "MouthLife can save each brush to Apple Health as Toothbrushing. It only adds brushes and never reads anything from Health."
                : "Health access is off. Turn it on in Settings → Privacy & Security → Health → MouthLife."))
        }
        // Follow the system's Reduce Motion: on at launch if it is on, and live when it changes.
        // Neither is stored, and the system switching off leaves a "Less Camera Motion" chosen in
        // Settings on (the coordinator keeps that choice apart).
        .onChange(of: systemReduceMotion, initial: true) { _, reduce in coordinator.systemReduceMotionChanged(reduce) }
    }

    private var sceneViewport: MouthLife3DViewport {
        var viewport = MouthLife3DViewport(
            controller: coordinator.sceneController,
            paused: coordinator.finale != nil,
            quality: coordinator.pictureQuality,
            // The score: a slow turn round the city behind the card. At full speed an iPhone 16 Pro, warm from
            // the dive, went on to "serious" heat there (29 December 2026).
            framesPerSecond: coordinator.mode == .report ? 60 : 120
        )
        #if os(macOS)
        viewport.keyboardFocus = arcadeKeyboardFocus
        // Observe modal and completion changes even before the viewport receives another key.
        viewport.keyboardLabel = liveKeyboardStage != nil ? L10n.t("Playfield") : nil
        #else
        viewport.inputFocus = arcadeKeyboardFocus
        viewport.keyboardLive = liveKeyboardStage != nil
        #endif
        viewport.keyboardStage = mountedKeyboardStage
        viewport.liveKeyboardStage = { liveKeyboardStage }
        viewport.gamepadStage = liveGamepadStage
        viewport.liveGamepadStage = { liveGamepadStage }
        return viewport
    }

    private var mountedKeyboardStage: ObjectIdentifier? {
        guard coordinator.mode == .arcade || coordinator.mode == .pulpRescue,
              let session = coordinator.activeSession else { return nil }
        return ObjectIdentifier(session)
    }

    private var liveKeyboardStage: ObjectIdentifier? {
        guard coordinator.latestSnapshot?.isCompleted == false, coordinator.finale == nil,
              coordinator.activeSheet == nil, !coordinator.isTutorialVisible, !coordinator.isBrushIntroVisible,
              coordinator.healthPrompt == nil, !coordinator.healthPermissionInFlight else { return nil }
        return mountedKeyboardStage
    }

    private var liveGamepadStage: ObjectIdentifier? {
        guard mountedGamepadStage != nil else { return nil }
        return liveKeyboardStage
    }

    private var mountedGamepadStage: ObjectIdentifier? {
        guard coordinator.mode == .arcade, coordinator.activeCartridge.id == "world_1" else { return nil }
        return mountedKeyboardStage
    }

    /// The overlay for the current mode, the finale and How to Play.
    @ViewBuilder
    private func overlays(trailingInset: CGFloat, split: DuoSplit?) -> some View {
        ZStack {
            // Streamlined Liquid-Glass Mode Overlays
            switch coordinator.mode {
            case .cosmicIntro:
                CosmicIntroView(
                    beatIndex: $coordinator.cosmicBeatIndex,
                    hasSeenBefore: coordinator.save.hasSeenCosmicIntro,
                    onComplete: { coordinator.completeCosmicIntro() },
                    onRestoreCode: { coordinator.activeSheet = .restoreCode },
                    mohsIndex: coordinator.cosmicMohsIndex,
                    onSelectMohs: { coordinator.selectCosmicMohs($0) },
                    onFreeArea: { area in coordinator.sceneController.cosmicFreeArea.withLock { $0 = area } }
                )
                .transition(.opacity)

            case .hub:
                CompanionHubView(
                    save: coordinator.save,
                    selectedWorldId: coordinator.selectedWorldId,
                    hubRadioStation: coordinator.hubRadioStation,
                    coachLanguage: coordinator.coachLanguage,
                    tappedCrownSummary: coordinator.tappedCrownSummary,
                    statusToast: coordinator.hubToast,
                    onSelectCity: { wid in coordinator.selectHubCity(wid) },
                    onSelectSanctuary: { coordinator.selectSanctuaryRadio() },
                    onSelectPlanet: { coordinator.selectPlanetRadio() },
                    onClaimIdleIons: { coordinator.claimIdleIons() },
                    onFeedTreat: { coordinator.feedRegionalTreat() },
                    onStartBrushAlong: { coordinator.requestBrushAlong() },
                    onLaunchWorld: { wid in coordinator.diveFromHome(wid) },
                    onLaunchPulpRescue: { coordinator.launchPulpRescue() },
                    onReplayIntro: { coordinator.replayCosmicIntro() },
                    onOpenSheet: { kind in
                        NativeSoundEngine.shared.playUiTap()
                        coordinator.activeSheet = kind
                    },
                    showTutorialOffer: coordinator.showTutorialOffer,
                    onOpenTutorial: { coordinator.openTutorial() },
                    onDismissTutorialOffer: { coordinator.dismissTutorialOffer() },
                    molarFinishes: coordinator.molarFinishes,
                    onTapPrizeMolar: { coordinator.tapPrizeMolar() },
                    split: split,
                    brushResult: coordinator.brushResult,
                    brushResultSerial: coordinator.brushResultSerial,
                    onDismissBrushResult: { coordinator.dismissBrushResult() },
                    onStartFlossing: { coordinator.startFlossFromBrushCard() },
                    reducedMotion: coordinator.reducedMotion,
                    includeRinse: coordinator.includeRinse,
                    storeUpdateVersion: coordinator.storeUpdateVersion,
                    onOpenStoreUpdate: { coordinator.openStoreUpdate() },
                    onDismissStoreUpdate: { coordinator.dismissStoreUpdate() },
                    onSkyTop: { top in
                        coordinator.sceneController.homeSky.withLock { $0.top = top }
                    },
                    onDeckBeside: { left in
                        coordinator.sceneController.homeSky.withLock { $0.deckLeft = left }
                    }
                )
                .transition(.opacity)

            case .brushAlong:
                BrushAlongView(
                    elapsedSec: coordinator.pacerElapsedSec,
                    isPaused: coordinator.pacerIsPaused,
                    pacerStage: coordinator.pacerStage,
                    didCompleteFloss: coordinator.pacerCompletedFlossStage,
                    includeRinse: coordinator.includeRinse,
                    fullBrush: coordinator.pacerBrushedFullTime,
                    fullRewardLeftToday: HabitBank.fullRewardLeft(in: coordinator.save.dailySlotsByDate, stageEndedAt: coordinator.pacerStartCardEndedAt),
                    reducedMotion: coordinator.reducedMotion,
                    flossToolStyle: coordinator.flossToolStyle,
                    mouthwashDurationStyle: coordinator.mouthwashDurationStyle,
                    mouthwashGyro: coordinator.mouthwashGyro,
                    voiceCoachEnabled: coordinator.voiceCoachEnabled,
                    coachLanguage: coordinator.coachLanguage,
                    stationLabel: coordinator.currentRadioStationLabel,
                    onCycleStation: { coordinator.cycleRadioStation() },
                    onToggleVoiceCoach: { coordinator.toggleVoiceCoach() },
                    onSelectLanguage: { lang in coordinator.setCoachLanguage(lang) },
                    onTogglePause: { coordinator.togglePacerPause() },
                    onSelectFlossToolStyle: { style in coordinator.setFlossToolStyle(style) },
                    onSelectMouthwashDuration: { style in coordinator.setMouthwashDurationStyle(style) },
                    onEnterMouthwashBonusNow: { didFloss in coordinator.enterMouthwashBonusNow(completedFloss: didFloss) },
                    onCompleteSession: { withFloss, withRinse in
                        coordinator.completeBrushAlongSession(
                            withFlossBonus: withFloss,
                            withMouthwashBonus: withRinse
                        )
                    },
                    onCancelToHub: { coordinator.returnToHub() },
                    awaitingStage: coordinator.pacerAwaitingStage,
                    onStartAwaitingStage: { coordinator.startAwaitingStage() },
                    onSkipFloss: { coordinator.skipFloss() },
                    showsHealthHeart: coordinator.showsHealthHeart,
                    onOpenHealth: { coordinator.openHealthCard() },
                    onSkipToFloss: { coordinator.skipToFlossNow() },
                    duoPose: split?.axis
                )
                .modifier(PagePlacement(rect: split?.firstRect, trailingInset: trailingInset))
                .transition(.asymmetric(insertion: .opacity, removal: .identity))

            case .arcade, .pulpRescue:
                if let snap = coordinator.latestSnapshot, coordinator.finale == nil {
                    let gamepadPauseStage = mountedGamepadStage
                    ArcadeHudView(
                        cartridge: coordinator.activeCartridge,
                        snapshot: snap,
                        toastMessage: coordinator.arcadeToast,
                        toastIsIntro: coordinator.arcadeToastIsIntro,
                        coach: coordinator.coach,
                        onFireFlossSmart: { coordinator.sceneController.requestSmartFloss() },
                        onFireFlossDirection: { dir in coordinator.sceneController.requestDirectionalFloss(dir: dir) },
                        onFireRinse: { coordinator.sceneController.requestIonRinse() },
                        onFireDisclose: { coordinator.sceneController.requestDiscloseScan() },
                        onVirtualStickMove: { mx, mz, held in
                            coordinator.sceneController.setVirtualStick(moveX: mx, moveZ: mz, held: held)
                        },
                        onExitToHub: { coordinator.returnToHub() },
                        onPauseChanged: { paused in coordinator.setArcadePaused(paused) },
                        split: split,
                        onLayoutChanged: { coordinator.sceneController.resetStageInput() },
                        gamepadPauseStage: gamepadPauseStage,
                        controlsOverlayRequest: coordinator.controlsOverlayRequest,
                        onConsumeControlsOverlayRequest: { coordinator.consumeControlsOverlayRequest() },
                        autoScrubOn: coordinator.scrubWhileMoving,
                        padAutoScrubOn: coordinator.padScrubWhileMoving,
                        scrubToggleOn: coordinator.scrubToggleOn,
                        legend: coordinator.stageLegend,
                        keysInUse: coordinator.stageKeysInUse,
                        onSetAutoScrub: { on in coordinator.setScrubWhileMoving(on) },
                        leftShiftOn: coordinator.scrubWithLeftShift,
                        onSetLeftShift: { on in coordinator.setScrubWithLeftShift(on) },
                        reduceMotion: coordinator.reducedMotion,
                        onTutorialDemoSound: { pageId in coordinator.playTutorialDemoSound(pageId) },
                        onInputConnected: { kind, controlsOpen in coordinator.showConnectionToast(kind, controlsOpen: controlsOpen) }
                    )
                    .transition(.opacity)
                }

            case .report:
                if let breakdown = coordinator.lastBreakdown {
                    MissionReportView(
                        mode: coordinator.lastReportMode,
                        cartridge: coordinator.activeCartridge,
                        won: coordinator.lastReportWon,
                        breakdown: breakdown,
                        unlockedHistoryNoteId: coordinator.lastUnlockedNoteId,
                        newlyUnlockedUpgradeIds: coordinator.lastUnlockedUpgradeIds,
                        nextWorldId: coordinator.cityAfterReport,
                        journeyClears: Set(WorldRegistry.bonusWorldIds.filter { coordinator.save.worlds[$0]?.completed == true }),
                        brushLabel: L10n.t(BrushCoachCopy.hubStartBrushLabel(for: coordinator.coachLanguage, rinse: coordinator.includeRinse)),
                        onBrush: { coordinator.brushFromReport() },
                        onPlayNextWorld: { nextId in coordinator.launchArcadeWorld(nextId) },
                        onReplay: {
                            if coordinator.lastReportMode == .pulpRescue {
                                coordinator.launchPulpRescue()
                            } else {
                                coordinator.launchArcadeWorld(coordinator.activeCartridge.id)
                            }
                        },
                        onReturnToHub: { coordinator.returnToHub() }
                    )
                    .transition(coordinator.reducedMotion ? .opacity : .move(edge: .bottom).combined(with: .opacity))
                }
            }

            // A cleaned city's finale (and the ending) plays over everything, then hands over to the score.
            if let request = coordinator.finale {
                CityFinaleView(request: request, onDone: { coordinator.finishFinale() })
                    .id(request.id)
                    .transition(.opacity)
                    .zIndex(20)
            }

            // The How to Play guide floats over the Home screen.
            if coordinator.isTutorialVisible {
                TutorialView(
                    startPage: coordinator.tutorialStartPage,
                    scheme: TutorialView.inUseScheme(lastGameplayInput: coordinator.lastGameplayInput),
                    reduceMotion: coordinator.reducedMotion,
                    onDemoSound: { pageId in coordinator.playTutorialDemoSound(pageId) },
                    onPageTurn: { NativeSoundEngine.shared.playUiTap() },
                    onClose: { coordinator.closeTutorial() },
                    onSeeAllControls: coordinator.tutorialStartsDive ? nil : { coordinator.openControlsFromTutorial() },
                    cardRect: split?.firstRect
                )
                .transition(.opacity)
                .zIndex(10)
            }

            // The one-time "Time Your Real Brush" card before a device's first 2-Min Brush (on the
            // Duo, on Home's deck page, where 2-Min Brush was tapped, never across the fold).
            if coordinator.isBrushIntroVisible {
                BrushIntroCard(
                    cardRect: split?.panelRect,
                    includeRinse: coordinator.includeRinse,
                    onStart: {
                        NativeSoundEngine.shared.playUiTap()
                        coordinator.confirmBrushIntro()
                    },
                    onBack: {
                        NativeSoundEngine.shared.playUiTap()
                        coordinator.dismissBrushIntro()
                    }
                )
                .transition(.opacity)
                .zIndex(11)
            }

            // iPhone Duo: the Health question on the page that asked: Home's deck page (2-Min Brush)
            // or the brush's own page (its heart, the floss Start card).
            if split != nil, let prompt = coordinator.healthPrompt {
                HealthAskCard(
                    prompt: prompt,
                    cardRect: coordinator.mode == .brushAlong ? split?.sceneRect : split?.panelRect,
                    // Open flat, iOS puts Apple's Health sheet on the left page: from Home's deck
                    // page on the right, the card says where to look after a yes.
                    appleSheetOnOtherPage: coordinator.mode != .brushAlong && split?.axis == .sideBySide,
                    onAnswer: { coordinator.answerHealthPrompt($0) }
                )
                .transition(.opacity)
                .zIndex(12)
            }
        }
    }

    /// Home's Earth moves up into the sky that a panel leaves over it.
    private func reportPanel(_ frame: CGRect) {
        #if os(iOS)
        // one on its way out reports nothing more
        guard coordinator.activeSheet != nil,
              let screen = UIApplication.shared.connectedScenes.compactMap({ ($0 as? UIWindowScene)?.keyWindow?.bounds }).first,
              screen.height > 1 else { return }
        coordinator.sceneController.homeSky.withLock { $0.panelTop = frame.minY / screen.height }
        #endif
    }

    /// Half or full height, except Controls: its "Play the tutorial again" draws the tall tutorial
    /// card in place, which would clip in a half-height sheet.
    private static func sheetDetents(_ sheet: HubSheetKind) -> Set<PresentationDetent> {
        sheet == .controls ? [.large] : [.medium, .large]
    }

    @ViewBuilder
    private func sheetContent(_ sheet: HubSheetKind) -> some View {
                switch sheet {
                case .dentalChart:
                    DentalChartSheet(
                        initialUniversal: coordinator.tappedCrownSummary?.upperTooth.universal ?? 8,
                        onHighlightCompanionCrown: { idx in
                            coordinator.sceneController.highlightedCrownIndex = idx
                        },
                        onPlayChimeForCrown: { idx in
                            NativeSoundEngine.shared.playCrownRub(
                                crownIndex: idx,
                                smoothnessIndex: coordinator.save.companion.smoothnessIndex
                            )
                        }
                    )
                case .upgradeLab:
                    UpgradeLabSheet(
                        fluorideIons: coordinator.save.fluorideIons,
                        totalBrushStamps: coordinator.save.totalBrushStamps,
                        unlockedUpgrades: Set(coordinator.save.unlockedUpgrades),
                        equippedUpgrades: coordinator.save.equippedUpgrades,
                        onPurchase: { id in coordinator.purchaseUpgrade(id) },
                        onEquipToggle: { slot, id in coordinator.setEquipped(slot: slot, upgradeId: id) }
                    )
                case .historyAlmanac:
                    HistoryAlmanacSheet(unlockedNoteIds: Set(coordinator.save.unlockedHistoryNotes))
                case .syncSave:
                    SyncSaveSheet(
                        exportedCode: SaveSystem.encodeSaveToSyncCode(coordinator.save),
                        onImportCode: { code in coordinator.importSyncCode(code) }
                    )
                case .restoreCode:
                    SyncRestoreSheet(onImportCode: { code in coordinator.restoreFromPrologue(code) })
                case .charity:
                    CharitySheet()
                case .controls:
                    ControlsScreen(
                        placement: .sheet,
                        scrubAuto: Binding(get: { coordinator.scrubWhileMoving }, set: { coordinator.setScrubWhileMoving($0) }),
                        leftShift: Binding(get: { coordinator.scrubWithLeftShift }, set: { coordinator.setScrubWithLeftShift($0) }),
                        startInput: coordinator.lastGameplayInput,
                        reduceMotion: coordinator.reducedMotion,
                        onDemoSound: { pageId in coordinator.playTutorialDemoSound(pageId) }
                    )
                case .settings:
                    ProfileAndSettingsSheet(
                        profile: coordinator.save.playerProfile,
                        isMuted: NativeSoundEngine.shared.isMuted,
                        musicVolume: NativeSoundEngine.shared.musicVolume,
                        sfxVolume: NativeSoundEngine.shared.sfxVolume,
                        voiceCoachEnabled: coordinator.voiceCoachEnabled,
                        coachLanguage: coordinator.coachLanguage,
                        reducedMotion: coordinator.prefersReducedMotion,
                        scrubWhileMoving: coordinator.scrubWhileMoving,
                        scrubWithLeftShift: coordinator.scrubWithLeftShift,
                        includeRinse: coordinator.includeRinse,
                        brushWeek: coordinator.brushWeek,
                        remindersOn: coordinator.remindersOn,
                        reminderMorning: coordinator.reminderMorning,
                        reminderEvening: coordinator.reminderEvening,
                        healthAvailable: HealthBrushLog.isAvailable,
                        healthLogOn: coordinator.healthLogOn,
                        lastGameplayInput: coordinator.lastGameplayInput,
                        onSaveProfile: { name, tone, city in
                            coordinator.updateProfile(name: name, skinTone: tone, homeCity: city)
                        },
                        onChangeAudio: { muted, music, sfx in
                            coordinator.updateAudio(muted: muted, music: music, sfx: sfx)
                        },
                        onChangeVoiceCoach: { enabled in coordinator.setVoiceCoachEnabled(enabled) },
                        onChangeLanguage: { lang in coordinator.setCoachLanguage(lang) },
                        onChangeReducedMotion: { red in coordinator.setReducedMotion(red) },
                        onChangeScrubWhileMoving: { on in coordinator.setScrubWhileMoving(on) },
                        onChangeScrubWithLeftShift: { on in coordinator.setScrubWithLeftShift(on) },
                        onTutorialDemoSound: { pageId in coordinator.playTutorialDemoSound(pageId) },
                        onChangeIncludeRinse: { on in coordinator.setIncludeRinse(on) },
                        onSetReminders: { on, done in coordinator.setReminders(on, done: done) },
                        onSetReminderTimes: { morning, evening in coordinator.setReminderTimes(morning: morning, evening: evening) },
                        onSetHealthLog: { on, done in coordinator.setHealthLog(on, done: done) },
                        onReplayCosmicIntro: { coordinator.replayCosmicIntro() },
                        onEraseSave: { coordinator.eraseSave() }
                    )
                }
    }
}

/// Puts a full-screen overlay on its page: the Duo's first page, or left of the brush overview.
private struct PagePlacement: ViewModifier {
    let rect: CGRect?
    let trailingInset: CGFloat

    func body(content: Content) -> some View {
        if let rect {
            content.placed(in: rect)
        } else {
            content.padding(.trailing, trailingInset)
        }
    }
}

extension View {
    /// Places this view in `rect` of the root view's space (one half of a two-page layout on the
    /// Duo); touches follow it.
    func placed(in rect: CGRect) -> some View {
        frame(width: rect.width, height: rect.height)
            .position(x: rect.midX, y: rect.midY)
    }

    /// `placed(in:)` on the Duo, unchanged elsewhere.
    @ViewBuilder
    func placed(inOptional rect: CGRect?) -> some View {
        if let rect {
            placed(in: rect)
        } else {
            self
        }
    }
}

/// iPhone Duo: "Save brushes to Apple Health?" as a card on the page that asked, with the same
/// words and buttons as the alert every other device shows (Yes brings up Apple's Health sheet).
struct HealthAskCard: View {
    let prompt: AppCoordinator.HealthPrompt
    let cardRect: CGRect?
    /// Apple's Health sheet will open on the other page (Home, open flat): say so under the buttons.
    var appleSheetOnOtherPage: Bool = false
    let onAnswer: (Bool) -> Void

    var body: some View {
        ZStack {
            Color.black.opacity(0.55).ignoresSafeArea()
            VStack(spacing: 12) {
                Text(L10n.t("Save brushes to Apple Health?"))
                    .font(.system(size: 20, weight: .heavy, design: .rounded))
                    .foregroundStyle(MLTheme.textPrimary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                Text(L10n.t(prompt == .ask
                    ? "MouthLife can save each brush to Apple Health as Toothbrushing. It only adds brushes and never reads anything from Health."
                    : "Health access is off. Turn it on in Settings → Privacy & Security → Health → MouthLife."))
                    .font(.system(size: 15, weight: .medium, design: .rounded))
                    .foregroundStyle(MLTheme.textSecondary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                VStack(spacing: 8) {
                    if prompt == .ask {
                        Button(L10n.t("Yes, Save to Health")) { onAnswer(true) }
                            .buttonStyle(MLPrimaryButtonStyle(accent: MLTheme.cyanAccent))
                        Button(L10n.t("Not Now")) { onAnswer(false) }
                            .buttonStyle(.bordered)
                        if appleSheetOnOtherPage {
                            // an open iPhone Duo with an arrow curling back to its left page (the
                            // symbol is iOS 27.1's, which every iPhone Duo runs)
                            Label {
                                Text(L10n.t("Apple Health opens on the left page."))
                            } icon: {
                                HStack(spacing: 2) {
                                    Image(systemName: "arrow.uturn.left")
                                        .font(.system(size: 12, weight: .bold))
                                    Image(systemName: "apps.iphone.duo.open.landscape")
                                        .font(.system(size: 20, weight: .regular))
                                }
                                .foregroundStyle(MLTheme.cyanAccent)
                            }
                            .font(.system(size: 13, weight: .semibold, design: .rounded))
                            .foregroundStyle(MLTheme.textSecondary)
                            .padding(.top, 4)
                        }
                    } else {
                        Button(L10n.t("Done")) { onAnswer(false) }
                            .buttonStyle(MLPrimaryButtonStyle(accent: MLTheme.cyanAccent))
                    }
                }
                .padding(.top, 4)
            }
            .padding(20)
            .frame(maxWidth: 400)
            .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(MLTheme.cardElevated))
            .padding(.horizontal, 20)
            .placed(inOptional: cardRect)
        }
        .accessibilityElement(children: .contain)
        .accessibilityAddTraits(.isModal)
    }
}

/// The one-time card before a device's first 2-Min Brush: it says plainly that the timer is for
/// brushing your real teeth, and pictures the tools the ritual will use. Web twin:
/// `src/ui/brushIntroCard.ts` (same words, so both editions share one translation).
struct BrushIntroCard: View {
    /// The iPhone Duo page the card sits on (nil: the middle of the screen); the dimming covers both.
    var cardRect: CGRect? = nil
    let includeRinse: Bool
    let onStart: () -> Void
    let onBack: () -> Void
    @State private var started = false

    var body: some View {
        ZStack {
            Color.black.opacity(0.55).ignoresSafeArea()
            VStack(spacing: 12) {
                Text(L10n.t("Time Your Real Brush"))
                    .font(.system(size: 22, weight: .heavy, design: .rounded))
                    .foregroundStyle(MLTheme.textPrimary)
                    .multilineTextAlignment(.center)
                // The rinse is named only when its step is on.
                Text(L10n.t(includeRinse
                    ? "Brush your real teeth at the sink for 2 minutes. Follow the glow, then floss and rinse."
                    : "Brush your real teeth at the sink for 2 minutes. Follow the glow, then floss."))
                    .font(.system(size: 15, weight: .medium, design: .rounded))
                    .foregroundStyle(MLTheme.textSecondary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                Text(L10n.t("Any toothbrush works, electric too."))
                    .font(.system(size: 14, weight: .semibold, design: .rounded))
                    .foregroundStyle(MLTheme.mintClean)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 10) {
                    tool(image: "brush-1", label: "Toothbrush")
                    tool(image: "floss-1", label: "Floss pick")
                    if includeRinse { tool(symbol: "drop.fill", label: "Rinse") }
                }
                HStack(spacing: 10) {
                    Button(L10n.t("Back"), action: onBack)
                        .buttonStyle(.bordered)
                    Button(L10n.t("Start 2-Min Brush")) {
                        guard !started else { return } // one ritual per card, however fast the taps
                        started = true
                        onStart()
                    }
                    .buttonStyle(MLPrimaryButtonStyle(accent: MLTheme.cyanAccent))
                    .disabled(started)
                }
                .padding(.top, 4)
            }
            .padding(20)
            .frame(maxWidth: 420)
            .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(MLTheme.cardElevated))
            .padding(.horizontal, 20)
            .placed(inOptional: cardRect)
        }
        .accessibilityElement(children: .contain)
        .accessibilityAddTraits(.isModal)
    }

    private func tool(image: String? = nil, symbol: String? = nil, label: String) -> some View {
        VStack(spacing: 4) {
            Group {
                if let image, let picture = TutorialGuideImages.image(named: image) {
                    picture.resizable().scaledToFill()
                } else {
                    Image(systemName: symbol ?? "star.fill")
                        .font(.system(size: 28))
                        .foregroundStyle(MLTheme.cyanAccent)
                }
            }
            .frame(width: 86, height: 64)
            .background(MLTheme.cyanAccent.opacity(0.12))
            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            Text(L10n.t(label))
                .font(.system(size: 12, weight: .semibold, design: .rounded))
                .foregroundStyle(MLTheme.textPrimary)
        }
        .accessibilityElement(children: .combine)
    }
}

extension View {
    /// Han glyphs follow the chosen Chinese (Simplified, Taiwan or Hong Kong forms), not the device's
    /// own language: the app picks its language itself, so the system font cannot tell otherwise.
    func coachTypesetting(_ lang: CoachLanguage) -> some View {
        let id = lang.typesettingLanguageIdentifier
        return typesettingLanguage(Locale.Language(identifier: id ?? "en"), isEnabled: id != nil)
    }
}

/// A timed rinse ends immediately on Home. Its constellation sits on the scene, under every
/// control and sheet. Tapping the card or leaving Home removes the ornament with the card.
private struct RinseConstellation: View {
    let count: Int
    let reducedMotion: Bool
    @State private var shown = false

    var body: some View {
        Canvas { context, size in
            let center = CGPoint(x: size.width * 0.5, y: size.height * 0.33)
            let span = min(136, min(size.width, size.height) * 0.24)
            let glow = Gradient(colors: [
                Color(red: 1, green: 0.66, blue: 0.25).opacity(0.82),
                Color(red: 0.30, green: 0.04, blue: 0.56).opacity(0.52), .clear
            ])
            context.fill(Path(ellipseIn: CGRect(x: center.x - span, y: center.y - span, width: 2 * span, height: 2 * span)),
                         with: .radialGradient(glow, center: center, startRadius: 0, endRadius: span))
            func spark(at p: CGPoint, radius: CGFloat, gold: Bool) {
                // a five-point star is fuller than the old shape, so it is drawn smaller: the same light
                let radius = radius * 0.75
                let shape = FiveStarShape.path(center: p, radius: radius)
                let tint = gold ? Color(red: 1, green: 0.66, blue: 0.20) : Color(red: 0.52, green: 0.88, blue: 1)
                let gradient = Gradient(colors: [.white, tint, tint.opacity(0.25)])
                context.fill(shape, with: .radialGradient(gradient, center: p, startRadius: 0, endRadius: radius))
            }
            spark(at: center, radius: span * 0.56, gold: true)
            for i in 0..<count {
                let a = CGFloat(i) * 2 * .pi / CGFloat(count)
                let point = CGPoint(x: center.x + span * 0.64 * cos(a), y: center.y + span * 0.64 * sin(a))
                spark(at: point, radius: span * 0.13, gold: i.isMultiple(of: 2))
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
        .scaleEffect(shown || reducedMotion ? 1 : 0.8)
        .opacity(shown ? 1 : 0)
        .onAppear { withAnimation(reducedMotion ? nil : .easeOut(duration: 0.65)) { shown = true } }
    }
}
