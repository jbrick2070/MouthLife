#if os(macOS)
import AppKit
import GameController
import MouthLifeCore

/// The adapter only lives while the viewport is mounted. All Game Controller access and
/// authorization are on main; the renderer sees only the scene's controls mailbox.
///
/// The one owner of the controller (DESIGN §2.11; pre-code nav §1.3): every element handler is set
/// here and nowhere else, for one route at a time. A stage route reports element changes to the
/// shared `PadSampler` and hands its `p:<i>` presses to the scene's live table (slice 2.4: legacy
/// map, still read from `extendedGamepad`, so a system remap is honoured). A menu route belongs to a
/// screen: today the pause card (Menu resumes); the Controls screen's navigator (2.8b) plugs in as
/// another menu screen. A change of route re-baselines the pad, so a button held across it needs a
/// fresh press.
@MainActor
final class MacStageGamepad {
    struct Route: Equatable {
        enum Kind: Equatable {
            case stage
            case menu(MenuScreen)
        }

        /// The screens that can own the controller while a stage is up.
        enum MenuScreen: Equatable {
            /// A mounted Pause card has its own input generation and accepts Menu only.
            case pauseCard(UUID)
        }

        let session: ObjectIdentifier
        let inputEpoch: Int
        var kind: Kind = .stage

        var pauseCard: UUID? {
            if case let .menu(.pauseCard(id)) = kind { return id }
            return nil
        }
    }

    private weak var scene: MouthLifeSceneController?
    private let liveRoute: () -> Route?
    private let canChangePauseCard: () -> Bool
    private let requestPause: () -> Void
    private let requestResume: () -> Void
    private var observers: [any NSObjectProtocol] = []
    private var owner: GCController?
    private var route: Route?
    private var pendingTransition: Route?
    private var generation: UInt = 0
    private var sampler = PadSampler()
    private var awaitingBaseline = false
    private var pausedMenuHeld = false

    init(
        scene: MouthLifeSceneController,
        liveRoute: @escaping () -> Route?,
        canChangePauseCard: @escaping () -> Bool,
        requestPause: @escaping () -> Void,
        requestResume: @escaping () -> Void
    ) {
        self.scene = scene
        self.liveRoute = liveRoute
        self.canChangePauseCard = canChangePauseCard
        self.requestPause = requestPause
        self.requestResume = requestResume
    }

    func attach() {
        guard observers.isEmpty else { return }
        let center = NotificationCenter.default
        for name in [Notification.Name.GCControllerDidConnect, .GCControllerDidDisconnect] {
            observers.append(center.addObserver(forName: name, object: nil, queue: .main) { [weak self] note in
                let disconnected = note.name == .GCControllerDidDisconnect
                    ? (note.object as? GCController).map(ObjectIdentifier.init) : nil
                MainActor.assumeIsolated { self?.updateOwner(excluding: disconnected) }
            })
        }
        updateOwner()
    }

    func detach() {
        clearRoute()
        owner = nil
        scene?.padFamily = nil
        for observation in observers { NotificationCenter.default.removeObserver(observation) }
        observers.removeAll()
    }

    func refresh() {
        guard !observers.isEmpty else { return }
        let next = liveRoute()
        guard next != (pendingTransition ?? route) else { return }
        clearRoute()
        guard let next, let owner else { return }
        route = next
        let token = generation
        owner.handlerQueue = .main

        // First reconcile the new route's baseline on the owner queue. Registering its handlers
        // before that would let a complete tap queue while unarmed and fire after a neutral capture.
        DispatchQueue.main.async { [weak self] in self?.prime(token: token) }
    }

    func suspend() {
        if route != nil || pendingTransition != nil { clearRoute() }
    }

    func cancelTransition() {
        pendingTransition = nil
    }

    func consumePauseRequest(for stage: ObjectIdentifier?) -> Bool {
        consumeTransition(for: stage, card: nil)
    }

    func consumeResumeRequest(for stage: ObjectIdentifier?, card: UUID) -> Bool {
        consumeTransition(for: stage, card: card)
    }

