import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { decodeRideKit, type RideKit } from '../src/quest/finale/rideKit';
import { RING_FLIGHT, type RidePose } from '../src/quest/finale/ridePath';
import { gumGeometry, gumGrowth, hueBetween, ringGum, RING_TEETH, ringTooth, toothGrowth } from '../src/quest/finale/ridePortal';
import { RideWorld } from '../src/quest/finale/RideWorld';

// The portal at the end of the ending's flight: rings of teeth, each set in its gum, in the colours of two cities.

const kitOf = (city: string): RideKit => {
  const b = readFileSync(resolve(__dirname, '../src/quest/assets/ride', `${city}.mlk`));
  return { models: decodeRideKit(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer), picture: { width: 4, height: 4 } as unknown as ImageBitmap };
};
interface Inside {
  rings: THREE.InstancedMesh;
  gums: THREE.InstancedMesh;
  ringMiddle(z: number): { x: number; y: number };
}
const pose = (): RidePose => ({ x: 0, y: 0, z: 0, yaw: 0, speed: 0 });
const ringZ = (k: number) => RING_FLIGHT.firstZ - k * RING_FLIGHT.spacing;
/** Every corner of one copy, in the ride's own metres. */
const corners = (mesh: THREE.InstancedMesh, i: number): THREE.Vector3[] => {
  const m = new THREE.Matrix4();
  mesh.getMatrixAt(i, m);
  const pos = mesh.geometry.getAttribute('position');
  return Array.from({ length: pos.count }, (_, k) => new THREE.Vector3().fromBufferAttribute(pos, k).applyMatrix4(m));
};
/** Which ring a copy belongs to: the one it hangs at. */
const ringOf = (mesh: THREE.InstancedMesh, i: number): number => {
  const m = new THREE.Matrix4();
  mesh.getMatrixAt(i, m);
  return Math.round((RING_FLIGHT.firstZ - m.elements[14]) / RING_FLIGHT.spacing);
};
const angleGap = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe('the portal of teeth', () => {
  let world: RideWorld;
  let inside: Inside;
  beforeAll(() => {
    world = new RideWorld('toronto', kitOf('toronto'));
    inside = world as unknown as Inside;
    world.step(27.5, 40);
  });

  it('leaves the way through wide open', () => {
    const at = pose();
    let nearest = Infinity;
    for (const mesh of [inside.rings, inside.gums]) {
      for (let i = 0; i < mesh.count; i++) {
        for (const p of corners(mesh, i)) {
          world.path.at(world.path.timeAtZ(p.z), at);
          nearest = Math.min(nearest, Math.hypot(p.x - at.x, p.y - at.y));
        }
      }
    }
    expect(nearest).toBeGreaterThan(2);
    expect(nearest).toBeLessThan(3);
  });

  it('shows every tooth by itself: neighbours do not run into each other', () => {
    for (const k of [0, 5, 11]) {
      const middle = inside.ringMiddle(ringZ(k));
      const teeth = Array.from({ length: inside.rings.count }, (_, i) => i).filter((i) => ringOf(inside.rings, i) === k);
      expect(teeth).toHaveLength(RING_TEETH);
      for (const i of teeth) {
        const m = new THREE.Matrix4();
        inside.rings.getMatrixAt(i, m);
        const own = Math.atan2(m.elements[13] - middle.y, m.elements[12] - middle.x);
        // Half of a twelfth of the way round belongs to each side of a tooth; its rounded crown may touch the next one.
        const widest = Math.max(...corners(inside.rings, i).map((p) => angleGap(Math.atan2(p.y - middle.y, p.x - middle.x), own)));
        expect(widest).toBeLessThan((Math.PI / RING_TEETH) * 1.12);
      }
    }
  });

  it('keeps the roots inside the gum, and the crowns out of it', () => {
    const middle = inside.ringMiddle(ringZ(0));
    const gum = corners(inside.gums, Array.from({ length: inside.gums.count }, (_, i) => i).find((i) => ringOf(inside.gums, i) === 0)!);
    const outside = Math.max(...gum.map((p) => Math.hypot(p.x - middle.x, p.y - middle.y)));
    const edge = Math.min(...gum.map((p) => Math.hypot(p.x - middle.x, p.y - middle.y)));
    const tooth = Array.from({ length: inside.rings.count }, (_, i) => i).find((i) => ringOf(inside.rings, i) === 0)!;
    const reach = corners(inside.rings, tooth).map((p) => Math.hypot(p.x - middle.x, p.y - middle.y));
    expect(Math.max(...reach)).toBeLessThan(outside);
    expect(Math.min(...reach)).toBeLessThan(edge - 0.4);
  });

  // The portal's teeth are crowns without roots (tests/questRideKits.test.ts): under the gum they are cut open.
  it('hides the cut edge of every crown in the gum, from the first moment a tooth shows until the ring stands open', () => {
    const { positions, indices, indexCount } = kitOf('toronto').models.get('tooth_hero')!.mid!;
    const spot = (v: number) => [0, 1, 2].map((k) => positions[v * 3 + k].toFixed(5)).join();
    const edges = new Map<string, number[]>();
    for (let i = 0; i < indexCount; i++) {
      const [a, b] = [indices[i], indices[i % 3 === 2 ? i - 2 : i + 1]];
      const key = [spot(a), spot(b)].sort().join(' ');
      edges.set(key, edges.has(key) ? [] : [a, b]);
    }
    const rim = [...new Set([...edges.values()].flat())].map((v) => new THREE.Vector3().fromArray(positions, v * 3));
    expect(rim.length).toBeGreaterThan(6);
    const gum = new THREE.Mesh(gumGeometry(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    gum.matrixAutoUpdate = false;
    const ray = new THREE.Raycaster();
    const tooth = new THREE.Matrix4();
    for (let opening = 1; opening <= 4; opening += 0.1) {
      ringGum(gum.matrix, 0, 0, 0, 0, gumGrowth(opening));
      gum.matrixWorld.copy(gum.matrix);
      for (const i of [0, 4, 11]) {
        const grown = toothGrowth(opening, i);
        if (grown < 0.01) continue;
        ringTooth(tooth, i, 0, 0, 0, 0, grown);
        for (const p of rim) {
          // Inside a closed body a ray meets its surface an odd number of times, whichever way it goes.
          ray.set(p.clone().applyMatrix4(tooth), new THREE.Vector3(0.31, 0.52, 0.8).normalize());
          expect(ray.intersectObject(gum).length % 2, `tooth ${i}, opening ${opening.toFixed(1)}, ${ray.ray.origin.toArray().map((x) => x.toFixed(2))}`).toBe(1);
        }
      }
    }
  });

  it('draws only the rings that are not far behind, and none when the ship is through', () => {
    const at = pose();
    let before = Infinity;
    for (let t = 27.5; t <= world.path.duration; t += 0.1) {
      world.step(t, 40 + t);
      world.path.at(t, at);
      const drawn = inside.rings.visible ? inside.rings.count : 0;
      expect(inside.gums.visible ? inside.gums.count * RING_TEETH : 0).toBe(drawn);
      expect(drawn).toBeLessThanOrEqual(before);
      // Every ring ahead is there.
      const ahead = new Set(Array.from({ length: RING_FLIGHT.count }, (_, k) => k).filter((k) => ringZ(k) < at.z));
      for (let i = 0; i < drawn; i++) ahead.delete(ringOf(inside.rings, i));
      expect([...ahead], `t ${t}`).toEqual([]);
      before = drawn;
    }
    expect(before).toBe(0);
  });

  it.each(['toronto', 'new_orleans', 'tokyo', 'accra', 'orbit_aurora', 'grand'])('%s: neighbouring rings differ in colour, and no gum is yellow-green', (city) => {
    const own = new RideWorld(city, kitOf(city)) as unknown as Inside;
    const c = new THREE.Color();
    const hues = Array.from({ length: RING_FLIGHT.count }, (_, k) => {
      own.gums.getColorAt(RING_FLIGHT.count - 1 - k, c);
      return c.getHSL({ h: 0, s: 0, l: 0 }).h;
    });
    for (const h of hues) expect(h < 0.17 || h > 0.38, `hue ${h}`).toBe(true);
    // The first pair and the last wear the two cities' own colours, which always differ.
    for (const k of [0, RING_FLIGHT.count - 2]) expect(Math.abs(hues[k] - hues[k + 1])).toBeGreaterThan(0.04);
    // The Grand Ending's rings visit all five cities.
    if (city === 'grand') expect(new Set(hues.map((h) => h.toFixed(2))).size).toBeGreaterThanOrEqual(7);
  });

  it('turns from one hue to another without a detour where the short way is fine', () => {
    expect(hueBetween(0.5, 0.7, 0)).toBeCloseTo(0.5);
    expect(hueBetween(0.5, 0.7, 0.5)).toBeCloseTo(0.6);
    expect(hueBetween(0.95, 0.05, 0.5) % 1).toBeCloseTo(0, 5);
    // From mint to amber: by way of blue, violet and red.
    expect(hueBetween(0.46, 0.11, 0.5)).toBeCloseTo(0.785);
    expect(hueBetween(0.46, 0.11, 1)).toBeCloseTo(0.11);
  });
});
