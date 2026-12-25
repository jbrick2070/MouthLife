import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { decodeRideKit, type RideKit } from '../src/quest/finale/rideKit';
import { CITY_END_Z, RIDE_PLACES, rideIslets, ridePiers, type RidePlace } from '../src/quest/finale/rideLayout';
import { leadingTooth, TOOTH, type LeadPose } from '../src/quest/finale/rideLead';
import { CITY_RIDE, RING_FLIGHT, RidePath, type RidePose } from '../src/quest/finale/ridePath';
import { PEAK, RideWorld } from '../src/quest/finale/RideWorld';
import { CITY_RIDE_WITH_TOUR } from '../src/quest/finale/vrTour';

// Past the city every ending flight crosses a sea of its own, then climbs behind the giant tooth.

const CITIES = ['toronto', 'new_orleans', 'tokyo', 'accra', 'orbit_aurora', 'grand'];
const kitOf = (city: string): RideKit => {
  const b = readFileSync(resolve(__dirname, '../src/quest/assets/ride', `${city}.mlk`));
  return { models: decodeRideKit(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer), picture: { width: 4, height: 4 } as unknown as ImageBitmap };
};
const sea = (city: string) => RIDE_PLACES[city].filter((p) => p.z < CITY_END_Z + 3 && p.z < -114);
const pose = (): RidePose => ({ x: 0, y: 0, z: 0, yaw: 0, speed: 0 });

interface Inside {
  city: THREE.BatchedMesh;
  quay: THREE.Mesh;
  tooth: THREE.InstancedMesh;
  toothMatrix: THREE.Matrix4;
  m: THREE.Matrix4;
  places: { place: RidePlace; nearId: number }[];
  setPlace(place: RidePlace, clock: number): void;
}
/** The corners of a placed model's full copy, in the model's own shares. */
const trianglesOf = (inside: Inside, i: number): { pos: THREE.BufferAttribute; index: THREE.BufferAttribute; from: number; to: number } => {
  const range = inside.city.getGeometryRangeAt(inside.places[i].nearId) as unknown as { start: number; count: number };
  return { pos: inside.city.geometry.getAttribute('position') as THREE.BufferAttribute, index: inside.city.geometry.getIndex()!, from: range.start, to: range.start + range.count };
};

