// Museum Arch Round 2 gallery geometry for Quest VR (world_1 proof of concept):
// One anatomically unified giant hinged dental typodont standing in a painted Museum Great Hall:
// - Complete 14-tooth lower mandibular arch (hero row = lower-left 33..36 + 10 sculpted loftCrown
//   neighbours 37, 32, 31, 41..47 at matching scale, zero jumps at junctions).
// - Complete 14-tooth opposing upper maxillary arch (+1.8 u labial overjet) with a full sculpted
//   domed hard palate, palatal rugae, median raphe & incisive papilla, opened 86° around the real
//   posterior hinge axis C = (78.3, 15, -25.9) to its machined brass articulator stop.
// - Smooth arch-swept multi-zone gingiva (no staircase grid), ABO-trimmed ivory plaster study
//   casts with recessed brass trim bands, chamfered walnut display slab, and brass articulator
//   posts, condyles, axle, knurled knobs, upper frame arm, ringed incisal pin & anterior cup.
//
// Zero new shader programs: every enamel part uses the mounted EnamelBiophysicsMaterial and every
// soft-tissue / plaster / walnut / brass part shares the single gingiva ShaderMaterial via vertex
// color encoding (vColor.b = 0 soft / 1 hard; vColor.g = soft zone or 0 plaster / 0.5 walnut / 1 brass).

import * as THREE from 'three';
import { mergeBufferGeometriesSimple } from '../../engine/render/CartridgeMeshBuilder';

/** Great Hall dome palette (cabSky.ts setMuseumGallery) plus independent cab-paint tint. */
export const MUSEUM_GALLERY_SKY = {
  /** Lit limestone pilasters / walls (uHorizon). */
  stoneHex: 0x8a7458,
  /** Coffered hall vault (uMid). */
  vaultHex: 0x211d26,
  /** Deep zenith & niche shadow (uZenith). */
  zenithHex: 0x0a090e,
  /** Warm museum track-spot lamp & cornice glow (uRibbonColor). */
  lampHex: 0xffdca8,
  /** Cab hull paint tint kept cool museum slate rather than stone beige. */
  cabTintHex: 0x162b4a,
} as const;

// ---------------------------------------------------------------------------------------------
// Unified parabolic dental arch frame (hero row = lower-left leg at z = 16, anterior = west)
// ---------------------------------------------------------------------------------------------
const ARCH_BETA = THREE.MathUtils.degToRad(15);
const COS_B = Math.cos(ARCH_BETA);
const SIN_B = Math.sin(ARCH_BETA);

/** Midline origin in XZ (center of the anterior arc). */
export const ARCH_ORIGIN = { x: 1.8, z: -5.4 } as const;
/** Midline unit direction pointing posteriorly (anterior -> throat, east-northeast). */
export const ARCH_MIDLINE_DIR = { x: COS_B, z: -SIN_B } as const;
/** Transverse unit axis perpendicular to midline (far condyle -> near condyle, south-southeast). */
export const ARCH_AXIS = { x: SIN_B, z: COS_B } as const;

export const LOWER_ARC_R = 21.4;
export const UPPER_OVERJET = 1.8;
export const UPPER_ARC_R = LOWER_ARC_R + UPPER_OVERJET; // 23.2
const ARC_SPAN_RAD = (5 * Math.PI) / 6; // 150 deg (legs diverge 30 deg)
const FAR_START = {
  x: ARCH_ORIGIN.x - LOWER_ARC_R * Math.sin(ARC_SPAN_RAD), // -8.9
  z: ARCH_ORIGIN.z + LOWER_ARC_R * Math.cos(ARC_SPAN_RAD), // -23.9329
};
const FAR_TANGENT = { x: Math.cos(Math.PI / 6), z: -Math.sin(Math.PI / 6) }; // (0.8660254, -0.5)
const FAR_OUTWARD = { x: -0.5, z: -Math.cos(Math.PI / 6) }; // (-0.5, -0.8660254)

/** Posterior temporomandibular articulator hinge: opens the upper jaw 86° backward/upward to the east. */
export const UPPER_ARCH_HINGE = {
  cx: 78.3,
  cy: 15.0,
  cz: -25.9,
  openRad: -THREE.MathUtils.degToRad(86),
} as const;

/** Builds the rigid 86° articulator opening matrix `T(C) * R(axis, -86°) * T(-C)`. */
export function buildUpperHingeMatrix(): THREE.Matrix4 {
  const { cx, cy, cz, openRad } = UPPER_ARCH_HINGE;
  const axis = new THREE.Vector3(ARCH_AXIS.x, 0, ARCH_AXIS.z).normalize();
  const toHinge = new THREE.Matrix4().makeTranslation(-cx, -cy, -cz);
  const rot = new THREE.Matrix4().makeRotationAxis(axis, openRad);
  const back = new THREE.Matrix4().makeTranslation(cx, cy, cz);
  return back.multiply(rot).multiply(toHinge);
}

/** Converts midline-frame coordinates `(alongM, acrossA)` to world `(x, z)`. */
export function midlineToWorldXZ(alongM: number, acrossA: number): [number, number] {
  return [
    ARCH_ORIGIN.x + alongM * ARCH_MIDLINE_DIR.x + acrossA * ARCH_AXIS.x,
    ARCH_ORIGIN.z + alongM * ARCH_MIDLINE_DIR.z + acrossA * ARCH_AXIS.z,
  ];
}

export interface ArchSample {
  x: number;
  z: number;
  /** Unit tangent along the arch from near-posterior -> anterior -> far-posterior. */
  tx: number;
  tz: number;
  /** Outward buccal/labial unit normal in XZ. */
  ox: number;
  oz: number;
}

/**
 * Samples the continuous C1 dental arch centerline (near leg -> anterior arc -> far leg).
 * Parameter `s` runs from `0` (near-posterior distal end of M2) through the near leg (`78.4`),
 * anterior arc (`R * 150°`), and far leg (`78.4`) to `totalLen`.
 */
export function sampleArchCenterline(s: number, overjet = 0): ArchSample {
  const R = LOWER_ARC_R + overjet;
  const legLen = 78.4;
  const arcLen = R * ARC_SPAN_RAD;
  const clamped = Math.max(0, Math.min(legLen + arcLen + legLen, s));

  if (clamped <= legLen) {
    // Near leg: runs westward from x = 80.2 down to x = 1.8 along z = 16 + overjet
    const x = 80.2 - clamped;
    const z = 16.0 + overjet;
    return { x, z, tx: -1, tz: 0, ox: 0, oz: 1 };
  }
  if (clamped <= legLen + arcLen) {
    const phi = (clamped - legLen) / R;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    return {
      x: ARCH_ORIGIN.x - R * sinP,
      z: ARCH_ORIGIN.z + R * cosP,
      tx: -cosP,
      tz: -sinP,
      ox: -sinP,
      oz: cosP,
    };
  }
  const d = clamped - legLen - arcLen;
  const startX = FAR_START.x + FAR_OUTWARD.x * overjet;
  const startZ = FAR_START.z + FAR_OUTWARD.z * overjet;
  return {
    x: startX + FAR_TANGENT.x * d,
    z: startZ + FAR_TANGENT.z * d,
    tx: FAR_TANGENT.x,
    tz: FAR_TANGENT.z,
    ox: FAR_OUTWARD.x,
    oz: FAR_OUTWARD.z,
  };
}

export function archTotalLength(overjet = 0): number {
  return 78.4 + (LOWER_ARC_R + overjet) * ARC_SPAN_RAD + 78.4;
}

// ---------------------------------------------------------------------------------------------
// Tooth catalog along lower & upper arches (exact FDI proportions matching the 4 hero crowns)
// ---------------------------------------------------------------------------------------------
export type LoftToothClass = 'molar' | 'premolar' | 'canine' | 'incisor';

export interface ArchToothPitch {
  readonly fdi: number;
  readonly cls: LoftToothClass;
  /** Start and end along `sampleArchCenterline(s, overjet)`. */
  readonly s0: number;
  readonly s1: number;
  readonly md: number;
  readonly bl: number;
  readonly height: number;
  readonly lod: 0 | 1;
  /** True for the 4 lower-left hero crowns (built by museumArch.ts instead of loftCrown). */
  readonly isHero?: boolean;
  /** Buccal & lingual CEJ y offsets (relative to local y=0 occlusal baseline in lower pose). */
  readonly cejBuccal: number;
  readonly cejLingual: number;
  readonly seed: number;
}

