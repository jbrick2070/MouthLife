import Foundation
import GameController
import MouthLifeCore
import QuartzCore

/// The adapter only lives while the viewport is mounted. All Game Controller access and
/// authorization are on main; the renderer sees only the scene's controls mailbox.
///
/// The same owner on the Mac, iPad and iPhone (slice 3.4): each OS's viewport only says which route
/// the app allows now (`PadRoute.choose`; on iOS from `PadRouteFacts(ios:)`) and when to suspend
/// (resign, background, a sheet opening); everything below is shared.
///
/// The one owner of the controller (DESIGN §2.11; pre-code nav §1.3): every element handler is set
/// here and nowhere else, for one route at a time. A stage route reports element changes to the
/// shared `PadSampler` and hands its `p:<i>` presses to the scene's live table. Which view it reads is
/// part of the route (slice 2.9, F9): the mapped `extendedGamepad` while the player has no controller
/// overrides, so a system remap is honoured; the unmapped live input (`input.unmapped`) once they
/// have any, so the system remap and the in-game remap do not stack. A change of source, or of the
/// system's own remap (`GCControllerUserCustomizationsDidChange`), re-baselines. A menu route belongs to a
/// screen and drives that screen's cursor (slice 2.8b; `PadCursorController`, the pure `MenuNavigator`):
/// the pause card (Resume, Controls, Exit and the layout notice's buttons; Menu or B resumes) and the
/// Controls screen whenever its window is key, from any entry (Menu or B closes only that screen).
/// Menu routes read the mapped profile's fixed menu controls, never the remap table. Which route owns
/// the pad is `PadRoute.choose` (asked by the viewport). A change of route re-baselines the pad, and
/// the cursor is entered with what is held then, so a button held across it needs a fresh press: an A
/// held from the card into Controls activates nothing, and an A held through Resume never Flosses.
@MainActor
final class StageGamepad {
    struct Route: Equatable {
        enum Kind: Equatable {
            case stage
            case menu(MenuScreen)
        }

        /// The screens whose cursor can own the controller.
        enum MenuScreen: Equatable {
            /// A mounted Pause card, with its own input generation and cursor.
            case pauseCard(UUID)
            /// The Controls screen whose window is key (its cursor), from any entry.
            case controls(ObjectIdentifier)
        }

        /// The stage, or for the Controls route the screen's cursor (Home and Settings have no stage).
        let session: ObjectIdentifier
        let inputEpoch: Int
        var kind: Kind = .stage
        /// The view a stage route reads (slice 2.9); menu routes read the mapped profile's fixed controls.
        var source: PadInputSource = .mapped
        /// Swap sticks, for a stage route (a change of the option re-primes it from a fresh baseline).
        var swapSticks = false

        var isMenu: Bool {
            if case .menu = kind { return true }
            return false
        }

        var pauseCard: UUID? {
            if case let .menu(.pauseCard(id)) = kind { return id }
            return nil
        }
    }

    private weak var scene: MouthLifeSceneController?
    private let liveRoute: () -> Route?
    private let canChangePauseCard: () -> Bool
    /// The cursor of a menu route's screen, or nil when that screen is gone.
    private let cursorFor: (Route) -> PadCursorController?
    private let requestPause: () -> Void
    private let requestResume: () -> Void
    private var observers: [any NSObjectProtocol] = []
    private var owner: GCController?
    private var route: Route?
    private var pendingTransition: Route?
    private var generation: UInt = 0
    private var sampler = PadSampler()
    /// The unmapped live input a stage route subscribed to (its handler goes with the route).
    private var liveInput: GCControllerLiveInput?
    private var awaitingBaseline = false
    /// The menu route's cursor and its repeat clock (held directions repeat with nothing changing).
    private weak var menuCursor: PadCursorController?
    private var menuTimer: Timer?
    /// The Controls screen's open controller capture this route is reading for (its request id).
    private var captureReader = PadCaptureReader()
    private var captureID: UUID?

