// The bristles of HYDRA-1's brush as the pilot sees them, a metre and a half away: each of the 21 tufts is a
// bundle of seven tapered bristles, white and teal by turns, shaded where they grow out of the head and
// dirty only at their tips. The flat game's tufts (EntityBatchRenderer) are single pegs for a camera far
// above, and the table view keeps them.

import * as THREE from 'three';
import { TUFT_LOCAL_OFFSETS } from '../scrubFeel';
import { BRUSH, type BrushPose } from './brushPose';

/** A cab tuft's own height: the root at 0, the tips below it. */
export const CAB_TUFT_Y = { root: 0, tip: -BRUSH.bristle, height: BRUSH.bristle } as const;
/** Where the tufts' roots stand in HYDRA-1's own frame when no brush pose is given (the flat game's place). */
const BARE_ROOT_Y = -0.27;
/** The tufts grow this much closer together out of the head than their tips stand on the street, as a real brush's fan out. */
const ROOTS_IN = 0.9;

const STRANDS = 7;
/** Each bristle has three flat sides; every side is drawn as this many fine filaments (BRISTLE_FIBRE_PATCH). */
const SIDES = 3;
const FILAMENTS = 3;
/** A bristle's rings from root to tip: how far down, its radius, and how far it stands from the bundle's middle. */
const RINGS: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0.0205, 0.0225],
  [0.52, 0.0192, 0.024],
  [1, 0.0105, 0.0315],
];

/** The flat game's tuft colours, and the cab's: white and teal by turns, so the row nearest the pilot has both. */
export function tuftColor(i: number, cab: boolean): number {
  if (!cab) return i % 3 === 1 ? 0x5eead4 : 0xf0fdfa;
  return (Math.floor(i / 3) + (i % 3)) % 2 === 1 ? 0x19cbb6 : 0xe9f1f4;
}

/** The rows behind the one nearest the pilot stand in the head's shade (shares of their light). */
const ROW_LIGHT = [1, 0.74, 0.56] as const;
/** How far a full load of plaque takes a tip toward the plaque's own colour. */
export const TIP_DIRT = 0.85;
/**
 * Bristles are nylon and let light through: this much of their light comes from all round them, whichever way
 * the brush looks. As plain solids they turned from white to steel grey with the heading.
 */
export const BRISTLE_GLOW = 2;
/** The shared shader's light on a surface half turned to it (0.38 + 0.72 / 2) with the glow: a colour comes out as written there. */
const FULL_LIGHT = 0.74 + BRISTLE_GLOW;

/**
 * One tuft: seven three-sided bristles hanging from y 0, close together at the head and apart at the tips.
 * `aTipWeight` runs from 0 at the root to 1 at the tip (the flex of closeUp.ts). `aStrand` is each bristle's own
 * shade (the ones on the pilot's side, −x, are the lightest) and the way round it, for the fine filaments.
 */
