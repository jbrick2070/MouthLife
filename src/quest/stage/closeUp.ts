// The entity close-up pass for the cab (docs/quest-cockpit.md §1, "Three readable distances"): the flat
// game's entities are tuned for a camera a few units off, so from the seat a few of them misread. This
// changes only how they are drawn, Quest-side; the sim's positions, radii and rules are untouched, and
// the table draws exactly as before.
//
// - Near fade: germs, colonies, crystals, springs, beacons, bridges, auras and acid pools dissolve (a
//   dithered fade, per fragment; a germ's glow and the ground shadows fade whole, by their centre) as
//   they come within CAB_NEAR_FADE_M of the eye, measured flat, so nothing cuts into the cab's shell. The shell is drawn first and opaque, and none of it is further
//   than about a metre from the eye, so a fragment that could land on it is always inside the fade.
//   The batches' own materials are patched once, before their first compile, behind a uniform that is
//   off at the table.
// - Sparks and motes: in the cab they are small pictures that face the eye (in place of faceted
//   icosahedra; sparkShapes.ts) and fade out within about a metre of it.
// - The brush: bundles of bristles (cabBristles.ts) and a soft arc while scrubbing (sweepArc.ts), on the one
//   pose the cab's brush head has too (brushPose.ts).
// - HYDRA-1's own contact shadow is left off the enamel in the cab (the seat is inside it): the brush has
//   one of its own there, and the creatures' contact shadows fade with them near the eye.
// - Colonies: a glowing ring about two metres across on the ground round each colony still to restore.
// - Aurora's slime domes: a greenhouse-size translucent shell over each dome, which opens where the sim
//   has cleared the dome's armour (it reads the plaque grid's armour channel, so a floss cut opens it
//   along the cut's own strip) and fades away as the eye comes up to it, so it is never half drawn
//   round the eye.

import * as THREE from 'three';
import { pickColonyBeaconTint } from '../../engine/render/landmarkContrast';
import type { EntityBatchRenderer } from '../../engine/render/EntityBatchRenderer';
import type { WorldSession } from '../../engine/sim/WorldSession';
import type { EpsDomeDef, WorldCartridge } from '../../engine/types';
import {
  BRUSH_BASE_ARC_RAD,
  BRUSH_BASS_ARC_RAD,
  BRUSH_HYDROSONIC_ARC_RAD,
  BRUSH_HYDROSONIC_RADIUS_MULT,
  BRUSH_OVERDRIVE_RADIUS_MULT,
} from '../../config/gameConfig';
import { zoneIndexAt } from '../../ui/hudHelpers';
import { ColonySectorSampler } from '../colonySectors';
import { biofilmStrandGeometry } from './biofilmStrand';
import {
  sampleTuftLoads,
  TUFT_BITE_FLEX,
  TUFT_BUZZ_AMP,
  TUFT_BUZZ_HZ,
  TUFT_FLEX_LIMIT,
  TUFT_LOAD_FLEX,
  TUFT_SPLAY_SCALE,
  tuftGroupOf,
  tuftLocalOffset,
} from '../scrubFeel';
import { SparkShapes, type SparkSlot } from './sparkShapes';
import { occurrences, patchShaderSource } from './streetShader';
import { BRUSH, type BrushPose, type Ground } from './brushPose';
import { bristleBundle, BRISTLE_FIBRE_PATCH, BRISTLE_GLOW, BRISTLE_LOOK_PATCH, CAB_TUFT_Y, paintTufts, placeTufts, tipColor } from './cabBristles';
import { SweepArc } from './sweepArc';

/**
 * The brush's soft shadow on the enamel (cartridge units): two spots side by side under the wide head, `side`
 * from its middle. The enamel moves every spot (0.1, 0.24) away from the light, for creatures a metre across;
 * most of that is taken back here, so it lies at the bristles' feet.
 */
const BRUSH_SHADOW = { x: -0.06, z: -0.17, side: 0.15, radius: 0.4, strength: 0.58 } as const;
/** The enamel's shader has room for this many spots. */
const MAX_SPOTS = 16;

/** World entities fade out within this flat distance of the eye (metres): gone at `hidden`, whole at `full`. */
export const CAB_NEAR_FADE_M = { hidden: 1.15, full: 1.6 } as const;
/** Motes are drawn this much smaller in the cab, as round discs. */
export const CAB_PARTICLE_SCALE = 0.55;
/** A shattered crystal's splinters are this share of the flat game's size in the cab: from the seat those are as big as a door. */
export const CAB_SHARD_SCALE = 0.3;
/** Sparks and motes fade out within this distance of the eye (metres). */
export const CAB_PARTICLE_FADE_M = { hidden: 0.4, full: 1.3 } as const;
/** A colony's ground ring, outer diameter (metres). */
export const COLONY_RING_DIAMETER_M = 2;
/** G4.3: colony light columns — thin vertical shafts over open colonies in the current district. */
export const COLUMN_CAP = 8;
export const COLUMN_WIDTH_M = 0.25;
/** Width (metres) of the single active crossing-gate beacon sharing the same instanced column batch. */
export const GATE_BEACON_WIDTH_M = 0.4;
export const GATE_BEACON_COLOR = 0x5eead4;
export const COLUMN_HEIGHT_M = 6.0;
export const COLUMN_MAX_DIST_M = 40;
/** Max angular width (radians) per column (~0.985° <= 1° fill guard). */
export const COLUMN_MAX_WIDTH_TAN = 0.0172;
/** A dome's shell is whole while the eye is this far outside its rim, and gone this close (metres). */
export const DOME_FADE_M = { full: 1.5, hidden: 0.3 } as const;
/** The dome shells are this tall for their radius (a low greenhouse). */
export const DOME_HEIGHT_RATIO = 0.8;

/** How much of a world entity is drawn at this flat distance from the eye (metres): 0 to 1. */
export function nearFade(distM: number, hidden: number = CAB_NEAR_FADE_M.hidden, full: number = CAB_NEAR_FADE_M.full): number {
  return Math.min(1, Math.max(0, (distM - hidden) / (full - hidden)));
}

/** How much of a dome's shell is drawn with the eye this far (flat, metres) from its centre. */
export function domeShellFade(eyeDistM: number, radiusM: number): number {
  const t = Math.min(1, Math.max(0, (eyeDistM - radiusM - DOME_FADE_M.hidden) / (DOME_FADE_M.full - DOME_FADE_M.hidden)));
  return t * t * (3 - 2 * t);
}

/** The near-fade GLSL every patched entity shader shares. uQuestNear: on, metres per unit, hidden, full. */
const NEAR_FADE_GLSL = /* glsl */ `
  uniform vec4 uQuestNear;
  float questNearFade(vec3 wp) {
    if (uQuestNear.x < 0.5) return 1.0;
    float d = length(wp.xz - cameraPosition.xz) * uQuestNear.y;
    return clamp((d - uQuestNear.z) / (uQuestNear.w - uQuestNear.z), 0.0, 1.0);
  }
  // Interleaved gradient noise: a screen-space dither for the opaque fade.
  float questDither() {
    return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  }
`;

/** The near-fade patch for the lit entity shaders (their fragment shader has `vWorldPos` and one `void main() {`). */
export const NEAR_FADE_PATCH = [
  {
    name: 'near fade',
    anchor: 'void main() {',
    before: `${NEAR_FADE_GLSL}\n  `,
    after: /* glsl */ `
    // Quest cab: dissolve as the eye comes close (closeUp.ts).
    if (questNearFade(vWorldPos) <= questDither()) discard;`,
  },
] as const;

/** The see-through variant, for a colony's halo: it thins out evenly, where an opaque batch can only drop pixels and shows as dots. */
export const NEAR_FADE_CLEAR_PATCH = [
  { name: 'near fade function', anchor: 'void main() {', before: `${NEAR_FADE_GLSL}\n  `, after: '' },
  {
    name: 'near fade clear',
    anchor: 'gl_FragColor = vec4(col, uOpacity);',
    before: '',
    after: /* glsl */ `
    // Quest cab: thin out as the eye comes close (closeUp.ts).
    gl_FragColor.a *= questNearFade(vWorldPos);`,
  },
] as const;

/**
 * The whole-instance variant for a lit batch (the germ's body): the fade reads the instance's centre, so
 * the germ dissolves as one; by its own surface, the far side of a germ by the eye would still leave a
 * few dithered pixels just past the hidden distance. The vertex patch passes the centre on.
 */