    init(
        scene: MouthLifeSceneController,
        liveRoute: @escaping () -> Route?,
        canChangePauseCard: @escaping () -> Bool,
        cursor: @escaping (Route) -> PadCursorController?,
        requestPause: @escaping () -> Void,
        requestResume: @escaping () -> Void
    ) {
        self.scene = scene
        self.liveRoute = liveRoute
        self.canChangePauseCard = canChangePauseCard
        self.cursorFor = cursor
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
        // The player changed the controller's buttons in System Settings: the route starts again from a
        // fresh baseline, so a button held across the change needs a fresh press.
        observers.append(center.addObserver(forName: .GCControllerUserCustomizationsDidChange, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.customizationsChanged() }
        })
        updateOwner()
    }

    func detach() {
        clearRoute()
        owner = nil
        for observation in observers { NotificationCenter.default.removeObserver(observation) }
        observers.removeAll()
    }

    func refresh() {
        guard !observers.isEmpty else { return }
        let next = currentRoute()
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

    /// The route the app allows now, with the view a stage reads (slice 2.9): unmapped once the live
    /// table has controller overrides and this controller has an unmapped view, else mapped.
    private func currentRoute() -> Route? {
        guard var next = liveRoute() else { return nil }
        if next.kind == .stage {
            next.source = stageSource
            next.swapSticks = scene?.controls.model.swapSticks ?? false
        }
        return next
    }

    private var stageSource: PadInputSource {
        guard let owner, let scene else { return .mapped }
        return PadInputSource.choose(model: scene.controls.model, unmappedAvailable: owner.input.unmapped != nil)
    }

    private func customizationsChanged() {
        guard route != nil, pendingTransition == nil else { return }
        clearRoute()
        refresh()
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
        if currentRoute() == pendingTransition, canChangePauseCard(),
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
        refresh()
    }

    private func clearRoute() {
        // Clear held and pending data atomically with respect to the simulation consumer. Other
        // pad callbacks cannot interleave here on main, and queued callbacks lose their generation.
        if let route {
            if !route.isMenu { scene?.letGoControls(lane: .pad) }
            if let profile = owner?.extendedGamepad { setHandlers(profile, token: nil) }
            liveInput?.elementValueDidChangeHandler = nil
        }
        liveInput = nil
        menuTimer?.invalidate()
        menuTimer = nil
        menuCursor = nil
        captureID = nil
        generation &+= 1
        route = nil
        cancelTransition()
        sampler = PadSampler()
        awaitingBaseline = false
    }

    private func prime(token: UInt) {
        guard canReceive(token: token) else { return }
        guard let route, let owner, let profile = owner.extendedGamepad,
              let baseline = owner.capture().extendedGamepad else { return }
        awaitingBaseline = true
        sampler.swapSticks = route.swapSticks
        if route.isMenu {
            // The screen's cursor takes the pad with whatever is held now: those need a fresh press.
            guard let cursor = cursorFor(route) else {
                clearRoute()
                return
            }
            menuCursor = cursor
            cursor.enter(MenuPadSample(Self.sample(baseline)))
            setHandlers(profile, token: token, menu: true)
            // In the common modes, so a held direction keeps repeating while AppKit or UIKit tracks a scroll.
            let timer = Timer(timeInterval: 1.0 / 60.0, repeats: true) { [weak self] _ in
                MainActor.assumeIsolated { self?.receiveMenu(token: token) }
            }
            RunLoop.main.add(timer, forMode: .common)
            menuTimer = timer
        } else if route.source == .unmapped {
            guard let live = owner.input.unmapped else {
                clearRoute()
                return
            }
            // Its own queue, set before anything else on it: main, like the profile's handlers.
            live.queue = .main
            liveInput = live
            self.baseline(Self.sample(live.capture()))
            live.elementValueDidChangeHandler = { [weak self] _, _ in
                MainActor.assumeIsolated { self?.receiveLive(token: token) }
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
        if route.isMenu {
            guard let cursor = menuCursor else {
                clearRoute()
                return
            }
            cursor.enter(MenuPadSample(Self.sample(baseline)))
        } else if let sample = captureSample() {
            self.baseline(sample)
        } else {
            clearRoute()
            return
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
        guard route == currentRoute() else {
            refresh()
            return false
        }
        return true
    }

    private func receive(_ change: PadSampler.Change, token: UInt) {
        guard canReceive(token: token), !awaitingBaseline, let scene else { return }
        let wasArmed = sampler.isArmed
        guard let out = sampler.update(change) else {
            if !wasArmed, sampler.isArmed, let baseline = captureSample() {
                // Confirm the final neutral event against the whole current profile. An old release
                // callback must not arm the stage when a different control is already held.
                self.baseline(baseline)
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

    /// The stage's view of the pad as it is now: the mapped profile, or the unmapped live input.
    private func captureSample() -> PadSampler.Sample? {
        if route?.source == .unmapped {
            return liveInput.map { Self.sample($0.capture()) }
        }
        return owner?.capture().extendedGamepad.map(Self.sample)
    }

    /// An element of the unmapped live input changed: the whole pad goes to the sampler, which finds
    /// the presses and releases (the same `p:<i>` positions as the mapped profile).
    private func receiveLive(token: UInt) {
        guard canReceive(token: token), !awaitingBaseline, let liveInput else { return }
        receive(.sample(Self.sample(liveInput.capture())), token: token)
    }

    /// A menu route's reading: the whole mapped profile as a menu sample, to the screen's cursor at a
    /// steady clock (element changes and the repeat timer both come here). On the pause card, Back (B)
    /// and Menu resume; the Controls screen handles its own (they close only that screen).
    private func receiveMenu(token: UInt) {
        guard canReceive(token: token), !awaitingBaseline, let route, let cursor = menuCursor,
              let owner, let pad = owner.capture().extendedGamepad else { return }
        let menuSample = Self.sample(pad)
        if receiveCapture(cursor, owner: owner, menu: menuSample) { return }
        let effect = cursor.step(MenuPadSample(menuSample, connected: hasConnectedOwner), now: CACurrentMediaTime())
        guard route.pauseCard != nil, case let .screen(command) = effect, command == .back || command == .menu,
              canChangePauseCard() else { return }
        clearRoute()
        pendingTransition = route
        requestResume()
    }

    /// The Controls screen's capture prompt is open for a controller row (slice 2.8b (b); §2.13 F14):
    /// the next fresh press of the view play will read once the override exists is the choice, and the
    /// menus' B cancels; the cursor does not move meanwhile. A new request starts from what is held then,
    /// so the A that opened capture is never captured. When capture closes the cursor is entered again,
    /// so the button that chose or cancelled needs a fresh press there too. Returns whether it read.
    private func receiveCapture(_ cursor: PadCursorController, owner: GCController, menu: PadSampler.Sample) -> Bool {
        guard let request = cursor.padCapture else {
            if captureID != nil {
                captureID = nil
                cursor.enter(MenuPadSample(menu))
            }
            return false
        }
        let unmapped = PadInputSource.captureSource(unmappedAvailable: owner.input.unmapped != nil) == .unmapped
        let capture = unmapped ? owner.input.unmapped.map { Self.sample($0.capture()) } ?? menu : menu
        guard captureID == request.id else {
            captureID = request.id
            captureReader.begin(capture: capture.values, menu: menu.values)
            return true
        }
        switch captureReader.read(capture: capture.values, menu: menu.values) {
        case .none:
            break
        case .cancel:
            request.cancel()
        case let .choose(token):
            request.choose(token)
        }
        return true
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

    /// The unmapped live input's state as a sample (slice 2.9): its elements by the framework's names.
    private static func sample(_ state: any GCDevicePhysicalInputState) -> PadSampler.Sample {
        var reading = PadLiveInput.Reading()
        for (name, _) in PadLiveInput.buttonNames {
            guard let button = state.buttons[name] else { continue }
            reading.buttons[name] = PadLiveInput.Button(value: Double(button.pressedInput.value), pressed: button.pressedInput.isPressed)
        }
        if let dpad = state.dpads[PadLiveInput.directionPadName] {
            reading.dpad = PadLiveInput.Directions(up: dpad.up.isPressed, down: dpad.down.isPressed, left: dpad.left.isPressed, right: dpad.right.isPressed)
        }
        if let stick = state.dpads[PadLiveInput.leftStickName] {
            reading.leftStick = Vec2(x: Double(stick.xAxis.value), z: Double(stick.yAxis.value))
        }
        if let stick = state.dpads[PadLiveInput.rightStickName] {
            reading.rightStick = Vec2(x: Double(stick.xAxis.value), z: Double(stick.yAxis.value))
        }
        return PadLiveInput.sample(reading)
    }

    /// Sets (or with no token clears) every element's handler. A stage route reports each change to the
    /// sampler; a menu route reads the whole profile for its cursor on any change.
    private func setHandlers(_ pad: GCExtendedGamepad, token: UInt?, menu: Bool = false) {
        for (button, id) in Self.buttons(pad) {
            button.valueChangedHandler = token.map { token in
                { [weak self] _, value, pressed in
                    MainActor.assumeIsolated {
                        if menu { self?.receiveMenu(token: token) } else {
                            self?.receive(.button(id, Self.value(id, value: value, pressed: pressed)), token: token)
                        }
                    }
                }
            }
        }
        pad.leftThumbstick.valueChangedHandler = token.map { token in
            { [weak self] _, x, y in
                MainActor.assumeIsolated {
                    if menu { self?.receiveMenu(token: token) } else { self?.receive(.leftStick(Vec2(x: Double(x), z: Double(y))), token: token) }
                }
            }
        }
        pad.rightThumbstick.valueChangedHandler = token.map { token in
            { [weak self] _, x, y in
                MainActor.assumeIsolated {
                    if menu { self?.receiveMenu(token: token) } else { self?.receive(.rightStick(Vec2(x: Double(x), z: Double(y))), token: token) }
                }
            }
        }
    }
}