function buildArchPitches(upper: boolean): ArchToothPitch[] {
  const overjet = upper ? UPPER_OVERJET : 0;
  const R = LOWER_ARC_R + overjet;
  const arcLen = R * ARC_SPAN_RAD;
  const legLen = 78.4;

  // Near leg (from distal M2 at s=0 westward to canine mesial at s=78.4):
  // Lower: M2 18, M1 20.2, P2 10, P1 10, Canine 20.2 (sum = 78.4)
  // Upper: M2 16, M1 20.2, P2 10, P1 10, Canine 20.2 (starts at s=2.0, sum = 76.4)
  const nearDefs: ReadonlyArray<{ fdi: number; cls: LoftToothClass; md: number; bl: number; h: number; lod: 0 | 1; hero?: boolean; cb: number; cl: number }> = upper
    ? [
        { fdi: 27, cls: 'molar', md: 16.0, bl: 25.4, h: 9.2, lod: 1, cb: -8.0, cl: -7.4 },
        { fdi: 26, cls: 'molar', md: 20.2, bl: 28.2, h: 9.4, lod: 0, cb: -8.2, cl: -7.4 },
        { fdi: 25, cls: 'premolar', md: 10.0, bl: 25.8, h: 9.6, lod: 0, cb: -8.4, cl: -7.6 },
        { fdi: 24, cls: 'premolar', md: 10.0, bl: 25.8, h: 9.8, lod: 0, cb: -8.5, cl: -7.6 },
        { fdi: 23, cls: 'canine', md: 20.2, bl: 26.4, h: 10.6, lod: 0, cb: -9.4, cl: -8.4 },
      ]
    : [
        { fdi: 37, cls: 'molar', md: 18.0, bl: 26.0, h: 9.6, lod: 0, cb: -8.0, cl: -7.2 },
        { fdi: 36, cls: 'molar', md: 20.2, bl: 28.9, h: 9.0, lod: 0, hero: true, cb: -8.0, cl: -7.2 },
        { fdi: 35, cls: 'premolar', md: 10.0, bl: 26.4, h: 9.6, lod: 0, hero: true, cb: -8.6, cl: -7.4 },
        { fdi: 34, cls: 'premolar', md: 10.0, bl: 26.4, h: 9.6, lod: 0, hero: true, cb: -8.6, cl: -7.4 },
        { fdi: 33, cls: 'canine', md: 20.2, bl: 27.4, h: 10.6, lod: 0, hero: true, cb: -9.6, cl: -8.6 },
      ];

  // Anterior arc (4 incisors spanning exact `arcLen`):
  // Lower: 15, 13, 13, 15 (sum = 56.0 vs arcLen 56.025)
  // Upper: 13.15, 17.2, 17.2, 13.15 (sum = 60.7 vs arcLen 60.737)
  const antDefs: ReadonlyArray<{ fdi: number; md: number; bl: number; h: number; lod: 0 | 1 }> = upper
    ? [
        { fdi: 22, md: 13.15, bl: 15.8, h: 10.2, lod: 0 },
        { fdi: 21, md: 17.2, bl: 16.6, h: 11.2, lod: 0 },
        { fdi: 11, md: 17.2, bl: 16.6, h: 11.2, lod: 0 },
        { fdi: 12, md: 13.15, bl: 15.8, h: 10.2, lod: 0 },
      ]
    : [
        { fdi: 32, md: 15.0, bl: 15.5, h: 10.4, lod: 0 },
        { fdi: 31, md: 13.0, bl: 14.5, h: 10.0, lod: 0 },
        { fdi: 41, md: 13.0, bl: 14.5, h: 10.0, lod: 1 },
        { fdi: 42, md: 15.0, bl: 15.5, h: 10.4, lod: 1 },
      ];

  const farDefs: ReadonlyArray<{ fdi: number; cls: LoftToothClass; md: number; bl: number; h: number; lod: 0 | 1; cb: number; cl: number }> = upper
    ? [
        { fdi: 13, cls: 'canine', md: 20.2, bl: 26.4, h: 10.6, lod: 1, cb: -9.4, cl: -8.4 },
        { fdi: 14, cls: 'premolar', md: 10.0, bl: 25.8, h: 9.8, lod: 1, cb: -8.5, cl: -7.6 },
        { fdi: 15, cls: 'premolar', md: 10.0, bl: 25.8, h: 9.6, lod: 1, cb: -8.4, cl: -7.6 },
        { fdi: 16, cls: 'molar', md: 20.2, bl: 28.2, h: 9.4, lod: 1, cb: -8.2, cl: -7.4 },
        { fdi: 17, cls: 'molar', md: 16.0, bl: 25.4, h: 9.2, lod: 1, cb: -8.0, cl: -7.4 },
      ]
    : [
        { fdi: 43, cls: 'canine', md: 20.2, bl: 27.4, h: 10.6, lod: 1, cb: -9.6, cl: -8.6 },
        { fdi: 44, cls: 'premolar', md: 10.0, bl: 26.4, h: 9.6, lod: 1, cb: -8.6, cl: -7.4 },
        { fdi: 45, cls: 'premolar', md: 10.0, bl: 26.4, h: 9.6, lod: 1, cb: -8.6, cl: -7.4 },
        { fdi: 46, cls: 'molar', md: 20.2, bl: 28.9, h: 9.0, lod: 1, cb: -8.0, cl: -7.2 },
        { fdi: 47, cls: 'molar', md: 18.0, bl: 26.0, h: 9.6, lod: 1, cb: -8.0, cl: -7.2 },
      ];

  const out: ArchToothPitch[] = [];
  let cursor = upper ? 2.0 : 0.0;
  let seed = upper ? 20 : 1;

  for (const d of nearDefs) {
    out.push({
      fdi: d.fdi,
      cls: d.cls,
      s0: cursor,
      s1: cursor + d.md,
      md: d.md,
      bl: d.bl,
      height: d.h,
      lod: d.lod,
      isHero: d.hero,
      cejBuccal: d.cb,
      cejLingual: d.cl,
      seed: seed++ * 0.63,
    });
    cursor += d.md;
  }

  // Scale anterior pitches by exact arcLen / sum(md) (~1.0005) so contacts meet cleanly at 0.00u
  const antSum = antDefs.reduce((acc, t) => acc + t.md, 0);
  const antScale = arcLen / antSum;
  cursor = legLen;
  for (const d of antDefs) {
    const span = d.md * antScale;
    out.push({
      fdi: d.fdi,
      cls: 'incisor',
      s0: cursor,
      s1: cursor + span,
      md: d.md,
      bl: d.bl,
      height: d.h,
      lod: d.lod,
      cejBuccal: -9.4,
      cejLingual: -8.4,
      seed: seed++ * 0.63,
    });
    cursor += span;
  }

  cursor = legLen + arcLen;
  for (const d of farDefs) {
    out.push({
      fdi: d.fdi,
      cls: d.cls,
      s0: cursor,
      s1: cursor + d.md,
      md: d.md,
      bl: d.bl,
      height: d.h,
      lod: d.lod,
      cejBuccal: d.cb,
      cejLingual: d.cl,
      seed: seed++ * 0.63,
    });
    cursor += d.md;
  }

  return out;
}

export const LOWER_ARCH_PITCHES: readonly ArchToothPitch[] = buildArchPitches(false);
export const UPPER_ARCH_PITCHES: readonly ArchToothPitch[] = buildArchPitches(true);

// ---------------------------------------------------------------------------------------------
// loftCrown: procedural anatomical crown generator for all 24 non-hero teeth
// ---------------------------------------------------------------------------------------------
interface LoftClassParams {
  readonly n: number;
  readonly gc: number;
  readonly ghBuccal: number;
  readonly ghLingual: number;
  readonly ft: number;
  readonly hc: number;
}

