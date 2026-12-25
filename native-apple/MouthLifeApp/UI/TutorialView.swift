import GameController
import MouthLifeCore
import SwiftUI
#if canImport(UIKit)
import UIKit
private typealias TutorialPlatformImage = UIImage
#elseif canImport(AppKit)
import AppKit
private typealias TutorialPlatformImage = NSImage
#endif

// The How to Play guide: one card at a time.
//
// Most cards show real pictures of the game, photographed from the running game and played one
// after another like a flipbook (the bundled `guide` folder, shared with the web edition). Two cards
// are field guides: a real close-up of each thing on the tooth, its name, and what to do about it.
// One card shows the on-screen controls. Tapping a flipbook plays it again with that control's own
// game sound, and Reduce Motion holds every picture still.
// The web edition shows the same cards (`src/ui/TutorialOverlay.ts`).

public struct TutorialView: View {
    public let scheme: TutorialInputScheme
    /// The scrub mode in force for each class (DESIGN-212 G1): the keys cards read `keys`, the
    /// controller cards `pad`; touch and mouse cards read neither.
    public let scrubModes: (keys: ScrubMode, pad: ScrubMode)
    /// Swap sticks for the controller's move keycap (F5.4: the core keycaps take it from here).
    public let swapSticks: Bool
    public let reduceMotion: Bool
    public let onDemoSound: (TutorialPageId) -> Void
    public let onPageTurn: () -> Void
    public let onClose: () -> Void
    /// "See all controls" on the buttons card and the closing card (2.2g-d); nil hides the button.
    public let onSeeAllControls: (() -> Void)?

    @State private var pageIndex: Int
    @State private var demoStart: Date = Date()
    /// DESIGN-212 G3: the card holds the keyboard focus, so Esc and the arrows reach it with Full
    /// Keyboard Access off (the Mac's default), as the pause card does.
    @FocusState private var cardFocused: Bool
    @Environment(\.accessibilityReduceMotion) private var systemReduceMotion

    public init(
        startPage: TutorialPageId = .home,
        scheme: TutorialInputScheme,
        scrubModes: (keys: ScrubMode, pad: ScrubMode) = TutorialView.storedScrubModes,
        swapSticks: Bool = StageLegend.storedSwapSticks(),
        reduceMotion: Bool,
        onDemoSound: @escaping (TutorialPageId) -> Void,
        onPageTurn: @escaping () -> Void,
        onClose: @escaping () -> Void,
        onSeeAllControls: (() -> Void)? = nil,
        cardRect: CGRect? = nil
    ) {
        self.cardRect = cardRect
        self.onSeeAllControls = onSeeAllControls
        _pageIndex = State(initialValue: TutorialGuide.pageIndex(of: startPage))
        self.scheme = scheme
        self.scrubModes = scrubModes
        self.swapSticks = swapSticks
        self.reduceMotion = reduceMotion
        self.onDemoSound = onDemoSound
        self.onPageTurn = onPageTurn
        self.onClose = onClose
    }

    /// The input in use when the guide opens (DESIGN-212 G2; F5.1, Q2): the Controls screen's own rule
    /// (`ControlsGuide.opensOn`) over the same live facts, so the two screens never disagree. A
    /// controller's buttons only when it was the last gameplay input and is still connected (a
    /// controller that is merely reported, like the iPad simulator's phantom, does not count); else
    /// keys on a Mac and on an iPad or iPhone with a hardware keyboard attached; else fingers. Picked
    /// when the guide opens, not switched live. The pointer cards stay under Controls, Keyboard & Mouse.
    public static func inUseScheme(lastGameplayInput: ControlsGuide.Input?) -> TutorialInputScheme {
        let env = ControlsGuide.nativeEnv(platform: guidePlatform, keyboardAttached: keyboardAttached,
                                          padName: ControlsGuide.padName(livePadFacts), lastGameplayInput: lastGameplayInput)
        return TutorialGuide.scheme(for: ControlsGuide.opensOn(env))
    }

    /// The device, as the Controls screen's model names it.
    static var guidePlatform: ControlsGuide.Platform {
        #if os(macOS)
        return .mac
        #else
        return UIDevice.current.userInterfaceIdiom == .pad ? .ipad : .iphone
        #endif
    }

    /// The connected controllers, as `ControlsGuide.padName` reads them.
    static var livePadFacts: [ControlsGuide.PadFact] {
        GCController.controllers().map { ControlsGuide.PadFact(name: $0.vendorName, extendedGamepad: $0.extendedGamepad != nil) }
    }

