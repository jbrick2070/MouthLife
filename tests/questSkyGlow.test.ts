import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CitySkylineBackdrop } from '../src/engine/render/CitySkylineBackdrop';
import { CabSkyline } from '../src/quest/stage/cabSkyline';
import { buildSkyGlow, GLOW_FEATHER, GLOW_MAX_DISTRICTS, GLOW_TOP_FEATHER, GLOW_TRIM_LEVEL } from '../src/quest/stage/skyGlow';
import { FUTURE_CITY } from '../src/quest/testCity';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// G2 fix (Neon item 1): the district skies drawn in the cab as one additive glow on the dome
// (src/quest/stage/skyGlow.ts) instead of opaque boards, whose dark upper half made a band over the
// skyline. The smoke's trough gate measures the band in the picture; these pin the mesh itself.

const TORONTO = PLAYABLE_CARTRIDGES.world_1;
const TOKYO = PLAYABLE_CARTRIDGES.world_3;
const skies = (s: CabSkyline) => s.lights.filter((l) => l.step === -1 && l.group === -1);

/** A linear channel on screen, in levels of 255 (sRGB). */
const levels = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** A district sky's bands, as drawn: its colour at a height (each band runs the sky's whole width, so colour is by height alone), and its top. */
function bands(l: { mesh: THREE.Mesh }) {
  const p = l.mesh.geometry.getAttribute('position');
  const c = l.mesh.geometry.getAttribute('color');
  const rows = new Map<number, [number, number, number]>();
  for (let i = 0; i < p.count; i++) rows.set(Math.round(p.getY(i) * 1e4) / 1e4, [c.getX(i), c.getY(i), c.getZ(i)]);
  const ys = [...rows.keys()].sort((a, b) => a - b);
  const colorAt = (y: number): [number, number, number] => {
    const k = Math.max(0, ys.findIndex((v, i) => i + 1 < ys.length && y >= v - 1e-6 && y <= ys[i + 1] + 1e-6));
    const [a, b] = [ys[k], ys[k + 1]];
    const t = (y - a) / (b - a);
    return rows.get(a)!.map((v, i) => v + (rows.get(b)![i] - v) * t) as [number, number, number];
  };
  return { colorAt, top: ys[ys.length - 1], bottom: ys[0] };
}

/** The screen levels a district sky adds at height y with its dial at its brightest (1) and its ends not fading. */
const addedAt = (b: ReturnType<typeof bands>, y: number) => levels(Math.max(...b.colorAt(y)) * smooth(0, GLOW_TOP_FEATHER, b.top - y));

