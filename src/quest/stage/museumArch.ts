// Museum Arch Round 2 stage builder for Quest VR (`world_1`, Plaque City remix):
// Implements Fable 5.2 Max's cohesive giant hinged typodont architecture:
// - Mesh A (`museum-playable-enamel`): 4 sculpted hero crowns (Canine 33, Premolars 34 & 35,
//   First Molar 36) with real anatomical crown height (CEJ y = -9.6 .. -7.2), squircle
//   height-of-contour bulge (3.0..3.9 u) opening crisp V-embrasures under a continuous playable lip,
//   virtual anatomical relief A clamped within [-0.16, +0.14] of sampleTerrainHeight, analytical
//   H = K*terrain + A shading normals (ny >= 0.725), 8-point baked cavity AO, frayed shoulder
//   plaque weight in vertex color G (-1 / -1.25 / -1.6 / -2.0), and M-shaped contact ridges with
//   45° beveled zip mouths.
// - Mesh B (`museum-lower-base`): swept multi-zone lower gingiva, lingual floor, ABO-trimmed ivory
//   plaster study cast with recessed brass band, walnut display slab, and lower brass articulator.
// - Mesh C (`museum-lower-gallery-enamel`): 10 matching-scale loftCrown teeth completing the 14-tooth mandible.
// - Mesh D (`museum-upper-enamel`): 14 opposing inverted loftCrown maxillary teeth opened 86° east.
// - Mesh E (`museum-upper-base`): swept upper gingiva, domed hard palate with rugae/raphe/papilla,
//   maxillary ABO ivory cast, and upper brass articulator arm + ringed incisal pin (same gingiva mat).
//
// Strictly Quest-side: 5 meshes, 2 existing materials (enamel + 1 gingiva), 0 new shader programs,
// <= 80k stage triangles, strict +-0.18u ride-height and zip-lane clearance invariants.

import * as THREE from 'three';
import { buildAlleyWalls, sampleTerrainHeight } from '../../engine/physics/CollisionSystem';
import {
  createGingivaMaterial,
  mergeBufferGeometriesSimple,
} from '../../engine/render/CartridgeMeshBuilder';
import { computeToothSeamsX } from '../../engine/render/toothSeams';
import { distancePointToSegmentSq2D } from '../../engine/surface/OralSurfaceGrid';
import type { AABB2D, WorldCartridge } from '../../engine/types';
import {
  buildLowerBaseGeometry,
  buildLowerGalleryEnamelGeometry,
  buildUpperBaseGeometry,
  buildUpperEnamelGeometry,
  buildUpperHingeMatrix,
} from './museumGallery';

/** Worlds that currently support the Museum Arch look toggle (world_1 proof of concept first). */
export const MUSEUM_ARCH_WORLD_IDS: ReadonlySet<string> = new Set(['world_1']);

export function supportsMuseumArch(worldId: string): boolean {
  return MUSEUM_ARCH_WORLD_IDS.has(worldId);
}

/** Return shape matching `buildCartridgeStageGroup` plus table/stage/panel bounds for rig fitting. */
export interface MuseumArchStageBuild {
  readonly group: THREE.Group;
  readonly gingivaMaterials: THREE.ShaderMaterial[];
  /** Lower typodont bounds (lower jaw, plinth, walnut slab, posts) for tabletop fitting. */
  readonly boardBox: THREE.Box3;
  /** Full typodont bounds (including 86°-opened upper jaw) for table depth cue. */
  readonly stageBox: THREE.Box3;
  /** Lower teeth top bounds (used as skylineBox so WorldPanel sits cleanly above the lower arch). */
  readonly panelBox: THREE.Box3;
  dispose(): void;
}

interface HeroCrownSpec {
  readonly id: 'canine' | 'premolar_1' | 'premolar_2' | 'first_molar';
  readonly xMin: number;
  readonly xMax: number;
  readonly nx: number;
  readonly nz: number;
  /** Rim shoulder bulge outside z = 5..27 (buccal +z / lingual -z). */
  readonly rimBuccal: number;
  readonly rimLingual: number;
  /** Height-of-contour bulge outside z = 5..27 (buccal +z / lingual -z). */
  readonly hocBuccal: number;
  readonly hocLingual: number;
  /** Mid-facial CEJ height (buccal / lingual). */
  readonly cejBuccal: number;
  readonly cejLingual: number;
  /** Shading-normal slope gain K applied to terrain height. */
  readonly gainK: number;
  /** Mesial/distal outer bulge beyond playable x = 3..61 to meet M2 (62.2) & Lateral (1.8). */
  readonly westBulge: number;
  readonly eastBulge: number;
  readonly grooveX: number | null;
}