    /// A hardware keyboard is attached (a Mac always has one; iPad and iPhone: `GCKeyboard.coalesced`,
    /// read only for presence).
    static var keyboardAttached: Bool {
        #if os(macOS)
        return true
        #else
        return GCKeyboard.coalesced != nil
        #endif
    }

    /// The scrub mode in force for the keyboard and for the controller, from the stored controls value
    /// the legend table also reads (DESIGN-212 §2.2, §2.2a).
    public static var storedScrubModes: (keys: ScrubMode, pad: ScrubMode) {
        let model = ControlModel.parse(ControlSettingsStore().raw())
        return (keys: model.scrubMode, pad: model.padScrubMode)
    }

    /// The scrub mode for this guide's scheme (touch and mouse cards do not read it).
    private var scrubMode: ScrubMode { scheme == .pad ? scrubModes.pad : scrubModes.keys }

    /// On the iPhone Duo: the page the card sits on (never across the fold); the dimming still covers
    /// both pages.
    let cardRect: CGRect?

    private var pages: [TutorialPage] { TutorialGuide.pages }
    private var page: TutorialPage { pages[min(max(pageIndex, 0), pages.count - 1)] }
    private var isFirst: Bool { pageIndex <= 0 }
    private var isLast: Bool { pageIndex >= pages.count - 1 }
    private var holdStill: Bool { reduceMotion || systemReduceMotion }

    public var body: some View {
        ZStack {
            Color.black.opacity(0.62)
                .ignoresSafeArea()
                .contentShape(Rectangle())
                .onTapGesture { onClose() }

            // Upright phones get the tall card; a phone on its side gets the wide one.
            ViewThatFits(in: .vertical) {
                tallCard
                wideCard
            }
            // DESIGN-212 G3: the keyboard works the guide wherever focus sits in the card (the card
            // itself, Skip, Back or Next). Return is Next's key equivalent (`.defaultAction`).
            .focusable()
            .focusEffectDisabled()
            .focused($cardFocused)
            .onAppear { cardFocused = true }
            .onKeyPress(.escape, phases: .down) { _ in onClose(); return .handled }
            .onKeyPress(.leftArrow, phases: .down) { _ in turn(-1); return .handled }
            .onKeyPress(.rightArrow, phases: .down) { _ in turn(1); return .handled }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .placed(inOptional: cardRect)
        }
        .accessibilityAddTraits(.isModal)
    }

    private var tallCard: some View {
        VStack(spacing: 12) {
            topRow
            if page.isList {
                titleBlock
                rowsBlock(compact: false)
            } else {
                stage
                titleBlock
                hintRow
            }
            controlsLinks
            dots
            navRow
        }
        .frame(maxWidth: 304)
        .mlGlassCard(cornerRadius: 28, borderColor: Color.white.opacity(0.12), padding: 18)
        .gesture(swipe)
    }

    private var wideCard: some View {
        VStack(spacing: 8) {
            topRow
            HStack(alignment: .center, spacing: 16) {
                if page.isList {
                    rowsBlock(compact: true)
                        .frame(maxWidth: 300)
                } else {
                    stage
                }
                VStack(spacing: 10) {
                    titleBlock
                    if !page.isList {
                        hintRow
                    }
                    controlsLinks
                    dots
                    navRow
                }
                .frame(maxWidth: 300)
            }
        }
        .mlGlassCard(cornerRadius: 24, borderColor: Color.white.opacity(0.12), padding: 14)
        .gesture(swipe)
    }

    private var topRow: some View {
        HStack {
            Text("\(pageIndex + 1) / \(pages.count)")
                .font(.system(size: 12, weight: .semibold, design: .rounded))
                .monospacedDigit()
                .foregroundStyle(MLTheme.textMuted)
                .accessibilityHidden(true)
            Spacer(minLength: 8)
            if !isLast {
                Button {
                    onClose()
                } label: {
                    Text(L10n.t(TutorialGuide.Copy.skip))
                        .font(.system(.subheadline, design: .rounded, weight: .semibold))
                        .foregroundStyle(MLTheme.cyanAccent)
                        .padding(.vertical, 6)
                        .padding(.leading, 12)
                }
                .buttonStyle(.plain)
            }
        }
        .frame(minHeight: 30)
    }

