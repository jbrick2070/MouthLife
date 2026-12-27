import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { decodeRideKit, type RideKit } from '../src/quest/finale/rideKit';
import { NO_PICTURES } from '../src/quest/finale/ridePictures';
import { paintedNight, type RideSky } from '../src/quest/finale/rideSky';
import { sceneryFor } from '../src/quest/stage/cityAssets';
import { RideWorld } from '../src/quest/finale/RideWorld';

// The flights under their city's own painted sky, the one that is up over its streets.

const BONUS = ['geyser_reef', 'prism_vault', 'lantern_canals'];
const CITIES = ['toronto', 'new_orleans', 'tokyo', 'accra'];
const kitOf = (city: string): RideKit => {
  const b = readFileSync(resolve(__dirname, '../src/quest/assets/ride', `${sceneryFor(city)}.mlk`));
  return { models: decodeRideKit(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer), picture: { width: 4, height: 4 } as unknown as ImageBitmap };
};
const skyOf = (id: string | null) => ({ id, cube: { value: new THREE.CubeTexture() as THREE.CubeTexture | null }, small: { value: new THREE.CubeTexture() as THREE.CubeTexture | null } });
const flight = (city: string, sky: RideSky | null) => {
  const world = new RideWorld(city, kitOf(city), NO_PICTURES, sky);
  const own = world as unknown as { dome: THREE.Mesh; water: THREE.Mesh; city: THREE.Mesh };
  const uniforms = (mesh: THREE.Mesh) => (mesh.material as THREE.ShaderMaterial).uniforms;
  return { world, dome: uniforms(own.dome), water: uniforms(own.water), walls: uniforms(own.city) };
};
const RAD = Math.PI / 180;
const way = (az: number, el: number) => new THREE.Vector3(Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD), -Math.cos(az * RAD) * Math.cos(el * RAD));

