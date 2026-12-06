import { describe, expect, it } from 'vitest';
import { CELL_SIZE, CLEAN_THRESHOLD } from '../src/config/gameConfig';
import {
  MOUND_CAP,
  MOUND_MIN_DENSITY,
  MOUND_RADIUS_M,
  moundPops,
  moundSitePoint,
  PlaqueMounds,
  selectMounds,
  type MoundGrid,
} from '../src/quest/stage/mounds';

// Quest slice Q3b: low plaque mounds in the cab (src/quest/stage/mounds.ts). Placement: dirty cells
// only, within 12 m of the eye, nearest first under the cap; a shown mound pops once when its cell is
// scrubbed clean, and goes quietly when it leaves the radius or is pushed out at the cap.

/** A 60 x 40 unit grid, every cell paintable, at one density. */
function grid(density: number, w = 240, h = 160): MoundGrid & { density: Float32Array; rgbaBuffer: Uint8Array } {
  const d = new Float32Array(w * h).fill(density);
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) rgba[i * 4 + 3] = 255;
  return { gridW: w, gridH: h, density: d, rgbaBuffer: rgba };
}

const cellAt = (g: MoundGrid, x: number, z: number) => Math.floor(z / CELL_SIZE) * g.gridW + Math.floor(x / CELL_SIZE);
const flat = () => 0.5;

describe('mound placement', () => {
  const eye = { x: 30, z: 20 };

  it('shows nothing on clean or lightly filmed enamel, and nothing off the paintable surface', () => {
    expect(selectMounds(grid(0), eye, 12, new Set())).toHaveLength(0);
    expect(selectMounds(grid(MOUND_MIN_DENSITY - 0.01), eye, 12, new Set())).toHaveLength(0);
    const g = grid(0.9);
    g.rgbaBuffer.fill(0);
    expect(selectMounds(g, eye, 12, new Set())).toHaveLength(0);
  });

  it('places mounds on dirty cells within the radius only, each on its own cell', () => {
    const g = grid(0.8);
    const sites = selectMounds(g, eye, 6, new Set(), 10_000);
    expect(sites.length).toBeGreaterThan(80);
    for (const s of sites) {
      expect(Math.hypot(s.x - eye.x, s.z - eye.z)).toBeLessThanOrEqual(6);
      expect(s.cell).toBe(cellAt(g, s.x, s.z));
      expect(s.density).toBeCloseTo(0.8);
    }
    expect(new Set(sites.map((s) => s.cell)).size).toBe(sites.length);
    // Roughly one a square metre (the lattice is a metre apart).
    expect(sites.length).toBeGreaterThan(Math.PI * 36 * 0.8);
    expect(sites.length).toBeLessThan(Math.PI * 36 * 1.2);
  });

  it('keeps the nearest under the cap', () => {
    const g = grid(0.8);
    const all = selectMounds(g, eye, 12, new Set(), 10_000);
    expect(all.length).toBeGreaterThan(MOUND_CAP);
    const capped = selectMounds(g, eye, 12, new Set());
    expect(capped).toHaveLength(MOUND_CAP);
    const far = Math.max(...capped.map((s) => Math.hypot(s.x - eye.x, s.z - eye.z)));
    const dropped = all.filter((s) => !capped.some((c) => c.cell === s.cell));
    for (const s of dropped) expect(Math.hypot(s.x - eye.x, s.z - eye.z)).toBeGreaterThanOrEqual(far - 1e-9);
  });

  it('keeps a shown mound while its cell is still dirty (hysteresis), and drops it once clean', () => {
    const g = grid(0.8);
    const site = moundSitePoint(30, 20);
    const cell = cellAt(g, site.x, site.z);
    g.density[cell] = 0.2;
    expect(selectMounds(g, eye, 12, new Set(), 10_000).some((s) => s.cell === cell)).toBe(false);
    expect(selectMounds(g, eye, 12, new Set([cell]), 10_000).some((s) => s.cell === cell)).toBe(true);
    g.density[cell] = CLEAN_THRESHOLD - 0.01;
    expect(selectMounds(g, eye, 12, new Set([cell]), 10_000).some((s) => s.cell === cell)).toBe(false);
  });
});

