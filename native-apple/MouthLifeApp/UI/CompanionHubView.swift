import SwiftUI
import MouthLifeCore

public enum HubSheetKind: String, Identifiable {
    case dentalChart
    case upgradeLab
    case historyAlmanac
    case syncSave
    /// The Prologue's "Have a Sync Code?" for a returning player on a new device.
    case restoreCode
    case charity
    case settings
    /// The Controls screen from Home (2.2g-d; a sheet, J5).
    case controls

    public var id: String { rawValue }
}

public struct CompanionHubView: View {
    public let save: MouthLifeSaveV2
    public let selectedWorldId: String
    public let hubRadioStation: RadioStation
    public let coachLanguage: CoachLanguage
    public let tappedCrownSummary: CompanionCrownSummary?
    public let statusToast: String?

    public let onSelectCity: (String) -> Void
    public let onSelectSanctuary: () -> Void
    public let onSelectPlanet: () -> Void
    public let onClaimIdleIons: () -> Void
    public let onFeedTreat: () -> Void
    public let onStartBrushAlong: () -> Void
    public let onLaunchWorld: (String) -> Void
    public let onLaunchPulpRescue: () -> Void
    public let onReplayIntro: () -> Void
    public let onOpenSheet: (HubSheetKind) -> Void
    /// True on the first few launches, while the How to Play offer is up.
    public let showTutorialOffer: Bool
    public let onOpenTutorial: () -> Void
    public let onDismissTutorialOffer: () -> Void
    /// Each campaign city's piece of the Starlight Sparkle.
    public let molarFinishes: [MolarFinish]
    public let onTapPrizeMolar: () -> Void
    /// The iPhone Duo's two pages (nil on every other screen): the companion and the sky on the first,
    /// the control deck on the second, so a city or a treat picked on one page shows on the other.
    public let split: DuoSplit?
    /// A finished brush's card (nil when none is up) and its count, so a new one replaces it.
    public let brushResult: BrushResultCard?
    public let brushResultSerial: Int
    public let onDismissBrushResult: () -> Void
    /// "Start Flossing" on a good try's card (`BrushResultCard.offersFloss`): the only way into a
    /// floss on its own.
    public let onStartFlossing: () -> Void
    /// Reduce Motion: the brush card only fades, it does not rise.
    public let reducedMotion: Bool
    /// The brush button names the rinse when its step is enabled.
    public let includeRinse: Bool
    /// Mac only: a newer version the App Store offers (`StoreUpdateChecker`), or nil.
    public let storeUpdateVersion: String?
    /// Opens the App Store page (after the grown-up question, which the note asks).
    public let onOpenStoreUpdate: () -> Void
    /// Waves this version away for good.
    public let onDismissStoreUpdate: () -> Void

    /// Where the Earth's sky begins, in shares of the screen's height: under the top row and the hint. Nil on a Duo's page.
    public let onSkyTop: (Double?) -> Void
    /// Where the panel's left edge stands when it is beside the mouth, as a share of the screen's width; nil when it is not.
    public let onDeckBeside: (Double?) -> Void
    #if os(iOS)
    @Environment(\.verticalSizeClass) private var verticalSizeClass
    #endif
    @State private var sideDeckFrame: CGRect = .zero

    /// A phone held sideways: the panel stands in the right half. Under the mouth it would cover it.
    private var deckBeside: Bool {
        #if os(iOS)
        return split == nil && verticalSizeClass == .compact
        #else
        return false
        #endif
    }

    @State private var showHint = true
    @State private var topRowFrame = CGRect.zero
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    public init(
        save: MouthLifeSaveV2,
        selectedWorldId: String,
        hubRadioStation: RadioStation,
        coachLanguage: CoachLanguage = .english,
        tappedCrownSummary: CompanionCrownSummary?,
        statusToast: String?,
        onSelectCity: @escaping (String) -> Void,
        onSelectSanctuary: @escaping () -> Void,
        onSelectPlanet: @escaping () -> Void,
        onClaimIdleIons: @escaping () -> Void,
        onFeedTreat: @escaping () -> Void,
        onStartBrushAlong: @escaping () -> Void,
        onLaunchWorld: @escaping (String) -> Void,
        onLaunchPulpRescue: @escaping () -> Void,
        onReplayIntro: @escaping () -> Void,
        onOpenSheet: @escaping (HubSheetKind) -> Void,
        showTutorialOffer: Bool = false,
        onOpenTutorial: @escaping () -> Void = {},
        onDismissTutorialOffer: @escaping () -> Void = {},
        molarFinishes: [MolarFinish] = [],
        onTapPrizeMolar: @escaping () -> Void = {},
        split: DuoSplit? = nil,
        brushResult: BrushResultCard? = nil,
        brushResultSerial: Int = 0,
        onDismissBrushResult: @escaping () -> Void = {},
        onStartFlossing: @escaping () -> Void = {},
        reducedMotion: Bool = false,
        includeRinse: Bool = true,
        storeUpdateVersion: String? = nil,
        onOpenStoreUpdate: @escaping () -> Void = {},
        onDismissStoreUpdate: @escaping () -> Void = {},
        onSkyTop: @escaping (Double?) -> Void = { _ in },
        onDeckBeside: @escaping (Double?) -> Void = { _ in }
    ) {
        self.onSkyTop = onSkyTop
        self.onDeckBeside = onDeckBeside
        self.split = split
        self.brushResult = brushResult
        self.brushResultSerial = brushResultSerial
        self.onDismissBrushResult = onDismissBrushResult
        self.onStartFlossing = onStartFlossing
        self.reducedMotion = reducedMotion
        self.includeRinse = includeRinse
        self.storeUpdateVersion = storeUpdateVersion
        self.onOpenStoreUpdate = onOpenStoreUpdate
        self.onDismissStoreUpdate = onDismissStoreUpdate
        self.molarFinishes = molarFinishes
        self.onTapPrizeMolar = onTapPrizeMolar
        self.save = save
        self.selectedWorldId = selectedWorldId
        self.hubRadioStation = hubRadioStation
        self.coachLanguage = coachLanguage
        self.tappedCrownSummary = tappedCrownSummary
        self.statusToast = statusToast
        self.onSelectCity = onSelectCity
        self.onSelectSanctuary = onSelectSanctuary
        self.onSelectPlanet = onSelectPlanet
        self.onClaimIdleIons = onClaimIdleIons
        self.onFeedTreat = onFeedTreat
        self.onStartBrushAlong = onStartBrushAlong
        self.onLaunchWorld = onLaunchWorld
        self.onLaunchPulpRescue = onLaunchPulpRescue
        self.onReplayIntro = onReplayIntro
        self.onOpenSheet = onOpenSheet
        self.showTutorialOffer = showTutorialOffer
        self.onOpenTutorial = onOpenTutorial
        self.onDismissTutorialOffer = onDismissTutorialOffer
    }

