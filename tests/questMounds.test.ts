import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CELL_SIZE, CLEAN_THRESHOLD } from '../src/config/gameConfig';
import {
  MOUND_BEHIND_M,
  MOUND_CAP,
  MOUND_FADE_IN_M,
  MOUND_MIN_DENSITY,
  MOUND_NEAR_SCALE,
  MOUND_RADIUS_M,
  MOUND_COLLAR,
  MOUND_HEIGHT,
  MOUND_SQUASH,
  moundLook,
  moundShape,
  moundPops,
  moundSize,
  moundSitePoint,
  PlaqueMounds,
  selectMounds,
  type MoundGrid,
  type MoundSite,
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

const sizeOut = () => ({ radius: 0, height: 0 });
const lookOut = () => ({ fade: 0, scale: 0 });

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

  it('draws the street the head can see, and of what is behind it only the nearest', () => {
    const g = grid(0.8);
    const all = selectMounds(g, eye, 12, new Set(), 10_000);
    for (const [x, z] of [[1, 0], [0, -1], [-0.6, 0.8]]) {
      const drawn = new Set(selectMounds(g, eye, 12, new Set(), 10_000, [], [], { x, z }, MOUND_BEHIND_M).map((s) => s.cell));
      for (const s of all) {
        const d = Math.hypot(s.x - eye.x, s.z - eye.z);
        const offHead = Math.acos(((s.x - eye.x) * x + (s.z - eye.z) * z) / d);
        // 80 degrees off the head: past the view's corners (72 degrees at most from 3 m on).
        if (offHead < 1.4 || d < MOUND_BEHIND_M) expect(drawn.has(s.cell)).toBe(true);
      }
      expect(drawn.size).toBeLessThan(all.length * 0.6);
    }
  });

  it('reaches farther ahead on solid film than 256 mounds all round did, for 11,000 fewer triangles in both eyes', () => {
    const g = grid(0.8);
    const reach = (sites: { x: number; z: number }[]) => Math.max(...sites.map((s) => Math.hypot(s.x - eye.x, s.z - eye.z)));
    const m = new PlaqueMounds();
    m.update({ grid: g, eye, look: { x: 1, z: 0 }, metresPerUnit: 1, terrainY: flat, inCab: true });
    expect(reach(m.drawn)).toBeGreaterThan(reach(selectMounds(g, eye, 12, new Set(), 256)) + 1);
    const triangles = m.mesh.geometry.index!.count / 3;
    expect(2 * MOUND_CAP * triangles).toBeLessThanOrEqual(2 * 256 * 60 - 11_000);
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

  it('a half-scrubbed mound is there again after the head turned away or the cab drove past it, and still pops', () => {
    const g = grid(0.8);
    const m = new PlaqueMounds();
    const eye = { x: 30, z: 20 };
    const ahead = { grid: g, eye, look: { x: 1, z: 0 }, metresPerUnit: 1, terrainY: flat, inCab: true };
    m.update(ahead);
    // Mounds 4 to 8 m ahead, brushed but not clean: under what a new mound needs.
    const half = m.drawn.filter((s) => s.x - eye.x > 4 && s.x - eye.x < 8 && Math.abs(s.z - eye.z) < 3);
    expect(half.length).toBeGreaterThan(10);
    for (const s of half) g.density[s.cell] = 0.2;
    const shows = () => half.filter((s) => m.drawn.some((d) => d.cell === s.cell)).length;
    m.update(ahead);
    expect(shows()).toBe(half.length);
    for (const away of [{ ...ahead, look: { x: -1, z: 0 } }, { ...ahead, eye: { x: 41.5, z: 20 } }]) {
      for (let i = 0; i < 3; i++) expect(m.update(away)).toEqual([]);
      // Not drawn while behind, and there again.
      expect(shows()).toBe(0);
      expect(m.update(ahead)).toEqual([]);
      expect(shows()).toBe(half.length);
    }
    for (const s of half) g.density[s.cell] = 0.05;
    expect(m.update(ahead)).toHaveLength(half.length);
    expect(shows()).toBe(0);
    // Cleaned while out of sight: gone without a pop, and not back.
    const other = m.drawn.find((s) => s.x - eye.x > 5)!;
    m.update({ ...ahead, look: { x: -1, z: 0 } });
    g.density[other.cell] = 0.05;
    expect(m.update({ ...ahead, look: { x: -1, z: 0 } })).toEqual([]);
    g.density[other.cell] = 0.2;
    expect(m.update({ ...ahead, look: { x: -1, z: 0 } })).toEqual([]);
    m.update(ahead);
    expect(m.drawn.some((s) => s.cell === other.cell)).toBe(false);
    m.dispose();
  });

  it('a half-scrubbed mound is there again after the cab went far away or the table was visited, until it is clean or the city changes', () => {
    const g = grid(0.8);
    const m = new PlaqueMounds();
    const near = { grid: g, eye: { x: 20, z: 20 }, metresPerUnit: 1, terrainY: flat, inCab: true };
    m.update(near);
    const half = m.drawn.filter((s) => Math.hypot(s.x - 20, s.z - 20) > 3 && Math.hypot(s.x - 20, s.z - 20) < 7);
    expect(half.length).toBeGreaterThan(10);
    for (const s of half) g.density[s.cell] = 0.2;
    const shows = () => half.filter((s) => m.drawn.some((d) => d.cell === s.cell)).length;
    for (const away of [{ ...near, eye: { x: 50, z: 20 } }, { ...near, inCab: false }]) {
      for (let i = 0; i < 3; i++) expect(m.update(away)).toEqual([]);
      expect(shows()).toBe(0);
      expect(m.update(near)).toEqual([]);
      expect(shows()).toBe(half.length);
      expect(m.mesh.count).toBeLessThanOrEqual(MOUND_CAP);
    }
    // Cleaned while at the table: no pop on the way back, and the cell starts afresh if it gets dirty again.
    const gone = half[0];
    m.update({ ...near, inCab: false });
    g.density[gone.cell] = 0.05;
    expect(m.update(near)).toEqual([]);
    g.density[gone.cell] = 0.2;
    m.update(near);
    expect(shows()).toBe(half.length - 1);
    // A new city or run forgets them all.
    m.reset();
    m.update(near);
    expect(shows()).toBe(0);
    m.dispose();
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
    // Dirty only the outer ring first (10-12 m): under the cap, all shown.
    for (let i = 0; i < g2.density.length; i++) {
      const x = ((i % g2.gridW) + 0.5) * CELL_SIZE;
      const z = (Math.floor(i / g2.gridW) + 0.5) * CELL_SIZE;
      const r = Math.hypot(x - eye.x, z - eye.z);
      if (r > 10 && r < 12) g2.density[i] = 0.8;
    }
    const f2 = { grid: g2, eye, metresPerUnit: 1, terrainY: flat, inCab: true };
    m2.update(f2);
    const outer = m2.mesh.count;
    expect(outer).toBeGreaterThan(100);
    expect(outer).toBeLessThan(MOUND_CAP);
    // Now the inner disc gets dirty too: the nearest win, the cap holds, and nothing pops.
    for (let i = 0; i < g2.density.length; i++) {
      const x = ((i % g2.gridW) + 0.5) * CELL_SIZE;
      const z = (Math.floor(i / g2.gridW) + 0.5) * CELL_SIZE;
      if (Math.hypot(x - eye.x, z - eye.z) <= 10) g2.density[i] = 0.8;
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

  it('lies on the slope: its foot touches the street all round, on any side of a hill', () => {
    const g = grid(0.8);
    const m = new PlaqueMounds();
    const hill = (x: number, z: number) => 1.6 * Math.exp(-((x - 30) ** 2 + (z - 20) ** 2) / 14);
    m.update({ grid: g, eye: { x: 30, z: 20 }, metresPerUnit: 1, terrainY: hill, inCab: true });
    const at = m.mesh.geometry.getAttribute('position');
    const foot = Array.from({ length: at.count }, (_v, i) => new THREE.Vector3().fromBufferAttribute(at, i)).filter((p) => p.y < 1e-3 && Math.hypot(p.x, p.z) > 0.6);
    expect(foot.length).toBeGreaterThan(8);
    const mat = new THREE.Matrix4();
    const p = new THREE.Vector3();
    let steep = 0;
    for (let i = 0; i < m.mesh.count; i++) {
      m.mesh.getMatrixAt(i, mat);
      let low = Infinity;
      let high = -Infinity;
      for (const q of foot) {
        p.copy(q).applyMatrix4(mat);
        low = Math.min(low, p.y);
        high = Math.max(high, p.y);
        expect(p.y - hill(p.x, p.z)).toBeLessThan(0.02);
        expect(p.y - hill(p.x, p.z)).toBeGreaterThan(-0.05);
      }
      steep = Math.max(steep, high - low);
    }
    expect(steep).toBeGreaterThan(0.1); // some of them on a real slope
    m.dispose();
  });

  it('stands on the terrain and keeps its bounds true to the instances drawn', () => {
    const g = grid(0.8);
    const m = new PlaqueMounds();
    m.update({ grid: g, eye: { x: 30, z: 20 }, metresPerUnit: 1, terrainY: (x) => x * 0.1, inCab: true });
    const sphere = m.mesh.boundingSphere!;
    expect(sphere).toBeTruthy();
    expect(Math.hypot(sphere.center.x - 30, sphere.center.z - 20)).toBeLessThan(2);
    expect(sphere.radius).toBeGreaterThan(7); // the cap reaches about 7.8 m all round on solid film
    m.update({ grid: g, eye: { x: 10, z: 20 }, metresPerUnit: 1, terrainY: (x) => x * 0.1, inCab: true });
    expect(Math.hypot(m.mesh.boundingSphere!.center.x - 10, m.mesh.boundingSphere!.center.z - 20)).toBeLessThan(2);
    expect(m.mesh.frustumCulled).toBe(true);
  });
});

describe('mound frames allocate nothing new', () => {
  it('reuses its site objects and pop objects from frame to frame', () => {
    const g = grid(0.8);
    const pool: MoundSite[] = [];
    const out: MoundSite[] = [];
    const first = new Set(selectMounds(g, { x: 30, z: 20 }, MOUND_RADIUS_M, new Set(), MOUND_CAP, out, pool));
    const made = pool.length;
    const second = selectMounds(g, { x: 30.4, z: 20.2 }, MOUND_RADIUS_M, new Set(), MOUND_CAP, out, pool);
    expect(second).toBe(out);
    // The second frame took its sites from the pool (a few new ones at most for a site that came in).
    expect(pool.length).toBeLessThanOrEqual(made + 30);
    const pooled = new Set(pool);
    expect(second.every((s) => pooled.has(s))).toBe(true);
    expect(second.filter((s) => first.has(s)).length).toBeGreaterThan(0);
    const m = new PlaqueMounds();
    const f = { grid: g, eye: { x: 30, z: 20 }, metresPerUnit: 1, terrainY: flat, inCab: true };
    m.update(f);
    for (const s of m.drawn.slice(0, 3)) g.density[s.cell] = 0;
    const pops1 = m.update(f);
    expect(pops1).toHaveLength(3);
    const objs = [...pops1];
    for (const s of m.drawn.slice(0, 2)) g.density[s.cell] = 0;
    const pops2 = m.update(f);
    expect(pops2).toBe(pops1);
    expect(pops2).toHaveLength(2);
    expect(objs.slice(0, 2)).toEqual(expect.arrayContaining([pops2[0]]));
  });

  it('fills the size and look out-parameters in place, measures each mound once, and hands back one empty list at the table', () => {
    const size = { radius: 0, height: 0 };
    expect(moundSize(0.8, size)).toBe(size);
    expect(size.radius).toBeCloseTo(moundSize(0.8, sizeOut()).radius, 9);
    const look = { fade: 0, scale: 0 };
    expect(moundLook(3, 12, look)).toBe(look);
    expect(look.scale).toBeCloseTo(moundLook(3, 12, lookOut()).scale, 9);
    const g = grid(0.8);
    const m = new PlaqueMounds();
    const f = { grid: g, eye: { x: 30, z: 20 }, metresPerUnit: 1, terrainY: flat, inCab: true };
    m.update(f);
    const n = m.mesh.count;
    expect(n).toBeGreaterThan(100);
    // One distance per drawn mound, not two (the cap edge is worked out from squared distances).
    const realHypot = Math.hypot;
    let calls = 0;
    Math.hypot = (...a: number[]) => { calls++; return realHypot(...a); };
    try {
      m.update(f);
    } finally {
      Math.hypot = realHypot;
    }
    expect(calls).toBeLessThanOrEqual(m.mesh.count);
    expect(m.mesh.count).toBe(n);
    // The frame writes into its own two scratch objects: the same objects after every update, holding
    // the last drawn mound's size and look. The last drawn cell is changed (0.8 -> 0.35), so its size
    // differs from what the scratch held before: the allocating form (each mound measured into a new
    // object, `moundSize(d, { radius: 0, height: 0 })`) fails here, the scratch left at its zeros from
    // construction (G1 fix 2, tried on that form: "expected +0 to be 0.1419999992847").
    const scratch = m as unknown as { size: { radius: number; height: number }; lookNow: { fade: number; scale: number } };
    const sizeObj = scratch.size;
    const lookObj = scratch.lookNow;
    const lastCell = m.drawn[m.drawn.length - 1].cell;
    g.density[lastCell] = 0.35;
    m.update(f);
    expect(scratch.size).toBe(sizeObj);
    expect(scratch.lookNow).toBe(lookObj);
    // The drawn list keeps the frame's order: its last entry is the mound written last, the one changed.
    const drawn = m.drawn;
    const last = drawn[drawn.length - 1];
    expect(last.cell).toBe(lastCell);
    const want = moundSize(g.density[last.cell], sizeOut());
    expect(want.radius).not.toBeCloseTo(moundSize(0.8, sizeOut()).radius, 3);
    expect(sizeObj.radius).toBe(want.radius);
    expect(sizeObj.height).toBe(want.height);
    const far = Math.sqrt(Math.max(...drawn.map((d) => (d.x - 30) ** 2 + (d.z - 20) ** 2)));
    const edge = drawn.length >= MOUND_CAP ? Math.min(MOUND_RADIUS_M, far) : MOUND_RADIUS_M;
    const wantLook = moundLook(Math.hypot(last.x - 30, last.z - 20), edge, lookOut());
    expect(lookObj.fade).toBe(wantLook.fade);
    expect(lookObj.scale).toBe(wantLook.scale);
    const table = { ...f, inCab: false };
    const a = m.update(table);
    const b = m.update(table);
    expect(a).toHaveLength(0);
    expect(b).toBe(a);
  });
});

describe('mound look', () => {
  it('is a light lump: at most 60 triangles a mound (G1.0: 10 segments round, 4 profile points)', () => {
    const m = new PlaqueMounds();
    const geo = m.mesh.geometry;
    const tris = (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3;
    expect(tris).toBeLessThanOrEqual(60);
    expect(tris).toBeGreaterThanOrEqual(40);
    // Still a dome: its foot a full circle of radius 1 on the ground, its top at height 1 on the axis.
    geo.computeBoundingBox();
    expect(geo.boundingBox!.min.y).toBeCloseTo(0, 6);
    expect(geo.boundingBox!.max.y).toBeCloseTo(1, 6);
    expect(geo.boundingBox!.max.z).toBeCloseTo(1, 2);
  });

  it('is soft on top, never a cone: broad and rounded, looking straight up at its crown, every face outward', () => {
    const geo = new PlaqueMounds().mesh.geometry;
    const [p, n] = [geo.getAttribute('position'), geo.getAttribute('normal')];
    let crowns = 0;
    let shoulders = 0;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) > 0.999) {
        crowns++;
        expect(n.getY(i)).toBeCloseTo(1, 5);
      }
      // Four tenths of the way out it still stands three quarters of its height (a cone: six tenths; the old bell: under two thirds).
      if (p.getY(i) > 0.75 && p.getY(i) < 0.999 && Math.hypot(p.getX(i), p.getZ(i)) > 0.25) shoulders++;
    }
    expect(crowns).toBeGreaterThan(0);
    expect(shoulders).toBeGreaterThanOrEqual(10);
    const [a, b, c, f] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < geo.index!.count; i += 3) {
      const [x, y, z] = [0, 1, 2].map((k) => geo.index!.getX(i + k));
      a.fromBufferAttribute(p, x);
      b.fromBufferAttribute(p, y);
      c.fromBufferAttribute(p, z);
      f.crossVectors(b.sub(a), c.sub(a));
      expect(f.y).toBeGreaterThan(0);
    }
  });

  it('is a low lump: about two thirds as tall as wide, no taller than 16 cm, no wider than 44 cm', () => {
    for (const d of [0.4, 0.6, 0.8, 1]) {
      const { radius, height } = moundSize(d, sizeOut());
      expect(height / radius).toBeGreaterThan(0.5);
      expect(height / radius).toBeLessThan(0.8);
      expect(height).toBeLessThanOrEqual(0.16);
      expect(radius * 2).toBeLessThanOrEqual(0.44);
    }
  });

  it('fades in over the last 1.5 m before the outer edge, never popping, and sinks away by the eye', () => {
    expect(MOUND_FADE_IN_M).toBeGreaterThanOrEqual(1);
    expect(MOUND_FADE_IN_M).toBeLessThanOrEqual(2);
    expect(moundLook(12, 12, lookOut()).fade).toBe(0);
    expect(moundLook(12 - MOUND_FADE_IN_M, 12, lookOut()).fade).toBe(1);
    // Smooth: no step bigger than a few percent per 5 cm across the fade.
    let last = 0;
    for (let d = 12; d >= 10; d -= 0.05) {
      const f = moundLook(d, 12, lookOut()).fade;
      expect(f - last).toBeLessThan(0.06);
      expect(f).toBeGreaterThanOrEqual(last);
      last = f;
    }
    // Where the cap stops short of 12 m, the fade follows that edge.
    expect(moundLook(9, 9, lookOut()).fade).toBe(0);
    expect(moundLook(7.4, 9, lookOut()).fade).toBe(1);
    // By the eye (the street entities' near-fade distances) it sinks into the film, never dithered there.
    expect(moundLook(1.1, 12, lookOut()).scale).toBe(0);
    expect(moundLook(1.4, 12, lookOut()).scale).toBeGreaterThan(0);
    expect(moundLook(1.4, 12, lookOut()).scale).toBeLessThan(MOUND_NEAR_SCALE);
    expect(moundLook(1.1, 12, lookOut()).fade).toBe(1);
  });

  it('is drawn smaller near the nose, whole from 4.5 m', () => {
    expect(moundLook(1.6, 12, lookOut()).scale).toBeCloseTo(MOUND_NEAR_SCALE, 6);
    expect(moundLook(4.5, 12, lookOut()).scale).toBe(1);
    expect(moundLook(3, 12, lookOut()).scale).toBeGreaterThan(MOUND_NEAR_SCALE);
    expect(moundLook(3, 12, lookOut()).scale).toBeLessThan(1);
  });

  it('writes each mound’s density and fade, fading in toward the cap’s edge on solid film', () => {
    const g = grid(0.8);
    const m = new PlaqueMounds();
    m.update({ grid: g, eye: { x: 30, z: 20 }, metresPerUnit: 1, terrainY: flat, inCab: true });
    const look = m.mesh.geometry.getAttribute('aMound') as THREE.InstancedBufferAttribute;
    expect(look.count).toBe(MOUND_CAP);
    const fades = Array.from({ length: m.mesh.count }, (_v, i) => look.getY(i));
    for (let i = 0; i < m.mesh.count; i++) expect(look.getX(i)).toBeCloseTo(0.8, 6);
    // Solid film: the cap stops at about 9 m, and the farthest mounds kept are faded right out.
    expect(Math.min(...fades)).toBeLessThan(0.05);
    expect(fades.filter((f) => f === 1).length).toBeGreaterThan(100);
  });

  it('shares the mounted enamel’s palette, light and dye uniforms (the same objects)', () => {
    const m = new PlaqueMounds();
    const enamel: Record<string, THREE.IUniform> = { uPellicleColor: { value: new THREE.Color(1, 0, 0) }, uDiveLook: { value: 1 }, uDiscloseStrength: { value: 0.5 } };
    m.mount(enamel);
    const u = (m.mesh.material as THREE.ShaderMaterial).uniforms;
    expect(u.uPellicleColor).toBe(enamel.uPellicleColor);
    expect(u.uDiveLook).toBe(enamel.uDiveLook);
    expect(u.uDiscloseStrength).toBe(enamel.uDiscloseStrength);
    // Ones the enamel does not have keep the mound's own.
    expect(u.uBiofilmColor.value).toBeInstanceOf(THREE.Color);
  });
});

describe('G3.4 mound variety and the far sink', () => {
  it('gives each cell its own squash and height in range, the same every time', () => {
    const out = { squash: 0, height: 0 };
    const sq: number[] = [];
    const ht: number[] = [];
    for (let cell = 0; cell < 4000; cell += 7) {
      moundShape(cell, out);
      expect(out.squash).toBeGreaterThanOrEqual(MOUND_SQUASH[0]);
      expect(out.squash).toBeLessThanOrEqual(MOUND_SQUASH[1]);
      expect(out.height).toBeGreaterThanOrEqual(MOUND_HEIGHT[0]);
      expect(out.height).toBeLessThanOrEqual(MOUND_HEIGHT[1]);
      sq.push(out.squash);
      ht.push(out.height);
      expect(moundShape(cell, { squash: 0, height: 0 })).toEqual(out);
    }
    // Spread over the ranges, not bunched.
    expect(Math.max(...sq) - Math.min(...sq)).toBeGreaterThan((MOUND_SQUASH[1] - MOUND_SQUASH[0]) * 0.8);
    expect(Math.max(...ht) - Math.min(...ht)).toBeGreaterThan((MOUND_HEIGHT[1] - MOUND_HEIGHT[0]) * 0.8);
  });

  it('sinks the far mounds (radius and height times the fade) with no discard left in the shader, and darkens the foot', () => {
    const g = grid(0.8);
    const m = new PlaqueMounds();
    const eye = { x: 30, z: 20 };
    m.update({ grid: g, eye, metresPerUnit: 1, terrainY: flat, inCab: true });
    const look = m.mesh.geometry.getAttribute('aMound') as THREE.InstancedBufferAttribute;
    const mat = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const size = sizeOut();
    const shape = { squash: 0, height: 0 };
    const drawn = m.drawn;
    for (let i = 0; i < m.mesh.count; i++) {
      m.mesh.getMatrixAt(i, mat);
      mat.decompose(pos, q, scale);
      const fade = look.getY(i);
      const site = drawn.find((s) => Math.abs(s.x - pos.x) < 1e-3 && Math.abs(s.z - pos.z) < 1e-3)!;
      const d = Math.hypot(site.x - eye.x, site.z - eye.z);
      const k = moundLook(d, 12, lookOut()).scale;
      moundSize(0.8, size);
      moundShape(site.cell, shape);
      // Past the near scale's reach, the drawn size is the full size times the fade and the cell's shape.
      if (d > 4.5) {
        expect(k).toBe(1);
        expect(scale.y).toBeCloseTo(size.height * fade * shape.height, 5);
        expect(scale.z).toBeCloseTo(size.radius * fade, 5);
        expect(scale.x).toBeCloseTo(size.radius * fade * shape.squash, 5);
      }
    }
    // The farthest kept are sunk right down (the fade is about 0 at the cap's edge).
    const far = Array.from({ length: m.mesh.count }, (_v, i) => i).sort((a, b) => look.getY(a) - look.getY(b))[0];
    m.mesh.getMatrixAt(far, mat);
    mat.decompose(pos, q, scale);
    expect(scale.y).toBeLessThan(size.height * 0.05 * MOUND_HEIGHT[1]);
    const frag = (m.mesh.material as THREE.ShaderMaterial).fragmentShader;
    expect(frag).not.toMatch(/discard/);
    expect(frag).toContain(`mix(${MOUND_COLLAR.dark.toFixed(2)}, 1.0, smoothstep(0.0, ${MOUND_COLLAR.top.toFixed(2)}, vLumpY))`);
    expect(m.mesh.count).toBe(MOUND_CAP); // cap-limited edge

    // Ordinary edge (under the cap: sparse strip near the board's corner, so edgeM stays at MOUND_RADIUS_M = 12 m).
    const ord = grid(0);
    for (let x = 0; x < 16; x++) {
      for (let z = 0; z < 4; z++) {
        const gx = Math.floor(x / 0.25);
        const gz = Math.floor(z / 0.25);
        for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) ord.density[(gz + dy) * ord.gridW + (gx + dx)] = 0.8;
      }
    }
    const mOrd = new PlaqueMounds();
    mOrd.update({ grid: ord, eye: { x: 1, z: 1 }, metresPerUnit: 1, terrainY: flat, inCab: true });
    expect(mOrd.mesh.count).toBeGreaterThan(10);
    expect(mOrd.mesh.count).toBeLessThan(MOUND_CAP);
    const ordLook = mOrd.mesh.geometry.getAttribute('aMound') as THREE.InstancedBufferAttribute;
    let sawFade = false;
    for (let i = 0; i < mOrd.mesh.count; i++) {
      mOrd.mesh.getMatrixAt(i, mat);
      mat.decompose(pos, q, scale);
      const d = Math.hypot(pos.x - 1, pos.z - 1);
      const expected = moundLook(d, MOUND_RADIUS_M, lookOut());
      expect(ordLook.getY(i)).toBeCloseTo(expected.fade, 5);
      if (d > MOUND_RADIUS_M - 1.5 && d < MOUND_RADIUS_M - 0.1) {
        sawFade = true;
        expect(expected.fade).toBeGreaterThan(0);
        expect(expected.fade).toBeLessThan(1);
        expect(scale.z).toBeCloseTo(size.radius * expected.fade, 4);
      }
    }
    expect(sawFade).toBe(true);
    m.dispose();
    mOrd.dispose();
  });
});

