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
  justFinished: boolean;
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
  private readonly patchScratch: DirtyPatchTarget = { binId: -1, x: 0, z: 0, dirtyCells: 0 };
  private binsByDistrict: CoarseBin[][] = [];
  private ready: boolean[] = [];

  /** Builds static bin cell lists per district once at mount (not yet sampled until `refreshDistrict`). */
  static build(
    grid: DirtySearchGrid,
    districts: readonly DistrictDef[],
    sampleImmediately = true,
    regionOf?: (x: number, z: number) => number,
  ): DirtyPatchCache {
    const cache = new DirtyPatchCache();
    cache.mount(grid, districts, sampleImmediately, regionOf);
    return cache;
  }

  mount(
    grid: DirtySearchGrid,
    districts: readonly DistrictDef[],
    sampleImmediately = true,
    regionOf?: (x: number, z: number) => number,
  ): void {
    const nDist = districts.length;
    this.binsByDistrict = Array.from({ length: nDist }, () => []);
    this.ready = Array.from({ length: nDist }, () => false);

    const binW = grid.worldWidth / DIRTY_BINS_X;
    const binH = grid.worldDepth / DIRTY_BINS_Z;
    // Per district, map flat bin id (partitioned by walking area when `regionOf` is given so centroids
    // never land inside walls) -> cell indices + coordinate sums.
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
        const baseBinId = bz * DIRTY_BINS_X + bx;
        const reg = regionOf ? regionOf(wx, wz) : 0;
        const binId = regionOf ? baseBinId * 1024 + Math.max(0, reg + 1) : baseBinId;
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
          justFinished: false,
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

  /** Recomputes dirty cell counts for every coarse bin in `districtIdx`, flagging newly cleaned bins (F5). */
  refreshDistrict(grid: DirtySearchGrid, districtIdx: number): void {
    const bins = this.binsByDistrict[districtIdx];
    if (!bins) return;
    const wasReady = this.ready[districtIdx] === true;
    const cleanThresh = Math.fround(CLEAN_THRESHOLD);
    for (let i = 0; i < bins.length; i++) {
      const b = bins[i];
      const prevDirty = b.dirtyCount;
      let dirty = 0;
      const cells = b.cells;
      for (let k = 0; k < cells.length; k++) {
        if (grid.density[cells[k]] > cleanThresh) dirty++;
      }
      if (wasReady && prevDirty > 0 && dirty === 0) {
        b.justFinished = true;
      }
      b.dirtyCount = dirty;
    }
    this.ready[districtIdx] = true;
  }

  /**
   * F5: Drains up to `max` coarse bins in `districtIdx` that transitioned from dirty to clean since
   * the previous drain, writing their centroids into pre-allocated `out` slots. Returns count written.
   */
  drainFinished(districtIdx: number, out: Array<{ x: number; z: number }>, max: number): number {
    const bins = this.binsByDistrict[districtIdx];
    if (!bins || max <= 0) return 0;
    const limit = Math.min(max, out.length);
    let written = 0;
    for (let i = 0; i < bins.length; i++) {
      const b = bins[i];
      if (!b.justFinished) continue;
      b.justFinished = false;
      if (written < limit) {
        out[written].x = b.cx;
        out[written].z = b.cz;
        written++;
      }
    }
    return written;
  }

  /**
   * F5: Writes up to `max` currently dirty coarse-bin centroids in `districtIdx` into pre-allocated
   * `out` slots (for last-bit soft glints). `startOffset` rotates past slot `max` so every dirty bin
   * gets its turn. Returns count written.
   */
  dirtyBins(districtIdx: number, out: Array<{ x: number; z: number }>, max: number, startOffset = 0): number {
    if (!this.isReady(districtIdx) || max <= 0) return 0;
    const bins = this.binsByDistrict[districtIdx];
    if (!bins || bins.length === 0) return 0;
    const n = bins.length;
    const start = ((Math.trunc(startOffset) % n) + n) % n;
    const limit = Math.min(max, out.length);
    let written = 0;
    for (let k = 0; k < n && written < limit; k++) {
      const b = bins[(start + k) % n];
      if (b.dirtyCount <= 0) continue;
      out[written].x = b.cx;
      out[written].z = b.cz;
      written++;
    }
    return written;
  }

  /**
   * Returns the nearest dirty paintable coarse bin in `districtIdx` to `from`, with stable tie-break
   * by smaller `binId` and mild hysteresis when `prevBinId` is still dirty.
   * Returns `undefined` if `districtIdx` is not ready yet, or `null` if no dirty paintable cells exist.
   * Pass `out` to avoid per-frame allocations in the cab hot loop.
   */
  nearestDirtyPatch(
    districtIdx: number,
    from: { readonly x: number; readonly z: number },
    prevBinId: number | null = null,
    out?: { binId: number; x: number; z: number; dirtyCells: number },
    costFn?: (x: number, z: number) => number,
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
      const d = costFn ? costFn(b.cx, b.cz) : Math.hypot(b.cx - from.x, b.cz - from.z);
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
    if (out) {
      out.binId = best.id;
      out.x = best.cx;
      out.z = best.cz;
      out.dirtyCells = best.dirtyCount;
      return out;
    }
    return { binId: best.id, x: best.cx, z: best.cz, dirtyCells: best.dirtyCount };
  }

  /** Reuses an internal scratch object for zero-allocation queries inside `nextGoal`. */
  nearestDirtyPatchScratch(
    districtIdx: number,
    from: { readonly x: number; readonly z: number },
    prevBinId: number | null = null,
    costFn?: (x: number, z: number) => number,
  ): DirtyPatchTarget | null | undefined {
    return this.nearestDirtyPatch(
      districtIdx,
      from,
      prevBinId,
      this.patchScratch as { binId: number; x: number; z: number; dirtyCells: number },
      costFn,
    );
  }
}

