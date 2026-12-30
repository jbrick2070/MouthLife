import MouthLifeCore
import SwiftUI
#if os(macOS)
import AppKit
#endif

/// What to play: one city's finale, the ending alone, or the last city followed by the ending.
public struct CityFinaleRequest: Equatable, Identifiable, Sendable {
    public enum Kind: Sendable {
        case city, ending, cityThenEnding
    }

    public let id = UUID()
    public let kind: Kind
    /// Campaign index (0...4) of the city just cleaned; ignored for `.ending`.
    public let worldIndex: Int
    public let bonusHostId: String?
    public let inlays: HydraInlays
    /// Display medals can include a bonus in a borrowed slot. Only campaign clears count toward the summit.
    public let campaign: [MolarFinish]
    public let finishes: [MolarFinish]
    public let reducedMotion: Bool
    /// The picture quality when the show starts: the low tier keeps the pushed-out drawing, the others
    /// stand the 3D models in the city's ending where it has them (docs/apple-models-plan.md, S4).
    public let qualityTier: QualityTier

    public init(kind: Kind, worldIndex: Int, finishes: [MolarFinish], reducedMotion: Bool, qualityTier: QualityTier = .ultra, bonusHostId: String? = nil,
                inlays: HydraInlays = HydraInlays(), campaign: [MolarFinish]? = nil) {
        self.kind = kind
        self.worldIndex = worldIndex
        self.bonusHostId = bonusHostId
        self.inlays = inlays
        self.finishes = finishes
        self.campaign = campaign ?? finishes
        self.reducedMotion = reducedMotion
        self.qualityTier = qualityTier
    }
}

// MARK: - Prepared drawings

/// One drawing line's worth of shapes, filled in one go so neighbouring triangles never show seams.
struct FinaleRun {
    let path: Path
    let layer: FinaleLayer
    let cx: Double
    let color: SIMD3<Double>
    let top: SIMD3<Double>?
    let minY: Double
    let maxY: Double
    let group: Int
}

struct FinaleCityModel {
    let art: CityArt
    let plan: CityFinalePlan
    let runs: [FinaleRun]
    let emblem: [FinaleRun]
    let targets: [CityFinale.EmblemTarget]
    let cityName: String
    let hostName: String
    let hostRole: String
    let skin: SIMD3<Double>
    let accent: SIMD3<Double>
    let people: Int
}

func finaleRGB(_ hex: UInt32) -> SIMD3<Double> {
    SIMD3(Double((hex >> 16) & 255) / 255, Double((hex >> 8) & 255) / 255, Double(hex & 255) / 255)
}

func finaleRGB(_ hex: String) -> SIMD3<Double> {
    finaleRGB(UInt32(hex.dropFirst(), radix: 16) ?? 0xffffff)
}

/// A hex colour (sRGB) at an opacity.
func finaleHex(_ hex: UInt32, _ alpha: Double = 1) -> Color {
    finaleColor(finaleRGB(hex), alpha: alpha)
}

func finaleColor(_ c: SIMD3<Double>, level: Double = 1, flash: Double = 0, alpha: Double = 1) -> Color {
    func f(_ v: Double) -> Double {
        let lit = min(1, v * level)
        return min(1, lit + (1 - lit) * flash)
    }
    return Color(.sRGB, red: f(c.x), green: f(c.y), blue: f(c.z), opacity: alpha)
}

@MainActor
enum FinaleModels {
    private static var cache: [String: FinaleCityModel] = [:]
    private static var moteCache: [Int: [CityFinale.StardustMote]] = [:]

    /// A swarm kind's motes for the flat drawing, built once.
    static func motes(_ kind: CityFinale.StardustKind) -> [CityFinale.StardustMote] {
        let key = kind.seed * 1000 + kind.count
        if let hit = moteCache[key] { return hit }
        let built = CityFinale.stardustMotes(kind)
        moteCache[key] = built
        return built
    }

    static func city(_ index: Int, bonusHostId: String? = nil) -> FinaleCityModel? {
        guard CityFinale.hostIds.indices.contains(index) else { return nil }
        let hostId = bonusHostId ?? CityFinale.hostIds[index]
        if let hit = cache[hostId] { return hit }
        guard let art = CitySkyline.art(forHost: hostId),
              let plan = art.finale,
              let host = HostsAndHistory.host(byId: hostId)
        else { return nil }
        var name = host.city
        if let paren = name.range(of: " (") { name = String(name[..<paren.lowerBound]) }
        let model = FinaleCityModel(
            art: art,
            plan: plan,
            runs: buildRuns(art.skyline),
            emblem: buildRuns(art.emblem),
            targets: CityFinale.emblemTargets(art.emblem),
            cityName: name,
            hostName: host.hostName,
            hostRole: host.hostRole,
            skin: finaleRGB(host.hostSkinToneHex),
            accent: finaleRGB(host.hostAccentHex),
            people: host.hostName.contains("&") ? 2 : 1
        )
        cache[hostId] = model
        return model
    }

    static func buildRuns(_ pieces: [SkylinePiece]) -> [FinaleRun] {
        var runs: [FinaleRun] = []
        var path = Path()
        var current: SkylinePiece?
        var lo = Double.infinity
        var hi = -Double.infinity
        func close() {
            guard let p = current else { return }
            let span = CitySkyline.pieceSpanY(p)
            runs.append(FinaleRun(
                path: path,
                layer: !p.isLight ? .scenery : (p.topColorHex != nil ? .sky : .light),
                cx: (lo + hi) / 2,
                color: finaleRGB(p.colorHex),
                top: p.topColorHex.map { finaleRGB($0) },
                minY: span.minY,
                maxY: span.maxY,
                group: p.group
            ))
        }
        for piece in pieces {
            if current == nil || piece.order != current!.order || piece.group != current!.group {
                close()
                current = piece
                path = Path()
                lo = .infinity
                hi = -.infinity
            }
            let t = piece.triangles
            var i = 0
            while i + 5 < t.count {
                path.move(to: CGPoint(x: t[i], y: t[i + 1]))
                path.addLine(to: CGPoint(x: t[i + 2], y: t[i + 3]))
                path.addLine(to: CGPoint(x: t[i + 4], y: t[i + 5]))
                path.closeSubpath()
                i += 6
            }
            var k = 0
            while k < t.count {
                lo = min(lo, t[k])
                hi = max(hi, t[k])
                k += 2
            }
        }
        close()
        return runs
    }
}

// MARK: - Clock: time, notes, skipping

@MainActor
final class FinaleClock {
    /// The show's time: begun, paused, jumped (pure and tested: MouthLifeCore.FinaleShowTime).
    private var show: FinaleShowTime
    private var lastT = -1.0
    private var noteIdx = 0
    private var finished = false
    private var notes: [FinaleNote]
    let cityLength: Double
    let total: Double
    let worldIndex: Int
    let bonusHostId: String?
    private let reducedMotion: Bool
    /// Bonus cities borrow a visual slot, so their songs follow a separate index.
    private let cityTrackIndex: Int?
    /// Whose song is playing: the city's recording index, -1 for the ending, nil for none.
    private var trackPart: Int?
    /// The same clock for the 3D scene's render thread.
    let sceneClock = FinaleSceneClock()
    var onDone: () -> Void = {}
    /// Told when the show pauses or carries on.
    var onHeld: ((Bool) -> Void)?

    init(request: CityFinaleRequest) {
        let hasCity = request.kind != .ending
        let hasEnding = request.kind != .city
        worldIndex = request.worldIndex
        bonusHostId = request.bonusHostId
        reducedMotion = request.reducedMotion
        cityLength = hasCity ? CityFinale.end : 0
        total = cityLength + (hasEnding ? CityFinale.Ending.end : 0)
        show = FinaleShowTime(cityLength: cityLength, total: total)
        sceneClock.setLast(show.lastDrawnTime)
        // With a recorded song for a part, only the score's sound effects play over it (and, in the
        // ending, the lullaby that starts where the song ends).
        let trackIndex = CityRecordings.finaleIndex(slot: request.worldIndex, bonusHostId: request.bonusHostId)
        cityTrackIndex = trackIndex
        let cityHasTrack = hasCity && (trackIndex.map { NativeSoundEngine.shared.hasFinaleTrack($0) } ?? false)
        let endingHasTrack = hasEnding && NativeSoundEngine.shared.hasFinaleTrack(-1)
        var all: [FinaleNote] = []
        if hasCity, let city = FinaleModels.city(request.worldIndex, bonusHostId: request.bonusHostId) {
            all += CityFinale.notes(city.plan, finishes: request.finishes, slotIndex: request.worldIndex, reducedMotion: request.reducedMotion, campaign: request.campaign)
                .filter { !cityHasTrack || CityFinale.effectVoices.contains($0.voice) }
        }
        if hasEnding {
            // gold in every city: every piece Pristine, which earns the surprise
            let allGold = request.finishes.count == CityFinale.campaignPieces && request.finishes.allSatisfy { $0 == .pristine }
            let offset = cityLength
            all += CityFinale.endingNotes(CityFinale.campaignPlans(), allGold: allGold)
                .filter { !endingHasTrack || CityFinale.endingNotePlaysOverSong($0) }
                .map { FinaleNote(t: $0.t + offset, voice: $0.voice, midi: $0.midi, dur: $0.dur, vel: $0.vel, pan: $0.pan) }
        }
        notes = all.enumerated().sorted { a, b in a.element.t == b.element.t ? a.offset < b.offset : a.element.t < b.element.t }.map(\.element)
    }

    /// How long before time 0 the show begins, with its opening flight (0: there is none).
    var lead: Double { show.lead }

    /// The stage is built: the show begins with its opening flight, `lead` seconds before time 0, which has notes of its own.
    func setLead(_ lead: Double) {
        guard !show.started, lead > 0, show.lead == 0, let city = FinaleModels.city(worldIndex, bonusHostId: bonusHostId) else { return }
        show.lead = lead
        notes = FinaleTour.notes(tonic: city.plan.tonic, lead: lead, reducedMotion: reducedMotion) + notes
        sceneClock.wait(at: -lead)
    }

    /// Whether the show has begun (its clock runs, its notes and song play).
    var started: Bool { show.started }
    /// The app is away (in the background, hidden or minimised): a show that has not begun waits
    /// for it to come back. Kept here, on the class, so a closure never reads a stale copy.
    var appAway = false
    /// A call or Siri has the sound: a show that has not begun waits for it to end, too.
    var interrupted = false
    /// The finale's screen has gone: nothing may start after this (a late prepare or timeout).
    var closed = false
    /// The show's time at the last try to start a song that would not start (muted, or the sound
    /// still interrupted); tried again a second later.
    private var lastTrackTryT = -Double.infinity

    func time(at date: Date) -> Double {
        show.time(at: date)
    }

    /// The time to draw, held on the last moment once the show is over.
    func drawnTime(at date: Date) -> Double {
        show.drawnTime(at: date)
    }

    /// The app went away (to the background, or a call or Siri took the sound): the show, its song
    /// and its notes hold still until `resume`. The owner's choice (29 November): a show interrupted
    /// carries on from the same moment, fully in step, rather than skipping ahead.
    func pause(at date: Date) {
        guard !finished, show.pause(at: date) else { return }
        sceneClock.freeze(at: show.time(at: date))
        NativeSoundEngine.shared.holdFinaleTrack()
        onHeld?(true)
    }

    /// Back on screen: the show carries on from where it paused, with its song from the same moment.
    func resume(at date: Date) {
        guard show.resume(at: date), let start = show.start else { return }
        onHeld?(false)
        sceneClock.setStart(start)
        if trackPart != nil {
            trackPart = nil
            startDueTrack(at: time(at: date))
        }
    }

    private func startDueTrack(at t: Double) {
        guard let cityTrackIndex, let due = show.dueTrack(at: t, worldIndex: cityTrackIndex) else { return }
        startTrack(due.part, offset: due.offset, at: t)
    }

    /// Test builds only (`--finale-hold=<seconds>`): the show begins held still at this moment of its
    /// timeline, with no song and no notes, so a screenshot shows exactly that moment.
    @MainActor static var testHoldAt: Double?

    /// Test builds only (`--finale-stats`): SceneKit's own readout of frame rate, draw calls and triangles
    /// over the show.
    @MainActor static var testShowsStatistics = false

    /// The show starts now: its clock, and its song (the city's, or the ending's).
    func begin() {
        let now = Date()
        show.begin(at: now)
        if let start = show.start { sceneClock.setStart(start) }
        lastT = -lead - 1
        if let hold = Self.testHoldAt {
            show.jump(toTime: hold, at: now)
            if let start = show.start { sceneClock.setStart(start) }
            show.pause(at: now)
            sceneClock.freeze(at: hold)
            return
        }
        // after an opening flight `advance` starts the song, at time 0
        if lead == 0 { startDueTrack(at: 0) }
    }

    /// Starts a part's song. A song that could not start yet (muted, or the sound still interrupted
    /// after a call) is tried again from `advance` a second later, so a show never carries on silent.
    private func startTrack(_ part: Int, offset: Double, at t: Double) {
        guard trackPart != part else { return }
        lastTrackTryT = t
        if NativeSoundEngine.shared.playFinaleTrack(part, offset: offset) { trackPart = part }
    }

    /// The sound engine was rebuilt: the once-a-second retry in `advance` starts the song again.
    func songWasDropped() {
        trackPart = nil
    }

    func stopTrack() {
        trackPart = nil
        NativeSoundEngine.shared.stopFinaleTrack()
    }

