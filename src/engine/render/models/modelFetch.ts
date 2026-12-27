import * as THREE from 'three';

/**
 * Fetches a model's bytes from the game's own files (nothing leaves the device). In the Android and Windows
 * apps these are files inside the package.
 */
export async function fetchModelBytes(url: string): Promise<ArrayBuffer> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`models: ${url} answered ${answer.status}`);
  return answer.arrayBuffer();
}

/** How long a screen that could go on waits for a picture it can do without. */
export const OPTIONAL_PICTURE_MS = 2000;

/**
 * What `coming` brings, or null once `OPTIONAL_PICTURE_MS` have passed: a request that gets neither an answer nor an
 * error must not hold back what is ready. Call it when the rest is there, so a slow connection does not cost the picture.
 * Something that comes after that goes to `late`.
 */
export function inTime<T>(coming: Promise<T | null> | null | undefined, late?: (value: T) => void): Promise<T | null> {
  if (!coming) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    let waiting = true;
    const timer = setTimeout(() => {
      waiting = false;
      resolve(null);
    }, OPTIONAL_PICTURE_MS);
    coming.then(
      (value) => {
        clearTimeout(timer);
        if (waiting) resolve(value);
        else if (value !== null) late?.(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

/**
 * A picture as a texture whose first row is the picture's top row (the model files' UVs run the same way).
 * The browser must not touch it: a city picture's alpha is its window light, so the colours may not be
 * multiplied by it, and a normal map is directions, not colours.
 */
export async function fetchModelTexture(
  url: string, kind: 'colour' | 'normal', resize?: { width: number; height: number }
): Promise<THREE.Texture> {
  const bytes = await fetchModelBytes(url);
  const picture = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }), {
    imageOrientation: 'none',
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
    ...(resize && { resizeWidth: resize.width, resizeHeight: resize.height }),
  });
  const texture = new THREE.Texture(picture);
  texture.flipY = false;
  texture.premultiplyAlpha = false;
  texture.colorSpace = kind === 'colour' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = resize ? 1 : 4;
  texture.needsUpdate = true;
  // The decoded picture is kept until the texture goes: a lost graphics context uploads it again.
  texture.addEventListener('dispose', () => picture.close());
  return texture;
}