describe('the painted sky over the flight', () => {
  it('is read by the dome, and its small copy by the water, as they are on the street', () => {
    const sky = skyOf('toronto');
    const { world, dome, water } = flight('toronto', sky);
    world.step(5, 5);
    for (const u of [dome, water]) expect(u.uPaintedOn.value).toBe(1);
    expect(dome.uPaintedSky.value).toBe(sky.cube.value);
    expect(water.uPaintedSmall.value).toBe(sky.small.value);
  });

  it('is never another place\'s, never half there, and not over the Grand Ending', () => {
    const on = (city: string, sky: RideSky | null) => {
      const { world, dome } = flight(city, sky);
      world.step(5, 5);
      return dome.uPaintedOn.value;
    };
    expect(on('toronto', skyOf('tokyo'))).toBe(0);
    expect(on('toronto', skyOf(null))).toBe(0);
    expect(on('toronto', null)).toBe(0);
    expect(on('toronto', { ...skyOf('toronto'), cube: { value: null } })).toBe(0);
    expect(on('toronto', { ...skyOf('toronto'), small: { value: null } })).toBe(0);
    expect(on('grand', skyOf('orbit_aurora'))).toBe(0);
    expect(on('grand', skyOf('grand'))).toBe(0);
  });

  it('comes and goes with the street\'s', () => {
    const sky = { ...skyOf('accra') };
    const { world, dome, walls } = flight('accra', sky);
    world.step(5, 5);
    const lit = (walls.uHaze.value as THREE.Color).clone();
    const cube = sky.cube.value;
    sky.cube.value = null;
    world.step(5.1, 5.1);
    expect(dome.uPaintedOn.value).toBe(0);
    expect(dome.uPaintedSky.value).toBeNull();
    // What is far away fades into the sky that is there.
    expect((walls.uHaze.value as THREE.Color).equals(lit)).toBe(false);
    sky.cube.value = cube;
    world.step(5.2, 5.2);
    expect(dome.uPaintedOn.value).toBe(1);
    expect((walls.uHaze.value as THREE.Color).equals(lit)).toBe(true);
  });

  it('is gone once the tunnel has the next city\'s sky behind it; a still view keeps it', () => {
    const { world, dome, water } = flight('new_orleans', skyOf('new_orleans'));
    world.step(28.4, 28.4);
    expect(dome.uPaintedOn.value).toBe(1);
    let last = 1;
    for (let t = 28.4; t <= 32; t += 0.1) {
      world.step(t, t);
      expect(dome.uPaintedOn.value).toBeLessThanOrEqual(last);
      // Not before the swirl hides the sky.
      if (dome.uTunnel.value < 1) expect(dome.uPaintedOn.value).toBeGreaterThan(0.95);
      last = dome.uPaintedOn.value;
    }
    for (const t of [32, 34, 36]) {
      world.step(t, t);
      expect(dome.uPaintedOn.value).toBe(0);
      expect(water.uPaintedOn.value).toBe(0);
    }
    world.step(34, 0, 4, 34, true);
    expect(dome.uPaintedOn.value).toBe(1);
  });

  it.each(BONUS)('%s uses its own sky during the flight, even when borrowing the mesh kit', (city) => {
    const sky = skyOf(city);
    const { world, dome } = flight(city, sky);
    world.step(5, 5);
    expect(dome.uPaintedOn.value).toBe(1);
    expect(dome.uPaintedSky.value).toBe(sky.cube.value);
    world.dispose();
  });

  it.each([...CITIES, ...BONUS])('%s: is turned level and the right way round, with its best side ahead', (city) => {
    const { turn } = paintedNight(city)!;
    expect(turn.determinant()).toBeCloseTo(1, 6);
    for (const az of [0, 70, 160, -120]) expect(way(az, 0).applyMatrix3(turn).y).toBeCloseTo(0, 6);
    expect(way(20, 35).applyMatrix3(turn).y).toBeCloseTo(way(20, 35).y, 6);
    // What lies to the right of the way ahead lies to the right in the picture too.
    const ahead = way(0, 0).applyMatrix3(turn);
    const right = way(10, 0).applyMatrix3(turn);
    expect(ahead.x * right.z - ahead.z * right.x).toBeGreaterThan(0.1);
  });

  it('tokyo: has Mount Fuji just left of the way ahead, wherever the painted sky stands it', () => {
    const fuji = Number(/^#define CONE_AZ (\S+)$/m.exec(readFileSync(resolve(__dirname, '../scripts/quest/sky/tokyo.glsl'), 'utf8'))![1]);
    expect(way(-8, 0).applyMatrix3(paintedNight('tokyo')!.turn).distanceTo(way(fuji, 0))).toBeLessThan(1e-6);
  });

  it('shows the station the whole Earth under the way ahead, lit from above left', () => {
    const { turn } = paintedNight('orbit_aurora')!;
    expect(turn.determinant()).toBeCloseTo(1, 6);
    const back = turn.clone().transpose();
    // In the picture: the Earth's middle, and the sun.
    const earth = way(-125, -12).applyMatrix3(back);
    const sun = way(140, 15).applyMatrix3(back);
    expect(earth.z).toBeLessThan(0);
    expect(Math.asin(earth.y) / RAD).toBeLessThan(-35);
    // Its rim (46 degrees from its middle) comes up to the horizon ahead, no higher than ten degrees.
    expect(Math.asin(earth.y) / RAD + 46).toBeGreaterThan(-2);
    expect(Math.asin(earth.y) / RAD + 46).toBeLessThan(10);
    expect(sun.x).toBeLessThan(0);
    expect(sun.y).toBeGreaterThan(0);
  });

  it('stays the street\'s when the flight goes', () => {
    const sky = skyOf('tokyo');
    const gone = vi.fn();
    sky.cube.value!.addEventListener('dispose', gone);
    sky.small.value!.addEventListener('dispose', gone);
    flight('tokyo', sky).world.dispose();
    expect(gone).not.toHaveBeenCalled();
    expect(sky.cube.value).not.toBeNull();
  });
});
