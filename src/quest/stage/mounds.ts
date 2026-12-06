// Low plaque mounds for the cab (docs/quest-cockpit.md §1, "Street detail"): small heaps of film on
// dirty cells near the eye, so plaque under the nose has bulk as well as colour. One InstancedMesh, one
// draw, capped at MOUND_CAP, on the nearest dirty mound sites within MOUND_RADIUS_M of the eye. They sit
// on the terrain through the sim's own sampler, shrink as their cell is brushed, and when a shown
// mound's cell is scrubbed clean it pops (a burst through bursts.ts) and goes. Hidden at the table.
//
// Mound sites lie on a jittered lattice one metre apart (MOUND_SPACING_CELLS cells), each tied to the
// grid cell under it; a site is identified by that cell's index. A burst belongs to one dirty-to-clean
// transition of a displayed site: a mound that leaves because the eye moved away, or because nearer
// dirt pushed it past the cap, goes quietly.

import * as THREE from 'three';
import { CELL_SIZE, CLEAN_THRESHOLD } from '../../config/gameConfig';

/** At most this many mounds are drawn. */
export const MOUND_CAP = 256;
/** Only within this far of the eye (metres). */
export const MOUND_RADIUS_M = 12;
/** Mound sites are this many grid cells apart (4 cells: one metre). */
export const MOUND_SPACING_CELLS = 4;
/** A site starts to show a mound at this plaque density... */
export const MOUND_MIN_DENSITY = 0.4;
/** ...and a shown mound stays (shrinking) until its cell is clean (the sim's clean threshold). */
export const MOUND_CLEAN_DENSITY = CLEAN_THRESHOLD;

/** The plaque grid as the mounds read it (a WorldSession's grid satisfies it). */
export interface MoundGrid {
  readonly gridW: number;
  readonly gridH: number;
  readonly density: ArrayLike<number>;
  /** Encoded RGBA of each cell; alpha 0 marks a cell that is not part of the paintable surface. */
  readonly rgbaBuffer: ArrayLike<number>;
}

export interface MoundSite {
  /** The grid cell under the site (its id). */
  cell: number;
  x: number;
  z: number;
  density: number;
}

/** A small, stable hash in [0, 1) for a lattice point. */
function hash01(a: number, b: number, salt: number): number {
  let h = Math.imul(a * 374761393 + b * 668265263 + salt * 2246822519, 1274126177) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The world point of the lattice site (i, j): its block's middle, jittered up to ±0.35 m. */
export function moundSitePoint(i: number, j: number): { x: number; z: number } {
  const block = MOUND_SPACING_CELLS * CELL_SIZE;
  return { x: (i + 0.5) * block + (hash01(i, j, 1) - 0.5) * 0.7, z: (j + 0.5) * block + (hash01(i, j, 2) - 0.5) * 0.7 };
}

/**
 * The mounds to draw for an eye at (x, z) (cartridge units): dirty sites within the radius, nearest
 * first, at most `cap`. `shown` holds the cells drawn last time: those stay until their cell is clean
 * (hysteresis), new ones need MOUND_MIN_DENSITY. `out` is filled and returned (no allocation per frame
 * beyond it).
 */
export function selectMounds(
  grid: MoundGrid,
  eye: { x: number; z: number },
  radius: number,
  shown: ReadonlySet<number>,
  cap = MOUND_CAP,
  out: MoundSite[] = [],
): MoundSite[] {
  out.length = 0;
  const block = MOUND_SPACING_CELLS * CELL_SIZE;
  const blocksW = Math.ceil(grid.gridW / MOUND_SPACING_CELLS);
  const blocksH = Math.ceil(grid.gridH / MOUND_SPACING_CELLS);
  const i0 = Math.max(0, Math.floor((eye.x - radius) / block) - 1);
  const i1 = Math.min(blocksW - 1, Math.floor((eye.x + radius) / block) + 1);
  const j0 = Math.max(0, Math.floor((eye.z - radius) / block) - 1);
  const j1 = Math.min(blocksH - 1, Math.floor((eye.z + radius) / block) + 1);
  const r2 = radius * radius;
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const p = moundSitePoint(i, j);
      const dx = p.x - eye.x;
      const dz = p.z - eye.z;
      if (dx * dx + dz * dz > r2) continue;
      const gx = Math.floor(p.x / CELL_SIZE);
      const gz = Math.floor(p.z / CELL_SIZE);
      if (gx < 0 || gz < 0 || gx >= grid.gridW || gz >= grid.gridH) continue;
      const cell = gz * grid.gridW + gx;
      if (grid.rgbaBuffer[cell * 4 + 3] === 0) continue;
      const d = grid.density[cell];
      if (d < (shown.has(cell) ? MOUND_CLEAN_DENSITY : MOUND_MIN_DENSITY)) continue;
      out.push({ cell, x: p.x, z: p.z, density: d });
    }
  }
  if (out.length > cap) {
    out.sort((a, b) => (a.x - eye.x) ** 2 + (a.z - eye.z) ** 2 - ((b.x - eye.x) ** 2 + (b.z - eye.z) ** 2));
    out.length = cap;
  }
  return out;
}

/**
 * The cells that pop this frame: shown last time, still within the radius, and now clean. Leaving the
 * radius or being evicted at the cap is not a pop.
 */
