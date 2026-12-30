import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/engine/render/models/modelFetch', () => ({ fetchModelTexture: vi.fn(async () => ({ dispose: () => undefined })) }));
vi.mock('../src/engine/render/models/cityKits', () => ({ loadCityKit: vi.fn(async () => null) }));

import { FinaleStage3D } from '../src/engine/render/FinaleStage3D';
import { preloadCityEnding, releaseFinaleArt, skyStripNow } from '../src/engine/render/models/finaleDriftArt';
import { FINALE_SKIES } from '../src/engine/render/models/finaleSkyStrip';

describe('the painted evening in a finale', () => {
  it('is in memory once the stage has asked for its ending, and only for that city', async () => {
    await preloadCityEnding(0, [], 'ultra');
    expect(skyStripNow(0)).not.toBeNull();
    await preloadCityEnding(2, [], 'medium');
    expect(skyStripNow(2)).not.toBeNull();
    expect(skyStripNow(0)).toBeNull();
  });

  it('goes when the ending watched from Home is over: no stage comes to let it go', async () => {
    await preloadCityEnding(0, [], 'ultra');
    const strip = skyStripNow(0) as unknown as { dispose: () => void };
    const freed = vi.spyOn(strip, 'dispose');
    releaseFinaleArt();
    expect(freed).toHaveBeenCalledTimes(1);
    expect(skyStripNow(0)).toBeNull();
    // one still on its way is freed as it arrives
    const coming = preloadCityEnding(0, [], 'ultra');
    releaseFinaleArt();
    await coming;
    expect(skyStripNow(0)).toBeNull();
    const main = readFileSync('src/main.ts', 'utf8');
    const done = main.slice(main.indexOf('onDone: () => {', main.indexOf('new CityFinaleOverlay({')));
    const body = done.slice(0, done.indexOf('then();'));
    expect(body.indexOf('overlay.dispose()')).toBeLessThan(body.indexOf('releaseCityKit()'));
    expect(body).toContain('releaseFinaleArt()');
  });

  it('is not fetched on the low level', async () => {
    await preloadCityEnding(1, [], 'low');
    expect(skyStripNow(1)).toBeNull();
  });

  it('comes to a credits city before it appears, or not at all: never in the middle of its flight', async () => {
    const at = <T>(value: T) => ({ value });
    const sky = {
      uTime: at(0), uAurora: at(0), uT: at(0), uRm: at(0), uOverride: at(0), uSun: at(new THREE.Vector4()), uSpace: at(0), uAuroraB: at(new THREE.Color()),
      uStrip: at<unknown>(null), uStripFx: at(new THREE.Vector4()), uSkyH: at(new THREE.Vector4()),
      ...Object.fromEntries(['uSkyC0', 'uSkyC1', 'uSkyC2', 'uSkyC3'].map((k) => [k, at([0, 1, 2, 3, 4].map(() => new THREE.Color()))])),
    };
    const stage = Object.assign(Object.create(FinaleStage3D.prototype), { skyUniforms: sky, skyFor: -1, quality: 'medium', cities: [], water: {} }) as {
      setCreditSky(index: number, alpha: number, t: number): void;
    };
    const shown = () => sky.uStrip.value !== null && sky.uStripFx.value.z > 0;
    await preloadCityEnding(0, [], 'medium');
    expect(skyStripNow(3)).toBeNull();
    stage.setCreditSky(3, 0, 36);
    await preloadCityEnding(3, [], 'medium');
    expect(skyStripNow(3)).not.toBeNull();
    stage.setCreditSky(3, 1, 38);
    expect(shown(), 'late').toBe(false);
    stage.setCreditSky(-1, 0, 11);
    stage.setCreditSky(3, 0, 36);
    stage.setCreditSky(3, 1, 38);
    expect(shown(), 'in time').toBe(true);
  });

  it('joins up all round the sky and stays inside its picture', () => {
    for (const sky of Object.values(FINALE_SKIES)) {
      // mirrored copies only meet themselves behind the viewer when there is an even number of them
      expect(sky.repeats % 2).toBe(0);
      expect(sky.from + sky.wide).toBeLessThanOrEqual(1);
    }
  });
});
