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

// MARK: - The session command (§2.7, §2.8)

/// Merge state kept with the step (plain values; zero on let-go).
public struct ControlMergeState: Equatable, Sendable {
    /// A held Floss zipped once: it does not zip again until released (F13).
    public var zipConsumedHold = false
    public init() {}
}

extension ControlMerge {
    /// Merges the mailbox into the base command for one step (twin: `mergeCommand` in controlMerge.ts).
    /// - Movement: the digital move (keys and D-pad) wins when non-zero, then the analog stick, then the base.
    /// - Scrub: base, or the mailbox's held scrub, or auto-scrub on the final move.
    /// - Floss: base, or a Floss edge, or a held Floss in repeat mode (not while a zip runs, nor after a
    ///   zip this hold already made). Aim: the base aim (a pointer target, then an existing aim), then
    ///   the pad aim (captured with the edge, or the live right stick for a repeat), else none.
    /// - Surge: base, edge, or auto-fire once the session reports `surgeAutoReady` (its
    ///   `surgeAutoFireReady`: the meter is full and filled during play, so an Overdrive run's starting
    ///   full meter waits for the player's own press; owner, 4 December 2026). Without it auto-fire
    ///   fires nothing. Scan: base or edge.
    public static func merge(
        _ base: SessionInputCommand,
        _ mb: ControlMailbox,
        probe: Vec2,
        flossLength: Double,
        zipActive: Bool,
        surgeAutoReady: Bool = false,
        state: inout ControlMergeState
    ) -> SessionInputCommand {
        var out = base
        if mb.moveX != 0 || mb.moveZ != 0 {
            out.moveX = mb.moveX
            out.moveZ = mb.moveZ
        } else if mb.stickX != 0 || mb.stickZ != 0 {
            out.moveX = mb.stickX
            out.moveZ = mb.stickZ
        }
        out.scrubHeld = scrubHeld(scrubWhileMoving: mb.scrubWhileMoving, moveX: out.moveX, moveZ: out.moveZ,
                                  baseScrub: base.scrubHeld, heldScrub: mb.scrubHeld)

        if !mb.flossHeld {
            state.zipConsumedHold = false
        } else if zipActive {
            state.zipConsumedHold = true
        }
        let repeatFire = mb.flossHeld && !zipActive && !state.zipConsumedHold
        if !base.fireFlossRequested, mb.flossFire || repeatFire {
            out.fireFlossRequested = true
            if let target = base.directTargetWorldPos ?? base.aimWorldPos {
                out.aimWorldPos = target
            } else {
                let dir: Vec2? = mb.flossFire && mb.flossAimSet ? Vec2(x: mb.flossAimX, z: mb.flossAimZ)
                    : mb.aimLive ? Vec2(x: mb.aimX, z: mb.aimZ) : nil
                out.aimWorldPos = dir.map { Vec2(x: probe.x + $0.x * flossLength, z: probe.z + $0.z * flossLength) }
            }
        }
        out.fireRinseRequested = base.fireRinseRequested || mb.surgeFire || (mb.surgeAuto && surgeAutoReady)
        out.fireDiscloseRequested = base.fireDiscloseRequested || mb.scanFire
        return out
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