export function moundPops(
  grid: MoundGrid,
  shownBefore: ReadonlyMap<number, { x: number; z: number }>,
  eye: { x: number; z: number },
  radius: number,
): { cell: number; x: number; z: number }[] {
  const pops: { cell: number; x: number; z: number }[] = [];
  const r2 = radius * radius;
  for (const [cell, p] of shownBefore) {
    if ((p.x - eye.x) ** 2 + (p.z - eye.z) ** 2 > r2) continue;
    if (grid.density[cell] < MOUND_CLEAN_DENSITY) pops.push({ cell, x: p.x, z: p.z });
  }
  return pops;
}

/** A mound's footprint radius and height (metres) for a cell's density. */
export function moundSize(density: number): { radius: number; height: number } {
  const t = Math.max(0, Math.min(1, density));
  return { radius: 0.12 + 0.16 * t, height: 0.05 + 0.12 * t };
}

export interface MoundFrame {
  grid: MoundGrid;
  /** The eye, cartridge units. */
  eye: { x: number; z: number };
  metresPerUnit: number;
  /** The terrain height under a point (the sim's own sampler). */
  terrainY(x: number, z: number): number;
  /** False at the table: nothing drawn, nothing tracked. */
  inCab: boolean;
}

export class PlaqueMounds {
  readonly mesh: THREE.InstancedMesh;
  private readonly material: THREE.MeshLambertMaterial;
  /** The cells drawn now, with where their mound stands. */
  private shown = new Map<number, { x: number; z: number }>();
  private readonly shownCells = new Set<number>();
  private readonly sites: MoundSite[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly film = new THREE.Color();
  private readonly mature = new THREE.Color();
  /** The most mounds ever drawn at once (for the test hook). */
  maxCount = 0;

  constructor() {
    // A low dome, its rim on the enamel; scaled per mound.
    const geo = new THREE.SphereGeometry(1, 14, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    // A little of their own colour as glow, so they read as the same lit film as the enamel round them
    // (which has its own lighting) rather than as dark holes in it.
    this.material = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.32 });
    // The glow takes each mound's own colour (built-in emissive ignores instance colours).
    this.material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= diffuseColor.rgb;');
    };
    this.material.customProgramCacheKey = () => 'quest-mound-glow';
    this.mesh = new THREE.InstancedMesh(geo, this.material, MOUND_CAP);
    this.mesh.name = 'quest-plaque-mounds';
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.color.setHex(0xffffff));
    // The bounding sphere is recomputed whenever the instances change (update()), so culling is right
    // without anything else refreshing it.
    this.mesh.frustumCulled = true;
  }

  /** The film's colours (the city's palette): thin pellicle to mature biofilm. */
  setPalette(pellicleHex: number, biofilmHex: number): void {
    this.film.setHex(pellicleHex);
    this.mature.setHex(biofilmHex);
  }

  /** Forgets every shown mound without a pop (a new city or run). */
  reset(): void {
    this.shown.clear();
    this.shownCells.clear();
    this.mesh.count = 0;
  }

  /** The mounds now drawn (cell and position, cartridge units). */
  get drawn(): { cell: number; x: number; z: number }[] {
    return [...this.shown].map(([cell, p]) => ({ cell, x: p.x, z: p.z }));
  }

  /** One frame: the pops (cells scrubbed clean while shown) are returned for the caller to burst. */
  update(f: MoundFrame): { cell: number; x: number; z: number }[] {
    if (!f.inCab) {
      this.mesh.visible = false;
      if (this.shown.size > 0) this.reset();
      return [];
    }
    const radius = MOUND_RADIUS_M / f.metresPerUnit;
    const pops = moundPops(f.grid, this.shown, f.eye, radius);
    const sites = selectMounds(f.grid, f.eye, radius, this.shownCells, MOUND_CAP, this.sites);
    const next = new Map<number, { x: number; z: number }>();
    this.shownCells.clear();
    const scale = 1 / f.metresPerUnit;
    for (let i = 0; i < sites.length; i++) {
      const s = sites[i];
      const size = moundSize(s.density);
      this.dummy.position.set(s.x, f.terrainY(s.x, s.z) - 0.01, s.z);
      this.dummy.rotation.set(0, (s.cell % 7) * 0.9, 0);
      this.dummy.scale.set(size.radius * scale * (1 + (s.cell % 3) * 0.12), size.height * scale, size.radius * scale);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      const t = Math.max(0, Math.min(1, (s.density - 0.3) / 0.6));
      this.mesh.setColorAt(i, this.color.copy(this.film).lerp(this.mature, 0.15 + 0.35 * t).multiplyScalar(0.95 + (s.cell % 5) * 0.03));
      next.set(s.cell, { x: s.x, z: s.z });
      this.shownCells.add(s.cell);
    }
    this.shown = next;
    this.mesh.count = sites.length;
    this.maxCount = Math.max(this.maxCount, sites.length);
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.visible = sites.length > 0;
    // Keep the bounds true to the instances drawn now (they change as the eye moves and cells clear).
    if (sites.length > 0) this.mesh.computeBoundingSphere();
    return pops;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh.dispose();
    this.mesh.removeFromParent();
  }
}