describe('mound pops', () => {
  it('pops a shown mound once when its cell is scrubbed clean, at that cell', () => {
    const g = grid(0.8);
    const m = new PlaqueMounds();
    const eye = { x: 30, z: 20 };
    const frame = { grid: g, eye, metresPerUnit: 1, terrainY: flat, inCab: true };
    expect(m.update(frame)).toEqual([]);
    const shown = m.drawn;
    expect(shown.length).toBe(m.mesh.count);
    expect(m.mesh.count).toBeGreaterThan(0);
    expect(m.mesh.count).toBeLessThanOrEqual(MOUND_CAP);
    const target = shown[0];
    g.density[target.cell] = 0.05;
    const pops = m.update(frame);
    expect(pops).toEqual([{ cell: target.cell, x: target.x, z: target.z }]);
    expect(m.drawn.some((s) => s.cell === target.cell)).toBe(false);
    // Clean stays clean: no second pop.
    expect(m.update(frame)).toEqual([]);
  });

  it('does not pop a mound that leaves the radius, or one pushed out at the cap', () => {
    const g = grid(0.8);
    const m = new PlaqueMounds();
    const frame = { grid: g, eye: { x: 20, z: 20 }, metresPerUnit: 1, terrainY: flat, inCab: true };
    m.update(frame);
    const before = new Set(m.drawn.map((s) => s.cell));
    // Drive 30 m east: everything shown before is out of the radius, and then cleaned.
    const moved = { ...frame, eye: { x: 50, z: 20 } };
    for (const c of before) g.density[c] = 0;
    expect(moundPops(g, new Map(m.drawn.map((s) => [s.cell, s])), moved.eye, MOUND_RADIUS_M)).toHaveLength(0);
    expect(m.update(moved)).toEqual([]);

    // At the cap: nearer dirt pushes far mounds out; they go without a pop.
    const g2 = grid(0);
    const m2 = new PlaqueMounds();
    const eye = { x: 30, z: 20 };
    // Dirty only the outer ring first (8-12 m): under the cap, all shown.
    for (let i = 0; i < g2.density.length; i++) {
      const x = ((i % g2.gridW) + 0.5) * CELL_SIZE;
      const z = (Math.floor(i / g2.gridW) + 0.5) * CELL_SIZE;
      const r = Math.hypot(x - eye.x, z - eye.z);
      if (r > 8 && r < 12) g2.density[i] = 0.8;
    }
    const f2 = { grid: g2, eye, metresPerUnit: 1, terrainY: flat, inCab: true };
    m2.update(f2);
    const outer = m2.mesh.count;
    expect(outer).toBeGreaterThan(100);
    // Now the inner disc gets dirty too: the nearest win, the cap holds, and nothing pops.
    for (let i = 0; i < g2.density.length; i++) {
      const x = ((i % g2.gridW) + 0.5) * CELL_SIZE;
      const z = (Math.floor(i / g2.gridW) + 0.5) * CELL_SIZE;
      if (Math.hypot(x - eye.x, z - eye.z) <= 8) g2.density[i] = 0.8;
    }
    expect(m2.update(f2)).toEqual([]);
    expect(m2.mesh.count).toBe(MOUND_CAP);
    expect(m2.maxCount).toBe(MOUND_CAP);
  });

  it('hides at the table and tracks nothing there', () => {
    const g = grid(0.8);
    const m = new PlaqueMounds();
    m.update({ grid: g, eye: { x: 30, z: 20 }, metresPerUnit: 1, terrainY: flat, inCab: true });
    expect(m.mesh.visible).toBe(true);
    const shown = m.drawn;
    for (const s of shown) g.density[s.cell] = 0;
    expect(m.update({ grid: g, eye: { x: 30, z: 20 }, metresPerUnit: 1, terrainY: flat, inCab: false })).toEqual([]);
    expect(m.mesh.visible).toBe(false);
    expect(m.drawn).toHaveLength(0);
  });

  it('stands on the terrain and keeps its bounds true to the instances drawn', () => {
    const g = grid(0.8);
    const m = new PlaqueMounds();
    m.update({ grid: g, eye: { x: 30, z: 20 }, metresPerUnit: 1, terrainY: (x) => x * 0.1, inCab: true });
    const sphere = m.mesh.boundingSphere!;
    expect(sphere).toBeTruthy();
    expect(Math.hypot(sphere.center.x - 30, sphere.center.z - 20)).toBeLessThan(2);
    expect(sphere.radius).toBeGreaterThan(8); // the cap reaches about 9 m on solid film
    m.update({ grid: g, eye: { x: 10, z: 20 }, metresPerUnit: 1, terrainY: (x) => x * 0.1, inCab: true });
    expect(Math.hypot(m.mesh.boundingSphere!.center.x - 10, m.mesh.boundingSphere!.center.z - 20)).toBeLessThan(2);
    expect(m.mesh.frustumCulled).toBe(true);
  });
});