    public var body: some View {
        let comp = save.companion
        let isBasking = comp.smoothnessIndex >= GameConfig.smoothBaskThreshold
        let needsPulpRescue = comp.pulpIntegrity <= 0.01

        ZStack {
            if let split {
                duoLayout(split, comp: comp, isBasking: isBasking, needsPulpRescue: needsPulpRescue)
            } else {
                VStack(spacing: 8) {
                    topRow(isBasking: isBasking)
                        .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { topRowFrame = $0 }
                    if deckBeside {
                        besideLayout(comp: comp, needsPulpRescue: needsPulpRescue)
                    } else {
                        hubBelowTopRow(comp: comp, isBasking: isBasking, needsPulpRescue: needsPulpRescue)
                    }
                }
            }
        }
        .background {
            // The 3D scene fills the whole screen behind this view, past the safe areas.
            GeometryReader { geo in
                Color.clear
                    .onChange(of: SkyEdges(screen: geo.frame(in: .global), topRow: topRowFrame, onDuo: split != nil), initial: true) { _, now in
                        reportSkyTop(now)
                    }
                    .onChange(of: [geo.frame(in: .global), deckBeside ? sideDeckFrame : .zero], initial: true) { _, now in
                        onDeckBeside(now[0].width > 1 && now[1].width > 1 ? (now[1].minX - now[0].minX) / now[0].width : nil)
                    }
            }
            .ignoresSafeArea()
        }
        .task {
            // The how-to line is a first-glance hint, not a fixture: let it go so the sky is clear.
            try? await Task.sleep(nanoseconds: 7_000_000_000)
            withAnimation(.easeOut(duration: 0.6)) { showHint = false }
        }
    }

    /// Room for the hint or a toast is always kept, so the Earth does not move when one comes or goes.
    private func reportSkyTop(_ edges: SkyEdges) {
        guard !edges.onDuo else { return onSkyTop(nil) }
        guard edges.screen.height > 1, edges.topRow.height > 1 else { return }
        onSkyTop((edges.topRow.maxY + 38 - edges.screen.minY) / edges.screen.height)
    }

    private struct SkyEdges: Equatable {
        let screen: CGRect
        let topRow: CGRect
        /// Folding a Duo may leave both frames as they were.
        let onDuo: Bool
    }

