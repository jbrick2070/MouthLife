import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ARRIVAL_URLS, decodeRideKit, loadArrival, loadCrystalFaces, RIDE_KIT_URLS, type RideKit } from '../src/quest/finale/rideKit';
import { RIDE_PLACES, type RidePlace } from '../src/quest/finale/rideLayout';
import { RIDE_END_SEC, RING_FLIGHT, type RidePose } from '../src/quest/finale/ridePath';
import { RideWorld } from '../src/quest/finale/RideWorld';
import { vrTourPlaces } from '../src/quest/finale/vrTour';
import type { PropMesh } from '../src/quest/stage/propAssets';

const CITIES = ['toronto', 'new_orleans', 'tokyo', 'accra', 'orbit_aurora', 'grand'];
const file = (name: string) => resolve(__dirname, '../src/quest/assets/ride', name);
const kitOf = (city: string): RideKit => {
  const b = readFileSync(file(`${city}.mlk`));
  return { models: decodeRideKit(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer), picture: { width: 4, height: 4 } as unknown as ImageBitmap };
};
/** Nothing solid comes nearer the pilot's eye than this (metres): the cockpit's own half width and a little more. */
const CLEAR_M = 1.5;
/** The share of a model's surface lit from the wrong side: its stored light direction leans over 60 degrees from the way the surface faces. */
const wrongLight = (mesh: PropMesh): number => {
  const [a, b, c, u, v] = Array.from({ length: 5 }, () => new THREE.Vector3());
  const nor = new THREE.Vector3();
  let all = 0;
  let wrong = 0;
  for (let i = 0; i < mesh.indexCount; i += 3) {
    a.fromArray(mesh.positions, mesh.indices[i] * 3);
    b.fromArray(mesh.positions, mesh.indices[i + 1] * 3);
    c.fromArray(mesh.positions, mesh.indices[i + 2] * 3);
    const face = u.subVectors(b, a).cross(v.subVectors(c, a));
    const area = face.length();
    if (area === 0) continue;
    face.divideScalar(area);
    for (let k = 0; k < 3; k++) {
      nor.fromArray(mesh.normals, mesh.indices[i + k] * 3).normalize();
      all += area;
      if (nor.dot(face) < 0.5) wrong += area;
    }
  }
  return wrong / all;
};

interface Inside {
  city: THREE.BatchedMesh;
  m: THREE.Matrix4;
  places: { place: RidePlace; reach: number }[];
  setPlace(place: RidePlace, clock: number): void;
}

/** A WebP's own header: its size, and whether it has see-through parts. */
const webp = (name: string) => {
  const b = readFileSync(file(name));
  expect(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 12)).toBe('RIFFWEBP');
  if (b.toString('latin1', 12, 16) === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3), clear: (b[20] & 0x10) !== 0 };
  expect(b.toString('latin1', 12, 16)).toBe('VP8 ');
  return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff, clear: false };
};

/** Lets the loaders run without a browser: what they fetch, how they read it, and the picture they get. */
const pretendBrowser = (width: number, height: number) => {
  const close = vi.fn();
  const asked: string[] = [];
  const read = vi.fn(async (..._: unknown[]) => ({ width, height, close }));
  vi.stubGlobal('fetch', async (url: string) => (asked.push(url), new Response(new Uint8Array(4))));
  vi.stubGlobal('createImageBitmap', read);
  return { asked, read, close };
};

