// How the controls lanes merge into the session's scrub (twin:
// native-apple/Sources/MouthLifeCore/Controls/ControlMerge.swift), pinned by
// tests/fixtures/controlBindings.json, merge.autoScrub.
//
// Auto-scrub ("Scrub automatically while moving", stored as scrubMode "auto"): the brush scrubs
// while the player moves. "Moving" means the final merged move: every lane applied (keys, the
// controller stick after its dead zone, the D-pad, the HUD stick, pointer steering), before the
// session clamps its length. The threshold and the strict > are the thumb stick's
// (`InputManager.setVirtualMove`).

/** A move longer than this counts as moving (compared with >). */
export const AUTO_SCRUB_MOVE_THRESHOLD = 0.06;

/** True when auto-scrub is on and the final move is long enough to count as moving. */
export function isAutoScrubbing(scrubWhileMoving: boolean, moveX: number, moveZ: number): boolean {
  return scrubWhileMoving && Math.hypot(moveX, moveZ) > AUTO_SCRUB_MOVE_THRESHOLD;
}

/**
 * The session's scrubHeld. `baseScrub`: the HUD stick, a finger or the pointer scrubbing;
 * `heldScrub`: a held scrub key or controller button. Scrub that comes from auto-scrub records care
 * warnings exactly like held scrub and touch (owner, 4 December 2026), so nothing tells the session
 * where the scrub came from.
 */
export function mergeScrub(p: {
  scrubWhileMoving: boolean;
  moveX: number;
  moveZ: number;
  baseScrub: boolean;
  heldScrub: boolean;
}): boolean {
  return p.baseScrub || p.heldScrub || isAutoScrubbing(p.scrubWhileMoving, p.moveX, p.moveZ);
}