const LOFT_PARAMS: Record<LoftToothClass, LoftClassParams> = {
  molar: { n: 3.0, gc: 0.72, ghBuccal: 0.38, ghLingual: 0.55, ft: 0.80, hc: 2.0 },
  premolar: { n: 2.6, gc: 0.72, ghBuccal: 0.38, ghLingual: 0.55, ft: 0.78, hc: 1.6 },
  canine: { n: 2.3, gc: 0.80, ghBuccal: 0.35, ghLingual: 0.25, ft: 0.34, hc: 2.6 },
  incisor: { n: 2.4, gc: 0.85, ghBuccal: 0.30, ghLingual: 0.25, ft: 0.12, hc: 0.35 },
};

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Evaluates cap occlusal/incisal relief height & fissure AO in local normalized coords (ux, uz in [-1..1]). */
function loftCapRelief(cls: LoftToothClass, ux: number, uz: number, seed: number): { dy: number; ao: number } {
  const hc = LOFT_PARAMS[cls].hc;
  if (cls === 'molar') {
    let cusps = 0;
    for (const cx of [-0.5, 0.5]) {
      for (const cz of [-0.5, 0.5]) {
        const w = cz > 0 ? 1.0 : 0.86;
        cusps += w * Math.exp(-(Math.pow(ux - cx, 2) + Math.pow(uz - cz, 2)) / 0.14);
      }
    }
    const cross =
      Math.exp(-(ux * ux) / 0.032) * (1 - Math.abs(uz) * 0.35) +
      Math.exp(-(uz * uz) / 0.032) * (1 - Math.abs(ux) * 0.35);
    return {
      dy: (cusps * 0.78 - cross * 0.34) * hc,
      ao: Math.max(0.55, 1.0 - Math.min(0.42, cross * 0.36)),
    };
  }
  if (cls === 'premolar') {
    const buccal = Math.exp(-Math.pow(uz - 0.52, 2) / 0.16) * 1.0;
    const lingual = Math.exp(-Math.pow(uz + 0.52, 2) / 0.16) * 0.7;
    const groove = Math.exp(-(uz * uz) / 0.045) * 0.34;
    const mr = 0.24 * Math.exp(-Math.pow((Math.abs(ux) - 0.84) / 0.18, 2));
    return {
      dy: ((buccal + lingual - groove) * (1 - 0.22 * ux * ux) + mr) * hc,
      ao: Math.max(0.58, 1.0 - groove * 0.95),
    };
  }
  if (cls === 'canine') {
    const cusp = Math.max(0, 1 - 1.15 * Math.abs(ux + 0.1)) * Math.max(0, 1 - 0.55 * uz * uz);
    const fossa = uz < 0 ? Math.exp(-Math.pow(uz + 0.45, 2) / 0.16) * (1 - ux * ux) * 0.22 : 0;
    return {
      dy: (cusp * 0.88 - fossa - 0.12 * Math.abs(ux)) * hc,
      ao: Math.max(0.72, 1.0 - fossa * 1.1),
    };
  }
  // Incisor: broad straight chisel edge with 3 subtle mamelons & lingual fossa
  const mamelon = Math.cos(ux * Math.PI * 1.5 + seed * 0.3) * 0.35 * Math.max(0, 1 - 0.7 * uz * uz);
  const cornerRound = -0.35 * ux * ux;
  const fossa = uz < 0 ? Math.exp(-Math.pow(uz + 0.35, 2) / 0.18) * (1 - ux * ux) * 0.28 : 0;
  return {
    dy: (mamelon + cornerRound - fossa) * hc,
    ao: Math.max(0.76, 1.0 - fossa * 0.9),
  };
}

/**
 * Generates one anatomically lofted crown in local space:
 * - Local `+X` = mesiodistal (along arch), `+Z` = buccal/labial outward, `+Y` = cervical -> occlusal
 * - CEJ sits at `y = 0`, occlusal rim baseline at `y = height`, cap cusps add `loftCapRelief`.
 * - Vertex color: `r` = baked AO (0.42..1.0), `g` = `vColorG` (+0.25 lower gallery, +0.75 upper),
 *   `b` = `hFrac` (`0.10..0.52` on flanks, `<= 0.72` on cap — keeps >85% out of icy opal branch).
 */
export function loftCrown(
  cls: LoftToothClass,
  md: number,
  bl: number,
  height: number,
  lod: 0 | 1,
  vColorG: number,
  seed: number,
): THREE.BufferGeometry {
  const p = LOFT_PARAMS[cls];
  const S = lod === 0 ? 32 : 24;
  const R = lod === 0 ? 12 : 8;
  const C = lod === 0 ? 5 : 4;

  const sideVerts = (R + 1) * S;
  // Polar cap: C inner rings (c = 1..C-1) + 1 center apex (ring c=0 shares welded rim row R!)
  const capRingVerts = (C - 1) * S;
  const apexIdx = sideVerts + capRingVerts;
  const totalVerts = apexIdx + 1;

  const pos = new Float32Array(totalVerts * 3);
  const cols = new Float32Array(totalVerts * 3);

  const halfMD = md * 0.5;
  const halfBL = bl * 0.5;

  const rimX = new Float32Array(S);
  const rimZ = new Float32Array(S);
  const rimY = new Float32Array(S);

  // Precompute rim cap heights so the crown rim silhouette follows the cusps & marginal ridges
  for (let k = 0; k < S; k++) {
    const phi = (k / S) * Math.PI * 2;
    const cp = Math.cos(phi);
    const sp = Math.sin(phi);
    const aTop = halfMD * (1 - 0.08);
    const bTop = halfBL * p.ft;
    const denom = Math.pow(Math.pow(Math.abs(cp) / aTop, p.n) + Math.pow(Math.abs(sp) / bTop, p.n), 1 / p.n);
    const rad = 1 / Math.max(1e-6, denom);
    const rx = rad * cp;
    const rz = rad * sp;
    rimX[k] = rx;
    rimZ[k] = rz;
    const rel = loftCapRelief(cls, rx / Math.max(0.5, aTop), rz / Math.max(0.5, bTop), seed);
    rimY[k] = height + rel.dy;
  }

  // 1. Side loft rings j = 0..R (g = j / R from CEJ to occlusal rim; welded around k = 0..S-1!)
  for (let j = 0; j <= R; j++) {
    const g = j / R;
    const a =
      halfMD *
      (0.74 + 0.26 * Math.sin(Math.PI * 0.5 * Math.min(1, g / p.gc))) *
      (1 - 0.08 * Math.pow(Math.max(0, (g - p.gc) / (1 - p.gc)), 2));

    for (let k = 0; k < S; k++) {
      const phi = (k / S) * Math.PI * 2;
      const cp = Math.cos(phi);
      const sp = Math.sin(phi);
      const isLingual = sp < 0;
      const gh = isLingual ? p.ghLingual : p.ghBuccal;
      const upperExp = isLingual && (cls === 'incisor' || cls === 'canine') ? 0.8 : 1.6;

      let b: number;
      if (g <= gh) {
        b = halfBL * (0.84 + 0.16 * Math.sin(Math.PI * 0.5 * (g / Math.max(1e-4, gh))));
      } else {
        const u = (g - gh) / Math.max(1e-4, 1 - gh);
        b = halfBL * (1 - (1 - p.ft) * Math.pow(u, upperExp));
      }

      // Subtle molar buccal/lingual developmental groove depression
      if (cls === 'molar') {
        const groove = Math.exp(-Math.pow(cp / 0.22, 2)) * Math.abs(sp) * smoothstep(0.25, 0.9, g);
        b *= 1 - (isLingual ? 0.08 : 0.11) * groove;
      }

      const denom = Math.pow(Math.pow(Math.abs(cp) / a, p.n) + Math.pow(Math.abs(sp) / b, p.n), 1 / p.n);
      const rad = 1 / Math.max(1e-6, denom);
      const x = rad * cp;
      const z = rad * sp;
      // Scalloped CEJ rises slightly at proximal sides (|cp| near 1) and dips at mid-facial
      const cejLift = 0.85 * Math.pow(Math.abs(cp), 2.2) * (1 - g);
      const y = cejLift + rimY[k] * g;

      const idx = j * S + k;
      pos[idx * 3] = x;
      pos[idx * 3 + 1] = y;
      pos[idx * 3 + 2] = z;

      const cervicalAo = 0.46 + 0.54 * smoothstep(0.0, 0.35, g);
      const proxAo = 1.0 - 0.22 * Math.pow(Math.abs(cp), 3.0) * (1 - 0.35 * g);
      cols[idx * 3] = Math.max(0.38, cervicalAo * proxAo);
      cols[idx * 3 + 1] = vColorG;
      // Strictly <= 0.52 on the entire flank so gallery crowns stay warm ceramic ivory (no icy opal blue)
      cols[idx * 3 + 2] = 0.10 + 0.42 * g;
    }
  }

  // 2. Polar occlusal/incisal cap rings (c = 1..C-1, rho = 1 - c/C) + center apex
  const aTop = halfMD * (1 - 0.08);
  const bTop = halfBL * p.ft;
  for (let c = 1; c < C; c++) {
    const rho = 1 - c / C;
    for (let k = 0; k < S; k++) {
      const x = rimX[k] * rho;
      const z = rimZ[k] * rho;
      const rel = loftCapRelief(cls, x / Math.max(0.5, aTop), z / Math.max(0.5, bTop), seed);
      const y = height + rel.dy;
      const idx = sideVerts + (c - 1) * S + k;
      pos[idx * 3] = x;
      pos[idx * 3 + 1] = y;
      pos[idx * 3 + 2] = z;

      cols[idx * 3] = rel.ao;
      cols[idx * 3 + 1] = vColorG;
      const tipBoost = Math.max(0, Math.min(0.20, (rel.dy / Math.max(0.3, p.hc)) * 0.20));
      cols[idx * 3 + 2] = Math.min(0.72, 0.50 + tipBoost);
    }
  }

  // Center apex
  const centerRel = loftCapRelief(cls, 0, 0, seed);
  pos[apexIdx * 3] = 0;
  pos[apexIdx * 3 + 1] = height + centerRel.dy;
  pos[apexIdx * 3 + 2] = 0;
  cols[apexIdx * 3] = centerRel.ao;
  cols[apexIdx * 3 + 1] = vColorG;
  cols[apexIdx * 3 + 2] = Math.min(0.72, 0.48 + Math.max(0, centerRel.dy / Math.max(0.3, p.hc)) * 0.18);

  // 3. Indices (welded around k = (k + 1) % S for zero seam crease; outward CCW on sides & +Y on polar cap)
  const indices: number[] = [];
  for (let j = 0; j < R; j++) {
    const r0 = j * S;
    const r1 = (j + 1) * S;
    for (let k = 0; k < S; k++) {
      const kn = (k + 1) % S;
      const a = r0 + k;
      const b = r0 + kn;
      const c = r1 + k;
      const d = r1 + kn;
      indices.push(a, c, b, b, c, d);
    }
  }

  for (let c = 0; c < C - 1; c++) {
    const outerRow = c === 0 ? R * S : sideVerts + (c - 1) * S;
    const innerRow = sideVerts + c * S;
    for (let k = 0; k < S; k++) {
      const kn = (k + 1) % S;
      const o0 = outerRow + k;
      const o1 = outerRow + kn;
      const i0 = innerRow + k;
      const i1 = innerRow + kn;
      indices.push(o0, i0, o1, o1, i0, i1);
    }
  }
  const innerMost = sideVerts + (C - 2) * S;
  for (let k = 0; k < S; k++) {
    indices.push(innerMost + k, apexIdx, innerMost + ((k + 1) % S));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Mirrors a BufferGeometry vertically across y = mirrorY while keeping outward CCW winding. */
export function mirrorGeometryVertically(source: THREE.BufferGeometry, mirrorY = 0): THREE.BufferGeometry {
  const geo = source.clone();
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, mirrorY - pos.getY(i));
  }
  pos.needsUpdate = true;

  const norm = geo.getAttribute('normal');
  if (norm) {
    for (let i = 0; i < norm.count; i++) {
      norm.setY(i, -norm.getY(i));
    }
    norm.needsUpdate = true;
  }

  if (geo.index) {
    const idx = geo.index;
    for (let t = 0; t + 2 < idx.count; t += 3) {
      const b = idx.getX(t + 1);
      const c = idx.getX(t + 2);
      idx.setX(t + 1, c);
      idx.setX(t + 2, b);
    }
    idx.needsUpdate = true;
  } else {
    for (const attr of Object.values(geo.attributes)) {
      const itemSize = attr.itemSize;
      const arr = attr.array as Float32Array;
      for (let t = 0; t + 2 < attr.count; t += 3) {
        const o1 = (t + 1) * itemSize;
        const o2 = (t + 2) * itemSize;
        for (let k = 0; k < itemSize; k++) {
          const tmp = arr[o1 + k];
          arr[o1 + k] = arr[o2 + k];
          arr[o2 + k] = tmp;
        }
      }
      attr.needsUpdate = true;
    }
  }
  return geo;
}