    /// The top strip: one row. Wide screens show every shortcut; phones fold them into a menu.
    private func topRow(isBasking: Bool) -> some View {
        let comp = save.companion
        return Group {
                // Top strip: ONE row. Wide screens show every shortcut; phones fold them into a menu
                // so the mouth and the sky get the room instead.
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 7) {
                        statChips(isBasking: isBasking)
                        if comp.unclaimedIdleIons > 0 {
                            Button {
                                onClaimIdleIons()
                            } label: {
                                Label(L10n.t("Claim +\(comp.unclaimedIdleIons) Ions"), systemImage: "star.fill")
                            }
                            .buttonStyle(MLPrimaryButtonStyle(accent: MLTheme.fluorapatiteGold, darkText: true))
                        }
                        Spacer(minLength: 8)
                        ForEach(HubShortcut.allCases) { shortcut in
                            Button {
                                open(shortcut)
                            } label: {
                                Label(L10n.t(shortcut.title), systemImage: shortcut.icon)
                                    .lineLimit(1)
                                    .fixedSize()
                            }
                            .buttonStyle(MLGlassPillButtonStyle(tint: shortcut.tint))
                        }
                    }

                    // Phones: the same row, dropping a chip at a time until it fits, so the row never
                    // grows wider than the screen (which would push the whole Home screen off its edges).
                    compactTopRow(isBasking: isBasking, keep: 3, iconOnlyMenu: false)
                    compactTopRow(isBasking: isBasking, keep: 2, iconOnlyMenu: false)
                    compactTopRow(isBasking: isBasking, keep: 1, iconOnlyMenu: false)
                    compactTopRow(isBasking: isBasking, keep: 1, iconOnlyMenu: true)
                }
                .padding(.horizontal, 14)
                .padding(.top, 6)
                .frame(maxWidth: .infinity)

        }
    }

    /// Sideways: the mouth has the left half, with the tapped crown's card over it; the panel has the right.
    private func besideLayout(comp: CompanionState, needsPulpRescue: Bool) -> some View {
        HStack(spacing: 0) {
            VStack(spacing: 8) {
                callout(crownHere: true)
                Spacer(minLength: 0)
                brushResultLayer
                    .padding(.bottom, 8)
            }
            .frame(maxWidth: .infinity)
            ViewThatFits(in: .vertical) {
                VStack(spacing: 8) {
                    Spacer(minLength: 0)
                    tutorialRow
                    thumbDeck(comp: comp, needsPulpRescue: needsPulpRescue)
                }
                ScrollView(.vertical, showsIndicators: false) {
                    VStack(spacing: 8) {
                        tutorialRow
                        thumbDeck(comp: comp, needsPulpRescue: needsPulpRescue)
                    }
                }
            }
            .frame(maxWidth: .infinity)
            .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { sideDeckFrame = $0 }
        }
    }

    /// The Duo: the companion arch and the sky (with the hint or a toast) fill the first page; the
    /// second page is the control deck: the readouts and Menu at the top, the tapped crown's card
    /// (which opens the Dental Chart), How to Play, and the deck. In Tabletop the deck page lies flat
    /// and scrolls if it has to (large text, Pulp Rescue).
    @ViewBuilder
    private func duoLayout(_ split: DuoSplit, comp: CompanionState, isBasking: Bool, needsPulpRescue: Bool) -> some View {
        VStack(spacing: 8) {
            callout(crownHere: false)
                .padding(.top, 10)
            Spacer(minLength: 0)
            // The brush card sits low on the companion's page, clear of the deck page's buttons.
            brushResultLayer
                .padding(.bottom, 16)
        }
        .placed(in: split.firstRect)
        switch split.axis {
        case .sideBySide:
            VStack(spacing: 10) {
                topRow(isBasking: isBasking)
                if statusToast == nil, let crown = tappedCrownSummary {
                    crownButton(crown)
                }
                Spacer(minLength: 0)
                campaignPanel
                    .padding(.horizontal, 12)
                Spacer(minLength: 0)
                tutorialRow
                thumbDeck(comp: comp, needsPulpRescue: needsPulpRescue)
            }
            .placed(in: split.secondRect)
        case .stacked:
            ScrollView(.vertical, showsIndicators: false) {
                VStack(spacing: 8) {
                    topRow(isBasking: isBasking)
                    if statusToast == nil, let crown = tappedCrownSummary {
                        crownButton(crown)
                    }
                    tutorialRow
                    thumbDeck(comp: comp, needsPulpRescue: needsPulpRescue)
                }
                .padding(.top, 8)
            }
            .scrollBounceBehavior(.basedOnSize)
            .placed(in: split.secondRect)
        }
    }

    @ViewBuilder
    private func compactTopRow(isBasking: Bool, keep: Int, iconOnlyMenu: Bool) -> some View {
        let comp = save.companion
                HStack(spacing: 6) {
                    statChips(isBasking: isBasking, keep: keep)
                    Spacer(minLength: 4)
                    if comp.unclaimedIdleIons > 0 {
                        Button {
                            onClaimIdleIons()
                        } label: {
                            Label("+\(comp.unclaimedIdleIons) F⁻", systemImage: "star.fill")
                                .font(.system(size: 13, weight: .heavy, design: .rounded))
                                .foregroundStyle(MLTheme.deepOcean)
                                .lineLimit(1)
                                .fixedSize()
                                .padding(.horizontal, 10)
                                .padding(.vertical, 7)
                                .background(Capsule().fill(MLTheme.fluorapatiteGold))
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(Text(L10n.t("Claim +\(comp.unclaimedIdleIons) Ions")))
                    }
                    Menu {
                        ForEach(HubShortcut.allCases) { shortcut in
                            Button {
                                open(shortcut)
                            } label: {
                                Label(L10n.t(shortcut.title), systemImage: shortcut.icon)
                            }
                        }
                    } label: {
                        Group {
                            if iconOnlyMenu {
                                Image(systemName: "line.3.horizontal")
                            } else {
                                Label(L10n.t("Menu"), systemImage: "line.3.horizontal")
                            }
                        }
                            .font(.system(.footnote, design: .rounded, weight: .semibold))
                            .foregroundStyle(MLTheme.textPrimary)
                            .lineLimit(1)
                            .fixedSize()
                            .padding(.horizontal, 12)
                            .padding(.vertical, 7)
                            .background(Capsule().fill(MLTheme.cardBg))
                            .overlay(Capsule().strokeBorder(MLTheme.cyanAccent.opacity(0.42), lineWidth: 1))
                    }
                    .menuStyle(.button)
                    .buttonStyle(.plain)
                    .menuIndicator(.hidden)
                    .fixedSize()
                    .accessibilityLabel(Text(L10n.t("Menu")))
                }
    }

    @ViewBuilder
    private func hubBelowTopRow(comp: CompanionState, isBasking: Bool, needsPulpRescue: Bool) -> some View {
        callout(crownHere: true)

        // Wide-open interactive 3D Arch & Orbital Earth space!
        Spacer(minLength: 0)

        tutorialRow
            // The brush card floats just above How to Play and the deck, so it never covers the
            // 2 min Brush and Dive buttons, and takes no room from the layout.
            .overlay(alignment: .top) {
                brushResultLayer
                    .alignmentGuide(.top) { $0[.bottom] + 10 }
            }
        thumbDeck(comp: comp, needsPulpRescue: needsPulpRescue)
    }

    /// A finished brush's card: rises a few points and fades in (Reduce Motion: only fades), stays
    /// `BrushResultCard.holdSec` (the coordinator's timer) or until tapped, then fades out. One that
    /// offers "Start Flossing" stays until tapped or used.
    private var brushResultLayer: some View {
        ZStack {
            if let brushResult {
                BrushResultCardView(
                    card: brushResult,
                    startFlossLabel: L10n.t(BrushCoachCopy.stageStartLabels(lang: coachLanguage).startFloss),
                    onDismiss: onDismissBrushResult,
                    onStartFlossing: onStartFlossing
                )
                    .id(brushResultSerial)
                    .transition(
                        reducedMotion
                            ? .opacity
                            : .asymmetric(insertion: .opacity.combined(with: .offset(y: 10)), removal: .opacity)
                    )
            }
        }
        .padding(.horizontal, 16)
        .animation(.easeOut(duration: 0.35), value: brushResult == nil ? 0 : brushResultSerial)
    }

    /// The Duo deck page's journey so far: the five cities of the campaign, each with its check and
    /// best grade, its place in the campaign, or a lock. A tap picks the city, as in the city row.
    private var campaignPanel: some View {
        let campaign = HostsAndHistory.hostCities.filter { campaignStageNumber(worldId: $0.worldId) != nil }
        return HStack(spacing: 6) {
            ForEach(campaign) { host in
                let unlocked = isWorldUnlocked(host)
                let rec = save.worlds[host.worldId]
                let done = rec?.completed == true
                let selected = selectedWorldId == host.worldId
                Button {
                    onSelectCity(host.worldId)
                } label: {
                    VStack(spacing: 4) {
                        Image(systemName: !unlocked ? "lock.fill" : (done ? "checkmark.seal.fill" : "globe.americas.fill"))
                            .font(.system(size: 20, weight: .bold))
                            .foregroundStyle(!unlocked ? MLTheme.textMuted : (done ? MLTheme.fluorapatiteGold : MLTheme.cyanAccent))
                        Text(L10n.t(shortCityName(host.city)))
                            .font(.system(size: 11, weight: .bold, design: .rounded))
                            .foregroundStyle(unlocked ? MLTheme.textPrimary : MLTheme.textMuted)
                            .lineLimit(1)
                            .minimumScaleFactor(0.65)
                        if let grade = rec?.bestGrade, grade != .none {
                            Text(L10n.t(grade == .fluorapatiteGold ? "★" : grade.rawValue))
                                .font(.system(size: 11, weight: .heavy, design: .rounded))
                                .foregroundStyle(MLTheme.fluorapatiteGold)
                        } else if let stage = campaignStageNumber(worldId: host.worldId) {
                            Text("\(stage)/5")
                                .font(.system(size: 10, weight: .heavy, design: .rounded))
                                .monospacedDigit()
                                .foregroundStyle(MLTheme.textSecondary)
                        }
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
                    .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(selected ? MLTheme.cyanAccent.opacity(0.18) : Color.white.opacity(0.05)))
                    .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(selected ? MLTheme.cyanAccent : Color.clear, lineWidth: 1.5))
                }
                .buttonStyle(.plain)
                .accessibilityElement(children: .combine)
                .accessibilityAddTraits(selected ? .isSelected : [])
            }
        }
    }

    /// The toast, the tapped crown's card (`crownHere`: on the Duo it moves to the deck page) or the
    /// first-glance hint.
    @ViewBuilder
    private func callout(crownHere: Bool) -> some View {
            // Tapped Crown / Toast Floating Callout (Non-blocking!)
            if let statusToast {
                Text(L10n.t(statusToast))
                    .font(.system(.caption, design: .rounded, weight: .bold))
                    .foregroundStyle(MLTheme.textPrimary)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 7)
                    .background(Capsule().fill(MLTheme.cardElevated))
                    .overlay(Capsule().strokeBorder(MLTheme.mintClean.opacity(0.55), lineWidth: 1))
                    .transition(reducedMotion ? .opacity : .opacity.combined(with: .scale))
            } else if crownHere, let crown = tappedCrownSummary {
                crownButton(crown)
            } else if showHint {
                Text(L10n.t("Rub teeth to play notes & polish • Drag sky to turn"))
                    .font(.system(size: 11, weight: .semibold, design: .rounded))
                    .foregroundStyle(MLTheme.textSecondary)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 4)
                    // a solid card, as the toast has: the hint stays readable over bright enamel
                    .background(Capsule().fill(MLTheme.cardElevated))
                    .allowsHitTesting(false)
                    .transition(.opacity)
            }
    }

    /// The tapped crown: its name and numbers; a tap opens the Dental Chart.
    private func crownButton(_ crown: CompanionCrownSummary) -> some View {
            Button {
                onOpenSheet(.dentalChart)
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: "magnifyingglass")
                        .foregroundStyle(MLTheme.cyanAccent)
                    Text(L10n.t("\(L10n.t(crown.toothTypeLabel)) • Upper #\(crown.upperTooth.universal) (FDI \(crown.upperTooth.fdi))"))
                        .font(.system(.caption2, design: .rounded, weight: .bold))
                        .foregroundStyle(MLTheme.textPrimary)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(Capsule().fill(MLTheme.cardBg))
                .overlay(Capsule().strokeBorder(MLTheme.cyanAccent.opacity(0.40), lineWidth: 1))
            }
            .buttonStyle(.plain)
    }

    /// How to Play: an offer on the first few launches, then a ? that always sits here.
    @ViewBuilder
    private var tutorialRow: some View {
            // How to Play: an offer on the first few launches, then a ? that always sits here.
            if showTutorialOffer {
                TutorialOfferCard(onAccept: onOpenTutorial, onDecline: onDismissTutorialOffer)
                    .padding(.horizontal, 12)
                    .transition(.opacity)
            } else {
                HStack(alignment: .bottom, spacing: 10) {
                    #if os(macOS)
                    // The Mac App Store note waits while the offer card or a brush card is up, so
                    // this row never holds two things at once.
                    if let storeUpdateVersion, brushResult == nil {
                        StoreUpdateNotice(version: storeUpdateVersion, onUpdate: onOpenStoreUpdate, onDismiss: onDismissStoreUpdate)
                            .transition(.opacity)
                    }
                    #endif
                    Spacer(minLength: 0)
                    TutorialHelpButton(action: onOpenTutorial)
                }
                .padding(.horizontal, 14)
                .animation(.easeOut(duration: 0.3), value: storeUpdateVersion)
            }
    }

    /// The bottom thumb deck: shields, Pulp Rescue, the radio and city row, the city card with Treat,
    /// the 2-minute Brush and Dive.
    private func thumbDeck(comp: CompanionState, needsPulpRescue: Bool) -> some View {
            // Bottom Thumb Deck: Shield Health + Campaign Selector + Dive / Brush-Along CTAs
            VStack(alignment: .leading, spacing: 8) {
                // Compact 3-Layer Shield Bar Row
                HStack(spacing: 10) {
                    MLShieldBar(label: "Enamel", value: comp.enamelShield, tint: MLTheme.cyanAccent)
                    MLShieldBar(label: "Dentin", value: comp.dentinShield, tint: MLTheme.fluorapatiteGold)
                    MLShieldBar(label: "Pulp", value: comp.pulpIntegrity, tint: MLTheme.coralGum)
                }

                if needsPulpRescue {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(L10n.t("PULP RESCUE SCRAMBLE READY"))
                                .font(.system(.caption, design: .rounded, weight: .heavy))
                                .foregroundStyle(MLTheme.coralGum)
                            Text(L10n.t("90s tooth rescue (+\(GameConfig.pulpRescueWinIons) F⁻ if you win, and you can’t lose the tooth!)"))
                                .font(.system(.caption2, design: .rounded))
                                .foregroundStyle(MLTheme.textSecondary)
                        }
                        Spacer()
                        Button(L10n.t("Launch Rescue")) {
                            onLaunchPulpRescue()
                        }
                        // Dark text: white on coral measured 2.8–4.1:1, below the 4.5:1 text minimum.
                        .buttonStyle(MLPrimaryButtonStyle(accent: MLTheme.coralGum, darkText: true))
                    }
                    .padding(10)
                    .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(MLTheme.coralGum.opacity(0.16)))
                }

                // Live Earth Radio & World Selector Pills
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        let isSanctuaryActive = (hubRadioStation == .sanctuary)
                        Button {
                            onSelectSanctuary()
                        } label: {
                            HStack(spacing: 5) {
                                Image(systemName: isSanctuaryActive ? "waveform" : "moon.fill")
                                    .font(.system(size: 11, weight: .bold))
                                    .foregroundStyle(isSanctuaryActive ? MLTheme.deepOcean : MLTheme.mintClean)
                                Text(L10n.t("Sanctuary"))
                                    .font(.system(.caption, design: .rounded, weight: .bold))
                                    .foregroundStyle(isSanctuaryActive ? MLTheme.deepOcean : MLTheme.textPrimary)
                            }
                            .padding(.horizontal, 11)
                            .padding(.vertical, 7)
                            .background(
                                Capsule().fill(isSanctuaryActive ? MLTheme.mintClean : Color.white.opacity(0.09))
                            )
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(isSanctuaryActive ? .isSelected : [])

                        let isPlanetActive = (hubRadioStation == .planetOfEnamel)
                        Button {
                            onSelectPlanet()
                        } label: {
                            HStack(spacing: 5) {
                                Image(systemName: isPlanetActive ? "waveform" : "star.fill")
                                    .font(.system(size: 11, weight: .bold))
                                    .foregroundStyle(isPlanetActive ? MLTheme.deepOcean : MLTheme.fluorapatiteGold)
                                Text(L10n.t("Planet"))
                                    .font(.system(.caption, design: .rounded, weight: .bold))
                                    .foregroundStyle(isPlanetActive ? MLTheme.deepOcean : MLTheme.textPrimary)
                            }
                            .padding(.horizontal, 11)
                            .padding(.vertical, 7)
                            .background(
                                Capsule().fill(isPlanetActive ? MLTheme.fluorapatiteGold : Color.white.opacity(0.09))
                            )
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(isPlanetActive ? .isSelected : [])

                        ForEach(HostsAndHistory.allCities) { host in
                            let unlocked = isWorldUnlocked(host)
                            let selected = selectedWorldId == host.worldId
                            let isTuning = (hubRadioStation == .city(host.worldId)) && unlocked
                            let rec = save.worlds[host.worldId]
                            let iconName: String = {
                                if !unlocked { return "lock.fill" }
                                if WorldRegistry.bonusWorldIds.contains(host.worldId) { return "sparkles" }
                                if isTuning { return "waveform" }
                                return rec?.completed == true ? "checkmark.circle.fill" : "globe.americas.fill"
                            }()

                            Button {
                                onSelectCity(host.worldId)
                            } label: {
                                HStack(spacing: 6) {
                                    Image(systemName: iconName)
                                        .font(.system(size: 11, weight: .bold))
                                        .foregroundStyle(selected ? MLTheme.deepOcean : (unlocked ? MLTheme.cyanAccent : MLTheme.textMuted))
                                    Text(L10n.t(host.city))
                                        .font(.system(.caption, design: .rounded, weight: .bold))
                                        .foregroundStyle(selected ? MLTheme.deepOcean : (unlocked ? MLTheme.textPrimary : MLTheme.textMuted))
                                    if let grade = rec?.bestGrade, grade != .none {
                                        Text(L10n.t(grade == .fluorapatiteGold ? "★" : grade.rawValue))
                                            .font(.system(size: 10, weight: .heavy, design: .rounded))
                                            .foregroundStyle(selected ? MLTheme.deepOcean : MLTheme.fluorapatiteGold)
                                    }
                                }
                                .padding(.horizontal, 11)
                                .padding(.vertical, 7)
                                .background(
                                    Capsule().fill(
                                        selected ? MLTheme.cyanAccent : Color.white.opacity(unlocked ? 0.09 : 0.04)
                                    )
                                )
                                .overlay(
                                    Capsule().strokeBorder(
                                        isTuning && !selected ? MLTheme.cyanAccent.opacity(0.65) : Color.clear,
                                        lineWidth: 1
                                    )
                                )
                            }
                            .buttonStyle(.plain)
                            .accessibilityAddTraits(selected ? .isSelected : [])
                        }
                    }
                }

                // Selected World Summary + Primary Actions
                let activeHost = HostsAndHistory.host(forWorldId: selectedWorldId) ?? HostsAndHistory.hostCities[0]
                let activeUnlocked = isWorldUnlocked(activeHost)
                let activeCart = WorldRegistry.cartridgeOrDefault(forId: activeHost.worldId)
                // Dive names its city and the city's place in the campaign, from the world it launches
                // (web twin: btn-launch-arcade in CompanionHubOverlay.ts).
                let diveCity = L10n.t(shortCityName(activeHost.city))
                let diveStage = campaignStageNumber(worldId: activeHost.worldId)
                let diveWords = diveStage.map { L10n.t("Dive \($0) of 5") } ?? L10n.t("Dive")

                HStack(alignment: .center, spacing: 10) {
                    VStack(alignment: .leading, spacing: 2) {
                        // The Dive button names the city; a locked card says which city it is here.
                        Text(activeUnlocked ? L10n.t(activeCart.title) : "\(L10n.t(activeCart.title)) • \(L10n.t(activeHost.city))")
                            .font(.system(.subheadline, design: .rounded, weight: .heavy))
                            .foregroundStyle(MLTheme.textPrimary)
                            // Two lines rather than "Plaqu…" at the largest text sizes (Sprint 8).
                            .lineLimit(2)
                            .minimumScaleFactor(0.85)
                        // The story line lives in the Almanac; here it only shows when it tells you
                        // something you need (how to unlock this world).
                        if !activeUnlocked {
                            let campaignDone = WorldRegistry.campaignWorldIds.allSatisfy { save.worlds[$0]?.completed == true }
                            let hint = campaignDone ? "Finish the previous stop first." : "Finish all five cities first."
                            Text(L10n.t(WorldRegistry.bonusWorldIds.contains(activeHost.worldId) ? hint
                                : "Needs \(activeHost.unlockStampsRequired) Habit Stamps, or finish the city before it"))
                                .font(.system(.caption2, design: .rounded))
                                .foregroundStyle(MLTheme.amberWarn)
                                .lineLimit(1)
                                .minimumScaleFactor(0.8)
                        }
                    }
                    Spacer(minLength: 0)

                    Button {
                        onFeedTreat()
                    } label: {
                        Text(L10n.t("\(activeHost.signatureTreat.emoji) Treat"))
                    }
                    .buttonStyle(MLGlassPillButtonStyle(tint: MLTheme.fluorapatiteGold))
                }

                // Brushing first (the owner, 28 November: "I want to emphasize brushing"): the big
                // mint 2-Minute Brush, then the city's Dive under it, outlined; side by side at 2:1
                // where there is room (`HomeDeck`). Web twin: the `.hub-dock-row` in CompanionHubOverlay.ts.
                let brushLabel = L10n.t(BrushCoachCopy.hubStartBrushLabel(for: coachLanguage, rinse: includeRinse))
                let brushLines = HomeDeck.brushLabelLines(brushLabel)
                HomeActionsLayout(spacing: 10, allowSideBySide: !dynamicTypeSize.isAccessibilitySize) {
                    Button {
                        onStartBrushAlong()
                    } label: {
                        HomeBrushButtonFace(headline: brushLines.headline, detail: brushLines.detail)
                    }
                    .buttonStyle(HomeBrushButtonStyle())
                    .accessibilityLabel(Text(verbatim: brushLines.detail.map { "\(brushLines.headline), \($0)" } ?? brushLines.headline))

                    Button {
                        onLaunchWorld(activeHost.worldId)
                    } label: {
                        HomeCityButtonFace(unlocked: activeUnlocked, city: diveCity, stage: diveStage, diveWords: diveWords)
                    }
                    .buttonStyle(HomeCityButtonStyle(unlocked: activeUnlocked))
                    .disabled(!activeUnlocked)
                }
            }
            .mlGlassCard(cornerRadius: 22, borderColor: MLTheme.cyanAccent.opacity(0.38), padding: 11)
            .padding(.horizontal, 12)
            .padding(.bottom, 6)
    }

    private func isWorldUnlocked(_ host: HostCityDef) -> Bool {
        if host.worldId == "world_1" { return true }
        if save.worlds[host.worldId]?.unlocked == true { return true }
        return isCampaignWorldUnlocked(worldId: host.worldId, worlds: save.worlds,
                                       totalBrushStamps: save.totalBrushStamps,
                                       unlockStampsRequired: host.unlockStampsRequired)
    }

    /// The top strip's readouts. `keep` drops the least important ones on narrow phones (3 = all);
    /// the Starlight Sparkle always stays.
    @ViewBuilder
    private func statChips(isBasking: Bool, keep: Int = 3) -> some View {
        MLStatChip(
            icon: "bolt.shield.fill",
            label: "Fluoride",
            value: "\(save.fluorideIons) F⁻",
            tint: MLTheme.cyanAccent,
            compact: true
        )
        if keep >= 2 {
            MLStatChip(
                icon: "checkmark.seal.fill",
                label: "Stamps",
                value: "\(save.totalBrushStamps)",
                tint: MLTheme.mintClean,
                compact: true
            )
        }
        if keep >= 3 {
            MLStatChip(
                icon: isBasking ? "star.fill" : "drop.fill",
                label: isBasking ? "Smooth Bask" : "Saliva Stasis",
                value: "\(Int(save.companion.smoothnessIndex.rounded()))%",
                tint: isBasking ? MLTheme.fluorapatiteGold : MLTheme.cyanAccent,
                compact: true
            )
        }
        prizeMolarChip
    }

    /// The Starlight Sparkle: a piece for every city cleaned. Complete, it replays the ending.
    private var prizeMolarChip: some View {
        let count = molarFinishes.filter { $0 != .empty }.count
        let complete = count == CityFinale.campaignPieces
        return Button(action: onTapPrizeMolar) {
            HStack(spacing: 4) {
                PrizeMolarBadge(finishes: molarFinishes)
                Text(verbatim: "\(count)/5")
                    .font(.system(size: 13, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(complete ? finaleHex(CityFinale.Look.ledge) : MLTheme.textPrimary)
                    .fixedSize()
            }
            .padding(.horizontal, 9)
            .padding(.vertical, 4)
            .background(Capsule(style: .continuous).fill(MLTheme.cardBg))
            // finished: a pale ice border and count on the dark chip
            .overlay(Capsule(style: .continuous).strokeBorder(complete ? finaleHex(CityFinale.Look.ledge) : Color.white.opacity(0.12), lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(L10n.t(complete ? "Watch the ending" : "Starlight Sparkle: \(count) of 5")))
    }

    private func open(_ shortcut: HubShortcut) {
        if shortcut == .howToPlay {
            onOpenTutorial()
        } else if let sheet = shortcut.sheet {
            onOpenSheet(sheet)
        } else {
            onReplayIntro()
        }
    }
}

/// A finished brush's result on Home: its emoji large in front, the headline, and the second line
/// smaller (split at " • ", which every translation keeps), in the glass-card style. A tap on it
/// only puts it away. A good try that never reached floss also has "Start Flossing" under its words
/// (`BrushResultCard.offersFloss`), in a quieter style than the deck's buttons; that card stays up
/// until it is tapped or its button is used. Web twin: the `.brush-result-card` in
/// CompanionHubOverlay.ts.
private struct BrushResultCardView: View {
    let card: BrushResultCard
    /// "Start Flossing", the same translated words as the floss Start card's.
    let startFlossLabel: String
    let onDismiss: () -> Void
    let onStartFlossing: () -> Void

    /// What VoiceOver says: the headline and the second line, no emoji, no bullet.
    private var spokenText: String {
        [card.headline, card.detail].compactMap { $0 }.joined(separator: ". ")
    }

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            if let icon = card.icon {
                Text(verbatim: icon)
                    .font(.system(size: 36))
                    .accessibilityHidden(true)
            }
            VStack(alignment: .leading, spacing: 10) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(verbatim: card.headline)
                        .font(.system(.title3, design: .rounded, weight: .heavy))
                        .foregroundStyle(MLTheme.textPrimary)
                    if let detail = card.detail {
                        Text(verbatim: detail)
                            .font(.system(.subheadline, design: .rounded, weight: .semibold))
                            .foregroundStyle(MLTheme.textSecondary)
                    }
                }
                // VoiceOver reads the message as one, without the emoji or the "•", says it can be
                // tapped, and a double tap puts the card away.
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(Text(verbatim: spokenText))
                .accessibilityAddTraits(.isButton)
                .accessibilityAction(.default, onDismiss)

                if card.offersFloss {
                    Button(action: onStartFlossing) {
                        Label(startFlossLabel, systemImage: "play.fill")
                            .lineLimit(2)
                    }
                    .buttonStyle(MLGlassPillButtonStyle(tint: MLTheme.fluorapatiteGold))
                }
            }
            .multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .frame(maxWidth: 440)
        .mlGlassCard(cornerRadius: 22, borderColor: MLTheme.mintClean.opacity(0.55), padding: 16)
        .fixedSize(horizontal: false, vertical: true)
        // At the largest accessibility text sizes the card would grow up over Home's top row (the
        // Menu, the stats, the Starlight Sparkle) while it keeps its taps: it stops growing here.
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
        .contentShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        // Anywhere but its button puts it away.
        .onTapGesture(perform: onDismiss)
        .accessibilityElement(children: .contain)
        .task {
            // Said a moment after Home appears, so the change of screen does not cut it off.
            try? await Task.sleep(for: .milliseconds(700))
            guard !Task.isCancelled else { return }
            AccessibilityNotification.Announcement(spokenText).post()
        }
    }
}