export type GoalTargetKind = 'colony' | 'dirt' | 'district';

export interface GoalTarget {
  kind: GoalTargetKind;
  /** Target world X (cartridge units). */
  x: number;
  /** Target world Z (cartridge units). */
  z: number;
  /** World bearing from probe to target (`atan2(dz, dx)`, sim convention). */
  worldBearingRad: number;
  /** Cab-relative bearing in (-pi, pi]: 0 = ahead, +pi/2 = right, -pi/2 = left, pi = behind. */
  relBearingRad: number;
  /** True when the current unsealed district is within 3% of DISTRICT_SEAL_CLEAN_RATIO. */
  nearlySealed: boolean;
  districtIdx: number;
  siteId?: string;
  binId?: number;
}

/** Allocates a reusable GoalTarget scratch object for zero-allocation cab frames. */
export function createGoalTargetScratch(): GoalTarget {
  return {
    kind: 'colony',
    x: 0,
    z: 0,
    worldBearingRad: 0,
    relBearingRad: 0,
    nearlySealed: false,
    districtIdx: 0,
    siteId: undefined,
    binId: undefined,
  };
}

function writeTarget(
  out: GoalTarget | undefined,
  kind: GoalTargetKind,
  x: number,
  z: number,
  probePos: { readonly x: number; readonly z: number },
  cabHeading: number,
  nearlySealed: boolean,
  districtIdx: number,
  siteId: string | undefined,
  binId: number | undefined,
): GoalTarget {
  const worldBearingRad = Math.atan2(z - probePos.z, x - probePos.x);
  const relBearingRad = wrapAngle(worldBearingRad - cabHeading);
  if (out) {
    out.kind = kind;
    out.x = x;
    out.z = z;
    out.worldBearingRad = worldBearingRad;
    out.relBearingRad = relBearingRad;
    out.nearlySealed = nearlySealed;
    out.districtIdx = districtIdx;
    out.siteId = siteId;
    out.binId = binId;
    return out;
  }
  return { kind, x, z, worldBearingRad, relBearingRad, nearlySealed, districtIdx, siteId, binId };
}

/**
 * Selects the next actionable goal for HYDRA-1's binnacle needle in strict priority order:
 *   1. Nearest open colony in the current unsealed district;
 *   2. Nearest dirty paintable patch in the current unsealed district (hidden if cache unready);
 *   3. A defined point in the nearest other unsealed district;
 *   4. `null` once every district is sealed.
 * Cab-relative bearing depends ONLY on world bearing and `cabHeading` (invariant to viewer head yaw).
 * Pass a pre-allocated `out` scratch target to run with zero heap allocations per frame.
 */
