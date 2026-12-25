import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildCabSky } from '../src/quest/stage/cabSky';
import { CITY_SKY_TIME } from '../src/quest/stage/skyLook';
import { createPaintedSky, MIRROR_SIZE, paintedSkyUrls, SKY_FACES, SKY_FADE_SEC, skyMirrorUniforms } from '../src/quest/stage/paintedSky';

type Face = ImageBitmap & { url: string; close: ReturnType<typeof vi.fn> };
const faceOf = (url: string) => ({ url, width: 1024, height: 1024, close: vi.fn() }) as unknown as Face;

/** A sky whose pictures arrive when the test says so. */
function rig(withMirror = false) {
  const waiting: { url: string; arrive: () => void; fail: () => void }[] = [];
  const made: Face[] = [];
  const small: Face[] = [];
  const names = new Map<ArrayBuffer, string>();
  const sky = createPaintedSky(
    withMirror ? skyMirrorUniforms : null,
    (url) =>
      new Promise((resolve, reject) => {
        const bytes = new ArrayBuffer(4);
        names.set(bytes, url);
        waiting.push({ url, arrive: () => resolve(bytes), fail: () => reject(new Error('no network')) });
      }),
    async (bytes) => {
      const f = faceOf(names.get(bytes)!);
      made.push(f);
      return f;
    },
    async (faces) => {
      const copies = faces.map((f) => faceOf(`small ${(f as Face).url}`));
      small.push(...copies);
      return copies;
    },
  );
  return { sky, waiting, made, small };
}

afterEach(() => {
  skyMirrorUniforms.uQuestMirror.value = null;
  skyMirrorUniforms.uQuestMirrorOn.value = 0;
  vi.restoreAllMocks();
});

describe('the pictures', () => {
  it('every city, Home and the prologue has its six faces; a place without a sky has none', () => {
    const places = [...Object.keys(CITY_SKY_TIME), 'home', 'prologue'];
    for (const id of places) expect(paintedSkyUrls(id), id).toHaveLength(6);
    expect(paintedSkyUrls('nowhere')).toBeNull();
  });

  it('are square WebP files of 1024 pixels, at most 420 KB a sky', () => {
    const root = join(__dirname, '../src/quest/assets/sky');
    for (const id of readdirSync(root)) {
      let bytes = 0;
      for (const f of SKY_FACES) {
        const b = readFileSync(join(root, id, `${f}.webp`));
        bytes += b.length;
        expect(b.toString('ascii', 0, 4) + b.toString('ascii', 8, 16), `${id}/${f}`).toBe('RIFFWEBPVP8 ');
        expect([b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff], `${id}/${f}`).toEqual([1024, 1024]);
      }
      expect(bytes, id).toBeLessThan(420 * 1024);
    }
  });
});