/// Home's two actions: the brush over the city, or side by side at 2:1 once the two have
/// `HomeDeck.sideBySideMinWidth` between them (a phone on its side, iPad, a Mac window). It measures
/// the width it is given, so on the iPhone Duo it measures the deck page alone, which already keeps
/// clear of the fold. The largest text sizes always stack.
private struct HomeActionsLayout: Layout {
    var spacing: CGFloat
    var allowSideBySide: Bool

    private func sideBySide(_ width: CGFloat) -> Bool {
        allowSideBySide && HomeDeck.isSideBySide(buttonsWidth: Double(width - spacing))
    }

    private func widths(_ width: CGFloat) -> (brush: CGFloat, city: CGFloat) {
        let w = HomeDeck.sideBySideWidths(buttonsWidth: Double(width - spacing))
        return (CGFloat(w.brush), CGFloat(w.city))
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard subviews.count == 2 else { return .zero }
        let width = proposal.width ?? subviews.map { $0.sizeThatFits(.unspecified).width }.max() ?? 0
        if sideBySide(width) {
            let w = widths(width)
            let height = max(
                subviews[0].sizeThatFits(ProposedViewSize(width: w.brush, height: nil)).height,
                subviews[1].sizeThatFits(ProposedViewSize(width: w.city, height: nil)).height
            )
            return CGSize(width: width, height: height)
        }
        let brush = subviews[0].sizeThatFits(ProposedViewSize(width: width, height: nil)).height
        let city = subviews[1].sizeThatFits(ProposedViewSize(width: width, height: nil)).height
        return CGSize(width: width, height: brush + spacing + city)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard subviews.count == 2 else { return }
        if sideBySide(bounds.width) {
            let w = widths(bounds.width)
            subviews[0].place(at: bounds.origin, proposal: ProposedViewSize(width: w.brush, height: bounds.height))
            subviews[1].place(
                at: CGPoint(x: bounds.minX + w.brush + spacing, y: bounds.minY),
                proposal: ProposedViewSize(width: w.city, height: bounds.height)
            )
            return
        }
        let brush = subviews[0].sizeThatFits(ProposedViewSize(width: bounds.width, height: nil)).height
        subviews[0].place(at: bounds.origin, proposal: ProposedViewSize(width: bounds.width, height: brush))
        let city = subviews[1].sizeThatFits(ProposedViewSize(width: bounds.width, height: nil)).height
        subviews[1].place(
            at: CGPoint(x: bounds.minX, y: bounds.minY + brush + spacing),
            proposal: ProposedViewSize(width: bounds.width, height: city)
        )
    }
}

