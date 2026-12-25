import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeRideKit, type RideKit } from '../src/quest/finale/rideKit';
import { disposeRidePictures, loadRidePictures, NO_PICTURES } from '../src/quest/finale/ridePictures';
import { RideWorld } from '../src/quest/finale/RideWorld';

// The crystal mountain the ending climbs: painted faces, and every city's own colours.

const CITIES = ['toronto', 'new_orleans', 'tokyo', 'accra', 'orbit_aurora', 'grand'];
const kitOf = (city: string): RideKit => {
  const b = readFileSync(resolve(__dirname, '../src/quest/assets/ride', `${city}.mlk`));
  return { models: decodeRideKit(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer), picture: { width: 4, height: 4 } as unknown as ImageBitmap };
};
const mountainOf = (world: RideWorld) => (world as unknown as { mountain: THREE.InstancedMesh }).mountain;
/** The mean colour of the crystals in a band of the mountain, by their height (0 to 1 of the tallest). */
const colourOf = (mesh: THREE.InstancedMesh, from: number, to: number): THREE.Color => {
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  const sum = new THREE.Color(0);
  const tall = Array.from({ length: mesh.count }, (_, i) => (mesh.getMatrixAt(i, m), new THREE.Vector3().setFromMatrixScale(m).y));
  const top = Math.max(...tall);
  let n = 0;
  tall.forEach((y, i) => {
    if (y / top < from || y / top > to) return;
    mesh.getColorAt(i, c);
    sum.add(c);
    n++;
  });
  expect(n).toBeGreaterThan(3);
  return sum.multiplyScalar(1 / n);
};
const hueOf = (c: THREE.Color) => c.getHSL({ h: 0, s: 0, l: 0 }).h;
const hueGap = (a: number, b: number) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b));
const apart = (a: THREE.Color, b: THREE.Color) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);

afterEach(() => vi.unstubAllGlobals());

describe('the crystal mountain', () => {
  it('has other colours in every flight, and changes from its foot to its summit', () => {
    const bands = CITIES.map((city) => {
      const mesh = mountainOf(new RideWorld(city, kitOf(city)));
      return { city, foot: colourOf(mesh, 0, 0.25), summit: colourOf(mesh, 0.6, 1) };
    });
    for (const a of bands) {
      expect(hueGap(hueOf(a.foot), hueOf(a.summit)), a.city).toBeGreaterThan(0.08);
      for (const b of bands) if (a !== b) expect(apart(a.foot, b.foot) + apart(a.summit, b.summit), `${a.city} and ${b.city}`).toBeGreaterThan(0.18);
    }
  });

  it('gives each side one of the four painted faces, its foot at the foot and its tip at the tip', () => {
    const g = mountainOf(new RideWorld('toronto', kitOf('toronto'))).geometry;
    const pos = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    const columns = new Set<number>();
    for (let k = 0; k < pos.count; k += 3) {
      const us = [0, 1, 2].map((i) => uv.getX(k + i));
      const column = Math.floor(Math.min(...us) * 4 + 1e-6);
      columns.add(column);
      expect(Math.max(...us)).toBeLessThanOrEqual((column + 1) / 4 + 1e-6);
      for (let i = 0; i < 3; i++) expect(uv.getY(k + i)).toBeCloseTo(pos.getY(k + i), 5);
    }
    expect([...columns].sort()).toEqual([0, 1, 2, 3]);
  });

  it('lets go of its picture with the flight', () => {
    const faces = new THREE.Texture();
    const gone = vi.fn();
    faces.addEventListener('dispose', gone);
    const world = new RideWorld('tokyo', kitOf('tokyo'), { ...NO_PICTURES, faces });
    expect((mountainOf(world).material as THREE.ShaderMaterial).uniforms.uPicture.value).toBe(faces);
    world.dispose();
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('is there without its picture too, when that does not load', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const pictures = await loadRidePictures(null);
    expect(pictures.faces).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    const world = new RideWorld('accra', kitOf('accra'), pictures);
    const stand = (mountainOf(world).material as THREE.ShaderMaterial).uniforms.uPicture.value as THREE.Texture;
    // Something to read, or the crystals would be black.
    expect((stand.image as { data: Uint8Array }).data[0]).toBeGreaterThan(60);
    world.dispose();
    disposeRidePictures(pictures);
  });
});