    private func consumeTransition(for stage: ObjectIdentifier?, card: UUID?) -> Bool {
        guard let pendingTransition, pendingTransition.session == stage,
              pendingTransition.pauseCard == card else { return false }
        cancelTransition()
        if liveRoute() == pendingTransition, canChangePauseCard(),
           card == nil || hasConnectedOwner { return true }
        refresh()
        return false
    }

    private var hasConnectedOwner: Bool {
        guard let owner else { return false }
        return GCController.controllers().contains { $0 === owner }
    }

    private func updateOwner(excluding disconnected: ObjectIdentifier? = nil) {
        let controllers = GCController.controllers()
        if let owner, ObjectIdentifier(owner) != disconnected, controllers.contains(where: { $0 === owner }) {
            return
        }
        clearRoute()
        owner = controllers.first {
            ObjectIdentifier($0) != disconnected && $0.extendedGamepad != nil
        }
        // The toasts and legends name this controller's buttons.
        scene?.padFamily = owner.map { PadGlyphTable.family(productCategory: $0.productCategory) }
        refresh()
    }

    private func clearRoute() {
        // Clear held and pending data atomically with respect to the simulation consumer. Other
        // pad callbacks cannot interleave here on main, and queued callbacks lose their generation.
        if let route {
            switch route.kind {
            case .menu(.pauseCard):
                owner?.extendedGamepad?.buttonMenu.valueChangedHandler = nil
            case .stage:
                scene?.letGoControls(lane: .pad)
                if let profile = owner?.extendedGamepad { setHandlers(profile, token: nil) }
            }
        }
        generation &+= 1
        route = nil
        cancelTransition()
        sampler = PadSampler()
        awaitingBaseline = false
        pausedMenuHeld = false
    }

    private func prime(token: UInt) {
        guard canReceive(token: token) else { return }
        guard let route, let owner, let profile = owner.extendedGamepad,
              let baseline = owner.capture().extendedGamepad else { return }
        awaitingBaseline = true
        if route.pauseCard != nil {
            pausedMenuHeld = baseline.buttonMenu.isPressed
            profile.buttonMenu.valueChangedHandler = { [weak self] _, _, pressed in
                MainActor.assumeIsolated { self?.receivePausedMenu(pressed, token: token) }
            }
        } else {
            self.baseline(Self.sample(baseline))
            setHandlers(profile, token: token)
        }

        // A control can press or release between capture and subscription. Let setup events and
        // the callbacks they enqueue pass through main before taking the authoritative baseline.
        DispatchQueue.main.async { [weak self] in
            DispatchQueue.main.async { self?.finishBaseline(token: token) }
        }
    }

    private func finishBaseline(token: UInt) {
        guard canReceive(token: token) else { return }
        guard let route, let baseline = owner?.capture().extendedGamepad else {
            clearRoute()
            return
        }
        if route.pauseCard != nil {
            pausedMenuHeld = baseline.buttonMenu.isPressed
        } else {
            self.baseline(Self.sample(baseline))
        }
        awaitingBaseline = false
    }

    /// The stage pad as it is now. Arms only with every control at rest; once armed, no button waits
    /// in the resolver for a release it may have missed while no route listened.
    private func baseline(_ sample: PadSampler.Sample) {
        sampler.baseline(sample)
        if sampler.isArmed { scene?.rearmPadControls() }
    }

    private func canReceive(token: UInt) -> Bool {
        guard token == generation, let route else { return false }
        guard route == liveRoute() else {
            refresh()
            return false
        }
        return true
    }

    private func receive(_ change: PadSampler.Change, token: UInt) {
        guard canReceive(token: token), !awaitingBaseline, let scene else { return }
        let wasArmed = sampler.isArmed
        guard let out = sampler.update(change) else {
            if !wasArmed, sampler.isArmed, let baseline = owner?.capture().extendedGamepad {
                // Confirm the final neutral event against the whole current profile. An old release
                // callback must not arm the stage when a different control is already held.
                self.baseline(Self.sample(baseline))
            }
            return
        }
        let pauses = out.changes.contains { $0.down && scene.controlAction($0.token) == .pause }
        // A pause the card cannot take now (a text field is editing) changes nothing.
        if pauses, !canChangePauseCard() { return }
        let immediate = scene.applyPadControls(out)
        if immediate.contains(.pause), let route {
            // The resolver let go of every lane. Retire this handler generation before the HUD gets its
            // SwiftUI update. Escape, a pointer open or lost eligibility can cancel the request.
            clearRoute()
            pendingTransition = route
            requestPause()
        }
        // toggleAutoScrub and controlsOverlay are bound only by a stored table before 2.12: the
        // coordinator flips auto-scrub (2.6b); the Controls block comes with 2.8.
        for action in immediate where action == .toggleAutoScrub || action == .controlsOverlay {
            scene.controlsImmediate(action, lane: .pad)
        }
    }

