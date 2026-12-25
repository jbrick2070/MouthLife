// G3.2: the street props' shapes (the plan's §5 slot: `shapeFor(kind)`). Each is one BufferGeometry
// with position, normal, aColor (linear vertex colour, the subtle foot darkening baked in) and aUv (the
// textured landmark's picture coordinates; NO_UV, u < 0, on every untextured shape), one
// material slot, origin at the foot, +y up, metres. The generated props come from their compact files
// (propAssets.ts); the no-art city's pylons and every star are built here. Five instanced or merged
// kit shapes at most: lamp (with its bulb as the bulbs' own draw), gate, sugar cubes, wrapped sweet;
// the pylons are procedural.

import * as THREE from 'three';
import type { PropAssets, PropMesh } from './propAssets';
import { fivePointStar } from '../cockpit/fivePointStar';

export type ShapeKind = 'lamp' | 'bulb' | 'gate' | 'crumbCubes' | 'crumbSweet' | 'toronto_watertower' | 'tokyo_vending' | 'neworleans_riverboat' | 'accra_canoe' | 'aurora_satellite';

const ASSET: Record<ShapeKind, keyof PropAssets> = {
  lamp: 'kerb_lamp',
  bulb: 'kerb_lamp_bulb',
  gate: 'district_gate',
  crumbCubes: 'sugar_cubes',
  crumbSweet: 'wrapped_sweet',
  toronto_watertower: 'toronto_watertower',
  tokyo_vending: 'tokyo_vending',
  neworleans_riverboat: 'neworleans_riverboat',
  accra_canoe: 'accra_canoe',
  aurora_satellite: 'aurora_satellite',
};

/** aUv on an untextured shape: u below 0 tells the props' shader to leave the picture out. */
export const NO_UV = -1;

/** A geometry's aUv: the mesh's own UVs, or NO_UV on every vertex. */
function uvAttribute(uvs: Float32Array | null, count: number): THREE.BufferAttribute {
  return new THREE.BufferAttribute(uvs ? uvs.slice() : new Float32Array(count * 2).fill(NO_UV), 2);
}

/** The foot darkening: the lowest FOOT_M (metres, at the shape's own size) shade down to FOOT_SHADE. */
export const FOOT_M = 0.36;
export const FOOT_SHADE = 0.62;

/** A colour's foot darkening for a vertex at local height y (metres at its placed size). */
export function footShade(yM: number): number {
  const t = Math.max(0, Math.min(1, yM / FOOT_M));
  return FOOT_SHADE + (1 - FOOT_SHADE) * t * t * (3 - 2 * t);
}

/**
 * A prop's geometry from its decoded file. `placedScale` is the size it will be drawn at, so the foot
 * darkening covers the same metres whatever the scale (instanced shapes share one scale range). The mask
 * (the gate's banner) rides along as aMask (0..1).
 */
export function propGeometry(mesh: PropMesh, placedScale = 1): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(mesh.positions.slice(), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(mesh.normals.slice(), 3));
  const col = mesh.colors.slice();
  for (let i = 0; i < mesh.vertexCount; i++) {
    const k = footShade((mesh.positions[i * 3 + 1] - mesh.min[1]) * placedScale);
    col[i * 3] *= k;
    col[i * 3 + 1] *= k;
    col[i * 3 + 2] *= k;
  }
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aUv', uvAttribute(mesh.uvs, mesh.vertexCount));
  if (mesh.mask) g.setAttribute('aMask', new THREE.BufferAttribute(Float32Array.from(mesh.mask, (m) => m / 255), 1));
  g.setIndex(new THREE.BufferAttribute(mesh.indices.slice(), 1));
  g.computeBoundingSphere();
  return g;
}

/** Sugar: a warm white (sRGB hex), and how far its grains step down from it. */
export const SUGAR = { white: 0xf3ecdc, grain: 0.16 } as const;

/** The §5 contract's entry: a generated shape's geometry. */
export function shapeFor(kind: ShapeKind, assets: PropAssets, placedScale = 1): THREE.BufferGeometry {
  const g = propGeometry(assets[ASSET[kind]], placedScale);
  if (kind === 'crumbCubes') {
    // The file's grey reads as concrete: sugar is a warm white, each grain a little lighter or darker than the next.
    const white = new THREE.Color(SUGAR.white);
    const [p, col] = [g.getAttribute('position'), g.getAttribute('aColor')];
    const foot = assets.sugar_cubes.min[1];
    for (let i = 0; i < p.count; i++) {
      const grain = Math.abs(Math.sin(p.getX(i) * 127.1 + p.getY(i) * 311.7 + p.getZ(i) * 74.7) * 43758.5) % 1;
      const k = footShade((p.getY(i) - foot) * placedScale) * (1 - SUGAR.grain * grain);
      col.setXYZ(i, white.r * k, white.g * k, white.b * k);
    }
  }
  return g;
}

/** Pylon look: slate body, a lighter collar; the north marker is gold. */
export const PYLON_COLORS = { body: 0x5f7590, collar: 0xa9bcd2, gold: 0xfacc15, goldCollar: 0xfff1b8 } as const;
const PYLON_SIDES = 8;

/**
 * A tapered pylon `height` metres tall: an eight-sided body narrowing from 0.42 m to 0.16 m, a wider
 * collar at 70% of its height, and a flat cap. Vertex colours, flat normals per side.
 */
