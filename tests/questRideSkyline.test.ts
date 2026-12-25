import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { decodeRideKit, type RideKit } from '../src/quest/finale/rideKit';
import type { RidePlace } from '../src/quest/finale/rideLayout';
import type { RidePose } from '../src/quest/finale/ridePath';
import { RideWorld } from '../src/quest/finale/RideWorld';

// The skyline the ending's flight comes in over: buildings that keep their shape and light all the way out.

const kitOf = (city: string): RideKit => {
  const b = readFileSync(resolve(__dirname, '../src/quest/assets/ride', `${city}.mlk`));
  return { models: decodeRideKit(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer), picture: { width: 4, height: 4 } as unknown as ImageBitmap };
};
const pose = (): RidePose => ({ x: 0, y: 0, z: 0, yaw: 0, speed: 0 });

interface Inside {
  city: THREE.BatchedMesh;
  sparks: THREE.Mesh<THREE.InstancedBufferGeometry>;
  shared: { uWave: { value: number } };
  places: { place: RidePlace }[];
}
/** How many corners the city draws for a place now. */
const drawn = (inside: Inside, i: number): number => (inside.city.getGeometryRangeAt(inside.city.getGeometryIdAt(i)) as unknown as { count: number }).count;

describe('the skyline of the ending flight', () => {
  it.each(['toronto', 'new_orleans', 'tokyo', 'accra', 'orbit_aurora', 'grand'])('%s: a building is light far away, keeps its shape in the middle distance, and is full up close', (city) => {
    const kit = kitOf(city);
    const world = new RideWorld(city, kit);
    const inside = world as unknown as Inside;
    const at = pose();
    const seen = { near: 0, middle: 0, far: 0 };
    for (let t = world.path.start; t < 20; t += 0.5) {
      world.step(t, t);
      world.path.at(t, at);
      inside.places.forEach(({ place }, i) => {
        const away = Math.hypot(place.x - at.x, place.z - at.z) - place.size / 2;
        const model = kit.models.get(place.model)!;
        // Behind the ship nothing is looked at, small folk change late, and an opened hall has corners of its own.
        if (place.z > at.z - 1 || place.size < 3) return;
        if (away < 33) {
          expect(drawn(inside, i), `${place.model} at ${away} m`).toBe(model.near.indexCount);
          seen.near++;
        } else if (away > 35 && away < 59 && model.mid) {
          expect(drawn(inside, i), `${place.model} at ${away} m`).toBe(model.mid.indexCount);
          seen.middle++;
        } else if (away > 61) {
          expect(drawn(inside, i), `${place.model} at ${away} m`).toBe(model.far.indexCount);
          seen.far++;
        }
      });
    }
    expect(Math.min(seen.near, seen.middle, seen.far)).toBeGreaterThan(0);
  });

  it.each(['toronto', 'grand'])('%s: the windows light up out to the horizon while the ride sets off, and stay lit', (city) => {
    const world = new RideWorld(city, kitOf(city));
    const inside = world as unknown as Inside;
    const at = pose();
    const setsOff = city === 'grand' ? 1.2 : world.path.start;
    let edge = Infinity;
    for (let t = setsOff; t < 20; t += 0.1) {
      world.step(t, t);
      expect(inside.shared.uWave.value).toBeLessThanOrEqual(edge + 1e-6);
      edge = inside.shared.uWave.value;
      if (t >= setsOff + 5) expect(edge).toBeLessThanOrEqual(world.path.at(t, at).z - 149);
    }
  });

  it('no floating light of the station comes near enough to be a white ball', () => {
    const world = new RideWorld('orbit_aurora', kitOf('orbit_aurora'));
    const sparks = (world as unknown as Inside).sparks.geometry;
    const from = sparks.getAttribute('aFrom');
    const life = sparks.getAttribute('aLife');
    const at = pose();
    let lights = 0;
    let nearest = Infinity;
    for (let i = 0; i < from.count; i++) {
      // Fireworks have a time to be born at; a floating light is always there.
      if (life.getX(i) !== 0 || life.getY(i) !== 0) continue;
      lights++;
      for (let t = world.path.start; t < world.path.duration; t += 0.05) {
        world.path.at(t, at);
        nearest = Math.min(nearest, Math.hypot(from.getX(i) - at.x, from.getY(i) - at.y, from.getZ(i) - at.z));
      }
    }
    expect(lights).toBeGreaterThan(240);
    expect(nearest).toBeGreaterThan(6);
  });
});
