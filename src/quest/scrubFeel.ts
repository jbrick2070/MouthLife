// G4.2: The brush answers (Fable idea 2 + Astra idea 1).
// Pure module (no DOM, no three.js, no WebXR), so vitest can verify every rule deterministically:
// - Three lateral tuft-group footprints (left rows 0-1, middle rows 2-4, right rows 5-6) sampled on
//   the mounted OralSurfaceGrid at the actual transformed 21 tuft positions (EntityBatchRenderer.ts:619).
//   Local plaque load is kept strictly separate from the step's aggregate `newlyCleaned` count.
// - Smooth `bite` envelope (60 ms attack, 180 ms release) driven strictly by `newlyCleaned > 0`.
// - Scrub fleck throttle (<= 6 flecks/s while `bite > 0.3`), tracked in an isolated counter.
// - Five synergy display thresholds derived directly from imported SYNERGY_MIN and SYNERGY_MAX.

import { CELL_SIZE, CLEAN_THRESHOLD, SYNERGY_MAX, SYNERGY_MIN, SYNERGY_STEP } from '../config/gameConfig';
import { CellFlag } from '../engine/types';
import { TUNING } from './tuning';

/** Tuft rest offsets in HYDRA-1 probe-local coordinates (matches EntityBatchRenderer.ts:619-622). */
export const TUFT_LOCAL_OFFSETS: readonly { readonly x: number; readonly z: number; readonly group: 0 | 1 | 2 }[] = (() => {
  const out: Array<{ x: number; z: number; group: 0 | 1 | 2 }> = [];
  for (let row = 0; row < 7; row++) {
    const group: 0 | 1 | 2 = row <= 1 ? 0 : row >= 5 ? 2 : 1;
    for (let col = 0; col < 3; col++) {
      out.push({ x: 1.12 + (col - 1) * 0.12, z: (row - 3) * 0.085, group });
    }
  }
  return out;
})();

/** Maps tuft index 0..20 to its lateral group: 0 = left (-Z), 1 = middle, 2 = right (+Z). */
export function tuftGroupOf(index: number): 0 | 1 | 2 {
  const row = Math.floor(index / 3);
  return row <= 1 ? 0 : row >= 5 ? 2 : 1;
}

/** Minimal grid slice needed to read paintable plaque density under the brush head. */
export interface TuftSampleGrid {
  readonly gridW: number;
  readonly gridH: number;
  readonly density: ArrayLike<number>;
  readonly flags: ArrayLike<number>;
}

/** Density above CLEAN_THRESHOLD that maps to full (1.0) local tuft load. */
export const TUFT_FULL_LOAD_DENSITY = 0.72;

/**
 * Samples local plaque load [0..1] for each of the three lateral tuft groups [left, middle, right]
 * directly under the transformed tuft positions on `grid`.
 *
 * Matches EntityBatchRenderer's `probeGroup.rotation.y = -probeFacingRad`:
 *   wx = probePos.x + x_l * cos(facing) - z_l * sin(facing)
 *   wz = probePos.z + x_l * sin(facing) + z_l * cos(facing)
 * Returns [0, 0, 0] when not scrubbing. Writes into `out` to avoid per-frame allocations.
 */
export function sampleTuftLoads(
  grid: TuftSampleGrid,
  probePos: { readonly x: number; readonly z: number },
  probeFacingRad: number,
  scrubbing: boolean,
  out: [number, number, number] = [0, 0, 0],
): [number, number, number] {
  if (!scrubbing) {
    out[0] = 0;
    out[1] = 0;
    out[2] = 0;
    return out;
  }
  const cos = Math.cos(probeFacingRad);
  const sin = Math.sin(probeFacingRad);
  const invCell = 1 / CELL_SIZE;
  // Float32Array stores CLEAN_THRESHOLD (0.10) as fround(0.10) = 0.10000000149; compare in float32.
  const cleanThresh = Math.fround(CLEAN_THRESHOLD);
  const span = Math.max(1e-4, TUFT_FULL_LOAD_DENSITY - cleanThresh);

  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  let c0 = 0;
  let c1 = 0;
  let c2 = 0;

  for (let i = 0; i < TUFT_LOCAL_OFFSETS.length; i++) {
    const t = TUFT_LOCAL_OFFSETS[i];
    const wx = probePos.x + t.x * cos - t.z * sin;
    const wz = probePos.z + t.x * sin + t.z * cos;
    const gx = Math.floor(wx * invCell);
    const gz = Math.floor(wz * invCell);
    let load = 0;
    if (gx >= 0 && gx < grid.gridW && gz >= 0 && gz < grid.gridH) {
      const idx = gz * grid.gridW + gx;
      if ((grid.flags[idx] & CellFlag.PAINTABLE) !== 0) {
        const d = grid.density[idx];
        if (d > cleanThresh) {
          load = Math.min(1, (d - cleanThresh) / span);
        }
      }
    }
    if (t.group === 0) {
      s0 += load;
      c0++;
    } else if (t.group === 1) {
      s1 += load;
      c1++;
    } else {
      s2 += load;
      c2++;
    }
  }

  out[0] = c0 > 0 ? s0 / c0 : 0;
  out[1] = c1 > 0 ? s1 / c1 : 0;
  out[2] = c2 > 0 ? s2 / c2 : 0;
  return out;
}

