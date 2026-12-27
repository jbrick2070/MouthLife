import SwiftUI
import MouthLifeCore

public struct MissionReportView: View {
    public let mode: ActivePlayMode
    public let cartridge: WorldCartridge
    public let won: Bool
    public let breakdown: ScoreBreakdown
    public let unlockedHistoryNoteId: String?
    public let newlyUnlockedUpgradeIds: [String]
    public let nextWorldId: String?
    public let journeyClears: Set<String>
    /// Home's 2-Minute Brush label, translated ("2-Min Brush • Floss").
    public let brushLabel: String

    public let onBrush: () -> Void
    public let onPlayNextWorld: (String) -> Void
    public let onReplay: () -> Void
    public let onReturnToHub: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    #if os(iOS)
    @Environment(\.verticalSizeClass) private var verticalSizeClass
    #endif
    @State private var cityShown = false

    public init(
        mode: ActivePlayMode,
        cartridge: WorldCartridge,
        won: Bool,
        breakdown: ScoreBreakdown,
        unlockedHistoryNoteId: String?,
        newlyUnlockedUpgradeIds: [String],
        nextWorldId: String?,
        journeyClears: Set<String> = [],
        brushLabel: String,
        onBrush: @escaping () -> Void,
        onPlayNextWorld: @escaping (String) -> Void,
        onReplay: @escaping () -> Void,
        onReturnToHub: @escaping () -> Void
    ) {
        self.mode = mode
        self.cartridge = cartridge
        self.won = won
        self.breakdown = breakdown
        self.unlockedHistoryNoteId = unlockedHistoryNoteId
        self.newlyUnlockedUpgradeIds = newlyUnlockedUpgradeIds
        self.nextWorldId = nextWorldId
        self.journeyClears = journeyClears
        self.brushLabel = brushLabel
        self.onBrush = onBrush
        self.onPlayNextWorld = onPlayNextWorld
        self.onReplay = onReplay
        self.onReturnToHub = onReturnToHub
    }

    /// A city finished: its name, big and gold, with a "✓ Arch restored" badge and the host city
    /// under it ("it should be like hey wow you did it": the owner, 28 November). Words already
    /// translated: the badge is the first part of "ARCH RESTORED • {0}". Web twin: `report-city-hero`.
    private var cityHero: some View {
        let restored = L10n.t("ARCH RESTORED • \(L10n.t(cartridge.title).uppercased())")
            .components(separatedBy: " • ").first ?? ""
        let host = HostsAndHistory.host(forWorldId: cartridge.id)?.city
        let place = host == cartridge.title ? nil : host
        return VStack(alignment: .leading, spacing: 8) {
            Text(L10n.t(cartridge.title))
                .font(.system(.largeTitle, design: .rounded, weight: .black))
                .foregroundStyle(MLTheme.fluorapatiteGold)
                .shadow(color: MLTheme.fluorapatiteGold.opacity(0.35), radius: 10)
                .fixedSize(horizontal: false, vertical: true)
            let badge = HStack(spacing: 5) {
                Image(systemName: "checkmark.seal.fill")
                    .accessibilityHidden(true)
                Text(restored)
            }
            .font(.system(.subheadline, design: .rounded, weight: .heavy))
            .foregroundStyle(MLTheme.deepOcean)
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .background(Capsule().fill(MLTheme.mintClean))
            let placeText = place.map {
                Text(L10n.t($0))
                    .font(.system(.subheadline, design: .rounded, weight: .semibold))
                    .foregroundStyle(MLTheme.textMuted)
            }
            // Side by side when they fit, the city under the badge when they do not (large text,
            // long translations), as the web's wrapping row.
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) { badge; placeText }
                VStack(alignment: .leading, spacing: 6) { badge; placeText }
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
        // It pops in once (Reduce Motion: it is simply there).
        .scaleEffect(cityShown || reduceMotion ? 1 : 0.8, anchor: .leading)
        .opacity(cityShown || reduceMotion ? 1 : 0)
        .onAppear {
            guard !reduceMotion else { return }
            withAnimation(.spring(response: 0.5, dampingFraction: 0.62)) { cityShown = true }
        }
    }

    private var offersJourney: Bool {
        won && mode == .arcade && WorldRegistry.campaignWorldIds.contains(cartridge.id)
            && nextWorldId.map { WorldRegistry.bonusWorldIds.contains($0) } == true
    }

    private var discovery: Bool { won && mode == .arcade && WorldRegistry.bonusWorldIds.contains(cartridge.id) }
    private var journeyComplete: Bool { WorldRegistry.bonusWorldIds.allSatisfy(journeyClears.contains) }

