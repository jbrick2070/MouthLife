// Home's prize: a real tooth, and a five-point star round its crown for each finished city.

import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { MolarFinish } from '../src/config/cityFinale';
import { CabPaint } from '../src/quest/cockpit/cabMaterials';
import { HOME_SPARKLE_LIFT_M } from '../src/quest/places/HomeWorld';
import { homeDistanceM, sparkleLit } from '../src/quest/places/homeLayout';
import { buildPrizeGlow, buildPrizeStars, buildPrizeTooth, createHomePrize, pearlMatcapPixels, PRIZE, prizeStarAt } from '../src/quest/places/prizeTooth';
import { decodeProp } from '../src/quest/stage/propAssets';
import { TUNING } from '../src/quest/tuning';

const shipped = () => {
  const b = readFileSync(new URL('../src/quest/assets/vr/vr_home_tooth.mlp', import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const fromFile = () => buildPrizeTooth(decodeProp(shipped()));
/** The crown's cusps, highest first: high points that stand at least 3 % of the tooth above the pass to a higher one. */
const cuspsOf = (g: THREE.BufferGeometry): THREE.Vector3[] => {
  const p = g.getAttribute('position');
  const spots: THREE.Vector3[] = [];
  const ids = new Map<string, number>();
  const spotOf = Array.from({ length: p.count }, (_, i) => {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round((v / PRIZE.toothM) * 1e4)).join();
    if (!ids.has(key)) ids.set(key, spots.push(new THREE.Vector3().fromBufferAttribute(p, i)) - 1);
    return ids.get(key)!;
  });
  const near = spots.map(() => new Set<number>());
  const index = g.getIndex()!;
  for (let i = 0; i < index.count; i++) {
    const a = spotOf[index.getX(i)];
    const b = spotOf[index.getX(i % 3 === 2 ? i - 2 : i + 1)];
    near[a].add(b).delete(a);
    near[b].add(a).delete(b);
  }
  // Let the water down from the top: an island ends where it joins a higher one.
  const top = new Map<number, number>();
  const topOf = (v: number): number => (top.get(v) === v ? v : topOf(top.get(v)!));
  const higher = (a: number, b: number) => spots[b].y - spots[a].y;
  const cusps: number[] = [];
  for (const v of spots.map((_, i) => i).sort(higher)) {
    const [first, ...joined] = [...new Set([...near[v]].filter((w) => top.has(w)).map(topOf))].sort(higher);
    top.set(v, first ?? v);
    for (const t of joined) {
      if (spots[t].y - spots[v].y > 0.03 * PRIZE.toothM) cusps.push(t);
      top.set(t, first);
    }
    if (first === undefined && top.size === 1) cusps.push(v);
  }
  return cusps.sort(higher).map((v) => spots[v]);
};
/** The tooth as Home hangs it, at `turn` of its sway from -1 to 1; the player's eye is the world's origin. */
const hung = async (turn: number, reach: 'near' | 'normal' = 'normal') => {
  vi.stubGlobal('fetch', async () => new Response(shipped()));
  const prize = createHomePrize(new CabPaint(), sparkleLit(NONE));
  await vi.waitFor(() => expect(prize.hasModel).toBe(true));
  vi.unstubAllGlobals();
  prize.step(Math.asin(turn) / 0.4);
  prize.group.position.set(0, TUNING.homeGlobeRadiusM.value + HOME_SPARKLE_LIFT_M, -homeDistanceM(reach) - 0.02);
  prize.group.updateMatrixWorld(true);
  return prize.group.children[0] as THREE.Mesh;
};
const TURNS = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];
const NONE: MolarFinish[] = ['empty', 'empty', 'empty', 'empty', 'empty'];
const TWO: MolarFinish[] = ['pristine', 'clean', 'empty', 'empty', 'empty'];
const ALL: MolarFinish[] = ['pristine', 'polished', 'clean', 'polished', 'pristine'];
const luma = (c: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) => 0.21 * c.getX(i) + 0.72 * c.getY(i) + 0.07 * c.getZ(i);

describe('the prize tooth', () => {
  it('stands on its two roots with a broad crown on top', () => {
    const p = fromFile().getAttribute('position');
    const at = (from: number, to: number) => {
      const xs: number[] = [];
      for (let i = 0; i < p.count; i++) if (p.getY(i) >= from * PRIZE.toothM && p.getY(i) <= to * PRIZE.toothM) xs.push(p.getX(i));
      return xs.sort((a, b) => a - b);
    };
    const all = at(-1, 2);
    expect(all).toHaveLength(p.count);
    const box = new THREE.Box3().setFromBufferAttribute(p as THREE.BufferAttribute);
    expect(box.min.y).toBeCloseTo(0, 5);
    expect(box.max.y).toBeCloseTo(PRIZE.toothM, 5);
    // Between the roots there is a gap; the crown has none.
    const widestGap = (xs: number[]) => Math.max(...xs.slice(1).map((x, i) => x - xs[i]));
    expect(widestGap(at(0.05, 0.2))).toBeGreaterThan(0.12 * PRIZE.toothM);
    expect(widestGap(at(0.6, 0.8))).toBeLessThan(0.06 * PRIZE.toothM);
    const width = (xs: number[]) => xs[xs.length - 1] - xs[0];
    expect(width(at(0.6, 0.8))).toBeGreaterThan(width(at(0, 0.2)));
  });

  it('has the five cusps of a lower first molar, one for each city', () => {
    const cusps = cuspsOf(fromFile());
    expect(cusps).toHaveLength(5);
    // Two tall ones on the tongue's side, three on the cheek's, which faces the player; the last and lowest is the small one at the back.
    expect(cusps.map((c) => Math.sign(c.z))).toEqual([-1, -1, 1, 1, 1]);
    const [, , ...cheek] = cusps;
    expect(cheek[2].x).toBe(Math.max(...cusps.map((c) => c.x)));
    const xs = cheek.map((c) => c.x).sort((a, b) => a - b);
    expect(Math.min(xs[1] - xs[0], xs[2] - xs[1])).toBeGreaterThan(0.15 * PRIZE.toothM);
  });

  it('shows the player, who looks up at it, all five cusps and two roots apart, however it sways', async () => {
    for (const reach of ['near', 'normal'] as const) {
      for (const turn of TURNS) {
        const tooth = await hung(turn, reach);
        const shows = (cusp: THREE.Vector3) => {
          const to = tooth.localToWorld(cusp.clone());
          const ray = new THREE.Raycaster(new THREE.Vector3(), to.clone().normalize(), 0, to.length() - 0.001);
          return ray.intersectObject(tooth).length === 0;
        };
        expect(cuspsOf(tooth.geometry).filter(shows), `${reach}, turn ${turn}`).toHaveLength(5);
        // Across the player's view, the lower halves of the roots leave a gap between them.
        const p = tooth.geometry.getAttribute('position');
        const across: number[] = [];
        for (let i = 0; i < p.count; i++) {
          if (p.getY(i) > 0.2 * PRIZE.toothM) continue;
          const at = tooth.localToWorld(new THREE.Vector3().fromBufferAttribute(p, i));
          across.push(at.x / at.length());
        }
        across.sort((a, b) => a - b);
        const gap = Math.max(...across.slice(1).map((x, i) => x - across[i])) / (across[across.length - 1] - across[0]);
        expect(gap, `${reach}, turn ${turn}`).toBeGreaterThan(0.1);
      }
    }
  });

  it('is shaded in its grooves, softly between its roots, and nowhere pure white', () => {
    const g = fromFile();
    const p = g.getAttribute('position');
    const c = g.getAttribute('color');
    const crown = { lightest: 0, darkest: Infinity };
    let arch = Infinity;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / PRIZE.toothM;
      if (y > 0.65) {
        crown.lightest = Math.max(crown.lightest, luma(c, i));
        crown.darkest = Math.min(crown.darkest, luma(c, i));
      }
      if (y > 0.25 && y < 0.5 && Math.abs(p.getX(i)) < 0.05 * PRIZE.toothM) arch = Math.min(arch, luma(c, i));
    }
    expect(crown.darkest).toBeLessThan(crown.lightest * 0.6);
    expect(arch).toBeLessThan(crown.lightest * 0.85);
    const px = pearlMatcapPixels(64);
    for (let k = 0; k < px.length; k += 4) {
      const linear = Math.max(...[0, 1, 2].map((j) => new THREE.Color().setRGB(px[k + j] / 255, 0, 0, THREE.SRGBColorSpace).r)) + px[k + 3] / 255;
      expect(linear).toBeLessThan(1.02);
    }
  });
});

