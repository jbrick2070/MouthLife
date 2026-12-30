import MouthLifeCore
import SceneKit
import SwiftUI

extension SCNAntialiasingMode {
    /// The view's anti-aliasing for a picture quality (`SceneAntialiasing.antialiasing(for:)`).
    init(_ antialiasing: SceneAntialiasing) {
        switch antialiasing {
        case .multisampling2X: self = .multisampling2X
        case .multisampling4X: self = .multisampling4X
        }
    }
}

#if canImport(UIKit)
import GameController
import UIKit

/// The stage's keyboard and controller hub on iPad and iPhone (slices 3.3 and 3.4; the Mac's twin is
/// `MacArcadeKeyboardFocus`): the HUD asks it to pause, mount the pause card's cursor and resume; the
/// playfield asks it for the pause card. It also knows whether a hardware keyboard is attached (the
/// legends show only then, §2.11) and counts keyboard and controller connections for the toast (K5).
@MainActor
@Observable
final class ArcadeInputFocus {
    fileprivate weak var playfield: InteractiveMetalSCNView?
    @ObservationIgnored fileprivate var mountedPauseCard: (stage: ObjectIdentifier, id: UUID, cursor: PadCursorController)?
    private(set) var pauseRequest = 0
    private(set) var gamepadPauseRequest = 0
    private(set) var gamepadResumeRequest = 0
    /// A hardware keyboard is attached (`GCKeyboard.coalesced`, read only for presence: Q12).
    private(set) var keyboardAttached = GCKeyboard.coalesced != nil
    /// Connections seen while the app runs (the HUD shows the connection toast on a change).
    private(set) var keyboardConnects = 0
    private(set) var padConnects = 0
    @ObservationIgnored private var observers: [any NSObjectProtocol] = []

    init() {
        let center = NotificationCenter.default
        observers.append(center.addObserver(forName: .GCKeyboardDidConnect, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.keyboardChanged(connected: true) }
        })
        observers.append(center.addObserver(forName: .GCKeyboardDidDisconnect, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.keyboardChanged(connected: false) }
        })
        observers.append(center.addObserver(forName: .GCControllerDidConnect, object: nil, queue: .main) { [weak self] note in
            guard (note.object as? GCController)?.extendedGamepad != nil else { return }
            MainActor.assumeIsolated { self?.padConnects &+= 1 }
        })
    }

    private func keyboardChanged(connected: Bool) {
        keyboardAttached = GCKeyboard.coalesced != nil
        if connected {
            keyboardConnects &+= 1
        } else {
            // A key held as the keyboard goes never sends its release.
            playfield?.cancelKeyboard()
        }
    }

    fileprivate func requestPause() { pauseRequest &+= 1 }
    fileprivate func requestGamepadPause() { gamepadPauseRequest &+= 1 }
    fileprivate func requestGamepadResume() { gamepadResumeRequest &+= 1 }

    func consumeGamepadPauseRequest(for stage: ObjectIdentifier?) -> Bool {
        playfield?.consumeGamepadPauseRequest(for: stage) == true
    }

    func consumeGamepadResumeRequest(for stage: ObjectIdentifier?, card: UUID) -> Bool {
        playfield?.consumeGamepadResumeRequest(for: stage, card: card) == true
    }

    /// The pause card is on screen with its cursor (2.8b): the controller drives that cursor.
    func mountPauseCard(_ card: UUID, for stage: ObjectIdentifier?, cursor: PadCursorController) {
        guard let stage else { return }
        mountedPauseCard = (stage, card, cursor)
        refreshGamepad()
    }

    func unmountPauseCard(_ card: UUID) {
        guard mountedPauseCard?.id == card else { return }
        mountedPauseCard = nil
        refreshGamepad()
    }

    func refreshGamepad() { playfield?.refreshGamepad() }

    func suspendPlayfield() {
        playfield?.suspendGamepad()
        playfield?.suspendKeyboard()
    }

    func resumePlayfield() {
        playfield?.resumeGamepad()
        playfield?.resumeKeyboard()
    }

    func resumeGamepad() { playfield?.resumeGamepad() }

    /// The Controls sheet closed: the playfield takes the keyboard if play is live (lane X).
    func focusPlayfield() { playfield?.syncKeyboardFocus() }
}

private struct ArcadeInputFocusKey: EnvironmentKey {
    static let defaultValue: ArcadeInputFocus? = nil
}

extension EnvironmentValues {
    var arcadeInputFocus: ArcadeInputFocus? {
        get { self[ArcadeInputFocusKey.self] }
        set { self[ArcadeInputFocusKey.self] = newValue }
    }
}

public struct MouthLife3DViewport: UIViewRepresentable {
    public let controller: MouthLifeSceneController
    /// True while something covers the whole screen (a finale): the game's scene stops drawing.
    public var paused: Bool
    /// The most frames a second the picture is drawn at: fewer on a calm screen, so a warm phone can cool.
    public var framesPerSecond: Int
    /// The picture quality in use. A value of this view, so a change of quality updates the view.
    public var quality: QualityTier
    var inputFocus: ArcadeInputFocus?
    var keyboardStage: ObjectIdentifier?
    var liveKeyboardStage: (() -> ObjectIdentifier?)?
    /// The stage is live now (no sheet, tutorial or finished stage): a value of this view, so a change
    /// updates it and the playfield takes or gives up the keyboard at once.
    var keyboardLive = false
    var gamepadStage: ObjectIdentifier?
    var liveGamepadStage: (() -> ObjectIdentifier?)?

    public init(controller: MouthLifeSceneController, paused: Bool = false, quality: QualityTier = .ultra, framesPerSecond: Int = 120) {
        self.controller = controller
        self.paused = paused
        self.framesPerSecond = framesPerSecond
        self.quality = quality
    }

    public func makeUIView(context: Context) -> InteractiveMetalSCNView {
        let scnView = InteractiveMetalSCNView(
            frame: .zero,
            options: [SCNView.Option.preferredRenderingAPI.rawValue: SCNRenderingAPI.metal.rawValue]
        )
        scnView.controller = controller
        scnView.scene = controller.scene
        scnView.pointOfView = controller.cameraNode
        scnView.delegate = controller
        scnView.preferredFramesPerSecond = framesPerSecond
        scnView.rendersContinuously = true
        scnView.isPlaying = true
        scnView.antialiasingMode = .multisampling4X
        scnView.backgroundColor = UIColor(red: 0.016, green: 0.063, blue: 0.110, alpha: 1.0)
        scnView.isMultipleTouchEnabled = true
        return scnView
    }

    public func updateUIView(_ uiView: InteractiveMetalSCNView, context: Context) {
        // SwiftUI calls this on every update of the screen around it. Each value is written only
        // when it really changes: setting the anti-aliasing rebuilds the view's render targets.
        if uiView.preferredFramesPerSecond != framesPerSecond { uiView.preferredFramesPerSecond = framesPerSecond }
        if uiView.isPlaying == paused { uiView.isPlaying = !paused }
        if uiView.rendersContinuously == paused { uiView.rendersContinuously = !paused }
        let antialiasing = SCNAntialiasingMode(SceneAntialiasing.antialiasing(for: quality))
        if uiView.antialiasingMode != antialiasing { uiView.antialiasingMode = antialiasing }
        if uiView.finaleShowing != paused { uiView.finaleShowing = paused }
        uiView.configureKeyboard(focus: inputFocus, stage: keyboardStage, liveStage: liveKeyboardStage)
        uiView.configureGamepad(stage: gamepadStage, liveStage: liveGamepadStage)
    }

    public static func dismantleUIView(_ uiView: InteractiveMetalSCNView, coordinator: ()) {
        uiView.detachGamepad()
    }
}

