import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { cityArtForHost } from '../src/config/citySkylines';
import { CitySkylineBackdrop } from '../src/engine/render/CitySkylineBackdrop';
import { CabSkyline } from '../src/quest/stage/cabSkyline';
import { BATCH_MAX_DIALS, BATCH_MAX_NODES, buildSkylineBatch } from '../src/quest/stage/skylineBatch';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// The cab skyline is one drawn mesh made of the small ones (src/quest/stage/skylineBatch.ts). What it
// draws must be what they would: the same corners in the same places and colours, at rest and while the
// streetcars slide, the clock hands turn and the lights blink.

const CITIES = Object.values(PLAYABLE_CARTRIDGES).filter((c) => cityArtForHost(c.hostId));

type Batch = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

function batchOf(sky: CabSkyline): Batch {
  const drawn: THREE.Mesh[] = [];
  sky.group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && o.name === 'cab-skyline-batch') drawn.push(o as THREE.Mesh);
  });
  expect(drawn).toHaveLength(1);
  return drawn[0] as Batch;
}

/** The small meshes the batch draws, in its order: every block and light but the district skies. */
function partsOf(sky: CabSkyline): THREE.Mesh[] {
  const parts: THREE.Mesh[] = [];
  sky.group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && o.name !== 'cab-skyline-batch' && !o.name.startsWith('cab-skyline-sky:')) parts.push(o as THREE.Mesh);
  });
  return parts;
}

/** What the batch's vertex shader gives for corner i: its place and its colour. */
function shaded(batch: Batch, i: number): { p: THREE.Vector3; c: THREE.Color } {
  const at = new THREE.Vector3().fromBufferAttribute(batch.geometry.getAttribute('position'), i);
  const part = batch.geometry.getAttribute('aPart');
  const node = (batch.material.uniforms.uNode.value as THREE.Vector4[])[part.getY(i)];
  const dial = (batch.material.uniforms.uDial.value as THREE.Color[])[part.getX(i)];
  const c = Math.cos(node.w);
  const s = Math.sin(node.w);
  const dx = at.x - node.x;
  const dy = at.y - node.y;
  const col = batch.geometry.getAttribute('aColor');
  return {
    p: new THREE.Vector3(node.x + c * dx - s * dy + node.z, node.y + s * dx + c * dy, at.z),
    c: new THREE.Color(col.getX(i) * dial.r, col.getY(i) * dial.g, col.getZ(i) * dial.b),
  };
}

function expectSameAsParts(sky: CabSkyline): void {
  const batch = batchOf(sky);
  const sphere = batch.geometry.boundingSphere!;
  const want = new THREE.Vector3();
  let i = 0;
  let worst = 0;
  let worstColor = 0;
  let outside = 0;
  for (const part of partsOf(sky)) {
    part.updateWorldMatrix(true, false);
    const pos = part.geometry.getAttribute('position');
    const col = part.geometry.getAttribute('color');
    const dial = (part.material as THREE.MeshBasicMaterial).color;
    for (let k = 0; k < pos.count; k++, i++) {
      const got = shaded(batch, i);
      want.fromBufferAttribute(pos, k).applyMatrix4(part.matrixWorld);
      worst = Math.max(worst, want.distanceTo(got.p));
      worstColor = Math.max(worstColor, Math.abs(col.getX(k) * dial.r - got.c.r), Math.abs(col.getY(k) * dial.g - got.c.g), Math.abs(col.getZ(k) * dial.b - got.c.b));
      if (got.p.distanceTo(sphere.center) > sphere.radius + 1e-3) outside++;
    }
  }
  expect(i).toBe(batch.geometry.getAttribute('position').count);
  expect(worst).toBeLessThan(1e-4);
  expect(worstColor).toBeLessThan(1e-6);
  expect(outside).toBe(0);
}

describe('cab skyline in one draw', () => {
  for (const c of CITIES) {
    it(`${c.id}: draws one mesh with every block and light where the small meshes stand`, () => {
      const backdrop = new CitySkylineBackdrop(c);
      const sky = new CabSkyline(c, backdrop);
      // Only the batch is drawn; the district skies are left for skyGlow.ts.
      const drawn: string[] = [];
      sky.group.traverseVisible((o) => {
        if ((o as THREE.Mesh).isMesh && !o.name.startsWith('cab-skyline-sky:')) drawn.push(o.name);
      });
      expect(drawn).toEqual(['cab-skyline-batch']);
      expectSameAsParts(sky);

      // Zone 1 clean, and the city moving: at several moments, the lights' levels and the groups' places agree.
      const progress = { sealedDistricts: [true, false, false, false], grid: { getDistrictCleanRatio: (d: number) => (d === 0 ? 1 : 0.2) } };
      for (const sec of [0, 1.7, 4.4, 9.1, 13.3, 22]) {
        backdrop.update(0.4, sec, progress, false);
        sky.update(sec, false);
        expectSameAsParts(sky);
      }
      // Reduce Motion puts every group back at rest.
      backdrop.update(0.4, 25, progress, true);
      sky.update(25, true);
      expectSameAsParts(sky);
      sky.dispose();
      backdrop.dispose();
    });
  }

  it('names the part a triangle came from', () => {
    const c = PLAYABLE_CARTRIDGES.world_5;
    const sky = new CabSkyline(c, new CitySkylineBackdrop(c));
    const batch = batchOf(sky);
    let triangle = 0;
    for (const part of partsOf(sky)) {
      const n = part.geometry.getAttribute('position').count / 3;
      expect(sky.partOf(batch, triangle)).toBe(part.name);
      expect(sky.partOf(batch, triangle + n - 1)).toBe(part.name);
      triangle += n;
    }
    expect(sky.partOf(batch, triangle)).toBeNull();
    expect(sky.partOf(new THREE.Object3D(), 0)).toBeNull();
  });

  it('refuses a drawing with more lights or moving groups than it has room for', () => {
    const part = (material: THREE.Material, node: Parameters<typeof buildSkylineBatch>[0][number]['node']) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3));
      return { mesh: new THREE.Mesh(geometry, material), node };
    };
    const lights = Array.from({ length: BATCH_MAX_DIALS + 1 }, () => part(new THREE.MeshBasicMaterial(), null));
    expect(() => buildSkylineBatch(lights)).toThrow(/light dials/);
    const one = new THREE.MeshBasicMaterial();
    const groups = Array.from({ length: BATCH_MAX_NODES }, () => part(one, { group: new THREE.Group(), rest: new THREE.Vector3(), maxSlide: 0 }));
    expect(() => buildSkylineBatch(groups)).toThrow(/moving groups/);
  });
});
