// G1.3: the cab's livery, one 512 x 512 atlas drawn once in code. The gloss paint reads it as its map,
// multiplied over each part's own colour (vertex colours), so it can only darken or keep: panel seams
// and a fine speckle darken, a warning band along the near edge and the paint worn off along the grip
// tape keep the colour at full strength over a slightly darker ground. The shelf top and the sill tops
// have their own regions; every other face samples a white corner (no change), so the whole gloss shell
// stays one draw. The ship's name stands on its own light plate (cabDashFace.ts).
//
// Plain arithmetic into a DataTexture, so it is the same in a test and on the headset.

import * as THREE from 'three';

/** The atlas size (pixels a side). */
export const LIVERY_PX = 512;
/** Where each surface reads the atlas (u0, v0, u1, v1; v up), and the white corner every other face uses. */
export const LIVERY_UV = {
  shelf: { u0: 0, v0: 0.5, u1: 1, v1: 1 },
  sill: { u0: 0, v0: 0.25, u1: 0.5, v1: 0.5 },
  neutral: { u: 0.875, v: 0.125 },
} as const;

/** The ground level of a livery region (the paint a little under full), and the marks over it. */
const GROUND = 0.84;
const SEAM = 0.5;
const MARK = 1;

/** A small deterministic hash in 0..1 (the speckle; the same every run). */
function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * The atlas as RGBA bytes (row 0 at v = 0). Shelf region: the front edge is v1 (the shelf's +y face
 * runs v = 1 at the front), read from the seat with +u to the right and +v ahead.
 */
export function liveryPixels(px = LIVERY_PX): Uint8Array {
  const out = new Uint8Array(px * px * 4);
  const level = new Float32Array(px * px).fill(1);
  const region = (r: { u0: number; v0: number; u1: number; v1: number }, fn: (u: number, v: number, x: number, y: number) => number) => {
    const x0 = Math.round(r.u0 * px);
    const x1 = Math.round(r.u1 * px);
    const y0 = Math.round(r.v0 * px);
    const y1 = Math.round(r.v1 * px);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) level[y * px + x] = fn((x - x0 + 0.5) / (x1 - x0), (y - y0 + 0.5) / (y1 - y0), x, y);
  };
  // The shelf top (1.12 m wide, 0.15 m deep): seams across every 0.16 m and one along it, a slanted
  // warning band along the edge nearest the seat, a worn line behind the grip tape, a fine speckle all over.
  region(LIVERY_UV.shelf, (u, v, x, y) => {
    let l = GROUND - 0.05 * hash(x, y);
    const seamU = Math.abs(((u * 7) % 1) - 0.5) > 0.494;
    const seamV = Math.abs(v - 0.3) < 0.008;
    if (seamU || seamV) l = SEAM;
    if (v > 0.03 && v < 0.15) l = (u * 46 + v * 6) % 1 < 0.5 ? MARK : SEAM;
    // Worn by many gloves: just behind the tape (its back edge is at v 0.68) the dull ground is rubbed
    // back to the paint, in patches that thin out toward the seat.
    const wear = (0.68 - v) / 0.09;
    if (wear > 0 && wear < 1 && hash(x >> 3, y >> 2) * 0.6 + hash(x, y) * 0.4 > 0.3 + wear * 0.55) l = MARK;
    return l;
  });
  // The sill tops (0.8 m long): seams across, speckle.
  region(LIVERY_UV.sill, (u, _v, x, y) => (Math.abs(((u * 5) % 1) - 0.5) > 0.49 ? SEAM : GROUND - 0.05 * hash(x, y)));
  for (let k = 0; k < px * px; k++) {
    const b = Math.round(Math.max(0, Math.min(1, level[k])) * 255);
    out[k * 4] = out[k * 4 + 1] = out[k * 4 + 2] = b;
    out[k * 4 + 3] = 255;
  }
  return out;
}

/** The atlas texture: mipmapped, anisotropic, sRGB (its levels multiply the paint). */
export function liveryTexture(anisotropy = 4, pixels = liveryPixels()): THREE.DataTexture {
  const t = new THREE.DataTexture(pixels, LIVERY_PX, LIVERY_PX, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}