export const NEAR_FADE_WHOLE_VERT_PATCH = [
  {
    name: 'near fade centre',
    anchor: 'void main() {',
    before: /* glsl */ `varying vec3 vQuestCentre;
  `,
    after: /* glsl */ `
    // Quest cab: the instance's centre, for its whole fade (closeUp.ts).
    vQuestCentre = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    #ifdef USE_INSTANCING
      vQuestCentre = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    #endif`,
  },
] as const;
export const NEAR_FADE_WHOLE_PATCH = [
  {
    name: 'near fade whole',
    anchor: 'void main() {',
    before: `varying vec3 vQuestCentre;\n${NEAR_FADE_GLSL}\n  `,
    after: /* glsl */ `
    // Quest cab: dissolve whole as the eye comes close (closeUp.ts).
    if (questNearFade(vQuestCentre) <= questDither()) discard;`,
  },
] as const;

/**
 * G4.2: vertex shader patch for HYDRA-1's bristle tufts (applied once before prewarm).
 * Physical root (`aTipWeight == 0`) stays strictly fixed; loaded / biting tips flex backward and
 * splay outward (capped at TUFT_FLEX_LIMIT) with a 30 Hz buzz scaled by `bite`. Disabled at the
 * table (`uTuftFeedback.x < 0.5`) and displacement-free under Reduce Motion (`uTuftFeedback.w > 0.5`).
 */
export const TUFT_FEEDBACK_VERT_PATCH = [
  {
    name: 'tuft feedback decl',
    anchor: 'void main() {',
    before: /* glsl */ `attribute float aTipWeight;
  attribute float aTuftLoad;
  uniform vec4 uTuftFeedback;
  `,
  },
  {
    name: 'tuft feedback bend',
    anchor: 'vec4 localPos = vec4(position, 1.0);',
    after: /* glsl */ `
    // Quest cab G4.2: loaded tuft flex + bite buzz, anchored at physical root (aTipWeight == 0).
    if (uTuftFeedback.x > 0.5 && uTuftFeedback.w < 0.5 && aTuftLoad > 0.0) {
      float w = aTipWeight * aTipWeight;
      float load = clamp(aTuftLoad, 0.0, 1.0);
      float bite = clamp(uTuftFeedback.y, 0.0, 1.0);
      float flex = clamp(load * (${TUFT_LOAD_FLEX.toFixed(4)} + bite * ${TUFT_BITE_FLEX.toFixed(4)}), 0.0, ${TUFT_FLEX_LIMIT.toFixed(4)});
      float buzz = sin(uTuftFeedback.z * ${(TUFT_BUZZ_HZ * Math.PI * 2).toFixed(5)} + float(gl_InstanceID) * 2.1) * ${TUFT_BUZZ_AMP.toFixed(4)} * load * bite;
      float side = instanceMatrix[3].z > 0.01 ? 1.0 : (instanceMatrix[3].z < -0.01 ? -1.0 : 0.0);
      localPos.x -= w * flex;
      localPos.z += w * (side * flex * ${TUFT_SPLAY_SCALE.toFixed(4)} + buzz);
    }`,
  },
] as const;

/** The private batches this pass reads (EntityBatchRenderer keeps them private; a cast reaches them). */
interface EntityInternals {
  bristleTuftInst: THREE.InstancedMesh;
  bristleArcMesh?: THREE.Mesh;
  wakeRingInst?: THREE.InstancedMesh;
  bridgeInst: THREE.InstancedMesh;
  mutansInst: THREE.InstancedMesh;
  mutansAuraInst: THREE.InstancedMesh;
  siteInst: THREE.InstancedMesh;
  siteHaloInst: THREE.InstancedMesh;
  sucroseInst: THREE.InstancedMesh;
  shardInst: THREE.InstancedMesh;
  springInst: THREE.InstancedMesh;
  beaconInst: THREE.InstancedMesh;
  acidPoolInst: THREE.InstancedMesh;
  shadowInst: THREE.InstancedMesh;
  particleInst: THREE.InstancedMesh;
  particles: SparkSlot[];
  activeParticleCap: number;
  parkParticles(from: number): void;
}

/** The batch names whose materials take the near fade, lit (shader patch) or basic (compile hook). */
export const NEAR_FADE_LIT = ['bridgeInst', 'mutansInst', 'siteInst', 'siteHaloInst', 'sucroseInst', 'springInst', 'beaconInst'] as const;
export const NEAR_FADE_BASIC = ['mutansAuraInst', 'acidPoolInst', 'shadowInst'] as const;
/**
 * Of those, the ones that fade whole, by their instance's centre: a germ's body (its far side would
 * otherwise linger past the hidden distance), its glow and an entity's ground shadow belong to their
 * owner and go with it (a per-fragment fade would leave a ring of glow round the cab). An acid pool is
 * a patch of street and keeps the per-fragment fade: only the part by the eye goes.
 */
export const NEAR_FADE_WHOLE: readonly string[] = ['mutansInst', 'mutansAuraInst', 'shadowInst'];
/** And the one that is see-through anyway, so it can thin out. */
export const NEAR_FADE_CLEAR: readonly string[] = ['siteHaloInst'];

const RING_VERT = /* glsl */ `
  attribute vec4 aSectors;
  varying vec3 vWorldPos;
  varying vec3 vCol;
  varying vec2 vUv;
  varying vec2 vRingOffset;
  varying vec4 vSectors;
  void main() {
    vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vec3 centre = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vWorldPos = wp.xyz;
    vRingOffset = wp.xz - centre.xz;
    vSectors = aSectors;
    vUv = uv;
    #ifdef USE_INSTANCING_COLOR
      vCol = instanceColor;
    #else
      vCol = vec3(1.0);
    #endif
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const RING_FRAG = /* glsl */ `
  ${NEAR_FADE_GLSL}
  uniform float uTime;
  varying vec3 vWorldPos;
  varying vec3 vCol;
  varying vec2 vUv;
  varying vec2 vRingOffset;
  varying vec4 vSectors;
  void main() {
    // RingGeometry's uv runs across the band; a soft glowing band, brightest in its middle.
    float across = clamp(length(vUv - 0.5) * 2.0, 0.0, 1.0);
    float band = smoothstep(0.86, 0.93, across) * (1.0 - smoothstep(0.95, 1.0, across));
    float pulse = 0.82 + 0.18 * sin(uTime * 3.0 + vWorldPos.x * 0.7 + vWorldPos.z * 0.5);
    float f = questNearFade(vWorldPos);
    // G4.3: four world-aligned quadrant sectors (0=E +X, 1=S +Z, 2=W -X, 3=N -Z).
    // Dirty side (> 0.15) stays solid and bright; clean side becomes clearly dashed.
    float dirt = abs(vRingOffset.x) >= abs(vRingOffset.y)
      ? (vRingOffset.x >= 0.0 ? vSectors.x : vSectors.z)
      : (vRingOffset.y >= 0.0 ? vSectors.y : vSectors.w);
    float ang = atan(vRingOffset.y, vRingOffset.x);
    float dash = step(0.45, fract(ang / 6.2831853 * 16.0));
    float sectorMask = dirt > 0.15 ? 1.0 : dash * 0.72;
    gl_FragColor = linearToOutputTexel(vec4(vCol * band * pulse * f * sectorMask * 1.4, 1.0));
  }
