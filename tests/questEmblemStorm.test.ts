import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { decodeRideKit } from '../src/quest/finale/rideKit';
import { RideWorld, SIGN } from '../src/quest/finale/RideWorld';
import { CITY_RIDE, RidePath, type RidePose } from '../src/quest/finale/ridePath';
import { looseEmblem, looseOf, STORM, type LooseEmblem } from '../src/quest/finale/rideStorm';
import { CITY_RIDE_WITH_TOUR } from '../src/quest/finale/vrTour';

// The emblem moment of the ending's flight: the city's own emblems whirl round the ship as it flies
// through their wreath. Close enough to be a storm, never at the player's face.

const emblem = (): LooseEmblem => ({ x: 0, y: 0, z: 0, tumble: 0, spin: 0, roll: 0, size: 0 });
const STORMS = [looseOf('maple_leaf'), looseOf('no_trumpet')];
const pose = (): RidePose => ({ x: 0, y: 0, z: 0, yaw: 0, speed: 0 });

describe.each([['the city flights', CITY_RIDE_WITH_TOUR], ['the Grand Ending', CITY_RIDE]] as const)('the emblem storm in %s', (_name, route) => {
  const path = new RidePath(route);
  const pass = path.timeAtZ(SIGN.z);

  it('starts as the ship reaches the wreath', () => {
    expect(path.at(pass, pose()).z).toBeCloseTo(SIGN.z, 3);
    for (const loose of STORMS) {
      for (let i = 0; i < loose.count; i++) {
        expect(looseEmblem(i, loose, -STORM.lead, 3, SIGN, emblem()).size).toBe(0);
        expect(looseEmblem(i, loose, STORM.lasts, 3, SIGN, emblem()).size).toBe(0);
      }
    }
  });

  it('whirls round the ship, and no emblem comes within 2.5 m of the pilot', () => {
    const ship = pose();
    const o = emblem();
    for (const loose of STORMS) {
      let nearest = Infinity;
      for (let since = -STORM.lead; since < STORM.lasts; since += 1 / 60) {
        path.at(pass + since, ship);
        for (const clock of [0.5, 7, 31]) {
          for (let i = 0; i < loose.count; i++) {
            looseEmblem(i, loose, since, clock + since, SIGN, o);
            // An emblem is about its size across: half of that reaches toward the pilot.
            if (o.size > 0) nearest = Math.min(nearest, Math.hypot(o.x - ship.x, o.y - ship.y, o.z - ship.z) - o.size / 2);
          }
        }
      }
      expect(nearest).toBeGreaterThan(2.5);
      expect(nearest).toBeLessThan(4);
    }
  });

  it('has a dozen of them in front of the player at once, on every side, faces toward the player', () => {
    for (const loose of STORMS) {
      for (const since of [1.1, 1.6, 2.1]) {
        const ship = path.at(pass + since, pose());
        let ahead = 0;
        const quarters = new Set<number>();
        for (let i = 0; i < loose.count; i++) {
          const o = looseEmblem(i, loose, since, 9, SIGN, emblem());
          expect(Math.cos(o.tumble) * Math.cos(o.spin)).toBeGreaterThan(0.3);
          if (o.size < 0.3 || o.z > ship.z - 2) continue;
          const off = (Math.atan2(Math.hypot(o.x - ship.x, o.y - ship.y), ship.z - o.z) * 180) / Math.PI;
          if (off > 48) continue;
          ahead++;
          quarters.add((o.x > ship.x ? 1 : 0) + (o.y > ship.y ? 2 : 0));
        }
        expect(ahead).toBeGreaterThanOrEqual(12);
        expect(quarters.size).toBe(4);
      }
    }
  });
});

it('flies fewer of the one heavy emblem', () => {
  expect(looseOf('no_trumpet').count).toBeLessThan(looseOf('maple_leaf').count);
});

describe('the wreath and its storm in the flight itself', () => {
  const data = readFileSync(resolve(__dirname, '../src/quest/assets/ride/accra.mlk'));
  const kit = { models: decodeRideKit(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer), picture: { width: 4, height: 4 } as unknown as ImageBitmap };
  const world = new RideWorld('accra', kit);
  const sign = (world as unknown as { sign: THREE.InstancedMesh }).sign;
  const pass = world.path.timeAtZ(SIGN.z);

  it('draws the wreath alone, then the storm as well, then nothing', () => {
    world.step(pass - 2, 20);
    expect([sign.visible, sign.count]).toEqual([true, SIGN.count]);
    world.step(pass + 0.2, 22);
    expect(sign.count).toBe(SIGN.count + looseOf('gold_star').count);
    world.step(pass + 2, 24);
    expect([sign.visible, sign.count]).toEqual([true, looseOf('gold_star').count]);
    world.step(pass + STORM.lasts + 0.1, 28);
    expect(sign.visible).toBe(false);
  });

  it('lets none go in the still views, with or without motion', () => {
    const still = world.path.timeAtZ(SIGN.z + 20);
    world.step(pass + 1, 23, still);
    expect([sign.visible, sign.count]).toEqual([true, SIGN.count]);
    world.step(pass + 1, 23, still, pass + 1, true);
    expect([sign.visible, sign.count]).toEqual([true, SIGN.count]);
  });
});

it('thins its own copy of the leaf: the kit keeps its light directions for the next ride', () => {
  const data = readFileSync(resolve(__dirname, '../src/quest/assets/ride/toronto.mlk'));
  const kit = { models: decodeRideKit(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer), picture: { width: 4, height: 4 } as unknown as ImageBitmap };
  const leaf = () => (new RideWorld('toronto', kit) as unknown as { sign: THREE.InstancedMesh }).sign.geometry;
  const before = Float32Array.from(kit.models.get('maple_leaf')!.near.normals);
  const first = leaf().getAttribute('normal').array;
  expect(first).not.toEqual(before);
  expect(kit.models.get('maple_leaf')!.near.normals).toEqual(before);
  expect(leaf().getAttribute('normal').array).toEqual(first);
});