    // The hull in the middle and its two foils follow the route from left to right.
    // Web twin in MissionReportOverlay.hydraInsignia. No separate save or animation.
    private var hydraInsignia: some View {
        let cleared = WorldRegistry.bonusWorldIds.map(journeyClears.contains)
        return Canvas { context, size in
            guard cleared.count >= 3 else { return }
            context.scaleBy(x: size.width / 80, y: size.height / 44)
            let gold = Color(red: 1, green: 0.89, blue: 0.63)
            let dim = Color(red: 0.2, green: 0.26, blue: 0.41)
            let shade = Color(red: 0.04, green: 0.07, blue: 0.2).opacity(0.5)
            func face(_ color: Color, _ points: [(CGFloat, CGFloat)], mirror: Bool = false) {
                var path = Path()
                path.addLines(points.map { CGPoint(x: mirror ? 80 - $0.0 : $0.0, y: $0.1) })
                path.closeSubpath()
                context.fill(path, with: .color(color))
            }
            for right in [false, true] {
                let light = right ? Color(red: 1, green: 0.71, blue: 0.22) : MLTheme.mintClean
                face(gold, [(2,30),(25,7),(32,14),(29,32),(12,38),(4,37)], mirror: right)
                face(cleared[right ? 2 : 0] ? light : dim, [(5,30),(25,10),(30,15),(27,30),(12,36),(6,35)], mirror: right)
                face(.white.opacity(0.55), [(5,30),(25,10),(19,23)], mirror: right)
                face(shade, [(5,30),(19,23),(27,30),(12,36)], mirror: right)
                face(.white, [(13,35),(22,32),(19,40),(14,40)], mirror: right)
            }
            face(gold, [(40,1),(53,19),(49,34),(40,42),(31,34),(27,19)])
            let prism = Color(red: 0.8, green: 0.61, blue: 1)
            face(cleared[1] ? prism : dim, [(40,5),(51,19),(47,33),(40,39),(33,33),(29,19)])
            face(.white.opacity(0.68), [(40,5),(40,22),(29,19)])
            face(shade, [(29,19),(40,22),(51,19),(40,39)])
            face(.white, [(40,11),(44,18),(40,24),(36,18)])
        }
        .frame(width: 72, height: 40)
        .shadow(color: MLTheme.fluorapatiteGold.opacity(journeyComplete ? 0.48 : 0), radius: 5)
        .accessibilityHidden(true)
    }