describe('its stars', () => {
  it('are five-pointed, stand clear of the tooth however it sways, and all face the player', async () => {
    const stars = buildPrizeStars(sparkleLit(TWO)).getAttribute('position');
    const perStar = stars.count / 5;
    const crown: THREE.Vector3[] = [];
    for (const turn of TURNS) {
      const tooth = await hung(turn);
      const p = tooth.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) crown.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(tooth.matrix));
    }
    expect(Math.min(...crown.map((v) => v.z))).toBeGreaterThan(PRIZE.glowBehindM);
    for (let s = 0; s < 5; s++) {
      const mid = prizeStarAt(s, 5);
      const tips = new Set<string>();
      for (let i = s * perStar; i < (s + 1) * perStar; i++) {
        const dx = stars.getX(i) - mid.x;
        const dy = stars.getY(i) - mid.y;
        if (Math.hypot(dx, dy) > PRIZE.starM * 0.98) tips.add(`${dx.toFixed(4)},${dy.toFixed(4)}`);
      }
      expect(tips.size).toBe(5);
      expect(Math.min(...crown.map((v) => Math.hypot(v.x - mid.x, v.y - mid.y))), `star ${s}`).toBeGreaterThan(PRIZE.starM * 1.05);
    }
  });

  it('light up one for each finished city, so clearly that a glance tells', () => {
    const c = buildPrizeStars(sparkleLit(TWO)).getAttribute('color');
    const perStar = c.count / 5;
    const mean = (s: number) => {
      let sum = 0;
      for (let i = s * perStar; i < (s + 1) * perStar; i++) sum += luma(c, i);
      return sum / perStar;
    };
    for (const lit of [0, 1]) for (const dark of [2, 3, 4]) expect(mean(lit)).toBeGreaterThan(mean(dark) * 4);
    const quads = (f: MolarFinish[]) => (buildPrizeGlow(sparkleLit(f))?.index?.count ?? 0) / 6;
    expect([quads(NONE), quads(TWO), quads(ALL)]).toEqual([0, 2, 6]);
  });

  it('turns the tooth and not the arch, and takes everything along when Home closes', () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const prize = createHomePrize(new CabPaint(), sparkleLit(ALL));
    const [tooth, stars, glow] = prize.group.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshMatcapMaterial>[];
    let freed = 0;
    for (const m of [tooth, stars, glow]) {
      m.geometry.addEventListener('dispose', () => freed++);
      m.material.addEventListener('dispose', () => freed++);
    }
    tooth.material.matcap!.addEventListener('dispose', () => freed++);
    glow.material.map!.addEventListener('dispose', () => freed++);
    // The shared paint and the shared white picture stay.
    stars.material.matcap!.addEventListener('dispose', () => (freed += 100));
    stars.material.map!.addEventListener('dispose', () => (freed += 100));
    let widest = 0;
    for (let t = 0; t < 20; t += 0.1) {
      prize.step(t);
      widest = Math.max(widest, Math.abs(tooth.rotation.y));
      expect(stars.rotation.y).toBe(0);
    }
    expect(widest).toBeGreaterThan(0.5);
    expect(widest).toBeLessThan(1);
    prize.dispose();
    expect(freed).toBe(8);
    warn.mockRestore();
    vi.unstubAllGlobals();
  });
});
