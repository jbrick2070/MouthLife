// G4.3 (Fable idea 3 + Astra pre-code review #6): Pure next-goal target and cab-relative bearing.
// Priority order:
//   1. Nearest open (unrestored) colony in the current unsealed district.
//   2. Nearest dirty paintable patch in the current unsealed district, from a coarse cached search.
//   3. A defined point in the nearest other unsealed district (its nearest open colony if any, else
//      its nearest dirty bin if cached, else its bounds centre).
// Stable ties throughout. Returns null when every district is sealed (or when priority 2's coarse
// cache is not yet ready, so the needle hides while the cleanup line stays on the dash).

import { CELL_SIZE, CLEAN_THRESHOLD, DISTRICT_SEAL_CLEAN_RATIO } from '../config/gameConfig';
import type { WorldSession } from '../engine/sim/WorldSession';
import { CellFlag, type DistrictDef } from '../engine/types';
import { zoneIndexAt } from '../ui/hudHelpers';
import { wrapAngle } from './rig';

/** Coarse bin resolution across the city (16 x 8 bins = 4x4 u bins on a 64x32 city). */
export const DIRTY_BINS_X = 16;
export const DIRTY_BINS_Z = 8;
/** Small distance hysteresis (cartridge units) preventing flicker between equidistant dirty bins. */
export const DIRTY_BIN_HYSTERESIS = 0.4;
/** District clean ratio within this margin of DISTRICT_SEAL_CLEAN_RATIO turns the needle gold. */
export const NEARLY_SEALED_MARGIN = 0.03;

export interface DirtySearchGrid {
  readonly worldWidth: number;
  readonly worldDepth: number;
  readonly gridW: number;
  readonly gridH: number;
  readonly density: ArrayLike<number>;
  readonly flags: ArrayLike<number>;
  readonly districtIdxMap: ArrayLike<number>;
}

interface CoarseBin {
  readonly id: number;
  readonly cx: number;
  readonly cz: number;
  readonly cells: Int32Array;
  dirtyCount: number;
}

export interface DirtyPatchTarget {
  readonly binId: number;
  readonly x: number;
  readonly z: number;
  readonly dirtyCells: number;
}

/**
 * Coarse cached dirty-patch index per district. Built once at city mount from paintable cell
 * membership; individual districts are refreshed in bounded O(district paintable cells) ticks.
 */
export class DirtyPatchCache {
  private binsByDistrict: CoarseBin[][] = [];
  private ready: boolean[] = [];

  /** Builds static bin cell lists per district once at mount (not yet sampled until `refreshDistrict`). */
  static build(grid: DirtySearchGrid, districts: readonly DistrictDef[], sampleImmediately = true): DirtyPatchCache {
    const cache = new DirtyPatchCache();
    cache.mount(grid, districts, sampleImmediately);
    return cache;
  }

  mount(grid: DirtySearchGrid, districts: readonly DistrictDef[], sampleImmediately = true): void {
    const nDist = districts.length;
    this.binsByDistrict = Array.from({ length: nDist }, () => []);
    this.ready = Array.from({ length: nDist }, () => false);

    const binW = grid.worldWidth / DIRTY_BINS_X;
    const binH = grid.worldDepth / DIRTY_BINS_Z;
    // Per district, map flat bin id -> cell indices + coordinate sums (for paintable centroid).
    const accum: Array<Map<number, { cells: number[]; sx: number; sz: number }>> = Array.from(
      { length: nDist },
      () => new Map(),
    );

    for (let gz = 0; gz < grid.gridH; gz++) {
      const wz = (gz + 0.5) * CELL_SIZE;
      const bz = Math.min(DIRTY_BINS_Z - 1, Math.max(0, Math.floor(wz / binH)));
      for (let gx = 0; gx < grid.gridW; gx++) {
        const idx = gz * grid.gridW + gx;
        if ((grid.flags[idx] & CellFlag.PAINTABLE) === 0) continue;
        const di = grid.districtIdxMap[idx];
        if (di < 0 || di >= nDist) continue;
        const wx = (gx + 0.5) * CELL_SIZE;
        const bx = Math.min(DIRTY_BINS_X - 1, Math.max(0, Math.floor(wx / binW)));
        const binId = bz * DIRTY_BINS_X + bx;
        let entry = accum[di].get(binId);
        if (!entry) {
          entry = { cells: [], sx: 0, sz: 0 };
          accum[di].set(binId, entry);
        }
        entry.cells.push(idx);
        entry.sx += wx;
        entry.sz += wz;
      }
    }

    for (let di = 0; di < nDist; di++) {
      const list: CoarseBin[] = [];
      const sortedIds = [...accum[di].keys()].sort((a, b) => a - b);
      for (const binId of sortedIds) {
        const entry = accum[di].get(binId)!;
        const count = entry.cells.length;
        list.push({
          id: binId,
          cx: entry.sx / count,
          cz: entry.sz / count,
          cells: Int32Array.from(entry.cells),
          dirtyCount: 0,
        });
      }
      this.binsByDistrict[di] = list;
      if (sampleImmediately) this.refreshDistrict(grid, di);
    }
  }