    private var journey: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 12) {
                if !dynamicTypeSize.isAccessibilitySize { hydraInsignia }
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: "HYDRA-II")
                        .font(.system(.headline, design: .rounded, weight: .black))
                        .tracking(1.4)
                        .foregroundStyle(MLTheme.fluorapatiteGold)
                    Text(L10n.t(journeyComplete ? "You found all three stories!" :
                                  offersJourney ? "For the bold adventurer" : "Explore the Dental Universe."))
                        .font(.subheadline.bold())
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            HStack(alignment: .top, spacing: 4) {
                ForEach(HostsAndHistory.bonusCities) { city in
                    let done = journeyClears.contains(city.worldId)
                    let current = city.worldId == nextWorldId
                    VStack(spacing: 3) {
                        Image(systemName: done ? "checkmark.circle.fill" : current ? "diamond.fill" : "diamond")
                        Text(L10n.t(city.city)).font(.caption.bold()).multilineTextAlignment(.center)
                    }
                    .foregroundStyle(done ? MLTheme.mintClean : current ? MLTheme.fluorapatiteGold : MLTheme.textPrimary)
                    .frame(maxWidth: .infinity)
                }
            }
            if offersJourney && !journeyComplete {
                Text(L10n.t("Zip through a new gap to gain up to 6% Surge.")).font(.caption)
            }
        }
        .padding(12)
        .background(LinearGradient(colors: [Color.indigo.opacity(0.56), Color.teal.opacity(0.25)],
                                   startPoint: .topTrailing, endPoint: .bottomLeading), in: RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12)
            .stroke(MLTheme.fluorapatiteGold.opacity(journeyComplete ? 0.9 : 0), lineWidth: 1))
    }

    private var dentalStory: some View {
        let lesson = DentalChart.worldLesson(forWorldId: cartridge.id, mode: mode)
        return VStack(alignment: .leading, spacing: 6) {
            Text(L10n.t(lesson.focusTeethBadge).uppercased())
                .font(.system(.caption2, design: .rounded, weight: .heavy))
                .foregroundStyle(MLTheme.cyanAccent)
            Text(L10n.t(lesson.headline))
                .font(.system(.subheadline, design: .rounded, weight: .bold))
                .foregroundStyle(MLTheme.textPrimary)
            Text(L10n.t(lesson.lesson))
                .font(.system(.caption, design: .rounded))
                .foregroundStyle(MLTheme.textSecondary)
        }
        .mlGlassCard()
    }

    public var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if !actionsPinned { nextSteps }
                // Grade & Total Score Hero
                VStack(alignment: .leading, spacing: 10) {
                    HStack(alignment: .top) {
                        if won && mode != .pulpRescue {
                            cityHero
                        } else {
                            Text(L10n.t(mode == .pulpRescue
                                 ? (won ? "PULP RESCUED!" : "SAFE PATCH APPLIED")
                                 : (won ? "ARCH RESTORED • \(L10n.t(cartridge.title).uppercased())" : "MISSION REPORT")))
                                .font(.system(.caption, design: .rounded, weight: .heavy))
                                .foregroundStyle(won ? MLTheme.mintClean : MLTheme.amberWarn)
                        }
                        Spacer(minLength: 8)
                        Text(L10n.t(breakdown.grade.displayLabel))
                            .font(.system(.caption, design: .rounded, weight: .heavy))
                            .foregroundStyle(MLTheme.deepOcean)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 5)
                            .background(
                                Capsule().fill(
                                    breakdown.grade == .fluorapatiteGold ? MLTheme.fluorapatiteGold : MLTheme.cyanAccent
                                )
                            )
                    }

                    if offersJourney || discovery {
                        journey
                        if discovery { dentalStory }
                    }

                    HStack(alignment: .firstTextBaseline) {
                        Text(L10n.t("\(breakdown.totalScore)"))
                            .font(.system(size: 42, weight: .heavy, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(MLTheme.textPrimary)
                        Text(L10n.t("/ 10,000 pts"))
                            .font(.system(.subheadline, design: .rounded, weight: .semibold))
                            .foregroundStyle(MLTheme.textMuted)
                        Spacer()
                        MLStatChip(
                            icon: "bolt.shield.fill",
                            label: "Earned",
                            value: "+\(mode == .pulpRescue ? (won ? GameConfig.pulpRescueWinIons : 0) : breakdown.ionsEarned) F⁻",
                            tint: MLTheme.fluorapatiteGold
                        )
                    }

                    // 4-Pillar Score Bars
                    VStack(spacing: 8) {
                        pillarRow("Surface Restoration", pts: breakdown.restorationPts, maxPts: 5000, tint: MLTheme.cyanAccent)
                        pillarRow("Gentle Brushing & Combos", pts: breakdown.techniquePts, maxPts: 2500, tint: MLTheme.mintClean)
                        pillarRow("Helper Germs (\(breakdown.sitesRestored)/\(breakdown.sitesTotal))", pts: breakdown.ecologyPts, maxPts: 1500, tint: MLTheme.fluorapatiteGold)
                        pillarRow("Par Time (\(formatClock(breakdown.elapsedSec)))", pts: breakdown.parTimePts, maxPts: 1000, tint: MLTheme.sucroseViolet)
                    }
                }
                .mlGlassCard(borderColor: MLTheme.fluorapatiteGold.opacity(0.45))

                // Newly Unlocked Almanac Note / Upgrade Callouts
                if !discovery, let noteId = unlockedHistoryNoteId,
                   let note = HostsAndHistory.historicalFieldNotes.first(where: { $0.id == noteId }) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(L10n.t("NEW FIELD NOTE UNLOCKED • \(L10n.t(note.yearLabel).uppercased())"))
                            .font(.system(.caption2, design: .rounded, weight: .heavy))
                            .foregroundStyle(MLTheme.fluorapatiteGold)
                        Text(L10n.t(note.title))
                            .font(.system(.subheadline, design: .rounded, weight: .bold))
                            .foregroundStyle(MLTheme.textPrimary)
                        Text(L10n.t(note.summary))
                            .font(.system(.caption, design: .rounded))
                            .foregroundStyle(MLTheme.textSecondary)
                    }
                    .mlGlassCard(borderColor: MLTheme.mintClean.opacity(0.45))
                }

                if !newlyUnlockedUpgradeIds.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(L10n.t(offersJourney || discovery ? "🔧 New Lab Upgrade:" : "HYDRA-1 UPGRADE UNLOCKED & EQUIPPED!"))
                            .font(.system(.caption2, design: .rounded, weight: .heavy))
                            .foregroundStyle(MLTheme.mintClean)
                        ForEach(newlyUnlockedUpgradeIds, id: \.self) { id in
                            if let upg = UpgradeCatalog.get(id) {
                                Text(L10n.t("⚡ \(upg.name) - \(upg.tagline)"))
                                    .font(.system(.caption, design: .rounded, weight: .semibold))
                                    .foregroundStyle(MLTheme.textPrimary)
                            }
                        }
                    }
                    .mlGlassCard()
                }

                if !discovery { dentalStory }

                if !actionsPinned { leaveRow }
            }
            .padding(16)
        }
        // What to do next is always in sight, below the scrolling score. With very large text or on a
        // phone held sideways the buttons would cover the score: there the next steps open the page, above
        // the score, and Home and Replay end it.
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if actionsPinned {
                VStack(spacing: 10) {
                    nextSteps
                    leaveRow
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .frame(maxWidth: .infinity)
                .background(MLTheme.deepOcean.opacity(0.94).ignoresSafeArea(edges: .bottom))
            }
        }
    }

    private var actionsPinned: Bool { !dynamicTypeSize.isAccessibilitySize && !verticalIsCompact }

    private var verticalIsCompact: Bool {
        #if os(iOS)
        return verticalSizeClass == .compact
        #else
        return false
        #endif
    }

    /// After a win: the next city by name, then the 2-Minute Brush ("either brush or go to the next
    /// city": the owner, 17 December), over Home and Replay. Web twin: `report-sticky-actions`.
    @ViewBuilder private var nextSteps: some View {
        if won {
            if verticalIsCompact {
                HStack(spacing: 10) { nextWorldButton; brushButton }
            } else {
                VStack(spacing: 10) { nextWorldButton; brushButton }
            }
        }
    }

    private var leaveRow: some View {
        HStack(spacing: 10) {
            homeButton
            Spacer(minLength: 0)
            replayButton
        }
    }

    private var brushButton: some View {
        let lines = HomeDeck.brushLabelLines(brushLabel)
        return Button {
            onBrush()
        } label: {
            Label {
                Text(verbatim: lines.headline).lineLimit(2).multilineTextAlignment(.center)
            } icon: {
                Image(systemName: "timer")
            }
            .frame(maxWidth: .infinity)
        }
        .buttonStyle(MLPrimaryButtonStyle(accent: MLTheme.cyanAccent, darkText: true))
        .accessibilityLabel(Text(verbatim: lines.detail.map { "\(lines.headline), \($0)" } ?? lines.headline))
    }

    /// Back to Home: the one sign for the main menu, the white pill with the house (AGENTS.md rule 6).
    private var homeButton: some View {
        Button {
            onReturnToHub()
        } label: {
            Label(L10n.t("Home"), systemImage: "house.fill")
        }
        .buttonStyle(MLHomeButtonStyle())
    }

    private var replayButton: some View {
        Button {
            onReplay()
        } label: {
            Label(L10n.t("Replay"), systemImage: "arrow.counterclockwise")
        }
        .buttonStyle(MLGlassPillButtonStyle(tint: MLTheme.cyanAccent))
    }

    @ViewBuilder private var nextWorldButton: some View {
        if won, let nextWorldId {
            Button {
                onPlayNextWorld(nextWorldId)
            } label: {
                Label {
                    Text(verbatim: nextWorldLabel(nextWorldId)).lineLimit(2).multilineTextAlignment(.center)
                } icon: {
                    Image(systemName: "arrow.right")
                }
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(MLPrimaryButtonStyle(accent: MLTheme.mintClean, darkText: true))
        }
    }

    /// "Next World · New Orleans", from words already translated.
    private func nextWorldLabel(_ worldId: String) -> String {
        guard let city = HostsAndHistory.host(forWorldId: worldId)?.city else { return L10n.t("Next World") }
        let action = journeyClears.contains(worldId) ? "Replay" : offersJourney ? "Keep exploring" : "Next World"
        return "\(L10n.t(action)) · \(L10n.t(shortCityName(city)))"
    }

    private func pillarRow(_ label: String, pts: Int, maxPts: Int, tint: Color) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack {
                Text(L10n.t(label))
                    .font(.system(size: 11, weight: .semibold, design: .rounded))
                    .foregroundStyle(MLTheme.textSecondary)
                Spacer()
                Text(L10n.t("\(pts) / \(maxPts)"))
                    .font(.system(size: 11, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(tint)
            }
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(Color.white.opacity(0.10))
                    Capsule()
                        .fill(tint)
                        .frame(width: geo.size.width * CGFloat(min(1.0, Double(pts) / Double(max(1, maxPts)))))
                }
            }
            .frame(height: 5)
        }
    }
}