`;

const COLUMN_VERT = /* glsl */ `
  uniform vec4 uQuestNear;
  varying vec2 vUv;
  varying vec3 vCol;
  varying float vDistM;
  void main() {
    vec3 base = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float wRaw = length((modelMatrix * instanceMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
    float h = length((modelMatrix * instanceMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    vec2 toCam = cameraPosition.xz - base.xz;
    float dHoriz = length(toCam);
    // Keep angular width <= 1° at every distance while staying thin (0.25 m) at mid-range.
    float w = min(wRaw, dHoriz * ${COLUMN_MAX_WIDTH_TAN.toFixed(4)});
    vec2 fwd = dHoriz > 1e-4 ? toCam / dHoriz : vec2(0.0, 1.0);
    vec2 right = vec2(-fwd.y, fwd.x);
    vec3 wp = base + vec3(right.x * position.x * w, position.y * h, right.y * position.x * w);
    vUv = uv;
    vDistM = dHoriz * uQuestNear.y;
    #ifdef USE_INSTANCING_COLOR
      vCol = instanceColor;
    #else
      vCol = vec3(1.0);
    #endif
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }
`;

const COLUMN_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vCol;
  varying float vDistM;
  void main() {
    float across = max(0.0, 1.0 - abs(vUv.x * 2.0 - 1.0));
    float core = pow(across, 1.6);
    float foot = smoothstep(0.0, 0.06, vUv.y);
    float tip = pow(max(0.0, 1.0 - vUv.y), 1.45);
    float nearFade = smoothstep(2.2, 5.5, vDistM);
    float shimmer = uTime > 0.0 ? (0.9 + 0.1 * sin(uTime * 1.8 - vUv.y * 5.0)) : 1.0;
    float strength = core * foot * tip * nearFade * shimmer * 0.72;
    if (strength <= 0.002) discard;
    gl_FragColor = linearToOutputTexel(vec4(vCol * strength, 1.0));
  }
`;

const DOME_VERT = /* glsl */ `
  attribute float aFade;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vLocal;
  varying float vFade;
  void main() {
    vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix * instanceMatrix) * normal);
    vLocal = position;
    vFade = aFade;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const DOME_FRAG = /* glsl */ `
  uniform sampler2D uSurfaceTex;
  uniform vec2 uWorldSize;
  uniform vec3 uEpsDomeTint;
  uniform float uTime;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vLocal;
  varying float vFade;
  void main() {
    if (vFade <= 0.001) discard;
    // The armour under this point of the shell: where the sim has cleared it (a floss cut, a surge),
    // the shell is open.
    vec2 uv = clamp(vWorldPos.xz / uWorldSize, vec2(0.001), vec2(0.999));
    float armour = texture2D(uSurfaceTex, uv).b;
    if (armour < 0.5) discard;
    vec3 N = normalize(vWorldNormal) * (gl_FrontFacing ? 1.0 : -1.0);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fres = pow(1.0 - abs(dot(N, V)), 2.2);
    // Aurora bands drifting over the shell, in the dome's own tint.
    float band = 0.5 + 0.5 * sin(vLocal.y * 9.0 + atan(vLocal.z, vLocal.x) * 3.0 + uTime * 0.6);
    vec3 col = mix(uEpsDomeTint * 1.3 + vec3(0.1, 0.12, 0.25), vec3(0.45, 0.95, 0.78), band * 0.45);
    // Greenhouse ribs: meridians and two rings.
    float lon = fract(atan(vLocal.z, vLocal.x) / 6.2831853 * 16.0);
    float lat = fract(vLocal.y * 3.0);
    float rib = max(1.0 - smoothstep(0.0, 0.04, min(lon, 1.0 - lon)), 1.0 - smoothstep(0.0, 0.05, min(lat, 1.0 - lat)));
    // A bright lip where the shell has been cut.
    float lip = 1.0 - smoothstep(0.5, 0.62, armour);
    float a = (0.16 + 0.5 * fres + 0.28 * rib + 0.6 * lip) * vFade;
    col += vec3(0.7, 1.0, 0.9) * (rib * 0.35 + lip * 1.2);
    gl_FragColor = linearToOutputTexel(vec4(col, clamp(a, 0.0, 0.9)));
  }
`;

function replaceRequired(source: string, anchor: string, replacement: string, label: string): string {
  const next = source.replace(anchor, replacement);
  if (next === source) {
    throw new Error(`hookBasicNearFade: anchor "${anchor}" not found in ${label}`);
  }
  return next;
}

/** Adds the near fade to a basic (built-in) material through its compile hook (a fixed, cache-keyed variant). */
export function hookBasicNearFade(material: THREE.Material, near: THREE.IUniform<THREE.Vector4>, additive: boolean, whole: boolean): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uQuestNear = near;
    let vs = replaceRequired(shader.vertexShader, 'void main() {', 'varying vec3 vQuestWorld;\nvoid main() {', 'vertexShader');
    vs = replaceRequired(
      vs,
      '#include <project_vertex>',
      `#include <project_vertex>
  vec4 questWp = vec4(${whole ? 'vec3(0.0)' : 'transformed'}, 1.0);
  #ifdef USE_INSTANCING
    questWp = instanceMatrix * questWp;
  #endif
  vQuestWorld = (modelMatrix * questWp).xyz;`,
      'vertexShader',
    );
    shader.vertexShader = vs;
    let fs = replaceRequired(shader.fragmentShader, 'void main() {', `varying vec3 vQuestWorld;\n${NEAR_FADE_GLSL}\nvoid main() {`, 'fragmentShader');
    fs = replaceRequired(
      fs,
      '#include <opaque_fragment>',
      `#include <opaque_fragment>\n  ${additive ? 'gl_FragColor.rgb' : 'gl_FragColor.a'} *= questNearFade(vQuestWorld);`,
      'fragmentShader',
    );
    shader.fragmentShader = fs;
  };
  material.customProgramCacheKey = () => `quest-near-fade-${additive ? 'add' : 'alpha'}-${whole ? 'whole' : 'fragment'}`;
  material.needsUpdate = true;
}

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Where a colony ring of outer radius `r` lies at (x, z): tilted to the ground's slope across it, and at
 * the height that keeps its whole band (inner edge 0.8 r to outer edge r) on or above the ground, which
 * may curve under a 2 m ring. `y` is the ring's centre height before its small lift; `normal` its up.
 */
export interface ColonyRingPose {
  y: number;
  normal: { x: number; y: number; z: number };
}
export function colonyRingPose(
  terrainY: (x: number, z: number) => number,
  x: number,
  z: number,
  r: number,
  out: ColonyRingPose = { y: 0, normal: { x: 0, y: 1, z: 0 } },
): ColonyRingPose {
  const y0 = terrainY(x, z);
  const gx = (terrainY(x + r, z) - terrainY(x - r, z)) / (2 * r);
  const gz = (terrainY(x, z + r) - terrainY(x, z - r)) / (2 * r);
  let lift = 0;
  for (let ki = 0; ki < 2; ki++) {
    const k = ki === 0 ? 0.8 : 1;
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const dx = Math.cos(a) * r * k;
      const dz = Math.sin(a) * r * k;
      lift = Math.max(lift, terrainY(x + dx, z + dz) - (y0 + gx * dx + gz * dz));
    }
  }
  const len = Math.hypot(gx, 1, gz);
  out.y = y0 + lift;
  out.normal.x = -gx / len;
  out.normal.y = 1 / len;
  out.normal.z = -gz / len;
  return out;
}

export interface CloseUpFrame {
  cab: boolean;
  metresPerUnit: number;
  /** The eye, cartridge units. */
  eye: { x: number; y: number; z: number };
  session: WorldSession;
  cartridge: WorldCartridge;
  terrainY(x: number, z: number): number;
  nowSec: number;
  reducedMotion: boolean;
  /** G4.2: true while brush is actively scrubbing (drives 3-group tuft plaque sampling). */
  scrubbing?: boolean;
  /** G4.2: smoothed scrub-bite envelope [0..1] from newly cleaned cells (drives buzz/splay). */
  bite?: number;
  /** Active Floss Zip crossing gate mouth to illuminate with a tall teal beacon in the existing column batch. */
  gateBeacon?: { readonly x: number; readonly z: number } | null;
  /** The brush's pose this frame, and the street it stands on as it is drawn (brushPose.ts). */
  brush?: BrushPose | null;
  street?: Ground;
}

export class CabCloseUp {
  /** The near fade's settings, shared by every patched material: on, metres per unit, hidden, full. */
  readonly near: THREE.IUniform<THREE.Vector4> = { value: new THREE.Vector4(0, 1, CAB_NEAR_FADE_M.hidden, CAB_NEAR_FADE_M.full) };
  /** G4.2: tuft feedback uniform (enabled01, bite01, motionTimeSec, reducedMotion01). */
  readonly tuftFeedback: THREE.IUniform<THREE.Vector4> = { value: new THREE.Vector4(0, 0, 0, 0) };
  /** G4.2: toggleable so desk tests can disable ONLY the new tuft feedback on the same grid. */
  tuftFeedbackEnabled = true;
  /** The colonies' ground rings (cab only). */
  readonly rings: THREE.InstancedMesh;
  /** G4.3: soft thin light columns over open colonies in the current district (cab only). */
  readonly columns: THREE.InstancedMesh;
  /** G4.3: toggleable for guide-layer on/off verification. */
  columnsVisible = true;
  /** Aurora's dome shells (cab only; none for a city without domes). */
  readonly domes: THREE.InstancedMesh;
  /** G4.3: mount-cached 4 Hz directional colony sector sampler. */
  readonly sectorSampler = new ColonySectorSampler();
  private sectorsMountedFor: WorldSession | null = null;
  private readonly ringSectorsAttr: THREE.InstancedBufferAttribute;
  private readonly columnMat: THREE.ShaderMaterial;
  // Pre-allocated scratch buffers for zero-allocation column selection and drawnState inspection.
  private readonly columnSiteIds: string[] = new Array<string>(COLUMN_CAP).fill('');
  private readonly columnCoords = new Float32Array(COLUMN_CAP * 3);
  private readonly columnCandIdx = new Int16Array(COLUMN_CAP);
  private readonly columnCandDist = new Float32Array(COLUMN_CAP);
  private columnDrawnWidth = 0;
  private columnDrawnHeight = 0;
  private colonyColumnCount = 0;
  private gateBeaconDrawn = false;
  private readonly gateBeaconOut = { x: 0, y: 0, z: 0, width: 0, height: 0 };
  private readonly ringSiteIds: string[] = [];
  private readonly fx: EntityInternals;
  private readonly table: { particleCap: number; particleGeo: THREE.BufferGeometry; particleMat: THREE.Material | THREE.Material[]; tuftGeo: THREE.BufferGeometry; bridgeGeo: THREE.BufferGeometry; shardGeo: THREE.BufferGeometry };
  private readonly cabShardGeo: THREE.BufferGeometry;
  /** What the pool's sparks are in the cab. */
  readonly sparks: SparkShapes;
  private readonly cabBridgeGeo = biofilmStrandGeometry();
  private readonly cabTuftGeo: THREE.BufferGeometry;
  /** The bristles' colours in the cab: the plaque on their tips, and 1 in the cab (cabBristles.ts). */
  private readonly bristleLook: THREE.IUniform<THREE.Vector4> = { value: new THREE.Vector4(0, 0, 0, 0) };
  /** The arc on the street while scrubbing, and what the table's fan is drawn with. */
  readonly sweep = new SweepArc();
  private readonly tableFan: { geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[] } | null;
  /** The brush's pose this frame (null when the caller gives none: then the bristles stay where HYDRA-1 has them). */
  private brush: BrushPose | null = null;
  private lastSec = 0;
  private readonly brushShadow = [new THREE.Vector3(), new THREE.Vector3()] as const;
  private readonly tuftLoadAttr: THREE.InstancedBufferAttribute;
  private readonly tuftLoads: [number, number, number] = [0, 0, 0];
  private readonly ringMat: THREE.ShaderMaterial;
  private readonly domeMat: THREE.ShaderMaterial;
  private readonly domeFade: THREE.InstancedBufferAttribute;
  private domeDefs: readonly EpsDomeDef[] = [];
  private readonly time = { value: 0 };
  private readonly placer = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly tilt = new THREE.Vector3();
  private cab = false;
  /** The eye as of the last cab frame (cartridge units). */
  private readonly eye = { x: 0, z: 0 };
  /** The rings drawn last frame: centre x, z per ring (cartridge units), and their outer radius. */
  private readonly ringCentres = new Float32Array(16 * 2);
  private ringRadius = 0;
  /** Mount-cached beacon tint and per-site colony ring poses; dirty-tracked ring GPU uploads (C8). */
  private cachedTintCartridge: WorldCartridge | null = null;
  private cachedTintHex = 0x5eead4;
  private ringPoseSession: WorldSession | null = null;
  private ringPoseRadius = -1;
  private readonly ringPoseCache: Array<{ y: number; nx: number; ny: number; nz: number }> = [];
  private ringsLastMask = -1;
  private ringsLastRadius = -1;
  private ringsLastTint = -1;
  private ringsUploadNeeded = true;
  /** Reused every frame: a ring's pose, and the contact shadows handed to the enamel. */
  private readonly pose: ColonyRingPose = { y: 0, normal: { x: 0, y: 1, z: 0 } };
  private readonly shadowList: THREE.Vector3[] = [];
  private readonly shadowsOut: { list: readonly THREE.Vector3[]; count: number } = { list: this.shadowList, count: 0 };

  constructor(entities: EntityBatchRenderer) {
    this.fx = entities as unknown as EntityInternals;
    const fx = this.fx;
    for (const key of NEAR_FADE_LIT) {
      const m = fx[key].material as THREE.ShaderMaterial;
      // sucroseInst and shardInst share one material: patch it once.
      if (m.fragmentShader.includes('questNearFade')) continue;
      if (NEAR_FADE_WHOLE.includes(key)) {
        m.vertexShader = patchShaderSource(m.vertexShader, NEAR_FADE_WHOLE_VERT_PATCH);
        m.fragmentShader = patchShaderSource(m.fragmentShader, NEAR_FADE_WHOLE_PATCH);
      } else m.fragmentShader = patchShaderSource(m.fragmentShader, NEAR_FADE_CLEAR.includes(key) ? NEAR_FADE_CLEAR_PATCH : NEAR_FADE_PATCH);
      m.uniforms.uQuestNear = this.near;
      m.needsUpdate = true;
    }
    for (const key of NEAR_FADE_BASIC) {
      const m = fx[key].material as THREE.Material;
      hookBasicNearFade(m, this.near, m.blending === THREE.AdditiveBlending, NEAR_FADE_WHOLE.includes(key));
    }

    this.table = { particleCap: fx.activeParticleCap, particleGeo: fx.particleInst.geometry, particleMat: fx.particleInst.material, tuftGeo: fx.bristleTuftInst.geometry, bridgeGeo: fx.bridgeInst.geometry, shardGeo: fx.shardInst.geometry };
    this.cabShardGeo = fx.shardInst.geometry.clone().scale(CAB_SHARD_SCALE, CAB_SHARD_SCALE, CAB_SHARD_SCALE);
    this.sparks = new SparkShapes(this.near, CAB_PARTICLE_SCALE, CAB_PARTICLE_FADE_M, fx.particles.length);
    this.tableFan = fx.bristleArcMesh ? { geometry: fx.bristleArcMesh.geometry, material: fx.bristleArcMesh.material } : null;
    // A flat fan shows one side only: drawn once, not twice, it looks the same and needs one program less.
    if (this.tableFan) (this.tableFan.material as THREE.MeshBasicMaterial).forceSinglePass = true;
    // G4.2: aTipWeight = 0 at the root, 1 at the tip (cabBristles.ts), plus per-instance aTuftLoad.
    this.cabTuftGeo = bristleBundle();
    this.tuftLoadAttr = new THREE.InstancedBufferAttribute(new Float32Array(21), 1);
    this.tuftLoadAttr.setUsage(THREE.DynamicDrawUsage);
    this.cabTuftGeo.setAttribute('aTuftLoad', this.tuftLoadAttr);
    // Keep table tuft geometry attribute-compatible with the patched tuft shader (all zeros -> no-op).
    const tablePos = this.table.tuftGeo.getAttribute('position');
    if (tablePos && !this.table.tuftGeo.getAttribute('aTipWeight')) {
      this.table.tuftGeo.setAttribute('aTipWeight', new THREE.BufferAttribute(new Float32Array(tablePos.count), 1));
      this.table.tuftGeo.setAttribute('aTuftLoad', new THREE.InstancedBufferAttribute(new Float32Array(21), 1));
      this.table.tuftGeo.setAttribute('aStrand', new THREE.BufferAttribute(new Float32Array(tablePos.count * 2), 2));
    }
    const tuftMat = fx.bristleTuftInst.material as THREE.ShaderMaterial;
    if (!tuftMat.vertexShader.includes('uTuftFeedback')) {
      tuftMat.vertexShader = patchShaderSource(patchShaderSource(tuftMat.vertexShader, TUFT_FEEDBACK_VERT_PATCH), BRISTLE_LOOK_PATCH);
      tuftMat.fragmentShader = patchShaderSource(tuftMat.fragmentShader, BRISTLE_FIBRE_PATCH);
      tuftMat.uniforms.uTuftFeedback = this.tuftFeedback;
      tuftMat.uniforms.uBristleLook = this.bristleLook;
      tuftMat.needsUpdate = true;
    }

    const ringGeo = new THREE.RingGeometry(0.8, 1.0, 64, 1);
    ringGeo.rotateX(-Math.PI / 2);
    this.ringSectorsAttr = new THREE.InstancedBufferAttribute(new Float32Array(16 * 4), 4);
    this.ringSectorsAttr.setUsage(THREE.DynamicDrawUsage);
    ringGeo.setAttribute('aSectors', this.ringSectorsAttr);
    this.ringMat = new THREE.ShaderMaterial({
      uniforms: { uQuestNear: this.near, uTime: this.time },
      vertexShader: RING_VERT,
      fragmentShader: RING_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.rings = new THREE.InstancedMesh(ringGeo, this.ringMat, 16);
    this.rings.name = 'quest-colony-rings';
    this.rings.renderOrder = 0.25;
    this.rings.count = 0;
    this.rings.visible = false;
    this.rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rings.setColorAt(0, this.color.setHex(0xffffff));

    // G4.3: soft vertical light columns over open colonies in the current district (one instanced draw).
    const colGeo = new THREE.PlaneGeometry(1, 1);
    colGeo.translate(0, 0.5, 0);
    this.columnMat = new THREE.ShaderMaterial({
      uniforms: { uQuestNear: this.near, uTime: this.time },
      vertexShader: COLUMN_VERT,
      fragmentShader: COLUMN_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.columnMat.name = 'quest-colony-columns';
    // COLUMN_CAP (8) colony columns + 1 optional crossing-gate beacon in the exact same instanced draw call.
    this.columns = new THREE.InstancedMesh(colGeo, this.columnMat, COLUMN_CAP + 1);
    this.columns.name = 'quest-colony-columns';
    this.columns.renderOrder = 0.26;
    this.columns.count = 0;
    this.columns.visible = false;
    this.columns.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.columns.setColorAt(0, this.color.setHex(0xffffff));
    this.columns.frustumCulled = true;

    const domeGeo = new THREE.SphereGeometry(1, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2);
    this.domeFade = new THREE.InstancedBufferAttribute(new Float32Array(8), 1);
    this.domeFade.setUsage(THREE.DynamicDrawUsage);
    domeGeo.setAttribute('aFade', this.domeFade);
    this.domeMat = new THREE.ShaderMaterial({
      uniforms: {
        uSurfaceTex: { value: null },
        uWorldSize: { value: new THREE.Vector2(64, 32) },
        uEpsDomeTint: { value: new THREE.Color(0x4338ca) },
        uTime: this.time,
      },
      vertexShader: DOME_VERT,
      fragmentShader: DOME_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.domes = new THREE.InstancedMesh(domeGeo, this.domeMat, 8);
    this.domes.name = 'quest-dome-shells';
    this.domes.count = 0;
    this.domes.visible = false;
    // Both batches keep their bounds true to what they draw (rings: every frame they are placed; domes:
    // once per city, they never move), so the cab may cull them.
    this.rings.frustumCulled = true;
    this.domes.frustumCulled = true;
  }

  /** The meshes the pass adds: put them in the entities group. */
  get meshes(): THREE.Object3D[] {
    return [this.rings, this.columns, this.domes];
  }

  /**
   * A new city: the dome shells read its enamel's plaque grid (the same uniform objects, so every
   * upload reaches them) and stand over its domes, and the colony sector cache builds once.
   */
  mount(
    cartridge: WorldCartridge,
    enamelUniforms: Record<string, THREE.IUniform>,
    session?: WorldSession,
    terrainY?: (x: number, z: number) => number,
    metresPerUnit = 1,
  ): void {
    const u = this.domeMat.uniforms;
    u.uSurfaceTex = enamelUniforms.uSurfaceTex;
    u.uWorldSize = enamelUniforms.uWorldSize;
    u.uEpsDomeTint = enamelUniforms.uEpsDomeTint;
    // three.js keeps the uniform objects it bound with the compiled program: a new version makes it bind
    // these (the same program, no recompile), so a second city's domes do not read the first city's grid.
    this.domeMat.needsUpdate = true;
    this.domeDefs = (cartridge.epsDomes ?? []).slice(0, 8);
    this.cachedTintCartridge = cartridge;
    this.cachedTintHex = pickColonyBeaconTint(cartridge.palette);
    this.sparks.mount(terrainY ?? null);
    this.domes.count = 0;
    this.rings.count = 0;
    this.columns.count = 0;
    this.colonyColumnCount = 0;
    this.gateBeaconDrawn = false;
    this.ringSiteIds.length = 0;
    this.ringPoseSession = null;
    this.ringPoseRadius = -1;
    this.ringsLastMask = -1;
    this.ringsLastRadius = -1;
    this.ringsLastTint = -1;
    this.ringsUploadNeeded = true;
    if (session) {
      this.sectorSampler.mount(session.grid, session.sites);
      this.sectorsMountedFor = session;
      if (terrainY) {
        const ringR = (COLONY_RING_DIAMETER_M / 2) / metresPerUnit;
        this.cacheRingPoses(session, terrainY, ringR);
      }
    } else {
      this.sectorsMountedFor = null;
    }
  }

  private cacheRingPoses(session: WorldSession, terrainY: (x: number, z: number) => number, ringR: number): void {
    const sites = session.sites;
    this.ringPoseCache.length = sites.length;
    for (let si = 0; si < sites.length; si++) {
      const site = sites[si];
      const pose = colonyRingPose(terrainY, site.pos.x, site.pos.z, ringR, this.pose);
      let slot = this.ringPoseCache[si];
      if (!slot) {
        slot = { y: 0, nx: 0, ny: 1, nz: 0 };
        this.ringPoseCache[si] = slot;
      }
      slot.y = pose.y;
      slot.nx = pose.normal.x;
      slot.ny = pose.normal.y;
      slot.nz = pose.normal.z;
    }
    this.ringPoseSession = session;
    this.ringPoseRadius = ringR;
  }

  /**
   * The look not drawn now (the table's particles while in the cab, the cab's at the table): the
   * prewarm compiles a stand-in for it, so the first switch of view links no program.
   */
  get otherLooks(): { geometry: THREE.BufferGeometry; material: THREE.Material; instanceColor: boolean }[] {
    const cab = this.cab;
    return [
      {
        geometry: cab ? this.table.particleGeo : this.sparks.geometry,
        material: (cab ? this.table.particleMat : this.sparks.material) as THREE.Material,
        instanceColor: this.fx.particleInst.instanceColor !== null,
      },
    ];
  }

  /** The sweep in the view not drawn now, for the same prewarm (a plain mesh: it is no instanced batch). */
  get otherFan(): THREE.Mesh[] {
    if (!this.tableFan) return [];
    return [this.cab ? new THREE.Mesh(this.tableFan.geometry, this.tableFan.material) : new THREE.Mesh(this.sweep.geometry, this.sweep.material)];
  }

  /** Swaps the cab's looks in or the table's back (exactly the batches' own geometry and materials). */
  setCab(cab: boolean): void {
    this.cab = cab;
    const fx = this.fx;
    this.near.value.x = cab ? 1 : 0;
    fx.particleInst.geometry = cab ? this.sparks.geometry : this.table.particleGeo;
    fx.particleInst.material = cab ? this.sparks.material : this.table.particleMat;
    // The Surge's spray alone takes 140 sparks a second: with the table's 180 slots it ran over a sealed zone's
    // stars in mid-flight. In the cab a spark is two triangles, so every slot the pool has is in use.
    fx.activeParticleCap = fx.particleInst.count = cab ? fx.particles.length : this.table.particleCap;
    if (!cab) {
      // The sparks still alive past the table's slots take free ones below, so parking ends only those with no room.
      const slots = fx.particles;
      for (let from = this.table.particleCap, to = 0; from < slots.length; from++) {
        if (!slots[from].active) continue;
        while (to < this.table.particleCap && slots[to].active) to++;
        if (to === this.table.particleCap) break;
        Object.assign(slots[to], slots[from]);
      }
      fx.parkParticles(this.table.particleCap);
    }
    if (cab) this.sparks.reset(fx.particles);
    fx.shardInst.geometry = cab ? this.cabShardGeo : this.table.shardGeo;
    fx.bristleTuftInst.geometry = cab ? this.cabTuftGeo : this.table.tuftGeo;
    fx.bridgeInst.geometry = cab ? this.cabBridgeGeo : this.table.bridgeGeo;
    // The bristles in colours as written (the shared shader shows them as linear light: dark and over-vivid),
    // and with nylon's own glow.
    const tuft = (fx.bristleTuftInst.material as THREE.ShaderMaterial).uniforms;
    tuft.uAsWritten.value = cab ? 1 : 0;
    tuft.uEmissive.value = cab ? BRISTLE_GLOW : 0;
    this.bristleLook.value.w = cab ? 1 : 0;
    paintTufts(fx.bristleTuftInst, cab, this.color);
    const fan = fx.bristleArcMesh;
    if (fan && this.tableFan) {
      fan.geometry = cab ? this.sweep.geometry : this.tableFan.geometry;
      fan.material = cab ? this.sweep.material : this.tableFan.material;
      fan.visible = true;
      fan.matrixAutoUpdate = !cab;
      this.sweep.hide();
    }
    this.brush = null;
    if (!cab) {
      this.rings.visible = false;
      this.columns.visible = false;
      this.domes.visible = false;
      this.rings.count = 0;
      this.columns.count = 0;
      this.colonyColumnCount = 0;
      this.gateBeaconDrawn = false;
      this.ringSiteIds.length = 0;
      this.ringsUploadNeeded = true;
      this.resetTuftFeedback();
    } else {
      this.ringsUploadNeeded = true;
    }
  }

  private resetTuftFeedback(): void {
    this.tuftLoads[0] = 0;
    this.tuftLoads[1] = 0;
    this.tuftLoads[2] = 0;
    this.tuftFeedback.value.set(0, 0, 0, 0);
    for (let i = 0; i < 21; i++) this.tuftLoadAttr.setX(i, 0);
    this.tuftLoadAttr.needsUpdate = true;
  }

  /** G4.2: last sampled lateral tuft-group loads [left, middle, right] in [0..1]. */
  get currentTuftLoads(): readonly [number, number, number] {
    return this.tuftLoads;
  }

  /** Internal refs for standalone test helper `readTuftPoseWorld` (tree-shaken from shipping build). */
  get tuftInternals(): { inst: THREE.InstancedMesh; loads: THREE.InstancedBufferAttribute; feedback: THREE.Vector4; plaque: THREE.Vector4 } {
    return { inst: this.fx.bristleTuftInst, loads: this.tuftLoadAttr, feedback: this.tuftFeedback.value, plaque: this.bristleLook.value };
  }

  /**
   * What the pass drew last frame, for the test hooks only (built when asked; the frame itself keeps it
   * in fixed arrays): ring centres, outer radius, and 4 sector dirt levels; light columns; dome fades.
   */
  get drawnState(): {
    rings: { siteId: string; x: number; z: number; radius: number; sectors: [number, number, number, number] }[];
    columns: { siteId: string; x: number; y: number; z: number; width: number; height: number }[];
    gateBeacon: { x: number; y: number; z: number; width: number; height: number } | null;
    domeFades: number[];
    sectorCellsLastTick: number;
    sectorCellsMaxTick: number;
  } {
    if (!this.cab) {
      return {
        rings: [],
        columns: [],
        gateBeacon: null,
        domeFades: [],
        sectorCellsLastTick: this.sectorSampler.cellsVisitedLastTick,
        sectorCellsMaxTick: this.sectorSampler.maxCellsPerTick,
      };
    }
    const rings = Array.from({ length: this.rings.count }, (_v, i) => ({
      siteId: this.ringSiteIds[i] ?? '',
      x: this.ringCentres[i * 2],
      z: this.ringCentres[i * 2 + 1],
      radius: this.ringRadius,
      sectors: [
        this.ringSectorsAttr.getX(i),
        this.ringSectorsAttr.getY(i),
        this.ringSectorsAttr.getZ(i),
        this.ringSectorsAttr.getW(i),
      ] as [number, number, number, number],
    }));
    const columns = Array.from({ length: this.colonyColumnCount }, (_v, i) => ({
      siteId: this.columnSiteIds[i] ?? '',
      x: this.columnCoords[i * 3],
      y: this.columnCoords[i * 3 + 1],
      z: this.columnCoords[i * 3 + 2],
      width: this.columnDrawnWidth,
      height: this.columnDrawnHeight,
    }));
    const gateBeacon = this.gateBeaconDrawn ? { ...this.gateBeaconOut } : null;
    const domeFades = Array.from({ length: this.domeDefs.length }, (_v, i) => this.domeFade.getX(i));
    return {
      rings,
      columns,
      gateBeacon,
      domeFades,
      sectorCellsLastTick: this.sectorSampler.cellsVisitedLastTick,
      sectorCellsMaxTick: this.sectorSampler.maxCellsPerTick,
    };
  }

  get inCab(): boolean {
    return this.cab;
  }

  /** Forces colony ring matrices/colors to re-upload on the next cab frame (used by test hooks). */
  invalidateRings(): void {
    this.ringsUploadNeeded = true;
  }

  /** One frame, after the entity batch's own update: the cab's rings and domes. */
  update(f: CloseUpFrame): void {
    if (f.cab !== this.cab) this.setCab(f.cab);
    if (!f.cab) return;
    this.eye.x = f.eye.x;
    this.eye.z = f.eye.z;
    this.near.value.y = f.metresPerUnit;
    this.time.value = f.reducedMotion ? 0 : f.nowSec;
    this.sparks.update(this.fx.particles, this.fx.particleInst, f.eye, f.metresPerUnit, f.reducedMotion);
    const unit = 1 / f.metresPerUnit;

    // The brush, strictly AFTER entities.update() has placed HYDRA-1 for a camera far above: the bristles on
    // the cab's own pose, with a calm swing (the flat game's ±24° at 62 rad/s is hyperactive up close).
    const scrubbing = f.scrubbing === true;
    const brush = f.brush ?? null;
    this.brush = brush;
    const tufts = this.fx.bristleTuftInst;
    if (brush && tufts.parent) {
      const probe = tufts.parent;
      probe.quaternion.copy(brush.turn);
      probe.scale.set(1, 1, 1);
      // HYDRA-1's own frame has the middle of the bristles `reach` ahead of its origin.
      probe.position.set(-BRUSH.reach, 0, 0).applyQuaternion(brush.turn).add(brush.foot);
    }
    placeTufts(tufts, brush, f.reducedMotion ? 0 : f.nowSec, scrubbing, f.reducedMotion, this.placer);
    const fan = this.fx.bristleArcMesh;
    const dt = Math.max(0, Math.min(0.1, f.nowSec - this.lastSec));
    this.lastSec = f.nowSec;
    if (fan) {
      if (brush && fan.parent) {
        // As far and as wide as the sim's own brush cleans (WorldSession).
        const s = f.session;
        const reach = (s.hasHydroSonicUpgrade ? BRUSH_HYDROSONIC_RADIUS_MULT : 1) * (s.overdriveActive ? BRUSH_OVERDRIVE_RADIUS_MULT : 1);
        const arc = s.hasBassUpgrade ? BRUSH_BASS_ARC_RAD : s.hasHydroSonicUpgrade ? BRUSH_HYDROSONIC_ARC_RAD : BRUSH_BASE_ARC_RAD;
        this.sweep.lay(fan, brush, f.street ?? f.terrainY, scrubbing, reach, arc / 2, dt, f.reducedMotion);
        // Its points are places on the street itself, not in HYDRA-1's frame.
        fan.parent.updateMatrix();
        fan.matrix.copy(fan.parent.matrix).invert();
      } else fan.visible = false;
    }
    // EntityBatchRenderer's 3 expanding hover-wake rings cycle at 3.3 Hz idle / 5.7 Hz scrubbing
    // beneath the cab floor and flash across the bottom windshield corners (exceeds XAUR < 3 Hz).
    // Hide them in the cab only; table view and flat web never call closeUp.update().
    if (this.fx.wakeRingInst) this.fx.wakeRingInst.visible = false;

    // G4.2: tuft plaque load + flex/buzz override, strictly AFTER entities.update() writes matrices.
    if (this.tuftFeedbackEnabled && f.session.grid && f.session.probePos) {
      const bite = scrubbing ? Math.max(0, Math.min(1, f.bite ?? 0)) : 0;
      if (scrubbing) {
        sampleTuftLoads(f.session.grid, f.session.probePos, f.session.probeFacingRad, true, this.tuftLoads);
        // The plaque they pick up, on the tips only (BRISTLE_LOOK_PATCH).
        this.color.setHex(f.cartridge.palette.matureBiofilmHex);
        this.bristleLook.value.set(this.color.r, this.color.g, this.color.b, 1);
        for (let i = 0; i < 21; i++) this.tuftLoadAttr.setX(i, this.tuftLoads[tuftGroupOf(i)]);
        this.tuftLoadAttr.needsUpdate = true;
        this.tuftFeedback.value.set(1, bite, f.reducedMotion ? 0 : f.nowSec, f.reducedMotion ? 1 : 0);
      } else if (this.tuftFeedback.value.x > 0) this.resetTuftFeedback();
    } else {
      this.resetTuftFeedback();
    }

    // Colony rings: one per colony still to restore, on the ground round it, with 4 Hz world-aligned sectors.
    if (f.session.grid) {
      if (this.sectorsMountedFor !== f.session) {
        this.sectorSampler.mount(f.session.grid, f.session.sites);
        this.sectorsMountedFor = f.session;
      } else {
        this.sectorSampler.sample(f.session.grid, f.session.sites, f.nowSec);
      }
    }
    if (this.cachedTintCartridge !== f.cartridge) {
      this.cachedTintCartridge = f.cartridge;
      this.cachedTintHex = pickColonyBeaconTint(f.cartridge.palette);
    }
    const tint = this.cachedTintHex;
    const ringR = (COLONY_RING_DIAMETER_M / 2) * unit;
    const sites = f.session.sites;
    if (this.ringPoseSession !== f.session || Math.abs(this.ringPoseRadius - ringR) > 1e-6 || this.ringPoseCache.length !== sites.length) {
      this.cacheRingPoses(f.session, f.terrainY, ringR);
    }
    let openMask = 0;
    let n = 0;
    for (let si = 0; si < sites.length && n < 16; si++) {
      if (!sites[si].restored) {
        openMask |= 1 << si;
        n++;
      }
    }
    const poseDirty =
      this.ringsUploadNeeded ||
      openMask !== this.ringsLastMask ||
      Math.abs(ringR - this.ringsLastRadius) > 1e-6 ||
      tint !== this.ringsLastTint;
    this.ringRadius = ringR;
    let sectorsDirty = poseDirty;
    if (poseDirty) {
      this.ringSiteIds.length = 0;
    }
    const secArr = this.ringSectorsAttr.array as Float32Array;
    let idx = 0;
    for (let si = 0; si < sites.length && idx < 16; si++) {
      const site = sites[si];
      if (site.restored) continue;
      if (poseDirty) {
        // Laid on the ground's slope there and lifted clear of its curve, so no part of it sinks in.
        const pose = this.ringPoseCache[si];
        this.placer.position.set(site.pos.x, pose.y + 0.04 * unit, site.pos.z);
        this.placer.quaternion.setFromUnitVectors(UP, this.tilt.set(pose.nx, pose.ny, pose.nz));
        this.placer.scale.setScalar(ringR);
        this.placer.updateMatrix();
        this.rings.setMatrixAt(idx, this.placer.matrix);
        this.rings.setColorAt(idx, this.color.setHex(tint));
        this.ringCentres[idx * 2] = site.pos.x;
        this.ringCentres[idx * 2 + 1] = site.pos.z;
        this.ringSiteIds.push(site.id);
      }
      // Keyed by site index `si` so instance compaction after another site restores keeps this site's sectors.
      const sec = this.sectorSampler.sectorsForSite(si);
      const off = idx * 4;
      if (
        secArr[off] !== sec[0] ||
        secArr[off + 1] !== sec[1] ||
        secArr[off + 2] !== sec[2] ||
        secArr[off + 3] !== sec[3]
      ) {
        secArr[off] = sec[0];
        secArr[off + 1] = sec[1];
        secArr[off + 2] = sec[2];
        secArr[off + 3] = sec[3];
        sectorsDirty = true;
      }
      idx++;
    }
    this.rings.count = idx;
    this.rings.visible = idx > 0;
    if (poseDirty) {
      this.ringsLastMask = openMask;
      this.ringsLastRadius = ringR;
      this.ringsLastTint = tint;
      this.ringsUploadNeeded = false;
      if (idx > 0) {
        this.rings.instanceMatrix.needsUpdate = true;
        if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true;
        this.rings.computeBoundingSphere();
      }
    }
    if (sectorsDirty && idx > 0) {
      this.ringSectorsAttr.needsUpdate = true;
    }

    // G4.3: soft vertical light columns over open colonies in the current unsealed district within 40 m.
    // Zero per-frame heap allocations: maintain up to COLUMN_CAP (8) nearest sites in pre-allocated typed arrays.
    const hereDistrict =
      f.session.probePos && f.cartridge.districts?.length
        ? zoneIndexAt(f.session.probePos.x, f.session.probePos.z, f.cartridge.districts)
        : -1;
    const maxDistUnits = COLUMN_MAX_DIST_M * unit;
    const colW = COLUMN_WIDTH_M * unit;
    const colH = COLUMN_HEIGHT_M * unit;
    this.columnDrawnWidth = colW;
    this.columnDrawnHeight = colH;
    let candCount = 0;
    if (this.columnsVisible && hereDistrict >= 0 && !f.session.sealedDistricts?.[hereDistrict]) {
      for (let si = 0; si < sites.length; si++) {
        const site = sites[si];
        if (site.restored || site.districtIdx !== hereDistrict) continue;
        const dist = Math.hypot(site.pos.x - f.eye.x, site.pos.z - f.eye.z);
        if (dist > maxDistUnits) continue;
        // Insertion-keep top COLUMN_CAP nearest sites (stable tie-break by site.id).
        if (candCount < COLUMN_CAP) {
          let pos = candCount++;
          while (
            pos > 0 &&
            (dist < this.columnCandDist[pos - 1] - 1e-6 ||
              (Math.abs(dist - this.columnCandDist[pos - 1]) <= 1e-6 &&
                site.id.localeCompare(sites[this.columnCandIdx[pos - 1]].id) < 0))
          ) {
            this.columnCandIdx[pos] = this.columnCandIdx[pos - 1];
            this.columnCandDist[pos] = this.columnCandDist[pos - 1];
            pos--;
          }
          this.columnCandIdx[pos] = si;
          this.columnCandDist[pos] = dist;
        } else {
          const last = COLUMN_CAP - 1;
          if (
            dist < this.columnCandDist[last] - 1e-6 ||
            (Math.abs(dist - this.columnCandDist[last]) <= 1e-6 &&
              site.id.localeCompare(sites[this.columnCandIdx[last]].id) < 0)
          ) {
            let pos = last;
            while (
              pos > 0 &&
              (dist < this.columnCandDist[pos - 1] - 1e-6 ||
                (Math.abs(dist - this.columnCandDist[pos - 1]) <= 1e-6 &&
                  site.id.localeCompare(sites[this.columnCandIdx[pos - 1]].id) < 0))
            ) {
              this.columnCandIdx[pos] = this.columnCandIdx[pos - 1];
              this.columnCandDist[pos] = this.columnCandDist[pos - 1];
              pos--;
            }
            this.columnCandIdx[pos] = si;
            this.columnCandDist[pos] = dist;
          }
        }
      }
      for (let ci = 0; ci < candCount; ci++) {
        const site = sites[this.columnCandIdx[ci]];
        const groundY = f.terrainY(site.pos.x, site.pos.z);
        const cy = groundY + 0.05 * unit;
        this.placer.position.set(site.pos.x, cy, site.pos.z);
        this.placer.rotation.set(0, 0, 0);
        this.placer.scale.set(colW, colH, colW);
        this.placer.updateMatrix();
        this.columns.setMatrixAt(ci, this.placer.matrix);
        this.columns.setColorAt(ci, this.color.setHex(tint));
        this.columnSiteIds[ci] = site.id;
        this.columnCoords[ci * 3] = site.pos.x;
        this.columnCoords[ci * 3 + 1] = cy;
        this.columnCoords[ci * 3 + 2] = site.pos.z;
      }
    }
    this.colonyColumnCount = candCount;

    // Optional active crossing-gate beacon (1 extra instance in the SAME draw call, kept visible even
    // after the current district seals so the player can spot the gap to the next section across the city).
    let totalCols = candCount;
    const gb = this.columnsVisible ? f.gateBeacon : null;
    if (gb) {
      const gw = GATE_BEACON_WIDTH_M * unit;
      const groundY = f.terrainY(gb.x, gb.z);
      const cy = groundY + 0.05 * unit;
      this.placer.position.set(gb.x, cy, gb.z);
      this.placer.rotation.set(0, 0, 0);
      this.placer.scale.set(gw, colH, gw);
      this.placer.updateMatrix();
      const pulse = f.reducedMotion ? 0.95 : 0.875 + 0.125 * Math.sin(f.nowSec * Math.PI);
      this.columns.setMatrixAt(totalCols, this.placer.matrix);
      this.columns.setColorAt(totalCols, this.color.setHex(GATE_BEACON_COLOR).multiplyScalar(pulse));
      this.gateBeaconOut.x = gb.x;
      this.gateBeaconOut.y = cy;
      this.gateBeaconOut.z = gb.z;
      this.gateBeaconOut.width = gw;
      this.gateBeaconOut.height = colH;
      this.gateBeaconDrawn = true;
      totalCols++;
    } else {
      this.gateBeaconDrawn = false;
    }

    this.columns.count = totalCols;
    this.columns.visible = totalCols > 0;
    if (totalCols > 0) {
      this.columns.instanceMatrix.needsUpdate = true;
      if (this.columns.instanceColor) this.columns.instanceColor.needsUpdate = true;
      this.columns.computeBoundingSphere();
    }

    // Dome shells: whole at a distance, gone as the eye comes up to the rim; open where the armour is cleared.
    const defs = this.domeDefs;
    const placed = this.domes.count !== defs.length;
    let any = false;
    let faded = false;
    for (let i = 0; i < defs.length; i++) {
      const d = defs[i];
      if (placed) {
        this.placer.position.set(d.cx, f.terrainY(d.cx, d.cz) - 0.1, d.cz);
        this.placer.rotation.set(0, 0, 0);
        this.placer.scale.set(d.radius, d.radius * DOME_HEIGHT_RATIO, d.radius);
        this.placer.updateMatrix();
        this.domes.setMatrixAt(i, this.placer.matrix);
      }
      const fade = domeShellFade(Math.hypot(f.eye.x - d.cx, f.eye.z - d.cz) * f.metresPerUnit, d.radius * f.metresPerUnit);
      // Compared as the buffer holds it (32-bit), so a shell that stands still uploads nothing.
      if (this.domeFade.getX(i) !== Math.fround(fade)) {
        this.domeFade.setX(i, fade);
        faded = true;
      }
      if (fade > 0) any = true;
    }
    if (placed) {
      this.domes.count = defs.length;
      this.domes.instanceMatrix.needsUpdate = true;
      if (defs.length > 0) this.domes.computeBoundingSphere();
    }
    if (faded) this.domeFade.needsUpdate = true;
    this.domes.visible = any;
  }

  /**
   * The contact shadows to draw on the enamel: in the cab, without HYDRA-1's own (always the first). Its place
   * goes to the brush's: without a shadow at their feet the bristles look laid over the street, not on it.
   */
  contactShadows(all: readonly THREE.Vector3[], count: number): { list: readonly THREE.Vector3[]; count: number } {
    const out = this.shadowsOut;
    if (!this.cab || count === 0) {
      out.list = all;
      out.count = count;
      return out;
    }
    // The same vectors, one along, in a list kept from frame to frame (no copy, no new array).
    const list = this.shadowList;
    const brush = this.brush;
    if (brush) {
      const x = brush.foot.x + BRUSH_SHADOW.x;
      const z = brush.foot.z + BRUSH_SHADOW.z;
      const sx = -Math.sin(brush.yaw) * BRUSH_SHADOW.side;
      const sz = Math.cos(brush.yaw) * BRUSH_SHADOW.side;
      list[0] = this.brushShadow[0].set(x + sx, z + sz, BRUSH_SHADOW.radius);
      list[1] = this.brushShadow[1].set(x - sx, z - sz, BRUSH_SHADOW.radius);
      const n = Math.min(count + 1, MAX_SPOTS);
      for (let i = 2; i < n; i++) list[i] = all[i - 1];
      if (list.length > n) list.length = n;
      out.list = list;
      out.count = n;
      return out;
    }
    for (let i = 1; i < count; i++) list[i - 1] = all[i];
    if (list.length > count - 1) list.length = count - 1;
    out.list = list;
    out.count = count - 1;
    return out;
  }

  /**
   * In the cab, the enamel's contact shadow spots (x, z, radius, strength; after the enamel has written
   * them) fade with their creature as it nears the eye, so a germ that has faded out leaves no shadow.
   */
  fadeContactShadows(spots: THREE.Vector4[]): void {
    if (!this.cab) return;
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      if (s.w <= 0) continue;
      // The brush's own (contactShadows() puts them first) stay: the brush never fades.
      if (i < 2 && this.brush) s.w = BRUSH_SHADOW.strength;
      else s.w *= nearFade(Math.hypot(s.x - this.eye.x, s.y - this.eye.z) * this.near.value.y);
    }
  }

  dispose(): void {
    this.setCab(false);
    this.sparks.dispose();
    this.cabShardGeo.dispose();
    this.cabTuftGeo.dispose();
    this.cabBridgeGeo.dispose();
    this.sweep.dispose();
    this.rings.geometry.dispose();
    this.ringMat.dispose();
    this.rings.dispose();
    this.columns.geometry.dispose();
    this.columnMat.dispose();
    this.columns.dispose();
    this.domes.geometry.dispose();
    this.domeMat.dispose();
    this.domes.dispose();
  }
}

/** G4.2 anchor guard: tuft feedback vertex anchors appear exactly once on unpatched LIT_PROP_VERT. */
export function tuftFeedbackAnchorCounts(vertexShader: string): number[] {
  return TUFT_FEEDBACK_VERT_PATCH.map((p) => occurrences(vertexShader, p.anchor));
}

/**
 * G4.2 test/diagnostic helper (tree-shaken from shipping builds when only called under `if (TEST_HOOKS)`):
 * exact world-space root & tip positions for all 21 tufts using the same displacement formula as
 * TUFT_FEEDBACK_VERT_PATCH, plus each tuft's group, load, and the sRGB colour of its tips.
 */
export function readTuftPoseWorld(closeUp: CabCloseUp): Array<{
  index: number;
  group: 0 | 1 | 2;
  load: number;
  colorHex: number;
  root: { x: number; y: number; z: number };
  tip: { x: number; y: number; z: number };
}> {
  const { inst: tufts, loads, feedback, plaque } = closeUp.tuftInternals;
  tufts.updateWorldMatrix(true, false);
  const enabled = feedback.x > 0.5;
  const bite = feedback.y;
  const nowSec = feedback.z;
  const reduced = feedback.w > 0.5;
  const mat = new THREE.Matrix4();
  const vec = new THREE.Vector3();
  const col = new THREE.Color();
  const out: Array<{
    index: number;
    group: 0 | 1 | 2;
    load: number;
    colorHex: number;
    root: { x: number; y: number; z: number };
    tip: { x: number; y: number; z: number };
  }> = [];
  for (let i = 0; i < 21; i++) {
    tufts.getMatrixAt(i, mat);
    const group = tuftGroupOf(i);
    const load = enabled ? loads.getX(i) : 0;
    const zInst = mat.elements[14];
    const side = zInst > 0.01 ? 1 : zInst < -0.01 ? -1 : 0;
    const off = enabled ? tuftLocalOffset(1, load, bite, side, nowSec, i, reduced) : { dx: 0, dz: 0 };
    const rootV = vec.set(0, CAB_TUFT_Y.root, 0).applyMatrix4(mat).applyMatrix4(tufts.matrixWorld);
    const root = { x: rootV.x, y: rootV.y, z: rootV.z };
    const tipV = vec.set(off.dx, CAB_TUFT_Y.tip, off.dz).applyMatrix4(mat).applyMatrix4(tufts.matrixWorld);
    const tip = { x: tipV.x, y: tipV.y, z: tipV.z };
    tufts.getColorAt(i, col);
    out.push({ index: i, group, load, colorHex: tipColor(col, load, plaque).getHex(), root, tip });
  }
  return out;
}
