// The prize of the whole journey, above Home's globe: a pearly tooth with its roots, and five five-point stars
// in an arch round the crown, one lit for each finished city. The tooth sways; the arch keeps facing the player,
// so how far they have come can be read at any moment.
//
// The tooth's colour and soft shade are in its vertices (scripts/quest/packHomeTooth.mjs), its pearl in a matcap
// made here. Paint and glow have the flags Home already draws with, so no shader program is added.

import * as THREE from 'three';
import vrHomeToothUrl from '../assets/vr/vr_home_tooth.mlp?url';
import { prizeMolarMesh } from '../../config/finale3d';
import { matcapTexture, patchMatcap, type CabPaint } from '../cockpit/cabMaterials';
import { fivePointStar } from '../cockpit/fivePointStar';
import { decodeProp, type PropMesh } from '../stage/propAssets';
import { WHITE_MAP } from '../stage/streetProps';
import { lightMaterial, spotTexture } from './enamelCrystal';
import type { SparkleCuspState } from './homeLayout';

/** Sizes in metres, the origin at the tooth's lowest point. */
export const PRIZE = {
  toothM: 0.15,
  /** The arch: its middle above the tooth's lowest point, its radius, how far in front, and its half angle. */
  archY: 0.099,
  archM: 0.093,
  archAheadM: 0.03,
  archHalfRad: 1.31,
  starM: 0.0185,
  /** Leans its top to the player, who looks up at it. */
  leanRad: 0.4,
  /** The tooth alone leans on, round the middle of its crown, until all five cusps show above one another. */
  toothLeanRad: 0.6,
  /** The finished tooth's wide light, behind the roots at every turn. */
  glowBehindM: -0.09,
} as const;

const STAR_INNER = 0.47;
const STAR_DEEP = 0.34;
/** A lit star: its city's finish in the middle, warm gold at the points, both lifted so no facet looks unlit. An unlit one is dark glass with a lighter edge. */
const LIT_EDGE = new THREE.Color(0xffa91f).multiplyScalar(1.7);
const LIT_MIDDLE_GAIN = 1.3;
const UNLIT_MIDDLE = new THREE.Color(0x16233c);
const UNLIT_EDGE = new THREE.Color(0x5f7fa6);
/** The glow's two tints: gold behind a star, the globe's blue behind the finished tooth. */
const GLOW_TINTS = [0x9a5a14, 0x24598c] as const;
const PEARL_PX = 128;
const GLOW_PX = 64;
/** How far the tooth turns to either side: never so far that its two roots hide behind each other. */
const SWAY_RAD = 0.75;

let loading: Promise<PropMesh | null> | null = null;