/** Exact closed-pose CEJ height for an upper maxillary tooth so swept gums hug every crown neck tightly. */
function upperCrownCejY(pitch: ArchToothPitch): number {
  const tipY = pitch.cls === 'incisor' ? 0.4 : pitch.cls === 'canine' ? 1.8 : 3.6;
  const tipRelief = pitch.cls === 'incisor' ? 0.15 : pitch.cls === 'canine' ? 1.9 : 1.5;
  return tipY + pitch.height + tipRelief;
}

/** Places one loftCrown onto the arch at `(s0..s1)`, orienting local +Z -> outward buccal normal. */
function placeArchCrown(pitch: ArchToothPitch, upper: boolean): THREE.BufferGeometry {
  const overjet = upper ? UPPER_OVERJET : 0;
  const sMid = 0.5 * (pitch.s0 + pitch.s1);
  const ap = sampleArchCenterline(sMid, overjet);
  // Local +X -> arch tangent (-tx, -tz so local +Z points to outward normal (ox, oz))
  // Wait: check right-handed Y-rotation `yaw`:
  // rotateY(yaw) maps (1,0,0) -> (cos yaw, 0, -sin yaw), (0,0,1) -> (sin yaw, 0, cos yaw).
  // Setting yaw = atan2(ox, oz) maps local +Z directly to (ox, 0, oz) (exact buccal outward)!
  const yaw = Math.atan2(ap.ox, ap.oz);
  const vColorG = upper ? 0.75 : 0.25;
  const raw = loftCrown(pitch.cls, pitch.md, pitch.bl, pitch.height, pitch.lod, vColorG, pitch.seed);

  let geo: THREE.BufferGeometry;
  let baseY: number;
  if (upper) {
    // Invert crown vertically so cervical neck sits up at y = topY and cusps hang down to closed occlusal plane
    geo = mirrorGeometryVertically(raw, 0);
    raw.dispose();
    baseY = upperCrownCejY(pitch);
  } else {
    geo = raw;
    // Align lower CEJ with the hero crowns' CEJ baseline so the whole 14-tooth lower occlusal plane flows as one jaw!
    baseY = pitch.cls === 'incisor' ? -9.2 : pitch.cls === 'canine' ? -9.4 : pitch.cls === 'premolar' ? -8.4 : -8.0;
  }

  geo.rotateY(yaw);
  geo.translate(ap.x, baseY, ap.z);
  return geo;
}

/** Builds Mesh C: the 10 non-hero lower mandibular teeth (37, 32, 31, 41..47) merged into 1 enamel draw. */
export function buildLowerGalleryEnamelGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const p of LOWER_ARCH_PITCHES) {
    if (p.isHero) continue;
    parts.push(placeArchCrown(p, false));
  }
  const merged = mergeBufferGeometriesSimple(parts);
  for (const g of parts) g.dispose();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/** Builds Mesh D: the 14 inverted upper maxillary teeth opened 86° around the posterior hinge. */
export function buildUpperEnamelGeometry(hingeMat: THREE.Matrix4): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const p of UPPER_ARCH_PITCHES) {
    const g = placeArchCrown(p, true);
    g.applyMatrix4(hingeMat);
    parts.push(g);
  }
  const merged = mergeBufferGeometriesSimple(parts);
  for (const g of parts) g.dispose();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

// ---------------------------------------------------------------------------------------------
// Swept multi-zone anatomical gingiva (zero staircase grid!) + Palate + ABO Plinth + Slab + Brass
// ---------------------------------------------------------------------------------------------

/** Finds the tooth pitch & normalized pitch coordinate `u in [-1..1]` at arch arc-length `s`. */
function pitchAtS(
  pitches: readonly ArchToothPitch[],
  s: number,
): { pitch: ArchToothPitch; u: number; endFade: number } {
  const first = pitches[0];
  const last = pitches[pitches.length - 1];
  if (s <= first.s0) {
    return { pitch: first, u: -1, endFade: Math.max(0, 1 - (first.s0 - s) / 4.0) };
  }
  if (s >= last.s1) {
    return { pitch: last, u: 1, endFade: Math.max(0, 1 - (s - last.s1) / 4.0) };
  }
  for (const p of pitches) {
    if (s >= p.s0 && s <= p.s1) {
      const u = ((s - p.s0) / Math.max(1e-4, p.s1 - p.s0)) * 2 - 1;
      return { pitch: p, u, endFade: 1 };
    }
  }
  return { pitch: last, u: 1, endFade: 1 };
}

/**
 * Sweeps the continuous 23-row anatomical gingival collar along the entire 14-tooth arch:
 * buccal alveolar base -> mucosa bulge -> mucogingival junction -> stippled attached gingiva ->
 * free gingival groove -> rolled crest -> margin tip -> buccal sulcus -> socket floor ->
 * lingual sulcus -> lingual margin -> lingual rolled crest -> ... -> lingual alveolar floor.
 */