describe('Sprint 16: stationary mound height cache and dirty-range uploads', () => {
  it('avoids repeated terrain calls, attribute uploads, and bounds rebuilds on 72 unchanged frames while keeping moving, biting, cleaning, and remounting exact', () => {
    const g = grid(0.8);
    const eye = { x: 30, z: 20 };
    let terrainCalls = 0;
    const terrainY = (x: number, z: number) => {
      terrainCalls++;
      return 0.5 + Math.sin(x * 0.2) * 0.15 + Math.cos(z * 0.2) * 0.1;
    };
    const m = new PlaqueMounds();
    const lookAttr = m.mesh.geometry.getAttribute('aMound') as THREE.InstancedBufferAttribute;
    let boundsCalls = 0;
    const origBounds = m.mesh.computeBoundingSphere.bind(m.mesh);
    m.mesh.computeBoundingSphere = () => {
      boundsCalls++;
      origBounds();
    };
    const frame = { grid: g, eye, metresPerUnit: 1, terrainY, inCab: true };
    // Frame 0 fills the cache (a full cap of mounds).
    m.update(frame);
    expect(m.mesh.count).toBe(MOUND_CAP);
    const initMat = new Float32Array(m.mesh.instanceMatrix.array);
    const initLook = new Float32Array(lookAttr.array);
    const matVer0 = m.mesh.instanceMatrix.version;
    const lookVer0 = lookAttr.version;
    const bounds0 = boundsCalls;
    terrainCalls = 0;

    // 72 stationary frames: 0 terrain calls, 0 attribute version increments, 0 bounds rebuilds.
    for (let f = 0; f < 72; f++) {
      expect(m.update(frame)).toHaveLength(0);
    }
    expect(terrainCalls).toBe(0);
    expect(m.mesh.instanceMatrix.version).toBe(matVer0);
    expect(lookAttr.version).toBe(lookVer0);
    expect(boundsCalls).toBe(bounds0);
    expect(new Float32Array(m.mesh.instanceMatrix.array)).toEqual(initMat);
    expect(new Float32Array(lookAttr.array)).toEqual(initLook);

    // Moving eye updates transform & bounds.
    const moved = { ...frame, eye: { x: 30.8, z: 20.4 } };
    m.update(moved);
    expect(m.mesh.instanceMatrix.version).toBeGreaterThan(matVer0);
    expect(boundsCalls).toBeGreaterThan(bounds0);

    // Biting shrinks mounds near seat (updates matrix, not look).
    const matVerBeforeBite = m.mesh.instanceMatrix.version;
    const lookVerBeforeBite = lookAttr.version;
    const boundsBeforeBite = boundsCalls;
    const biting = { ...moved, bite: 0.9, seat: { x: 30.8, z: 20.4 } };
    m.update(biting);
    expect(m.mesh.instanceMatrix.version).toBeGreaterThan(matVerBeforeBite);
    expect(lookAttr.version).toBe(lookVerBeforeBite);
    expect(boundsCalls).toBeGreaterThan(boundsBeforeBite);

    // Cleaning a drawn cell triggers a pop once and refreshes buffers.
    const target = m.drawn[0];
    g.density[target.cell] = 0;
    const pops = m.update(moved);
    expect(pops).toEqual([{ cell: target.cell, x: target.x, z: target.z }]);
    expect(m.update(moved)).toHaveLength(0);

    // Remounting invalidates the cache (re-samples terrain even for identical positions).
    terrainCalls = 0;
    m.mount({});
    m.update(frame);
    expect(terrainCalls).toBe(MOUND_CAP * 5); // the height, and the slope from four sides

    // Changing terrain provider invalidates cache even at same coordinates.
    terrainCalls = 0;
    const terrainY2 = (x: number, z: number) => {
      terrainCalls++;
      return 1.25 + x * 0.01 + z * 0.01;
    };
    m.update({ ...frame, terrainY: terrainY2 });
    expect(terrainCalls).toBe(MOUND_CAP * 5); // the height, and the slope from four sides

    // Explicit reset() invalidates cache.
    terrainCalls = 0;
    m.reset();
    m.update({ ...frame, terrainY: terrainY2 });
    expect(terrainCalls).toBe(MOUND_CAP * 5); // the height, and the slope from four sides

    // Table entry (inCab: false -> inCab: true) invalidates cache.
    terrainCalls = 0;
    m.update({ ...frame, terrainY: terrainY2, inCab: false });
    expect(m.mesh.count).toBe(0);
    m.update({ ...frame, terrainY: terrainY2, inCab: true });
    expect(terrainCalls).toBe(MOUND_CAP * 5); // the height, and the slope from four sides

    // Switching MoundGrid object (with same terrainY function) invalidates cache.
    terrainCalls = 0;
    const g2 = grid(0.8);
    m.update({ ...frame, grid: g2, terrainY: terrainY2 });
    expect(terrainCalls).toBe(MOUND_CAP * 5); // the height, and the slope from four sides
    m.dispose();
  });
});