    func skipAfter(at t: Double) -> Double {
        t < cityLength ? CityFinale.skipAfter - lead : cityLength + CityFinale.Ending.skipAfter
    }

    func advance(to date: Date) {
        guard started, !finished, !show.paused else { return }
        let t = time(at: date)
        if t >= total {
            finish()
            return
        }
        // After a stall only the last moment's notes play, never a pile-up.
        let recent = max(lastT - 0.05, t - 0.25)
        var due: [FinaleNote] = []
        while noteIdx < notes.count && notes[noteIdx].t <= t {
            if notes[noteIdx].t >= recent { due.append(notes[noteIdx]) }
            noteIdx += 1
        }
        if !due.isEmpty {
            NativeSoundEngine.shared.playFinaleNotes(due)
            for n in due {
                if n.voice == .boom { HapticsEngine.shared.playFinaleTap(intensity: Float(0.4 + n.vel * 0.6), sharpness: 0.25) }
                // (the opening flight's little bells are only heard)
                if n.voice == .marimba, n.t >= 0 { HapticsEngine.shared.playFinaleTap(intensity: 0.85, sharpness: 0.85) }
            }
        }
        // the last city's song hands over to the ending's
        // (the city's song is done: cleared first, so an ending song that cannot start yet falls to
        // the once-a-second retry below, not a new try every frame; Antigravity, 29 November)
        if let cityTrackIndex, trackPart == cityTrackIndex, cityLength > 0, total > cityLength, t >= cityLength {
            trackPart = nil
            startTrack(-1, offset: t - cityLength, at: t)
        }
        // a song that would not start yet: try again once a second
        if let cityTrackIndex, FinaleShowTime.shouldRetry(playingPart: trackPart, at: t, lastTryAt: lastTrackTryT),
           let due = show.dueTrack(at: t, worldIndex: cityTrackIndex),
           NativeSoundEngine.shared.hasFinaleTrack(due.part) {
            startTrack(due.part, offset: due.offset, at: t)
        }
        lastT = t
    }

    /// Skip jumps over the city's show to the ending, if there is one; otherwise ends.
    func skip(at date: Date) {
        guard !show.paused else { return }
        let t = time(at: date)
        // only once Skip shows; a skip anywhere in the city part goes on to the grand finale
        guard t >= skipAfter(at: t) else { return }
        if cityLength > 0 && t < cityLength && total > cityLength {
            show.jump(toTime: cityLength, at: date)
            if let start = show.start { sceneClock.setStart(start) }
            lastT = cityLength
            while noteIdx < notes.count && notes[noteIdx].t < cityLength { noteIdx += 1 }
            trackPart = nil
            startTrack(-1, offset: 0, at: cityLength)
            return
        }
        finish()
    }

    private func finish() {
        guard !finished else { return }
        finished = true
        stopTrack()
        onDone()
    }
}

// MARK: - The view

/// Plays a city's finale (see MouthLifeCore.CityFinale) over the frozen game, and the ending once
/// every city is clean. The web edition draws the same show in src/ui/CityFinaleOverlay.ts.
public struct CityFinaleView: View {
    public let request: CityFinaleRequest
    public let onDone: () -> Void
    @State private var clock: FinaleClock
    /// The show in 3D (SceneKit), built as the finale opens; the 2D layer draws over it.
    @State private var stage: FinaleScene3D?
    /// The stopped dive under the show has gone dark (from the moment the finale is asked for).
    @State private var dimmed = false
    /// When the finale was asked for, for the diary: how long the player waits before it moves.
    @State private var askedAt: TimeInterval = 0
    /// The show is paused (see `FinaleClock.onHeld`), so nothing on the overlay moves.
    @State private var held = false
    /// A finger is down on the show, and whether it landed on the GPU stardust (then it drives it).
    @State private var dragging = false
    @State private var touchHeld = false
    /// True while the show's drag gesture lives; SwiftUI resets it when the gesture ends *or is
    /// cancelled* (onEnded never runs then), and that reset lets go of the stardust.
    @GestureState private var fingerOn = false
    @Environment(\.scenePhase) private var scenePhase

    public init(request: CityFinaleRequest, onDone: @escaping () -> Void) {
        self.request = request
        self.onDone = onDone
        _clock = State(initialValue: FinaleClock(request: request))
    }

