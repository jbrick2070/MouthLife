// Q3c.3: tight-space speed ease (docs/quest-cockpit.md §2, "Tight spaces").
// Pure geometry (no three.js, no frame-rate dependence): detects narrow passages between opposing
// collision wall faces (cartridge contact walls, generated alley flanks, AND gum walls, matching
// WorldSession.allCollisionWalls) where free width (gap - HYDRA-1 diameter) is below
// TIGHT_FREE_WIDTH_MAX over at least TIGHT_MIN_OVERLAP of passage length.
//
// Separate enter and exit margins (TIGHT_ENTER_MARGIN = 1.0 u, TIGHT_EXIT_MARGIN = 2.0 u) prevent
// pulsing near passage mouths or during a slalom. Entry also checks unobstructed sightline to the
// passage so driving alongside the outside of a wall never triggers a passage behind it.

import { PROBE_RADIUS } from '../../config/gameConfig';
import type { AABB2D, WorldCartridge } from '../../engine/types';
import { solidCabWalls } from './cabWalls';

/** HYDRA-1's collision diameter (cartridge units, from imported PROBE_RADIUS = 0.65 -> 1.30 u). */
export const PROBE_DIAMETER = PROBE_RADIUS * 2;
/** A passage is narrow when free width (gap - PROBE_DIAMETER) is strictly below this (cartridge units). */
export const TIGHT_FREE_WIDTH_MAX = 1.5;
/** Opposing faces must overlap along the passage axis by at least this length (cartridge units). */
export const TIGHT_MIN_OVERLAP = 1.0;
/** Minimum gap to count as a passage rather than a zero-width construction seam between abutting walls. */
const TIGHT_MIN_GAP = 0.2;
/** Distance before a narrow segment where the cap engages (cartridge units). */
export const TIGHT_ENTER_MARGIN = 1.0;
/** Distance past a narrow segment where the cap releases (cartridge units; > enter margin for hysteresis). */
export const TIGHT_EXIT_MARGIN = 2.0;

export interface NarrowPassage {
  /** Travel axis of the passage: 'x' = east-west corridor, 'z' = north-south corridor. */
  axis: 'x' | 'z';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Raw face-to-face gap (cartridge units). */
  gap: number;
  /** Gap minus HYDRA-1 diameter (cartridge units; negative for impassable 0.90 u alleys). */
  freeWidth: number;
  /** True when HYDRA-1 can physically drive through (gap >= PROBE_DIAMETER). */
  walkable: boolean;
}

/**
 * True when the open segment (ax, az) -> (bx, bz) passes through the interior of `box`.
 * Touching a boundary or endpoint does not count as blocked.
 */
function segmentIntersectsBoxInterior(ax: number, az: number, bx: number, bz: number, box: AABB2D): boolean {
  const eps = 1e-3;
  const minX = box.minX + eps;
  const maxX = box.maxX - eps;
  const minZ = box.minZ + eps;
  const maxZ = box.maxZ - eps;
  if (minX >= maxX || minZ >= maxZ) return false;
  const dx = bx - ax;
  const dz = bz - az;
  let t0 = 0;
  let t1 = 1;

  // Clip -dx, ax - minX
  let p = -dx;
  let q = ax - minX;
  if (Math.abs(p) < 1e-12) {
    if (q < 0) return false;
  } else {
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
  }
  // Clip dx, maxX - ax
  p = dx;
  q = maxX - ax;
  if (Math.abs(p) < 1e-12) {
    if (q < 0) return false;
  } else {
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
  }
  // Clip -dz, az - minZ
  p = -dz;
  q = az - minZ;
  if (Math.abs(p) < 1e-12) {
    if (q < 0) return false;
  } else {
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
  }
  // Clip dz, maxZ - az
  p = dz;
  q = maxZ - az;
  if (Math.abs(p) < 1e-12) {
    if (q < 0) return false;
  } else {
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
  }
  return t1 > t0 + 1e-4 && t1 > 1e-4 && t0 < 1 - 1e-4;
}

/** True when any wall blocks the straight segment from (ax, az) to (bx, bz). */
function segmentBlockedByWalls(ax: number, az: number, bx: number, bz: number, walls: readonly AABB2D[]): boolean {
  if (Math.hypot(bx - ax, bz - az) < 1e-6) return false;
  for (const w of walls) {
    if (segmentIntersectsBoxInterior(ax, az, bx, bz, w)) return true;
  }
  return false;
}

/** True when any third wall intrudes into the candidate passage rectangle (meaning a narrower face sits between a and b). */
function passageBlocked(x0: number, x1: number, z0: number, z1: number, walls: readonly AABB2D[], ignoreA: number, ignoreB: number): boolean {
  const eps = 1e-3;
  for (let k = 0; k < walls.length; k++) {
    if (k === ignoreA || k === ignoreB) continue;
    const w = walls[k];
    if (Math.min(x1, w.maxX) - Math.max(x0, w.minX) > eps && Math.min(z1, w.maxZ) - Math.max(z0, w.minZ) > eps) {
      return true;
    }
  }
  return false;
}

