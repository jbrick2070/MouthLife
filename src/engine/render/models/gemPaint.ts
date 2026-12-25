// The enamel crystal's paint, worked out in code: a matcap (what a facet shows for the way it faces) and a
// picture of what is inside the stone. No imports from the rest of the game, so any edition can use it.
//
// The star stands above and behind the crystal, so the matcap is warm along its top edge; the light that
// comes through the stone gathers low on the near side; the rim is thin, cool and bright. The highlight in
// alpha is added over the colour and stays well under white.

import * as THREE from 'three';

export const GEM_MATCAP_PX = 128;
export const GEM_VEIL_PX = 256;
/** The most the highlight may add (linear): bright on sapphire, never white. */
export const GEM_SPEC = 0.34;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const toSrgb = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
const byte = (v: number): number => Math.round(clamp01(v) * 255);

/** The gem's matcap as RGBA bytes (row 0 at the bottom): colour in sRGB, the added highlight in alpha, linear. */
export function gemMatcapPixels(px = GEM_MATCAP_PX): Uint8Array {
  const out = new Uint8Array(px * px * 4);
  const spot = (x: number, y: number, cx: number, cy: number, k: number): number => Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) * k);
  for (let j = 0; j < px; j++) {
    for (let i = 0; i < px; i++) {
      let x = ((i + 0.5) / px) * 2 - 1;
      let y = ((j + 0.5) / px) * 2 - 1;
      const r0 = Math.hypot(x, y);
      if (r0 > 0.999) {
        x /= r0 / 0.999;
        y /= r0 / 0.999;
      }
      const r = Math.min(r0, 0.999);
      // Sapphire: almost black where it faces down and away, clear blue where it faces the light.
      const lit = smooth(-0.75, 0.7, y * 0.8 - x * 0.45);
      let cr = 0.008 + 0.03 * lit;
      let cg = 0.03 + 0.26 * lit;
      let cb = 0.2 + 0.72 * lit;
      // Light that came through the stone, low on the near side, and the sky's own colours from both sides.
      const through = spot(x, y, 0.3, -0.42, 5.5);
      cr += 0.05 * through;
      cg += 0.52 * through;
      cb += 0.8 * through;
      const teal = spot(x, y, -0.72, -0.1, 7);
      cg += 0.3 * teal;
      cb += 0.2 * teal;
      const rose = spot(x, y, 0.72, 0.08, 7);
      cr += 0.3 * rose;
      cg += 0.04 * rose;
      cb += 0.16 * rose;
      // The thin cool rim, and the star's warmth along the top.
      const rim = Math.pow(smooth(0.78, 0.98, r), 1.4);
      cr += 0.5 * rim;
      cg += 0.85 * rim;
      cb += 0.8 * rim;
      const star = smooth(0.34, 0.66, y) * smooth(0.62, 0.92, r);
      cr += (1 - cr) * star;
      cg += (0.52 - cg) * star;
      cb += (0.16 - cb) * star;
      const nz = Math.sqrt(Math.max(0, 1 - x * x - y * y));
      const facing = x * -0.4 + y * 0.5 + nz * 0.768;
      // Besides the round highlight, two upright strips of light: they run across a face as it turns, a shard at a time.
      const strip = (cx: number, half: number): number => Math.pow(1 - smooth(0, half, Math.abs(x - cx)), 2) * (1 - smooth(0.35, 0.8, Math.abs(y - 0.05)));
      const shine = Math.max(smooth(0.95, 0.99, facing), 0.85 * strip(-0.47, 0.07), 0.6 * strip(0.52, 0.06));
      const k = (j * px + i) * 4;
      out[k] = byte(toSrgb(clamp01(cr)));
      out[k + 1] = byte(toSrgb(clamp01(cg)));
      out[k + 2] = byte(toSrgb(clamp01(cb)));
      out[k + 3] = byte(GEM_SPEC * shine);
    }
  }
  return out;
}