public final class InteractiveMetalSCNView: SCNView {
    public weak var controller: MouthLifeSceneController?
    private var lastTouchPoint: CGPoint = .zero
    /// The one finger that drives the scene (the rule and its tests: `ScenePointerOwner`; web twin:
    /// the steering pointer in `InputManager`). Other fingers are ignored, so lifting a second
    /// finger never lets go of a held scrub. Only the finger's identity is kept, never the
    /// system's touch object: each new touch asks the system which fingers are on the screen now.
    private var owner = ScenePointerOwner()
    /// For the test diary: when the owner landed, and the input epoch for which a touch kept out
    /// was last noted. The epoch moves on with each stage, pause and finale, so the line is written
    /// at most once for each of those, however many second fingers land during play.
    private var ownerSinceUptime: TimeInterval = 0
    private var refusalNotedEpoch: Int?
    /// A finale covers the scene: a finger still down on it lets go.
    var finaleShowing = false {
        didSet {
            guard finaleShowing != oldValue else { return }
            if finaleShowing { letGo() }
            syncKeyboardFocus()
            gamepad?.refresh()
        }
    }

    // Keyboard (slice 3.3, lane `uipress`). Keys are read by physical position (`UIKey.keyCode`, the
    // HID usage), never by the character the layout types. What a key does comes from the live table
    // (the scene controller's `StageControls`); these are the keys this view took a press for, so
    // their release is its own too.
    private weak var inputFocus: ArcadeInputFocus?
    private var keyboardStage: ObjectIdentifier?
    private var liveKeyboardStage: (() -> ObjectIdentifier?)?
    private var keyboardSuspended = false
    private var keyboardFocusScheduled = false
    /// Waiting for a sheet on its way out before asking again (lane X).
    private var sheetWaitScheduled = false
    private var heldKeys: Set<Int> = []
    /// Only a real change of the playfield's size lets go of keys and the controller (F20).
    private var sizeGate = SizeChangeGate()

    // Controller (slice 3.4): the one pad owner, shared with the Mac.
    private var gamepad: StageGamepad?
    private var gamepadStage: ObjectIdentifier?
    private var liveGamepadStage: (() -> ObjectIdentifier?)?
    private var gamepadPauseStage: ObjectIdentifier?
    /// `willResignActive` came and `didBecomeActive` has not yet.
    private var appResigning = false

    public override func layoutSubviews() {
        super.layoutSubviews()
        controller?.updateViewportSize(bounds.size, safeBottom: safeAreaInsets.bottom)
        // Rotation, Stage Manager, split view or an iPhone Duo split change: held keys and controller
        // buttons let go and need a fresh press. A layout pass with the same size changes nothing, and
        // the owning finger keeps steering.
        if sizeGate.observe(width: Double(bounds.width), height: Double(bounds.height)) {
            letGoKeysAndPad()
        }
    }

