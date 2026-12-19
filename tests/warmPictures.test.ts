import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runNow } from '../src/engine/render/models/inSteps';
import { PICTURE_BAND_ROWS, pictureSteps } from '../src/engine/render/models/warm';

class FakeBitmap {
  constructor(readonly width: number, readonly height: number) {}
}

/** What three and WebGL do with a picture, as far as this matters: room or the whole of it, and bands. */
function fakeRenderer() {
  const held = new Map<THREE.Texture, { __version?: number; __webglTexture?: object }>();
  const log: string[] = [];
  const settings = { rowLength: 0, skipRows: 0 };
  let bound: object | null = null;
  const gl = {
    TEXTURE_2D: 1, RGBA: 2, UNSIGNED_BYTE: 3, UNPACK_ROW_LENGTH: 'rowLength', UNPACK_SKIP_ROWS: 'skipRows',
    pixelStorei: (name: 'rowLength' | 'skipRows', value: number) => (settings[name] = value),
    texSubImage2D(_t: number, level: number, x: number, y: number, width: number, height: number, _f: number, _k: number, image: FakeBitmap) {
      expect(bound).not.toBeNull();
      expect({ level, x, width, ...settings }).toEqual({ level: 0, x: 0, width: image.width, rowLength: image.width, skipRows: y });
      log.push(`${y}-${y + height}`);
    },
    generateMipmap: () => log.push('smaller copies'),
  };
  const renderer = {
    capabilities: { maxTextureSize: 4096 },
    properties: { get: (t: THREE.Texture) => held.get(t) ?? (held.set(t, {}), held.get(t)!) },
    state: { bindTexture: (_t: number, texture: object) => (bound = texture), unbindTexture: () => (bound = null) },
    getContext: () => gl,
    initTexture(t: THREE.Texture) {
      const h = renderer.properties.get(t);
      if (h.__version === t.version) return;
      log.push(t.source.dataReady ? 'whole' : 'room');
      h.__version = t.version;
      h.__webglTexture ??= {};
    },
  };
  const tidy = () => expect([bound, settings]).toEqual([null, { rowLength: 0, skipRows: 0 }]);
  return { renderer: renderer as unknown as THREE.WebGLRenderer, log, forget: () => held.clear(), tidy };
}

function pictureOf(width: number, height: number): THREE.Texture {
  const t = new THREE.Texture(new FakeBitmap(width, height) as unknown as ImageBitmap);
  t.needsUpdate = true;
  return t;
}

describe('a picture on its way to the GPU', () => {
  beforeEach(() => void vi.stubGlobal('ImageBitmap', FakeBitmap));
  afterEach(() => void vi.unstubAllGlobals());

  it('goes in bands that cover it once, with the smaller copies made at the end', () => {
    const { renderer, log, tidy } = fakeRenderer();
    const t = pictureOf(512, PICTURE_BAND_ROWS * 2 + 20);
    runNow(pictureSteps(renderer, t));
    const [a, b, c] = [PICTURE_BAND_ROWS, PICTURE_BAND_ROWS * 2, PICTURE_BAND_ROWS * 2 + 20];
    expect(log).toEqual(['room', `0-${a}`, `${a}-${b}`, `${b}-${c}`, 'smaller copies']);
    expect(t.source.dataReady).toBe(true);
    tidy();
    renderer.initTexture(t);
    runNow(pictureSteps(renderer, t));
    expect(log, 'not sent again').toHaveLength(5);
  });

  it('is sent whole later when it was given up half-way, or the graphics were lost meanwhile', () => {
    for (const lost of [false, true]) {
      const { renderer, log, forget, tidy } = fakeRenderer();
      const t = pictureOf(512, PICTURE_BAND_ROWS * 4);
      const job = pictureSteps(renderer, t);
      for (let i = 0; i < 3; i++) job.next();
      if (lost) {
        forget();
        runNow(job);
      } else {
        job.return();
      }
      expect(t.source.dataReady).toBe(true);
      tidy();
      renderer.initTexture(t);
      expect(log.at(-1)).toBe('whole');
    }
  });

  it('is never an empty picture for the ending, which has a renderer of its own and may start half-way', () => {
    const stage = fakeRenderer();
    const ending = fakeRenderer();
    const t = pictureOf(512, PICTURE_BAND_ROWS * 4);
    const job = pictureSteps(stage.renderer, t);
    while (!job.next().done) {
      ending.forget();
      ending.renderer.initTexture(t);
      expect(ending.log.at(-1)).toBe('whole');
    }
    expect(ending.log.length).toBeGreaterThan(3);
    expect(stage.log.filter((step) => step === 'room' || step === 'whole')).toEqual(['room']);
  });

  it('is sent at once when it is small, too large for the device, or no decoded picture', () => {
    for (const t of [pictureOf(64, 64), pictureOf(8192, 8192), new THREE.DataTexture(new Uint8Array(4), 1, 1)]) {
      t.needsUpdate = true;
      const { renderer, log } = fakeRenderer();
      runNow(pictureSteps(renderer, t));
      expect(log).toEqual(['whole']);
    }
  });
});
