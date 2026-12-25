// The painted skies: what a place shows in every direction behind its stars, its moon and its skyline.
// Each is six pictures, the faces of a cube, baked by scripts/quest/sky (docs/vr-assets.md). The sky
// dome's own shader reads them in the direction it already has: one texture read, no draw call, no
// new program.
//
// A sky is loaded when its place is mounted and let go when the place changes, so each dome keeps one
// cube at most on the GPU. Until it has loaded, or if it never does, the dome draws its plain gradient.
//
// The city's sky also comes as a small copy with soft smaller sizes (MIRROR_SIZE), which the clean street
// mirrors (streetShader.ts) and takes its ambient colour from.
import * as THREE from 'three';

const FILES = import.meta.glob('../assets/sky/*/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** The faces, in the order WebGL (and three.js) wants them. */
export const SKY_FACES = ['px', 'nx', 'py', 'ny', 'pz', 'nz'] as const;
/** The street's copy of the sky: pixels along a face's edge. Half a megabyte with its smaller sizes. */
export const MIRROR_SIZE = 128;
/** How long a sky that loads while its place is already in view takes to come up (seconds). */
export const SKY_FADE_SEC = 1.2;

/** The six pictures of a place's sky, or null if it has none. */
export function paintedSkyUrls(id: string): string[] | null {
  const urls = SKY_FACES.map((f) => FILES[`../assets/sky/${id}/${f}.webp`]);
  return urls.every(Boolean) ? urls : null;
}

export type SkyFetcher = (url: string) => Promise<ArrayBuffer>;
export type SkyDecoder = (bytes: ArrayBuffer) => Promise<ImageBitmap>;
/** The street's sky, read by every street material (shared by reference), and how much of it is there (0 to 1). */
export const skyMirrorUniforms: { uQuestMirror: THREE.IUniform<THREE.CubeTexture | null>; uQuestMirrorOn: THREE.IUniform<number> } = {
  uQuestMirror: { value: null },
  uQuestMirrorOn: { value: 0 },
};
const fetchBytes: SkyFetcher = (url) =>
  fetch(url).then((r) => {
    if (!r.ok) throw new Error(`${url} answered ${r.status}`);
    return r.arrayBuffer();
  });
const decodeWebp: SkyDecoder | null =
  typeof createImageBitmap === 'function'
    ? (bytes) => createImageBitmap(new Blob([bytes], { type: 'image/webp' }), { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    : null;
/** The same six pictures, small. */
const shrink = (faces: ImageBitmap[]) =>
  Promise.all(faces.map((f) => createImageBitmap(f, { resizeWidth: MIRROR_SIZE, resizeHeight: MIRROR_SIZE, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })));

function cubeOf(faces: ImageBitmap[], name: string, sizes: boolean): THREE.CubeTexture {
  const cube = new THREE.CubeTexture(faces);
  cube.name = name;
  cube.colorSpace = THREE.SRGBColorSpace;
  cube.generateMipmaps = sizes;
  cube.minFilter = sizes ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  cube.magFilter = THREE.LinearFilter;
  cube.needsUpdate = true;
  return cube;
}
function letGo(cube: THREE.CubeTexture | null): void {
  if (!cube) return;
  cube.dispose();
  for (const face of cube.image as ImageBitmap[]) face.close?.();
}

export interface PaintedSky {
  /** What the dome, the stars and the moon's shader read (shared by reference): the cube, and how much of it shows (0 to 1). */
  readonly uniforms: { uSky: THREE.IUniform<THREE.CubeTexture | null>; uSkyMix: THREE.IUniform<number> };
  /** The place whose sky was asked for last. */
  readonly id: string | null;
  /** False while the sky asked for is still loading. */
  readonly settled: boolean;
  /**
   * Asks for a place's sky (null, or a place without one: the plain gradient) and lets the last one go.
   * Resolves once it has loaded or failed; never rejects.
   */
  show(id: string | null): Promise<void>;
  /** Shows a loaded sky at once, without the fade: for a place that is not in view yet. */
  finish(): void;
  /** Once a frame: brings a loaded sky up. */
  update(nowSec: number): void;
  dispose(): void;
}

/** `mirror`: the uniforms that get the small copy (the cab's sky passes the street's; the other places have no street). */
export function createPaintedSky(mirror: typeof skyMirrorUniforms | null = null, fetcher: SkyFetcher = fetchBytes, decode: SkyDecoder | null = decodeWebp, small: typeof shrink = shrink): PaintedSky {
  const uniforms: PaintedSky['uniforms'] = { uSky: { value: null }, uSkyMix: { value: 0 } };
  let id: string | null = null;
  let turn = 0;
  let loading: Promise<void> | null = null;
  /** Its own flag: a load that fails at once has ended before `show` has its promise. */
  let busy = false;
  let shownAt = -1;

  const setMix = (mix: number) => {
    uniforms.uSkyMix.value = mix;
    if (mirror) mirror.uQuestMirrorOn.value = mirror.uQuestMirror.value ? mix : 0;
  };
  const release = () => {
    letGo(uniforms.uSky.value);
    uniforms.uSky.value = null;
    shownAt = -1;
    if (mirror) {
      letGo(mirror.uQuestMirror.value);
      mirror.uQuestMirror.value = null;
    }
    setMix(0);
  };

  const load = async (urls: string[], mine: number) => {
    let faces: ImageBitmap[] = [];
    let copies: ImageBitmap[] = [];
    try {
      if (!decode) throw new Error('this platform cannot decode pictures');
      const parts = await Promise.allSettled(urls.map(async (u) => decode(await fetcher(u))));
      faces = parts.flatMap((p) => (p.status === 'fulfilled' ? [p.value] : []));
      const failed = parts.find((p) => p.status === 'rejected');
      if (failed) throw (failed as PromiseRejectedResult).reason;
      if (mirror) copies = await small(faces);
      if (mine !== turn) throw null;
      // The dome never draws its sky smaller than it is, so that cube has no smaller sizes; a rippled street does.
      uniforms.uSky.value = cubeOf(faces, `quest-painted-sky-${id}`, false);
      if (mirror) mirror.uQuestMirror.value = cubeOf(copies, `quest-sky-mirror-${id}`, true);
    } catch (err) {
      for (const f of [...faces, ...copies]) f.close?.();
      if (err) console.warn(`painted sky: ${id} did not load; the plain sky stays`, err);
    } finally {
      if (mine === turn) {
        loading = null;
        busy = false;
      }
    }
  };

  return {
    uniforms,
    get id() {
      return id;
    },
    get settled() {
      return !busy;
    },
    show(next) {
      if (next === id && (loading || uniforms.uSky.value)) return loading ?? Promise.resolve();
      turn++;
      release();
      id = next;
      const urls = next === null ? null : paintedSkyUrls(next);
      busy = urls !== null;
      loading = urls ? load(urls, turn) : null;
      return loading ?? Promise.resolve();
    },
    finish() {
      if (uniforms.uSky.value) setMix(1);
    },
    update(nowSec) {
      if (!uniforms.uSky.value || uniforms.uSkyMix.value >= 1) return;
      if (shownAt < 0) shownAt = nowSec;
      setMix(Math.min(1, Math.max(0, (nowSec - shownAt) / SKY_FADE_SEC)));
    },
    dispose() {
      turn++;
      loading = null;
      busy = false;
      id = null;
      release();
    },
  };
}