  /** Whether district `districtIdx` has been sampled at least once. */
  isReady(districtIdx: number): boolean {
    return this.ready[districtIdx] === true;
  }

  /** Recomputes dirty cell counts for every coarse bin in `districtIdx`. */
  refreshDistrict(grid: DirtySearchGrid, districtIdx: number): void {
    const bins = this.binsByDistrict[districtIdx];
    if (!bins) return;
    const cleanThresh = Math.fround(CLEAN_THRESHOLD);
    for (let i = 0; i < bins.length; i++) {
      const b = bins[i];
      let dirty = 0;
      const cells = b.cells;
      for (let k = 0; k < cells.length; k++) {
        if (grid.density[cells[k]] > cleanThresh) dirty++;
      }
      b.dirtyCount = dirty;
    }
    this.ready[districtIdx] = true;
  }

  /**
   * Returns the nearest dirty paintable coarse bin in `districtIdx` to `from`, with stable tie-break
   * by smaller `binId` and mild hysteresis when `prevBinId` is still dirty.
   * Returns `undefined` if `districtIdx` is not ready yet, or `null` if no dirty paintable cells exist.
   */
  nearestDirtyPatch(
    districtIdx: number,
    from: { readonly x: number; readonly z: number },
    prevBinId: number | null = null,
  ): DirtyPatchTarget | null | undefined {
    if (!this.isReady(districtIdx)) return undefined;
    const bins = this.binsByDistrict[districtIdx];
    if (!bins || bins.length === 0) return null;

    let best: CoarseBin | null = null;
    let bestDist = Infinity;
    let prev: CoarseBin | null = null;
    let prevDist = Infinity;

    for (let i = 0; i < bins.length; i++) {
      const b = bins[i];
      if (b.dirtyCount <= 0) continue;
      const d = Math.hypot(b.cx - from.x, b.cz - from.z);
      if (prevBinId !== null && b.id === prevBinId) {
        prev = b;
        prevDist = d;
      }
      if (d < bestDist - 1e-6 || (Math.abs(d - bestDist) <= 1e-6 && (!best || b.id < best.id))) {
        best = b;
        bestDist = d;
      }
    }

    if (!best) return null;
    if (prev && prevDist <= bestDist + DIRTY_BIN_HYSTERESIS) {
      best = prev;
    }
    return { binId: best.id, x: best.cx, z: best.cz, dirtyCells: best.dirtyCount };
  }
}

export type GoalTargetKind = 'colony' | 'dirt' | 'district';

export interface GoalTarget {
  readonly kind: GoalTargetKind;
  /** Target world X (cartridge units). */
  readonly x: number;
  /** Target world Z (cartridge units). */
  readonly z: number;
  /** World bearing from probe to target (`atan2(dz, dx)`, sim convention). */
  readonly worldBearingRad: number;
  /** Cab-relative bearing in (-pi, pi]: 0 = ahead, +pi/2 = right, -pi/2 = left, pi = behind. */
  readonly relBearingRad: number;
  /** True when the current unsealed district is within 3% of DISTRICT_SEAL_CLEAN_RATIO. */
  readonly nearlySealed: boolean;
  readonly districtIdx: number;
  readonly siteId?: string;
  readonly binId?: number;
}

function makeTarget(
  kind: GoalTargetKind,
  x: number,
  z: number,
  probePos: { readonly x: number; readonly z: number },
  cabHeading: number,
  nearlySealed: boolean,
  districtIdx: number,
  extra: { siteId?: string; binId?: number } = {},
): GoalTarget {
  const worldBearingRad = Math.atan2(z - probePos.z, x - probePos.x);
  const relBearingRad = wrapAngle(worldBearingRad - cabHeading);
  return { kind, x, z, worldBearingRad, relBearingRad, nearlySealed, districtIdx, ...extra };
}