/** Noise that repeats every `wx` by `wy` cells, 0..1. */
function noise(x: number, y: number, wx: number, wy: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const h = (i: number, j: number): number => {
    const a = ((i % wx) + wx) % wx;
    const b = ((j % wy) + wy) % wy;
    let v = Math.imul(a + 1, 374761393) ^ Math.imul(b + 1, 668265263) ^ Math.imul(seed + 1, 1274126177);
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967295;
  };
  const fx = x - xi;
  const fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * ux;
  const b = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * ux;
  return a + (b - a) * uy;
}

/**
 * What is inside the stone, as sRGB bytes: `u` once round a rod, `v` up it, both repeating. Curved veils,
 * planes of light with one crisp side, and the ghosts of older points; everything between them is dimmer.
 */
export function gemVeilPixels(px = GEM_VEIL_PX): Uint8Array {
  const out = new Uint8Array(px * px * 4);
  const TAU = Math.PI * 2;
  for (let j = 0; j < px; j++) {
    for (let i = 0; i < px; i++) {
      const u = (i + 0.5) / px;
      const v = (j + 0.5) / px;
      const warp = noise(u * 6, v * 5, 6, 5, 3) - 0.5;
      const warp2 = noise(u * 14, v * 9, 14, 9, 5) - 0.5;
      const cloud = noise(u * 9 + warp * 1.6, v * 6 + warp2, 9, 6, 7) * 0.6 + noise(u * 24 + warp2 * 2, v * 14, 24, 14, 9) * 0.4;
      // Veils: long wisps up the stone, bright where one sheet of noise runs high, with fine grain along them.
      const sheet = noise(u * 10 + v * 2 + warp * 1.2, v * 3 + warp2 * 0.5, 10, 3, 11);
      const grain = noise(u * 40 + v * 8 + warp * 4, v * 7, 40, 7, 13);
      const veil = Math.pow(smooth(0.5, 0.95, sheet), 1.4) * (0.45 + 0.55 * grain);
      const thread = Math.pow(1 - Math.min(1, Math.abs(noise(u * 16 + v * 3 + warp * 2, v * 3, 16, 3, 17) - 0.5) * 16), 2) * cloud;
      // Planes of light: saw-toothed, so each has one crisp side.
      const s1 = u * 3 + v * 2 + warp * 0.12;
      const s2 = u * 4 - v * 3 + warp2 * 0.1;
      const plane = Math.pow(s1 - Math.floor(s1), 5) * 0.8 + Math.pow(s2 - Math.floor(s2), 7) * 0.6;
      // Ghosts of older points: chevrons, one a face.
      const face = Math.abs(((u * 6) % 1) - 0.5) * 2;
      const g = (v + face * 0.07) * 4;
      const ghost = Math.pow(1 - Math.min(1, Math.abs(g - Math.floor(g) - 0.5) * 14), 2) * (0.4 + 0.6 * Math.sin(u * TAU) ** 2);
      const light = 0.3 + 0.24 * cloud + 0.62 * veil + 0.24 * thread + 0.36 * plane + 0.26 * ghost;
      const k = (j * px + i) * 4;
      // The veils are icy, what lies between them a deeper blue.
      const ice = clamp01((light - 0.4) * 1.4);
      out[k] = byte(toSrgb(clamp01(light * (0.62 + 0.38 * ice))));
      out[k + 1] = byte(toSrgb(clamp01(light * (0.8 + 0.2 * ice))));
      out[k + 2] = byte(toSrgb(clamp01(light)));
      out[k + 3] = 255;
    }
  }
  return out;
}

function picture(pixels: Uint8Array, px: number, name: string): THREE.DataTexture {
  const t = new THREE.DataTexture(pixels, px, px, THREE.RGBAFormat);
  t.name = name;
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

let matcap: THREE.DataTexture | null = null;
let veils: THREE.DataTexture | null = null;

/** Both are made once and kept, like the place sky: the prewarm uploads them. */
export function gemMatcap(): THREE.DataTexture {
  return (matcap ??= picture(gemMatcapPixels(), GEM_MATCAP_PX, 'gem-matcap'));
}

export function gemVeils(): THREE.DataTexture {
  if (!veils) {
    veils = picture(gemVeilPixels(), GEM_VEIL_PX, 'gem-veils');
    veils.wrapS = veils.wrapT = THREE.RepeatWrapping;
    veils.anisotropy = 4;
  }
  return veils;
}
