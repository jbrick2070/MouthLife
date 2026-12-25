import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeRideKit, type RideKit } from '../src/quest/finale/rideKit';
import { RING_FLIGHT } from '../src/quest/finale/ridePath';
import { arrivalOf, disposeRidePictures, loadRidePictures, NO_PICTURES } from '../src/quest/finale/ridePictures';
import type { RideSky } from '../src/quest/finale/rideSky';
import { nextLookKey, RideWorld } from '../src/quest/finale/RideWorld';
import { materialTextures } from '../src/quest/stage/prewarm';

// The end of a flight: the tunnel's swirl opens and the next city stands across the water.

const kitOf = (city: string): RideKit => {
  const b = readFileSync(resolve(__dirname, '../src/quest/assets/ride', `${city}.mlk`));
  return { models: decodeRideKit(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer), picture: { width: 4, height: 4 } as unknown as ImageBitmap };
};
const flight = (city: string, arrival: THREE.Texture | null = null, sky: RideSky | null = null) => {
  const world = new RideWorld(city, kitOf(city), { ...NO_PICTURES, arrival }, sky);
  const own = world as unknown as { dome: THREE.Mesh; water: THREE.Mesh };
  return { world, water: own.water, seen: (own.dome.material as THREE.ShaderMaterial).uniforms };
};
/** As the shader has it: how much of the swirl is left so many radians from straight ahead. */
const swirl = (u: Record<string, THREE.IUniform>, out: number) => u.uTunnel.value * Math.min(1, Math.max(0, (out - u.uIris.value) * 3 + 0.5));
/** Half the width of the way through a ring of teeth, a little more than the crowns leave free. */
const HOLE_M = 2.4;

afterEach(() => vi.unstubAllGlobals());