    public var body: some View {
        // The show fills the whole screen; the words keep clear of the notch and the home bar, so the
        // safe area is read here, before the content below ignores it.
        GeometryReader { outer in
            let insets = outer.safeAreaInsets
            // no faster than the 3D scene under it (60), and still while the show is held
            TimelineView(.animation(minimumInterval: 1.0 / 60, paused: held)) { context in
                let t = clock.drawnTime(at: context.date)
                GeometryReader { geo in
                    let painter = FinalePainter(request: request, size: geo.size, clock: clock)
                    ZStack {
                        // The dive stands still under the show while SceneKit prepares it, up to 1.7 s: a
                        // stopped picture looked like a stall (owner, 29 December 2026). It dims to night
                        // instead, and the show fades in from there.
                        Color(red: 0.012, green: 0.02, blue: 0.055)
                            .opacity(dimmed ? 1 : 0)
                            .allowsHitTesting(false)
                        if let stage {
                            FinaleSceneView(stage: stage, onReady: { beginWhenReady() })
                                .opacity(painter.coverAlpha(t))
                                .allowsHitTesting(false)
                        }
                        Canvas(opaque: false, colorMode: .nonLinear) { ctx, size in
                            clock.sceneClock.setSize(size)
                            // Until the 3D scene is ready (a moment, during the fade in) nothing is drawn.
                            guard stage != nil else { return }
                            FinalePainter(request: request, size: size, clock: clock).draw3DOverlay(&ctx, t: t)
                        }
                        .opacity(painter.coverAlpha(t))
                        // decoration only: touches go through to the show's own gesture
                        .allowsHitTesting(false)
                        words(painter: painter, t: t, size: geo.size, insets: insets)
                            .frame(width: geo.size.width, height: geo.size.height)
                            .clipped()
                    }
                }
                .onChange(of: context.date) { _, newDate in
                    clock.advance(to: newDate)
                }
            }
            .ignoresSafeArea()
            // on the full-screen view, in the same space as the canvas and its lens (the safe area
            // is ignored, so the strip under the home indicator takes taps too)
            .contentShape(Rectangle())
            // A finger on the show (the Skip button above takes its own taps first): on the GPU
            // stardust round the finished tooth it parts the motes, a slow drag pulls a ribbon and the
            // touch itself taps a burst; the closed-form swarm keeps its tap-to-scatter.
            .gesture(
                DragGesture(minimumDistance: 0, coordinateSpace: .local)
                    .updating($fingerOn) { _, on, _ in on = true }
                    .onChanged { value in
                        if !dragging {
                            dragging = true
                            // A finger means the player is back: iOS does not promise to say that
                            // an interruption ended, so it must not hold the show for good.
                            if clock.interrupted {
                                // the sound first: the song cannot restart while it is still held
                                NativeSoundEngine.shared.endInterruption()
                                clock.interrupted = false
                                carryOn()
                            }
                            touchBegan(at: value.location)
                        } else if touchHeld {
                            stage?.touchMailbox.move(value.location)
                        }
                    }
                    .onEnded { _ in releaseTouch() }
            )
        }
        .contentShape(Rectangle())
        .onAppear {
            clock.onDone = onDone
            clock.onHeld = { held = $0 }
            NativeSoundEngine.shared.setFinaleDucked(true)
            withAnimation(.easeInOut(duration: 0.6)) { dimmed = true }
            askedAt = ProcessInfo.processInfo.systemUptime
            // Build the 3D scene first, then start the clock and the song together with the picture.
            if stage == nil {
                let request = request
                let sceneClock = clock.sceneClock
                Task.detached(priority: .userInitiated) {
                    let built = FinaleScene3D(request: request, clock: sceneClock)
                    await MainActor.run {
                        clock.setLead(built.tourLead)
                        stage = built
                        crumb(built.stardustDiary)
                        if !built.modelDiary.isEmpty { crumb(built.modelDiary) }
                        // The clock and song start once SceneKit has prepared the scene
                        // (FinaleSceneView's onReady), so the first frame is smooth; if that takes
                        // too long, they start anyway.
                        DispatchQueue.main.asyncAfter(deadline: .now() + Self.prepareTimeoutSec) {
                            beginWhenReady()
                        }
                    }
                }
            } else {
                clock.begin()
            }
        }
        .onDisappear {
            clock.closed = true
            releaseTouch()
            clock.stopTrack()
        }
        .onChange(of: fingerOn) { _, on in
            if !on { releaseTouch() }
        }
        // A brief inactive spell (a banner, Control Centre) keeps the finger and the show; going
        // away lets go and pauses the show, which resumes from the same moment on return.
        .onChange(of: scenePhase) { _, phase in
            if phase == .background {
                releaseTouch()
                clock.appAway = true
                clock.pause(at: Date())
            } else if phase == .active {
                #if os(macOS)
                // a scene can turn active while the app is still hidden or minimised
                macAwayChanged()
                #else
                // back on screen: a call or Siri that held the show is over for it (the sound
                // engine forgets its interruption here too, `resumeFromForeground`)
                clock.appAway = false
                clock.interrupted = false
                carryOn()
                #endif
            }
        }
        // A call or Siri: the same pause, and the show resumes when the sound comes back (if the
        // app is on screen; otherwise when it returns).
        .onReceive(NotificationCenter.default.publisher(for: .mouthLifeAudioInterruption)) { note in
            if note.userInfo?["began"] as? Bool == true {
                clock.interrupted = true
                clock.pause(at: Date())
            } else {
                clock.interrupted = false
                if !clock.appAway { carryOn() }
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: .mouthLifeAudioReset)) { _ in clock.songWasDropped() }
        #if os(macOS)
        // Hidden (Cmd-H) or minimised: the show pauses and carries on when the window is back.
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didHideNotification)) { _ in macAwayChanged() }
        .onReceive(NotificationCenter.default.publisher(for: NSWindow.didMiniaturizeNotification)) { _ in macAwayChanged() }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didUnhideNotification)) { _ in macAwayChanged() }
        .onReceive(NotificationCenter.default.publisher(for: NSWindow.didDeminiaturizeNotification)) { _ in macAwayChanged() }
        #endif
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(L10n.t(request.kind == .ending ? "Starlight Sparkle" : (FinaleModels.city(request.worldIndex, bonusHostId: request.bonusHostId)?.cityName ?? ""))))
    }

    #if os(macOS)
    /// Hidden or minimised, read from the app's state (so hide-then-unhide while minimised still
    /// counts as away): the show pauses, and carries on once the window is really back.
    private func macAwayChanged() {
        let away = NativeSoundEngine.macAppIsAway
        clock.appAway = away
        if away {
            releaseTouch()
            clock.pause(at: Date())
        } else {
            carryOn()
        }
    }
    #endif

    /// Nothing holds the show any more: it carries on from where it paused, or starts if it had not.
    private func carryOn() {
        if clock.started { clock.resume(at: Date()) } else { beginWhenReady() }
    }

    /// How long the show waits for SceneKit to prepare the scene before starting anyway.
    private static let prepareTimeoutSec = 1.5

    /// Starts the show's clock and song, once: when the scene is prepared, or at the timeout.
    private func beginWhenReady() {
        // Not while the app is away or a call has the sound: it starts when that is over.
        guard !clock.started, !clock.closed, stage != nil, !clock.appAway, !clock.interrupted else { return }
        crumb(#"the show begins \#(Int(((ProcessInfo.processInfo.systemUptime - askedAt) * 1000).rounded())) ms after the finale was asked for"#)
        clock.begin()
    }

    /// How much higher a city's name stands in the grand ending on an upright screen, under its larger tooth (3D only).
    private func creditUp(_ size: CGSize) -> Double {
        stage == nil ? 0 : FinaleFraming.credits.nameUp * FinaleFraming.tallness(Double(size.width / max(1, size.height)))
    }

    /// A finger lands on the show. On the GPU stardust (the ending, once the tooth's swarm has
    /// gathered, within the touch gate of the tooth: StardustSim.touchRay, the web's rule) it is
    /// handed to the render thread through the scene's mailbox until it lifts. In the last scene a
    /// tap on the finished tooth also scatters the closed-form swarm (shown if the GPU one latched),
    /// which swims back over 1.5 s. Either way one light tick; nothing with Reduce Motion, where the
    /// motes hold still. The web's CityFinaleOverlay.onTap and onStardustDown.
    private func touchBegan(at location: CGPoint) {
        let e = clock.time(at: Date()) - clock.cityLength
        guard request.kind != .city, !request.reducedMotion else { return }
        let size = clock.sceneClock.now().size
        let lens = FinaleLens(
            Finale3D.endingCamera(e, reducedMotion: false), width: Double(size.width), height: Double(size.height),
            framing: FinaleFraming.ending(t: e, aspect: Double(size.width / max(1, size.height)))
        )
        let place = CityFinale.endingMolarPlace(e, reducedMotion: false)
        var pose = FinaleLook.molarPose(cx: place.x, cy: place.y, scale: place.scale, t: e, faceTilt: FinaleLook.faceTilt(e, allGold: true), turn: true, reducedMotion: false)
        var tick = false
        if let stage, stage.stardustTouchable, e >= StardustSim.touchWindow.from, e < StardustSim.touchWindow.to {
            if CityFinale.endingCredit(e).index >= 0 {
                let pinned = FinaleLook.pinnedToView(lens, x: place.x, y: place.y, scale: place.scale)
                pose.position = pinned.position
                pose.scale = pinned.scale
            }
            if StardustSim.touchRay(Double(location.x), Double(location.y), camera: StardustSim.Camera(lens), pose: StardustSim.Pose(pose)).inside {
                stage.touchMailbox.begin(location)
                touchHeld = true
                tick = true
            }
        }
        let complete = request.finishes.count == CityFinale.campaignPieces && request.finishes.allSatisfy { $0 != .empty }
        if complete, e >= CityFinale.Ending.finaleStart, e < CityFinale.Ending.end {
            let anchor = pose.faceAnchor()
            if let a = lens.project(anchor.center), let b = lens.project(anchor.side),
               hypot(Double(location.x) - a.x, Double(location.y) - a.y) <= max(60, hypot(b.x - a.x, b.y - a.y) * 2.4) {
                clock.sceneClock.setScatter(e)
                tick = true
            }
        }
        if tick { HapticsEngine.shared.playFinaleTap(intensity: 0.35, sharpness: 0.55) }
    }

    /// The finger lifted, was cancelled, the show was skipped or left, or the app went inactive:
    /// nothing stays held.
    private func releaseTouch() {
        dragging = false
        touchHeld = false
        stage?.touchMailbox.end()
    }

    // MARK: Words on screen

    private func fade(_ on: Bool, from: Double, to: Double, t: Double) -> Double {
        guard on else { return 0 }
        return CityFinale.smooth01((t - from) / 0.4) * (1 - CityFinale.smooth01((t - (to - 0.4)) / 0.4))
    }

    @ViewBuilder
    private func words(painter: FinalePainter, t: Double, size: CGSize, insets: EdgeInsets) -> some View {
        let inCity = request.kind != .ending && t < clock.cityLength
        let e = t - clock.cityLength
        let finish = request.worldIndex < request.finishes.count ? request.finishes[request.worldIndex] : .clean
        let pieces = request.finishes.filter { $0 != .empty }.count
        let allGold = painter.allGold
        let city = FinaleModels.city(request.worldIndex, bonusHostId: request.bonusHostId)

        let skipShown = t >= clock.skipAfter(at: t)
        let lineWidth = max(0, size.width - 32)
        // Every line hangs off a base exactly the size of the screen, so a long city name in a long
        // language can never push the others (or the Skip button) out of place.
        Color.clear
            .frame(width: size.width, height: size.height)
            .overlay(alignment: .top) {
            VStack(spacing: 6) {
                if inCity, let city {
                    Text(L10n.t(city.cityName).uppercased())
                        .font(.system(size: min(54, max(28, size.width * 0.05)), weight: .black, design: .rounded))
                        .foregroundStyle(.white)
                        .lineLimit(2)
                        .minimumScaleFactor(0.5)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 16)
                        .opacity(fade(true, from: CityFinale.cityText.from, to: CityFinale.cityText.to, t: t))
                    Text(request.bonusHostId == nil ? L10n.t("Starlight Sparkle: \(pieces) of 5") : L10n.t("For the bold adventurer"))
                        .font(.system(size: 17, weight: .bold, design: .rounded))
                        .foregroundStyle(finaleHex(CityFinale.Look.caption))
                        .lineLimit(2)
                        .minimumScaleFactor(0.7)
                        .multilineTextAlignment(.center)
                        .opacity(fade(true, from: CityFinale.molarText.from, to: CityFinale.molarText.to, t: t))
                    badge(finish)
                        .opacity(fade(true, from: CityFinale.molarText.from + 0.3, to: CityFinale.molarText.to, t: t))
                } else if !inCity {
                    Text(L10n.t("Starlight Sparkle").uppercased())
                        .font(.system(size: min(54, max(28, size.width * 0.05)), weight: .black, design: .rounded))
                        .foregroundStyle(finaleHex(CityFinale.Look.title))
                        .lineLimit(2)
                        .minimumScaleFactor(0.5)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 16)
                        .opacity(fade(true, from: CityFinale.Ending.snap, to: CityFinale.Ending.creditsStart - 0.3, t: e))
                }
            }
            .frame(width: lineWidth)
            .shadow(color: .black.opacity(0.6), radius: 10, y: 2)
            .padding(.top, max(24, size.height * 0.06) + insets.top)
            .allowsHitTesting(false)
            }
            .overlay(alignment: .topLeading) {
            if inCity, let head = painter.hostHead(t: t) {
                let bubbleAlpha = fade(true, from: CityFinale.bubbleText.from, to: CityFinale.bubbleText.to, t: t)
                Text(L10n.t("Thank you!"))
                    .font(.system(size: 17, weight: .heavy, design: .rounded))
                    .foregroundStyle(Color(red: 0.06, green: 0.09, blue: 0.16))
                    .padding(.horizontal, 14)
                    .padding(.vertical, 8)
                    .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(.white))
                    .fixedSize()
                    .position(x: head.x + (painter.hostOnLeft ? 40 : -40), y: head.y - 22)
                    .opacity(bubbleAlpha)
                    .allowsHitTesting(false)
            }
            }
            .overlay(alignment: .top) {
            if !inCity {
                let credit = CityFinale.endingCredit(e)
                if credit.index >= 0, let c = FinaleModels.city(credit.index) {
                    VStack(spacing: 4) {
                        Text(L10n.t(c.cityName).uppercased())
                            .font(.system(size: min(44, max(24, size.width * 0.04)), weight: .black, design: .rounded))
                            .foregroundStyle(.white)
                            .lineLimit(2)
                            .minimumScaleFactor(0.5)
                            .multilineTextAlignment(.center)
                        Text(verbatim: c.hostName + " • " + L10n.t(c.hostRole))
                            .font(.system(size: 15, weight: .semibold, design: .rounded))
                            .multilineTextAlignment(.center)
                            .foregroundStyle(Color(red: 0.89, green: 0.91, blue: 0.94))
                    }
                    .frame(width: lineWidth)
                    .shadow(color: .black.opacity(0.7), radius: 10, y: 2)
                    // just under the molar and its swarm (on a tall phone that is lower than 30% down)
                    .padding(.top, max(size.height * 0.3, painter.sy(CityFinale.endingCreditTop + creditUp(size)) + 8))
                    .opacity(credit.alpha)
                    .allowsHitTesting(false)
                }
            }
            }
            .overlay(alignment: .bottom) {
            if !inCity {
                VStack(spacing: 8) {
                    Text(L10n.t("Thanks for playing!"))
                        .font(.system(size: 30, weight: .black, design: .rounded))
                        .foregroundStyle(.white)
                        .opacity(fade(true, from: CityFinale.Ending.finaleStart + 0.8, to: CityFinale.Ending.end - 0.5, t: e))
                    if allGold {
                        Text(L10n.t("Perfect smile!"))
                            .font(.system(size: 26, weight: .black, design: .rounded))
                            .foregroundStyle(finaleHex(CityFinale.Look.title))
                            .opacity(fade(true, from: CityFinale.Ending.face + 0.3, to: CityFinale.Ending.end - 0.5, t: e))
                    } else {
                        Text(L10n.t("Get gold in every city for a surprise."))
                            .font(.system(size: 16, weight: .semibold, design: .rounded))
                            .foregroundStyle(finaleHex(CityFinale.Look.caption))
                            .opacity(fade(true, from: CityFinale.Ending.face + 0.5, to: CityFinale.Ending.end - 0.5, t: e))
                    }
                }
                .multilineTextAlignment(.center)
                .frame(width: lineWidth)
                .shadow(color: .black.opacity(0.6), radius: 10, y: 2)
                .padding(.bottom, max(28, size.height * 0.07) + insets.bottom)
                .allowsHitTesting(false)
            }
            }
            .overlay(alignment: .bottom) {
            if inCity {
                let status = CityFinale.climbStatus(request.campaign)
                let line = status.left == 0
                    ? L10n.t("You made it to the top!")
                    : (status.left == 1 ? L10n.t("One more to the top!") : L10n.t("\(status.left) more to the top"))
                VStack(spacing: 6) {
                    Text(line)
                        .font(.system(size: 26, weight: .black, design: .rounded))
                        .foregroundStyle(finaleHex(CityFinale.Look.climbText))
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 16)
                        .padding(.vertical, 4)
                        .background(Capsule().fill(Color(red: 0.01, green: 0.02, blue: 0.09).opacity(0.62)))
                        .opacity(fade(true, from: CityFinale.climbText.from, to: CityFinale.climbText.to, t: t))
                    if status.left > 0, status.next >= 0, let next = FinaleModels.city(status.next) {
                        Text(L10n.t("Next stop: \(L10n.t(next.cityName))"))
                            .font(.system(size: 16, weight: .bold, design: .rounded))
                            .foregroundStyle(Color(red: 0.89, green: 0.91, blue: 0.94))
                            .multilineTextAlignment(.center)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 3)
                            .background(Capsule().fill(Color(red: 0.01, green: 0.02, blue: 0.09).opacity(0.55)))
                            .opacity(fade(true, from: CityFinale.climbText.from + 0.5, to: CityFinale.climbText.to, t: t))
                    }
                }
                .frame(width: lineWidth)
                .padding(.bottom, max(28, size.height * 0.07) + insets.bottom)
                .allowsHitTesting(false)
            }
            }
            .overlay(alignment: .topTrailing) {
            if skipShown {
                Button {
                    releaseTouch()
                    clock.skip(at: Date())
                } label: {
                    Text(L10n.t("Skip ›"))
                        .font(.system(size: 14, weight: .bold, design: .rounded))
                        .foregroundStyle(Color(red: 0.89, green: 0.91, blue: 0.94))
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                        .background(Capsule().fill(Color.black.opacity(0.42)))
                        .overlay(Capsule().strokeBorder(Color.white.opacity(0.3), lineWidth: 1))
                }
                .buttonStyle(.plain)
                .fixedSize()
                .padding(.top, 10 + insets.top)
                .padding(.trailing, 16 + insets.trailing)
            }
            }
    }

    /// The piece's pill: its finish's own highlight-to-shadow with dark ink; Pristine has a solid
    /// keyline and a pale glow (that glow, not a star, marks the top piece).
    private func badge(_ finish: MolarFinish) -> some View {
        let label: String
        switch finish {
        case .pristine: label = L10n.t("Pristine piece")
        case .polished: label = L10n.t("Polished piece")
        default: label = L10n.t("Clean piece")
        }
        let colors = CityFinale.finishColors(finish == .empty ? .clean : finish)
        let pristine = finish == .pristine
        return Text(label)
            .font(.system(size: 13, weight: .heavy, design: .rounded))
            .foregroundStyle(finaleHex(CityFinale.Look.ink))
            .padding(.horizontal, 12)
            .padding(.vertical, 4)
            .background(
                Capsule().fill(LinearGradient(
                    colors: [finaleHex(colors.light), finaleHex(colors.dark)],
                    startPoint: .top,
                    endPoint: .bottom
                ))
            )
            .overlay(Capsule().strokeBorder(finaleHex(CityFinale.Look.keyline), lineWidth: pristine ? 1 : 0))
            .shadow(color: finaleHex(CityFinale.Look.starlight, pristine ? 0.6 : 0), radius: 7)
    }
}

// MARK: - Painting

/// Draws one frame of the show. A plain value: everything comes from the request, the size and t.
@MainActor
struct FinalePainter {
    let request: CityFinaleRequest
    let size: CGSize
    let clock: FinaleClock
    let sparkDot = FinaleSparkDot()

    var w: Double { Double(size.width) }
    var h: Double { Double(size.height) }
    var unit: Double { min(w, h) / 2 }
    var rm: Bool { request.reducedMotion }
    var city: FinaleCityModel? { request.kind == .ending ? nil : FinaleModels.city(request.worldIndex, bonusHostId: request.bonusHostId) }
    /// Gold in every city: every piece Pristine (the surprise, and the Pristine body).
    var allGold: Bool { request.finishes.count == CityFinale.campaignPieces && request.finishes.allSatisfy { $0 == .pristine } }
    /// Every city is clean once this one is: the probe climbs to the top.
    var atTop: Bool { CityFinale.climbStatus(request.campaign).left == 0 }
    var hostOnLeft: Bool { city?.plan.hostOnLeft ?? true }

    func finish(_ i: Int) -> MolarFinish {
        i >= 0 && i < request.finishes.count ? request.finishes[i] : .empty
    }

    func sx(_ x: Double) -> Double { w / 2 + x * unit }
    func sy(_ y: Double) -> Double { h / 2 - y * unit }

    func coverAlpha(_ t: Double) -> Double {
        CityFinale.smooth01((t + clock.lead) / (request.kind == .ending ? CityFinale.Ending.fadeEnd : CityFinale.hushEnd - 0.2))
    }

    struct CityView {
        let s: Double
        let ox: Double
        let oy: Double
    }

    func cityView(cx: Double, viewW: Double) -> CityView {
        let s = max(w / viewW, h / 34)
        let halfVisible = w / s / 2
        let center = halfVisible >= 32 ? 32 : max(halfVisible - 2, min(66 - halfVisible, cx))
        return CityView(s: s, ox: w / 2 - center * s, oy: h * 0.84)
    }

    func draw(_ ctx: inout GraphicsContext, t: Double) {
        if request.kind != .ending && t < clock.cityLength {
            drawCity(&ctx, t: t)
        } else {
            drawEnding(&ctx, t: t - clock.cityLength)
        }
    }

