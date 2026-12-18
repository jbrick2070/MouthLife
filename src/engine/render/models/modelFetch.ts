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

/**
 * A picture as a texture whose first row is the picture's top row (the model files' UVs run the same way).
 * The browser must not touch it: a city picture's alpha is its window light, so the colours may not be
 * multiplied by it, and a normal map is directions, not colours.
 */
export async function fetchModelTexture(url: string, kind: 'colour' | 'normal'): Promise<THREE.Texture> {
  const bytes = await fetchModelBytes(url);
  const picture = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }), {
    imageOrientation: 'none',
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  const texture = new THREE.Texture(picture);
  texture.flipY = false;
  texture.premultiplyAlpha = false;
  texture.colorSpace = kind === 'colour' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  // The decoded picture is kept until the texture goes: a lost graphics context uploads it again.
  texture.addEventListener('dispose', () => picture.close());
  return texture;
}