    private func receivePausedMenu(_ pressed: Bool, token: UInt) {
        guard canReceive(token: token), !awaitingBaseline, let route,
              hasConnectedOwner else { return }
        if !pressed {
            // A release queued before another press must not arm against a held Menu.
            pausedMenuHeld = owner?.capture().extendedGamepad?.buttonMenu.isPressed != false
            return
        }
        guard !pausedMenuHeld else { return }
        pausedMenuHeld = true
        guard canChangePauseCard() else { return }
        clearRoute()
        pendingTransition = route
        requestResume()
    }

    /// Every button the stage reads, with its standard position (§2.3): LT, View and the stick presses
    /// are read too now (View and the stick presses are optional on some pads).
    private static func buttons(_ pad: GCExtendedGamepad) -> [(GCControllerButtonInput, PadButtons.Element)] {
        var out: [(GCControllerButtonInput, PadButtons.Element)] = [
            (pad.buttonA, .buttonA), (pad.buttonB, .buttonB), (pad.buttonX, .buttonX), (pad.buttonY, .buttonY),
            (pad.leftShoulder, .leftShoulder), (pad.rightShoulder, .rightShoulder),
            (pad.leftTrigger, .leftTrigger), (pad.rightTrigger, .rightTrigger), (pad.buttonMenu, .buttonMenu),
            (pad.dpad.up, .dpadUp), (pad.dpad.down, .dpadDown), (pad.dpad.left, .dpadLeft), (pad.dpad.right, .dpadRight),
        ]
        if let view = pad.buttonOptions { out.append((view, .buttonOptions)) }
        if let l3 = pad.leftThumbstickButton { out.append((l3, .leftThumbstickButton)) }
        if let r3 = pad.rightThumbstickButton { out.append((r3, .rightThumbstickButton)) }
        return out
    }

    /// LT and RT by value (through the sampler's hysteresis); every other button pressed or not, as the
    /// system decides.
    private static func value(_ element: PadButtons.Element, value: Float, pressed: Bool) -> Double {
        PadButtons.analogTriggers.contains(element.rawValue) ? Double(value) : (pressed ? 1 : 0)
    }

    private static func sample(_ pad: GCExtendedGamepad) -> PadSampler.Sample {
        var sample = PadSampler.Sample()
        for (button, id) in buttons(pad) {
            sample[id] = value(id, value: button.value, pressed: button.isPressed)
        }
        sample.leftStick = Vec2(x: Double(pad.leftThumbstick.xAxis.value), z: Double(pad.leftThumbstick.yAxis.value))
        sample.rightStick = Vec2(x: Double(pad.rightThumbstick.xAxis.value), z: Double(pad.rightThumbstick.yAxis.value))
        return sample
    }

    private func setHandlers(_ pad: GCExtendedGamepad, token: UInt?) {
        for (button, id) in Self.buttons(pad) {
            button.valueChangedHandler = token.map { token in
                { [weak self] _, value, pressed in
                    MainActor.assumeIsolated { self?.receive(.button(id, Self.value(id, value: value, pressed: pressed)), token: token) }
                }
            }
        }
        pad.leftThumbstick.valueChangedHandler = token.map { token in
            { [weak self] _, x, y in
                MainActor.assumeIsolated { self?.receive(.leftStick(Vec2(x: Double(x), z: Double(y))), token: token) }
            }
        }
        pad.rightThumbstick.valueChangedHandler = token.map { token in
            { [weak self] _, x, y in
                MainActor.assumeIsolated { self?.receive(.rightStick(Vec2(x: Double(x), z: Double(y))), token: token) }
            }
        }
    }
}
#endif
