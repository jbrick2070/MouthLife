// The district gates' picture: ivory pillars, blue enamel, gold scrolls (docs/vr-assets.md). The gates are
// drawn in the street props' one batch, whose picture is the city's landmark, so theirs is a second picture
// of the same shader. It is the same in every city: decoded once, shared by all, never closed (a lost
// context uploads it again).

import * as THREE from 'three';
import { decodePropPicture, type PropAssets } from './propAssets';

/** A picture of one texel (linear light, 0 to 255): what a shape without its picture is painted with. */
export function plainMap(name: string, red: number, green: number, blue: number): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([red, green, blue, 255]), 1, 1);
  t.name = name;
  t.needsUpdate = true;
  return t;
}

/**
 * What a gate's u is moved by in the batch: from 2 on, the shader reads the gate's picture. Not 1, because
 * a landmark's own u may be exactly 1.
 */
export const GATE_U = 2;

/** The gate's picture as every street-prop material's uGate: plain ivory until it is there, or if it never comes. */
export const GATE_MAP: { value: THREE.Texture } = { value: plainMap('quest-gate-ivory', 189, 171, 145) };

/** A prop's decoded picture as a map: sRGB, unflipped (glTF UVs), mipmapped, clamped. */
export function propMap(image: ImageBitmap, name: string, anisotropy: number): THREE.Texture {
  const t = new THREE.Texture(image);
  t.name = `quest-prop-map-${name}`;
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

let loading: Promise<void> | null = null;

/** Decodes the gate's picture once; never rejects (a picture that fails leaves the gates plain ivory, with their ribbon). */
export function loadGatePicture(assets: PropAssets, anisotropy: number, decode: typeof decodePropPicture = decodePropPicture): Promise<void> {
  loading ??= decode(assets.district_gate, 'district_gate').then((image) => {
    if (image) GATE_MAP.value = propMap(image, 'district_gate', anisotropy);
  });
  return loading;
}