function buildSweptGingivaGeometry(upper: boolean): THREE.BufferGeometry {
  const pitches = upper ? UPPER_ARCH_PITCHES : LOWER_ARCH_PITCHES;
  const overjet = upper ? UPPER_OVERJET : 0;
  const totalLen = archTotalLength(overjet);
  const sStart = Math.max(0, pitches[0].s0 - 2.2);
  const sEnd = Math.min(totalLen, pitches[pitches.length - 1].s1 + 2.2);
  const stationCount = upper ? 156 : 230;

  // 23 profile rows from buccal alveolar base over crest -> sulcus -> across socket -> lingual sulcus -> lingual floor
  // Each row computed per station from o_m, y_m, and root eminence E.
  const rows = 23;
  const cols = stationCount + 1;
  const totalVerts = cols * rows + 2; // +2 end-cap center vertices
  const pos = new Float32Array(totalVerts * 3);
  const colArr = new Float32Array(totalVerts * 3);

  const floorLingualY = -13.5;
  const baseBuccalY = -15.0;

  for (let i = 0; i <= stationCount; i++) {
    const s = sStart + ((sEnd - sStart) * i) / stationCount;
    const ap = sampleArchCenterline(s, overjet);
    const { pitch, u, endFade } = pitchAtS(pitches, s);
    const absU = Math.abs(u);
    const isEnd = i === 0 || i === stationCount;

    // Parabolic scalloped festooning: low zenith 1.0u above CEJ, sweeping smoothly up to pointed papillae (-3.2)
    const yZenithB = pitch.cejBuccal + 1.0;
    const yZenithL = pitch.cejLingual + 1.0;
    const yPapilla = -3.2;
    const scallop = Math.pow(absU, 3.2);
    const yMB = yZenithB + (yPapilla - yZenithB) * scallop;
    const yML = yZenithL + (yPapilla - yZenithL) * scallop;

    // CEJ outline hugs the tooth width and pinches smoothly into interproximal embrasures
    const halfBL = pitch.bl * 0.5;
    const cejOutline = halfBL * 0.84 * Math.pow(Math.max(0.08, 1 - 0.52 * Math.pow(absU, 2.4)), 0.5);
    const om = Math.max(cejOutline, 0.36 * halfBL) * (0.45 + 0.55 * endFade);
    const E = Math.pow(Math.max(0, 1 - u * u), 2) * (pitch.cls === 'canine' ? 1.6 : 1.0) * endFade;

    // 23 profile stations: (signed radial offset from arch centerline, y in lower frame, zone g, ao)
    // Positive radial = buccal outward (+ox, +oz); negative radial = lingual inward (-ox, -oz).
    const prof: Array<[number, number, number, number]> = [
      // Buccal side (outside -> inside toward sulcus)
      [om + 3.2 + 1.2 * E, baseBuccalY, 0.0, 0.82],
      [om + 2.8 + 1.15 * E, -14.1, 0.0, 0.88],
      [om + 2.4 + 1.1 * E, -13.0, 0.0, 0.92],
      [om + 2.15 + 1.0 * E, Math.min(-11.2, yMB - 4.4), 0.05, 0.94],
      [om + 1.9 + 0.9 * E, yMB - 3.4, 0.12, 0.96],
      [om + 1.58 + 0.75 * E, yMB - 2.65, 0.26, 0.97],
      [om + 1.25 + 0.6 * E, yMB - 1.9, 0.38, 0.98],
      [om + 0.75, yMB - 0.75, 0.60, 0.92],
      [om + 0.42, yMB - 0.10, 0.92, 0.98],
      [om + 0.12, yMB, 1.0, 0.96],
      [om - 0.20, yMB - 0.45, 1.0, 0.45],
      // Socket interior floor (deep under crowns so gum never pokes through playable enamel)
      [0.0, Math.min(yMB, yML) - 2.6, 0.5, 0.38],
      // Lingual side (sulcus -> outward toward tongue floor / palate rim)
      [-(om - 0.20), yML - 0.45, 1.0, 0.45],
      [-(om + 0.12), yML, 1.0, 0.96],
      [-(om + 0.42), yML - 0.10, 0.92, 0.98],
      [-(om + 0.75), yML - 0.75, 0.60, 0.92],
      [-(om + 1.25 + 0.45 * E), yML - 1.9, 0.38, 0.97],
      [-(om + 1.58 + 0.55 * E), yML - 2.65, 0.26, 0.95],
      [-(om + 1.9 + 0.65 * E), yML - 3.4, 0.12, 0.93],
      [-(om + 2.15 + 0.7 * E), Math.min(-11.0, yML - 4.4), 0.05, 0.90],
      [-(om + 2.4 + 0.75 * E), -12.4, 0.0, 0.86],
      [-(om + 2.75 + 0.75 * E), -13.0, 0.0, 0.84],
      [-(om + 3.1 + 0.75 * E), floorLingualY, 0.0, 0.80],
    ];

    // If upper jaw, align each station directly to that tooth's exact CEJ height so the coral margin
    // hugs every upper crown neck with zero floating gap, and blend the outer mucosa cleanly into the
    // ABO maxillary plaster cast at y = 22.8.
    const upperOffsetY = upperCrownCejY(pitch) + pitch.cejBuccal;
    for (let r = 0; r < rows; r++) {
      let [radOff, py, gz, ao] = prof[r];
      if (isEnd) {
        radOff *= 0.86;
        py = Math.min(py, -8.5);
      }
      const wx = ap.x + ap.ox * radOff;
      const wz = ap.z + ap.oz * radOff;
      let wy = upper ? upperOffsetY - py : py;
      if (upper) {
        // Outer alveolar base (r = 0..2) and palatal border (r = 21..22) land smoothly onto the cast/palate seam
        if (r === 0) wy = 22.8;
        else if (r === 1) wy = Math.min(22.5, Math.max(wy, 21.4));
        else if (r === 22) wy = 16.4;
      }
      const idx = i * rows + r;
      pos[idx * 3] = wx;
      pos[idx * 3 + 1] = wy;
      pos[idx * 3 + 2] = wz;
      colArr[idx * 3] = ao;
      colArr[idx * 3 + 1] = gz;
      colArr[idx * 3 + 2] = 0.0; // soft tissue
    }
  }

  // End cap center vertices
  const startCapIdx = cols * rows;
  const endCapIdx = startCapIdx + 1;
  const ap0 = sampleArchCenterline(sStart, overjet);
  const ap1 = sampleArchCenterline(sEnd, overjet);
  const capY = upper ? 18.8 : -11.5;
  pos[startCapIdx * 3] = ap0.x;
  pos[startCapIdx * 3 + 1] = capY;
  pos[startCapIdx * 3 + 2] = ap0.z;
  colArr[startCapIdx * 3] = 0.78;
  colArr[startCapIdx * 3 + 1] = 0.0;
  colArr[startCapIdx * 3 + 2] = 0.0;

  pos[endCapIdx * 3] = ap1.x;
  pos[endCapIdx * 3 + 1] = capY;
  pos[endCapIdx * 3 + 2] = ap1.z;
  colArr[endCapIdx * 3] = 0.78;
  colArr[endCapIdx * 3 + 1] = 0.0;
  colArr[endCapIdx * 3 + 2] = 0.0;

  const indices: number[] = [];
  // Winding check at near leg (i increases westward: T_s = (-1, 0, 0)):
  // r increases from buccal (+Z, low) UP over the buccal crest -> socket -> lingual (-Z):
  // On buccal outer slope: T_r = (0, +1, 0) roughly -> T_s x T_r = (-1,0,0) x (0,1,0) = (0,0,-1) (inward).
  // So T_r x T_s = (0,0,+1) (OUTWARD buccal +Z!).
  // On top crest: T_r = (0, 0, -1), T_r x T_s = (0,0,-1) x (-1,0,0) = (0,+1,0) (UPWARD +Y!).
  // Therefore lower uses (a = (i,r), c = (i,r+1), b = (i+1,r)): (c-a) x (b-a) = T_r x T_s = OUTWARD!
  // Upper mirrors Y, so flip triangle order to (a, b, c), (b, d, c)!
  for (let i = 0; i < stationCount; i++) {
    const r0 = i * rows;
    const r1 = (i + 1) * rows;
    for (let r = 0; r < rows - 1; r++) {
      const a = r0 + r;
      const b = r1 + r;
      const c = r0 + r + 1;
      const d = r1 + r + 1;
      if (!upper) indices.push(a, c, b, b, c, d);
      else indices.push(a, b, c, b, d, c);
    }
  }

  // Close distal ends with outward normals (startCap faces -T_s = +X; endCap faces +T_s)
  const lastRow = stationCount * rows;
  for (let r = 0; r < rows - 1; r++) {
    if (!upper) {
      indices.push(startCapIdx, r + 1, r);
      indices.push(endCapIdx, lastRow + r, lastRow + r + 1);
    } else {
      indices.push(startCapIdx, r, r + 1);
      indices.push(endCapIdx, lastRow + r + 1, lastRow + r);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Evaluates the transverse half-width of the inner lingual arch boundary at midline station `alongM`.
 * Used for both the lower lingual tongue floor and the sculpted domed upper hard palate.
 */
function innerArchHalfWidth(alongM: number, overjet: number): number {
  const R = LOWER_ARC_R + overjet;
  const inset = 11.2;
  const rInner = Math.max(3.5, R - inset);
  if (alongM < 0) {
    // Anterior circular interior from alongM = -rInner .. 0
    const t = Math.max(-1, Math.min(0, alongM / rInner));
    return rInner * Math.sqrt(Math.max(0.02, 1 - t * t));
  }
  // Posterior legs diverge at 15 deg from midline (tan 15 deg = 0.26795)
  return rInner + alongM * Math.tan(ARCH_BETA);
}

/**
 * Builds the smooth lower lingual floor of mouth (`y = -13.5`) bridging between the left and right
 * lingual mucosal borders so the lower arch interior is seamlessly sculpted coral tissue.
 */
function buildLowerLingualFloorGeometry(): THREE.BufferGeometry {
  const segP = 20;
  const segQ = 16;
  const cols = segQ + 1;
  const rows = segP + 1;
  const pos = new Float32Array(rows * cols * 3);
  const colArr = new Float32Array(rows * cols * 3);

  const mStart = -11.5;
  const mEnd = 68.5;

  for (let i = 0; i <= segP; i++) {
    const p = i / segP;
    const alongM = mStart + (mEnd - mStart) * p;
    const halfW = innerArchHalfWidth(alongM, 0) + 1.8;
    for (let j = 0; j <= segQ; j++) {
      const q = -1 + (2 * j) / segQ;
      const acrossA = q * halfW;
      const [wx, wz] = midlineToWorldXZ(alongM, acrossA);
      // Gentle sublingual depression in the middle rising slightly toward the lingual gum border
      const dome = -14.4 + 0.9 * Math.pow(Math.abs(q), 1.8);
      const idx = i * cols + j;
      pos[idx * 3] = wx;
      pos[idx * 3 + 1] = dome;
      pos[idx * 3 + 2] = wz;
      colArr[idx * 3] = 0.72 + 0.18 * Math.abs(q);
      colArr[idx * 3 + 1] = 0.04; // smooth mucosa
      colArr[idx * 3 + 2] = 0.0;
    }
  }

  const indices: number[] = [];
  // +m x +a = (cosB,0,-sinB) x (sinB,0,cosB) = (0, -1, 0), so (a, b, c) faces +Y upward!
  for (let i = 0; i < segP; i++) {
    for (let j = 0; j < segQ; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the vaulted anatomical hard palate (44 x 26 grid, 30 rows concentrated in p = 0.05..0.42
 * for razor-sharp anterior palatal rugae, median palatine raphe, and incisive papilla!).
 * Built in closed upper rest pose (hanging dome from palatal gum y ≈ 23 up to apex y ≈ 31,
 * facing DOWNWARD toward the tongue/cab before the 86° hinge rotates it to face west!).
 */
function buildHardPalateGeometry(): THREE.BufferGeometry {
  const segP = 44;
  const segQ = 26;
  const cols = segQ + 1;
  const rows = segP + 1;
  const pos = new Float32Array(rows * cols * 3);
  const colArr = new Float32Array(rows * cols * 3);

  // Non-uniform p distribution: concentrate 30 rows in p = 0.05..0.42 for crisp rugae folds
  const pSamples = new Float32Array(rows);
  for (let i = 0; i <= segP; i++) {
    if (i <= 4) {
      pSamples[i] = (i / 4) * 0.05;
    } else if (i <= 34) {
      pSamples[i] = 0.05 + ((i - 4) / 30) * 0.37;
    } else {
      pSamples[i] = 0.42 + ((i - 34) / (segP - 34)) * 0.58;
    }
  }

  const mStart = -14.2;
  const mEnd = 71.5;
  const yGum = 16.0;
  const rugaeP = [0.12, 0.20, 0.28, 0.36];

  for (let i = 0; i <= segP; i++) {
    const p = pSamples[i];
    const alongM = mStart + (mEnd - mStart) * p;
    const halfW = innerArchHalfWidth(alongM, UPPER_OVERJET) + 2.4;
    const rearBlend = smoothstep(0.90, 1.0, p);

    for (let j = 0; j <= segQ; j++) {
      const q = -1 + (2 * j) / segQ;
      const absQ = Math.abs(q);
      const acrossA = q * halfW;
      const [wx, wz] = midlineToWorldXZ(alongM, acrossA);

      // Domed palatal vault arching upward into +Y inside the maxillary cast (yGum 16.0 -> apex 22.2 < cast 22.8)
      const vault = (3.4 + 2.8 * smoothstep(0.1, 0.7, p)) * (1 - Math.pow(absQ, 2.2));

      // Palatal rugae: 4 undulating transverse ridges fanning outward from the midline
      let rugae = 0;
      if (absQ > 0.06 && absQ < 0.90) {
        const edgeFade = smoothstep(0.06, 0.14, absQ) * (1 - smoothstep(0.76, 0.90, absQ));
        for (let k = 0; k < rugaeP.length; k++) {
          const pk = rugaeP[k] + 0.05 * absQ + 0.012 * Math.sin(9.0 * absQ + k);
          rugae = Math.max(rugae, 0.72 * Math.exp(-Math.pow((p - pk) / 0.016, 2)) * edgeFade);
        }
      }
      // Median palatine raphe & anterior incisive papilla
      const raphe = 0.32 * Math.exp(-Math.pow(q / 0.035, 2)) * smoothstep(0.06, 0.12, p) * (1 - rearBlend);
      const papilla = 0.72 * Math.exp(-Math.pow((p - 0.05) / 0.03, 2) - Math.pow(q / 0.06, 2));

      // Relief protrudes INWARD (downward toward mouth cavity, i.e., -Y in closed upper pose)
      const relief = (rugae + raphe + papilla) * (1 - rearBlend);
      const rawY = yGum + vault - relief;
      // Blend the posterior border cleanly into the ABO maxillary plaster base (y = 22.8) with zero seam
      const y = rawY + (22.8 - rawY) * rearBlend;

      const idx = i * cols + j;
      pos[idx * 3] = wx;
      pos[idx * 3 + 1] = y;
      pos[idx * 3 + 2] = wz;

      // Subtle AO darkening in the valleys between rugae & at the palatal vault margin
      const ao = Math.max(0.56, 0.90 - 0.16 * Math.pow(absQ, 2.8) + 0.10 * relief);
      colArr[idx * 3] = Math.min(1.0, ao);
      // Palatal tissue: keratinized attached mucosa (g = 0.32..0.88 on rugae crests)
      colArr[idx * 3 + 1] = Math.min(0.88, 0.32 + 0.48 * relief);
      colArr[idx * 3 + 2] = 0.0;
    }
  }

  const indices: number[] = [];
  // Must face DOWNWARD (-Y in closed upper pose -> faces WEST into the cab after 86° hinge!)
  // (+m) x (+a) = -Y -> (a, c, b) has (c-a) x (b-a) = (+m) x (+a) = -Y!
  for (let i = 0; i < segP; i++) {
    for (let j = 0; j < segQ; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an American Board of Orthodontics (ABO) trimmed horseshoe study-cast 2D outline
 * in midline coordinates `(alongM, acrossA)`: rounded parabolic anterior curve, flaring lateral
 * walls, two crisp 115° posterior heel cuts, and a flat rear border perpendicular to midline.
 * Returns points ordered CCW in `(alongM, acrossA)` (Wait: verify world XZ winding explicitly!).
 */
function aboCastOutline(expand: number, upper: boolean): Array<[number, number]> {
  const overjet = upper ? UPPER_OVERJET : 0;
  const rAnt = LOWER_ARC_R + overjet + 12.6 + expand;
  const mRear = 74.5 + expand;
  const mHeel = 62.5 + expand * 0.7;
  const aSide = 46.8 + overjet + expand;
  const aHeel = 37.8 + overjet + expand * 0.8;

  const pts: Array<[number, number]> = [];
  // Walk from near-posterior heel corner -> lateral near wall -> anterior curve -> lateral far wall -> far heel -> rear
  // 1. Flat rear border (m = mRear, acrossA from -aHeel to +aHeel)
  pts.push([mRear, -aHeel]);
  pts.push([mRear, 0]);
  pts.push([mRear, aHeel]);
  // 2. Near-side 115° heel cut -> near lateral corner
  pts.push([mHeel, aSide]);
  // 3. Near lateral straight flank forward to anterior tangent point (m = 0)
  for (let k = 1; k <= 6; k++) {
    const t = k / 6;
    const m = mHeel * (1 - t);
    const a = aSide + (rAnt - aSide) * t;
    pts.push([m, a]);
  }
  // 4. Rounded parabolic anterior arc (angle from +pi/2 around pi to -pi/2 in (m, a))
  const antSegs = 28;
  for (let k = 1; k < antSegs; k++) {
    const ang = Math.PI * 0.5 + (Math.PI * k) / antSegs; // pi/2 .. 3pi/2
    const m = Math.cos(ang) * rAnt * 1.04;
    const a = Math.sin(ang) * rAnt;
    pts.push([m, a]);
  }
  // 5. Far lateral straight flank back to far heel corner
  for (let k = 0; k <= 6; k++) {
    const t = k / 6;
    const m = mHeel * t;
    const a = -(rAnt + (aSide - rAnt) * t);
    pts.push([m, a]);
  }
  return pts;
}

/**
 * Builds a clean multi-ring extruded solid with DUPLICATED sharp material-boundary rings so
 * ivory plaster (`g = 0`), walnut slab (`g = 0.5`), and recessed brass bands (`g = 1.0`) never
 * bleed colors across triangles.
 */
function buildExtrudedCastBody(
  rings: ReadonlyArray<{ expand: number; y: number; g: number; ao: number }>,
  upper: boolean,
  capTop: { y: number; g: number; ao: number } | null,
  capBottom: { y: number; g: number; ao: number } | null,
): THREE.BufferGeometry {
  const sampleOutlines = rings.map((r) => aboCastOutline(r.expand, upper));
  const segs = sampleOutlines[0].length;
  const ringVerts = segs + 1;
  const sideVertCount = rings.length * ringVerts;
  const extraCaps = (capTop ? 1 + segs : 0) + (capBottom ? 1 + segs : 0);
  const pos = new Float32Array((sideVertCount + extraCaps) * 3);
  const col = new Float32Array((sideVertCount + extraCaps) * 3);

  for (let r = 0; r < rings.length; r++) {
    const spec = rings[r];
    const outline = sampleOutlines[r];
    for (let i = 0; i <= segs; i++) {
      const [m, a] = outline[i % segs];
      const [wx, wz] = midlineToWorldXZ(m, a);
      const idx = r * ringVerts + i;
      pos[idx * 3] = wx;
      pos[idx * 3 + 1] = spec.y;
      pos[idx * 3 + 2] = wz;
      col[idx * 3] = spec.ao;
      col[idx * 3 + 1] = spec.g;
      col[idx * 3 + 2] = 1.0; // hard material branch
    }
  }

  const indices: number[] = [];
  // Winding check: on near lateral wall (a = +aSide), outline walks anteriorly (T = -m).
  // Downward along rings (r -> r+1 where y decreases): D = (0, -1, 0).
  // T x D = (-m) x (-Y) = +a (OUTWARD near buccal!) -> (a, b, c), (b, d, c) when dy < 0!
  for (let r = 0; r < rings.length - 1; r++) {
    const dy = rings[r + 1].y - rings[r].y;
    // Skip zero-thickness duplicate-ring seams where material code changes cleanly
    if (Math.abs(dy) < 1e-4 && Math.abs(rings[r + 1].expand - rings[r].expand) < 1e-4) continue;
    const row0 = r * ringVerts;
    const row1 = (r + 1) * ringVerts;
    const flip = dy > 0;
    for (let i = 0; i < segs; i++) {
      const a = row0 + i;
      const b = row0 + i + 1;
      const c = row1 + i;
      const d = row1 + i + 1;
      if (!flip) indices.push(a, b, c, b, d, c);
      else indices.push(a, c, b, b, c, d);
    }
  }

  // Separate cap vertices so cap normals are crisp flat +/-Y (zero normal bleed into vertical walls)
  let cursor = sideVertCount;
  const [cx, cz] = midlineToWorldXZ(22.0, 0.0);

  if (capTop) {
    const centerIdx = cursor++;
    pos[centerIdx * 3] = cx;
    pos[centerIdx * 3 + 1] = capTop.y;
    pos[centerIdx * 3 + 2] = cz;
    col[centerIdx * 3] = capTop.ao;
    col[centerIdx * 3 + 1] = capTop.g;
    col[centerIdx * 3 + 2] = 1.0;

    const rimStart = cursor;
    const topRingIdx = rings[0].y >= rings[rings.length - 1].y ? 0 : rings.length - 1;
    const outline = sampleOutlines[topRingIdx];
    for (let i = 0; i < segs; i++) {
      const [m, a] = outline[i];
      const [wx, wz] = midlineToWorldXZ(m, a);
      pos[cursor * 3] = wx;
      pos[cursor * 3 + 1] = capTop.y;
      pos[cursor * 3 + 2] = wz;
      col[cursor * 3] = capTop.ao;
      col[cursor * 3 + 1] = capTop.g;
      col[cursor * 3 + 2] = 1.0;
      cursor++;
    }
    // Check top cap (+Y): from center to near side is +a; next vertex along outline is -m.
    // (+a) x (-m) = (0, -1, 0), so reverse order (center, next, cur) -> +Y!
    for (let i = 0; i < segs; i++) {
      indices.push(centerIdx, rimStart + ((i + 1) % segs), rimStart + i);
    }
  }

  if (capBottom) {
    const centerIdx = cursor++;
    pos[centerIdx * 3] = cx;
    pos[centerIdx * 3 + 1] = capBottom.y;
    pos[centerIdx * 3 + 2] = cz;
    col[centerIdx * 3] = capBottom.ao;
    col[centerIdx * 3 + 1] = capBottom.g;
    col[centerIdx * 3 + 2] = 1.0;

    const rimStart = cursor;
    const botRingIdx = rings[0].y <= rings[rings.length - 1].y ? 0 : rings.length - 1;
    const outline = sampleOutlines[botRingIdx];
    for (let i = 0; i < segs; i++) {
      const [m, a] = outline[i];
      const [wx, wz] = midlineToWorldXZ(m, a);
      pos[cursor * 3] = wx;
      pos[cursor * 3 + 1] = capBottom.y;
      pos[cursor * 3 + 2] = wz;
      col[cursor * 3] = capBottom.ao;
      col[cursor * 3 + 1] = capBottom.g;
      col[cursor * 3 + 2] = 1.0;
      cursor++;
    }
    // Bottom cap (-Y): (center, cur, next)
    for (let i = 0; i < segs; i++) {
      indices.push(centerIdx, rimStart + i, rimStart + ((i + 1) % segs));
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Stamps uniform hard-material vertex colors (`b = 1`, `g = matCode`, `r = ao`) onto any BufferGeometry. */
function paintHardGeo(geo: THREE.BufferGeometry, matG: number, ao = 0.92): THREE.BufferGeometry {
  const n = geo.attributes.position.count;
  const cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    cols[i * 3] = ao;
    cols[i * 3 + 1] = matG;
    cols[i * 3 + 2] = 1.0;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return geo;
}

/** Builds a tapered brass cylinder between two 3D points (`g = 1.0, b = 1.0`). */
function buildBrassRod(
  a: THREE.Vector3,
  b: THREE.Vector3,
  rA: number,
  rB: number,
  segs = 14,
  ao = 0.94,
): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = Math.max(0.05, dir.length());
  const geo = new THREE.CylinderGeometry(rB, rA, len, segs, 1);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  geo.applyQuaternion(q);
  geo.translate((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5);
  return paintHardGeo(geo, 1.0, ao);
}

/** Builds a machined rectangular brass bar between two 3D points (`g = 1.0, b = 1.0`). */
function buildBrassBeam(
  a: THREE.Vector3,
  b: THREE.Vector3,
  width: number,
  height: number,
): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = Math.max(0.1, dir.length());
  const geo = new THREE.BoxGeometry(width, len, height);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  geo.applyQuaternion(q);
  geo.translate((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5);
  return paintHardGeo(geo, 1.0, 0.94);
}

/**
 * Builds Mesh B (`museum-lower-base`):
 * - Continuous 23-row arch-swept lower gingiva + smooth lingual floor
 * - ABO-trimmed ivory plaster study cast with recessed 0.5 u brass museum strip
 * - Chamfered dark walnut display slab (extends 4 u past plinth, grounds both table & cab horizon)
 * - Twin tapered brass articulator posts at (90.2, 18.5) & (66.4, -70.3), collars, condyle balls,
 *   horizontal hinge axle, knurled end knobs, and anterior brass incisal guide cup!
 */
export function buildLowerBaseGeometry(): {
  geometry: THREE.BufferGeometry;
  boardBox: THREE.Box3;
} {
  const parts: THREE.BufferGeometry[] = [];

  // 1. Swept multi-zone lower gingiva + lingual floor
  parts.push(buildSweptGingivaGeometry(false));
  parts.push(buildLowerLingualFloorGeometry());

  // 2. ABO-trimmed lower ivory plaster plinth (y = -15.0 .. -19.5) with recessed brass cove (-17.2 .. -18.0)
  const plinthGeo = buildExtrudedCastBody(
    [
      { expand: -0.6, y: -14.85, g: 0.0, ao: 0.72 },
      { expand: 0.0, y: -15.0, g: 0.0, ao: 0.96 },
      { expand: 0.85, y: -15.4, g: 0.0, ao: 0.98 },
      { expand: 1.05, y: -17.2, g: 0.0, ao: 0.90 },
      // Sharp material break into recessed brass trim strip (0.5 u inset cove)
      { expand: 1.05, y: -17.2, g: 1.0, ao: 0.72 },
      { expand: 0.55, y: -17.32, g: 1.0, ao: 0.94 },
      { expand: 0.55, y: -17.88, g: 1.0, ao: 0.94 },
      { expand: 1.05, y: -18.0, g: 1.0, ao: 0.72 },
      // Back to ivory plaster down to walnut slab
      { expand: 1.05, y: -18.0, g: 0.0, ao: 0.88 },
      { expand: 1.25, y: -19.5, g: 0.0, ao: 0.78 },
    ],
    false,
    { y: -14.85, g: 0.0, ao: 0.74 },
    { y: -19.5, g: 0.0, ao: 0.65 },
  );
  parts.push(plinthGeo);

  // 3. Chamfered walnut display board (y = -19.5 .. -21.5, reaching 4 u past the plinth footprint)
  const slabGeo = buildExtrudedCastBody(
    [
      { expand: 4.4, y: -19.5, g: 0.5, ao: 0.94 },
      { expand: 5.15, y: -19.9, g: 0.5, ao: 0.96 },
      { expand: 5.25, y: -21.2, g: 0.5, ao: 0.84 },
      { expand: 4.95, y: -21.5, g: 0.5, ao: 0.70 },
    ],
    false,
    { y: -19.5, g: 0.5, ao: 0.90 },
    { y: -21.5, g: 0.5, ao: 0.62 },
  );
  parts.push(slabGeo);

  // 4. Lower brass articulator posts, collars, condyle spheres, axle, knurled end knobs, anterior cup
  const postNear = new THREE.Vector3(90.2, 15.0, 18.5);
  const postFar = new THREE.Vector3(66.4, 15.0, -70.3);
  const baseNear = new THREE.Vector3(90.2, -19.5, 18.5);
  const baseFar = new THREE.Vector3(66.4, -19.5, -70.3);

  for (const [base, top] of [
    [baseNear, postNear],
    [baseFar, postFar],
  ] as const) {
    // Tapered brass post (r 2.4 -> 1.9)
    parts.push(buildBrassRod(base, top, 2.4, 1.9, 16, 0.94));
    // Machined base flange collar on walnut slab
    const collar = new THREE.CylinderGeometry(3.5, 4.1, 2.0, 18);
    collar.translate(base.x, base.y + 1.0, base.z);
    parts.push(paintHardGeo(collar, 1.0, 0.92));
    // Mid-height decorative machined collar ring
    const midCollar = new THREE.CylinderGeometry(2.65, 2.65, 1.4, 16);
    midCollar.translate(base.x, -4.0, base.z);
    parts.push(paintHardGeo(midCollar, 1.0, 0.96));
    // Condyle ball (r = 3.0) at the hinge joint
    const condyle = new THREE.SphereGeometry(3.0, 16, 12);
    condyle.translate(top.x, top.y, top.z);
    parts.push(paintHardGeo(condyle, 1.0, 0.98));
  }

  // Horizontal hinge axle (r = 1.2) extending slightly past both condyles to knurled brass end knobs
  const axisVec = new THREE.Vector3(ARCH_AXIS.x, 0, ARCH_AXIS.z).normalize();
  const knobNear = postNear.clone().addScaledVector(axisVec, 4.8);
  const knobFar = postFar.clone().addScaledVector(axisVec, -4.8);
  parts.push(buildBrassRod(knobFar, knobNear, 1.2, 1.2, 14, 0.94));
  for (const [kPos, dirSign] of [
    [knobNear, 1],
    [knobFar, -1],
  ] as const) {
    const kEnd = kPos.clone().addScaledVector(axisVec, dirSign * 2.2);
    parts.push(buildBrassRod(kPos, kEnd, 2.2, 2.1, 14, 0.96));
  }

  // Anterior incisal guide cup sitting cleanly on the walnut board in front of the central incisors
  const [cupX, cupZ] = midlineToWorldXZ(-37.2, 0.0);
  const cupBase = new THREE.CylinderGeometry(3.8, 4.5, 1.5, 18);
  cupBase.translate(cupX, -18.75, cupZ);
  parts.push(paintHardGeo(cupBase, 1.0, 0.92));
  const cupRim = new THREE.CylinderGeometry(3.2, 3.6, 1.0, 18);
  cupRim.translate(cupX, -17.6, cupZ);
  parts.push(paintHardGeo(cupRim, 1.0, 0.96));

  const merged = mergeBufferGeometriesSimple(parts);
  for (const g of parts) g.dispose();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();

  return { geometry: merged, boardBox: merged.boundingBox!.clone() };
}

/**
 * Builds Mesh E (`museum-upper-base`, same gingiva ShaderMaterial instance):
 * - Swept upper maxillary scalloped gingiva
 * - Vaulted hard palate with 4 pairs of undulating rugae, median raphe & incisive papilla
 * - ABO-trimmed maxillary ivory study cast (flat back at y = 34 in closed pose) with brass trim band
 * - Upper brass articulator frame arm (6 x 2.2) + ringed anterior incisal pin (r = 1.3, rings every 5 u)
 * All transformed into the 86°-opened pose by `hingeMat`.
 */
export function buildUpperBaseGeometry(hingeMat: THREE.Matrix4): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 1. Swept upper gingiva + vaulted hard palate with rugae
  parts.push(buildSweptGingivaGeometry(true));
  parts.push(buildHardPalateGeometry());

  // 2. ABO-trimmed upper maxillary ivory plaster cast (y = 22.8 .. 29.0) sitting flush behind the
  //    buccal gum border (wy = 22.8) so the entire vaulted hard palate (y = 16.0 .. 22.2) stays exposed!
  const upperCast = buildExtrudedCastBody(
    [
      { expand: -0.4, y: 22.8, g: 0.0, ao: 0.74 },
      { expand: 0.85, y: 23.5, g: 0.0, ao: 0.92 },
      { expand: 1.05, y: 25.4, g: 0.0, ao: 0.92 },
      // Recessed brass trim strip
      { expand: 1.05, y: 25.4, g: 1.0, ao: 0.74 },
      { expand: 0.6, y: 25.52, g: 1.0, ao: 0.95 },
      { expand: 0.6, y: 26.08, g: 1.0, ao: 0.95 },
      { expand: 1.05, y: 26.2, g: 1.0, ao: 0.74 },
      // Upper chamfered plaster back at y = 29.0
      { expand: 1.05, y: 26.2, g: 0.0, ao: 0.94 },
      { expand: 0.85, y: 28.4, g: 0.0, ao: 0.98 },
      { expand: 0.0, y: 29.0, g: 0.0, ao: 0.96 },
    ],
    true,
    { y: 29.0, g: 0.0, ao: 0.96 },
    { y: 22.8, g: 0.0, ao: 0.70 },
  );
  parts.push(upperCast);

  // 3. Upper brass articulator frame: compact twin brackets from condyles to a 6 x 2.2 central arm + ringed incisal pin
  const postNear = new THREE.Vector3(90.2, 15.0, 18.5);
  const postFar = new THREE.Vector3(66.4, 15.0, -70.3);
  const [armRearX, armRearZ] = midlineToWorldXZ(78.0, 0.0);
  const [armFrontX, armFrontZ] = midlineToWorldXZ(-38.0, 0.0);
  const armY = 31.2;

  const rearJunction = new THREE.Vector3(armRearX, armY, armRearZ);
  const frontTip = new THREE.Vector3(armFrontX, armY, armFrontZ);

  // Condyle-to-upper-frame brass risers & crossbar
  const topNear = new THREE.Vector3(postNear.x, armY, postNear.z);
  const topFar = new THREE.Vector3(postFar.x, armY, postFar.z);
  parts.push(buildBrassRod(postNear, topNear, 1.8, 1.6, 14, 0.95));
  parts.push(buildBrassRod(postFar, topFar, 1.8, 1.6, 14, 0.95));
  parts.push(buildBrassBeam(topFar, topNear, 2.6, 2.2));
  // Main 6 x 2.2 brass upper articulator arm running along the midline over the maxillary cast
  parts.push(buildBrassBeam(rearJunction, frontTip, 6.0, 2.2));
  // Mounting boss bolting upper arm cleanly into the maxillary ivory cast
  const [bossX, bossZ] = midlineToWorldXZ(22.0, 0.0);
  const boss = new THREE.CylinderGeometry(4.4, 5.2, 2.4, 18);
  boss.translate(bossX, 29.8, bossZ);
  parts.push(paintHardGeo(boss, 1.0, 0.94));

  // Anterior ringed brass incisal pin (r = 1.3, extending down from upper arm with rings every 5 u)
  const pinTop = new THREE.Vector3(armFrontX, armY + 4.0, armFrontZ);
  const pinBot = new THREE.Vector3(armFrontX, 3.0, armFrontZ);
  parts.push(buildBrassRod(pinBot, pinTop, 1.3, 1.3, 14, 0.96));
  const pinCollar = new THREE.CylinderGeometry(2.4, 2.4, 3.2, 16);
  pinCollar.translate(armFrontX, armY, armFrontZ);
  parts.push(paintHardGeo(pinCollar, 1.0, 0.95));
  for (let ry = 7.0; ry <= 27.0; ry += 5.0) {
    const ring = new THREE.CylinderGeometry(1.62, 1.62, 0.55, 14);
    ring.translate(armFrontX, ry, armFrontZ);
    parts.push(paintHardGeo(ring, 1.0, 0.88));
  }

  const merged = mergeBufferGeometriesSimple(parts);
  for (const g of parts) g.dispose();
  merged.applyMatrix4(hingeMat);
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}