const WORLD1_HERO_CROWNS: readonly HeroCrownSpec[] = [
  {
    id: 'canine',
    xMin: 3.0,
    xMax: 22.0,
    nx: 42,
    nz: 32,
    rimBuccal: 1.5,
    rimLingual: 1.2,
    hocBuccal: 3.8,
    hocLingual: 3.0,
    cejBuccal: -9.6,
    cejLingual: -8.6,
    gainK: 1.9,
    westBulge: 1.2,
    eastBulge: 0,
    grooveX: null,
  },
  {
    id: 'premolar_1',
    xMin: 22.0,
    xMax: 32.0,
    nx: 24,
    nz: 32,
    rimBuccal: 1.6,
    rimLingual: 1.3,
    hocBuccal: 3.4,
    hocLingual: 2.8,
    cejBuccal: -8.6,
    cejLingual: -7.4,
    gainK: 1.35,
    westBulge: 0,
    eastBulge: 0,
    grooveX: null,
  },
  {
    id: 'premolar_2',
    xMin: 32.0,
    xMax: 42.0,
    nx: 24,
    nz: 32,
    rimBuccal: 1.6,
    rimLingual: 1.3,
    hocBuccal: 3.4,
    hocLingual: 2.8,
    cejBuccal: -8.6,
    cejLingual: -7.4,
    gainK: 1.35,
    westBulge: 0,
    eastBulge: 0,
    grooveX: null,
  },
  {
    id: 'first_molar',
    xMin: 42.0,
    xMax: 61.0,
    nx: 44,
    nz: 32,
    rimBuccal: 1.7,
    rimLingual: 1.4,
    hocBuccal: 3.9,
    hocLingual: 3.2,
    cejBuccal: -8.0,
    cejLingual: -7.2,
    gainK: 1.25,
    westBulge: 0,
    eastBulge: 1.2,
    grooveX: 53.0,
  },
];

const PLAY_CENTER_Z = 16.0;
const PLAY_HALF_Z = 11.0; // z in [5.0, 27.0]
const FLANK_RINGS = 12;
const ALLEY_CLEAR_INSET = 0.04;

function isInsideBoxes(boxes: readonly AABB2D[], x: number, z: number): boolean {
  for (const b of boxes) {
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) return true;
  }
  return false;
}

function distOutsidePlayable(boxes: readonly AABB2D[], x: number, z: number): number {
  let best = Infinity;
  for (const b of boxes) {
    const dx = x < b.minX ? b.minX - x : x > b.maxX ? x - b.maxX : 0;
    const dz = z < b.minZ ? b.minZ - z : z > b.maxZ ? z - b.maxZ : 0;
    const d = Math.hypot(dx, dz);
    if (d < best) best = d;
  }
  return best;
}

/** Superellipse envelope along crown width: `env(u) = (1 - |u|^2.6)^(1/2.6)`. */
function rimEnv(u: number): number {
  const a = Math.min(1, Math.abs(u));
  return Math.pow(Math.max(0, 1 - Math.pow(a, 2.6)), 1 / 2.6);
}

/** Anatomical buccal/lingual lobe modulation per tooth class. */
function lobeFactor(crown: HeroCrownSpec, u: number, sideSign: number, x: number): number {
  if (crown.id === 'canine') {
    return sideSign > 0 ? 1.0 + 0.10 * Math.exp(-Math.pow((u + 0.10) / 0.42, 2)) : 1.0;
  }
  if (crown.id === 'premolar_1' || crown.id === 'premolar_2') {
    return sideSign > 0 ? 1.0 + 0.06 * Math.exp(-Math.pow(u / 0.48, 2)) : 1.0;
  }
  if (crown.grooveX !== null) {
    const groove = Math.exp(-Math.pow((x - crown.grooveX) / 1.9, 2));
    return 1.0 - (sideSign > 0 ? 0.22 : 0.16) * groove;
  }
  return 1.0;
}

/** Maps normalized crown table `(u, v) in [-1, 1]^2` to world `(x, z)`. */
function heroTableXZ(crown: HeroCrownSpec, u: number, v: number): [number, number] {
  const cx = 0.5 * (crown.xMin + crown.xMax);
  const halfX = 0.5 * (crown.xMax - crown.xMin);
  const vEnv = rimEnv(v);

  let x = cx + u * halfX;
  if (crown.westBulge > 0 && u < 0) x -= crown.westBulge * u * u * vEnv;
  if (crown.eastBulge > 0 && u > 0) x += crown.eastBulge * u * u * vEnv;

  const sideSign = v >= 0 ? 1 : -1;
  const sRim = (sideSign >= 0 ? crown.rimBuccal : crown.rimLingual) * lobeFactor(crown, u, sideSign, x);
  const z = PLAY_CENTER_Z + v * (PLAY_HALF_Z + sRim * rimEnv(u));
  return [x, z];
}

/**
 * Virtual anatomical occlusal relief field `A(x, z)` (amplitude up to ~0.45 u) that shapes both
 * subtle micro-elevation (`clamp(0.38*A + dips, -0.16, +0.14)`) and analytical shading normals
 * (`H = K*terrain + A`) so the four crowns read with unmistakable anatomical cusps, triangular
 * ridges, marginal ridges, canine cingulum & fossae — without ever violating `+-0.18u` ride height.
 */
