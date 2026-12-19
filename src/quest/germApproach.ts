// G4.1 (Astra idea 3): nearest closing, unstunned germ approach detector with head-relative stereo pan.
// Pure (no Web Audio, no DOM, no three.js), so vitest can drive every edge case deterministically:
// approach, retreat, stun, competing germs, global cooldown, re-arming, and head-yaw pan reversal.

import type { Vec3 } from './rig';

export interface GermLike {
  readonly id: number;
  readonly pos: { readonly x: number; readonly z: number };
  readonly stunRemaining: number;
}

export interface GermApproachConfig {
  /** Maximum distance (cartridge units) at which a closing germ can trigger the approach cue. */
  enterDist: number;
  /** Distance (cartridge units) a previously cued germ must retreat past to re-arm. */
  exitDist: number;
  /** Minimum closing rate (cartridge units / s) required to count as closing. */
  minClosingSpeed: number;
  /** Minimum gap (seconds) between cues across the whole group of germs. */
  cooldownSec: number;
}

export const DEFAULT_GERM_APPROACH: GermApproachConfig = {
  enterDist: 5.5,
  exitDist: 7.0,
  minClosingSpeed: 0.25,
  cooldownSec: 1.6,
};

export interface GermApproachCue {
  readonly germId: number;
  readonly dist: number;
  /** Head-relative pan at trigger in [-1, 1] (-1 = left ear, +1 = right ear). */
  readonly pan: number;
  /** World XZ position of the approaching germ (E2 spatial placement). */
  readonly pos: { readonly x: number; readonly z: number };
}

/**
 * Projects a target's horizontal direction from `listenerPos` onto the viewer's horizontal right axis
 * (`headRight`) in cartridge space, returning a clamped stereo pan in [-1, 1].
 */
export function headRelativePan(
  listenerPos: { readonly x: number; readonly z: number },
  targetPos: { readonly x: number; readonly z: number },
  headRight: Vec3,
): number {
  const dx = targetPos.x - listenerPos.x;
  const dz = targetPos.z - listenerPos.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-5) return 0;
  const rLen = Math.hypot(headRight.x, headRight.z);
  if (rLen < 1e-5) return 0;
  const pan = (dx * headRight.x + dz * headRight.z) / (dist * rLen);
  return Math.max(-1, Math.min(1, pan));
}

/**
 * Tracks approaching S. mutans germs using successive distances to HYDRA-1, with enter/exit
 * hysteresis, stun reset, nearest-germ selection among competing approaches, and a group cooldown.
 */
interface TrackEntry {
  dist: number;
  cued: boolean;
  seenGen: number;
}

export class GermApproachTracker {
  private readonly cfg: GermApproachConfig;
  private readonly entries = new Map<number, TrackEntry>();
  private readonly pruneIds: number[] = [];
  private seenGen = 0;
  private cooldownRemaining = 0;

  constructor(config: Partial<GermApproachConfig> = {}) {
    this.cfg = { ...DEFAULT_GERM_APPROACH, ...config };
  }

  /** Clears all approach history and cooldown (pause, blur, exit, return, city remount). */
  reset(): void {
    this.entries.clear();
    this.pruneIds.length = 0;
    this.seenGen = 0;
    this.cooldownRemaining = 0;
  }

  get cooldown(): number {
    return this.cooldownRemaining;
  }

  /**
   * Advances one sim step (`dt` seconds). Returns a cue for the nearest closing, unstunned,
   * currently armed germ within `enterDist` when the global cooldown is ready, or `null`.
   * Zero steady-state allocations per sim step.
   */
  update(
    dt: number,
    germs: readonly GermLike[],
    probePos: { readonly x: number; readonly z: number },
    listenerPos: { readonly x: number; readonly z: number },
    headRight: Vec3,
  ): GermApproachCue | null {
    if (!(dt > 0)) return null;
    if (this.cooldownRemaining > 0) {
      this.cooldownRemaining = Math.max(0, this.cooldownRemaining - dt);
    }

    const gen = ++this.seenGen;
    let bestGerm: GermLike | null = null;
    let bestEntry: TrackEntry | null = null;
    let bestDist = Infinity;

    for (let i = 0; i < germs.length; i++) {
      const g = germs[i];
      if (g.stunRemaining > 0) {
        // A stunned germ is harmless and re-arms once it recovers.
        this.entries.delete(g.id);
        continue;
      }
      const dist = Math.hypot(g.pos.x - probePos.x, g.pos.z - probePos.z);
      let entry = this.entries.get(g.id);
      if (!entry) {
        entry = { dist, cued: false, seenGen: gen };
        this.entries.set(g.id, entry);
        continue;
      }
      const prev = entry.dist;
      entry.dist = dist;
      entry.seenGen = gen;

      if (dist >= this.cfg.exitDist) {
        entry.cued = false;
      }

      if (entry.cued) continue;
      if (dist > this.cfg.enterDist || dist < 1e-4) continue;
      const closingSpeed = (prev - dist) / dt;
      if (closingSpeed < this.cfg.minClosingSpeed) continue;

      if (!bestGerm || dist < bestDist - 1e-9 || (Math.abs(dist - bestDist) <= 1e-9 && g.id < bestGerm.id)) {
        bestGerm = g;
        bestEntry = entry;
        bestDist = dist;
      }
    }

    // Prune popped / removed germs without allocating a Set or iterator array.
    if (this.entries.size > germs.length) {
      this.pruneIds.length = 0;
      this.entries.forEach((entry, id) => {
        if (entry.seenGen !== gen) this.pruneIds.push(id);
      });
      for (let i = 0; i < this.pruneIds.length; i++) this.entries.delete(this.pruneIds[i]);
    }

    if (!bestGerm || !bestEntry || this.cooldownRemaining > 0) return null;

    bestEntry.cued = true;
    this.cooldownRemaining = this.cfg.cooldownSec;
    return {
      germId: bestGerm.id,
      dist: bestDist,
      pan: headRelativePan(listenerPos, bestGerm.pos, headRight),
      pos: { x: bestGerm.pos.x, z: bestGerm.pos.z },
    };
  }
}
