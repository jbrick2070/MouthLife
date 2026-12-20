// G2: Tatami triplanar micro-relief for the cockpit's painted shell (`street/cab_relief.webp`).
// One 512x512 repeating linear texture shared across every CabPaint material; red and green encode
// tangent-space normal tilt, blue height. Uses a neutral 1x1 fallback until loaded (or if loading fails),
// so shaders never sample a null texture and a missing file leaves today's look unchanged.

import * as THREE from 'three';
import cabReliefUrl from '../assets/street/cab_relief.webp?url';

export const CAB_RELIEF_URL: string = cabReliefUrl;

/** Neutral 1x1 DataTexture (0.502, 0.502, 0.502 = zero tilt) bound before the WebP finishes loading. */
const neutralPixels = new Uint8Array([128, 128, 128, 255]);
const neutralTexture = new THREE.DataTexture(neutralPixels, 1, 1, THREE.RGBAFormat);
neutralTexture.name = 'quest-cab-relief-neutral';
neutralTexture.colorSpace = THREE.NoColorSpace;
neutralTexture.wrapS = THREE.RepeatWrapping;
neutralTexture.wrapT = THREE.RepeatWrapping;
neutralTexture.needsUpdate = true;

const loadedTexture = new THREE.Texture();
loadedTexture.name = 'quest-cab-relief';
loadedTexture.wrapS = THREE.RepeatWrapping;
loadedTexture.wrapT = THREE.RepeatWrapping;
loadedTexture.minFilter = THREE.LinearMipmapLinearFilter;
loadedTexture.magFilter = THREE.LinearFilter;
loadedTexture.anisotropy = 4;
loadedTexture.colorSpace = THREE.NoColorSpace;
loadedTexture.flipY = false;

/** Shared uniform objects referenced by every patched CabPaint material. */
export const cabReliefUniforms: {
  uQuestCabRelief: THREE.IUniform<THREE.Texture>;
  uQuestCabReliefLoaded: THREE.IUniform<number>;
} = {
  uQuestCabRelief: { value: neutralTexture },
  uQuestCabReliefLoaded: { value: 0 },
};

export type CabReliefDecoder = (bytes: ArrayBuffer) => Promise<ImageBitmap>;
const defaultDecoder: CabReliefDecoder | null =
  typeof createImageBitmap === 'function'
    ? (bytes) =>
        createImageBitmap(new Blob([bytes], { type: 'image/webp' }), {
          imageOrientation: 'none',
          premultiplyAlpha: 'none',
          colorSpaceConversion: 'none',
        })
    : null;

let settled = false;
let staged = false;
let loaded = false;
let loading: Promise<void> | null = null;
let disposed = false;

/** Whether the load has settled (with or without the tile). */
export function cabReliefSettled(): boolean {
  return settled || defaultDecoder === null;
}

/** Publishes a previously staged cab relief texture into the shared live uniforms. */
export function publishCabRelief(): void {
  if (!staged || !loadedTexture.image) return;
  cabReliefUniforms.uQuestCabRelief.value = loadedTexture;
  cabReliefUniforms.uQuestCabReliefLoaded.value = 1;
  loaded = true;
}

/** Whether the WebP relief tile loaded cleanly. */
export function cabReliefLoaded(): boolean {
  return loaded;
}

/** The active texture to include in prewarm uploads (returns null if still on neutral fallback). */
export function cabReliefTexture(): THREE.Texture | null {
  return loaded ? loadedTexture : null;
}

/** Loads the cab relief tile once. Never rejects: on failure the cab keeps today's smooth paint. */
export function loadCabRelief(
  fetcher: (url: string) => Promise<ArrayBuffer> = (url) =>
    fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${url} answered ${r.status}`);
      return r.arrayBuffer();
    }),
  decode: CabReliefDecoder | null = defaultDecoder,
  stageOnly = false,
): Promise<void> {
  loading ??= (async () => {
    try {
      if (!decode) throw new Error('this platform cannot decode pictures');
      const prevImg = loadedTexture.image as ImageBitmap | null;
      loadedTexture.image = await decode(await fetcher(CAB_RELIEF_URL));
      prevImg?.close?.();
      loadedTexture.needsUpdate = true;
      staged = true;
      if (!stageOnly) publishCabRelief();
    } catch (err) {
      console.warn('cab relief: its picture did not load; cab paint draws without micro-relief', err);
    } finally {
      settled = true;
    }
  })();
  return loading;
}

/**
 * Disposes both the loaded texture and neutral fallback once.
 * Like plaqueFilm.ts, the cab relief is a shared app-lifetime singleton (no runtime teardown),
 * so this helper is called only by tests or explicit full shutdown.
 */
export function disposeCabRelief(): void {
  if (disposed) return;
  disposed = true;
  (loadedTexture.image as ImageBitmap | null)?.close?.();
  loadedTexture.image = null;
  loadedTexture.dispose();
  neutralTexture.dispose();
}

/** Test-only helper to inspect or reset module load state between unit tests. */
export function resetCabReliefForTest(): void {
  settled = false;
  staged = false;
  loaded = false;
  loading = null;
  disposed = false;
  cabReliefUniforms.uQuestCabRelief.value = neutralTexture;
  cabReliefUniforms.uQuestCabReliefLoaded.value = 0;
}