/** The tooth's shape: fetched once and kept. Null when it cannot be had; it is asked for again next time. */
export function loadPrizeTooth(): Promise<PropMesh | null> {
  loading ??= fetch(vrHomeToothUrl)
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${vrHomeToothUrl}`);
      return decodeProp(await res.arrayBuffer());
    })
    .catch((err: unknown) => {
      console.warn('home: the prize tooth did not load; keeping its stand-in', err);
      loading = null;
      return null;
    });
  return loading;
}

/** Stands a shape on y = 0, centred, at the prize's height, with the uv the paint reads. */
function fitted(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  g.translate(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2);
  const scale = PRIZE.toothM / (max.y - min.y);
  g.scale(scale, scale, scale);
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
  g.computeBoundingSphere();
  return g;
}

export function buildPrizeTooth(mesh: PropMesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(mesh.positions.slice(), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(mesh.normals.slice(), 3));
  g.setAttribute('color', new THREE.BufferAttribute(mesh.colors.slice(), 3));
  g.setIndex(new THREE.BufferAttribute(mesh.indices.slice(), 1));
  return fitted(g);
}

/** Until the tooth is there: the flat game's own prize crown. */
function buildStandIn(): THREE.BufferGeometry {
  const crown = prizeMolarMesh(36, 8);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(crown.positions), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(crown.normals), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(crown.positions.length).fill(0.94), 3));
  g.setIndex(crown.indices);
  return fitted(g.rotateX(-Math.PI / 2));
}

/** Where star `i` of `n` hangs in the arch, from left to right. */
export function prizeStarAt(i: number, n: number, out = new THREE.Vector3()): THREE.Vector3 {
  const a = n > 1 ? (i / (n - 1) - 0.5) * 2 * PRIZE.archHalfRad : 0;
  return out.set(Math.sin(a) * PRIZE.archM, PRIZE.archY + Math.cos(a) * PRIZE.archM, PRIZE.archAheadM);
}

/** The five stars as one shape: each has ten facets rising to a ridge in the middle, front and back. */
export function buildPrizeStars(states: readonly SparkleCuspState[]): THREE.BufferGeometry {
  const outline = fivePointStar(PRIZE.starM, PRIZE.starM * STAR_INNER);
  const positions: number[] = [];
  const colors: number[] = [];
  const at = new THREE.Vector3();
  const middle = new THREE.Color();
  states.forEach((state, i) => {
    prizeStarAt(i, states.length, at);
    const edge = state.lit ? LIT_EDGE : UNLIT_EDGE;
    if (state.lit) middle.setHex(state.colorHex).multiplyScalar(LIT_MIDDLE_GAIN);
    else middle.copy(UNLIT_MIDDLE);
    for (const side of [1, -1]) {
      for (let k = 0; k < outline.length; k++) {
        const p = outline[k];
        const q = outline[(k + 1) % outline.length];
        const [a, b] = side > 0 ? [p, q] : [q, p];
        positions.push(at.x, at.y, at.z + side * PRIZE.starM * STAR_DEEP, at.x + a.x, at.y + a.y, at.z, at.x + b.x, at.y + b.y, at.z);
        colors.push(middle.r, middle.g, middle.b, edge.r, edge.g, edge.b, edge.r, edge.g, edge.b);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
  g.computeVertexNormals();
  return g;
}

/** A soft light behind each lit star, and a wide one behind the tooth once all are lit. Null when none is. */
export function buildPrizeGlow(states: readonly SparkleCuspState[]): THREE.BufferGeometry | null {
  const spots: Array<{ readonly at: THREE.Vector3; readonly half: number; readonly tint: number }> = [];
  states.forEach((state, i) => {
    if (state.lit) spots.push({ at: prizeStarAt(i, states.length).setZ(PRIZE.archAheadM - PRIZE.starM * STAR_DEEP - 0.001), half: PRIZE.starM * 2.5, tint: 0 });
  });
  if (spots.length === 0) return null;
  if (spots.length === states.length) spots.push({ at: new THREE.Vector3(0, PRIZE.archY - 0.01, PRIZE.glowBehindM), half: 0.21, tint: 1 });
  const g = new THREE.BufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (const { at, half, tint } of spots) {
    const first = positions.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      positions.push(at.x + x * half, at.y + y * half, at.z);
      uvs.push((tint + (x + 1) / 2) / GLOW_TINTS.length, (y + 1) / 2);
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  return g;
}

const byte = (v: number): number => Math.round(THREE.MathUtils.clamp(v, 0, 1) * 255);

/**
 * Pearl as a matcap (row 0 at the bottom): daylight from the upper left, violet shade, the globe's blue from
 * below, and a breath of pink and mint toward the outline. Its white stays under white; only the small window
 * of light in alpha goes near it.
 */
export function pearlMatcapPixels(px = PEARL_PX): Uint8Array {
  const out = new Uint8Array(px * px * 4);
  const c = new THREE.Color();
  const { smoothstep } = THREE.MathUtils;
  const bump = (v: number, at: number, wide: number): number => Math.exp(-(((v - at) / wide) ** 2));
  for (let j = 0; j < px; j++) {
    for (let i = 0; i < px; i++) {
      const x = ((i + 0.5) / px) * 2 - 1;
      const y = ((j + 0.5) / px) * 2 - 1;
      const r = Math.min(0.999, Math.hypot(x, y));
      const nz = Math.sqrt(1 - r * r);
      const lit = smoothstep(x * -0.5 + y * 0.6 + nz * 0.62, -0.45, 0.95);
      const shade = 1 - lit;
      let cr = 0.13 + 0.62 * lit;
      let cg = 0.15 + 0.62 * lit;
      let cb = 0.27 + 0.53 * lit;
      const pink = bump(r, 0.66, 0.16) * (0.35 + 0.65 * lit);
      const mint = bump(r, 0.86, 0.1) * (0.35 + 0.65 * lit);
      cr += 0.05 * pink - 0.07 * mint;
      cg += 0.03 * mint - 0.05 * pink;
      cb += 0.02 * pink + 0.02 * mint;
      const below = smoothstep(-y, 0.25, 1) * smoothstep(r, 0.45, 1);
      cr += 0.02 * below;
      cg += 0.2 * below;
      cb += 0.42 * below;
      const rim = smoothstep(r, 0.86, 1) * (0.25 + 0.3 * shade);
      cr += 0.3 * rim;
      cg += 0.55 * rim;
      cb += 0.75 * rim;
      const window_ = smoothstep(1 - Math.hypot((x + 0.36) * 1.15, (y - 0.42) * 0.8), 0.8, 0.9);
      const strip = smoothstep(1 - Math.hypot((x - 0.55) * 3.2, (y - 0.02) * 0.75), 0.62, 0.9);
      c.setRGB(Math.min(cr, 0.76), Math.min(cg, 0.76), Math.min(cb, 0.8), THREE.LinearSRGBColorSpace).convertLinearToSRGB();
      out.set([byte(c.r), byte(c.g), byte(c.b), byte(0.21 * window_ + 0.06 * strip)], (j * px + i) * 4);
    }
  }
  return out;
}

export interface HomePrize {
  readonly group: THREE.Group;
  /** Sways the tooth and lets the lit stars breathe. Not called with Reduce Motion. */
  step(clockSec: number): void;
  readonly hasModel: boolean;
  dispose(): void;
}

export function createHomePrize(paint: CabPaint, states: readonly SparkleCuspState[]): HomePrize {
  const group = new THREE.Group();
  group.name = 'quest-home-prize';
  group.rotation.x = PRIZE.leanRad;
  const painted = (name: string, matcap: THREE.Texture): THREE.MeshMatcapMaterial => {
    const m = new THREE.MeshMatcapMaterial({ matcap, vertexColors: true, map: WHITE_MAP });
    m.name = name;
    patchMatcap(m, paint.tint, paint.tintMix);
    return m;
  };
  const pearl = matcapTexture(pearlMatcapPixels(), PEARL_PX);

  const tooth = new THREE.Mesh(buildStandIn(), painted('home-prize-tooth', pearl));
  tooth.name = 'quest-home-sparkle-molar';
  // It sways round its own upright line first and leans after (Euler XYZ); the crown's middle stays in the arch's.
  tooth.rotation.x = PRIZE.toothLeanRad;
  tooth.position.set(0, PRIZE.archY * (1 - Math.cos(PRIZE.toothLeanRad)), -PRIZE.archY * Math.sin(PRIZE.toothLeanRad));
  const stars = new THREE.Mesh(buildPrizeStars(states), painted('home-prize-stars', paint.matcaps.gloss));
  stars.name = 'quest-home-prize-stars';
  group.add(tooth, stars);

  const glowGeo = buildPrizeGlow(states);
  const glowTex = glowGeo ? spotTexture(GLOW_TINTS, GLOW_PX, 0.12) : null;
  const glow = glowGeo && glowTex ? new THREE.Mesh(glowGeo, lightMaterial(glowTex)) : null;
  if (glow) {
    glow.name = 'quest-home-prize-glow';
    glow.renderOrder = 2;
    group.add(glow);
  }

  let gone = false;
  let hasModel = false;
  void loadPrizeTooth().then((mesh) => {
    if (gone || !mesh) return;
    tooth.geometry.dispose();
    tooth.geometry = buildPrizeTooth(mesh);
    hasModel = true;
  });

  return {
    group,
    step(clockSec) {
      tooth.rotation.y = SWAY_RAD * Math.sin(clockSec * 0.4);
      if (glow) glow.material.opacity = 0.86 + 0.14 * Math.sin(clockSec * 1.3);
    },
    get hasModel() {
      return hasModel;
    },
    dispose() {
      gone = true;
      for (const m of [tooth, stars, glow]) {
        m?.geometry.dispose();
        m?.material.dispose();
      }
      pearl.dispose();
      glowTex?.dispose();
    },
  };
}
