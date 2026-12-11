// G4.3 (Astra idea 2): Directional colony ring sectors.
// Caches paintable cell indices inside the shared SITE_RESTORE_RADIUS per colony and per world-aligned
// quadrant sector (0 = East +X, 1 = South +Z, 2 = West -X, 3 = North -Z) once at city mount, then
// reads each open site's cached cells once at 4 Hz. Keyed by site index so instance compaction when
// another colony restores between ticks always preserves each survivor's own four values.

import { CELL_SIZE, CLEAN_THRESHOLD, SITE_RESTORE_RADIUS } from '../config/gameConfig';
import { CellFlag, type CommensalSiteEntity } from '../engine/types';

/** Sector sampling cadence: 4 Hz (every 0.25 s). */
export const SECTOR_SAMPLE_INTERVAL_SEC = 0.25;

/** Minimal grid slice needed to cache and sample paintable plaque cells. */
export interface SectorSampleGrid {
  readonly gridW: number;
  readonly gridH: number;
  readonly density: ArrayLike<number>;
  readonly flags: ArrayLike<number>;
}

/** Four world-aligned sector dirty ratios [East (+X), South (+Z), West (-X), North (-Z)], each in [0, 1]. */
export type SectorTuple = [number, number, number, number];

/**
 * Maps a horizontal offset (dx, dz) from a colony's centre to its world-aligned quadrant sector:
 *   0 = East (+X, |dx| >= |dz| && dx >= 0)
 *   1 = South (+Z, |dz| > |dx| && dz >= 0)
 *   2 = West (-X, |dx| >= |dz| && dx < 0)
 *   3 = North (-Z, |dz| > |dx| && dz < 0)
 * Matches the GLSL quadrant split in closeUp.ts RING_FRAG.
 */
export function sectorOfDelta(dx: number, dz: number): 0 | 1 | 2 | 3 {
  if (Math.abs(dx) >= Math.abs(dz)) return dx >= 0 ? 0 : 2;
  return dz >= 0 ? 1 : 3;
}

interface CachedSiteCells {
  readonly siteId: string;
  readonly bySector: readonly [Int32Array, Int32Array, Int32Array, Int32Array];
  readonly totalCells: number;
}

const CLEAN_ZERO: readonly [number, number, number, number] = [0, 0, 0, 0];

/**
 * Mount-time cached, 4 Hz sampled directional dirt levels per colony site.
 * Uses the exact same cell-centre circle, paintability flag, and CLEAN_THRESHOLD as
 * `OralSurfaceGrid.getAreaCleanRatio` (OralSurfaceGrid.ts:648-675). An empty sector counts as clean (0).
 */
export class ColonySectorSampler {
  private cached: CachedSiteCells[] = [];
  private sectors: SectorTuple[] = [];
  private lastSampleSec = -Infinity;
  private lastTickCells = 0;
  private maxTickCells = 0;

  /** Cells visited on the most recent 4 Hz tick. */
  get cellsVisitedLastTick(): number {
    return this.lastTickCells;
  }

  /** Peak cells visited in a single tick across the mounted city (for telemetry/report). */
  get maxCellsPerTick(): number {
    return this.maxTickCells;
  }

  /** Total cached paintable cells across all mounted colony circles. */
  get totalCachedCells(): number {
    let sum = 0;
    for (let i = 0; i < this.cached.length; i++) sum += this.cached[i].totalCells;
    return sum;
  }

  /**
   * Builds per-site, per-sector paintable cell caches once at city mount and takes an initial sample
   * so rings render accurate sectors on frame 0.
   */
  mount(grid: SectorSampleGrid, sites: readonly Pick<CommensalSiteEntity, 'id' | 'pos' | 'restored'>[]): void {
    const r = SITE_RESTORE_RADIUS;
    const rSq = r * r;
    this.cached = [];
    this.sectors = [];
    this.lastSampleSec = -Infinity;
    this.lastTickCells = 0;
    this.maxTickCells = 0;

    for (let si = 0; si < sites.length; si++) {
      const site = sites[si];
      const cx = site.pos.x;
      const cz = site.pos.z;
      const minGx = Math.max(0, Math.floor((cx - r) / CELL_SIZE));
      const maxGx = Math.min(grid.gridW - 1, Math.ceil((cx + r) / CELL_SIZE));
      const minGz = Math.max(0, Math.floor((cz - r) / CELL_SIZE));
      const maxGz = Math.min(grid.gridH - 1, Math.ceil((cz + r) / CELL_SIZE));

      const buckets: [number[], number[], number[], number[]] = [[], [], [], []];
      let totalCells = 0;

      for (let gz = minGz; gz <= maxGz; gz++) {
        if (gz < 0 || gz >= grid.gridH) continue;
        const wz = (gz + 0.5) * CELL_SIZE;
        const dz = wz - cz;
        for (let gx = minGx; gx <= maxGx; gx++) {
          if (gx < 0 || gx >= grid.gridW) continue;
          const wx = (gx + 0.5) * CELL_SIZE;
          const dx = wx - cx;
          if (dx * dx + dz * dz > rSq) continue;
          const idx = gz * grid.gridW + gx;
          if ((grid.flags[idx] & CellFlag.PAINTABLE) === 0) continue;
          buckets[sectorOfDelta(dx, dz)].push(idx);
          totalCells++;
        }
      }

      this.cached.push({
        siteId: site.id,
        bySector: [
          Int32Array.from(buckets[0]),
          Int32Array.from(buckets[1]),
          Int32Array.from(buckets[2]),
          Int32Array.from(buckets[3]),
        ],
        totalCells,
      });
      this.sectors.push([0, 0, 0, 0]);
    }

    this.sample(grid, sites, 0, true);
  }

  /**
   * Samples all currently open (unrestored) colonies at most once per SECTOR_SAMPLE_INTERVAL_SEC
   * (4 Hz), or immediately when `force` is true. Returns true if a sample ran this call.
   */
  sample(
    grid: SectorSampleGrid,
    sites: readonly Pick<CommensalSiteEntity, 'restored'>[],
    nowSec: number,
    force = false,
  ): boolean {
    if (!force && nowSec - this.lastSampleSec < SECTOR_SAMPLE_INTERVAL_SEC - 1e-6 && nowSec >= this.lastSampleSec) {
      return false;
    }
    this.lastSampleSec = nowSec;
    const cleanThresh = Math.fround(CLEAN_THRESHOLD);
    let visited = 0;

    for (let si = 0; si < this.cached.length && si < sites.length; si++) {
      const out = this.sectors[si];
      if (sites[si].restored) {
        out[0] = 0;
        out[1] = 0;
        out[2] = 0;
        out[3] = 0;
        continue;
      }
      const c = this.cached[si];
      for (let q = 0; q < 4; q++) {
        const list = c.bySector[q];
        const n = list.length;
        if (n === 0) {
          // Empty sector (no paintable cells inside the circle) counts as clean.
          out[q] = 0;
          continue;
        }
        let dirty = 0;
        for (let k = 0; k < n; k++) {
          if (grid.density[list[k]] > cleanThresh) dirty++;
        }
        visited += n;
        out[q] = dirty / n;
      }
    }

    this.lastTickCells = visited;
    if (visited > this.maxTickCells) this.maxTickCells = visited;
    return true;
  }

  /** Returns the latest cached four sector dirt values [E, S, W, N] for `siteIndex`. */
  sectorsForSite(siteIndex: number): readonly [number, number, number, number] {
    return this.sectors[siteIndex] ?? CLEAN_ZERO;
  }
}
