import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as gemPaint from '../src/engine/render/models/gemPaint';
import * as modelFetch from '../src/engine/render/models/modelFetch';
import { OrbitalEarthBackdrop } from '../src/engine/render/OrbitalEarthBackdrop';

// Most visits start at Home and never show the opening, so its art waits until it is shown.

afterEach(() => vi.restoreAllMocks());

const OPENING = /dying|star|sample|gold|iron|quartz|molar/i;
const quiet = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 1));
};

function backdrop() {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const painted = [vi.spyOn(gemPaint, 'gemMatcap'), vi.spyOn(gemPaint, 'gemVeils')];
  const asked: string[] = [];
  let online = true;
  vi.spyOn(modelFetch, 'fetchModelTexture').mockImplementation(async (url) => {
    asked.push(url);
    if (!online) throw new Error('offline');
    return new THREE.Texture();
  });
  vi.spyOn(modelFetch, 'fetchModelBytes').mockImplementation(async (url) => {
    asked.push(url);
    throw new Error('offline');
  });
  const earth = new OrbitalEarthBackdrop();
  const crystal = earth.introCrystal;
  return { earth, crystal, painted, asked, setOnline: (on: boolean) => (online = on) };
}

describe("the opening's art", () => {
  it('is neither painted nor fetched at Home, where the coast map is asked for first', async () => {
    const { earth, crystal, painted, asked } = backdrop();
    await earth.loadMap();
    earth.setCosmicIntroState(false);
    await quiet();
    for (const paint of painted) expect(paint).not.toHaveBeenCalled();
    expect(asked[0]).toMatch(/earth_map/);
    expect(asked.filter((url) => OPENING.test(url))).toEqual([]);
    expect(crystal.crystal.parent).toBeNull();
  });

  it('comes when the opening is shown, on a first run or from Home, once its shaders are known to run', async () => {
    for (const firstRun of [true, false]) {
      const { earth, crystal, painted, asked } = backdrop();
      const checked: THREE.Object3D[] = [];
      const ready = async (object: THREE.Object3D) => (checked.push(object), true);
      if (firstRun) earth.setCosmicIntroState(true, 0);
      await earth.loadMap(ready);
      if (!firstRun) earth.setCosmicIntroState(true, 0);
      await quiet();
      for (const paint of painted) expect(paint).toHaveBeenCalledTimes(1);
      expect(checked).toContain(crystal.crystal);
      expect(crystal.crystal.parent).toBe(crystal.group);
      expect(asked.some((url) => /dying/.test(url))).toBe(true);
      vi.restoreAllMocks();
    }
  });

  it('leaves the crystal out where its shader cannot run', async () => {
    const { earth, crystal } = backdrop();
    await earth.loadMap(async (object) => object !== crystal.crystal);
    earth.setCosmicIntroState(true, 0);
    await quiet();
    expect(crystal.crystal.parent).toBeNull();
  });

  it('asks again on a replay for what did not come', async () => {
    const { earth, crystal, asked, setOnline } = backdrop();
    const star = () => (crystal as unknown as { star: THREE.Object3D }).star.visible;
    setOnline(false);
    await earth.loadMap();
    earth.setCosmicIntroState(true, 0);
    await quiet();
    expect(star()).toBe(false);
    const before = asked.length;
    earth.setCosmicIntroState(true, 2);
    await quiet();
    expect(asked, 'not while it shows').toHaveLength(before);
    setOnline(true);
    earth.setCosmicIntroState(false);
    earth.setCosmicIntroState(true, 0);
    await quiet();
    expect(star()).toBe(true);
  });
});
