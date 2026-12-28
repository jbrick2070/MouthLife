import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeKit } from '../src/engine/render/models/modelFile';

/**
 * The flat game keeps its own copies of the city files the VR and Apple apps ship, so a repair made in one place has
 * to reach the other. The VR copies differ on purpose in two things only: the light copies (`_far`) have their own
 * light directions, and the portal's tooth has a shade in the lower half of the alpha, which the flat game never reads.
 */
const CITIES = [
  'toronto', 'new_orleans', 'tokyo', 'accra', 'orbit_aurora',
  'geyser_reef', 'prism_vault', 'lantern_canals',
];
const FLAT = 'src/assets/models/cities';
const RIDE = 'src/quest/assets/ride';

/** An `.mlk`'s models as they lie in the file. */
function entries(path: string): Map<string, Buffer> {
  const file = readFileSync(path);
  const listBytes = file.readUInt32LE(4);
  const list = JSON.parse(file.toString('utf8', 8, 8 + listBytes)) as { name: string; offset: number; bytes: number }[];
  const base = Math.ceil((8 + listBytes) / 4) * 4;
  return new Map(list.map((e) => [e.name, file.subarray(base + e.offset, base + e.offset + e.bytes)]));
}

function pixels(path: string): Buffer {
  const pam = spawnSync('dwebp', ['-quiet', path, '-pam', '-o', '-'], { maxBuffer: 1 << 26 }).stdout;
  return pam.subarray(pam.indexOf('ENDHDR\n') + 7);
}

describe("the flat game's copies of the city files", () => {
  it.each(CITIES)('%s: every model has the same full copy as in the VR and Apple apps', (city) => {
    const [flat, ride] = [entries(`${FLAT}/${city}.mlk`), entries(`${RIDE}/${city}.mlk`)];
    const isFull = (name: string) => !name.endsWith('_far');
    const full = [...flat.keys()].filter(isFull).sort();
    expect(full.length).toBeGreaterThan(0);
    expect(full).toEqual([...ride.keys()].filter(isFull).sort());
    expect(full.filter((name) => !ride.get(name)?.equals(flat.get(name)!))).toEqual([]);
  });

  it("tokyo: the pagoda's light copy ends in the turned finial too, not in a lump", () => {
    const { far } = decodeKit(Uint8Array.from(readFileSync(`${FLAT}/tokyo.mlk`)).buffer, 'tokyo').get('tk_pagoda')!;
    expect(far.max[1]).toBeCloseTo(1, 2);
    // Above the roof every height has one radius all the way round the axis.
    const radii = new Map<number, number[]>();
    for (let i = 0; i < far.vertexCount; i++) {
      const [x, y, z] = far.positions.subarray(i * 3, i * 3 + 3);
      if (y > 0.78) radii.set(Math.round(y * 1000), [...(radii.get(Math.round(y * 1000)) ?? []), Math.hypot(x, z)]);
    }
    expect(radii.size).toBeGreaterThanOrEqual(6);
    for (const [height, at] of radii) expect(Math.max(...at) - Math.min(...at), `at ${height}`).toBeLessThan(0.001);
  });

  it.skipIf(spawnSync('dwebp', ['-version']).status !== 0).each(CITIES)('%s: the picture has the same colours and the same window light', (city) => {
    const [flat, ride] = [pixels(`${FLAT}/${city}.webp`), pixels(`${RIDE}/${city}.webp`)];
    expect(flat.length).toBe(2048 * 2048 * 4);
    expect(ride.length).toBe(flat.length);
    let colour = 0;
    let light = 0;
    for (let i = 0; i < flat.length; i += 4) {
      if (flat[i] !== ride[i] || flat[i + 1] !== ride[i + 1] || flat[i + 2] !== ride[i + 2]) colour++;
      // window light is the upper half of the alpha
      if (Math.max(128, flat[i + 3]) !== Math.max(128, ride[i + 3])) light++;
    }
    expect([colour, light], 'pixels that differ in colour, in window light').toEqual([0, 0]);
  });
});