    public override func willMove(toWindow newWindow: UIWindow?) {
        super.willMove(toWindow: newWindow)
        let center = NotificationCenter.default
        center.removeObserver(self, name: UIApplication.willResignActiveNotification, object: nil)
        center.removeObserver(self, name: UIApplication.didBecomeActiveNotification, object: nil)
        center.removeObserver(self, name: PadCursorController.activeDidChange, object: nil)
        center.removeObserver(self, name: ControlsScreen.openedNotification, object: nil)
        if newWindow != nil {
            center.addObserver(self, selector: #selector(appWillResignActive), name: UIApplication.willResignActiveNotification, object: nil)
            center.addObserver(self, selector: #selector(appDidBecomeActive), name: UIApplication.didBecomeActiveNotification, object: nil)
            // The Controls screen's route: the screen appearing or going routes the pad again.
            center.addObserver(self, selector: #selector(routeChanged), name: PadCursorController.activeDidChange, object: nil)
            center.addObserver(self, selector: #selector(controlsScreenOpened), name: ControlsScreen.openedNotification, object: nil)
        } else {
            letGo()
            cancelKeyboard()
            detachGamepad()
            appResigning = false
        }
    }

    public override func didMoveToWindow() {
        super.didMoveToWindow()
        if gamepad == nil, window != nil, let controller {
            gamepad = StageGamepad(
                scene: controller,
                liveRoute: { [weak self] in self?.currentGamepadRoute },
                canChangePauseCard: { [weak self] in
                    guard let self else { return false }
                    return inputFocus?.playfield === self
                },
                cursor: { [weak self] route in self?.gamepadCursor(for: route) },
                requestPause: { [weak self] in self?.inputFocus?.requestGamepadPause() },
                requestResume: { [weak self] in self?.inputFocus?.requestGamepadResume() }
            )
            gamepad?.attach()
            controller.onControlsRetabled = { [weak self] in self?.refreshGamepad() }
        }
        gamepad?.refresh()
        syncKeyboardFocus()
    }

    /// Lock, Control Center, the notification shade, the app switcher or a call: the finger, every
    /// held key and the controller let go (I1); nothing held acts when the app comes back.
    @objc private func appWillResignActive() {
        appResigning = true
        letGo()
        letGoKeysAndPad()
        gamepad?.suspend()
    }

    @objc private func appDidBecomeActive() {
        appResigning = false
        gamepad?.refresh()
        syncKeyboardFocus()
    }

    @objc private func routeChanged() {
        gamepad?.refresh()
        syncKeyboardFocus()
    }

    /// The Controls screen opened, from any entry: every held key and controller button lets go
    /// (§5.6), so nothing held into the screen acts when play comes back.
    @objc private func controlsScreenOpened() {
        heldKeys.removeAll(keepingCapacity: true)
        controller?.letGoControls()
    }

    /// Drops the owning finger and tells the scene it lifted. Called when the app stops being
    /// active, when the view leaves its window and when a finale covers it: after none of those is
    /// the system sure to say "ended" or "cancelled" for a finger that was down. A finger still
    /// down afterwards does nothing more; the scene waits for a new touch.
    private func letGo() {
        guard owner.releaseAll() else { return }
        controller?.handlePointerUp()
    }

    /// The key and controller lanes let go (a real resize, the app resigning): each needs a fresh
    /// press. The owning finger is not touched.
    private func letGoKeysAndPad() {
        heldKeys.removeAll(keepingCapacity: true)
        controller?.letGoControls(lane: .uipress)
        controller?.letGoControls(lane: .pad)
    }

    // MARK: Controller route (slice 3.4)

    /// The route that owns the controller now (`PadRoute.choose` from what iOS knows): the Controls
    /// screen whenever it shows, from any entry; else the mounted pause card while paused; else the
    /// live stage, with no sheet up, the scene foreground-active and no finale.
    private var currentGamepadRoute: StageGamepad.Route? {
        guard let controller, let window else { return nil }
        let stage = gamepadStage.flatMap { liveGamepadStage?() == $0 ? $0 : nil }
        let card = inputFocus?.mountedPauseCard.flatMap { stage != nil && $0.stage == stage ? $0 : nil }
        let controls = PadCursorController.active
        var facts = PadRouteFacts.IOS()
        facts.foregroundActive = UIApplication.shared.applicationState == .active
        facts.resigning = appResigning
        facts.controlsShowing = controls != nil
        facts.sheetPresented = window.rootViewController?.presentedViewController != nil
        facts.stageLive = stage != nil
        facts.finale = finaleShowing
        facts.pauseCardMounted = card != nil
        facts.paused = controller.arcadePaused
        facts.stageSuspended = stage != nil && stage == gamepadPauseStage
        switch PadRoute.choose(PadRouteFacts(ios: facts)) {
        case .none:
            return nil
        case .controls:
            guard let controls else { return nil }
            let id = ObjectIdentifier(controls)
            return .init(session: id, inputEpoch: controller.pointerEpoch, kind: .menu(.controls(id)))
        case .pauseCard:
            guard let stage, let card else { return nil }
            return .init(session: stage, inputEpoch: controller.pointerEpoch, kind: .menu(.pauseCard(card.id)))
        case .stage:
            guard let stage else { return nil }
            return .init(session: stage, inputEpoch: controller.pointerEpoch)
        }
    }

    /// The cursor a menu route drives: the mounted pause card's, or the Controls screen on top.
    private func gamepadCursor(for route: StageGamepad.Route) -> PadCursorController? {
        switch route.kind {
        case .stage:
            return nil
        case let .menu(.pauseCard(id)):
            guard let card = inputFocus?.mountedPauseCard, card.id == id else { return nil }
            return card.cursor
        case let .menu(.controls(id)):
            guard let active = PadCursorController.active, ObjectIdentifier(active) == id else { return nil }
            return active
        }
    }

    fileprivate func refreshGamepad() { gamepad?.refresh() }

    fileprivate func configureGamepad(stage: ObjectIdentifier?, liveStage: (() -> ObjectIdentifier?)?) {
        gamepadStage = stage
        liveGamepadStage = liveStage
        gamepad?.refresh()
    }

    fileprivate func suspendGamepad() {
        gamepadPauseStage = keyboardStage
        gamepad?.suspend()
    }

    fileprivate func resumeGamepad() {
        gamepadPauseStage = nil
        // A newly mounted HUD cannot consume an event sent to its predecessor.
        gamepad?.cancelTransition()
        gamepad?.refresh()
    }

    fileprivate func consumeGamepadPauseRequest(for stage: ObjectIdentifier?) -> Bool {
        gamepad?.consumePauseRequest(for: stage) == true
    }

    fileprivate func consumeGamepadResumeRequest(for stage: ObjectIdentifier?, card: UUID) -> Bool {
        gamepad?.consumeResumeRequest(for: stage, card: card) == true
    }

    fileprivate func detachGamepad() {
        gamepad?.detach()
        gamepad = nil
    }

    // MARK: Keyboard (slice 3.3)

    /// The playfield may take key presses: a live stage at play, no sheet over it, no finale, the
    /// app active. A sheet's text field (the Restore code) always wins, because a sheet is up.
    private var canOwnKeyboard: Bool { PlayfieldFocus.canOwn(focusFacts) }

    /// What the playfield knows about who should hold the keyboard (lane X, `PlayfieldFocus`, shared
    /// with the Mac). A sheet's text field always wins because the sheet is up.
    private var focusFacts: PlayfieldFocusFacts {
        var facts = PlayfieldFocusFacts()
        guard let window else { return facts }
        facts.windowKey = true
        facts.appActive = !appResigning
        facts.sheetUp = window.rootViewController?.presentedViewController != nil
        facts.stageLive = keyboardStage != nil && liveKeyboardStage?() == keyboardStage
        facts.suspended = keyboardSuspended
        facts.paused = controller?.arcadePaused != false
        facts.finale = finaleShowing
        facts.playfieldFocused = isFirstResponder
        return facts
    }

    private var ownsKeyboard: Bool { canOwnKeyboard && isFirstResponder }

    fileprivate func configureKeyboard(focus: ArcadeInputFocus?, stage: ObjectIdentifier?, liveStage: (() -> ObjectIdentifier?)?) {
        inputFocus = focus
        focus?.playfield = self
        liveKeyboardStage = liveStage
        if keyboardStage != stage {
            keyboardStage = stage
            keyboardSuspended = false
            cancelKeyboard()
        }
        syncKeyboardFocus()
    }

    fileprivate func suspendKeyboard() {
        keyboardSuspended = true
        cancelKeyboard()
        syncKeyboardFocus()
    }

    fileprivate func resumeKeyboard() {
        keyboardSuspended = false
        syncKeyboardFocus()
    }

    /// The playfield is first responder whenever it may own the keyboard (stage mount, after the
    /// pause card, the Controls sheet or the tutorial closes) and gives it up otherwise. Asked on the
    /// next turn of the main loop, after SwiftUI has finished presenting or dismissing.
    fileprivate func syncKeyboardFocus() {
        if canOwnKeyboard {
            guard !isFirstResponder, !keyboardFocusScheduled else { return }
            keyboardFocusScheduled = true
            Task { @MainActor [weak self] in
                guard let self else { return }
                keyboardFocusScheduled = false
                if waitForSheetToGo() { return }
                guard canOwnKeyboard, !isFirstResponder, becomeFirstResponder() else { return }
                // F21: the playfield is the focused item too, so a HUD button iPadOS had focused
                // never takes Space (nothing happens where keyboard focus is not in use).
                UIFocusSystem.focusSystem(for: self)?.requestFocusUpdate(to: self)
            }
        } else {
            if isFirstResponder { _ = resignFirstResponder() }
            // Paused, under a sheet or a finale: the system's focus may go to the card's buttons.
            if isFocused { setNeedsFocusUpdate() }
            _ = waitForSheetToGo()
        }
    }

    /// A sheet still on its way out is all that keeps the playfield from the keyboard (the Controls
    /// sheet closed by a controller's Resume, after the card has gone): ask again once its dismissal
    /// has finished, or the keyboard stays dead until something else asks (lane X).
    private func waitForSheetToGo() -> Bool {
        guard !sheetWaitScheduled, let presented = window?.rootViewController?.presentedViewController,
              PlayfieldFocus.waitsForSheet(focusFacts, sheetLeaving: presented.isBeingDismissed),
              let transition = presented.transitionCoordinator else { return false }
        sheetWaitScheduled = true
        transition.animate(alongsideTransition: nil) { [weak self] _ in
            MainActor.assumeIsolated {
                self?.sheetWaitScheduled = false
                self?.syncKeyboardFocus()
            }
        }
        return true
    }

    public override var canBecomeFirstResponder: Bool { canOwnKeyboard }

    // MARK: Focus engine (F21)

    /// With a hardware keyboard, iPadOS can put its focus on the HUD's buttons, and a focused button
    /// takes Space. While the playfield owns the keyboard it is the focused item, and the focus stays
    /// on it (Tab does nothing in play), so arrows and Space reach `pressesBegan` and never press a
    /// HUD button. Once it gives the keyboard up, focus moves freely again.
    public override var canBecomeFocused: Bool { canOwnKeyboard }

    public override func shouldUpdateFocus(in context: UIFocusUpdateContext) -> Bool {
        if ownsKeyboard, context.previouslyFocusedItem === self, context.nextFocusedItem !== self { return false }
        return super.shouldUpdateFocus(in: context)
    }

    public override func resignFirstResponder() -> Bool {
        guard super.resignFirstResponder() else { return false }
        cancelKeyboard()
        return true
    }

    /// Bound keys go to the live table on lane `uipress` and stop here, so they never reach the
    /// system's focus (Space never presses a focused HUD button: F21). Tab, Cmd, Ctrl and Option
    /// shortcuts and unbound keys go on up the responder chain.
    public override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
        var passed = Set<UIPress>()
        for press in presses {
            guard let key = press.key else {
                passed.insert(press)
                continue
            }
            let code = key.keyCode.rawValue
            let flags = key.modifierFlags.rawValue
            if let hid = HID(uiKeyCode: code) {
                IOSKeyLabelProvider.shared.learn(token: hid.token, characters: key.charactersIgnoringModifiers, modifierFlags: flags)
            }
            guard ownsKeyboard, let controller else {
                passed.insert(press)
                continue
            }
            switch IOSKeyboard.press(keyCode: code, modifierFlags: flags, bound: { controller.controlAction($0) != nil }) {
            case .pass:
                passed.insert(press)
            case let .take(token):
                // No repeats: a key already held does nothing more until it is released.
                guard heldKeys.insert(code).inserted else { continue }
                act(on: controller.pressControl(token, lane: .uipress, fresh: true), lane: .uipress)
            }
        }
        if !passed.isEmpty { super.pressesBegan(passed, with: event) }
    }

    public override func pressesEnded(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
        let passed = releaseKeys(presses)
        if !passed.isEmpty { super.pressesEnded(passed, with: event) }
    }

    public override func pressesCancelled(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
        let passed = releaseKeys(presses)
        if !passed.isEmpty { super.pressesCancelled(passed, with: event) }
    }

    /// Releases the keys this view took; returns the presses that were not its own.
    private func releaseKeys(_ presses: Set<UIPress>) -> Set<UIPress> {
        var passed = Set<UIPress>()
        for press in presses {
            guard let code = press.key?.keyCode.rawValue, heldKeys.remove(code) != nil else {
                passed.insert(press)
                continue
            }
            if let hid = HID(uiKeyCode: code) { controller?.releaseControl(hid.token, lane: .uipress) }
        }
        return passed
    }

    /// The immediate actions a key asked for, on the main thread.
    private func act(on immediate: [ImmediateAction], lane: ControlLane) {
        for action in immediate {
            switch action {
            case .pause:
                // The resolver already let go of every lane. Stop the keyboard and the controller at
                // once, before SwiftUI opens its Pause card.
                suspendGamepad()
                suspendKeyboard()
                inputFocus?.requestPause()
            case .toggleAutoScrub, .controlsOverlay:
                controller?.controlsImmediate(action, lane: lane)
            case .mute, .fullscreen:
                // The web's only.
                break
            }
        }
    }

    fileprivate func cancelKeyboard() {
        heldKeys.removeAll(keepingCapacity: true)
        controller?.letGoControls(lane: .uipress)
    }

    // MARK: Touch

    /// A touch's identity for as long as it is down (the system uses the object again afterwards).
    private static func key(_ touch: UITouch) -> Int {
        Int(bitPattern: ObjectIdentifier(touch))
    }

    public override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
        // Under a finale the scene takes no touch at all (as on the Mac).
        guard !finaleShowing, let touch = touches.first else { return }
        // Every finger the system says is on the screen now. With no event to ask, nobody is known
        // to be down and the new touch counts.
        var live = Set<Int>()
        for other in event?.allTouches ?? [] where other.phase != .ended && other.phase != .cancelled {
            live.insert(Self.key(other))
        }
        // A second finger neither takes over nor double-taps while the first is really down.
        guard owner.began(Self.key(touch), liveKeys: live, epoch: controller?.pointerEpoch ?? 0) else {
            noteRefusedTouch(event)
            return
        }
        ownerSinceUptime = ProcessInfo.processInfo.systemUptime
        // A touch on the playfield takes the keyboard if play is live, as a click does on the Mac.
        syncKeyboardFocus()
        let pt = touch.location(in: self)
        lastTouchPoint = pt
        controller?.handlePointerDown(at: pt, in: self)
    }

    public override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard let controller else { return }
        let epoch = controller.pointerEpoch
        guard let touch = touches.first(where: { owner.drives(Self.key($0), epoch: epoch) }) else { return }
        let pt = touch.location(in: self)
        let delta = CGSize(width: pt.x - lastTouchPoint.x, height: pt.y - lastTouchPoint.y)
        lastTouchPoint = pt
        controller.handlePointerMove(at: pt, delta: delta, in: self)
    }

    public override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
        releaseOwner(ifAmong: touches)
    }