/// The 2-Minute Brush button's face: the timer, then the label's two lines ("2 min Brush" over
/// "Pick"). The headline is never shrunk: long words wrap and the button grows.
private struct HomeBrushButtonFace: View {
    let headline: String
    let detail: String?
    @ScaledMetric(relativeTo: .title3) private var iconSize = CGFloat(HomeDeck.brushIconSize)
    @ScaledMetric(relativeTo: .title3) private var headlineSize = CGFloat(HomeDeck.brushHeadlineSize)
    @ScaledMetric(relativeTo: .footnote) private var detailSize = CGFloat(HomeDeck.brushDetailSize)

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: "timer")
                .font(.system(size: iconSize, weight: .bold))
            VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: headline)
                    .font(.system(size: headlineSize, weight: .bold, design: .rounded))
                if let detail {
                    Text(verbatim: detail)
                        .font(.system(size: detailSize, weight: .semibold, design: .rounded))
                        .opacity(0.82)
                }
            }
            .multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// The brush button: solid mint, at least `HomeDeck.brushMinHeight` tall, the width it is given.
/// The corners stay a capsule's at its usual height and stop rounding further when large text makes
/// it taller.
private struct HomeBrushButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        let shape = RoundedRectangle(cornerRadius: CGFloat(HomeDeck.brushMinHeight / 2), style: .continuous)
        configuration.label
            .foregroundStyle(MLTheme.deepOcean)
            .padding(.horizontal, 18)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, minHeight: CGFloat(HomeDeck.brushMinHeight), maxHeight: .infinity)
            .background(
                shape.fill(
                    LinearGradient(
                        colors: [MLTheme.mintClean, MLTheme.mintClean.opacity(0.80)],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                )
            )
            .overlay(shape.strokeBorder(Color.white.opacity(0.35), lineWidth: 1))
            .contentShape(shape)
            .shadow(color: MLTheme.mintClean.opacity(configuration.isPressed ? 0.18 : 0.42), radius: 12, x: 0, y: 4)
            .scaleEffect(configuration.isPressed ? 0.97 : 1.0)
            .animation(.spring(response: 0.22, dampingFraction: 0.72), value: configuration.isPressed)
    }
}