describe('the open water past the city', () => {
  it('is another one in every flight', () => {
    const kinds = CITIES.map((city) => [...new Set(sea(city).filter((p) => p.model !== 'ac_balloon' && p.model !== 'tooth_citizen').map((p) => p.model))].sort().join());
    expect(new Set(kinds).size).toBe(CITIES.length);
  });

  it.each(CITIES)('%s: big things pass near, and nothing nearer than 2 m, however the ships roll', (city) => {
    const world = new RideWorld(city, kitOf(city));
    const inside = world as unknown as Inside;
    const eyes: { t: number; p: THREE.Vector3 }[] = [];
    const at = pose();
    for (let t = 12.5; t < 28; t += 0.1) {
      world.path.at(t, at);
      eyes.push({ t, p: new THREE.Vector3(at.x, at.y, at.z) });
    }
    const nearest = new Map<number, number>();
    const tri = new THREE.Triangle();
    const box = new THREE.Box3();
    const near = new THREE.Vector3();
    inside.places.forEach(({ place }, i) => {
      if (place.z > -114) return;
      const middle = new THREE.Vector3(place.x, (place.y ?? 1) + place.size / 2, place.z);
      const by = eyes.filter((e) => e.p.distanceTo(middle) < place.size * 0.9 + 7);
      if (!by.length) return;
      const own = place.x * 1.7 + place.z * 0.9;
      const lean = [1, -1].map((side) => ((side * Math.PI) / 2 - own) / (place.idle === 'bob' ? 0.8 : 0.4));
      const { pos, index, from, to } = trianglesOf(inside, i);
      for (const clock of place.idle ? lean : [0]) {
        inside.setPlace(place, clock);
        const m = inside.m.clone();
        for (let k = from; k < to; k += 3) {
          tri.a.fromBufferAttribute(pos, index.getX(k)).applyMatrix4(m);
          tri.b.fromBufferAttribute(pos, index.getX(k + 1)).applyMatrix4(m);
          tri.c.fromBufferAttribute(pos, index.getX(k + 2)).applyMatrix4(m);
          box.setFromPoints([tri.a, tri.b, tri.c]).expandByScalar(6);
          for (const e of by) {
            if (!box.containsPoint(e.p)) continue;
            const d = tri.closestPointToPoint(e.p, near).distanceTo(e.p);
            if (d < (nearest.get(i) ?? 6)) nearest.set(i, d);
          }
        }
      }
    });
    expect(Math.min(...nearest.values())).toBeGreaterThan(2);
    expect(nearest.size).toBeGreaterThanOrEqual(city === 'grand' ? 1 : 2);
    world.dispose();
  });

  it('keeps the big things apart: no ship on the rocks, no tree in the sea', () => {
    for (const city of CITIES) {
      const low = sea(city).filter((p) => (p.y ?? 0.9) < 3 && !p.model.startsWith('au_'));
      for (const p of low.filter((q) => q.idle === 'bob')) {
        for (const islet of [...rideIslets(city), PEAK]) expect(Math.hypot(p.x - islet.x, p.z - islet.z), `${city} ${p.model} at ${p.z}`).toBeGreaterThan(islet.foot * 0.8);
        for (const pier of ridePiers(city)) expect(Math.abs(p.x - pier.x) > pier.half || Math.abs(p.z - pier.z) > pier.half, `${city} ${p.model} at ${p.z}`).toBe(true);
      }
      for (const p of low.filter((q) => q.model === 'tk_pagoda' || q.model === 'tk_cherry')) {
        expect(ridePiers(city).some((pier) => Math.abs(p.x - pier.x) < 1 && Math.abs(p.z - pier.z) < 1), `${p.model} at ${p.z}`).toBe(true);
      }
    }
  });

  it.each(CITIES.filter((c) => c !== 'orbit_aurora'))('%s: nothing on the water loses its island or its reflection while it is still drawn', (city) => {
    const world = new RideWorld(city, kitOf(city));
    const { quay, mirror, city: models } = world as unknown as Inside & { mirror: THREE.BatchedMesh };
    let seen = 0;
    // Where the quays and the islands end: what is drawn past there stands in the water itself.
    const shore = new THREE.Box3().setFromObject(quay).min.z;
    for (let t = 20; t < 28.5; t += 0.05) {
      world.step(t, 40 + t);
      if (!models.visible || !RIDE_PLACES[city].some((_p, i) => models.getVisibleAt(i))) continue;
      seen++;
      expect(mirror.visible, `at ${t.toFixed(2)} s`).toBe(true);
      if (RIDE_PLACES[city].some((p, i) => p.z >= shore && models.getVisibleAt(i))) expect(quay.visible, `at ${t.toFixed(2)} s`).toBe(true);
    }
    expect(seen).toBeGreaterThan(100);
    world.dispose();
  });

  it.each(CITIES.filter((c) => c !== 'orbit_aurora'))('%s: the quays are not drawn once all of them are behind the seat, and are back for a new flight', (city) => {
    const world = new RideWorld(city, kitOf(city));
    const { quay } = world as unknown as Inside;
    const box = new THREE.Box3().setFromObject(quay);
    let drawn = true;
    let changes = 0;
    // Up to the rings, with the water still up.
    for (let t = 0; t < RING_FLIGHT.start; t += 0.05) {
      world.step(t, 40 + t);
      if (quay.visible !== drawn) changes++;
      drawn = quay.visible;
      if (drawn) continue;
      const { x, z, yaw } = world.pose;
      for (const cx of [box.min.x, box.max.x]) {
        for (const cz of [box.min.z, box.max.z]) expect((cx - x) * -Math.sin(yaw) + (cz - z) * -Math.cos(yaw), `at ${t.toFixed(2)} s`).toBeLessThan(-20);
      }
    }
    // Gone once, before the rings, and not flickering on the way.
    expect([drawn, changes]).toEqual([false, 1]);
    world.step(2, 46);
    expect(quay.visible).toBe(true);
    world.dispose();
  });

  it("keeps Tokyo's stone islands until they are behind the player", () => {
    const world = new RideWorld('tokyo', kitOf('tokyo'));
    const { quay } = world as unknown as Inside;
    const last = Math.min(...ridePiers('tokyo').map((p) => p.z - p.half));
    world.step(world.path.timeAtZ(last + 1), 40);
    expect(quay.visible).toBe(true);
    world.step(28, 45);
    expect(quay.visible).toBe(false);
    world.dispose();
  });
});

