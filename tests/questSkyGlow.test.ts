import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CitySkylineBackdrop } from '../src/engine/render/CitySkylineBackdrop';
import { CabSkyline } from '../src/quest/stage/cabSkyline';
import { buildSkyGlow, GLOW_FEATHER, GLOW_MAX_DISTRICTS, GLOW_TOP_FEATHER } from '../src/quest/stage/skyGlow';
import { FUTURE_CITY } from '../src/quest/testCity';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// G2 fix (Neon item 1): the district skies drawn in the cab as one additive glow on the dome
// (src/quest/stage/skyGlow.ts) instead of opaque boards, whose dark upper half made a band over the
// skyline. The smoke's trough gate measures the band in the picture; these pin the mesh itself.

const TORONTO = PLAYABLE_CARTRIDGES.world_1;
const skies = (s: CabSkyline) => s.lights.filter((l) => l.step === -1 && l.group === -1);

describe('district sky glow', () => {
  it('takes every district sky’s own bands and colours, and stops drawing the opaque sky meshes', () => {
    const sky = new CabSkyline(TORONTO, new CitySkylineBackdrop(TORONTO));
    const own = skies(sky);
    expect(own.length).toBeGreaterThan(0);
    expect(own.every((l) => l.mesh.visible)).toBe(true);
    const glow = buildSkyGlow(sky);
    expect(own.every((l) => !l.mesh.visible)).toBe(true);
    const g = glow.mesh.geometry;
    const pos = g.getAttribute('position');
    const col = g.getAttribute('aColor');
    const dist = g.getAttribute('aDistrict');
    expect(pos.count).toBe(own.reduce((n, l) => n + l.mesh.geometry.getAttribute('position').count, 0));
    let v = 0;
    for (const l of own) {
      const p = l.mesh.geometry.getAttribute('position');
      const c = l.mesh.geometry.getAttribute('color');
      for (let i = 0; i < p.count; i++, v++) {
        expect(pos.getY(v)).toBeCloseTo(p.getY(i), 5);
        expect(pos.getZ(v)).toBeCloseTo(p.getZ(i), 5);
        expect(col.getX(v)).toBeCloseTo(c.getX(i), 6);
        expect(dist.getX(v)).toBe(l.district);
      }
    }
    glow.dispose();
  });

  it('fades to nothing at each district sky’s top (black adds no light, so no edge against the dome)', () => {
    const sky = new CabSkyline(TORONTO, new CitySkylineBackdrop(TORONTO));
    const glow = buildSkyGlow(sky);
    const g = glow.mesh.geometry;
    const pos = g.getAttribute('position');
    const col = g.getAttribute('aColor');
    const dist = g.getAttribute('aDistrict');
    const top = new Map<number, number>();
    for (let i = 0; i < pos.count; i++) top.set(dist.getX(i), Math.max(top.get(dist.getX(i)) ?? -Infinity, pos.getY(i)));
    expect(top.size).toBe(skies(sky).length);
    let checked = 0;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) < top.get(dist.getX(i))! - 1e-4) continue;
      expect(Math.max(col.getX(i), col.getY(i), col.getZ(i)), `vertex ${i}`).toBe(0);
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(2 * top.size);
    // A straight fall to black still creases on screen: the top GLOW_TOP_FEATHER units also fade on a
    // smoothstep from each vertex's own district top, which the aTop attribute carries.
    const aTop = g.getAttribute('aTop');
    for (let i = 0; i < pos.count; i++) expect(aTop.getX(i)).toBe(top.get(dist.getX(i)));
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