    public override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {
        releaseOwner(ifAmong: touches)
    }

    private func releaseOwner(ifAmong touches: Set<UITouch>) {
        guard owner.ended(Set(touches.map(Self.key))) else { return }
        controller?.handlePointerUp()
    }

    /// One diary line per stage (per input epoch): a new touch was kept out because another finger
    /// is held. It says what the system reports of that finger and how long it has been down, which
    /// tells a second finger at play from a finger that left without the view being told.
    private func noteRefusedTouch(_ event: UIEvent?) {
        let epoch = controller?.pointerEpoch ?? 0
        guard refusalNotedEpoch != epoch else { return }
        refusalNotedEpoch = epoch
        crumb(refusedTouchLine(event))
    }

    private func refusedTouchLine(_ event: UIEvent?) -> String {
        let all = event?.allTouches ?? []
        let held = all.first { Self.key($0) == owner.key }
        let heldSec = ProcessInfo.processInfo.systemUptime - ownerSinceUptime
        return "touch on the 3D view refused: another finger is held (\(Self.phaseName(held?.phase)), down for \(String(format: "%.1f", heldSec)) s, \(all.count) on the screen)"
    }

    private static func phaseName(_ phase: UITouch.Phase?) -> String {
        guard let phase else { return "gone" }
        switch phase {
        case .began: return "began"
        case .moved: return "moving"
        case .stationary: return "resting"
        case .ended: return "ended"
        case .cancelled: return "cancelled"
        default: return "other"
        }
    }
}

#elseif canImport(AppKit)
import AppKit
import Carbon.HIToolbox

@MainActor
@Observable
final class MacArcadeKeyboardFocus {
    fileprivate weak var playfield: InteractiveMetalSCNView?
    @ObservationIgnored fileprivate var mountedPauseCard: (stage: ObjectIdentifier, id: UUID, cursor: PadCursorController)?
    private(set) var pauseRequest = 0
    private(set) var gamepadPauseRequest = 0
    private(set) var gamepadResumeRequest = 0
    private(set) var playfieldFocused = false

    fileprivate func requestPause() { pauseRequest &+= 1 }
    fileprivate func requestGamepadPause() { gamepadPauseRequest &+= 1 }
    fileprivate func requestGamepadResume() { gamepadResumeRequest &+= 1 }

    func consumeGamepadPauseRequest(for stage: ObjectIdentifier?) -> Bool {
        playfield?.consumeGamepadPauseRequest(for: stage) == true
    }

    func consumeGamepadResumeRequest(for stage: ObjectIdentifier?, card: UUID) -> Bool {
        playfield?.consumeGamepadResumeRequest(for: stage, card: card) == true
    }

    /// The pause card is on screen with its cursor (2.8b): the controller drives that cursor.
    func mountPauseCard(_ card: UUID, for stage: ObjectIdentifier?, cursor: PadCursorController) {
        guard let stage else { return }
        mountedPauseCard = (stage, card, cursor)
        refreshGamepad()
    }

    func unmountPauseCard(_ card: UUID) {
        guard mountedPauseCard?.id == card else { return }
        mountedPauseCard = nil
        refreshGamepad()
    }

    func refreshGamepad() { playfield?.refreshGamepad() }

    func suspendPlayfield() {
        playfield?.suspendGamepad()
        playfield?.suspendKeyboard()
    }

    func resumePlayfield() {
        playfield?.resumeGamepad()
        playfield?.resumeKeyboard()
    }

    func resumeGamepad() { playfield?.resumeGamepad() }
    /// The HUD's "Focus the playfield" and the Controls sheet closing: the playfield takes the keyboard
    /// if play is live (lane X).
    func focusPlayfield() { playfield?.reclaimKeyboardFocus() }

    fileprivate func updateFocusIndicator() {
        // AppKit calls becomeFirstResponder before updating the window's firstResponder.
        // SwiftUI might also be updating the representable when eligibility changes.
        Task { @MainActor [weak self] in
            guard let self else { return }
            self.playfieldFocused = self.playfield?.ownsKeyboard == true
        }
    }
}

private struct MacArcadeKeyboardFocusKey: EnvironmentKey {
    static let defaultValue: MacArcadeKeyboardFocus? = nil
}