describe.each([['the city flights', CITY_RIDE_WITH_TOUR], ['the Grand Ending', CITY_RIDE]] as const)('the giant tooth in %s', (_name, keys) => {
  const path = new RidePath(keys);
  const tooth = (): LeadPose => ({ ...pose(), size: 0 });
  /** Where its middle is in the player's view: degrees right of and above straight ahead, and metres away. */
  const seen = (t: number) => {
    const ship = path.at(t, pose());
    const o = leadingTooth(t, tooth());
    const [dx, dy, dz] = [o.x - ship.x, o.y + o.size / 2 - ship.y, o.z - ship.z];
    const [c, s] = [Math.cos(ship.yaw), Math.sin(ship.yaw)];
    const deg = 180 / Math.PI;
    return { o, right: Math.atan2(dx * c - dz * s, -(dx * s + dz * c)) * deg, up: Math.atan2(dy, Math.hypot(dx, dz)) * deg, away: Math.hypot(dx, dy, dz) };
  };

  it('leads the way up in the middle of the view, well ahead of the ship', () => {
    for (let t = 22; t < 27.6; t += 0.05) {
      const { right, up, away } = seen(t);
      expect(Math.abs(right), `right at ${t}`).toBeLessThan(17);
      // Under the title, which stands 12 degrees up while the ship climbs (FinalePlaques.ts).
      expect(up, `up at ${t}`).toBeLessThan(t < 25.6 ? 7.5 : 12);
      expect(up, `up at ${t}`).toBeGreaterThan(-6);
      expect(away, `away at ${t}`).toBeGreaterThan(14);
    }
  });

  it('clears the crystals, moves smoothly, and is gone before the ship gets there', () => {
    let last: LeadPose | null = null;
    for (let t = 18; t <= 28; t += 0.05) {
      const { o } = seen(t);
      const far = Math.hypot(o.x - PEAK.x, o.z - PEAK.z) / PEAK.foot;
      const tips = far < 1 ? PEAK.y * (1 - far) ** 1.25 * 1.12 + 1 : 0;
      expect(o.y - tips, `over the crystals at ${t}`).toBeGreaterThan(1.4);
      if (last) expect(Math.hypot(o.x - last.x, o.y - last.y, o.z - last.z) / 0.05).toBeLessThan(24);
      last = { ...o };
    }
    expect(leadingTooth(27.7, tooth()).size).toBe(0);
    expect(path.at(27.7, pose()).z).toBeGreaterThan(leadingTooth(27.7, tooth()).z + 10);
  });
});

it.each(CITIES)('%s: nothing comes between the player and the tooth on the way up', (city) => {
  const world = new RideWorld(city, kitOf(city));
  const inside = world as unknown as Inside;
  const at = pose();
  const looks: { t: number; ray: THREE.Ray; far: number }[] = [];
  for (let t = 21.5; t < 27.6; t += 0.1) {
    world.path.at(t, at);
    const o = leadingTooth(t, { ...pose(), size: 0 });
    const eye = new THREE.Vector3(at.x, at.y, at.z);
    for (const high of [0.2, 0.5, 0.8]) {
      const to = new THREE.Vector3(o.x, o.y + o.size * high, o.z).sub(eye);
      looks.push({ t, far: to.length(), ray: new THREE.Ray(eye, to.normalize()) });
    }
  }
  const hidden = new Set<string>();
  const [a, b, c, hit] = Array.from({ length: 4 }, () => new THREE.Vector3());
  inside.places.forEach(({ place }, i) => {
    const middle = new THREE.Vector3(place.x, (place.y ?? 1) + place.size / 2, place.z);
    const by = looks.filter((l) => l.ray.distanceToPoint(middle) < place.size && l.ray.origin.distanceTo(middle) < l.far + place.size);
    if (!by.length) return;
    const { pos, index, from, to } = trianglesOf(inside, i);
    inside.setPlace(place, 0);
    const m = inside.m.clone();
    for (let k = from; k < to; k += 3) {
      a.fromBufferAttribute(pos, index.getX(k)).applyMatrix4(m);
      b.fromBufferAttribute(pos, index.getX(k + 1)).applyMatrix4(m);
      c.fromBufferAttribute(pos, index.getX(k + 2)).applyMatrix4(m);
      for (const l of by) if (l.ray.intersectTriangle(a, b, c, false, hit) && hit.distanceTo(l.ray.origin) < l.far) hidden.add(`${place.model} at ${place.z.toFixed(0)}, ${l.t.toFixed(1)} s`);
    }
  });
  expect([...hidden]).toEqual([]);
  world.dispose();
});