    private var stage: some View {
        Button {
            demoStart = Date()
            onDemoSound(page.id)
        } label: {
            TutorialDemoStage(page: page, start: demoStart, holdStill: holdStill)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(L10n.t(TutorialGuide.Copy.replayDemo)))
    }

    private var titleBlock: some View {
        VStack(spacing: 8) {
            Text(L10n.t(page.title))
                .font(.system(size: 24, weight: .bold, design: .rounded))
                .foregroundStyle(MLTheme.textPrimary)
                .multilineTextAlignment(.center)
            Text(L10n.t(page.body))
                .font(.system(size: 15.5, weight: .regular, design: .rounded))
                .foregroundStyle(MLTheme.textSecondary)
                .multilineTextAlignment(.center)
                .lineSpacing(2)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity)
    }

    private var hintRow: some View {
        // The live keys or buttons (2.5): the table, the layout and the controller's names; the
        // words follow the scrub mode in force (DESIGN-212 G1).
        let legend = ControlLegendProvider.context(scheme: .wasd)
        let hints = TutorialGuide.drawnHints(for: page, scheme: scheme, scrubMode: scrubMode, swapSticks: swapSticks, legend)
        return VStack(spacing: 6) {
            ForEach(Array(hints.enumerated()), id: \.offset) { _, hint in
                HStack(spacing: 6) {
                    TutorialKeycaps(slots: hint.keys)
                    Text(L10n.t(hint.label))
                        .font(.system(size: 13, weight: .semibold, design: .rounded))
                        .foregroundStyle(MLTheme.textPrimary)
                        .lineLimit(2)
                        .multilineTextAlignment(.center)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(Capsule().fill(Color.white.opacity(0.07)))
            }
        }
        .frame(minHeight: 30)
    }

    /// Field guides show a real close-up per row; the controls card shows the on-screen button.
    private func rowsBlock(compact: Bool) -> some View {
        let side: CGFloat = compact ? 36 : 50
        return VStack(spacing: compact ? 4 : 7) {
            ForEach(page.rows) { row in
                TutorialRowView(name: row.name, tip: row.tip, compact: compact) {
                    TutorialPicture(name: row.image)
                        .frame(width: side, height: side)
                        .clipShape(RoundedRectangle(cornerRadius: 11, style: .continuous))
                }
            }
            ForEach(page.buttonRows) { row in
                TutorialRowView(name: row.name, tip: row.tip, compact: compact) {
                    TutorialButtonPicture(action: row.action, scheme: scheme, scrubMode: scrubMode, swapSticks: swapSticks)
                        .frame(minWidth: side, minHeight: side)
                }
            }
        }
    }

    /// The links to the Controls screen (§2.13): "See all controls" on the buttons card and the closing
    /// card when the opener can show the screen, and the closing card's last line.
    @ViewBuilder
    private var controlsLinks: some View {
        if page.id == .buttons || page.id == .ready {
            VStack(spacing: 6) {
                if let onSeeAllControls {
                    Button(L10n.t(TutorialGuide.Copy.seeAllControls)) { onSeeAllControls() }
                        .buttonStyle(MLGlassPillButtonStyle())
                }
                if page.id == .ready {
                    Text(L10n.t(TutorialGuide.Copy.changeControlsAnyTime))
                        .font(.system(.footnote, design: .rounded))
                        .foregroundStyle(MLTheme.textSecondary)
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    private var dots: some View {
        HStack(spacing: 6) {
            ForEach(0..<pages.count, id: \.self) { idx in
                Circle()
                    .fill(Color.white.opacity(idx == pageIndex ? 1.0 : 0.24))
                    .frame(width: 6, height: 6)
            }
        }
        .accessibilityHidden(true)
    }

    private var navRow: some View {
        HStack(spacing: 10) {
            Button {
                turn(-1)
            } label: {
                Text(L10n.t(TutorialGuide.Copy.back))
                    .font(.system(.subheadline, design: .rounded, weight: .semibold))
                    .foregroundStyle(MLTheme.cyanAccent)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 12)
            }
            .buttonStyle(.plain)
            .opacity(isFirst ? 0 : 1)
            .disabled(isFirst)

            Button {
                turn(1)
            } label: {
                Text(L10n.t(isLast ? TutorialGuide.Copy.done : TutorialGuide.Copy.next))
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(MLPrimaryButtonStyle(accent: MLTheme.cyanAccent, darkText: true))
            // Return turns the page, and on the last card closes (on the first Dive, starting it).
            .keyboardShortcut(.defaultAction)
        }
    }

    private var swipe: some Gesture {
        DragGesture(minimumDistance: 24)
            .onEnded { value in
                let dx = value.translation.width
                let dy = value.translation.height
                guard abs(dx) > 56, abs(dx) > abs(dy) * 1.6 else { return }
                turn(dx < 0 ? 1 : -1)
            }
    }

    private func turn(_ delta: Int) {
        let next = pageIndex + delta
        if next < 0 { return }
        if next >= pages.count {
            onClose()
            return
        }
        onPageTurn()
        withAnimation(.easeInOut(duration: 0.2)) {
            pageIndex = next
        }
        demoStart = Date()
        // A page turn by a button never takes the keys away from the card.
        cardFocused = true
    }
}

// MARK: - Home screen entry points

/// The round ? that opens the guide. It sits just above the Home screen's bottom deck.
public struct TutorialHelpButton: View {
    public let action: () -> Void

    public init(action: @escaping () -> Void) {
        self.action = action
    }

    public var body: some View {
        Button(action: action) {
            Image(systemName: "questionmark")
                .font(.system(size: 18, weight: .heavy, design: .rounded))
                .foregroundStyle(MLTheme.textPrimary)
                .frame(width: 44, height: 44)
                .background(Circle().fill(MLTheme.cardElevated))
                .overlay(Circle().strokeBorder(MLTheme.mintClean.opacity(0.6), lineWidth: 1.2))
                .shadow(color: Color.black.opacity(0.35), radius: 8, x: 0, y: 4)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(L10n.t(TutorialGuide.Copy.buttonLabel)))
    }
}

/// Shown on the first few launches: an offer, never a wall.
public struct TutorialOfferCard: View {
    public let onAccept: () -> Void
    public let onDecline: () -> Void

    public init(onAccept: @escaping () -> Void, onDecline: @escaping () -> Void) {
        self.onAccept = onAccept
        self.onDecline = onDecline
    }

    public var body: some View {
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text(L10n.t(TutorialGuide.Copy.offerTitle))
                    .font(.system(.subheadline, design: .rounded, weight: .heavy))
                    .foregroundStyle(MLTheme.mintClean)
                Text(L10n.t(TutorialGuide.Copy.offerBody))
                    .font(.system(.caption, design: .rounded))
                    .foregroundStyle(MLTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 4)
            Button {
                onDecline()
            } label: {
                Text(L10n.t(TutorialGuide.Copy.offerDecline))
                    .lineLimit(1)
                    .fixedSize()
            }
            .buttonStyle(MLGlassPillButtonStyle(tint: MLTheme.textSecondary))
            Button {
                onAccept()
            } label: {
                Text(L10n.t(TutorialGuide.Copy.offerAccept))
                    .lineLimit(1)
                    .fixedSize()
            }
            .buttonStyle(MLPrimaryButtonStyle(accent: MLTheme.mintClean, darkText: true))
        }
        .mlGlassCard(cornerRadius: 18, borderColor: MLTheme.mintClean.opacity(0.45), padding: 10)
    }
}

// MARK: - Real pictures of the game

/// Loads the guide's pictures from the bundled `guide` folder, once each.
enum TutorialGuideImages {
    private static let cache = NSCache<NSString, TutorialPlatformImage>()

    static func image(named name: String) -> Image? {
        let key = name as NSString
        if let hit = cache.object(forKey: key) {
            return wrap(hit)
        }
        let bundle = Bundle.main
        guard let url = bundle.url(forResource: name, withExtension: "jpg", subdirectory: "guide")
            ?? bundle.url(forResource: name, withExtension: "jpg") else {
            return nil
        }
        guard let loaded = load(url) else { return nil }
        cache.setObject(loaded, forKey: key)
        return wrap(loaded)
    }

    private static func load(_ url: URL) -> TutorialPlatformImage? {
        #if canImport(UIKit)
        return UIImage(contentsOfFile: url.path)
        #elseif canImport(AppKit)
        return NSImage(contentsOf: url)
        #endif
    }

    private static func wrap(_ image: TutorialPlatformImage) -> Image {
        #if canImport(UIKit)
        return Image(uiImage: image)
        #elseif canImport(AppKit)
        return Image(nsImage: image)
        #endif
    }
}

/// One real picture, filling whatever frame it is given.
struct TutorialPicture: View {
    let name: String

    var body: some View {
        if let image = TutorialGuideImages.image(named: name) {
            image
                .resizable()
                .scaledToFill()
        } else {
            Color(red: 0.027, green: 0.114, blue: 0.173)
        }
    }
}

/// The picture area of a card: a flipbook of real game frames, or the closing card's drawing.
struct TutorialDemoStage: View {
    let page: TutorialPage
    let start: Date
    let holdStill: Bool

    private static let shownWidth: CGFloat = 300
    private static let shownHeight: CGFloat = 169

    var body: some View {
        ZStack {
            if page.frames.isEmpty {
                drawing
            } else if holdStill {
                picture(page.frames[TutorialGuide.stillFrameIndex(count: min(3, page.frames.count))])
            } else {
                TimelineView(.animation(minimumInterval: 1.0 / 30.0)) { timeline in
                    flipbook(elapsed: timeline.date.timeIntervalSince(start))
                }
            }
        }
        .frame(width: Self.shownWidth, height: Self.shownHeight)
        .background(
            LinearGradient(
                colors: [
                    Color(red: 0.063, green: 0.251, blue: 0.369),
                    Color(red: 0.027, green: 0.114, blue: 0.173)
                ],
                startPoint: .top,
                endPoint: .bottom
            )
        )
        .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        .contentShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
    }

    private func picture(_ name: String) -> some View {
        TutorialPicture(name: name)
            .frame(width: Self.shownWidth, height: Self.shownHeight)
            .clipped()
    }

    /// Up to three real frames taking turns. A single frame simply drifts a little closer.
    private func flipbook(elapsed: Double) -> some View {
        let frames = Array(page.frames.prefix(3))
        let opacities = TutorialGuide.flipbookOpacities(count: frames.count, elapsedSec: elapsed)
        let drift = frames.count == 1 ? 1 + 0.07 * TutorialMotion.twinkle(elapsed / 18) : 1.0
        return ZStack {
            ForEach(Array(frames.enumerated()), id: \.offset) { index, name in
                let shown = index < opacities.count ? opacities[index] : 0
                picture(name)
                    .opacity(shown)
                    .zIndex(shown < 1 ? 1 : 0)
            }
        }
        .scaleEffect(CGFloat(drift))
    }

    private var drawing: some View {
        let scale = Self.shownWidth / 320
        return TimelineView(.animation(minimumInterval: 1.0 / 30.0, paused: holdStill)) { timeline in
            TutorialReadyScene(
                phase: holdStill
                    ? 0.25
                    : TutorialMotion.loopPhase(elapsedSec: timeline.date.timeIntervalSince(start), periodSec: 5.4)
            )
            .frame(width: 320, height: 180)
        }
        .scaleEffect(scale)
    }
}

// MARK: - Field-guide rows and the controls card

private struct TutorialRowView<Picture: View>: View {
    let name: String
    let tip: String
    let compact: Bool
    let picture: Picture

    init(name: String, tip: String, compact: Bool, @ViewBuilder picture: () -> Picture) {
        self.name = name
        self.tip = tip
        self.compact = compact
        self.picture = picture()
    }

    var body: some View {
        HStack(spacing: 11) {
            picture
            VStack(alignment: .leading, spacing: 1) {
                Text(L10n.t(name))
                    .font(.system(size: compact ? 13 : 15, weight: .bold, design: .rounded))
                    .foregroundStyle(MLTheme.textPrimary)
                Text(L10n.t(tip))
                    .font(.system(size: compact ? 11.5 : 13, weight: .regular, design: .rounded))
                    .foregroundStyle(MLTheme.textSecondary)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 0)
        }
        .padding(.vertical, compact ? 3 : 5)
        .padding(.leading, 6)
        .padding(.trailing, 10)
        .background(
            RoundedRectangle(cornerRadius: 15, style: .continuous)
                .fill(Color.white.opacity(0.06))
        )
    }
}

/// Key or button names drawn as keycaps (also the Controls screen's chips, K2). A text style, so the
/// keycaps grow with the player's text size.
struct TutorialKeycaps: View {
    private let slots: [StageLegend.Keycap]

    init(keys: [String]) {
        slots = keys.map { StageLegend.Keycap(label: $0) }
    }

    /// Keycaps from the live table (2.5): a controller button shows the controller's own symbol when
    /// it has one, read by its name.
    init(slots: [StageLegend.Keycap]) {
        self.slots = slots
    }

    var body: some View {
        let choice = ControlLegendProvider.padGlyphs
        ForEach(Array(slots.enumerated()), id: \.offset) { _, cap in
            Group {
                if let symbol = cap.token.flatMap({ PadGlyphProvider.symbolName($0, choice: choice) }) {
                    Image(systemName: symbol).accessibilityLabel(cap.label)
                } else {
                    Text(cap.label)
                }
            }
                .font(.system(.caption, design: .rounded, weight: .bold))
                .foregroundStyle(Color.white)
                .padding(.horizontal, 7)
                .padding(.vertical, 3)
                .background(
                    RoundedRectangle(cornerRadius: 6, style: .continuous)
                        .fill(Color.white.opacity(0.12))
                )
                .overlay(
                    RoundedRectangle(cornerRadius: 6, style: .continuous)
                        .strokeBorder(Color.white.opacity(0.30), lineWidth: 1)
                )
        }
    }
}

/// A small copy of the real on-screen control (see `ArcadeHudView`), or its keys on a keyboard. The
/// Controls screen draws its Touch picture with it (K2).
struct TutorialButtonPicture: View {
    let action: TutorialButtonAction
    let scheme: TutorialInputScheme
    /// The scrub mode in force for the scheme's class (DESIGN-212 G1, §4.3: every caller states it);
    /// the Touch picture never reads it.
    let scrubMode: ScrubMode
    /// Swap sticks for the controller's move keycap, from the caller (F5.4).
    let swapSticks: Bool

    var body: some View {
        let keys = StageLegend.tutorialKeycapSlots(TutorialGuide.buttonCaps(for: action, scrubMode: scrubMode), scheme: scheme,
                                                   ControlLegendProvider.context(scheme: .wasd), swapSticks: swapSticks)
        if keys.isEmpty {
            replica
        } else {
            VStack(spacing: 3) {
                HStack(spacing: 3) {
                    TutorialKeycaps(slots: Array(keys.prefix(4)))
                }
                if keys.count > 4 {
                    HStack(spacing: 3) {
                        TutorialKeycaps(slots: Array(keys.dropFirst(4)))
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var replica: some View {
        switch action {
        case .move:
            ZStack {
                Circle()
                    .fill(MLTheme.cardBg)
                    .overlay(Circle().strokeBorder(MLTheme.cyanAccent.opacity(0.32), lineWidth: 1.2))
                    .frame(width: 46, height: 46)
                Circle()
                    .fill(MLTheme.cyanAccent.opacity(0.85))
                    .frame(width: 19, height: 19)
            }
        case .floss:
            Image(systemName: "line.diagonal.arrow")
                .font(.system(size: 17, weight: .heavy))
                .foregroundStyle(MLTheme.deepOcean)
                .frame(width: 44, height: 44)
                .background(
                    Circle().fill(
                        LinearGradient(
                            colors: [MLTheme.fluorapatiteGold, MLTheme.cyanAccent],
                            startPoint: .topLeading,
                            endPoint: .bottomTrailing
                        )
                    )
                )
        case .surge:
            Image(systemName: "drop.triangle.fill")
                .font(.system(size: 17, weight: .bold))
                .foregroundStyle(MLTheme.deepOcean)
                .frame(width: 44, height: 44)
                .background(Circle().fill(MLTheme.mintClean))
                .overlay(Circle().strokeBorder(Color.white, lineWidth: 1.6))
        case .scan:
            Image(systemName: "waveform.path.ecg")
                .font(.system(size: 16, weight: .bold))
                .foregroundStyle(MLTheme.discloseMagenta)
                .frame(width: 44, height: 44)
                .background(Circle().fill(MLTheme.cardElevated))
                .overlay(Circle().strokeBorder(MLTheme.discloseMagenta.opacity(0.55), lineWidth: 1.4))
        case .pause:
            Image(systemName: "pause.circle.fill")
                .font(.system(size: 30))
                .foregroundStyle(MLTheme.textPrimary)
                .frame(width: 44, height: 44)
        }
    }
}

// MARK: - The closing card's drawing

/// A happy tooth, and the ? that brings the guide back. Laid out on a 320 x 180 board.
/// The closing card's tooth: a molar on two tapered roots, in the card's 320 by 180 space (the same
/// eight curves as the web card).
private struct TutorialToothShape: Shape {
    func path(in rect: CGRect) -> Path {
        var p = Path()
        func curve(_ c1x: CGFloat, _ c1y: CGFloat, _ c2x: CGFloat, _ c2y: CGFloat, _ x: CGFloat, _ y: CGFloat) {
            p.addCurve(to: CGPoint(x: x, y: y), control1: CGPoint(x: c1x, y: c1y), control2: CGPoint(x: c2x, y: c2y))
        }
        p.move(to: CGPoint(x: 160, y: 43.84))
        curve(179.84, 26.48, 204.64, 28.96, 213.32, 51.28)
        curve(222, 71.12, 207.12, 86, 197.2, 100.88)
        curve(192.24, 118.24, 189.76, 143.04, 179.84, 143.04)
        curve(169.92, 143.04, 169.92, 105.84, 160, 105.84)
        curve(150.08, 105.84, 150.08, 143.04, 140.16, 143.04)
        curve(130.24, 143.04, 127.76, 118.24, 122.8, 100.88)
        curve(112.88, 86, 98, 71.12, 106.68, 51.28)
        curve(115.36, 28.96, 140.16, 26.48, 160, 43.84)
        p.closeSubpath()
        return p
    }
}

private struct TutorialReadyScene: View {
    let phase: Double

    private static let tooth = Color(red: 0.957, green: 0.984, blue: 1.0)
    private static let ink = Color(red: 0.043, green: 0.165, blue: 0.239)
    private static let shade = Color(red: 0.275, green: 0.412, blue: 0.529)
    private static let sparkle = Color(red: 0.992, green: 0.902, blue: 0.541)

    var body: some View {
        let badge = 1 + 0.14 * TutorialMotion.twinkle(phase * 3)
        return ZStack {
            TutorialToothShape()
                .fill(LinearGradient(stops: [
                    .init(color: Self.tooth, location: 0),
                    .init(color: Color(red: 0.902, green: 0.937, blue: 0.965), location: 0.5),
                    .init(color: Color(red: 0.663, green: 0.753, blue: 0.824), location: 1),
                ], startPoint: UnitPoint(x: 0.5, y: 26.48 / 180), endPoint: UnitPoint(x: 0.5, y: 143.04 / 180)))
            TutorialToothShape()
                .fill(RadialGradient(stops: [
                    .init(color: Self.shade.opacity(0), location: 0.45),
                    .init(color: Self.shade.opacity(0.38), location: 1),
                ], center: UnitPoint(x: 0.5, y: 80.0 / 180), startRadius: 0, endRadius: 77))
            TutorialToothShape()
                .stroke(Color(red: 0.271, green: 0.396, blue: 0.506).opacity(0.55), lineWidth: 1.6)
            Circle().fill(Self.ink).frame(width: 9, height: 9).position(x: 143, y: 68)
            Circle().fill(Self.ink).frame(width: 9, height: 9).position(x: 177, y: 68)
            Path { path in
                path.move(to: CGPoint(x: 144, y: 84))
                path.addQuadCurve(to: CGPoint(x: 176, y: 84), control: CGPoint(x: 160, y: 98))
            }
            .stroke(Self.ink, style: StrokeStyle(lineWidth: 4, lineCap: .round))
            twinkle(x: 84, y: 50, size: 18, glow: TutorialMotion.twinkle(phase * 3))
            twinkle(x: 238, y: 112, size: 15, glow: TutorialMotion.twinkle(phase * 3 + 0.33))
            twinkle(x: 92, y: 124, size: 12, glow: TutorialMotion.twinkle(phase * 3 + 0.66))
            Text("?")
                .font(.system(size: 22, weight: .heavy, design: .rounded))
                .foregroundStyle(Color.white)
                .frame(width: 34, height: 34)
                .background(Circle().fill(Color(red: 0.008, green: 0.518, blue: 0.780)))
                .overlay(Circle().stroke(Color.white.opacity(0.9), lineWidth: 2))
                .scaleEffect(CGFloat(badge))
                .position(x: 240, y: 44)
        }
    }

    private func twinkle(x: CGFloat, y: CGFloat, size: CGFloat, glow: Double) -> some View {
        let g = min(1, max(0, glow))
        return FiveStarShape()
            .fill(Self.sparkle)
            .frame(width: size, height: size)
            .scaleEffect(CGFloat(0.45 + 0.65 * g))
            .opacity(0.25 + 0.75 * g)
            .position(x: x, y: y)
    }
}