describe('showing a sky', () => {
  it('comes up softly once all six faces are there, in the order the GPU wants them', async () => {
    const { sky, waiting } = rig();
    const done = sky.show('toronto');
    expect(sky.settled).toBe(false);
    sky.update(10);
    expect(sky.uniforms.uSkyMix.value).toBe(0);
    waiting.forEach((w) => w.arrive());
    await done;
    expect(sky.settled).toBe(true);
    const faces = sky.uniforms.uSky.value!.image as Face[];
    expect(faces.map((f) => /\/(\w\w)[.-]/.exec(f.url)?.[1])).toEqual([...SKY_FACES]);
    sky.update(20);
    expect(sky.uniforms.uSkyMix.value).toBe(0);
    sky.update(20 + SKY_FADE_SEC / 2);
    expect(sky.uniforms.uSkyMix.value).toBeCloseTo(0.5);
    sky.update(20 + SKY_FADE_SEC * 2);
    expect(sky.uniforms.uSkyMix.value).toBe(1);
  });

  it('is there at once when the place is not in view yet', async () => {
    const { sky, waiting } = rig();
    const done = sky.show('tokyo');
    waiting.forEach((w) => w.arrive());
    await done;
    sky.finish();
    expect(sky.uniforms.uSkyMix.value).toBe(1);
  });

  it('with Reduce Motion it is there as soon as it has loaded, though the place keeps no clock', async () => {
    const gradient = { addColorStop: () => undefined };
    const ctx = new Proxy({}, { get: (_t, name) => (String(name).startsWith('create') ? () => gradient : () => undefined), set: () => true });
    const canvas = () => ({ width: 1, height: 1, getContext: () => ctx }) as unknown as HTMLCanvasElement;
    const { sky: painted, waiting } = rig();
    const dome = buildCabSky(canvas, { painted });
    const done = painted.show('home');
    dome.update(0, true);
    expect(painted.uniforms.uSkyMix.value).toBe(0);
    waiting.forEach((w) => w.arrive());
    await done;
    dome.update(0, true);
    expect(painted.uniforms.uSkyMix.value).toBe(1);
    dome.dispose();
  });

  it('a second place asked for meanwhile wins, whichever arrives first, and the first one is let go', async () => {
    const { sky, waiting, made } = rig();
    const first = sky.show('toronto');
    const second = sky.show('accra');
    const [a, b] = [waiting.slice(0, 6), waiting.slice(6)];
    b.forEach((w) => w.arrive());
    await second;
    a.forEach((w) => w.arrive());
    await first;
    expect(sky.id).toBe('accra');
    expect(sky.uniforms.uSky.value!.name).toContain('accra');
    expect(made.filter((f) => f.url.includes('/toronto/')).every((f) => f.close.mock.calls.length === 1)).toBe(true);
    expect(made.filter((f) => f.url.includes('/accra/')).some((f) => f.close.mock.calls.length > 0)).toBe(false);
  });

  it('asking again for the same place loads nothing twice', async () => {
    const { sky, waiting } = rig();
    const done = sky.show('toronto');
    void sky.show('toronto');
    expect(waiting).toHaveLength(6);
    waiting.forEach((w) => w.arrive());
    await done;
    void sky.show('toronto');
    expect(waiting).toHaveLength(6);
  });

  it('one missing face leaves the plain sky, lets the others go and can be tried again', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { sky, waiting, made } = rig();
    const done = sky.show('toronto');
    waiting.forEach((w, i) => (i === 3 ? w.fail() : w.arrive()));
    await done;
    sky.update(1);
    expect(sky.settled).toBe(true);
    expect(sky.uniforms.uSky.value).toBeNull();
    expect(sky.uniforms.uSkyMix.value).toBe(0);
    expect(made).toHaveLength(5);
    expect(made.every((f) => f.close.mock.calls.length === 1)).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    void sky.show('toronto');
    expect(waiting).toHaveLength(12);
  });

  it('leaving a place frees its pictures', async () => {
    const { sky, waiting, made } = rig();
    const done = sky.show('toronto');
    waiting.forEach((w) => w.arrive());
    await done;
    const freed = vi.fn();
    sky.uniforms.uSky.value!.addEventListener('dispose', freed);
    void sky.show(null);
    expect(freed).toHaveBeenCalledTimes(1);
    expect(made.every((f) => f.close.mock.calls.length === 1)).toBe(true);
    expect(sky.uniforms.uSky.value).toBeNull();
    expect(sky.uniforms.uSkyMix.value).toBe(0);
  });
});

describe("the street's copy", () => {
  it('is small, has smaller sizes, comes up with the sky and goes with it', async () => {
    const { sky, waiting, small } = rig(true);
    const done = sky.show('new_orleans');
    waiting.forEach((w) => w.arrive());
    await done;
    const copy = skyMirrorUniforms.uQuestMirror.value!;
    expect(MIRROR_SIZE).toBe(128);
    expect(copy.generateMipmaps).toBe(true);
    expect(sky.uniforms.uSky.value!.generateMipmaps).toBe(false);
    expect(skyMirrorUniforms.uQuestMirrorOn.value).toBe(0);
    sky.finish();
    expect(skyMirrorUniforms.uQuestMirrorOn.value).toBe(1);
    void sky.show(null);
    expect(skyMirrorUniforms.uQuestMirror.value).toBeNull();
    expect(skyMirrorUniforms.uQuestMirrorOn.value).toBe(0);
    expect(small.every((f) => f.close.mock.calls.length === 1)).toBe(true);
  });

  it("a place's own sky never touches the street's", async () => {
    const { sky, waiting } = rig(false);
    const done = sky.show('home');
    waiting.forEach((w) => w.arrive());
    await done;
    sky.finish();
    expect(skyMirrorUniforms.uQuestMirror.value).toBeNull();
    expect(skyMirrorUniforms.uQuestMirrorOn.value).toBe(0);
  });
});