/** Attack and release durations for the scrub-bite envelope (seconds). */
export const BITE_ATTACK_SEC = 0.06;
export const BITE_RELEASE_SEC = 0.18;
/** Minimum `bite` required before flecks fly, and maximum flecks per second. */
export const SCRUB_FLECK_MIN_BITE = 0.3;
export const SCRUB_FLECK_MAX_PER_SEC = 6;
export const SCRUB_FLECK_INTERVAL_SEC = 1 / SCRUB_FLECK_MAX_PER_SEC;

/** Pure tip displacement model (mirrors TUFT_FEEDBACK_VERT_PATCH in closeUp.ts for exact verification). */
export const TUFT_FLEX_LIMIT = 0.22;
/** 18 Hz is an exact divisor of both 72 Hz and 90 Hz Quest refresh rates (eliminating 30 Hz strobe aliasing). */
export const TUFT_BUZZ_HZ = 18;
export const TUFT_BUZZ_AMP = 0.009;
export const TUFT_LOAD_FLEX = 0.14;
export const TUFT_BITE_FLEX = 0.11;
export const TUFT_SPLAY_SCALE = 0.48;

export function tuftLocalOffset(
  tipWeight: number,
  tuftLoad: number,
  bite: number,
  sideSign: number,
  nowSec: number,
  instanceId: number,
  reducedMotion: boolean,
): { dx: number; dz: number } {
  if (reducedMotion || tipWeight <= 0 || tuftLoad <= 0) return { dx: 0, dz: 0 };
  const w = tipWeight * tipWeight;
  const load = Math.max(0, Math.min(1, tuftLoad));
  const flex = Math.max(0, Math.min(TUFT_FLEX_LIMIT, load * (TUFT_LOAD_FLEX + bite * TUFT_BITE_FLEX)));
  const buzz = Math.sin(nowSec * TUFT_BUZZ_HZ * Math.PI * 2 + instanceId * 2.1) * TUFT_BUZZ_AMP * load * bite;
  return {
    dx: -w * flex,
    dz: w * (sideSign * flex * TUFT_SPLAY_SCALE + buzz),
  };
}

/** Lever rattle settings (cabControls.ts). */
export const LEVER_RATTLE_DEG = 1.5;
export const LEVER_RATTLE_HZ = 25;

export function leverRattleRad(bite: number, nowSec: number, scrubbing: boolean, reducedMotion: boolean): number {
  if (reducedMotion || !scrubbing || bite <= 0) return 0;
  const b = Math.max(0, Math.min(1, bite));
  return ((LEVER_RATTLE_DEG * Math.PI) / 180) * b * Math.sin(nowSec * LEVER_RATTLE_HZ * Math.PI * 2);
}

/**
 * Five synergy hood-light thresholds derived directly from imported SYNERGY_MIN (1.0), SYNERGY_STEP (0.25),
 * and SYNERGY_MAX (3.0): 0 lights at SYNERGY_MIN (or brush-only), 1 on the first switch (1.25x),
 * 2 at 1.5x (rank 1), 3 at 2.0x (rank 2), 4 at 2.5x (rank 3), and 5 at SYNERGY_MAX (3.0x, rank 4).
 */
export const SYNERGY_LIGHT_COUNT = 5;
export const SYNERGY_LIGHT_THRESHOLDS: readonly number[] = [
  SYNERGY_MIN + SYNERGY_STEP,     // 1.25x (first tool switch)
  SYNERGY_MIN + SYNERGY_STEP * 2, // 1.50x (aligns with synergy chime rank 1)
  SYNERGY_MIN + SYNERGY_STEP * 4, // 2.00x (aligns with synergy chime rank 2)
  SYNERGY_MIN + SYNERGY_STEP * 6, // 2.50x (aligns with synergy chime rank 3)
  SYNERGY_MAX,                    // 3.00x (aligns with synergy chime rank 4)
];