describe('the VR ending ride: the crystal mountain', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('loads its painted faces foot first, mipmapped, and frees them with the texture', async () => {
    expect(webp('crystal_faces.webp')).toEqual({ width: 512, height: 512, clear: false });
    const { asked, read, close } = pretendBrowser(512, 512);
    const faces = await loadCrystalFaces();
    expect(asked).toEqual([expect.stringMatching(/crystal_faces.*\.webp/)]);
    // Turned over by the browser or by the texture, every crystal would be bright at the foot and dark at the tip.
    expect(read.mock.calls[0][1]).toMatchObject({ imageOrientation: 'none' });
    expect([faces.colorSpace, faces.flipY, faces.generateMipmaps]).toEqual([THREE.SRGBColorSpace, false, true]);
    faces.dispose();
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('the VR ending ride: the city it arrives at', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('has a picture of every city, with a clear sky, inside the download allowance of 6 MB a city', () => {
    const cities = CITIES.filter((c) => c !== 'grand');
    expect(Object.keys(ARRIVAL_URLS).sort()).toEqual([...cities].sort());
    for (const city of cities) {
      expect(webp(`arrival_${city}.webp`), city).toEqual({ width: 2048, height: 768, clear: true });
      const size = ['.mlk', '.webp'].reduce((n, end) => n + statSync(file(`${city}${end}`)).size, statSync(file(`arrival_${city}.webp`)).size);
      expect(size, city).toBeLessThan(6_000_000);
    }
  });

  it('loads it as an upright, mipmapped picture that is freed with its texture, and none for the Grand Ending', async () => {
    const { asked, read, close } = pretendBrowser(2048, 768);
    expect(await loadArrival('grand')).toBeNull();
    expect(asked).toEqual([]);
    const picture = (await loadArrival('accra'))!;
    expect(asked).toEqual([ARRIVAL_URLS.accra]);
    // The clear parts keep their colours: premultiplied, the headset would blend a dark rim round the roofs.
    expect(read.mock.calls[0][1]).toMatchObject({ premultiplyAlpha: 'none' });
    expect([picture.colorSpace, picture.flipY, picture.generateMipmaps, picture.anisotropy]).toEqual([THREE.SRGBColorSpace, false, true, 4]);
    expect(close).not.toHaveBeenCalled();
    picture.dispose();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('says so when the picture cannot be fetched', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }));
    await expect(loadArrival('tokyo')).rejects.toThrow('404');
  });
});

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

  it('tokyo: the pagoda ends in round stacked rings up to its full height, its light copies too', () => {
    const { near, mid, far } = kitOf('tokyo').models.get('tk_pagoda')!;
    for (const [mesh, rings] of [[near, 6], [mid!, 6], [far, 3]] as const) {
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

  // Thinned copies that kept the full models' light directions looked like crumpled glass: up to 54% lit from the wrong side.
  it.each(CITIES)('%s: the light copies take the light from the side they face', (city) => {
    for (const [name, { near, far, mid }] of kitOf(city).models) {
      expect(wrongLight(far), `${name} far copy`).toBeLessThan(0.08);
      if (!mid) continue;
      expect(wrongLight(mid), `${name} middle copy`).toBeLessThan(0.08);
      expect(mid.indexCount, `${name} middle copy`).toBeLessThan(near.indexCount);
    }
  });

  it('has a middle copy for the models whose far copy lost its shape, and round teeth for the rings', () => {
    const middle = (city: string) => [...kitOf(city).models].filter(([, m]) => m.mid).map(([name]) => name);
    expect(middle('toronto')).toEqual(expect.arrayContaining(['glass_tower', 'bank_tower', 'stadium']));
    expect(middle('new_orleans')).toEqual(expect.arrayContaining(['no_bridge', 'no_townhouse', 'no_townhouse_teal', 'no_shotgun', 'neworleans_riverboat']));
    expect(middle('tokyo')).toEqual(expect.arrayContaining(['tk_neon_a', 'tk_pagoda', 'tk_clock']));
    expect(middle('accra')).toEqual(expect.arrayContaining(['ac_gate', 'ac_palm', 'ac_lighthouse']));
    expect(middle('orbit_aurora')).toEqual(expect.arrayContaining(['au_wing', 'au_module', 'au_cupola']));
    for (const city of CITIES) {
      const tooth = kitOf(city).models.get('tooth_hero')!;
      expect(tooth.mid!.indexCount / 3, city).toBeLessThanOrEqual(700);
      expect(tooth.mid!.indexCount, city).toBeGreaterThan(tooth.far.indexCount);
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