it('the hug brings the fireworks along and no lit street lamps or lanterns', () => {
  const world = new RideWorld('grand', kitOf('grand'));
  const { shared, sparks } = world as unknown as { shared: { uWave: { value: number } }; sparks: THREE.Mesh };
  const from = sparks.geometry.getAttribute('aFrom');
  const life = sparks.geometry.getAttribute('aLife');
  /** The lamps and lanterns the wave of light has reached (rideShaders.ts: lit from uWave - 2 on). */
  const lit = () => Array.from({ length: life.count }, (_, i) => i).filter((i) => life.getY(i) <= 0 && from.getZ(i) > shared.uWave.value - 2).length;
  world.step(14, 14);
  expect(lit()).toBeGreaterThan(100);
  world.step(34, 57);
  world.hug(1, 57, new THREE.Object3D(), false);
  expect(sparks.visible).toBe(true);
  expect(lit()).toBe(0);
  // The next flight has its lamps again.
  world.step(14, 14);
  expect(lit()).toBeGreaterThan(100);
  world.dispose();
});

it('a touch from the first report does not spin the tooth after the flight is seen again, and it twirls again when touched', () => {
  const world = new RideWorld('toronto', kitOf('toronto'));
  const { toothMatrix, tooth } = world as unknown as Inside;
  const report = { won: true, roomShowing: false, still: false };
  const yaw = () => new THREE.Euler().setFromRotationMatrix(toothMatrix, 'YXZ').y;
  const turnIn = (clock: number, dt: number) => {
    world.celebrate(clock, report);
    const a = yaw();
    world.celebrate(clock + dt, report);
    return Math.abs(Math.atan2(Math.sin(yaw() - a), Math.cos(yaw() - a)));
  };
  const touch = (clock: number) => {
    world.root.updateMatrixWorld(true);
    const middle = new THREE.Vector3(0, 0.5, 0).applyMatrix4(toothMatrix).applyMatrix4(tooth.matrixWorld);
    expect(world.poke({ origin: { x: middle.x, y: middle.y, z: middle.z + 1 }, direction: { x: 0, y: 0, z: -1 } }, clock)).toBe(true);
  };
  const idle = 0.5 / 72;
  world.celebrate(65, report);
  touch(65);
  expect(turnIn(65.1, 1 / 72)).toBeGreaterThan(idle * 4);
  // Watched again and skipped at once: the clock is back at 4 s.
  for (const clock of [4, 4.3, 5]) expect(turnIn(clock, 1 / 72), `at ${clock}`).toBeCloseTo(idle, 4);
  touch(5.1);
  expect(turnIn(5.2, 1 / 72)).toBeGreaterThan(idle * 4);
  world.dispose();
});

it('the tooth stands where it was in the still views', () => {
  const world = new RideWorld('accra', kitOf('accra'));
  const { toothMatrix, tooth } = world as unknown as Inside;
  world.step(25.5, 0, 22, 25.5, true);
  expect(tooth.visible).toBe(true);
  const at = new THREE.Vector3().setFromMatrixPosition(toothMatrix);
  expect(at.distanceTo(new THREE.Vector3(TOOTH.x, TOOTH.y, TOOTH.z))).toBeLessThan(0.01);
  world.dispose();
});

it("City Hall's walls are not pulled into smears where its towers stand apart, and none is left out", () => {
  const kit = kitOf('toronto');
  const mesh = kit.models.get('city_hall')!.near;
  const world = new RideWorld('toronto', kit);
  const inside = world as unknown as Inside;
  const { pos, index, from, to } = trianglesOf(inside, inside.places.findIndex((p) => p.place.open));
  expect(to - from).toBe(mesh.indexCount);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const wide = () => [Math.abs(a.x - b.x), Math.abs(b.x - c.x), Math.abs(c.x - a.x)];
  let stretched = 0;
  for (let k = 0; k < mesh.indexCount; k += 3) {
    a.fromArray(mesh.positions, mesh.indices[k] * 3);
    b.fromArray(mesh.positions, mesh.indices[k + 1] * 3);
    c.fromArray(mesh.positions, mesh.indices[k + 2] * 3);
    if (Math.max(a.y, b.y, c.y) < 0.08) continue; // the plain floor plate may stretch
    const was = wide();
    a.fromBufferAttribute(pos, index.getX(from + k));
    b.fromBufferAttribute(pos, index.getX(from + k + 1));
    c.fromBufferAttribute(pos, index.getX(from + k + 2));
    if (wide().some((w, i) => Math.abs(w - was[i]) > 0.001)) stretched++;
  }
  expect(stretched).toBe(0);
  world.dispose();
});