    // MARK: Shared pieces

    func paintSky(_ ctx: inout GraphicsContext, t: Double) {
        let rect = Path(CGRect(x: 0, y: 0, width: w, height: h))
        ctx.fill(rect, with: .linearGradient(
            Gradient(stops: [
                .init(color: Color(red: 0.004, green: 0.012, blue: 0.047), location: 0),
                .init(color: Color(red: 0.031, green: 0.071, blue: 0.169), location: 0.62),
                .init(color: Color(red: 0.063, green: 0.114, blue: 0.239), location: 0.84),
                .init(color: Color(red: 0.012, green: 0.027, blue: 0.071), location: 1),
            ]),
            startPoint: .zero,
            endPoint: CGPoint(x: 0, y: h)
        ))
        for i in 0..<110 {
            let a = sin(Double(i) * 12.9898) * 43758.5453
            let b = sin(Double(i) * 78.233) * 12543.1234
            let x = (a - a.rounded(.down)) * w
            let y = (b - b.rounded(.down)) * h * 0.8
            let r = 0.6 + Double((i * 7) % 5) * 0.25
            let tw = rm ? 0.8 : 0.55 + 0.45 * sin(t * 1.7 + Double(i) * 1.7)
            ctx.fill(Path(CGRect(x: x, y: y, width: r, height: r)), with: .color(Color(red: 0.89, green: 0.91, blue: 0.94).opacity(tw * 0.85)))
        }
    }

    func paintCity(
        _ ctx: inout GraphicsContext,
        _ city: FinaleCityModel,
        view: CityView,
        tint: (FinaleRun) -> (level: Double, flash: Double),
        motionTime: (FinaleRun) -> Double?
    ) {
        ctx.fill(
            Path(CGRect(x: 0, y: view.oy, width: w, height: max(0, h - view.oy))),
            with: .linearGradient(
                Gradient(colors: [Color(red: 0.043, green: 0.075, blue: 0.141), Color(red: 0.008, green: 0.024, blue: 0.09)]),
                startPoint: CGPoint(x: 0, y: view.oy),
                endPoint: CGPoint(x: 0, y: h)
            )
        )
        for run in city.runs {
            let tn = tint(run)
            var glow = 1.0
            var transform = CGAffineTransform(translationX: view.ox, y: view.oy)
            if run.group > 0, run.group - 1 < city.art.motions.count {
                let motion = city.art.motions[run.group - 1]
                let state = CitySkyline.motionState(motion, timeSec: motionTime(run))
                let pivot = CitySkyline.motionPivot(motion)
                glow = state.glow
                let px = pivot?.x ?? 0
                let py = pivot?.y ?? 0
                transform = transform
                    .translatedBy(x: (px + state.dx) * view.s, y: -py * view.s)
                    .rotated(by: -state.angleRad)
                    .scaledBy(x: view.s, y: -view.s)
                    .translatedBy(x: -px, y: -py)
            } else {
                transform = transform.scaledBy(x: view.s, y: -view.s)
            }
            let level = run.layer == .scenery ? tn.level : tn.level * glow
            var c = ctx
            c.concatenate(transform)
            if let top = run.top {
                let blackTop = top.x + top.y + top.z < 0.02
                c.fill(run.path, with: .linearGradient(
                    Gradient(colors: [
                        finaleColor(run.color, level: level, flash: tn.flash),
                        blackTop ? Color.black.opacity(0) : finaleColor(top, level: level, flash: tn.flash),
                    ]),
                    startPoint: CGPoint(x: 0, y: run.minY),
                    endPoint: CGPoint(x: 0, y: run.maxY)
                ))
            } else {
                c.fill(run.path, with: .color(finaleColor(run.color, level: level, flash: run.layer == .light ? tn.flash : 0)))
            }
        }
    }

    /// A round window onto city `cityIndex` (-1: the way to the Starlight Sparkle), lit up under its own
    /// sky. In that sky float little rings of teeth, each holding another city with its own ring:
    /// wormholes to every city, `depth` rings down. The web's paintWormholeWindow draws the same.
    func paintWormholeWindow(_ ctx: inout GraphicsContext, x cx: Double, y cy: Double, r: Double, cityIndex: Int, depth: Int, t: Double, alpha: Double, branches: Int = 3, withProbe: Bool = false) {
        guard r >= 1.5, alpha > 0.01 else { return }
        let model = cityIndex >= 0 ? FinaleModels.city(cityIndex) : nil
        var c = ctx
        c.opacity = alpha
        c.clip(to: Path(ellipseIn: CGRect(x: cx - r, y: cy - r, width: r * 2, height: r * 2)))
        // once the window is bigger than the screen the picture inside stops growing: we have arrived
        let rc = min(r, max(w, h) * 0.6)
        let glowRGB = model?.accent ?? finaleRGB(CityFinale.Look.starlight)
        c.fill(Path(CGRect(x: cx - r, y: cy - r, width: r * 2, height: r * 2)), with: .linearGradient(
            Gradient(stops: [
                .init(color: Color(red: 0.008, green: 0.024, blue: 0.09), location: 0),
                .init(color: Color(red: 0.043, green: 0.102, blue: 0.227), location: 0.5),
                .init(color: Color(red: (30 + glowRGB.x * 90) / 255, green: (30 + glowRGB.y * 70) / 255, blue: (60 + glowRGB.z * 80) / 255), location: 0.74),
                .init(color: Color(red: 0.012, green: 0.027, blue: 0.071), location: 1),
            ]),
            startPoint: CGPoint(x: cx, y: cy - rc),
            endPoint: CGPoint(x: cx, y: cy + rc)
        ))
        for k in 0..<28 {
            let sx = cx + (CityFinale.hash(k, 31) * 2 - 1) * rc
            let sy = cy - rc + CityFinale.hash(k, 37) * rc * 1.1
            let size = min(2, max(1, rc * 0.006))
            var s = c
            s.opacity = alpha * (0.4 + 0.5 * CityFinale.hash(k, 41))
            s.fill(Path(CGRect(x: sx, y: sy, width: size, height: size)), with: .color(Color(red: 0.89, green: 0.91, blue: 0.94)))
        }
        if let model {
            if r >= 8 {
                let s = rc * 2 / 46
                paintCity(&c, model, view: CityView(s: s, ox: cx - 32 * s, oy: cy + rc * 0.52), tint: { _ in (level: 1, flash: 0) }, motionTime: { _ in rm ? nil : t })
            }
        } else {
            // the last city leads to the Starlight Sparkle: a cool starlight glow, white at its heart
            paintGlow(&c, x: cx, y: cy, radius: rc * 0.9, color: finaleHex(CityFinale.Look.starlight), alpha: 0.85)
            paintGlow(&c, x: cx, y: cy, radius: rc * 0.35, color: .white, alpha: 0.95)
        }
        if depth > 0, cityIndex >= 0 {
            // little wormholes in this city's sky: to the next city, and (at the top) the ones after it
            let spots: [(dx: Double, dy: Double, size: Double)] = [(0.32, -0.36, 0.17), (-0.4, -0.42, 0.12), (0.0, -0.66, 0.09)]
            let spin = rm ? 0 : t * 0.9
            for (n, spot) in spots.prefix(max(1, branches)).enumerated() {
                let ir = rc * spot.size
                guard ir >= 3 else { continue }
                let ix = cx + rc * spot.dx
                let iy = cy + rc * spot.dy
                paintWormholeWindow(&c, x: ix, y: iy, r: ir * 0.8, cityIndex: (cityIndex + 1 + n) % CityFinale.campaignPieces, depth: depth - 1, t: t, alpha: alpha, branches: 1)
                paintToothRing(&c, x: ix, y: iy, r: ir, spin: n % 2 == 0 ? spin : -spin, alpha: alpha)
            }
        }
        if withProbe, model != nil {
            // our probe's tiny double, waiting in the next city's sky: it nods back as we fly in
            let nod = CityFinale.helloBack(t, reducedMotion: rm)
            paintProbe(&c, x: cx - rc * 0.14, y: cy - rc * 0.05 + nod * rc * 0.03, radius: rc * 0.07, alpha: alpha, t: t)
        }
    }

