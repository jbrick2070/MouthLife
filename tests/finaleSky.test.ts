import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/engine/render/models/modelFetch', () => ({ fetchModelTexture: vi.fn(async () => ({ dispose: () => undefined })) }));
vi.mock('../src/engine/render/models/cityKits', () => ({ loadCityKit: vi.fn(async () => null) }));

import { preloadCityEnding, skyStripNow } from '../src/engine/render/models/finaleDriftArt';
import { FINALE_SKIES } from '../src/engine/render/models/finaleSkyStrip';

describe('the painted evening in a finale', () => {
  it('is in memory once the stage has asked for its ending, and only for that city', async () => {
    await preloadCityEnding(0, [], 'ultra');
    expect(skyStripNow(0)).not.toBeNull();
    await preloadCityEnding(2, [], 'medium');
    expect(skyStripNow(2)).not.toBeNull();
    expect(skyStripNow(0)).toBeNull();
  });

  it('is not fetched on the low level', async () => {
    await preloadCityEnding(1, [], 'low');
    expect(skyStripNow(1)).toBeNull();
  });

  it('joins up all round the sky and stays inside its picture', () => {
    for (const sky of Object.values(FINALE_SKIES)) {
      // mirrored copies only meet themselves behind the viewer when there is an even number of them
      expect(sky.repeats % 2).toBe(0);
      expect(sky.from + sky.wide).toBeLessThanOrEqual(1);
    }
  });
});