function virtualAnatomyRelief(crown: HeroCrownSpec, x: number, z: number): number {
  let A = 0;

  // 1. Marginal ridges: +0.30 crest sitting 1.3 u inside each mesial/distal contact boundary
  const dWest = x - crown.xMin;
  const dEast = crown.xMax - x;
  const inZ = Math.max(0, 1 - Math.pow((z - PLAY_CENTER_Z) / 11.2, 4));
  A += 0.30 * inZ * Math.exp(-Math.pow((dWest - 1.3) / 1.05, 2));
  A += 0.30 * inZ * Math.exp(-Math.pow((dEast - 1.3) / 1.05, 2));

  // 2. Buccal & lingual cusp-ridge crests: +0.25 at 0.8 u inside buccal (26.2) & lingual (5.8) edges
  const cx = 0.5 * (crown.xMin + crown.xMax);
  const halfX = 0.5 * (crown.xMax - crown.xMin);
  const uNorm = (x - cx) / Math.max(1, halfX);
  const inX = Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(uNorm)), 2.8));
  A += 0.25 * inX * Math.exp(-Math.pow((z - 26.2) / 1.1, 2));
  A += 0.25 * inX * Math.exp(-Math.pow((z - 5.8) / 1.1, 2));

  // 3. Tooth-specific anatomical features (triangular ridges, canine ridge & lingual fossae)
  if (crown.id === 'canine') {
    // Iconic labial/cusp ridge along z = 17.4 + two lingual fossae + cervical cingulum
    A += 0.36 * Math.exp(-Math.pow((z - 17.4) / 2.4, 2)) * Math.exp(-Math.pow((x - 11.8) / 5.4, 2));
    // Two lingual fossae flanking the lingual ridge
    const f1 = Math.exp(-Math.pow((x - 8.2) / 2.6, 2) - Math.pow((z - 10.6) / 3.0, 2));
    const f2 = Math.exp(-Math.pow((x - 16.4) / 2.6, 2) - Math.pow((z - 10.6) / 3.0, 2));
    A -= 0.24 * (f1 + f2);
    // Lingual cingulum convexity near z = 6.8
    A += 0.22 * Math.exp(-Math.pow((x - 12.2) / 5.5, 2) - Math.pow((z - 7.0) / 1.8, 2));
  } else if (crown.id === 'premolar_1' || crown.id === 'premolar_2') {
    // Triangular ridges running from buccal (z=23) & lingual (z=9) cusp tips toward central sulcus (z=16)
    const cxP = crown.id === 'premolar_1' ? 26.2 : 37.8;
    const xRidge = Math.exp(-Math.pow((x - cxP) / 2.0, 2));
    const zTriB = Math.exp(-Math.pow((z - 20.2) / 2.6, 2));
    const zTriL = Math.exp(-Math.pow((z - 11.8) / 2.6, 2));
    A += 0.22 * xRidge * (zTriB + zTriL);
    // Subtle central developmental groove dip
    A -= 0.16 * Math.exp(-Math.pow((z - PLAY_CENTER_Z) / 1.2, 2)) * inX;
  } else {
    // First Molar: 4 triangular ridges converging from the 4 cusps into the central cruciform fossa (53, 16)
    const cusps: ReadonlyArray<[number, number]> = [
      [49.0, 10.0],
      [57.5, 10.0],
      [49.0, 22.0],
      [57.5, 22.0],
    ];
    for (const [qx, qz] of cusps) {
      const mx = 0.5 * (qx + 53.0);
      const mz = 0.5 * (qz + 16.0);
      A += 0.22 * Math.exp(-Math.pow((x - mx) / 2.2, 2) - Math.pow((z - mz) / 2.2, 2));
    }
    // Central fossa depression
    A -= 0.22 * Math.exp(-Math.pow((x - 53.0) / 2.6, 2) - Math.pow((z - 16.0) / 2.6, 2));
  }

  return Math.max(-0.45, Math.min(0.45, A));
}

/** Evaluates fissure, contact-seam, and alley-floor dips + multiplicative fissure AO. */
function evaluateDipsAndFissureAo(
  cartridge: WorldCartridge,
  crown: HeroCrownSpec,
  contactLinesX: readonly number[],
  x: number,
  z: number,
): { dips: number; fissureAo: number } {
  let dips = 0;
  let fissureAo = 1.0;

  for (const band of cartridge.marginBands) {
    const dSq = distancePointToSegmentSq2D(x, z, band.a.x, band.a.z, band.b.x, band.b.z);
    const rSq = band.radius * band.radius;
    if (dSq < rSq) {
      const k = 1 - dSq / rSq;
      dips = Math.min(dips, -0.15 * k);
      fissureAo = Math.min(fissureAo, 1.0 - 0.44 * k);
    }
  }

  for (const sx of contactLinesX) {
    const p = Math.exp(-Math.pow((x - sx) / 0.52, 2));
    if (p > 0.02) {
      dips = Math.min(dips, -0.15 * p);
      fissureAo = Math.min(fissureAo, 1.0 - 0.45 * p);
    }
  }

  if (crown.id === 'first_molar') {
    const dSq = distancePointToSegmentSq2D(x, z, 43.2, 16.0, 46.6, 16.0);
    const rSq = 0.78 * 0.78;
    if (dSq < rSq) {
      const k = 1 - dSq / rSq;
      dips = Math.min(dips, -0.14 * k);
      fissureAo = Math.min(fissureAo, 1.0 - 0.44 * k);
    }
  }

  // Darken the 3 interdental zip-lane floors cleanly (AO 0.50) so Floss Zip slots read instantly!
  for (const alley of cartridge.interdentalAlleys) {
    const minX = Math.min(alley.endpointA.x, alley.endpointB.x);
    const maxX = Math.max(alley.endpointA.x, alley.endpointB.x);
    const cz = 0.5 * (alley.endpointA.z + alley.endpointB.z);
    const halfGap = alley.width * 0.5;
    if (x >= minX && x <= maxX && Math.abs(z - cz) <= halfGap + 0.15) {
      const centerW = 1 - Math.min(1, Math.abs(z - cz) / (halfGap + 0.15));
      fissureAo = Math.min(fissureAo, 1.0 - 0.50 * centerW);
      dips = Math.min(dips, -0.10 * centerW);
    }
  }

  return { dips, fissureAo };
}