    /// The glassy edge of a city bubble: a white-to-ice rim and a little shine at the top left.
    func paintBubbleRim(_ ctx: inout GraphicsContext, x: Double, y: Double, r: Double, alpha: Double) {
        guard r >= 2, alpha > 0.01 else { return }
        var c = ctx
        c.opacity = alpha
        let circle = Path(ellipseIn: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2))
        c.stroke(circle, with: .linearGradient(
            Gradient(colors: [.white, finaleHex(CityFinale.Look.link), finaleHex(CityFinale.Look.rain)]),
            startPoint: CGPoint(x: x - r, y: y - r),
            endPoint: CGPoint(x: x + r, y: y + r)
        ), lineWidth: max(1, r * 0.09))
        var shine = Path()
        shine.addArc(center: CGPoint(x: x, y: y), radius: r * 0.72, startAngle: .radians(Double.pi * 1.08), endAngle: .radians(Double.pi * 1.42), clockwise: false)
        c.opacity = alpha * 0.55
        c.stroke(shine, with: .color(.white), style: StrokeStyle(lineWidth: max(1, r * 0.07), lineCap: .round))
    }

    /// A ring of little teeth, crowns pointing in: Clean, every third one Polished.
    func paintToothRing(_ ctx: inout GraphicsContext, x cx: Double, y cy: Double, r: Double, spin: Double, alpha: Double) {
        guard r >= 2, alpha > 0.01 else { return }
        var tooth = Path()
        tooth.move(to: CGPoint(x: -0.5, y: 0.05))
        tooth.addLine(to: CGPoint(x: -0.5, y: -0.32))
        tooth.addQuadCurve(to: CGPoint(x: -0.24, y: -0.6), control: CGPoint(x: -0.5, y: -0.62))
        tooth.addQuadCurve(to: CGPoint(x: 0.24, y: -0.6), control: CGPoint(x: 0, y: -0.44))
        tooth.addQuadCurve(to: CGPoint(x: 0.5, y: -0.32), control: CGPoint(x: 0.5, y: -0.62))
        tooth.addLine(to: CGPoint(x: 0.5, y: 0.05))
        tooth.addQuadCurve(to: CGPoint(x: 0.26, y: 0.68), control: CGPoint(x: 0.46, y: 0.55))
        tooth.addQuadCurve(to: CGPoint(x: 0, y: 0.26), control: CGPoint(x: 0.12, y: 0.36))
        tooth.addQuadCurve(to: CGPoint(x: -0.26, y: 0.68), control: CGPoint(x: -0.12, y: 0.36))
        tooth.addQuadCurve(to: CGPoint(x: -0.5, y: 0.05), control: CGPoint(x: -0.46, y: 0.55))
        tooth.closeSubpath()
        let u = r * 0.3
        for j in 0..<12 {
            let a = spin + Double(j) / 12 * Double.pi * 2
            var c = ctx
            c.opacity = alpha
            c.concatenate(CGAffineTransform(translationX: cx + cos(a) * r, y: cy + sin(a) * r).rotated(by: a - Double.pi / 2).scaledBy(x: u, y: u))
            let enamel = CityFinale.finishColors(j % 3 == 0 ? .polished : .clean)
            c.fill(tooth, with: .linearGradient(
                Gradient(colors: [finaleHex(enamel.light), finaleHex(enamel.dark)]),
                startPoint: CGPoint(x: 0, y: -0.6),
                endPoint: CGPoint(x: 0, y: 0.7)
            ))
            c.stroke(tooth, with: .color(Color(red: 0.39, green: 0.45, blue: 0.55).opacity(0.6)), lineWidth: 0.06)
        }
    }

    func paintEmblem(_ ctx: inout GraphicsContext, _ city: FinaleCityModel, x: Double, y: Double, radius: Double, widthScale: Double = 1, alpha: Double = 1) {
        guard alpha > 0.01 else { return }
        var c = ctx
        c.opacity = alpha
        c.concatenate(CGAffineTransform(translationX: x, y: y).scaledBy(x: radius * widthScale, y: -radius))
        for run in city.emblem {
            c.fill(run.path, with: .color(finaleColor(run.color)))
        }
    }

    func paintGlow(_ ctx: inout GraphicsContext, x: Double, y: Double, radius: Double, color: Color, alpha: Double) {
        guard alpha > 0.01, radius > 0 else { return }
        var c = ctx
        c.opacity = alpha
        c.fill(
            Path(ellipseIn: CGRect(x: x - radius, y: y - radius, width: radius * 2, height: radius * 2)),
            with: .radialGradient(Gradient(colors: [color, color.opacity(0)]), center: CGPoint(x: x, y: y), startRadius: 0, endRadius: radius)
        )
    }

    /// The flat show's stardust (the 3D scene swims its own on the GPU): one mote as a soft dot with a
    /// bright core, added onto what is under it. The web's paintMote.
    func paintMote(_ ctx: inout GraphicsContext, x: Double, y: Double, radius: Double, tint: Int, alpha: Double) {
        guard alpha > 0.004, radius > 0 else { return }
        let color = finaleHex(CityFinale.Stardust.colors[max(0, min(3, tint))])
        var c = ctx
        c.blendMode = .plusLighter
        // as the 3D sprite: a faint glow out to the mote's radius and a bright core a third of it
        c.opacity = alpha * 0.3
        c.fill(Path(ellipseIn: CGRect(x: x - radius, y: y - radius, width: radius * 2, height: radius * 2)), with: .color(color))
        c.opacity = alpha
        let core = max(0.7, radius * 0.32)
        c.fill(Path(ellipseIn: CGRect(x: x - core, y: y - core, width: core * 2, height: core * 2)), with: .color(color))
    }

    /// A piece's school seen face on (as the flat drawing shows the pieces): `px` points per molar
    /// unit round (x, y). Pristine a full school, Polished a few faint motes. The web's paintSchool.
    func paintSchool(_ ctx: inout GraphicsContext, finish: MolarFinish, x: Double, y: Double, px: Double, t: Double, spread: Double, alpha: Double) {
        guard alpha > 0.004, let kind = finish == .pristine ? CityFinale.Stardust.pristine : (finish == .polished ? CityFinale.Stardust.polished : nil) else { return }
        let swim = rm ? CityFinale.Stardust.stillTime : t
        for m in FinaleModels.motes(kind) {
            let o = CityFinale.stardustOffset(m, swim)
            paintMote(&ctx, x: x + o.x * spread * px, y: y - o.z * spread * px, radius: m.size * CityFinale.Stardust.moteSize * px, tint: m.tint, alpha: alpha * kind.alpha * CityFinale.stardustTwinkle(m, swim))
        }
    }

    /// The finished tooth's swarm round the crown's middle, face on like the flat tooth: the motes
    /// behind it (`front` false) before the tooth is drawn, the ones in front after.
    func paintToothSwarm(_ ctx: inout GraphicsContext, x: Double, y: Double, px: Double, t: Double, spread: Double, alpha: Double, front: Bool) {
        guard alpha > 0.004 else { return }
        let kind = allGold ? CityFinale.Stardust.tooth : CityFinale.Stardust.toothMixed
        let swim = rm ? CityFinale.Stardust.stillTime : t
        for m in FinaleModels.motes(kind) {
            let o = CityFinale.stardustOffset(m, swim)
            if (o.y >= 0) != front { continue }
            paintMote(&ctx, x: x + o.x * spread * px, y: y - o.z * spread * px, radius: m.size * CityFinale.Stardust.moteSize * px, tint: m.tint, alpha: alpha * kind.alpha * CityFinale.stardustTwinkle(m, swim))
        }
    }

    /// A piece's glow in its finish's light colour, at the finish's own brightness.
    func paintFinishGlow(_ ctx: inout GraphicsContext, finish: MolarFinish, x: Double, y: Double, radius: Double, alpha: Double) {
        let glow = CityFinale.finishGlow(finish)
        paintGlow(&ctx, x: x, y: y, radius: radius, color: finaleHex(glow.color, glow.peak), alpha: alpha)
    }

    func paintPiece(_ ctx: inout GraphicsContext, _ city: FinaleCityModel?, finish: MolarFinish, x: Double, y: Double, radius: Double, spin: Double = 0, alpha: Double = 1, shine: Double = 0) {
        let width = cos(spin)
        let wx = max(0.04, abs(width))
        let colors = CityFinale.finishColors(finish)
        var c = ctx
        c.opacity = alpha
        let rect = CGRect(x: x - radius * wx, y: y - radius, width: radius * 2 * wx, height: radius * 2)
        let disc = Path(ellipseIn: rect)
        c.fill(disc, with: .radialGradient(
            Gradient(colors: [finaleColor(finaleRGB(colors.light)), finaleColor(finaleRGB(colors.dark))]),
            center: CGPoint(x: x - radius * 0.35 * wx, y: y - radius * 0.4),
            startRadius: radius * 0.1,
            endRadius: radius
        ))
        // the enamel's edge; Pristine: a thin white edge just inside
        if finish == .pristine {
            let inner = CGRect(x: x - radius * 0.93 * wx, y: y - radius * 0.93, width: radius * 1.86 * wx, height: radius * 1.86)
            c.stroke(Path(ellipseIn: inner), with: .color(finaleHex(colors.light)), lineWidth: max(1, radius * 0.05))
        } else {
            c.stroke(disc, with: .color(finaleHex(colors.light)), lineWidth: max(1, radius * 0.08))
        }
        if shine > 0.01 { c.fill(disc, with: .color(.white.opacity(0.75 * shine))) }
        if width >= 0, let city { paintEmblem(&ctx, city, x: x, y: y, radius: radius * 0.62, widthScale: wx, alpha: alpha) }
    }

    func paintMolar(
        _ ctx: inout GraphicsContext,
        cx: Double,
        cy: Double,
        scale: Double,
        alpha: Double,
        placed: (Int) -> MolarFinish,
        shineIndex: Int = -1,
        shine: Double = 0,
        bodyFinish: MolarFinish = .empty,
        t: Double = 0,
        endingSeats: Bool = false,
        schools: Double = 1,
        scatter: Double = 1
    ) {
        guard alpha > 0.01 else { return }
        let k = scale * unit
        func px(_ x: Double) -> Double { sx(cx + x * scale) }
        func py(_ y: Double) -> Double { sy(cy + y * scale) }
        func crown(_ grow: Double) -> Path {
            var p = Path()
            let core = CityFinale.Molar.core
            p.addRoundedRect(
                in: CGRect(x: px(core.x) - grow * k, y: py(core.y + core.h) - grow * k, width: (core.w + grow * 2) * k, height: (core.h + grow * 2) * k),
                cornerSize: CGSize(width: (core.r + grow) * k, height: (core.r + grow) * k)
            )
            for cusp in CityFinale.Molar.cusps {
                let r = (CityFinale.Molar.lobeRadius + grow) * k
                p.addEllipse(in: CGRect(x: px(cusp.x) - r, y: py(cusp.y) - r, width: r * 2, height: r * 2))
            }
            return p
        }
        var c = ctx
        c.opacity = alpha
        c.fill(crown(0.05), with: .color(finaleHex(CityFinale.Look.crownEdge)))
        let bx = px(CityFinale.Molar.bodyCenter.x)
        let by = py(CityFinale.Molar.bodyCenter.y)
        if bodyFinish == .empty {
            c.fill(crown(0), with: .color(finaleHex(CityFinale.Look.recess)))
        } else {
            let colors = CityFinale.finishColors(bodyFinish)
            c.fill(crown(0), with: .radialGradient(
                Gradient(colors: [finaleColor(finaleRGB(colors.light)), finaleColor(finaleRGB(colors.dark))]),
                center: CGPoint(x: bx - k * 0.35, y: by - k * 0.35),
                startRadius: k * 0.1,
                endRadius: k * 1.2
            ))
        }
        var groove = Path()
        for (i, p) in CityFinale.Molar.groove.enumerated() {
            if i == 0 { groove.move(to: CGPoint(x: px(p.x), y: py(p.y))) } else { groove.addLine(to: CGPoint(x: px(p.x), y: py(p.y))) }
        }
        c.stroke(groove, with: .color(Color(red: 0.58, green: 0.64, blue: 0.72).opacity(0.55)), lineWidth: max(1, k * 0.025))
        let r = CityFinale.Molar.cuspRadius * k
        for (i, cusp) in CityFinale.Molar.cusps.enumerated() {
            let f = placed(i)
            let x = px(cusp.x)
            let y = py(cusp.y)
            if f == .empty {
                c.stroke(
                    Path(ellipseIn: CGRect(x: x - r * 0.92, y: y - r * 0.92, width: r * 1.84, height: r * 1.84)),
                    with: .color(Color(red: 0.89, green: 0.91, blue: 0.94).opacity(0.42)),
                    style: StrokeStyle(lineWidth: max(1, r * 0.07), dash: [max(2, r * 0.18), max(2, r * 0.14)])
                )
            } else {
                paintPiece(&ctx, FinaleModels.city(i, bonusHostId: i == request.worldIndex ? request.bonusHostId : nil), finish: f, x: x, y: y, radius: r, alpha: alpha, shine: i == shineIndex ? shine : 0)
                // its school of stardust, puffing out as the piece seats
                typealias E = CityFinale.Ending
                let seat: Double? = endingSeats ? E.firstPiece + Double(i) * E.pieceGap + E.pieceFlight : (request.kind != .ending && i == request.worldIndex ? CityFinale.slot : nil)
                let puff = seat.map { CityFinale.stardustPuff(t - $0, reducedMotion: rm) } ?? (spread: 1, alpha: 1)
                paintSchool(&ctx, finish: f, x: x, y: y, px: k, t: t, spread: puff.spread * scatter, alpha: alpha * schools * puff.alpha)
            }
        }
    }

    func paintProbe(_ ctx: inout GraphicsContext, x: Double, y: Double, radius: Double, alpha: Double, t: Double) {
        guard alpha > 0.01 else { return }
        paintGlow(&ctx, x: x, y: y, radius: radius * 3.2, color: Color(red: 0.37, green: 0.92, blue: 0.83).opacity(0.55), alpha: alpha)
        var c = ctx
        c.opacity = alpha
        for k in -1...1 {
            var tuft = Path()
            tuft.move(to: CGPoint(x: x + Double(k) * radius * 0.3, y: y + radius * 0.7))
            tuft.addLine(to: CGPoint(x: x + Double(k) * radius * 0.42, y: y + radius * 1.25 + sin(t * 20 + Double(k)) * radius * 0.06))
            c.stroke(tuft, with: .color(Color(red: 0.97, green: 0.98, blue: 0.99)), style: StrokeStyle(lineWidth: max(1, radius * 0.16), lineCap: .round))
        }
        let body = Path(ellipseIn: CGRect(x: x - radius, y: y - radius, width: radius * 2, height: radius * 2))
        c.fill(body, with: .radialGradient(
            Gradient(stops: [
                .init(color: Color(red: 0.8, green: 0.98, blue: 0.95), location: 0),
                .init(color: Color(red: 0.18, green: 0.83, blue: 0.75), location: 0.45),
                .init(color: Color(red: 0.06, green: 0.46, blue: 0.43), location: 1),
            ]),
            center: CGPoint(x: x - radius * 0.3, y: y - radius * 0.35),
            startRadius: radius * 0.1,
            endRadius: radius
        ))
        c.stroke(body, with: .color(Color(red: 0.65, green: 0.95, blue: 0.82)), lineWidth: max(1, radius * 0.14))
        c.fill(Path(ellipseIn: CGRect(x: x + radius * 0.06, y: y - radius * 0.34, width: radius * 0.44, height: radius * 0.44)), with: .color(.white))
    }

    func paintSpark(_ ctx: inout GraphicsContext, x: Double, y: Double, px: Double, py: Double, color: Color, size: Double, alpha: Double) {
        guard alpha > 0.01 else { return }
        var c = ctx
        c.blendMode = .plusLighter
        c.opacity = alpha * 0.22
        c.fill(Path(ellipseIn: CGRect(x: x - size * 2.6, y: y - size * 2.6, width: size * 5.2, height: size * 5.2)), with: .color(color))
        c.opacity = alpha
        var streak = Path()
        streak.move(to: CGPoint(x: px, y: py))
        streak.addLine(to: CGPoint(x: x, y: y))
        c.stroke(streak, with: .color(color), style: StrokeStyle(lineWidth: size, lineCap: .round))
        c.fill(Path(ellipseIn: CGRect(x: x - size * 0.9, y: y - size * 0.9, width: size * 1.8, height: size * 1.8)), with: .color(color))
    }

    /// Where the host's head is on screen (for the speech bubble), or nil while they are hidden.
    func hostHead(t: Double) -> CGPoint? {
        let host = CityFinale.host(t, reducedMotion: rm)
        guard host.rise > 0.01 else { return nil }
        let halfW = w / 2 / unit
        let halfH = h / 2 / unit
        let baseX = hostOnLeft ? -halfW + 0.42 : halfW - 0.42
        let baseY = -halfH - (1 - host.rise) * 0.8
        let inner = (hostOnLeft ? 1 : -1) * Double((city?.people ?? 1) - 1) * 0.34
        return CGPoint(x: sx(baseX + inner), y: sy(baseY) - 0.76 * unit)
    }

    /// A host (or two) rising at the bottom edge in a gold-rimmed cameo, one hand waving out past
    /// its frame. The web draws the same in CityFinaleOverlay.paintHost.
    func paintHost(_ ctx: inout GraphicsContext, _ city: FinaleCityModel, onLeft: Bool, rise: Double, wave: Double) {
        guard rise > 0.01 else { return }
        let halfW = w / 2 / unit
        let halfH = h / 2 / unit
        let baseX = onLeft ? -halfW + 0.42 : halfW - 0.42
        let baseY = -halfH - (1 - rise) * 0.8
        let navy = Color(red: 0.043, green: 0.082, blue: 0.188)
        let gold = Color(red: 0.95, green: 0.75, blue: 0.31)
        for p in (0..<city.people).reversed() {
            // the one who waves stands nearer the middle; a second host stands behind, nearer the edge
            let x = baseX + (onLeft ? 1 : -1) * Double(city.people - 1 - p) * 0.34
            let s = unit * (p == 0 ? 1 : 0.9)
            let cx = sx(x)
            let foot = sy(baseY)
            let cy = foot - 0.4 * s
            let r = 0.3 * s
            let disc = Path(ellipseIn: CGRect(x: cx - r, y: cy - r, width: r * 2, height: r * 2))
            ctx.fill(disc, with: .color(navy))
            ctx.fill(disc, with: .radialGradient(
                Gradient(colors: [finaleColor(city.accent).opacity(0.55), finaleColor(city.accent).opacity(0)]),
                center: CGPoint(x: cx, y: cy - 0.08 * s), startRadius: 0, endRadius: r
            ))
            // the portrait, inside the frame
            var inner = ctx
            inner.clip(to: Path(ellipseIn: CGRect(x: cx - r * 0.96, y: cy - r * 0.96, width: r * 1.92, height: r * 1.92)))
            inner.fill(
                Path(roundedRect: CGRect(x: cx - 0.2 * s, y: cy + 0.08 * s, width: 0.4 * s, height: 0.4 * s), cornerRadius: 0.14 * s),
                with: .color(finaleColor(city.accent))
            )
            let skin = finaleColor(city.skin)
            let headY = cy - 0.04 * s
            inner.fill(Path(ellipseIn: CGRect(x: cx - 0.12 * s, y: headY - 0.12 * s, width: 0.24 * s, height: 0.24 * s)), with: .color(skin))
            var hair = Path()
            hair.addArc(center: CGPoint(x: cx, y: headY - 0.02 * s), radius: 0.125 * s, startAngle: .degrees(180), endAngle: .degrees(360), clockwise: false)
            hair.closeSubpath()
            inner.fill(hair, with: .color(Color(red: 0.12, green: 0.16, blue: 0.22)))
            let eye = Color(red: 0.06, green: 0.09, blue: 0.16)
            inner.fill(Path(ellipseIn: CGRect(x: cx - 0.057 * s, y: headY + 0.004 * s, width: 0.03 * s, height: 0.03 * s)), with: .color(eye))
            inner.fill(Path(ellipseIn: CGRect(x: cx + 0.027 * s, y: headY + 0.004 * s, width: 0.03 * s, height: 0.03 * s)), with: .color(eye))
            var smile = Path()
            smile.addArc(center: CGPoint(x: cx, y: headY + 0.042 * s), radius: 0.046 * s, startAngle: .degrees(27), endAngle: .degrees(153), clockwise: false)
            inner.stroke(smile, with: .color(eye), lineWidth: 0.017 * s)
            // the frame
            ctx.stroke(disc, with: .color(gold), lineWidth: 0.035 * s)
            ctx.stroke(
                Path(ellipseIn: CGRect(x: cx - r + 0.03 * s, y: cy - r + 0.03 * s, width: (r - 0.03 * s) * 2, height: (r - 0.03 * s) * 2)),
                with: .color(Color(red: 1, green: 0.97, blue: 0.84).opacity(0.6)), lineWidth: 0.008 * s
            )
            // the waving arm, reaching out past the frame toward the middle of the screen
            let toward: Double = (onLeft ? 1 : -1) * (p == 0 ? 1 : -1)
            let shoulder = CGPoint(x: cx + toward * 0.17 * s, y: cy + 0.14 * s)
            let a = -1.0 + (p == 0 ? wave : -wave * 0.8)
            let hand = CGPoint(x: shoulder.x + toward * cos(a) * 0.3 * s, y: shoulder.y + sin(a) * 0.3 * s)
            var arm = Path()
            arm.move(to: shoulder)
            arm.addLine(to: hand)
            ctx.stroke(arm, with: .color(skin), style: StrokeStyle(lineWidth: 0.07 * s, lineCap: .round))
            ctx.fill(Path(ellipseIn: CGRect(x: hand.x - 0.05 * s, y: hand.y - 0.05 * s, width: 0.1 * s, height: 0.1 * s)), with: .color(skin))
        }
    }

    /// The mountain the campaign climbs: a ledge per city with its coin once cleaned, a path that
    /// lights up as far as the player has climbed, and the Starlight Sparkle waiting on the peak.
    func paintMountain(_ ctx: inout GraphicsContext, t: Double) {
        let m = CityFinale.mountain(t, reducedMotion: rm)
        guard m.alpha > 0.01 else { return }
        func X(_ x: Double) -> Double { sx(x) }
        func Y(_ y: Double) -> Double { sy(y + m.dy) }
        let topReached = atTop && t >= CityFinale.summitHop
        let blaze = topReached ? min(1, 0.6 + exp(-(t - CityFinale.summitHop) / 0.5)) : 0.35 + (rm ? 0 : 0.1 * sin(t * 3))
        paintGlow(
            &ctx,
            x: X(CityFinale.Mountain.summit.x),
            y: Y(CityFinale.Mountain.summit.y),
            radius: (topReached ? 0.9 : 0.5) * unit,
            color: finaleHex(CityFinale.Look.starlight, 0.55),
            alpha: m.alpha * blaze
        )
        // the climb ends at the stars: a few twinkling round the summit (still under Reduce Motion)
        for (k, star) in CityFinale.summitStars.enumerated() {
            let twinkle = CityFinale.summitStarTwinkle(k, t: t, reducedMotion: rm)
            let hex: UInt32 = k % 2 == 0 ? CityFinale.Look.starlight : 0xFFFFFF
            paintGlow(&ctx, x: X(star.x), y: Y(star.y), radius: 0.045 * star.size * unit, color: finaleHex(hex, 0.95), alpha: m.alpha * twinkle)
        }
        // and specks of stardust drift down from the stars beside the tooth (held still under Reduce Motion)
        for j in 0..<CityFinale.summitMotes {
            let mote = CityFinale.summitMote(j, t: t, reducedMotion: rm)
            paintMote(&ctx, x: X(mote.x), y: Y(mote.y), radius: 0.012 * mote.size * unit, tint: j % 2 == 0 ? 1 : 0, alpha: m.alpha * mote.alpha)
        }
        var c = ctx
        c.opacity = m.alpha
        var body = Path()
        for (i, p) in CityFinale.Mountain.outline.enumerated() {
            if i == 0 { body.move(to: CGPoint(x: X(p.x), y: Y(p.y))) } else { body.addLine(to: CGPoint(x: X(p.x), y: Y(p.y))) }
        }
        body.closeSubpath()
        c.fill(body, with: .linearGradient(
            Gradient(stops: [
                .init(color: Color(red: 0.36, green: 0.42, blue: 0.55), location: 0),
                .init(color: Color(red: 0.15, green: 0.2, blue: 0.3), location: 0.45),
                .init(color: Color(red: 0.04, green: 0.07, blue: 0.13), location: 1),
            ]),
            startPoint: CGPoint(x: 0, y: Y(0.5)),
            endPoint: CGPoint(x: 0, y: Y(-1.1))
        ))
        c.stroke(body, with: .color(Color(red: 0.8, green: 0.84, blue: 0.88).opacity(0.45)), lineWidth: max(1.5, unit * 0.008))
        var snow = Path()
        for (i, p) in CityFinale.Mountain.snow.enumerated() {
            if i == 0 { snow.move(to: CGPoint(x: X(p.x), y: Y(p.y))) } else { snow.addLine(to: CGPoint(x: X(p.x), y: Y(p.y))) }
        }
        snow.closeSubpath()
        c.fill(snow, with: .color(Color(red: 0.89, green: 0.91, blue: 0.94)))

        let here = request.worldIndex
        func earned(_ i: Int) -> Bool { i == here ? t >= CityFinale.climbHop : finish(i) != .empty }
        let stops = [CityFinale.Mountain.foot] + CityFinale.Mountain.ledges + [CityFinale.Mountain.summitStand]
        for k in 0..<(stops.count - 1) {
            let done = k < CityFinale.campaignPieces ? earned(k) : topReached
            var seg = Path()
            seg.move(to: CGPoint(x: X(stops[k].x), y: Y(stops[k].y)))
            seg.addLine(to: CGPoint(x: X(stops[k + 1].x), y: Y(stops[k + 1].y)))
            c.stroke(
                seg,
                with: .color(done ? finaleHex(CityFinale.Look.link) : Color(red: 0.89, green: 0.91, blue: 0.94).opacity(0.45)),
                style: StrokeStyle(
                    lineWidth: max(2, unit * (done ? 0.014 : 0.009)),
                    lineCap: .round,
                    dash: done ? [] : [max(2, unit * 0.012), max(3, unit * 0.02)]
                )
            )
        }

        let coinR = 0.072 * unit
        for (i, p) in CityFinale.Mountain.ledges.enumerated() {
            c.fill(
                Path(ellipseIn: CGRect(x: X(p.x) - unit * 0.1, y: Y(p.y) + unit * 0.075 - unit * 0.025, width: unit * 0.2, height: unit * 0.05)),
                with: .color(earned(i) ? finaleHex(CityFinale.Look.ledge) : Color(red: 0.28, green: 0.33, blue: 0.41))
            )
            let side: Double = p.x < 0 ? -1 : 1
            let cx = X(p.x + side * 0.17)
            let cy = Y(p.y + 0.02)
            if earned(i) {
                let pop: Double
                if i == here && !rm {
                    let u = max(0, min(1, (t - CityFinale.climbHop) / 0.35)) - 1
                    pop = 1 + 2.7 * u * u * u + 1.7 * u * u
                } else {
                    pop = 1
                }
                paintPiece(&ctx, FinaleModels.city(i, bonusHostId: i == request.worldIndex ? request.bonusHostId : nil), finish: finish(i) == .empty ? .clean : finish(i), x: cx, y: cy, radius: coinR * pop, alpha: m.alpha)
            } else {
                c.stroke(
                    Path(ellipseIn: CGRect(x: cx - coinR * 0.9, y: cy - coinR * 0.9, width: coinR * 1.8, height: coinR * 1.8)),
                    with: .color(Color(red: 0.89, green: 0.91, blue: 0.94).opacity(0.5)),
                    style: StrokeStyle(lineWidth: max(1, coinR * 0.12), dash: [max(2, coinR * 0.25), max(2, coinR * 0.2)])
                )
            }
        }
    }

    /// A city's celebration over its skyline: fireworks and its own special (beads, balloons, shooting stars).
    func paintShow(_ ctx: inout GraphicsContext, _ city: FinaleCityModel, view: CityView, showT: Double, dim: Double) {
        let plan = city.plan
        func toX(_ x: Double) -> Double { view.ox + x * view.s }
        func toY(_ y: Double) -> Double { view.oy - y * view.s }
        if showT >= 0 {
            switch plan.show {
            case .beads:
                var c = ctx
                c.opacity = dim
                for bead in CityFinale.beads(showT) {
                    let r = max(2, 0.17 * view.s)
                    c.fill(Path(ellipseIn: CGRect(x: toX(bead.x) - r, y: toY(bead.y) - r, width: r * 2, height: r * 2)), with: .color(finaleColor(finaleRGB(bead.colorHex))))
                }
            case .balloons:
                var c = ctx
                c.opacity = dim
                for b in CityFinale.balloons(showT) {
                    let bx = toX(b.x)
                    let by = toY(b.y)
                    let r = 0.75 * view.s
                    c.fill(Path(ellipseIn: CGRect(x: bx - r, y: by - r, width: r * 2, height: r * 2)), with: .color(finaleColor(finaleRGB(b.colorHex))))
                    c.fill(Path(ellipseIn: CGRect(x: bx - r * 0.36, y: by - r, width: r * 0.72, height: r * 2)), with: .color(finaleColor(finaleRGB(b.color2Hex))))
                    var ropes = Path()
                    ropes.move(to: CGPoint(x: bx - r * 0.45, y: by + r * 0.85))
                    ropes.addLine(to: CGPoint(x: bx - r * 0.25, y: by + r * 1.45))
                    ropes.move(to: CGPoint(x: bx + r * 0.45, y: by + r * 0.85))
                    ropes.addLine(to: CGPoint(x: bx + r * 0.25, y: by + r * 1.45))
                    c.stroke(ropes, with: .color(Color(red: 0.89, green: 0.91, blue: 0.94)), lineWidth: max(1, 0.04 * view.s))
                    c.fill(Path(CGRect(x: bx - r * 0.3, y: by + r * 1.45, width: r * 0.6, height: r * 0.38)), with: .color(Color(red: 0.55, green: 0.37, blue: 0.2)))
                }
            case .meteors:
                for m in CityFinale.meteors(showT) {
                    var streak = Path()
                    streak.move(to: CGPoint(x: toX(m.tailX), y: toY(m.tailY)))
                    streak.addLine(to: CGPoint(x: toX(m.x), y: toY(m.y)))
                    ctx.stroke(streak, with: .linearGradient(
                        Gradient(colors: [.white.opacity(0), .white.opacity(m.alpha)]),
                        startPoint: CGPoint(x: toX(m.tailX), y: toY(m.tailY)),
                        endPoint: CGPoint(x: toX(m.x), y: toY(m.y))
                    ), style: StrokeStyle(lineWidth: max(1.5, 0.08 * view.s), lineCap: .round))
                }
            default:
                break
            }
            for (b, burst) in plan.bursts.enumerated() {
                if let r = CityFinale.rocket(burst, showT: showT, show: plan.show), !rm {
                    paintGlow(&ctx, x: toX(r.x), y: toY(r.y), radius: 0.6 * view.s, color: Color(red: 1, green: 0.95, blue: 0.78).opacity(0.9), alpha: 1)
                }
                if rm { continue }
                let c1 = finaleRGB(burst.colorHex)
                let c2 = finaleRGB(burst.color2Hex)
                for s in CityFinale.burstSparks(burst, index: b, showT: showT, show: plan.show) {
                    paintSpark(&ctx, x: toX(s.x), y: toY(s.y), px: toX(s.px), py: toY(s.py), color: finaleColor(c1 + (c2 - c1) * s.mix), size: max(1.6, 0.075 * view.s), alpha: s.alpha * dim)
                }
            }
        }
    }

    func paintRays(_ ctx: inout GraphicsContext, x: Double, y: Double, radius: Double, t: Double) {
        var c = ctx
        c.opacity = min(0.28, CityFinale.Look.raysPeak)
        c.concatenate(CGAffineTransform(translationX: x, y: y).rotated(by: t * 0.6))
        for k in 0..<12 {
            var ray = Path()
            ray.move(to: .zero)
            ray.addLine(to: CGPoint(x: radius, y: -radius * 0.09))
            ray.addLine(to: CGPoint(x: radius, y: radius * 0.09))
            ray.closeSubpath()
            c.fill(ray.applying(CGAffineTransform(rotationAngle: Double(k + 1) * Double.pi * 2 / 12)), with: .color(finaleHex(CityFinale.Look.rays)))
        }
    }

    func fillScreen(_ ctx: inout GraphicsContext, color: Color, alpha: Double) {
        guard alpha > 0.01 else { return }
        var c = ctx
        c.opacity = alpha
        c.fill(Path(CGRect(x: 0, y: 0, width: w, height: h)), with: .color(color))
    }

    // MARK: The city finale

    func drawCity(_ ctx: inout GraphicsContext, t: Double) {
        guard let city else { return }
        let plan = city.plan
        paintSky(&ctx, t: t)
        let cam = CityFinale.camera(t, reducedMotion: rm)
        let view = cityView(cx: cam.cx, viewW: cam.viewW)
        let showT = t - CityFinale.blazeEnd
        paintCity(
            &ctx,
            city,
            view: view,
            tint: { run in CityFinale.cityTint(t, cx: run.cx, layer: run.layer, show: plan.show, reducedMotion: rm) },
            motionTime: { run in
                if rm { return nil }
                let pass = CityFinale.passTime(run.cx, reducedMotion: false)
                return t > pass ? t - pass : nil
            }
        )
        func toX(_ x: Double) -> Double { view.ox + x * view.s }
        func toY(_ y: Double) -> Double { view.oy - y * view.s }
        let dim = CityFinale.backdropDim(t)

        paintShow(&ctx, city, view: view, showT: showT, dim: rm ? 0 : dim)

        // the mountain the cities climb
        paintMountain(&ctx, t: t)

        // the probe, with a short trail (in front of the molar once it lifts off from the summit)
        func drawProbe(_ ctx: inout GraphicsContext) {
            let probe = CityFinale.probe(t, reducedMotion: rm, climbTo: request.worldIndex, summit: atTop)
            if probe.space != .hidden {
                func toScreen(_ p: CityFinale.Probe) -> CGPoint {
                    p.space == .city ? CGPoint(x: toX(p.x), y: toY(p.y)) : CGPoint(x: sx(p.x), y: sy(p.y))
                }
                let radius = probe.space == .city ? 0.42 * view.s : 0.075 * unit
                if !rm {
                    for k in stride(from: 8, through: 1, by: -1) {
                        let past = CityFinale.probe(t - Double(k) * 0.035, reducedMotion: rm, climbTo: request.worldIndex, summit: atTop)
                        if past.space != probe.space { continue }
                        let p = toScreen(past)
                        let r = radius * (0.6 - Double(k) * 0.04)
                        ctx.fill(Path(ellipseIn: CGRect(x: p.x - r, y: p.y - r, width: r * 2, height: r * 2)), with: .color(Color(red: 0.37, green: 0.92, blue: 0.83).opacity(0.5 * (1 - Double(k) / 9))))
                    }
                }
                let p = toScreen(probe)
                paintProbe(&ctx, x: p.x, y: p.y, radius: radius, alpha: probe.alpha, t: t)
            }
        }
        if t < CityFinale.climbEnd { drawProbe(&ctx) }

        let host = CityFinale.host(t, reducedMotion: rm)
        paintHost(&ctx, city, onLeft: plan.hostOnLeft, rise: host.rise, wave: host.wave)

        if let r = CityFinale.emblemRocket(t), !rm {
            paintGlow(&ctx, x: sx(r.x), y: sy(r.y), radius: 0.06 * unit, color: Color(red: 1, green: 0.95, blue: 0.78).opacity(0.95), alpha: 1)
        }
        if t >= CityFinale.emblemBurst && t < CityFinale.gatherEnd {
            let shape = CityFinale.emblemShape(t)
            if shape.alpha > 0.01 {
                let ex = sx(rm ? CityFinale.emblemCenter.x : shape.x)
                let ey = sy(rm ? CityFinale.emblemCenter.y : shape.y)
                let r = (rm ? CityFinale.emblemScale : shape.scale) * unit
                paintGlow(&ctx, x: ex, y: ey, radius: r * 1.7, color: Color(red: 1, green: 0.98, blue: 0.92).opacity(0.4), alpha: shape.alpha)
                paintEmblem(&ctx, city, x: ex, y: ey, radius: r, alpha: shape.alpha)
            }
            if !rm {
                for (i, target) in city.targets.enumerated() {
                    guard let s = CityFinale.emblemSpark(target, index: i, t: t) else { continue }
                    let x = sx(s.x)
                    let y = sy(s.y)
                    paintSpark(&ctx, x: x, y: y, px: x, py: y, color: finaleColor(finaleRGB(target.colorHex)), size: max(1.6, 0.0085 * unit), alpha: s.alpha)
                }
            }
        }

        let molar = CityFinale.molar(t, reducedMotion: rm)
        let finishHere = finish(request.worldIndex)
        if molar.alpha > 0 {
            let center = FinalePoint(x: molar.x, y: molar.y)
            paintGlow(&ctx, x: sx(center.x), y: sy(center.y), radius: 1.1 * molar.scale * unit, color: finaleHex(CityFinale.Look.rim, 0.22), alpha: molar.alpha)
            paintMolar(
                &ctx,
                cx: center.x,
                cy: center.y,
                scale: CityFinale.Molar.scale * molar.scale,
                alpha: molar.alpha,
                placed: { i in i == request.worldIndex ? (t >= CityFinale.slot ? finishHere : .empty) : finish(i) },
                shineIndex: request.worldIndex,
                shine: CityFinale.slotShine(t),
                t: t
            )
        }

        let piece = CityFinale.piece(t, slotIndex: request.worldIndex, reducedMotion: rm)
        if piece.visible {
            let px = sx(piece.x)
            let py = sy(piece.y)
            let r = CityFinale.pieceRadius * piece.scale * unit
            if t >= CityFinale.meet && t < CityFinale.prizeEnd && !rm { paintRays(&ctx, x: px, y: py, radius: r * 3.2, t: t) }
            paintFinishGlow(&ctx, finish: finishHere, x: px, y: py, radius: r * 2.6 * piece.glow, alpha: piece.alpha)
            paintPiece(&ctx, city, finish: finishHere, x: px, y: py, radius: r, spin: piece.spin, alpha: piece.alpha)
            // its school puffs out as the probe takes it, in the piece's own units
            let puff = CityFinale.stardustPuff(t - CityFinale.meet, reducedMotion: rm)
            paintSchool(&ctx, finish: finishHere, x: px, y: py, px: r / (CityFinale.Molar.cuspRadius * 0.88), t: t, spread: puff.spread, alpha: puff.alpha * piece.alpha)
        }

        if t >= CityFinale.climbEnd { drawProbe(&ctx) }

        let flash = t >= CityFinale.meet && !rm ? exp(-(t - CityFinale.meet) / 0.12) * 0.7 : 0
        let endingFollows = clock.total > clock.cityLength
        let toLight = endingFollows ? 0 : CityFinale.smooth01((t - (CityFinale.end - 0.8)) / 0.8)
        let toDark = endingFollows ? CityFinale.smooth01((t - (CityFinale.end - 0.8)) / 0.8) : 0
        fillScreen(&ctx, color: finaleHex(CityFinale.Look.flash), alpha: flash)
        fillScreen(&ctx, color: Color(red: 0.9, green: 1, blue: 0.98), alpha: toLight)
        fillScreen(&ctx, color: Color(red: 0.004, green: 0.012, blue: 0.047), alpha: toDark)
    }

    // MARK: The ending

    func drawEnding(_ ctx: inout GraphicsContext, t: Double) {
        typealias E = CityFinale.Ending
        paintSky(&ctx, t: t)
        let credit = CityFinale.endingCredit(t)
        if credit.index >= 0, let c = FinaleModels.city(credit.index) {
            let within = t - E.creditsStart - Double(credit.index) * E.creditSeconds
            let view = cityView(cx: rm ? 32 : 29 + within * 1.5, viewW: 64)
            paintCity(&ctx, c, view: view, tint: { _ in (credit.alpha, 0) }, motionTime: { _ in rm ? nil : t })
            // each city's own celebration plays again under its credit
            paintShow(&ctx, c, view: view, showT: within - 0.6, dim: rm ? 0 : credit.alpha)
            paintHost(&ctx, c, onLeft: c.plan.hostOnLeft, rise: credit.alpha, wave: rm ? 0 : 0.5 * sin(Double.pi * 2 * 1.4 * t))
        }

        let place = CityFinale.endingMolarPlace(t, reducedMotion: rm)
        let snapped = t >= E.snap
        let bodyFinish: MolarFinish = snapped ? (allGold ? .pristine : .clean) : .empty
        // the stardust: each school puffs out as its piece clicks in; once the tooth snaps together
        // they join into one swarm round the whole tooth (a tap scatters it for a moment)
        let join = CityFinale.stardustJoin(t, reducedMotion: rm)
        let scatter = CityFinale.stardustScatter(t - clock.sceneClock.now().scatter, reducedMotion: rm)
        let complete = request.finishes.count == CityFinale.campaignPieces && request.finishes.allSatisfy { $0 != .empty }
        let swarmX = sx(place.x + CityFinale.Molar.bodyCenter.x * place.scale)
        let swarmY = sy(place.y + CityFinale.Molar.bodyCenter.y * place.scale)
        let swarmPx = unit * place.scale
        let swarmAlpha = complete ? join.tooth * place.alpha : 0
        paintToothSwarm(&ctx, x: swarmX, y: swarmY, px: swarmPx, t: t, spread: join.spread * scatter, alpha: swarmAlpha, front: false)
        if place.alpha > 0 {
            // the whole tooth's glow: starlight blue once all Pristine, else Clean's light
            let clean = CityFinale.finishGlow(.clean)
            let bodyGlow = bodyFinish == .pristine ? finaleHex(CityFinale.Look.starlight, 0.25) : finaleHex(clean.color, clean.peak)
            paintGlow(&ctx, x: sx(place.x), y: sy(place.y), radius: place.scale * 2.2 * unit, color: bodyGlow, alpha: place.alpha * (snapped ? 1 : 0.5))
            paintMolar(
                &ctx,
                cx: place.x,
                cy: place.y,
                scale: place.scale,
                alpha: place.alpha,
                placed: { i in CityFinale.endingPiece(i, t: t, reducedMotion: rm).arrived ? finish(i) : .empty },
                bodyFinish: bodyFinish,
                t: t,
                endingSeats: true,
                schools: complete ? join.cusps : 1,
                scatter: scatter
            )
        }
        paintToothSwarm(&ctx, x: swarmX, y: swarmY, px: swarmPx, t: t, spread: join.spread * scatter, alpha: swarmAlpha, front: true)
        // every few seconds a ribbon of motes spirals up toward the stars and fades back into space
        if swarmAlpha > 0.01 {
            for j in 0..<CityFinale.Stardust.ribbonCount {
                let r = CityFinale.stardustRibbon(j, t: t, reducedMotion: rm)
                if r.alpha > 0.004 {
                    paintMote(&ctx, x: swarmX + r.x * swarmPx, y: swarmY - r.y * swarmPx, radius: CityFinale.Stardust.moteSize * 1.1 * swarmPx, tint: j % 2 == 0 ? 1 : 0, alpha: r.alpha * swarmAlpha)
                }
            }
        }
        for i in 0..<CityFinale.campaignPieces {
            let p = CityFinale.endingPiece(i, t: t, reducedMotion: rm)
            if p.arrived || p.alpha <= 0 { continue }
            let r = CityFinale.Molar.cuspRadius * place.scale * p.scale * unit
            paintFinishGlow(&ctx, finish: finish(i), x: sx(p.x), y: sy(p.y), radius: r * 2.4, alpha: p.alpha)
            paintPiece(&ctx, FinaleModels.city(i, bonusHostId: i == request.worldIndex ? request.bonusHostId : nil), finish: finish(i), x: sx(p.x), y: sy(p.y), radius: r, spin: p.spin, alpha: p.alpha)
        }

        if t >= E.finaleStart {
            let showT = t - E.finaleStart
            if !rm {
                for (b, burst) in CityFinale.endingBursts.enumerated() {
                    let c1 = finaleRGB(burst.colorHex)
                    let c2 = finaleRGB(burst.color2Hex)
                    for s in CityFinale.burstSparks(burst, index: b, showT: showT, show: .fireworks, scale: CityFinale.endingBurstScale) {
                        paintSpark(&ctx, x: sx(s.x), y: sy(s.y), px: sx(s.px), py: sy(s.py), color: finaleColor(c1 + (c2 - c1) * s.mix), size: max(1.5, 0.011 * unit), alpha: s.alpha)
                    }
                }
            }
            for i in 0..<CityFinale.campaignPieces {
                let o = CityFinale.endingEmblemOrbit(i, t: t, reducedMotion: rm)
                guard let c = FinaleModels.city(i, bonusHostId: i == request.worldIndex ? request.bonusHostId : nil), o.alpha > 0 else { continue }
                paintGlow(&ctx, x: sx(o.x), y: sy(o.y), radius: 0.2 * unit, color: finaleHex(CityFinale.Look.starlight, 0.45), alpha: o.alpha)
                paintEmblem(&ctx, c, x: sx(o.x), y: sy(o.y), radius: 0.11 * unit, alpha: o.alpha)
            }
            if allGold {
                let face = CityFinale.endingFace(t, allGold: allGold)
                if face.alpha > 0 { paintFace(&ctx, cx: place.x, cy: place.y, scale: place.scale, alpha: face.alpha, wink: face.wink) }
                if !rm {
                    for (k, drop) in CityFinale.endingSparkleRain(t, halfWidth: w / 2 / unit).enumerated() {
                        let hex = k % 6 == 0 ? CityFinale.Look.starlight : CityFinale.Look.rain
                        ctx.fill(Path(CGRect(x: sx(drop.x), y: sy(drop.y), width: 3, height: 3)), with: .color(finaleHex(hex, drop.alpha)))
                    }
                }
            }
        }

        let snapFlash = t >= E.snap && !rm ? exp(-(t - E.snap) / 0.15) * 0.75 : 0
        fillScreen(&ctx, color: finaleHex(CityFinale.Look.flash), alpha: snapFlash)
        fillScreen(&ctx, color: Color(red: 0.004, green: 0.012, blue: 0.047), alpha: CityFinale.smooth01((t - (E.end - 0.6)) / 0.6))
    }

    func paintFace(_ ctx: inout GraphicsContext, cx: Double, cy: Double, scale: Double, alpha: Double, wink: Bool) {
        paintFaceAt(&ctx, x: sx(cx + CityFinale.Molar.bodyCenter.x * scale), y: sy(cy + CityFinale.Molar.bodyCenter.y * scale), u: unit * scale, alpha: alpha, wink: wink)
    }

    /// The molar's face round screen point (x, y); `u` is one molar unit in points.
    /// The Starlight Sparkle's arms for "a hug for you" (as the web's paintHugArms): from its sides they
    /// open wide toward the player, then fold round its middle, peach mittens landing just below its
    /// cheeks, and squeeze. `u` is the face's size.
    func paintHugArms(_ ctx: inout GraphicsContext, x: Double, y: Double, u: Double, hug: CityFinale.EndingHug, alpha: Double, pristine: Bool) {
        let a = hug.arms * alpha
        guard a > 0.01, u >= 4 else { return }
        func mix(_ p: Double, _ q: Double, _ k: Double) -> Double { p + (q - p) * k }
        var c = ctx
        c.opacity = a
        for side in [-1.0, 1.0] {
            // shoulder, elbow (the curve's pull) and hand, in face units: tucked, wide open, hugging
            let sx = x + side * 1.0 * u
            let sy = y + 0.36 * u
            let hx = x + side * mix(mix(1.05, 1.78, hug.open), 0.44 - 0.07 * hug.squeeze, hug.fold) * u
            let hy = y + mix(mix(0.6, -0.32, hug.open), 0.44, hug.fold) * u
            let ex = x + side * mix(mix(1.15, 1.55, hug.open), 1.22, hug.fold) * u
            let ey = y + mix(mix(0.75, 0.42, hug.open), 1.0, hug.fold) * u
            var arm = Path()
            arm.move(to: CGPoint(x: sx, y: sy))
            arm.addQuadCurve(to: CGPoint(x: hx, y: hy), control: CGPoint(x: ex, y: ey))
            // shaded like the body: Pristine once every piece is, Clean otherwise
            let enamel = CityFinale.finishColors(pristine ? .pristine : .clean)
            c.stroke(arm, with: .linearGradient(
                Gradient(colors: [finaleHex(enamel.dark), finaleHex(enamel.light)]),
                startPoint: CGPoint(x: sx, y: sy), endPoint: CGPoint(x: hx, y: hy)
            ), style: StrokeStyle(lineWidth: u * (0.2 + 0.02 * hug.squeeze), lineCap: .round))
            // a little peach mitten with a thumb
            let mitten = GraphicsContext.Shading.radialGradient(
                Gradient(colors: [Color(red: 1, green: 0.93, blue: 0.84), Color(red: 0.98, green: 0.57, blue: 0.24)]),
                center: CGPoint(x: hx - u * 0.05, y: hy - u * 0.06), startRadius: u * 0.02, endRadius: u * 0.17
            )
            c.fill(Path(ellipseIn: CGRect(x: hx - u * 0.16, y: hy - u * 0.16, width: u * 0.32, height: u * 0.32)), with: mitten)
            c.fill(Path(ellipseIn: CGRect(x: hx - side * u * 0.12 - u * 0.065, y: hy - u * 0.1 - u * 0.065, width: u * 0.13, height: u * 0.13)), with: mitten)
        }
    }

    /// Little hearts floating up from the hug, a puff at each squeeze, swaying as they rise (still,
    /// with Reduce Motion).
    func paintHearts(_ ctx: inout GraphicsContext, x: Double, y: Double, u: Double, t: Double, amount: Double) {
        guard amount > 0.01, u >= 4 else { return }
        let colors: [Color] = [
            Color(red: 0.98, green: 0.44, blue: 0.52), Color(red: 0.96, green: 0.45, blue: 0.71),
            finaleHex(CityFinale.Look.starlight), Color(red: 0.99, green: 0.64, blue: 0.69),
        ]
        var heart = Path()
        heart.move(to: CGPoint(x: 0, y: 0.35))
        heart.addCurve(to: CGPoint(x: 0, y: -0.45), control1: CGPoint(x: -1.1, y: -0.35), control2: CGPoint(x: -0.45, y: -1.15))
        heart.addCurve(to: CGPoint(x: 0, y: 0.35), control1: CGPoint(x: 0.45, y: -1.15), control2: CGPoint(x: 1.1, y: -0.35))
        heart.closeSubpath()
        for k in 0..<CityFinale.Ending.hearts {
            let life = CityFinale.endingHeart(k, t: t, reducedMotion: rm)
            if life.fade <= 0.01 { continue }
            let age = life.age
            let fade = rm ? amount : life.fade
            let hx = x + (CityFinale.hash(k, 71) - 0.5) * 3.0 * u + (rm ? 0 : sin(age * 3 + Double(k)) * 0.12 * u)
            let hy = y + 0.3 * u - age * 0.95 * u
            let s = u * (0.14 + 0.08 * CityFinale.hash(k, 73))
            var c = ctx
            c.opacity = fade * amount
            c.concatenate(CGAffineTransform(translationX: hx, y: hy).scaledBy(x: s, y: s))
            c.fill(heart, with: .color(colors[k % colors.count]))
        }
    }

    func paintFaceAt(_ ctx: inout GraphicsContext, x: Double, y: Double, u: Double, alpha: Double, wink: Bool, happy: Bool = false) {
        let brown = Color(red: 0.26, green: 0.13, blue: 0.02)
        var c = ctx
        c.opacity = alpha
        func eye(_ ex: Double, closed: Bool) {
            if closed {
                var lid = Path()
                lid.addArc(center: CGPoint(x: ex, y: y - u * 0.04), radius: u * 0.11, startAngle: .radians(1.15 * Double.pi), endAngle: .radians(1.85 * Double.pi), clockwise: false)
                c.stroke(lid, with: .color(brown), style: StrokeStyle(lineWidth: max(2, u * 0.045), lineCap: .round))
                return
            }
            let white = Path(ellipseIn: CGRect(x: ex - u * 0.12, y: y - u * 0.22, width: u * 0.24, height: u * 0.28))
            c.fill(white, with: .color(Color(red: 1, green: 0.98, blue: 0.92)))
            c.stroke(white, with: .color(brown), lineWidth: max(2, u * 0.045))
            c.fill(Path(ellipseIn: CGRect(x: ex + u * 0.02 - u * 0.065, y: y - u * 0.06 - u * 0.065, width: u * 0.13, height: u * 0.13)), with: .color(brown))
            c.fill(Path(ellipseIn: CGRect(x: ex - u * 0.026, y: y - u * 0.11, width: u * 0.044, height: u * 0.044)), with: .color(Color(red: 1, green: 0.98, blue: 0.92)))
        }
        // `happy`: both eyes curve shut for a moment during the hug's squeeze
        eye(x - u * 0.3, closed: happy)
        eye(x + u * 0.3, closed: wink || happy)
        var smile = Path()
        smile.addArc(center: CGPoint(x: x, y: y + u * 0.05), radius: u * 0.3, startAngle: .radians(0.15 * Double.pi), endAngle: .radians(0.85 * Double.pi), clockwise: false)
        c.stroke(smile, with: .color(brown), style: StrokeStyle(lineWidth: max(2, u * 0.06), lineCap: .round))
        c.fill(Path(ellipseIn: CGRect(x: x - u * 0.59, y: y + u * 0.03, width: u * 0.18, height: u * 0.18)), with: .color(Color(red: 0.98, green: 0.44, blue: 0.52).opacity(0.45)))
        c.fill(Path(ellipseIn: CGRect(x: x + u * 0.41, y: y + u * 0.03, width: u * 0.18, height: u * 0.18)), with: .color(Color(red: 0.98, green: 0.44, blue: 0.52).opacity(0.45)))
    }
}