export function nextGoal(
  session: Pick<WorldSession, 'cartridge' | 'probePos' | 'sites' | 'sealedDistricts' | 'grid'>,
  cabHeading: number,
  dirtyCache: DirtyPatchCache | null,
  prevBinId: number | null = null,
  out?: GoalTarget,
  costFn?: (x: number, z: number) => number,
): GoalTarget | null {
  const districts = session.cartridge.districts;
  const distCount = districts.length;
  if (distCount === 0) return null;
  const sealed = session.sealedDistricts;
  let anyUnsealed = false;
  for (let i = 0; i < distCount; i++) {
    if (!sealed[i]) {
      anyUnsealed = true;
      break;
    }
  }
  if (!anyUnsealed) return null;

  const probe = session.probePos;
  const here = zoneIndexAt(probe.x, probe.z, districts);
  const hereUnsealed = here >= 0 && !sealed[here];
  const nearlySealed =
    hereUnsealed && session.grid.getDistrictCleanRatio(here) >= DISTRICT_SEAL_CLEAN_RATIO - NEARLY_SEALED_MARGIN;

  if (hereUnsealed) {
    // 1. Nearest open colony in the current unsealed district (by walking cost when `costFn` is given).
    let bestSiteId: string | undefined;
    let bestSiteX = 0;
    let bestSiteZ = 0;
    let bestSiteDist = Infinity;
    for (let i = 0; i < session.sites.length; i++) {
      const s = session.sites[i];
      if (s.restored || s.districtIdx !== here) continue;
      const dist = costFn ? costFn(s.pos.x, s.pos.z) : Math.hypot(s.pos.x - probe.x, s.pos.z - probe.z);
      if (
        bestSiteId === undefined ||
        dist < bestSiteDist - 1e-6 ||
        (Math.abs(dist - bestSiteDist) <= 1e-6 && s.id.localeCompare(bestSiteId) < 0)
      ) {
        bestSiteId = s.id;
        bestSiteX = s.pos.x;
        bestSiteZ = s.pos.z;
        bestSiteDist = dist;
      }
    }
    if (bestSiteId !== undefined) {
      return writeTarget(out, 'colony', bestSiteX, bestSiteZ, probe, cabHeading, nearlySealed, here, bestSiteId, undefined);
    }

    // 2. Nearest dirty paintable patch in the current unsealed district (by walking cost when `costFn` is given).
    if (!dirtyCache) return null;
    const patch = dirtyCache.nearestDirtyPatchScratch(here, probe, prevBinId, costFn);
    if (patch === undefined) return null; // deferred search not ready yet: hide needle, keep cleanup line
    if (patch !== null) {
      return writeTarget(out, 'dirt', patch.x, patch.z, probe, cabHeading, nearlySealed, here, undefined, patch.binId);
    }
  }

  // 3. A defined point in the nearest other unsealed district (by walking cost when `costFn` is given).
  let bestDistrictIdx = -1;
  let bestDistrictX = 0;
  let bestDistrictZ = 0;
  let bestDistrictDist = Infinity;
  for (let di = 0; di < distCount; di++) {
    if (sealed[di] || di === here) continue;
    // Defined point for district `di`: nearest open colony in `di`, else nearest dirty bin, else bounds centre.
    let hasTx = false;
    let tx = 0;
    let tz = 0;
    let siteBestDist = Infinity;
    let siteBestId = '';
    for (let i = 0; i < session.sites.length; i++) {
      const s = session.sites[i];
      if (s.restored || s.districtIdx !== di) continue;
      const d = costFn ? costFn(s.pos.x, s.pos.z) : Math.hypot(s.pos.x - probe.x, s.pos.z - probe.z);
      if (!hasTx || d < siteBestDist - 1e-6 || (Math.abs(d - siteBestDist) <= 1e-6 && s.id.localeCompare(siteBestId) < 0)) {
        hasTx = true;
        siteBestDist = d;
        siteBestId = s.id;
        tx = s.pos.x;
        tz = s.pos.z;
      }
    }
    if (!hasTx) {
      const patch = dirtyCache?.nearestDirtyPatchScratch(di, probe, null, costFn);
      if (patch) {
        tx = patch.x;
        tz = patch.z;
      } else {
        const b = districts[di].bounds;
        tx = (b.minX + b.maxX) / 2;
        tz = (b.minZ + b.maxZ) / 2;
      }
    }
    const dist = costFn ? costFn(tx, tz) : Math.hypot(tx - probe.x, tz - probe.z);
    if (
      bestDistrictIdx < 0 ||
      dist < bestDistrictDist - 1e-6 ||
      (Math.abs(dist - bestDistrictDist) <= 1e-6 && di < bestDistrictIdx)
    ) {
      bestDistrictIdx = di;
      bestDistrictX = tx;
      bestDistrictZ = tz;
      bestDistrictDist = dist;
    }
  }

  if (bestDistrictIdx < 0) return null;
  return writeTarget(out, 'district', bestDistrictX, bestDistrictZ, probe, cabHeading, false, bestDistrictIdx, undefined, undefined);
}