extension EnvironmentValues {
    var macArcadeKeyboardFocus: MacArcadeKeyboardFocus? {
        get { self[MacArcadeKeyboardFocusKey.self] }
        set { self[MacArcadeKeyboardFocusKey.self] = newValue }
    }

    /// The stage's input hub under its cross-platform name (the HUD reads this on every OS).
    var arcadeInputFocus: MacArcadeKeyboardFocus? {
        get { self[MacArcadeKeyboardFocusKey.self] }
        set { self[MacArcadeKeyboardFocusKey.self] = newValue }
    }
}

/// The Mac's input hub is the keyboard-focus hub (iPad and iPhone have their own `ArcadeInputFocus`).
typealias ArcadeInputFocus = MacArcadeKeyboardFocus

public struct MouthLife3DViewport: NSViewRepresentable {
    public let controller: MouthLifeSceneController
    /// True while something covers the whole screen (a finale): the game's scene stops drawing.
    public var paused: Bool
    /// The most frames a second the picture is drawn at: fewer on a calm screen, so a warm phone can cool.
    public var framesPerSecond: Int
    /// The picture quality in use. A value of this view, so a change of quality updates the view.
    public var quality: QualityTier
    var keyboardFocus: MacArcadeKeyboardFocus?
    var keyboardStage: ObjectIdentifier?
    var liveKeyboardStage: (() -> ObjectIdentifier?)?
    var keyboardLabel: String?
    var gamepadStage: ObjectIdentifier?
    var liveGamepadStage: (() -> ObjectIdentifier?)?

    public init(controller: MouthLifeSceneController, paused: Bool = false, quality: QualityTier = .ultra, framesPerSecond: Int = 120) {
        self.controller = controller
        self.paused = paused
        self.framesPerSecond = framesPerSecond
        self.quality = quality
    }

    public func makeNSView(context: Context) -> InteractiveMetalSCNView {
        let scnView = InteractiveMetalSCNView(
            frame: .zero,
            options: [SCNView.Option.preferredRenderingAPI.rawValue: SCNRenderingAPI.metal.rawValue]
        )
        scnView.controller = controller
        scnView.scene = controller.scene
        scnView.pointOfView = controller.cameraNode
        scnView.delegate = controller
        scnView.preferredFramesPerSecond = framesPerSecond
        scnView.rendersContinuously = true
        scnView.isPlaying = true
        scnView.antialiasingMode = SCNAntialiasingMode(SceneAntialiasing.antialiasing(for: quality))
        scnView.backgroundColor = NSColor(srgbRed: 0.016, green: 0.063, blue: 0.110, alpha: 1.0)
        return scnView
    }

    public func updateNSView(_ nsView: InteractiveMetalSCNView, context: Context) {
        // As on the iPhone: SwiftUI calls this on every update of the screen around it, so each
        // value is written only when it really changes (setting the anti-aliasing rebuilds the
        // view's render targets), and the picture quality now sets the anti-aliasing here too (C-9).
        if nsView.preferredFramesPerSecond != framesPerSecond { nsView.preferredFramesPerSecond = framesPerSecond }
        if nsView.isPlaying == paused { nsView.isPlaying = !paused }
        if nsView.rendersContinuously == paused { nsView.rendersContinuously = !paused }
        let antialiasing = SCNAntialiasingMode(SceneAntialiasing.antialiasing(for: quality))
        if nsView.antialiasingMode != antialiasing { nsView.antialiasingMode = antialiasing }
        if nsView.finaleShowing != paused { nsView.finaleShowing = paused }
        nsView.configureKeyboard(
            focus: keyboardFocus, stage: keyboardStage, liveStage: liveKeyboardStage, label: keyboardLabel
        )
        nsView.configureGamepad(stage: gamepadStage, liveStage: liveGamepadStage)
    }

    public static func dismantleNSView(_ nsView: InteractiveMetalSCNView, coordinator: ()) {
        nsView.detachGamepad()
    }
}

public final class InteractiveMetalSCNView: SCNView {
    public weak var controller: MouthLifeSceneController?
    private var lastMousePt: CGPoint = .zero
    /// A finale covers the stage (the mode is still the stage's): clicks must not reach the game,
    /// and a button held when it starts lets go.
    var finaleShowing = false {
        didSet { if finaleShowing && !oldValue { letGoOfMouse() } }
    }
    /// The left button went down on the scene; drags drive it only while held and only until the
    /// controller lets go of held input (`pointerEpoch`), as a finger does on iOS.
    private var mouseHeld = false
    private var mouseEpoch: Int = 0
    private var releaseWatch: NSTrackingArea?
    private weak var keyboardFocus: MacArcadeKeyboardFocus?
    private var keyboardStage: ObjectIdentifier?
    private var liveKeyboardStage: (() -> ObjectIdentifier?)?
    private var keyboardLabel: String?
    private var keyboardSuspended = false
    private var keyboardReclaimScheduled = false
    /// Hands this window's keys that land elsewhere during live play to the playfield (lane X).
    private var strayKeyMonitor: Any?
    private var gamepad: StageGamepad?
    private var gamepadStage: ObjectIdentifier?
    private var liveGamepadStage: (() -> ObjectIdentifier?)?
    private var gamepadPauseStage: ObjectIdentifier?
    private var gamepadAppResigning = false
    private var gamepadSheetOpening = false

    // Keys are read by physical position (`HID(macKeyCode:)`), never by the character the layout
    // types: W A S D, Space, E, Q and R stay where they are under Russian, Korean, Japanese or
    // French input, and a Space typed as a no-break space still scrubs (C-8). A key is released by
    // the same physical code. What a key does comes from the live table (slice 2.4: the scene
    // controller's `StageControls`, lane `appkit`); these are the keys this view took a keyDown for,
    // so their keyUp is its own too.
    private var heldKeys: Set<UInt16> = []
    private static let shortcutModifiers: NSEvent.ModifierFlags = [.command, .control, .option]

    /// The route that owns the controller now (`PadRoute.choose`, slice 2.8b): the Controls screen
    /// whose window is key, from any entry; else the mounted pause card while paused; else the stage.
    private var currentGamepadRoute: StageGamepad.Route? {
        guard let controller, let window else { return nil }
        let stage = gamepadStage.flatMap { liveGamepadStage?() == $0 ? $0 : nil }
        let card = keyboardFocus?.mountedPauseCard.flatMap { stage != nil && $0.stage == stage ? $0 : nil }
        let controls = PadCursorController.active.flatMap { $0.window?.isKeyWindow == true ? $0 : nil }
        var facts = PadRouteFacts()
        facts.appActive = NSApp.isActive && !gamepadAppResigning
        facts.modalWindow = NSApp.modalWindow != nil
        facts.controlsWindowKey = controls != nil
        facts.stageLive = stage != nil
        facts.stageWindowKey = window.isKeyWindow && window.attachedSheet == nil && !gamepadSheetOpening
        facts.finale = finaleShowing
        facts.pauseCardMounted = card != nil
        facts.paused = controller.arcadePaused
        facts.stageSuspended = stage != nil && stage == gamepadPauseStage
        switch PadRoute.choose(facts) {
        case .none:
            return nil
        case .controls:
            guard let controls else { return nil }
            let id = ObjectIdentifier(controls)
            return .init(session: id, inputEpoch: controller.pointerEpoch, kind: .menu(.controls(id)))
        case .pauseCard:
            guard let stage, let card else { return nil }
            return .init(session: stage, inputEpoch: controller.pointerEpoch, kind: .menu(.pauseCard(card.id)))
        case .stage:
            guard let stage else { return nil }
            return .init(session: stage, inputEpoch: controller.pointerEpoch)
        }
    }