/** Shading height field `H = K * terrain + A` for analytical normals & 8-point cavity AO. */
function shadingFieldH(cartridge: WorldCartridge, crown: HeroCrownSpec, x: number, z: number): number {
  return crown.gainK * sampleTerrainHeight(cartridge, x, z) + virtualAnatomyRelief(crown, x, z);
}

/**
 * Builds one hero anatomical crown (square playable top + squircle convex body down to CEJ y = -9.6..-7.2):
 * - Same 12 flank rings + watertight occlusal table (~23,840 tris total across all 4 crowns)
 * - Uniform squircle flank map around ALL 4 sides (22% corner pull opens real 2.2-3.2 u V-embrasures!)
 * - Analytical shading normals (`ny >= 0.725`) + 8-point baked cavity AO on the playable top
 * - Vertex color G: `-1.0` table & rim, `-1.25` ring 1, `-1.6` ring 2, `-2.0` rings 3..12 (frayed drape)
 */
function buildHeroCrownGeometry(
  cartridge: WorldCartridge,
  crown: HeroCrownSpec,
  allWalls: readonly AABB2D[],
  contactLinesX: readonly number[],
  maxHill: number,
): THREE.BufferGeometry {
  const { nx, nz } = crown;
  const colsX = nx + 1;
  const rowsZ = nz + 1;
  const tableVertCount = colsX * rowsZ;

  interface RimPoint {
    tableIdx: number;
    u: number;
    v: number;
    edge: 'south' | 'east' | 'north' | 'west';
  }
  const rim: RimPoint[] = [];
  for (let i = 0; i < nx; i++) rim.push({ tableIdx: nz * colsX + i, u: -1 + (2 * i) / nx, v: 1, edge: 'south' });
  for (let j = nz; j > 0; j--) rim.push({ tableIdx: j * colsX + nx, u: 1, v: -1 + (2 * j) / nz, edge: 'east' });
  for (let i = nx; i > 0; i--) rim.push({ tableIdx: i, u: -1 + (2 * i) / nx, v: -1, edge: 'north' });
  for (let j = 0; j < nz; j++) rim.push({ tableIdx: j * colsX, u: -1, v: -1 + (2 * j) / nz, edge: 'west' });

  const perimCount = rim.length;
  const totalVerts = tableVertCount + FLANK_RINGS * perimCount;
  const positions = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  const tableNormals = new Float32Array(tableVertCount * 3);

  const cx = 0.5 * (crown.xMin + crown.xMax);
  const halfX = 0.5 * (crown.xMax - crown.xMin);

  // 8-point ring offsets (r = 2.4 u) for baked cavity ambient occlusion across cusp hills & fossae
  const aoOffsets: ReadonlyArray<[number, number]> = Array.from({ length: 8 }, (_, k) => {
    const ang = (k / 8) * Math.PI * 2;
    return [Math.cos(ang) * 2.4, Math.sin(ang) * 2.4];
  });

  // 1. Fill occlusal table vertices (positions, analytical H normals, 8-point cavity AO, hFrac 0.50..0.80)
  const eps = 0.25;
  for (let j = 0; j <= nz; j++) {
    const v = -1 + (2 * j) / nz;
    for (let i = 0; i <= nx; i++) {
      const u = -1 + (2 * i) / nx;
      const [x, z] = heroTableXZ(crown, u, v);
      const baseY = sampleTerrainHeight(cartridge, x, z);
      const inPlay = isInsideBoxes(cartridge.playableMaskBoxes, x, z);
      const A = virtualAnatomyRelief(crown, x, z);
      const { dips, fissureAo } = evaluateDipsAndFissureAo(cartridge, crown, contactLinesX, x, z);

      let y: number;
      if (inPlay) {
        // Real micro-relief strictly clamped within [-0.16, 0] of sampleTerrainHeight: raised enamel would bury the plaque that stands on it.
        const offset = Math.max(-0.16, Math.min(0, 0.38 * A + dips));
        y = baseY + offset;
      } else {
        const outD = distOutsidePlayable(cartridge.playableMaskBoxes, x, z);
        const sideSign = v >= 0 ? 1 : -1;
        const sRim = Math.max(0.35, (sideSign >= 0 ? crown.rimBuccal : crown.rimLingual) * Math.max(0.25, rimEnv(u)));
        const frac = Math.min(1.5, outD / sRim);
        y = baseY + Math.max(-0.16, Math.min(0, 0.38 * A + dips)) - 0.55 * frac * frac;
      }

      // Wall cavity AO near Premolar contact ridges & Molar cusp slopes
      let wallAo = 1.0;
      for (const w of allWalls) {
        const wx = Math.max(w.minX, Math.min(x, w.maxX));
        const wz = Math.max(w.minZ, Math.min(z, w.maxZ));
        const d = Math.hypot(x - wx, z - wz);
        if (d < 1.35) wallAo = Math.min(wallAo, 0.48 + 0.52 * (d / 1.35));
      }

      // 8-point baked cavity AO from H = K*terrain + A (fossae ~0.65, cusp tips 1.0)
      const hHere = shadingFieldH(cartridge, crown, x, z);
      let hMean = 0;
      for (const [ox, oz] of aoOffsets) hMean += shadingFieldH(cartridge, crown, x + ox, z + oz);
      hMean *= 0.125;
      const hillAo = Math.max(0.42, Math.min(1.0, 1.0 - 1.1 * Math.max(0, hMean - hHere)));

      // Analytical shading normal from H = K*terrain + A, slope clamped to 0.95 -> ny >= 0.725
      let dHx = (shadingFieldH(cartridge, crown, x + eps, z) - shadingFieldH(cartridge, crown, x - eps, z)) / (2 * eps);
      let dHz = (shadingFieldH(cartridge, crown, x, z + eps) - shadingFieldH(cartridge, crown, x, z - eps)) / (2 * eps);
      const slope = Math.hypot(dHx, dHz);
      if (slope > 0.95) {
        const sc = 0.95 / slope;
        dHx *= sc;
        dHz *= sc;
      }
      const nLen = Math.hypot(dHx, 1, dHz);
      const idx = j * colsX + i;
      tableNormals[idx * 3] = -dHx / nLen;
      tableNormals[idx * 3 + 1] = 1 / nLen;
      tableNormals[idx * 3 + 2] = -dHz / nLen;

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;

      colors[idx * 3] = Math.max(0.33, hillAo * fissureAo * wallAo);
      colors[idx * 3 + 1] = -1.0; // full playable top (rim rows included)
      // Hero top hFrac in 0.50..0.80 so cusp tips gleam pearl without over-bluing the valleys
      const h01 = Math.max(0, Math.min(1, (y - 0.1) / Math.max(0.5, maxHill)));
      colors[idx * 3 + 2] = 0.50 + 0.30 * h01;
    }
  }

  // 2. Fill 12 squircle flank rings around ALL 4 sides (no `internal` special case!)
  const pExp = 2.8;
  for (let r = 1; r <= FLANK_RINGS; r++) {
    const tR = Math.pow(r / FLANK_RINGS, 1.35);
    // Vertex color G encodes plaque weight via (g + 2): rings 1 & 2 fray plaque softly over the shoulder
    const gCode = r === 1 ? -1.25 : r === 2 ? -1.6 : -2.0;
    const flankHFrac = Math.max(0.08, 0.50 - 0.40 * Math.pow(tR, 0.9));

    for (let k = 0; k < perimCount; k++) {
      const rp = rim[k];
      const baseIdx = rp.tableIdx;
      const rx = positions[baseIdx * 3];
      const ry = positions[baseIdx * 3 + 1];
      const rz = positions[baseIdx * 3 + 2];
      const baseAo = colors[baseIdx * 3];

      const { u, v } = rp;
      // Squircle unit direction (xi, zeta) for rim point with max(|u|, |v|) = 1
      const normP = Math.pow(Math.pow(Math.abs(u), pExp) + Math.pow(Math.abs(v), pExp), 1 / pExp);
      const xi = u / Math.max(1e-6, normP);
      const zeta = v / Math.max(1e-6, normP);
      const sideSign = zeta >= 0 ? 1 : -1;

      // Continuous scalloped CEJ y around all 4 sides (-7.0 at corners, deeper mid-facial, -6.2 mid-contact)
      let yCej: number;
      if (rp.edge === 'south' || rp.edge === 'north') {
        const mid = rp.edge === 'south' ? crown.cejBuccal : crown.cejLingual;
        yCej = mid + (-7.0 - mid) * Math.pow(Math.abs(u), 2.2);
      } else {
        yCej = -6.2 + (-7.0 - -6.2) * Math.pow(Math.abs(v), 2.2);
      }
      const y = ry - (ry - yCej) * tR;

      // Height-of-contour point P_hoc & CEJ point P_cej
      const lobe = lobeFactor(crown, u, sideSign, rx);
      const sHoc = sideSign >= 0 ? crown.hocBuccal : crown.hocLingual;
      const halfXEff = halfX + (u < 0 ? crown.westBulge * 0.5 : crown.eastBulge * 0.5);
      const hocX = cx + xi * halfXEff * 0.985;
      const hocZ = PLAY_CENTER_Z + zeta * (PLAY_HALF_Z + sHoc * lobe);

      const kappa = sideSign >= 0 ? 0.84 : 0.86;
      const cejX = cx + xi * halfXEff * 0.76;
      const cejZ = PLAY_CENTER_Z + zeta * (PLAY_HALF_Z + sHoc) * kappa;

      // Height-of-contour depth t_h: buccal sits lower (0.58), lingual mid (0.42), proximal high (0.30)
      const thSide = sideSign >= 0 ? 0.58 : 0.42;
      const tH = 0.30 + (thSide - 0.30) * Math.pow(Math.abs(zeta), 1.5);

      let x: number;
      let z: number;
      if (tR <= tH) {
        const f = tR / Math.max(1e-4, tH);
        const blend = Math.pow(Math.max(0, 1 - Math.pow(1 - f, 2.3)), 1 / 2.3);
        x = rx + (hocX - rx) * blend;
        z = rz + (hocZ - rz) * blend;
      } else {
        const q = (tR - tH) / Math.max(1e-4, 1 - tH);
        const s = q * q * (3 - 2 * q);
        x = hocX + (cejX - hocX) * s;
        z = hocZ + (cejZ - hocZ) * s;
      }

      const dst = tableVertCount + (r - 1) * perimCount + k;
      positions[dst * 3] = x;
      positions[dst * 3 + 1] = y;
      positions[dst * 3 + 2] = z;

      // Cervical AO darkens near the gumline & deeper inside proximal V-embrasures
      const proxFactor = Math.pow(Math.abs(xi), 2.0);
      const cervicalAo = 1.0 - 0.52 * Math.pow(tR, 1.35) - 0.16 * proxFactor * tR;
      colors[dst * 3] = Math.max(0.33, Math.min(1.0, baseAo * cervicalAo));
      colors[dst * 3 + 1] = gCode;
      colors[dst * 3 + 2] = flankHFrac;
    }
  }

  // 3. Triangulate table (+Y) & 12-ring squircle flanks (outward CCW)
  const indices: number[] = [];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * colsX + i;
      const b = a + 1;
      const c = a + colsX;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  for (let r = 0; r < FLANK_RINGS; r++) {
    for (let k = 0; k < perimCount; k++) {
      const kNext = (k + 1) % perimCount;
      const p0 = r === 0 ? rim[k].tableIdx : tableVertCount + (r - 1) * perimCount + k;
      const p1 = r === 0 ? rim[kNext].tableIdx : tableVertCount + (r - 1) * perimCount + kNext;
      const p3 = tableVertCount + r * perimCount + k;
      const p2 = tableVertCount + r * perimCount + kNext;
      indices.push(p0, p3, p1, p1, p3, p2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Apply analytical H = K*terrain + A shading normals on ALL playable table vertices (ny >= 0.725)
  const normAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < tableVertCount; i++) {
    normAttr.setXYZ(i, tableNormals[i * 3], tableNormals[i * 3 + 1], tableNormals[i * 3 + 2]);
  }
  normAttr.needsUpdate = true;

  return geo;
}

/** Merges vertically-overlapping contact wall boxes along the same X lane while staying strictly inside collision AABBs. */
function mergeContiguousRidgeBoxes(
  wallBoxes: readonly AABB2D[],
  alleyWalls: readonly AABB2D[],
): Array<{ box: AABB2D; kind: 'premolarContact' | 'molarSlope' }> {
  const combined = [...wallBoxes, ...alleyWalls];
  const groups: AABB2D[][] = [];
  for (const w of combined) {
    const cx = 0.5 * (w.minX + w.maxX);
    let placed = false;
    for (const g of groups) {
      if (Math.abs(cx - 0.5 * (g[0].minX + g[0].maxX)) < 0.6) {
        g.push(w);
        placed = true;
        break;
      }
    }
    if (!placed) groups.push([w]);
  }

  const out: Array<{ box: AABB2D; kind: 'premolarContact' | 'molarSlope' }> = [];
  for (const g of groups) {
    g.sort((a, b) => a.minZ - b.minZ);
    const merged: AABB2D[] = [];
    for (const b of g) {
      const prev = merged[merged.length - 1];
      if (prev && b.minZ <= prev.maxZ + 0.05) {
        const nx0 = Math.max(prev.minX, b.minX);
        const nx1 = Math.min(prev.maxX, b.maxX);
        if (nx1 - nx0 > 2 * ALLEY_CLEAR_INSET + 0.1) {
          prev.minX = nx0;
          prev.maxX = nx1;
        }
        prev.maxZ = Math.max(prev.maxZ, b.maxZ);
      } else {
        merged.push({ ...b });
      }
    }
    for (const b of merged) {
      out.push({ box: b, kind: 0.5 * (b.minX + b.maxX) > 40 ? 'molarSlope' : 'premolarContact' });
    }
  }
  return out;
}

/**
 * Sculpts M-shaped marginal-ridge contact crests (peaks at |u| = 0.5, deep contact groove down
 * to 6% of peak along u = 0, crisp 45° beveled zip-mouth ends with pearly hFrac 0.90 lips) or
 * sloped molar mesial-groove cusp walls. Strictly clamped inside collision AABBs (`g = -2.0`
 * keeps every ridge spotless ceramic enamel with zero vertical plaque smear!).
 */
function sculptMuseumContactRidge(
  cartridge: WorldCartridge,
  box: AABB2D,
  kind: 'premolarContact' | 'molarSlope',
): THREE.BufferGeometry {
  const minX = box.minX + ALLEY_CLEAR_INSET;
  const maxX = box.maxX - ALLEY_CLEAR_INSET;
  const minZ = box.minZ + ALLEY_CLEAR_INSET;
  const maxZ = box.maxZ - ALLEY_CLEAR_INSET;
  const cx = 0.5 * (minX + maxX);
  const cz = 0.5 * (minZ + maxZ);
  const halfW = Math.max(0.2, 0.5 * (maxX - minX));
  const halfD = Math.max(0.2, 0.5 * (maxZ - minZ));

  // Higher resolution (24 x 28) prevents perikymata/silhouette faceting on close-up VR inspection
  const segX = 24;
  const segZ = Math.max(14, Math.min(32, Math.round((maxZ - minZ) * 4)));
  const cols = segX + 1;
  const rows = segZ + 1;
  const positions = new Float32Array(cols * rows * 3);
  const colors = new Float32Array(cols * rows * 3);

  const isNorthMolarFlank = kind === 'molarSlope' && cz < PLAY_CENTER_Z;
  const peakH = kind === 'premolarContact' ? 1.52 : 1.12;

  for (let j = 0; j <= segZ; j++) {
    const v = -1 + (2 * j) / segZ;
    for (let i = 0; i <= segX; i++) {
      const u = -1 + (2 * i) / segX;
      const x = cx + u * halfW;
      const z = cz + v * halfD;
      const terrainY = sampleTerrainHeight(cartridge, x, z);

      // 45° crisp bevel toward the zip-mouth ends (|v| approaching 1)
      const zDistFromEnd = (1 - Math.abs(v)) * halfD;
      const zBevel = Math.min(1, zDistFromEnd / 0.25);
      const xEnv = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 3.2)), 0.55);

      let profile: number;
      let ao: number;
      let hFrac: number;

      if (kind === 'premolarContact') {
        // M-shaped cross-section: twin marginal-ridge peaks at |u| = 0.5, deep contact groove at u = 0 (6% of peak)
        const mPeaks =
          Math.exp(-Math.pow((Math.abs(u) - 0.50) / 0.34, 2)) * 1.0 +
          0.06 * Math.exp(-Math.pow(u / 0.16, 2));
        const grooveMask = Math.exp(-Math.pow(u / 0.18, 2));
        const mSection = mPeaks * (1 - 0.94 * grooveMask) + 0.06 * grooveMask;
        const zLobe = 0.94 + 0.06 * Math.cos(v * Math.PI * 1.5);
        profile = xEnv * zBevel * mSection * zLobe;
        ao = (0.58 + 0.40 * profile) * (1 - 0.36 * grooveMask * zBevel);
        // Highlighted pearly bevel lips (hFrac 0.90) framing the 3 Floss Zip mouths!
        const mouthLip = zDistFromEnd < 1.35 && zDistFromEnd > 0.12 ? 1 - Math.abs(zDistFromEnd - 0.55) / 0.8 : 0;
        hFrac = Math.min(0.92, 0.56 + 0.26 * profile + 0.16 * Math.max(0, mouthLip));
      } else {
        const awayFromGroove = isNorthMolarFlank ? 0.5 * (1 - v) : 0.5 * (1 + v);
        const slopeBias = 0.85 + 0.22 * Math.max(0, Math.min(1, awayFromGroove / 0.85));
        profile = xEnv * zBevel * slopeBias;
        ao = 0.56 + 0.42 * profile;
        const grooveLip = 1 - Math.min(1, awayFromGroove / 0.35);
        hFrac = Math.min(0.90, 0.56 + 0.24 * profile + 0.16 * grooveLip * zBevel);
      }

      const atBorder = Math.abs(u) >= 0.99 || Math.abs(v) >= 0.99;
      const y = atBorder ? terrainY - 0.38 : terrainY - 0.28 + (peakH + 0.28) * profile;

      const idx = j * cols + i;
      positions[idx * 3] = Math.max(minX, Math.min(maxX, x));
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = Math.max(minZ, Math.min(maxZ, z));
      colors[idx * 3] = Math.max(0.36, Math.min(1.0, ao));
      colors[idx * 3 + 1] = -2.0; // spotless ceramic ridge (zero vertical plaque smear)
      colors[idx * 3 + 2] = Math.max(0.55, Math.min(0.92, hFrac));
    }
  }

  const indices: number[] = [];
  for (let j = 0; j < segZ; j++) {
    for (let i = 0; i < segX; i++) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the complete Round 2 Museum Arch stage for `world_1` (5 meshes, 2 existing materials):
 * - Mesh A (`museum-playable-enamel`): 4 hero crowns + 12-ring squircle flanks + M-shaped ridges
 * - Mesh B (`museum-lower-base`): swept lower gingiva + lingual floor + ABO plinth + brass + walnut + lower articulator
 * - Mesh C (`museum-lower-gallery-enamel`): 10 matching-scale loftCrown teeth completing the mandible
 * - Mesh D (`museum-upper-enamel`): 14 opposing inverted maxillary crowns opened 86° to the east
 * - Mesh E (`museum-upper-base`): swept upper gingiva + domed hard palate with rugae + maxillary cast + upper brass frame
 */
export function buildMuseumArchStageGroup(
  cartridge: WorldCartridge,
  enamelMaterial: THREE.ShaderMaterial,
): MuseumArchStageBuild {
  const group = new THREE.Group();
  const disposables: Array<{ dispose(): void }> = [];
  const disposeAll = () => {
    for (const d of disposables) d.dispose();
  };

  try {
    const alleyWalls = buildAlleyWalls(cartridge);
    const allWalls = [...cartridge.wallBoxes, ...alleyWalls];
    const seams = computeToothSeamsX(cartridge);
    const contactLinesX = seams.filter((sx) => Math.abs(sx - 32.0) > 1.5);

    let maxHill = 0.25;
    for (const h of cartridge.heightCuspHills) maxHill = Math.max(maxHill, 0.25 + h.height);

    // ---- Mesh A: 4 playable hero crowns + 12-ring squircle flanks + M-shaped beveled contact ridges ----
    const playableParts: THREE.BufferGeometry[] = [];
    for (const crown of WORLD1_HERO_CROWNS) {
      playableParts.push(buildHeroCrownGeometry(cartridge, crown, allWalls, contactLinesX, maxHill));
    }
    const ridgeSpecs = mergeContiguousRidgeBoxes(cartridge.wallBoxes, alleyWalls);
    for (const r of ridgeSpecs) {
      playableParts.push(sculptMuseumContactRidge(cartridge, r.box, r.kind));
    }
    const playableEnamelGeo = mergeBufferGeometriesSimple(playableParts);
    for (const g of playableParts) g.dispose();
    playableEnamelGeo.computeBoundingBox();
    playableEnamelGeo.computeBoundingSphere();
    disposables.push(playableEnamelGeo);
    const playableMesh = new THREE.Mesh(playableEnamelGeo, enamelMaterial);
    playableMesh.name = 'museum-playable-enamel';
    group.add(playableMesh);

    // ---- Shared single gingiva material (1 material for BOTH Mesh B and Mesh E -> 0 new programs!) ----
    const gumMat = createGingivaMaterial(cartridge.palette.gingivaHex);
    disposables.push(gumMat);

    // ---- Mesh B: Lower swept gingiva + lingual floor + ABO ivory plinth + brass + walnut slab + posts ----
    const lowerBase = buildLowerBaseGeometry();
    disposables.push(lowerBase.geometry);
    const lowerBaseMesh = new THREE.Mesh(lowerBase.geometry, gumMat);
    lowerBaseMesh.name = 'museum-lower-base';
    group.add(lowerBaseMesh);

    // ---- Mesh C: 10 matching-scale lower gallery crowns completing the 14-tooth mandible ----
    const lowerGalleryGeo = buildLowerGalleryEnamelGeometry();
    disposables.push(lowerGalleryGeo);
    const lowerGalleryMesh = new THREE.Mesh(lowerGalleryGeo, enamelMaterial);
    lowerGalleryMesh.name = 'museum-lower-gallery-enamel';
    group.add(lowerGalleryMesh);

    // ---- Mesh D & E: 86°-opened opposing upper maxillary jaw (14 crowns + palate/gum/cast/brass) ----
    const hingeMat = buildUpperHingeMatrix();
    const upperEnamelGeo = buildUpperEnamelGeometry(hingeMat);
    disposables.push(upperEnamelGeo);
    const upperEnamelMesh = new THREE.Mesh(upperEnamelGeo, enamelMaterial);
    upperEnamelMesh.name = 'museum-upper-enamel';
    group.add(upperEnamelMesh);

    const upperBaseGeo = buildUpperBaseGeometry(hingeMat);
    disposables.push(upperBaseGeo);
    const upperBaseMesh = new THREE.Mesh(upperBaseGeo, gumMat);
    upperBaseMesh.name = 'museum-upper-base';
    group.add(upperBaseMesh);

    // Bounds for tabletop fitting (lower jaw + plinth + slab + posts), full stage fog, and panel placement
    const boardBox = lowerBase.boardBox
      .clone()
      .union(playableEnamelGeo.boundingBox!)
      .union(lowerGalleryGeo.boundingBox!);
    const stageBox = boardBox
      .clone()
      .union(upperEnamelGeo.boundingBox!)
      .union(upperBaseGeo.boundingBox!);
    // Panel sits cleanly above the lower teeth top (not 2 m in the air above the opened 105 u upper jaw!)
    const panelBox = playableEnamelGeo.boundingBox!.clone().union(lowerGalleryGeo.boundingBox!);
    panelBox.min.y = Math.max(-2.0, panelBox.min.y);

    return {
      group,
      gingivaMaterials: [gumMat],
      boardBox,
      stageBox,
      panelBox,
      dispose: disposeAll,
    };
  } catch (err) {
    disposeAll();
    throw err;
  }
}