/**
 * Selects the next actionable goal for HYDRA-1's binnacle needle in strict priority order:
 *   1. Nearest open colony in the current unsealed district;
 *   2. Nearest dirty paintable patch in the current unsealed district (hidden if cache unready);
 *   3. A defined point in the nearest other unsealed district;
 *   4. `null` once every district is sealed.
 * Cab-relative bearing depends ONLY on world bearing and `cabHeading` (invariant to viewer head yaw).
 */
export function nextGoal(
  session: Pick<WorldSession, 'cartridge' | 'probePos' | 'sites' | 'sealedDistricts' | 'grid'>,
  cabHeading: number,
  dirtyCache: DirtyPatchCache | null,
  prevBinId: number | null = null,
): GoalTarget | null {
  const districts = session.cartridge.districts;
  if (districts.length === 0) return null;
  const sealed = session.sealedDistricts;
  const anyUnsealed = districts.some((_d, i) => !sealed[i]);
  if (!anyUnsealed) return null;

  const probe = session.probePos;
  const here = zoneIndexAt(probe.x, probe.z, districts);
  const hereUnsealed = here >= 0 && !sealed[here];
  const nearlySealed =
    hereUnsealed && session.grid.getDistrictCleanRatio(here) >= DISTRICT_SEAL_CLEAN_RATIO - NEARLY_SEALED_MARGIN;

  if (hereUnsealed) {
    // 1. Nearest open colony in the current unsealed district.
    let bestSite: { id: string; x: number; z: number; dist: number } | null = null;
    for (let i = 0; i < session.sites.length; i++) {
      const s = session.sites[i];
      if (s.restored || s.districtIdx !== here) continue;
      const dist = Math.hypot(s.pos.x - probe.x, s.pos.z - probe.z);
      if (
        !bestSite ||
        dist < bestSite.dist - 1e-6 ||
        (Math.abs(dist - bestSite.dist) <= 1e-6 && s.id.localeCompare(bestSite.id) < 0)
      ) {
        bestSite = { id: s.id, x: s.pos.x, z: s.pos.z, dist };
      }
    }
    if (bestSite) {
      return makeTarget('colony', bestSite.x, bestSite.z, probe, cabHeading, nearlySealed, here, {
        siteId: bestSite.id,
      });
    }

    // 2. Nearest dirty paintable patch in the current unsealed district.
    if (!dirtyCache) return null;
    const patch = dirtyCache.nearestDirtyPatch(here, probe, prevBinId);
    if (patch === undefined) return null; // deferred search not ready yet: hide needle, keep cleanup line
    if (patch !== null) {
      return makeTarget('dirt', patch.x, patch.z, probe, cabHeading, nearlySealed, here, {
        binId: patch.binId,
      });
    }
  }

  // 3. A defined point in the nearest other unsealed district.
  let bestDistTarget: { districtIdx: number; x: number; z: number; dist: number } | null = null;
  for (let di = 0; di < districts.length; di++) {
    if (sealed[di] || di === here) continue;
    // Defined point for district `di`: nearest open colony in `di`, else nearest dirty bin, else bounds centre.
    let tx: number | null = null;
    let tz: number | null = null;
    let siteBestDist = Infinity;
    let siteBestId = '';
    for (let i = 0; i < session.sites.length; i++) {
      const s = session.sites[i];
      if (s.restored || s.districtIdx !== di) continue;
      const d = Math.hypot(s.pos.x - probe.x, s.pos.z - probe.z);
      if (d < siteBestDist - 1e-6 || (Math.abs(d - siteBestDist) <= 1e-6 && s.id.localeCompare(siteBestId) < 0)) {
        siteBestDist = d;
        siteBestId = s.id;
        tx = s.pos.x;
        tz = s.pos.z;
      }
    }
    if (tx === null || tz === null) {
      const patch = dirtyCache?.nearestDirtyPatch(di, probe, null);
      if (patch) {
        tx = patch.x;
        tz = patch.z;
      } else {
        const b = districts[di].bounds;
        tx = (b.minX + b.maxX) / 2;
        tz = (b.minZ + b.maxZ) / 2;
      }
    }
    const dist = Math.hypot(tx - probe.x, tz - probe.z);
    if (
      !bestDistTarget ||
      dist < bestDistTarget.dist - 1e-6 ||
      (Math.abs(dist - bestDistTarget.dist) <= 1e-6 && di < bestDistTarget.districtIdx)
    ) {
      bestDistTarget = { districtIdx: di, x: tx, z: tz, dist };
    }
  }

  if (!bestDistTarget) return null;
  return makeTarget('district', bestDistTarget.x, bestDistTarget.z, probe, cabHeading, false, bestDistTarget.districtIdx);
}