    /// The cursor a menu route drives: the mounted pause card's, or the Controls screen on top.
    private func gamepadCursor(for route: StageGamepad.Route) -> PadCursorController? {
        switch route.kind {
        case .stage:
            return nil
        case let .menu(.pauseCard(id)):
            guard let card = keyboardFocus?.mountedPauseCard, card.id == id else { return nil }
            return card.cursor
        case let .menu(.controls(id)):
            guard let active = PadCursorController.active, ObjectIdentifier(active) == id else { return nil }
            return active
        }
    }

    fileprivate func refreshGamepad() { gamepad?.refresh() }

    fileprivate func configureGamepad(stage: ObjectIdentifier?, liveStage: (() -> ObjectIdentifier?)?) {
        gamepadStage = stage
        liveGamepadStage = liveStage
        gamepad?.refresh()
    }

    fileprivate func suspendGamepad() {
        gamepadPauseStage = keyboardStage
        gamepad?.suspend()
    }

    fileprivate func resumeGamepad() {
        gamepadPauseStage = nil
        // A newly mounted HUD cannot consume an event sent to its predecessor.
        gamepad?.cancelTransition()
        gamepad?.refresh()
    }

    fileprivate func consumeGamepadPauseRequest(for stage: ObjectIdentifier?) -> Bool {
        gamepad?.consumePauseRequest(for: stage) == true
    }

    fileprivate func consumeGamepadResumeRequest(for stage: ObjectIdentifier?, card: UUID) -> Bool {
        gamepad?.consumeResumeRequest(for: stage, card: card) == true
    }

    fileprivate func detachGamepad() {
        gamepad?.detach()
        gamepad = nil
    }

    /// What the playfield knows about who should hold the keyboard (lane X, `PlayfieldFocus`).
    private var focusFacts: PlayfieldFocusFacts {
        var facts = PlayfieldFocusFacts()
        guard let window else { return facts }
        facts.windowKey = window.isKeyWindow
        facts.appActive = NSApp.isActive
        facts.sheetUp = window.attachedSheet != nil
        facts.stageLive = keyboardStage != nil && liveKeyboardStage?() == keyboardStage
        facts.suspended = keyboardSuspended
        facts.paused = controller?.arcadePaused != false
        facts.finale = finaleShowing
        let responder = window.firstResponder
        facts.textInputFocused = (responder as? NSTextView).map { $0.isFieldEditor || $0.isEditable } == true
            || (responder as? NSTextField)?.isEditable == true
        facts.playfieldFocused = responder === self
        return facts
    }

    private var canOwnKeyboard: Bool { PlayfieldFocus.canOwn(focusFacts) }

    fileprivate var ownsKeyboard: Bool {
        canOwnKeyboard && window?.firstResponder === self
    }

    fileprivate func configureKeyboard(
        focus: MacArcadeKeyboardFocus?,
        stage: ObjectIdentifier?,
        liveStage: (() -> ObjectIdentifier?)?,
        label: String?
    ) {
        keyboardFocus = focus
        focus?.playfield = self
        liveKeyboardStage = liveStage
        let stageChanged = keyboardStage != stage
        let eligible = label != nil
        let wasEligible = keyboardLabel != nil
        if stageChanged {
            keyboardStage = stage
            keyboardSuspended = false
        }
        if keyboardLabel != label {
            keyboardLabel = label
            setAccessibilityLabel(label)
            setAccessibilityRole(eligible ? .group : nil)
        }
        guard stageChanged || wasEligible != eligible else { return }
        cancelKeyboard()
        setAccessibilityElement(eligible && !keyboardSuspended)
        if !eligible { relinquishKeyboardFocus() }
        // A stage mounting, or becoming live again after an overlay, a prompt or a sheet: the playfield
        // takes the keyboard (lane X; before, only a new stage asked).
        reclaimKeyboardFocus()
        focus?.updateFocusIndicator()
    }

    fileprivate func suspendKeyboard() {
        keyboardSuspended = true
        cancelKeyboard()
        setAccessibilityElement(false)
        relinquishKeyboardFocus()
    }

    fileprivate func resumeKeyboard() {
        keyboardSuspended = false
        setAccessibilityElement(keyboardLabel != nil)
        // Resume, the layout notice's OK, a controller's Resume: play is live again.
        reclaimKeyboardFocus()
    }

    /// Whenever play is live and no sheet or text field needs the keyboard, the playfield is first
    /// responder (lane X, `PlayfieldFocus.shouldReclaim`). Asked at every moment play may become live
    /// again: Resume, the window becoming key, the app coming back, a sheet ending, the stage becoming
    /// live. Asked on the next turn of the main loop, after SwiftUI has finished closing the card and
    /// AppKit has put back the window's own first responder. Before, only a new stage or Resume asked,
    /// once, and the owner's Space did nothing after System Settings until a click.
    fileprivate func reclaimKeyboardFocus() {
        guard !keyboardReclaimScheduled else { return }
        keyboardReclaimScheduled = true
        Task { @MainActor [weak self] in
            guard let self else { return }
            keyboardReclaimScheduled = false
            // A field editor that kept focus across a transition owns its text and composition.
            guard let window, PlayfieldFocus.shouldReclaim(focusFacts) else { return }
            window.makeFirstResponder(self)
            keyboardFocus?.updateFocusIndicator()
        }
    }

    /// A key that reached this window while something else is first responder during live play (SwiftUI
    /// gave a HUD button its focus back as the card went, the window itself holds it): the playfield
    /// takes the keyboard and the key acts at once, so the first Space scrubs and Space never presses
    /// a focused button in play (`PlayfieldFocus.takesStrayKey`). Returns true when it took the key.
    private func takeStrayKey(_ event: NSEvent) -> Bool {
        guard event.window === window, let window, let controller else { return false }
        let token: String?
        switch event.type {
        case .keyDown:
            token = HID(macKeyCode: event.keyCode)?.token
        case .flagsChanged:
            // A bound Left Shift going down (a release always reaches the playfield that held it).
            guard let change = ControlBindings.macModifierChange(keyCode: event.keyCode, modifierFlags: event.modifierFlags.rawValue),
                  change.down else { return false }
            token = change.hid.token
        default:
            return false
        }
        let shortcut = !event.modifierFlags.intersection(Self.shortcutModifiers).isEmpty
        guard PlayfieldFocus.takesStrayKey(
            focusFacts, token: token, shortcutModifiers: shortcut, bound: { controller.controlAction($0) != nil }
        ), window.makeFirstResponder(self) else { return false }
        keyboardFocus?.updateFocusIndicator()
        if event.type == .keyDown { keyDown(with: event) } else { flagsChanged(with: event) }
        return true
    }

    private func installStrayKeyMonitor() {
        guard strayKeyMonitor == nil else { return }
        strayKeyMonitor = NSEvent.addLocalMonitorForEvents(matching: [.keyDown, .flagsChanged]) { [weak self] event in
            guard let self else { return event }
            let taken = MainActor.assumeIsolated { self.takeStrayKey(event) }
            return taken ? nil : event
        }
    }

    private func removeStrayKeyMonitor() {
        guard let strayKeyMonitor else { return }
        NSEvent.removeMonitor(strayKeyMonitor)
        self.strayKeyMonitor = nil
    }

    private func relinquishKeyboardFocus() {
        if let window, window.firstResponder === self {
            window.makeFirstResponder(nil)
        }
        keyboardFocus?.updateFocusIndicator()
    }

    public override var acceptsFirstResponder: Bool { canOwnKeyboard }

    public override func becomeFirstResponder() -> Bool {
        guard canOwnKeyboard, super.becomeFirstResponder() else { return false }
        keyboardFocus?.updateFocusIndicator()
        return true
    }

    public override func resignFirstResponder() -> Bool {
        guard super.resignFirstResponder() else { return false }
        cancelKeyboard()
        keyboardFocus?.updateFocusIndicator()
        return true
    }

