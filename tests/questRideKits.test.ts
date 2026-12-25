import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { decodeRideKit, RIDE_KIT_URLS, type RideKit } from '../src/quest/finale/rideKit';
import { RIDE_PLACES, type RidePlace } from '../src/quest/finale/rideLayout';
import { RIDE_END_SEC, RING_FLIGHT, type RidePose } from '../src/quest/finale/ridePath';
import { RideWorld } from '../src/quest/finale/RideWorld';
import { vrTourPlaces } from '../src/quest/finale/vrTour';

const CITIES = ['toronto', 'new_orleans', 'tokyo', 'accra', 'orbit_aurora', 'grand'];
const file = (name: string) => resolve(__dirname, '../src/quest/assets/ride', name);
const kitOf = (city: string): RideKit => {
  const b = readFileSync(file(`${city}.mlk`));
  return { models: decodeRideKit(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer), picture: { width: 4, height: 4 } as unknown as ImageBitmap };
};
/** Nothing solid comes nearer the pilot's eye than this (metres): the cockpit's own half width and a little more. */
const CLEAR_M = 1.5;

interface Inside {
  city: THREE.BatchedMesh;
  m: THREE.Matrix4;
  places: { place: RidePlace; reach: number }[];
  setPlace(place: RidePlace, clock: number): void;
}

describe('the VR ending ride: every city', () => {
  it('has a kit and a layout for all five cities and the Grand Ending', () => {
    expect(Object.keys(RIDE_KIT_URLS).sort()).toEqual([...CITIES].sort());
    expect(Object.keys(RIDE_PLACES).sort()).toEqual([...CITIES].sort());
  });

  it.each(CITIES)('%s: the kit holds every model its layout uses, each with a lighter far copy and one picture', (city) => {
    const kit = kitOf(city);
    const allPlaces = [...RIDE_PLACES[city], ...vrTourPlaces(city)];
    for (const name of new Set(allPlaces.map((p) => p.model))) {
      const model = kit.models.get(name);
      expect(model, name).toBeDefined();
      expect(model!.near.uvs, `${name} picture places`).not.toBeNull();
      expect(model!.far.indexCount, `${name} far copy`).toBeLessThan(model!.near.indexCount);
    }
    const head = readFileSync(file(`${city}.webp`)).subarray(0, 12).toString('latin1');
    expect(head.slice(0, 4) + head.slice(8)).toBe('RIFFWEBP');
    // docs/vr-plan.md 5.3: at most 6 MB added per city.
    expect(statSync(file(`${city}.mlk`)).size + statSync(file(`${city}.webp`)).size).toBeLessThan(6_000_000);
  });

  it('tokyo: the pagoda ends in round stacked rings up to its full height, its far copy too', () => {
    const { near, far } = kitOf('tokyo').models.get('tk_pagoda')!;
    for (const [mesh, rings] of [[near, 6], [far, 3]] as const) {
      expect(mesh.max[1]).toBeCloseTo(1, 2);
      // Above the roof every height has one radius all the way round the axis: turned, not a lump.
      const radii = new Map<number, number[]>();
      for (let i = 0; i < mesh.vertexCount; i++) {
        const y = mesh.positions[i * 3 + 1];
        if (y > 0.78) radii.set(Math.round(y * 1000), [...(radii.get(Math.round(y * 1000)) ?? []), Math.hypot(mesh.positions[i * 3], mesh.positions[i * 3 + 2])]);
      }
      for (const at of radii.values()) expect(Math.max(...at) - Math.min(...at)).toBeLessThan(0.001);
      const line = [...radii].sort(([a], [b]) => a - b).map(([, at]) => at[0]);
      expect(line.filter((r, i) => r > (line[i - 1] ?? Infinity) && r > (line[i + 1] ?? Infinity)).length).toBeGreaterThanOrEqual(rings);
    }
  });

  it.each(CITIES)('%s: nothing solid comes within reach of the pilot anywhere on the route', (city) => {
    const kit = kitOf(city);
    const world = new RideWorld(city, kit);
    const inside = world as unknown as Inside;
    const path = world.path;
    const eyes: THREE.Vector3[] = [];
    const pose: RidePose = { x: 0, y: 0, z: 0, yaw: 0, speed: 0 };
    for (let t = path.start; t < RING_FLIGHT.start; t += 0.05) {
      path.at(t, pose);
      eyes.push(new THREE.Vector3(pose.x, pose.y, pose.z));
    }
    const pos = inside.city.geometry.getAttribute('position');
    const index = inside.city.geometry.getIndex()!;
    const tri = new THREE.Triangle();
    const near = new THREE.Vector3();
    const box = new THREE.Box3();
    let closest = { metres: Infinity, model: '' };
    inside.places.forEach(({ place, reach }, i) => {
      const at = new THREE.Vector3(place.x, (place.y ?? 1) + place.size / 2, place.z);
      const by = eyes.filter((e) => e.distanceTo(at) < reach + place.size / 2 + CLEAR_M + 1);
      if (by.length === 0) return;
      inside.setPlace(place, 0);
      const m = inside.m.clone();
      const range = inside.city.getGeometryRangeAt((inside.places[i] as unknown as { nearId: number }).nearId)!;
      const r = range as unknown as { indexStart: number; indexCount: number; start: number; count: number };
      const start = r.indexStart ?? r.start;
      const count = r.indexCount ?? r.count;
      for (let k = start; k < start + count; k += 3) {
        tri.a.fromBufferAttribute(pos, index.getX(k)).applyMatrix4(m);
        tri.b.fromBufferAttribute(pos, index.getX(k + 1)).applyMatrix4(m);
        tri.c.fromBufferAttribute(pos, index.getX(k + 2)).applyMatrix4(m);
        box.setFromPoints([tri.a, tri.b, tri.c]).expandByScalar(CLEAR_M);
        for (const e of by) {
          if (!box.containsPoint(e)) continue;
          const d = tri.closestPointToPoint(e, near).distanceTo(e);
          if (d < closest.metres) closest = { metres: d, model: `${place.model} at ${place.z}` };
        }
      }
    });
    expect(closest.metres, closest.model).toBeGreaterThan(CLEAR_M);
    world.dispose();
  });

  it('steps every city from start to end without a broken number', () => {
    for (const city of CITIES) {
      const world = new RideWorld(city, kitOf(city));
      for (let t = world.path.start; t <= RIDE_END_SEC; t += 0.5) {
        world.step(t, Math.max(0, t - world.path.start));
        expect([...world.root.position.toArray(), ...world.root.quaternion.toArray()].every(Number.isFinite), `${city} at ${t} s`).toBe(true);
      }
      world.hug(1, 40, new THREE.Object3D(), false);
      world.celebrate(50, { won: true, roomShowing: false, still: false });
      expect(world.poke({ origin: { x: 50, y: 50, z: 50 }, direction: { x: 0, y: 1, z: 0 } }, 50)).toBe(false);
      world.dispose();
    }
  });
});
