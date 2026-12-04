#if os(macOS)
import AppKit
import GameController
import MouthLifeCore

/// The adapter only lives while the viewport is mounted. All Game Controller access and
/// authorization are on main; the renderer sees only the scene's existing input mailbox.
@MainActor
final class MacStageGamepad {
    struct Route: Equatable {
        let session: ObjectIdentifier
        let inputEpoch: Int
    }

    private weak var scene: MouthLifeSceneController?
    private let liveRoute: () -> Route?
    private let canRequestPause: () -> Bool
    private let requestPause: () -> Void
    private var observers: [any NSObjectProtocol] = []
    private var owner: GCController?
    private var route: Route?
    private var pendingPauseRoute: Route?
    private var generation: UInt = 0
    private var state = MacStageGamepadState()
    private var awaitingBaseline = false

    init(
        scene: MouthLifeSceneController,
        liveRoute: @escaping () -> Route?,
        canRequestPause: @escaping () -> Bool,
        requestPause: @escaping () -> Void
    ) {
        self.scene = scene
        self.liveRoute = liveRoute
        self.canRequestPause = canRequestPause
        self.requestPause = requestPause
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
        for observation in observers { NotificationCenter.default.removeObserver(observation) }
        observers.removeAll()
    }

    func refresh() {
        guard !observers.isEmpty else { return }
        let next = liveRoute()
        guard next != (pendingPauseRoute ?? route) else { return }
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
        if route != nil || pendingPauseRoute != nil { clearRoute() }
    }

    func cancelPauseRequest() {
        pendingPauseRoute = nil
    }

    func consumePauseRequest(for stage: ObjectIdentifier?) -> Bool {
        guard let pendingPauseRoute, pendingPauseRoute.session == stage else { return false }
        cancelPauseRequest()
        if liveRoute() == pendingPauseRoute, canRequestPause() { return true }
        refresh()
        return false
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
        scene?.releaseStageGamepad()
        if route != nil, let profile = owner?.extendedGamepad { setHandlers(profile, token: nil) }
        generation &+= 1
        route = nil
        cancelPauseRequest()
        state = MacStageGamepadState()
        awaitingBaseline = false
    }

    private func prime(token: UInt) {
        guard canReceive(token: token) else { return }
        guard let owner, let profile = owner.extendedGamepad,
              let baseline = owner.capture().extendedGamepad else { return }
        state.baseline(Self.sample(baseline))
        awaitingBaseline = true
        setHandlers(profile, token: token)

        // A control can press or release between capture and subscription. Let setup events and
        // the callbacks they enqueue pass through main before taking the authoritative baseline.
        DispatchQueue.main.async { [weak self] in
            DispatchQueue.main.async { self?.finishBaseline(token: token) }
        }
    }

    private func finishBaseline(token: UInt) {
        guard canReceive(token: token) else { return }
        guard let baseline = owner?.capture().extendedGamepad else {
            clearRoute()
            return
        }
        state.baseline(Self.sample(baseline))
        awaitingBaseline = false
    }

    private func canReceive(token: UInt) -> Bool {
        guard token == generation, let route else { return false }
        guard route == liveRoute() else {
            refresh()
            return false
        }
        return true
    }

    private func receive(_ change: MacStageGamepadState.Change, token: UInt) {
        guard canReceive(token: token), !awaitingBaseline else { return }
        let wasArmed = state.isArmed
        let input = state.update(change)
        if state.requestedPause {
            guard let route, canRequestPause() else { return }
            // Zero only the pad's lane and retire this handler generation before the HUD gets
            // its SwiftUI update. Escape, a pointer open or lost eligibility can cancel the request.
            clearRoute()
            pendingPauseRoute = route
            requestPause()
        } else if wasArmed {
            scene?.updateStageGamepad(input)
        } else if state.isArmed, let baseline = owner?.capture().extendedGamepad {
            // Confirm the final neutral event against the whole current profile. An old release
            // callback must not arm the stage when a different control is already held.
            state.baseline(Self.sample(baseline))
        }
    }

    private typealias Buttons = MacStageGamepadState.Buttons

    private static func buttons(_ pad: GCExtendedGamepad) -> [(GCControllerButtonInput, Buttons)] {
        [(pad.buttonA, .a), (pad.buttonB, .b), (pad.buttonX, .x), (pad.buttonY, .y),
         (pad.leftShoulder, .leftShoulder), (pad.rightShoulder, .rightShoulder),
         (pad.dpad.left, .left), (pad.dpad.right, .right), (pad.dpad.up, .up), (pad.dpad.down, .down),
         (pad.buttonMenu, .menu)]
    }

    private static func sample(_ pad: GCExtendedGamepad) -> MacStageGamepadState.Sample {
        var sample = MacStageGamepadState.Sample()
        for (button, id) in buttons(pad) {
            if button.isPressed { sample.buttons.insert(id) }
        }
        sample.leftStick = Vec2(x: Double(pad.leftThumbstick.xAxis.value), z: Double(pad.leftThumbstick.yAxis.value))
        sample.rightStick = Vec2(x: Double(pad.rightThumbstick.xAxis.value), z: Double(pad.rightThumbstick.yAxis.value))
        sample.rightTrigger = pad.rightTrigger.value
        return sample
    }

    private func setHandlers(_ pad: GCExtendedGamepad, token: UInt?) {
        for (button, id) in Self.buttons(pad) {
            button.valueChangedHandler = token.map { token in
                { [weak self] _, _, pressed in
                    MainActor.assumeIsolated { self?.receive(.button(id, pressed), token: token) }
                }
            }
        }
        pad.rightTrigger.valueChangedHandler = token.map { token in
            { [weak self] _, value, _ in
                MainActor.assumeIsolated { self?.receive(.rightTrigger(value), token: token) }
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