/// The city button's face, worded as before: "Dive 4 of 5 · Accra" when it fits on one line, then
/// "Accra" over "4/5", then the city alone; "Locked" with a lock while the city is locked.
private struct HomeCityButtonFace: View {
    let unlocked: Bool
    let city: String
    let stage: Int?
    let diveWords: String
    @ScaledMetric(relativeTo: .callout) private var nameSize = CGFloat(HomeDeck.cityNameSize)
    @ScaledMetric(relativeTo: .caption) private var countSize = CGFloat(HomeDeck.cityCountSize)

    private var nameFont: Font { .system(size: nameSize, weight: .semibold, design: .rounded) }

    private var play: some View {
        Image(systemName: "play.fill")
            .font(.system(size: nameSize * 0.8, weight: .bold))
            .foregroundStyle(MLTheme.cyanAccent)
    }

    var body: some View {
        if unlocked {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 7) {
                    play
                    Text(verbatim: "\(diveWords) · \(city)").font(nameFont).lineLimit(1)
                }
                .fixedSize()
                HStack(spacing: 7) {
                    play
                    VStack(alignment: .leading, spacing: 0) {
                        Text(verbatim: city).font(nameFont).lineLimit(1)
                        if let stage {
                            Text(verbatim: "\(stage)/5")
                                .font(.system(size: countSize, weight: .medium, design: .rounded))
                                .monospacedDigit()
                                .opacity(0.8)
                        }
                    }
                }
                .fixedSize()
                HStack(spacing: 7) {
                    play
                    Text(verbatim: city).font(nameFont).lineLimit(1).minimumScaleFactor(0.75)
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: "\(diveWords) · \(city)"))
        } else {
            HStack(spacing: 7) {
                Image(systemName: "lock.fill")
                Text(L10n.t("Locked"))
            }
            .font(nameFont)
            .lineLimit(1)
            .fixedSize()
        }
    }
}