    public override func keyDown(with event: NSEvent) {
        guard ownsKeyboard else {
            super.keyDown(with: event)
            return
        }
        if event.modifierFlags.intersection(Self.shortcutModifiers).isEmpty,
           event.keyCode == UInt16(kVK_Tab), let window {
            if event.modifierFlags.contains(.shift) {
                window.selectPreviousKeyView(self)
            } else {
                window.selectNextKeyView(self)
            }
            if window.firstResponder === self { nextResponder?.keyDown(with: event) }
            return
        }
        // Cmd, Ctrl and Option keep their shortcuts; Shift never blocks a key (Shift+E Flosses). A key
        // the live table does not bind goes on up the responder chain.
        guard event.modifierFlags.intersection(Self.shortcutModifiers).isEmpty,
              let hid = HID(macKeyCode: event.keyCode),
              let controller, controller.controlAction(hid.token) != nil else {
            super.keyDown(with: event)
            return
        }
        guard !event.isARepeat, heldKeys.insert(event.keyCode).inserted else { return }
        act(on: controller.pressControl(hid.token, lane: .appkit, fresh: true), lane: .appkit)
    }

    public override func keyUp(with event: NSEvent) {
        guard heldKeys.remove(event.keyCode) != nil else {
            super.keyUp(with: event)
            return
        }
        if ownsKeyboard, let hid = HID(macKeyCode: event.keyCode) {
            controller?.releaseControl(hid.token, lane: .appkit)
        } else {
            cancelKeyboard()
        }
    }

    public override func flagsChanged(with event: NSEvent) {
        if !event.modifierFlags.intersection(Self.shortcutModifiers).isEmpty {
            cancelKeyboard()
            super.flagsChanged(with: event)
            return
        }
        // A modifier never sends keyDown or keyUp. Left Shift (or Right Shift), once the live table binds
        // it, is pressed and released here, by its side's device bit (A27); Shift otherwise changes nothing.
        guard let change = ControlBindings.macModifierChange(keyCode: event.keyCode, modifierFlags: event.modifierFlags.rawValue),
              let controller else {
            super.flagsChanged(with: event)
            return
        }
        // A release always lets go of a held Shift, before the table is read: the setting may have been
        // turned off while the key was down (Ship 1 review F2).
        if !change.down, heldKeys.remove(event.keyCode) != nil {
            if ownsKeyboard { controller.releaseControl(change.hid.token, lane: .appkit) } else { cancelKeyboard() }
            return
        }
        // As in keyDown: a press counts only while the playfield owns the keyboard and the table binds
        // it; otherwise it goes on up the responder chain (F3). A Shift still held from before needs a
        // fresh press.
        guard change.down, ownsKeyboard, controller.controlAction(change.hid.token) != nil else {
            super.flagsChanged(with: event)
            return
        }
        guard heldKeys.insert(event.keyCode).inserted else { return }
        act(on: controller.pressControl(change.hid.token, lane: .appkit, fresh: true), lane: .appkit)
    }

    /// The immediate actions a key or mouse button asked for, on the main thread.
    private func act(on immediate: [ImmediateAction], lane: ControlLane) {
        for action in immediate {
            switch action {
            case .pause:
                // The resolver already let go of every lane. Stop the keyboard and the controller at
                // once, before SwiftUI opens its live Pause card.
                suspendGamepad()
                suspendKeyboard()
                keyboardFocus?.requestPause()
            case .toggleAutoScrub, .controlsOverlay:
                // Bound only by a stored table before 2.12. The coordinator flips auto-scrub (2.6b) and
                // names the way back in this lane's labels; the Controls block comes with 2.8.
                controller?.controlsImmediate(action, lane: lane)
            case .mute, .fullscreen:
                // The web's only.
                break
            }
        }
    }

    @objc private func cancelKeyboard() {
        heldKeys.removeAll(keepingCapacity: true)
        controller?.letGoControls(lane: .appkit)
    }

    /// The input source changed (a layout or an input method): a key held across the change lets go.
    @objc private func inputSourceChanged() {
        cancelKeyboard()
    }

    /// The window starts a live resize: every held key and button lets go, as on a pause (§5.6). The
    /// pointer's own drag is AppKit's for the resize.
    public override func viewWillStartLiveResize() {
        super.viewWillStartLiveResize()
        heldKeys.removeAll(keepingCapacity: true)
        controller?.letGoControls()
    }

    public override func layout() {
        super.layout()
        controller?.updateViewportSize(bounds.size)
    }

