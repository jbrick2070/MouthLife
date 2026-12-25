// Travelling to a city in VR: its painted sky is there when the view opens, or comes up softly, never in one frame.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CityTransition } from '../src/quest/panel/victoryModel';
import { CitySkyVeil } from '../src/quest/places/skyVeil';
import { RecenterFade } from '../src/quest/sessionLife';
import { createPaintedSky, skyMirrorUniforms } from '../src/quest/stage/paintedSky';

const FRAME = 1 / 72;
const breathe = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  skyMirrorUniforms.uQuestMirror.value = null;
  skyMirrorUniforms.uQuestMirrorOn.value = 0;
  vi.restoreAllMocks();
});

/** A trip whose sky's six pictures arrive after `loadSec`, run frame by frame as main.ts does. */
async function travel(loadSec: number, { via = 'home', fails = false }: { via?: 'home' | 'report'; fails?: boolean } = {}) {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const arrive: (() => void)[] = [];
  const face = () => ({ close: () => undefined }) as unknown as ImageBitmap;
  const sky = createPaintedSky(
    skyMirrorUniforms,
    () => new Promise((resolve, reject) => arrive.push(() => (fails ? reject(new Error('404')) : resolve(new ArrayBuffer(4))))),
    async () => face(),
    async (faces) => faces.map(face),
  );
  const veil = new RecenterFade();
  const transition = new CityTransition();
  const uploads: { name: string; dark: number }[] = [];
  const dark = () => Math.max(veil.level, transition.level);
  const city = new CitySkyVeil(sky, () => [sky.uniforms.uSky.value, skyMirrorUniforms.uQuestMirror.value], veil, (p) => uploads.push({ name: p.name, dark: dark() }));
  const mount = () => {
    veil.reset();
    void sky.show('accra');
    city.open(true);
  };
  if (via === 'report') {
    transition.start('world_4');
    while (!transition.frame(FRAME));
    mount();
  } else {
    mount();
    veil.trigger();
  }
  const seen: { sec: number; dark: number; mix: number; mirror: number }[] = [];
  let sent = false;
  for (let sec = 0; sec < 4; sec += FRAME) {
    if (!sent && sec >= loadSec) {
      sent = true;
      arrive.forEach((a) => a());
      await breathe();
    }
    if (seen.length > 0) transition.frame(FRAME);
    sky.update(sec);
    city.step(FRAME);
    veil.frame(FRAME, !city.awaitsSky);
    seen.push({ sec, dark: dark(), mix: sky.uniforms.uSkyMix.value, mirror: skyMirrorUniforms.uQuestMirrorOn.value });
  }
  const open = seen.find((f) => f.dark < 1)!;
  const jump = Math.max(...seen.slice(1).map((f, i) => (f.dark < 1 ? Math.abs(f.mix - seen[i].mix) : 0)));
  return { seen, open, jump, uploads };
}

describe('travelling to a city whose sky is still loading', () => {
  for (const via of ['home', 'report'] as const) {
    it(`opens from the ${via} with the whole sky, which went to the GPU in the dark`, async () => {
      const { open, jump, uploads } = await travel(0.3, { via });
      expect(open.sec).toBeGreaterThan(0.29);
      expect(open.sec).toBeLessThan(0.45);
      expect(open.mix).toBe(1);
      expect(open.mirror).toBe(1);
      expect(jump).toBe(0);
      expect(uploads).toEqual([{ name: 'quest-painted-sky-accra', dark: 1 }, { name: 'quest-sky-mirror-accra', dark: 1 }]);
    });
  }

  it('is dark for a second and a half at most, and a later sky comes up softly', async () => {
    const { seen, open, jump } = await travel(2.4);
    expect(open.sec).toBeGreaterThan(1.45);
    expect(open.sec).toBeLessThan(1.6);
    expect(open.mix).toBe(0);
    expect(jump).toBeLessThan(0.02);
    expect(seen.at(-1)!.mix).toBe(1);
  });

  it('opens at once when the sky cannot be had', async () => {
    const { open, uploads } = await travel(0.1, { fails: true });
    expect(open.sec).toBeLessThan(0.2);
    expect(uploads).toEqual([]);
  });

  it('is left alone on the page, over the real room and with a sky that is there', () => {
    const veil = new RecenterFade();
    const sky = { settled: false, finish: vi.fn() };
    const city = new CitySkyVeil(sky, () => [], veil, vi.fn());
    city.open(false);
    expect([city.awaitsSky, veil.level]).toEqual([false, 0]);
    sky.settled = true;
    city.open(true);
    expect([city.awaitsSky, veil.level]).toEqual([false, 0]);
  });

  it('a sky that came while another place was open comes up softly', () => {
    const veil = new RecenterFade();
    const sky = { settled: false, finish: vi.fn() };
    const city = new CitySkyVeil(sky, () => [], veil, vi.fn());
    city.open(true);
    veil.reset();
    sky.settled = true;
    city.step(FRAME);
    expect(sky.finish).not.toHaveBeenCalled();
    expect(city.awaitsSky).toBe(false);
  });

  it('main.ts keeps the veil for it on every way into a city, and cuts no fade short in view', () => {
    const main = readFileSync(join(__dirname, '../src/quest/main.ts'), 'utf8');
    expect(main).toContain("citySky.open(renderer.xr.isPresenting && state.mode !== 'immersive-ar');");
    expect(main).toMatch(/citySky\.step\(rawDt\);\s*const recenterLevel = recenterFade\.frame\(frameDt, calibReady && !citySky\.awaitsSky\);/);
    expect(main.match(/^.*cabSky\.painted\.finish\(\).*$/gm)).toEqual(['  if (cityOutOfView()) cabSky.painted.finish();']);
    // The table view's street follows the sky as well.
    expect(main).toContain('else cabSky.painted.update(renderNowSec);');
  });
});