/// The city button: secondary, a dark fill with a cyan outline, at least `HomeDeck.cityMinHeight`
/// tall (muted while the city is locked).
private struct HomeCityButtonStyle: ButtonStyle {
    let unlocked: Bool

    func makeBody(configuration: Configuration) -> some View {
        let shape = RoundedRectangle(cornerRadius: CGFloat(HomeDeck.cityMinHeight / 2), style: .continuous)
        configuration.label
            .foregroundStyle(unlocked ? MLTheme.textPrimary : MLTheme.textMuted)
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: CGFloat(HomeDeck.cityMinHeight), maxHeight: .infinity)
            .background(shape.fill(MLTheme.deepOcean.opacity(configuration.isPressed ? 0.9 : 0.72)))
            .overlay(shape.strokeBorder(unlocked ? MLTheme.cyanAccent.opacity(0.85) : MLTheme.textMuted.opacity(0.45), lineWidth: 1.5))
            .contentShape(shape)
            .scaleEffect(configuration.isPressed ? 0.97 : 1.0)
            .animation(.spring(response: 0.22, dampingFraction: 0.72), value: configuration.isPressed)
    }
}

/// The hub's secondary destinations. One list feeds both the wide pill row and the phone menu.
/// How to Play always sits here too, for anyone who missed it or wants it again.
enum HubShortcut: String, CaseIterable, Identifiable {
    case atlas, upgrades, almanac, sync, intro, howToPlay, controls, charity, settings