describe('where a flight arrives', () => {
  it('is the next city of the journey; the station\'s flight ends on the Earth, the Grand Ending on its hug', () => {
    expect(['toronto', 'new_orleans', 'tokyo', 'accra', 'orbit_aurora', 'grand', 'nowhere'].map(arrivalOf)).toEqual(['new_orleans', 'tokyo', 'accra', 'orbit_aurora', null, null, null]);
    // Under that city's own sky.
    for (const city of ['toronto', 'new_orleans', 'tokyo', 'accra']) expect(arrivalOf(city)).toBe(nextLookKey(city));
  });

  it('is on the card before take-off, and gone with the flight', () => {
    const picture = new THREE.Texture();
    const gone = vi.fn();
    picture.addEventListener('dispose', gone);
    const { world } = flight('toronto', picture);
    expect(materialTextures(world.root).has(picture)).toBe(true);
    world.dispose();
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('comes up behind the closed swirl, never in the flight before it', () => {
    const { world, seen } = flight('tokyo', new THREE.Texture());
    for (let t = -12; t <= RING_FLIGHT.start + 1; t += 0.5) {
      world.step(t, t);
      expect(seen.uArrive.value, `t ${t}`).toBe(0);
    }
    for (let t = RING_FLIGHT.start + 1; t <= 36; t += 0.05) {
      world.step(t, t);
      if (seen.uArrive.value < 1) expect(swirl(seen, 0), `t ${t}`).toBe(1);
    }
    expect(seen.uArrive.value).toBe(1);
    // Open water where the picture did not load, and nothing new in a still view.
    const bare = flight('tokyo');
    bare.world.step(35, 35);
    expect(bare.seen.uArrive.value).toBe(0);
    world.step(35, 0, 18, 35, true);
    expect(seen.uArrive.value).toBe(0);
    expect(seen.uTunnel.value).toBe(0);
  });

  it('is seen through the last rings: the swirl opens from its middle, faster than the ship comes to them', () => {
    const { world, seen } = flight('new_orleans', new THREE.Texture());
    const lastZ = RING_FLIGHT.firstZ - (RING_FLIGHT.count - 1) * RING_FLIGHT.spacing;
    let before = -Infinity;
    let clear = Infinity;
    for (let t = RING_FLIGHT.start + 1; t <= 36; t += 0.05) {
      world.step(t, t);
      const open = seen.uTunnel.value > 0 ? Math.min(Math.PI, seen.uIris.value) : Math.PI;
      expect(open).toBeGreaterThanOrEqual(before);
      before = open;
      const hole = Math.atan(HOLE_M / Math.max(0.01, world.pose.z - lastZ));
      if (swirl(seen, hole) === 0) clear = Math.min(clear, t);
    }
    // A good second before the last ring, and not before the ship is well inside the tunnel.
    const passed = world.path.timeAtZ(lastZ);
    expect(passed - clear).toBeGreaterThan(1);
    expect(clear).toBeGreaterThan(RING_FLIGHT.start + 2);
    expect(seen.uTunnel.value).toBe(0);
  });

  it('has no sea in the closed tunnel, and has it again as the swirl opens', () => {
    const { world, water, seen } = flight('accra', new THREE.Texture());
    const drawn = (t: number) => (world.step(t, t), water.visible);
    expect(drawn(20)).toBe(true);
    expect(drawn(28)).toBe(true);
    expect(drawn(29.6)).toBe(false);
    expect(drawn(32)).toBe(true);
    expect(drawn(35.5)).toBe(true);
    for (let t = 27; t <= 36; t += 0.05) if (!drawn(t)) expect(swirl(seen, 0), `t ${t}`).toBe(1);
    const station = flight('orbit_aurora');
    for (const t of [5, 28, 29.6, 32, 35.5]) {
      station.world.step(t, t);
      expect(station.water.visible).toBe(false);
    }
  });

  it('is the painted Earth at the end of the station\'s flight', () => {
    const sky: RideSky = { id: 'orbit_aurora', cube: { value: new THREE.CubeTexture() }, small: { value: new THREE.CubeTexture() } };
    const { world, seen } = flight('orbit_aurora', null, sky);
    for (const t of [5, 28.5, 31, 33, 35.9]) {
      world.step(t, t);
      expect(seen.uPaintedOn.value, `t ${t}`).toBe(1);
    }
  });

  it.each(['toronto', 'new_orleans', 'tokyo', 'accra', 'orbit_aurora'])('%s: the swirl turns from this city\'s two lights to the next one\'s, never through yellow-green', (city) => {
    const { world, seen } = flight(city);
    const next = flight(nextLookKey(city));
    next.world.step(5, 5);
    for (const key of ['uAuroraA', 'uAuroraB']) {
      for (let t = 28; t <= 33; t += 0.05) {
        world.step(t, t);
        const { h, s } = (seen[key].value as THREE.Color).getHSL({ h: 0, s: 0, l: 0 });
        expect(h < 0.17 || h > 0.38, `${key} at ${t}: hue ${h}`).toBe(true);
        expect(s).toBeGreaterThan(0.5);
      }
      const arrived = (seen[key].value as THREE.Color).toArray();
      (next.seen[key].value as THREE.Color).toArray().forEach((c, i) => expect(arrived[i]).toBeCloseTo(c, 5));
    }
  });
});

describe('the arrival picture', () => {
  const asked: string[] = [];
  const stub = (ok: boolean) => {
    asked.length = 0;
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (asked.push(String(url)), { ok, status: ok ? 200 : 404, blob: async () => new Blob() })));
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 2048, height: 768, close: vi.fn() })));
  };

  it('is the one of the city asked for, and none is asked for without one', async () => {
    stub(true);
    const pictures = await loadRidePictures('tokyo');
    expect(asked.filter((u) => u.includes('arrival_'))).toEqual([expect.stringContaining('arrival_tokyo')]);
    expect(pictures.arrival).not.toBeNull();
    disposeRidePictures(pictures);
    stub(true);
    expect((await loadRidePictures(null)).arrival).toBeNull();
    expect(asked.some((u) => u.includes('arrival_'))).toBe(false);
  });

  it('may fail without stopping the flight', async () => {
    stub(false);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await loadRidePictures('accra')).toEqual({ faces: null, arrival: null });
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it('that never answers holds the flight back for four seconds at most, and is freed if it comes after all', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let answer = (): void => undefined;
    const close = vi.fn();
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.includes('arrival_')) await new Promise<void>((r) => (answer = r));
      return { ok: true, status: 200, blob: async () => new Blob() };
    });
    vi.stubGlobal('createImageBitmap', async () => ({ width: 2048, height: 768, close }));
    let got: Awaited<ReturnType<typeof loadRidePictures>> | null = null;
    void loadRidePictures('accra').then((p) => (got = p));
    await vi.advanceTimersByTimeAsync(3900);
    expect(got).toBeNull();
    await vi.advanceTimersByTimeAsync(200);
    expect(got).toMatchObject({ arrival: null, faces: { isTexture: true } });
    expect(close).not.toHaveBeenCalled();
    answer();
    await vi.advanceTimersByTimeAsync(10);
    expect(close).toHaveBeenCalledTimes(1);
    disposeRidePictures(got!);
    vi.useRealTimers();
    warn.mockRestore();
  });
});