export function pylonGeometry(height: number, gold: boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const body = new THREE.Color(gold ? PYLON_COLORS.gold : PYLON_COLORS.body);
  const collar = new THREE.Color(gold ? PYLON_COLORS.goldCollar : PYLON_COLORS.collar);
  const ring = (y: number, r: number) => Array.from({ length: PYLON_SIDES }, (_, i) => {
    const a = (i / PYLON_SIDES) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  });
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, color: THREE.Color) => {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a)).normalize();
    for (const v of [a, b, c, a, c, d]) {
      pos.push(v.x, v.y, v.z);
      nor.push(n.x, n.y, n.z);
      const k = footShade(v.y);
      col.push(color.r * k, color.g * k, color.b * k);
    }
  };
  const band = (y0: number, r0: number, y1: number, r1: number, color: THREE.Color) => {
    const lo = ring(y0, r0);
    const hi = ring(y1, r1);
    for (let i = 0; i < PYLON_SIDES; i++) {
      const j = (i + 1) % PYLON_SIDES;
      quad(lo[i], hi[i], hi[j], lo[j], color);
    }
  };
  const r = (y: number) => 0.42 + (0.16 - 0.42) * (y / height);
  const cy = height * 0.7;
  band(0, r(0), cy - 0.25, r(cy - 0.25), body);
  // The collar: out, up, in.
  band(cy - 0.25, r(cy - 0.25), cy - 0.15, r(cy) + 0.16, collar);
  band(cy - 0.15, r(cy) + 0.16, cy + 0.15, r(cy) + 0.16, collar);
  band(cy + 0.15, r(cy) + 0.16, cy + 0.25, r(cy + 0.25), collar);
  band(cy + 0.25, r(cy + 0.25), height, r(height), body);
  // The cap.
  const top = ring(height, r(height));
  const centre = new THREE.Vector3(0, height, 0);
  for (let i = 0; i < PYLON_SIDES; i++) {
    const j = (i + 1) % PYLON_SIDES;
    for (const v of [centre, top[j], top[i]]) {
      pos.push(v.x, v.y, v.z);
      nor.push(0, 1, 0);
      col.push(collar.r, collar.g, collar.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aUv', uvAttribute(null, pos.length / 3));
  g.setIndex(Array.from({ length: pos.length / 3 }, (_, i) => i));
  g.computeBoundingSphere();
  return g;
}

/** The star's inner radius against its outer (the cab's antenna star's proportion). */
export const STAR_INNER = 0.45;
/** The shared star's thickness at its edge, and how far the middle of each face stands out (fractions of its outer radius). */
export const STAR_DEPTH = 0.12;
export const STAR_RISE = 0.3;

/**
 * The one star shape every street star is drawn with (glints, gate keystones, the pylon finial): a
 * five-point star of outer radius 1 from fivePointStar(), extruded STAR_DEPTH and centred on z = 0. Both
 * faces rise to a point in the middle, so each arm is two facets that catch the light differently, as on a
 * badge; with its side walls it reads from in front and behind. 10 outline points.
 */
export function starPropGeometry(): THREE.BufferGeometry {
  const outline = fivePointStar(1, STAR_INNER);
  const h = STAR_DEPTH / 2;
  const pos: number[] = [];
  const nor: number[] = [];
  const push = (x: number, y: number, z: number, n: THREE.Vector3) => {
    pos.push(x, y, z);
    nor.push(n.x, n.y, n.z);
  };
  const front = new THREE.Vector3();
  const back = new THREE.Vector3();
  for (let i = 0; i < 10; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % 10];
    // This facet's lean away from the middle: along the outline edge's outward normal.
    const edge = Math.hypot(b.x - a.x, b.y - a.y);
    const reach = (a.x * b.y - a.y * b.x) / edge;
    front.set((b.y - a.y) / edge, -(b.x - a.x) / edge, reach / STAR_RISE).normalize();
    back.set(front.x, front.y, -front.z);
    // Front fan (counter-clockwise from +z) and back fan (reversed).
    push(0, 0, h + STAR_RISE, front);
    push(a.x, a.y, h, front);
    push(b.x, b.y, h, front);
    push(0, 0, -h - STAR_RISE, back);
    push(b.x, b.y, -h, back);
    push(a.x, a.y, -h, back);
    // The side wall between a and b.
    const n = new THREE.Vector3(b.y - a.y, -(b.x - a.x), 0).normalize();
    push(a.x, a.y, h, n);
    push(a.x, a.y, -h, n);
    push(b.x, b.y, -h, n);
    push(a.x, a.y, h, n);
    push(b.x, b.y, -h, n);
    push(b.x, b.y, h, n);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.computeBoundingSphere();
  return g;
}

/** A unit disc (radius 1 in x and z, at y = 0, facing +y) with its centre's weight in aShade: the contact shadow. */
export function shadowDiscGeometry(segments = 16): THREE.BufferGeometry {
  // The centre, an inner ring at half radius (so the falloff is soft, not a straight fan) and the rim.
  const pos: number[] = [0, 0, 0];
  const shade: number[] = [1];
  for (const [r, k] of [
    [0.5, 0.62],
    [1, 0],
  ]) {
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      shade.push(k);
    }
  }
  const I = (k: number) => 1 + (k % segments);
  const O = (k: number) => 1 + segments + (k % segments);
  const idx: number[] = [];
  for (let i = 0; i < segments; i++) idx.push(0, I(i + 1), I(i), I(i), I(i + 1), O(i + 1), I(i), O(i + 1), O(i));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}