    var id: String { rawValue }

    var title: String {
        switch self {
        case .atlas: return "32-Tooth Atlas"
        case .upgrades: return "Upgrades"
        case .almanac: return "Almanac"
        case .sync: return "ML2: Sync"
        case .intro: return "Cosmic Intro"
        case .howToPlay: return TutorialGuide.Copy.buttonLabel
        case .controls: return "Controls"
        case .charity: return "SmileOnU"
        case .settings: return "Settings"
        }
    }

    var icon: String {
        switch self {
        case .atlas: return "mouth.fill"
        case .upgrades: return "wrench.and.screwdriver.fill"
        case .almanac: return "book.closed.fill"
        case .sync: return "arrow.triangle.2.circlepath"
        case .intro: return "star.fill"
        case .howToPlay: return "questionmark.circle.fill"
        case .controls: return "gamecontroller.fill"
        case .charity: return "heart.fill"
        case .settings: return "slider.horizontal.3"
        }
    }

    var tint: Color {
        switch self {
        case .atlas, .sync: return MLTheme.cyanAccent
        case .upgrades, .howToPlay, .controls: return MLTheme.mintClean
        case .almanac, .intro: return MLTheme.fluorapatiteGold
        case .charity: return MLTheme.coralGum
        case .settings: return MLTheme.textSecondary
        }
    }

    /// nil = replay the Cosmic Intro, or open How to Play, instead of opening a sheet.
    var sheet: HubSheetKind? {
        switch self {
        case .atlas: return .dentalChart
        case .upgrades: return .upgradeLab
        case .almanac: return .historyAlmanac
        case .sync: return .syncSave
        case .intro, .howToPlay: return nil
        case .controls: return .controls
        case .charity: return .charity
        case .settings: return .settings
        }
    }
}
