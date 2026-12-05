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