export function bristleBundle(): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const weight: number[] = [];
  const strand: number[] = [];
  const index: number[] = [];
  const row = SIDES + 1;
  for (let s = 0; s < STRANDS; s++) {
    const round = s === 0 ? 0 : ((s - 0.5) / (STRANDS - 1)) * Math.PI * 2;
    const out = s === 0 ? 0 : 1;
    // Every other bristle is a hair shorter: a brush's tips are never one flat cut.
    const long = s % 2 === 1 ? 1 : 0.97;
    const own = s === 0 ? 0.6 : 0.86 - 0.18 * Math.cos(round) - (s % 2 === 0 ? 0.08 : 0);
    const first = pos.length / 3;
    for (const [down, radius, apart] of RINGS) {
      for (let k = 0; k < row; k++) {
        // One flat side looks out of the bundle, so the six round the middle one close to a round tuft.
        const a = round + Math.PI + (k / SIDES) * Math.PI * 2;
        const x = Math.cos(a) + Math.cos(round) * out;
        const z = Math.sin(a) + Math.sin(round) * out;
        const n = Math.hypot(x, z) || 1;
        pos.push(Math.cos(round) * apart * out + Math.cos(a) * radius, CAB_TUFT_Y.tip * down * long, Math.sin(round) * apart * out + Math.sin(a) * radius);
        // Half the bristle's own roundness and half the bundle's, so a tuft shades as one soft thing.
        nor.push(x / n, 0, z / n);
        weight.push(down);
        // Darker toward the bundle's middle. Only the side that looks out has filaments: on the two that look
        // in, seen edge on, they would be finer than a pixel and crawl.
        strand.push(own * (k % SIDES === 0 ? 0.4 : 1), k < 2 ? 0 : FILAMENTS * Math.PI * 2);
      }
    }
    for (let r = 0; r + 1 < RINGS.length; r++) {
      for (let k = 0; k < SIDES; k++) {
        const a = first + r * row + k;
        index.push(a, a + 1, a + row, a + 1, a + 1 + row, a + row);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aTipWeight', new THREE.Float32BufferAttribute(weight, 1));
  g.setAttribute('aStrand', new THREE.Float32BufferAttribute(strand, 2));
  g.setIndex(index);
  return g;
}

/**
 * The bristles' colours, in the tuft material's own vertex shader (one patch, so no new program): each
 * bristle's own shade, the shadow under the head and at the foot, and the plaque a loaded tuft picks up, at
 * the tips only. uBristleLook: the plaque's colour, and 1 in the cab (0 at the table, which keeps its look).
 */
export const BRISTLE_LOOK_PATCH = [
  { name: 'bristle look decl', anchor: 'void main() {', before: 'attribute vec2 aStrand;\n  uniform vec4 uBristleLook;\n  varying vec2 vFibre;\n  ' },
  {
    name: 'bristle look',
    anchor: 'vec3 localNorm = normal;',
    after: /* glsl */ `
    // Quest cab: the bristles' own shades, their shaded roots, feet and dirty tips (cabBristles.ts).
    vFibre = vec2(aStrand.y, 0.0);
    if (uBristleLook.w > 0.5) {
      vFibre.y = mix(0.6, 0.85, smoothstep(0.5, 0.95, aTipWeight));
      vInstColor *= aStrand.x * mix(0.2, 1.0, smoothstep(0.0, 0.5, aTipWeight));
      vInstColor = mix(vInstColor, uBristleLook.rgb, clamp(aTuftLoad, 0.0, 1.0) * ${TIP_DIRT.toFixed(3)} * smoothstep(0.35, 0.95, aTipWeight));
      vInstColor *= mix(1.0, 0.4, smoothstep(0.7, 0.95, aTipWeight)) * ${Math.pow(1 / FULL_LIGHT, 2.2).toFixed(4)};
    }`,
  },
  {
    name: 'bristle normal',
    anchor: 'vWorldNormal = normalize(mat3(modelMatrix) * localNorm);',
    after: /* glsl */ `
    // Lit from the side they are seen from, a little upward: thin round solids get a bright line down each edge, like wire.
    if (uBristleLook.w > 0.5) {
      vec3 toEye = cameraPosition - vWorldPos;
      float away = max(length(toEye.xz), 1e-4);
      vWorldNormal = normalize(vWorldNormal * 0.5 + vec3(toEye.x / away, 0.2, toEye.z / away));
    }`,
  },
] as const;

/**
 * The same material's pixels: fine filaments down each bristle, with a deeper line where one bristle meets the
 * next, so a bundle reads as many hairs and not as seven sticks.
 */
export const BRISTLE_FIBRE_PATCH = [
  { name: 'bristle fibre decl', anchor: 'uniform vec3 uBaseColor;', before: 'varying vec2 vFibre;\n  ' },
  { name: 'bristle fibre', anchor: 'vec3 albedo = uBaseColor * vInstColor;', after: `\n    albedo *= 1.0 - vFibre.y * (0.5 + 0.5 * cos(vFibre.x)) * (0.7 + 0.3 * cos(vFibre.x / ${FILAMENTS.toFixed(1)}));` },
] as const;

/** The shader's own mix at a tuft's tips, on the CPU (for the checks): `color` is the tuft's, and is changed. */
export function tipColor(color: THREE.Color, load: number, plaque: Readonly<THREE.Vector4>): THREE.Color {
  const k = Math.max(0, Math.min(1, load)) * TIP_DIRT;
  return color.setRGB(color.r + (plaque.x - color.r) * k, color.g + (plaque.y - color.g) * k, color.b + (plaque.z - color.b) * k);
}

/** Paints the tufts for the view drawn now. */
export function paintTufts(tufts: THREE.InstancedMesh, cab: boolean, color: THREE.Color): void {
  for (let i = 0; i < TUFT_LOCAL_OFFSETS.length; i++) tufts.setColorAt(i, color.setHex(tuftColor(i, cab)).multiplyScalar(cab ? ROW_LIGHT[i % 3] : 1));
  if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
}

/**
 * Stands the 21 tufts under the brush head for this frame, each as long as the ground under it asks. They
 * swing from their roots, which stay in the head: a slow breath at rest, a quick small stroke while
 * scrubbing that runs across the brush like a wave, and nothing under Reduce Motion.
 */
export function placeTufts(tufts: THREE.InstancedMesh, brush: BrushPose | null, nowSec: number, scrubbing: boolean, reducedMotion: boolean, placer: THREE.Object3D): void {
  const swing = reducedMotion ? 0 : scrubbing ? 0.1 : 0.012;
  const pace = scrubbing ? 18 : 3.2;
  const rootY = brush ? brush.length : BARE_ROOT_Y;
  const back = brush ? brush.drag.ahead : 0;
  const aside = brush ? brush.drag.side : 0;
  // A leaning bristle is that much longer, so its tip still stands on the street.
  const reach = 1 / (Math.cos(back) * Math.cos(aside));
  for (let i = 0; i < TUFT_LOCAL_OFFSETS.length; i++) {
    const o = TUFT_LOCAL_OFFSETS[i];
    const phase = nowSec * pace + Math.floor(i / 3) * 0.5 + (i % 3) * 0.35;
    const share = (brush ? brush.bristles[i] : 1) * reach;
    const long = share * BRUSH.bristle;
    const x = BRUSH.reach + (o.x - BRUSH.reach) * ROOTS_IN;
    const z = o.z * ROOTS_IN;
    // A bristle pressed short spreads, as a real one does.
    const wide = 1 + Math.max(0, 1 - share) * 0.6;
    placer.position.set(x, rootY, z);
    placer.rotation.set(Math.sin(phase) * swing - (o.z - z) / long + aside, 0, Math.cos(phase * 0.9) * swing * 0.55 + (o.x - x) / long - back);
    placer.scale.set(wide, share, wide);
    placer.updateMatrix();
    tufts.setMatrixAt(i, placer.matrix);
  }
  tufts.instanceMatrix.needsUpdate = true;
}