describe('district sky glow', () => {
  it('takes every district sky’s own bands and colours (trimmed at the top), and stops drawing the opaque sky meshes', () => {
    for (const city of [TORONTO, TOKYO]) {
      const sky = new CabSkyline(city, new CitySkylineBackdrop(city));
      const own = skies(sky);
      expect(own.length).toBeGreaterThan(0);
      expect(own.every((l) => l.mesh.visible)).toBe(true);
      const glow = buildSkyGlow(sky);
      expect(own.every((l) => !l.mesh.visible)).toBe(true);
      const g = glow.mesh.geometry;
      const pos = g.getAttribute('position');
      const col = g.getAttribute('aColor');
      const dist = g.getAttribute('aDistrict');
      expect(pos.count % 3).toBe(0);
      for (const l of own) {
        const b = bands(l);
        const src = l.mesh.geometry.getAttribute('position');
        let [sx0, sx1] = [Infinity, -Infinity];
        for (let i = 0; i < src.count; i++) [sx0, sx1] = [Math.min(sx0, src.getX(i)), Math.max(sx1, src.getX(i))];
        let n = 0;
        let area = 0;
        for (let v = 0; v < pos.count; v++) {
          if (dist.getX(v) !== l.district) continue;
          n++;
          // Where the sky stood, in its own colour at that height.
          expect(pos.getZ(v)).toBeCloseTo(src.getZ(0), 5);
          expect(pos.getX(v)).toBeGreaterThanOrEqual(sx0 - 1e-5);
          expect(pos.getX(v)).toBeLessThanOrEqual(sx1 + 1e-5);
          expect(pos.getY(v)).toBeGreaterThanOrEqual(b.bottom - 1e-5);
          b.colorAt(pos.getY(v)).forEach((c, i) => expect(col.getComponent(v, i)).toBeCloseTo(c, 5));
          if (v % 3 === 2) {
            const [a, bb, c] = [v - 2, v - 1, v].map((k) => new THREE.Vector3().fromBufferAttribute(pos, k));
            area += new THREE.Vector3().subVectors(bb, a).cross(new THREE.Vector3().subVectors(c, a)).z / 2;
          }
        }
        expect(n, `${city.id} district ${l.district}`).toBeGreaterThan(0);
        // Facing the cab as the opaque skies did (counter-clockwise from +z), and nearly all of the sky kept.
        const full = (sx1 - sx0) * (b.top - b.bottom);
        expect(area).toBeGreaterThan(0.95 * full);
        expect(area).toBeLessThanOrEqual(full + 1e-3);
      }
      glow.dispose();
    }
  });

  it('cuts each district sky off where it adds under GLOW_TRIM_LEVEL at its brightest dial, and only there', () => {
    for (const city of [TORONTO, TOKYO]) {
      const sky = new CabSkyline(city, new CitySkylineBackdrop(city));
      const own = skies(sky);
      const glow = buildSkyGlow(sky);
      const pos = glow.mesh.geometry.getAttribute('position');
      const dist = glow.mesh.geometry.getAttribute('aDistrict');
      for (const l of own) {
        const b = bands(l);
        let cut = -Infinity;
        for (let v = 0; v < pos.count; v++) if (dist.getX(v) === l.district) cut = Math.max(cut, pos.getY(v));
        // Some cut, and well within the top feather.
        expect(cut, `${city.id} district ${l.district}`).toBeLessThan(b.top - 0.1);
        expect(cut).toBeGreaterThan(b.top - 2);
        // Over the cut it adds less than a level; just under it, it adds a level or more (the cut is tight).
        for (let y = cut + 0.005; y <= b.top; y += 0.01) expect(addedAt(b, y), `y ${y.toFixed(3)}`).toBeLessThan(GLOW_TRIM_LEVEL);
        expect(addedAt(b, cut - 0.02)).toBeGreaterThanOrEqual(GLOW_TRIM_LEVEL);
      }
      glow.dispose();
    }
  });

  it('fades from each district sky’s own top (not the cut), so every kept pixel is as it was', () => {
    const sky = new CabSkyline(TORONTO, new CitySkylineBackdrop(TORONTO));
    const own = skies(sky);
    const glow = buildSkyGlow(sky);
    const g = glow.mesh.geometry;
    const pos = g.getAttribute('position');
    const dist = g.getAttribute('aDistrict');
    // The drawings' own skies fall to black at their tops.
    for (const l of own) expect(Math.max(...bands(l).colorAt(bands(l).top))).toBe(0);
    // A straight fall to black still creases on screen: the top GLOW_TOP_FEATHER units also fade on a
    // smoothstep from each vertex's own district top, which the aTop attribute carries.
    const aTop = g.getAttribute('aTop');
    const tops = new Map(own.map((l) => [l.district, bands(l).top]));
    for (let i = 0; i < pos.count; i++) {
      expect(aTop.getX(i)).toBeCloseTo(tops.get(dist.getX(i))!, 4);
      expect(pos.getY(i)).toBeLessThan(aTop.getX(i));
    }
    expect(glow.mesh.material.uniforms.uTopFeather.value).toBe(GLOW_TOP_FEATHER);
    expect(glow.mesh.material.fragmentShader).toContain('smoothstep(0.0, uTopFeather, vBelowTop)');
    glow.dispose();
  });

  it('stands where the sky meshes do in the cab skyline group’s parent, the group’s own transform included', () => {
    const plain = new CabSkyline(TORONTO, new CitySkylineBackdrop(TORONTO));
    const flat = buildSkyGlow(plain);
    const moved = new CabSkyline(TORONTO, new CitySkylineBackdrop(TORONTO));
    // A transform that keeps up as up (so the cut is the same), and a parent with any transform at all.
    moved.group.position.set(3, -2, 5);
    moved.group.rotation.y = 0.4;
    const parent = new THREE.Group();
    parent.position.set(-7, 1, 2);
    parent.rotation.set(0.3, -0.2, 0.1);
    parent.scale.setScalar(1.7);
    parent.add(moved.group);
    const glow = buildSkyGlow(moved);
    moved.group.updateMatrix();
    const a = flat.mesh.geometry.getAttribute('position');
    const b = glow.mesh.geometry.getAttribute('position');
    expect(b.count).toBe(a.count);
    const p = new THREE.Vector3();
    for (let i = 0; i < a.count; i++) {
      p.fromBufferAttribute(a, i).applyMatrix4(moved.group.matrix);
      expect(b.getX(i)).toBeCloseTo(p.x, 4);
      expect(b.getY(i)).toBeCloseTo(p.y, 4);
      expect(b.getZ(i)).toBeCloseTo(p.z, 4);
    }
    flat.dispose();
    glow.dispose();
  });

  it('is additive, depth-tested, writes no depth, draws before the haze, and stays hidden until the cab shows it', () => {
    const glow = buildSkyGlow(new CabSkyline(TORONTO, new CitySkylineBackdrop(TORONTO)));
    const m = glow.mesh.material;
    expect(m.name).toBe('quest-sky-glow');
    expect(m.blending).toBe(THREE.AdditiveBlending);
    expect(m.transparent).toBe(true);
    expect(m.depthWrite).toBe(false);
    expect(m.depthTest).toBe(true);
    expect(glow.mesh.visible).toBe(false);
    expect(glow.mesh.renderOrder).toBeLessThan(-0.5);
    expect(m.fragmentShader).toContain('gl_FragColor = vec4(vColor * fade, 1.0)');
    glow.dispose();
  });

  it('feathers its two outer ends over GLOW_FEATHER units', () => {
    const glow = buildSkyGlow(new CabSkyline(TORONTO, new CitySkylineBackdrop(TORONTO)));
    const pos = glow.mesh.geometry.getAttribute('position');
    let [x0, x1] = [Infinity, -Infinity];
    for (let i = 0; i < pos.count; i++) [x0, x1] = [Math.min(x0, pos.getX(i)), Math.max(x1, pos.getX(i))];
    const ends = glow.mesh.material.uniforms.uEnds.value as THREE.Vector2;
    expect(ends.x).toBeCloseTo(x0, 5);
    expect(ends.y).toBeCloseTo(x1, 5);
    expect(glow.mesh.material.uniforms.uFeather.value).toBe(GLOW_FEATHER);
    expect(x1 - x0).toBeGreaterThan(4 * GLOW_FEATHER);
    glow.dispose();
  });

  it('times each district by its own dial, read from the backdrop’s dial material at every update', () => {
    const sky = new CabSkyline(TORONTO, new CitySkylineBackdrop(TORONTO));
    const glow = buildSkyGlow(sky);
    const own = skies(sky);
    expect(glow.dials).toHaveLength(GLOW_MAX_DISTRICTS);
    expect(glow.mesh.material.uniforms.uDial.value).toBe(glow.dials);
    for (const [i, l] of own.entries()) (l.mesh.material as THREE.MeshBasicMaterial).color.setScalar(0.2 + 0.1 * i);
    const before = glow.dials.map((c) => c);
    glow.update();
    for (const [i, l] of own.entries()) expect(glow.dials[l.district].r).toBeCloseTo(0.2 + 0.1 * i, 6);
    // In place: the same colour objects every frame.
    glow.dials.forEach((c, i) => expect(c).toBe(before[i]));
    glow.dispose();
  });

  it('has no geometry for a city whose drawing has no district skies, or no drawing', () => {
    for (const c of [PLAYABLE_CARTRIDGES.world_5, FUTURE_CITY]) {
      const sky = new CabSkyline(c, new CitySkylineBackdrop(c));
      const glow = buildSkyGlow(sky);
      expect(glow.mesh.geometry.hasAttribute('position'), c.id).toBe(false);
      glow.update();
      glow.dispose();
    }
  });

  it('disposes its geometry and material and leaves its parent', () => {
    const glow = buildSkyGlow(new CabSkyline(TORONTO, new CitySkylineBackdrop(TORONTO)));
    const parent = new THREE.Group();
    parent.add(glow.mesh);
    const gone: string[] = [];
    glow.mesh.geometry.addEventListener('dispose', () => gone.push('geometry'));
    glow.mesh.material.addEventListener('dispose', () => gone.push('material'));
    glow.dispose();
    expect(gone.sort()).toEqual(['geometry', 'material']);
    expect(parent.children).toHaveLength(0);
  });
});