/** Number of synergy hood lights lit (0..5) for the sim's synergy multiplier. */
export function synergyLitCount(multiplier: number): number {
  let n = 0;
  for (let i = 0; i < SYNERGY_LIGHT_THRESHOLDS.length; i++) {
    if (multiplier >= SYNERGY_LIGHT_THRESHOLDS[i] - 1e-6) n++;
  }
  return n;
}

/**
 * Tracks per-step scrub `bite` (from `newlyCleaned > 0`) and throttled scrub flecks (<= 6/s),
 * completely isolated from mound bursts and clean glints.
 */
export class ScrubFeel {
  private biteLevel = 0;
  private fleckCooldown = 0;
  private emittedFlecks = 0;

  get bite(): number {
    return this.biteLevel;
  }

  /** Total scrub flecks emitted since mount/reset (isolated from mound pops and G3 glints). */
  get fleckCount(): number {
    return this.emittedFlecks;
  }

  reset(): void {
    this.biteLevel = 0;
    this.fleckCooldown = 0;
    this.emittedFlecks = 0;
  }

  /**
   * Advances one sim step (`dt` seconds). Returns `true` when this step should emit one scrub fleck.
   * Clean passes (`newlyCleaned === 0`) never raise `bite` and never emit flecks.
   */
  step(dt: number, scrubbing: boolean, newlyCleaned: number, reducedMotion = false): boolean {
    if (!(dt > 0)) return false;
    const biting = scrubbing && newlyCleaned > 0;
    if (biting) {
      this.biteLevel = Math.min(1, this.biteLevel + dt / BITE_ATTACK_SEC);
    } else {
      this.biteLevel = Math.max(0, this.biteLevel - dt / BITE_RELEASE_SEC);
    }

    if (this.fleckCooldown > 0) {
      this.fleckCooldown = Math.max(0, this.fleckCooldown - dt);
    }
    // Gate on `biting` (newlyCleaned > 0) as well as bite > 0.3 so a clean pass during the release tail never emits a fleck.
    if (!reducedMotion && biting && this.biteLevel > SCRUB_FLECK_MIN_BITE && this.fleckCooldown <= 1e-9) {
      this.fleckCooldown = SCRUB_FLECK_INTERVAL_SEC;
      this.emittedFlecks++;
      return true;
    }
    return false;
  }
}

/** F5: Remaining fraction of a zone's seal bar (5% left => >= 95% of way to seal) that triggers soft glints. */
export const LAST_BIT_FRACTION = TUNING.lastBitFraction.default;
/** F5: Minimum interval (seconds) between consecutive last-bit patch glints. */
export const LAST_BIT_GLINT_INTERVAL_SEC = TUNING.lastBitGlintSec.default;
/** F5: Maximum rising foam bursts per second emitted by brush strokes. */
export const FOAM_STROKE_MAX_PER_SEC = TUNING.foamStrokeMaxPerSec.default;
export const FOAM_STROKE_INTERVAL_SEC = 1 / FOAM_STROKE_MAX_PER_SEC;

export interface PatchSpot {
  x: number;
  z: number;
}

/**
 * F5: Cycles gently through remaining dirty patches in an unsealed zone once its bar reaches
 * `1 - TUNING.lastBitFraction` (95% of seal threshold), naming at most one patch every
 * `TUNING.lastBitGlintSec` (0.5 s). Pure and zero-allocation when `out` is provided.
 */
export class LastBitGlints {
  private cursor = 0;
  private lastEmitSec = -Infinity;

  step(
    nowSec: number,
    zoneSealProgress: number,
    sealed: boolean,
    dirtyBins: readonly PatchSpot[],
    dirtyCount = dirtyBins.length,
    out?: PatchSpot,
  ): PatchSpot | null {
    const count = Math.min(dirtyCount, dirtyBins.length);
    const lastBitFrac = TUNING.lastBitFraction.value;
    const glintIntervalSec = TUNING.lastBitGlintSec.value;
    if (sealed || count <= 0 || zoneSealProgress < 1 - lastBitFrac - 1e-6) {
      this.cursor = 0;
      return null;
    }
    if (nowSec - this.lastEmitSec < glintIntervalSec - 1e-9) {
      return null;
    }
    const idx = this.cursor % count;
    this.cursor = (idx + 1) % count;
    this.lastEmitSec = nowSec;
    const src = dirtyBins[idx];
    if (out) {
      out.x = src.x;
      out.z = src.z;
      return out;
    }
    return { x: src.x, z: src.z };
  }

  reset(): void {
    this.cursor = 0;
    this.lastEmitSec = -Infinity;
  }
}