// MARK: - The Starlight Sparkle badge on the main menu

/// The small Starlight Sparkle: a navy well with a cool grey crown edge, each earned cusp a solid
/// fill in its city's finish. With any Pristine piece, tiny still sparkle stars sit round the crown
/// (three; four once every piece is Pristine), edged in the keyline so they hold on a light surface
/// too. Drawn exactly as the web's prizeMolarIconSvg: its 28 x 24 box fitted into the badge.
public struct PrizeMolarBadge: View {
    /// x, y, radius in the web icon's 28 x 24 box (PRIZE_ICON_SPARKLES).
    static let sparkles: [(Double, Double, Double)] = [(25.4, 3.2, 2.2), (2.4, 3.6, 1.6), (26.2, 20.6, 1.5), (2.0, 20.4, 1.8)]

    public let finishes: [MolarFinish]

    public init(finishes: [MolarFinish]) {
        self.finishes = finishes
    }

    public var body: some View {
        Canvas { ctx, size in
            // the web icon's 28 x 24 box (10 units a molar unit, the crown's middle at 13.4, 12),
            // fitted into the badge, so crown and sparkles keep the web's proportions
            let u = min(size.width / 28, size.height / 24)
            let ox = (size.width - 28 * u) / 2
            let oy = (size.height - 24 * u) / 2
            let k = 10 * u
            func px(_ x: Double) -> Double { ox + (13.4 + x * 10) * u }
            func py(_ y: Double) -> Double { oy + (12 - y * 10) * u }
            func crown(_ grow: Double) -> Path {
                var p = Path()
                let core = CityFinale.Molar.core
                p.addRoundedRect(
                    in: CGRect(x: px(core.x - grow), y: py(core.y + core.h + grow), width: (core.w + grow * 2) * k, height: (core.h + grow * 2) * k),
                    cornerSize: CGSize(width: (core.r + grow) * k, height: (core.r + grow) * k)
                )
                for cusp in CityFinale.Molar.cusps {
                    let r = (CityFinale.Molar.lobeRadius + grow) * k
                    p.addEllipse(in: CGRect(x: px(cusp.x) - r, y: py(cusp.y) - r, width: r * 2, height: r * 2))
                }
                return p
            }
            ctx.fill(crown(0.09), with: .color(finaleHex(CityFinale.Look.crownEdge)))
            ctx.fill(crown(0), with: .color(finaleHex(CityFinale.Look.recess)))
            let r = CityFinale.Molar.cuspRadius * k
            for (i, cusp) in CityFinale.Molar.cusps.enumerated() {
                let f = i < finishes.count ? finishes[i] : .empty
                let rect = CGRect(x: px(cusp.x) - r, y: py(cusp.y) - r, width: r * 2, height: r * 2)
                if f == .empty {
                    ctx.stroke(Path(ellipseIn: rect), with: .color(Color(red: 0.886, green: 0.91, blue: 0.941).opacity(0.55)), style: StrokeStyle(lineWidth: 0.9 * u, dash: [1.6 * u, 1.2 * u]))
                } else {
                    let colors = CityFinale.finishColors(f)
                    ctx.fill(Path(ellipseIn: rect), with: .color(finaleHex(colors.light)))
                    ctx.stroke(Path(ellipseIn: rect), with: .color(finaleHex(colors.dark)), lineWidth: 0.9 * u)
                }
            }
            let pristine = (0..<CityFinale.campaignPieces).filter { $0 < finishes.count && finishes[$0] == .pristine }.count
            let stars = pristine == 0 ? 0 : (pristine == CityFinale.campaignPieces ? 4 : 3)
            for (x, y, sr) in Self.sparkles.prefix(stars) {
                let cxs = ox + x * u
                let cys = oy + y * u
                let star = FiveStarShape.path(center: CGPoint(x: cxs, y: cys), radius: sr * u)
                ctx.fill(star, with: .color(.white))
                ctx.stroke(star, with: .color(finaleHex(CityFinale.Look.keyline)), style: StrokeStyle(lineWidth: 0.35 * u, lineJoin: .round))
            }
        }
        .frame(width: 26, height: 22)
        .accessibilityHidden(true)
    }
}