    public override func viewWillMove(toWindow newWindow: NSWindow?) {
        super.viewWillMove(toWindow: newWindow)
        let center = NotificationCenter.default
        center.removeObserver(self, name: NSApplication.willResignActiveNotification, object: nil)
        center.removeObserver(self, name: NSWindow.willBeginSheetNotification, object: nil)
        center.removeObserver(self, name: NSWindow.didEndSheetNotification, object: nil)
        center.removeObserver(self, name: NSApplication.didResignActiveNotification, object: nil)
        center.removeObserver(self, name: NSWindow.didResignKeyNotification, object: nil)
        center.removeObserver(self, name: NSApplication.didBecomeActiveNotification, object: nil)
        center.removeObserver(self, name: NSWindow.didBecomeKeyNotification, object: nil)
        center.removeObserver(self, name: NSTextInputContext.keyboardSelectionDidChangeNotification, object: nil)
        center.removeObserver(self, name: PadCursorController.activeDidChange, object: nil)
        center.removeObserver(self, name: ControlsScreen.openedNotification, object: nil)
        if newWindow == nil { removeStrayKeyMonitor() }
        if newWindow !== window {
            letGoOfMouse()
            cancelKeyboard()
            detachGamepad()
            gamepadAppResigning = false
            gamepadSheetOpening = false
        }
        if let newWindow {
            center.addObserver(self, selector: #selector(gamepadAppWillResign), name: NSApplication.willResignActiveNotification, object: nil)
            center.addObserver(self, selector: #selector(gamepadSheetWillBegin), name: NSWindow.willBeginSheetNotification, object: newWindow)
            center.addObserver(self, selector: #selector(sheetDidEnd), name: NSWindow.didEndSheetNotification, object: newWindow)
            center.addObserver(self, selector: #selector(lostWindowInput), name: NSApplication.didResignActiveNotification, object: nil)
            center.addObserver(self, selector: #selector(lostWindowInput), name: NSWindow.didResignKeyNotification, object: newWindow)
            center.addObserver(self, selector: #selector(appReadyForInput), name: NSApplication.didBecomeActiveNotification, object: nil)
            center.addObserver(self, selector: #selector(windowReadyForInput), name: NSWindow.didBecomeKeyNotification, object: newWindow)
            center.addObserver(self, selector: #selector(inputSourceChanged), name: NSTextInputContext.keyboardSelectionDidChangeNotification, object: nil)
            // The Controls screen's route (2.8b): its window becoming or leaving key, the screen
            // appearing or going. Any window's key change routes the pad again (a cheap no-op when the
            // route is the same).
            center.addObserver(self, selector: #selector(anyWindowKeyChanged), name: NSWindow.didBecomeKeyNotification, object: nil)
            center.addObserver(self, selector: #selector(anyWindowKeyChanged), name: NSWindow.didResignKeyNotification, object: nil)
            center.addObserver(self, selector: #selector(anyWindowKeyChanged), name: PadCursorController.activeDidChange, object: nil)
            center.addObserver(self, selector: #selector(controlsScreenOpened), name: ControlsScreen.openedNotification, object: nil)
        }
    }

    public override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        if gamepad == nil, window != nil, let controller {
            gamepad = StageGamepad(
                scene: controller,
                liveRoute: { [weak self] in self?.currentGamepadRoute },
                canChangePauseCard: { [weak self] in
                    guard let self, keyboardFocus?.playfield === self, let window else { return false }
                    return (window.firstResponder as? NSTextView)?.isEditable != true
                        && (window.firstResponder as? NSTextField)?.isEditable != true
                },
                cursor: { [weak self] route in self?.gamepadCursor(for: route) },
                requestPause: { [weak self] in self?.keyboardFocus?.requestGamepadPause() },
                requestResume: { [weak self] in self?.keyboardFocus?.requestGamepadResume() }
            )
            gamepad?.attach()
            controller.onControlsRetabled = { [weak self] in self?.refreshGamepad() }
        }
        if window != nil { installStrayKeyMonitor() }
        windowReadyForInput()
    }

    @objc private func lostWindowInput() {
        gamepad?.suspend()
        letGoOfMouse()
        cancelKeyboard()
        controller?.letGoControls(lane: .mouse)
        keyboardFocus?.updateFocusIndicator()
    }

    @objc private func appReadyForInput() {
        gamepadAppResigning = false
        windowReadyForInput()
    }

    /// The window became key or the app came back (System Settings in front, then back): the playfield
    /// takes the keyboard back if play is live, with no click (lane X).
    @objc private func windowReadyForInput() {
        gamepad?.refresh()
        reclaimKeyboardFocus()
        keyboardFocus?.updateFocusIndicator()
    }

    /// Some window became or stopped being key, or the Controls screen on top changed.
    @objc private func anyWindowKeyChanged() {
        gamepad?.refresh()
    }

    /// The Controls screen opened, from any entry: every held key, mouse button and controller button
    /// lets go (§5.6), so nothing held into the screen acts when play comes back.
    @objc private func controlsScreenOpened() {
        heldKeys.removeAll(keepingCapacity: true)
        letGoOfMouse()
        controller?.letGoControls()
    }

    @objc private func gamepadAppWillResign() {
        gamepadAppResigning = true
        gamepad?.suspend()
    }

    @objc private func gamepadSheetWillBegin() {
        gamepadSheetOpening = true
        gamepad?.suspend()
    }

    /// A sheet ended: the controller routes again, and the keyboard comes back to play if play is live
    /// (the Controls sheet closed by a controller's Resume ends after the card has gone; lane X).
    @objc private func sheetDidEnd() {
        gamepadSheetOpening = false
        gamepad?.refresh()
        reclaimKeyboardFocus()
    }

    /// Forgets a held button and tells the scene it was released. A button let go of over another
    /// app or window, or under a finale, never reaches `mouseUp` here; without this the brush
    /// went on scrubbing until the next click.
    private func letGoOfMouse() {
        guard mouseHeld else { return }
        mouseHeld = false
        controller?.handlePointerUp()
    }

    public override func updateTrackingAreas() {
        super.updateTrackingAreas()
        guard releaseWatch == nil else { return }
        // Pointer moves over the scene are watched for one thing only: see `mouseMoved`.
        let watch = NSTrackingArea(rect: .zero, options: [.mouseMoved, .activeInKeyWindow, .inVisibleRect], owner: self, userInfo: nil)
        addTrackingArea(watch)
        releaseWatch = watch
    }

    /// The pointer moves over the scene with no button down, yet one is still thought held: it was
    /// let go of where this view was not told (Mission Control took the drag, say), and neither
    /// the app nor the window lost its place. Let go now.
    public override func mouseMoved(with event: NSEvent) {
        if mouseHeld, NSEvent.pressedMouseButtons & 1 == 0 { letGoOfMouse() }
        super.mouseMoved(with: event)
    }

    public override func mouseDown(with event: NSEvent) {
        if finaleShowing { return }
        if canOwnKeyboard, window?.firstResponder !== self {
            window?.makeFirstResponder(self)
        }
        mouseHeld = true
        mouseEpoch = controller?.pointerEpoch ?? 0
        controller?.noteControlsPointer()
        let loc = convert(event.locationInWindow, from: nil)
        // Measured from the top-left, as on iPhone, so drags orbit the same way; the controller
        // turns it back to SceneKit's bottom-left before any hit test (`sceneKitPoint`).
        let pt = CGPoint(x: loc.x, y: bounds.height - loc.y)
        lastMousePt = pt
        controller?.handlePointerDown(at: pt, in: self)
    }

    public override func mouseDragged(with event: NSEvent) {
        guard mouseHeld, let controller, controller.pointerEpoch == mouseEpoch else { return }
        let loc = convert(event.locationInWindow, from: nil)
        let pt = CGPoint(x: loc.x, y: bounds.height - loc.y)
        let delta = CGSize(width: pt.x - lastMousePt.x, height: pt.y - lastMousePt.y)
        lastMousePt = pt
        controller.handlePointerMove(at: pt, delta: delta, in: self)
    }

    public override func mouseUp(with event: NSEvent) {
        guard mouseHeld else { return }
        mouseHeld = false
        controller?.handlePointerUp()
    }

    /// A press of a mouse button other than the left one counts only in a stage at play: not while
    /// paused or while a finale plays.
    private var stageTakesMouseButtons: Bool {
        guard let controller else { return false }
        return (controller.appMode == .arcade || controller.appMode == .pulpRescue) && !controller.arcadePaused && !finaleShowing
    }

    /// Right-click (`m:2`) goes through the live table on the mouse lane. Bound to Floss, it Flosses
    /// once, toward the pointer (the press's own mailbox edge is dropped so the next step does not
    /// Floss again). While the tables leave it unbound and the defaults in force give it no slot
    /// (today's), it keeps its fixed Floss toward the pointer, as How to Play teaches ("E or
    /// right-click") and as on the web (the m:2 gap, `rightClickFallsBackToFloss`); the 2.12 defaults
    /// list it, which ends that with no edit here. Otherwise unbound, it goes on up.
    public override func rightMouseDown(with event: NSEvent) {
        guard stageTakesMouseButtons, let controller,
              let token = ControlBindings.macMouseToken(buttonNumber: event.buttonNumber) else {
            super.rightMouseDown(with: event)
            return
        }
        let action = controller.controlAction(token)
        guard action != nil || controller.controls.rightClickFallsBackToFloss else {
            super.rightMouseDown(with: event)
            return
        }
        controller.noteControlsPointer()
        let immediate = controller.pressControl(token, lane: .mouse, fresh: true, dropEdges: action == .floss)
        if action == nil || action == .floss {
            let loc = convert(event.locationInWindow, from: nil)
            controller.requestFlossToward(CGPoint(x: loc.x, y: bounds.height - loc.y), in: self)
        }
        act(on: immediate, lane: .mouse)
    }

    public override func rightMouseUp(with event: NSEvent) {
        releaseMouseButton(event)
        super.rightMouseUp(with: event)
    }

    /// The middle button (`m:1`), Mouse 4 (`m:3`) and Mouse 5 (`m:4`): what the live table binds them
    /// to, on the mouse lane. Unbound ones go on up.
    public override func otherMouseDown(with event: NSEvent) {
        guard stageTakesMouseButtons, let controller,
              let token = ControlBindings.macMouseToken(buttonNumber: event.buttonNumber),
              controller.controlAction(token) != nil else {
            super.otherMouseDown(with: event)
            return
        }
        controller.noteControlsPointer()
        act(on: controller.pressControl(token, lane: .mouse, fresh: true), lane: .mouse)
    }

    public override func otherMouseUp(with event: NSEvent) {
        releaseMouseButton(event)
        super.otherMouseUp(with: event)
    }

    /// A release always reaches the resolver (a release of a button it never held does nothing).
    private func releaseMouseButton(_ event: NSEvent) {
        guard let token = ControlBindings.macMouseToken(buttonNumber: event.buttonNumber) else { return }
        controller?.releaseControl(token, lane: .mouse)
    }
}
#endif
