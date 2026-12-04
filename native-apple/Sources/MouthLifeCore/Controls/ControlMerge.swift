import Foundation

/// How the controls lanes merge into the session's scrub (twin: src/engine/controls/controlMerge.ts),
/// pinned by tests/fixtures/controlBindings.json, merge.autoScrub.
///
/// Auto-scrub ("Scrub automatically while moving", stored as scrubMode "auto"): the brush scrubs
/// while the player moves. "Moving" means the final merged move: every lane applied (keys, the
/// controller stick after its dead zone, the D-pad, the HUD stick, pointer steering), before the
/// session clamps its length. The threshold and the strict > are the web thumb stick's.
public enum ControlMerge {
    /// A move longer than this counts as moving (compared with >).
    public static let autoScrubMoveThreshold = 0.06

    /// True when auto-scrub is on and the final move is long enough to count as moving.
    public static func isAutoScrubbing(scrubWhileMoving: Bool, moveX: Double, moveZ: Double) -> Bool {
        scrubWhileMoving && hypot(moveX, moveZ) > autoScrubMoveThreshold
    }

    /// The session's scrubHeld. `baseScrub`: the HUD stick, a finger or the pointer scrubbing;
    /// `heldScrub`: a held scrub key or controller button. Scrub that comes from auto-scrub records
    /// care warnings exactly like held scrub and touch (owner, 4 December 2026), so nothing tells the
    /// session where the scrub came from.
    public static func scrubHeld(
        scrubWhileMoving: Bool,
        moveX: Double,
        moveZ: Double,
        baseScrub: Bool,
        heldScrub: Bool
    ) -> Bool {
        baseScrub || heldScrub || isAutoScrubbing(scrubWhileMoving: scrubWhileMoving, moveX: moveX, moveZ: moveZ)
    }
}

#if os(macOS)
/// Floss, Surge and Scan pressed on the Mac's keyboard since the last step.
public struct KeyboardStageActions: OptionSet, Sendable {
    public let rawValue: UInt8
    public init(rawValue: UInt8) { self.rawValue = rawValue }
    public static let floss = Self(rawValue: 1 << 0)
    public static let surge = Self(rawValue: 1 << 1)
    public static let scan = Self(rawValue: 1 << 2)
}

/// The Mac stage's keyboard and controller lanes, and the auto-scrub setting, as plain values. The
/// scene controller keeps it inside its stage input, behind the one lock the main thread writes and
/// the render thread takes once per step.
public struct MacStageInput: Equatable, Sendable {
    /// Keyboard movement (WASD and the arrows), and Space held.
    public var keyboardMove = Vec2.zero
    public var keyboardScrub = false
    public var keyboardActions: KeyboardStageActions = []
    public var gamepad = MacStageGamepadInput()
    /// "Scrub automatically while moving". A setting, not held input: every let-go keeps it.
    public var scrubWhileMoving = false

    public init() {}

    /// Forgets the one-shot requests once a step has taken them (levels stay).
    public mutating func clearPending() {
        keyboardActions = []
        gamepad.clearActions()
    }

    /// Lets go of everything held (pause, a mode change, a stage mount, a layout change) and keeps
    /// the auto-scrub setting.
    public mutating func letGo() {
        let keep = scrubWhileMoving
        self = MacStageInput()
        scrubWhileMoving = keep
    }

    /// A focus change: the keyboard lets go, the controller, the pointer and the setting stay.
    public mutating func releaseKeyboard() {
        keyboardMove = .zero
        keyboardScrub = false
        keyboardActions = []
    }

    /// A controller lifecycle change: its own contributions go, nothing else.
    public mutating func releaseGamepad() {
        gamepad = MacStageGamepadInput()
    }

    /// Adds the keyboard and the controller to the base command (the HUD stick, the pointer, a finger
    /// on the tooth), then auto-scrub on the final move. Keyboard movement wins when it is non-zero,
    /// then the controller stick, then the base.
    public func apply(to command: inout SessionInputCommand, probe: Vec2) {
        let baseScrub = command.scrubHeld
        let keyboardMoves = keyboardMove != .zero
        if keyboardMoves {
            command.moveX = keyboardMove.x
            command.moveZ = keyboardMove.z
        }
        command.scrubHeld = command.scrubHeld || keyboardScrub
        command.fireFlossRequested = command.fireFlossRequested || keyboardActions.contains(.floss)
        command.fireRinseRequested = command.fireRinseRequested || keyboardActions.contains(.surge)
        command.fireDiscloseRequested = command.fireDiscloseRequested || keyboardActions.contains(.scan)
        gamepad.apply(to: &command, probe: probe, keyboardMoves: keyboardMoves)
        command.scrubHeld = ControlMerge.scrubHeld(
            scrubWhileMoving: scrubWhileMoving,
            moveX: command.moveX,
            moveZ: command.moveZ,
            baseScrub: baseScrub,
            heldScrub: command.scrubHeld
        )
    }
}
#endif