/** Finds all narrow passages formed by opposing faces in `walls`. Deterministic and order-independent. */
export function findNarrowPassages(walls: readonly AABB2D[]): NarrowPassage[] {
  const raw: NarrowPassage[] = [];
  const maxGap = PROBE_DIAMETER + TIGHT_FREE_WIDTH_MAX;

  for (let i = 0; i < walls.length; i++) {
    const a = walls[i];
    for (let j = i + 1; j < walls.length; j++) {
      const b = walls[j];

      // East-west passage (opposing north/south faces overlapping along X)
      const x0 = Math.max(a.minX, b.minX);
      const x1 = Math.min(a.maxX, b.maxX);
      if (x1 - x0 >= TIGHT_MIN_OVERLAP - 1e-9) {
        let z0 = 0;
        let z1 = 0;
        if (a.maxZ <= b.minZ) {
          z0 = a.maxZ;
          z1 = b.minZ;
        } else if (b.maxZ <= a.minZ) {
          z0 = b.maxZ;
          z1 = a.minZ;
        }
        const gap = z1 - z0;
        if (gap > TIGHT_MIN_GAP && gap < maxGap - 1e-9 && !passageBlocked(x0, x1, z0, z1, walls, i, j)) {
          raw.push({
            axis: 'x',
            minX: x0,
            maxX: x1,
            minZ: z0,
            maxZ: z1,
            gap,
            freeWidth: gap - PROBE_DIAMETER,
            walkable: gap >= PROBE_DIAMETER - 1e-9,
          });
        }
      }

      // North-south passage (opposing east/west faces overlapping along Z)
      const z0 = Math.max(a.minZ, b.minZ);
      const z1 = Math.min(a.maxZ, b.maxZ);
      if (z1 - z0 >= TIGHT_MIN_OVERLAP - 1e-9) {
        let px0 = 0;
        let px1 = 0;
        if (a.maxX <= b.minX) {
          px0 = a.maxX;
          px1 = b.minX;
        } else if (b.maxX <= a.minX) {
          px0 = b.maxX;
          px1 = a.minX;
        }
        const gap = px1 - px0;
        if (gap > TIGHT_MIN_GAP && gap < maxGap - 1e-9 && !passageBlocked(px0, px1, z0, z1, walls, i, j)) {
          raw.push({
            axis: 'z',
            minX: px0,
            maxX: px1,
            minZ: z0,
            maxZ: z1,
            gap,
            freeWidth: gap - PROBE_DIAMETER,
            walkable: gap >= PROBE_DIAMETER - 1e-9,
          });
        }
      }
    }
  }

  // Deduplicate exact-matching boxes.
  const seen = new Set<string>();
  return raw.filter((p) => {
    const key = `${p.axis}:${p.minX.toFixed(3)},${p.maxX.toFixed(3)},${p.minZ.toFixed(3)},${p.maxZ.toFixed(3)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Hysteretic tight-space detector driven once per fixed sim step from HYDRA-1's position.
 * Pure and deterministic: depends only on geometry and probe (x, z), never on frame rate.
 */
export class TightSpaceDetector {
  readonly walls: readonly AABB2D[];
  readonly passages: readonly NarrowPassage[];
  private capped = false;
  private activeIdx = -1;

  constructor(walls: readonly AABB2D[]) {
    this.walls = walls;
    this.passages = findNarrowPassages(walls);
  }

  static forCartridge(cartridge: WorldCartridge): TightSpaceDetector {
    return new TightSpaceDetector(solidCabWalls(cartridge));
  }

  get isCapped(): boolean {
    return this.capped;
  }

  /** Resets hysteresis (city mount or teleport setup), then evaluates `probe` if given. */
  reset(probe?: { x: number; z: number }): boolean {
    this.capped = false;
    this.activeIdx = -1;
    return probe ? this.update(probe) : false;
  }

  private findEntry(probe: { x: number; z: number }): number {
    const px = probe.x;
    const pz = probe.z;
    for (let i = 0; i < this.passages.length; i++) {
      const p = this.passages[i];
      const nx = px < p.minX ? p.minX : px > p.maxX ? p.maxX : px;
      const nz = pz < p.minZ ? p.minZ : pz > p.maxZ ? p.maxZ : pz;
      const dist = Math.hypot(px - nx, pz - nz);
      if (dist <= TIGHT_ENTER_MARGIN && !segmentBlockedByWalls(px, pz, nx, nz, this.walls)) {
        return i;
      }
    }
    return -1;
  }

  /** Evaluates HYDRA-1's position against all narrow passages with enter/exit hysteresis and sightline eligibility. */
  update(probe: { x: number; z: number }): boolean {
    if (this.passages.length === 0) {
      this.capped = false;
      this.activeIdx = -1;
      return false;
    }
    if (!this.capped) {
      this.activeIdx = this.findEntry(probe);
      this.capped = this.activeIdx >= 0;
      return this.capped;
    }
    // Retain the cap only while the engaged passage stays within exit margin with unobstructed sightline
    // (so a U-turn around the exterior of a thin wall releases promptly), or if another passage qualifies for entry.
    const active = this.passages[this.activeIdx];
    if (active) {
      const px = probe.x;
      const pz = probe.z;
      const nx = px < active.minX ? active.minX : px > active.maxX ? active.maxX : px;
      const nz = pz < active.minZ ? active.minZ : pz > active.maxZ ? active.maxZ : pz;
      const dist = Math.hypot(px - nx, pz - nz);
      if (dist <= TIGHT_EXIT_MARGIN && !segmentBlockedByWalls(px, pz, nx, nz, this.walls)) {
        return true;
      }
    }
    this.activeIdx = this.findEntry(probe);
    this.capped = this.activeIdx >= 0;
    return this.capped;
  }
}
