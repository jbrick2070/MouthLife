// The plaque's close-up relief on the cab's street (docs/vr-assets.md, `street/plaque_film.webp`): one small
// picture that repeats, read only by the Quest's own copy of the enamel shader (streetShader.ts), only on
// plaque near the eye. Red and green are the surface's tilt, blue its height.
//
// One texture for the app: cities share it and never dispose it. Until it has loaded, or if it never does,
// its strength is 0 and the street draws exactly as it did without it.
import * as THREE from 'three';
import filmUrl from '../assets/street/plaque_film.webp?url';

export const PLAQUE_FILM_URL: string = filmUrl;
/** How strongly the relief shows once loaded, and how many times it repeats in one cartridge unit. */
export const PLAQUE_FILM = { strength: 1, tilesPerUnit: 0.4 } as const;

const texture = new THREE.Texture();
texture.name = 'quest-plaque-film';
texture.wrapS = THREE.RepeatWrapping;
texture.wrapT = THREE.RepeatWrapping;
texture.minFilter = THREE.LinearMipmapLinearFilter;
texture.magFilter = THREE.LinearFilter;
texture.anisotropy = 4;
// Data, not colour; and an ImageBitmap is never flipped, so the picture's rows run along +z.
texture.colorSpace = THREE.NoColorSpace;
texture.flipY = false;

/** The uniforms every street material shares: the picture, and its strength (0 until loaded) with its repeats. */
export const plaqueFilmUniforms: { uQuestFilm: THREE.IUniform<THREE.Texture | null>; uQuestFilmLook: THREE.IUniform<THREE.Vector2> } = {
  uQuestFilm: { value: null },
  uQuestFilmLook: { value: new THREE.Vector2(0, PLAQUE_FILM.tilesPerUnit) },
};

export type FilmDecoder = (bytes: ArrayBuffer) => Promise<ImageBitmap>;
const defaultDecoder: FilmDecoder | null =
  typeof createImageBitmap === 'function'
    ? (bytes) => createImageBitmap(new Blob([bytes], { type: 'image/webp' }), { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    : null;

let settled = false;
let staged = false;
let loading: Promise<void> | null = null;

/** Whether the load has finished, with the picture or without it (a platform that cannot decode one has nothing to wait for). */
export function plaqueFilmSettled(): boolean {
  return settled || defaultDecoder === null;
}

/** Publishes a previously staged plaque relief texture into the shared live uniforms. */
export function publishPlaqueFilm(): void {
  if (!staged || !texture.image) return;
  plaqueFilmUniforms.uQuestFilm.value = texture;
  plaqueFilmUniforms.uQuestFilmLook.value.x = PLAQUE_FILM.strength;
}

/** The loaded picture, for the prewarm's first upload (null without it). */
export function plaqueFilmTexture(): THREE.Texture | null {
  return plaqueFilmUniforms.uQuestFilm.value;
}

/** Loads the picture once. Never rejects: a failure is reported, and plaque then draws without its relief. */
export function loadPlaqueFilm(
  fetcher: (url: string) => Promise<ArrayBuffer> = (url) => fetch(url).then((r) => {
    if (!r.ok) throw new Error(`${url} answered ${r.status}`);
    return r.arrayBuffer();
  }),
  decode: FilmDecoder | null = defaultDecoder,
  stageOnly = false,
): Promise<void> {
  loading ??= (async () => {
    try {
      if (!decode) throw new Error('this platform cannot decode pictures');
      texture.image = await decode(await fetcher(PLAQUE_FILM_URL));
      texture.needsUpdate = true;
      staged = true;
      if (!stageOnly) publishPlaqueFilm();
    } catch (err) {
      console.warn('plaque film: its picture did not load; plaque draws without its relief', err);
    } finally {
      settled = true;
    }
  })();
  return loading;
}

/** Test-only helper to reset module load state between unit tests. */
export function resetPlaqueFilmForTest(): void {
  settled = false;
  staged = false;
  loading = null;
  (texture.image as ImageBitmap | null)?.close?.();
  texture.image = null;
  plaqueFilmUniforms.uQuestFilm.value = null;
  plaqueFilmUniforms.uQuestFilmLook.value.x = 0;
}
