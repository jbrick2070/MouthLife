// G2.4: the gum walls from the cab, patched into the Quest's own copy of the gingiva shader (never the
// shared source: the web build never sees it), the way streetShader.ts patches the enamel.
//
// The shared gingiva shader's orange-peel stipple reads world-space noise at 9.5 a unit (about 10 cm
// lobes at the cab's scale) and feeds the normal, the colour and a 140-power saliva glint. Past about
// 8 m that noise is smaller than a pixel, so the far kerb glitters and the glitter crawls as the head
// moves; MSAA does not help with shader aliasing. In the cab the patch:
// - fades the stipple (all three noise reads, so the perturbed normal, the stipple shade and the
//   sparkle that reads them) and the glint to nothing between QUEST_GUM_M.fade and .none from the eye,
//   and beyond .none skips their work altogether (the noise reads and the glint's pow are not run: the
//   original lines sit inside a branch the far field never takes);
// - gives the wall its own shape at every distance, from its baked shade and place and no noise: a pale firm lip,
//   a scalloped border over the roots of the teeth, deeper red below, one soft wet light in place of the glitter;
// - within QUEST_GUM_M.fold of the eye adds soft vertical folds (one low-frequency noise, stretched up
//   the wall) to the colour and the normal, and a slow wet sheen on the broad highlight (still under
//   Reduce Motion, whose motion clock is 0).
// While uQuestGum is 0 (the table) every patched line takes the shared shader's own path, value for
// value: the stipple lines run as they are and their results are used unchanged.
//
// As in streetShader.ts the patch hangs on anchor lines: exact substrings of the shared shader, each kept
// in place, so taking the insertions out gives the shared source back byte for byte
// (tests/questGum.test.ts checks that, and fails if a later edit drops or duplicates an anchor).

import * as THREE from 'three';
import { patchShaderSource, setMuseumDefine, type ShaderAnchorPatch } from './streetShader';

/** Distances from the eye (metres): the folds fade out from .foldFull to .fold; the stipple and glint from .fade to .none. */
export const QUEST_GUM_M = { foldFull: 4, fold: 6, fade: 6, none: 14 } as const;
/** One root of the teeth above after another along the wall (cartridge units). */
export const QUEST_GUM_ROOT_APART = 3;
const GUM_ROOT_TURN = ((Math.PI * 2) / QUEST_GUM_ROOT_APART).toFixed(4);
/** The folds' noise frequency across the wall and up it (per cartridge unit). */
export const QUEST_GUM_FOLD_FREQ = { across: 1.3, up: 0.4 } as const;

export const GINGIVA_GUM_PATCHES: readonly ShaderAnchorPatch[] = [
  {
    name: 'declarations',
    anchor: 'uniform vec3 uGingivaColor;',
    after: /* glsl */ `
  // Quest gum walls (src/quest/stage/gumShader.ts): on (1) or off (0); the fold's full and none
  // distances and the stipple's fade start and end (units).
  uniform float uQuestGum;
  uniform vec4 uQuestGumNear;
  // Museum Arch typodont mode (1) or Classic (0): ceramic velvety coral gums & ivory plaster plinth (vColor.b).
  #ifdef QUEST_MUSEUM
    #define QG_MUSEUM true
  #else
    #define QG_MUSEUM false
  #endif`,
  },
  {
    name: 'stipple fade',
    anchor: 'vec3 sp = vWorldPos * 9.5;',
    before: /* glsl */ `// Quest: how much of the stipple and glint the cab keeps (1: all, the shared look), and whether the
    // far field skips them.
    float qgDist = distance(cameraPosition, vWorldPos);
    float qgFade = 1.0;
    if (uQuestGum > 0.5) qgFade = 1.0 - smoothstep(uQuestGumNear.z, uQuestGumNear.w, qgDist);
    bool qgSkip = qgFade <= 0.0;
    `,
    after: /* glsl */ `
    float qgS1 = 0.5;
    float qgS2 = 0.5;
    float qgS3 = 0.5;
    if (!qgSkip) {`,
  },
  {
    name: 'stipple reads',
    anchor: 'float s3 = uDetail > 1 ? gnoise(sp + 3.3) : s1;',
    after: /* glsl */ `
      qgS1 = s1;
      qgS2 = s2;
      qgS3 = s3;
    }
    // Quest: past the fade's start the stipple flattens toward its mean (0.5: no normal tilt, no shade).
    float s1 = qgFade < 1.0 ? mix(0.5, qgS1, qgFade) : qgS1;
    float s2 = qgFade < 1.0 ? mix(0.5, qgS2, qgFade) : qgS2;
    float s3 = qgFade < 1.0 ? mix(0.5, qgS3, qgFade) : qgS3;`,
  },
  {
    name: 'folds in the normal',
    anchor: 'vec3 N = safeUnit(vNormal + (vec3(s1, s2, s3) - 0.5) * (0.26 * attached + 0.06));',
    after: /* glsl */ `
    // Quest: soft vertical folds near the eye (one low-frequency noise, stretched up the wall).
    float qgFoldAmt = 0.0;
    float qgFold = 0.5;
    if (uQuestGum > 0.5 && uDetail > 0) qgFoldAmt = 1.0 - smoothstep(uQuestGumNear.x, uQuestGumNear.y, qgDist);
    if (qgFoldAmt > 0.0) {
      qgFold = gnoise(vWorldPos * vec3(${QUEST_GUM_FOLD_FREQ.across.toFixed(2)}, ${QUEST_GUM_FOLD_FREQ.up.toFixed(2)}, ${QUEST_GUM_FOLD_FREQ.across.toFixed(2)}));
      N = safeUnit(N + vec3(qgFold - 0.5, 0.0, 0.5 - qgFold) * (0.7 * qgFoldAmt));
    }`,
  },
  {
    name: 'folds in the colour',
    anchor: 'albedo *= 0.9 + 0.18 * stipple;',
    after: /* glsl */ `
    if (qgFoldAmt > 0.0) albedo *= 1.0 + (qgFold - 0.5) * 0.36 * qgFoldAmt;`,
  },
  {
    name: 'wet sheen',
    anchor: 'float broad = pow(max(dot(N, H), 0.0), 24.0) * 0.22;',
    after: /* glsl */ `
    // Quest: a slow wet sheen sliding along the folds near the eye.
    if (qgFoldAmt > 0.0) broad *= 1.0 + 0.8 * qgFoldAmt * (0.5 + 0.5 * sin(uMotionTime * 0.7 + qgFold * 9.0));
    // The stippled highlights made a rough white strip along the wall's top: in the cab they are only a hint, and
    // the wall has its own smooth sheen (below).
    if (uQuestGum > 0.5 && !QG_MUSEUM) {
      col -= vec3(0.95, 0.98, 1.0) * meniscus * (0.1 + 0.55 * pow(max(dot(N, H), 0.0), 18.0)) * 0.85;
      broad *= 0.35;
    }`,
  },
  {
    name: 'glint fade',
    anchor: 'float glint = uDetail > 0 ? pow(max(dot(N, H), 0.0), 140.0) : 0.0;',
    before: /* glsl */ `float qgGlint = 0.0;
    if (!qgSkip) {
      `,
    after: /* glsl */ `
      qgGlint = glint;
    }
    float glint = qgFade < 1.0 ? qgGlint * qgFade : qgGlint;
    if (uQuestGum > 0.5 && !QG_MUSEUM) glint *= 0.2;`,
  },
  {
    name: 'museum ceramic and plinth',
    anchor: 'float sulcus = smoothstep(0.30, 0.72, marginal) * (1.0 - smoothstep(0.64, 0.96, marginal));',
    after: /* glsl */ `
    if (QG_MUSEUM) {
      // Museum typodont multi-zone shading: hand-painted gingiva with distance-LOD stipple (b=0),
      // ABO ivory plaster study cast (b=1, g=0), veined walnut display slab (b=1, g=0.5),
      // and reflective brushed brass articulator hardware (b=1, g=1).
      float qmHard = smoothstep(0.35, 0.65, vColor.b);
      float qmBrass = qmHard * smoothstep(0.70, 0.90, vColor.g);
      float qmWood = qmHard * smoothstep(0.30, 0.45, vColor.g) * (1.0 - smoothstep(0.55, 0.70, vColor.g));
      float qmLod = 1.0 - smoothstep(0.12, 0.40, length(fwidth(vWorldPos)) * 9.5);
      float qmAtt = smoothstep(0.10, 0.25, marginal) * (1.0 - smoothstep(0.50, 0.66, marginal)) * qmLod;
      float qmRoll = smoothstep(0.66, 0.92, marginal);
      float qmMuc = 1.0 - smoothstep(0.06, 0.20, marginal);
      vec3 qmN = safeUnit(vNormal + (vec3(s1, s2, s3) - 0.5) * (0.34 * qmAtt + 0.03) * (1.0 - qmHard));
      vec3 qmKey = vec3(-0.602, 0.602, 0.524);
      float qmGal = max(0.0, (dot(qmN, qmKey) + 0.25) / 1.25);
      float qmLit = 0.30 + 0.40 * max(0.0, (dot(qmN, L) + 0.55) / 1.55) + 0.34 * max(0.0, (dot(qmN, L2) + 0.42) / 1.42) + 0.42 * qmGal + 0.22 * max(-qmN.y, 0.0);
      float qmAo = clamp(vColor.r, 0.34, 1.0);
      float qmRim = pow(max(1.0 - clamp(dot(qmN, V), 0.0, 1.0), 0.0001), 2.4);
      float qmNh = max(dot(qmN, safeUnit(qmKey + V)), 0.0001);
      vec3 qmTone = mix(uGingivaColor * vec3(1.04, 0.94, 0.95), uGingivaColor * vec3(0.84, 0.60, 0.64), qmMuc);
      qmTone = mix(qmTone, uGingivaColor * vec3(1.12, 1.00, 0.99), qmRoll) * (0.94 + 0.10 * stipple * qmAtt);
      vec3 qmGum = qmTone * qmLit * qmAo;
      qmGum = mix(qmGum, vec3(dot(qmGum, vec3(0.3, 0.55, 0.15))) * vec3(1.16, 0.88, 0.90), 0.22);
      qmGum += vec3(0.55, 0.17, 0.15) * qmRim * (0.10 + 0.34 * qmRoll) * (0.4 + 0.6 * qmGal);
      qmGum += vec3(1.0, 0.94, 0.92) * (pow(qmNh, 22.0) * 0.07 * qmAtt + pow(qmNh, 70.0) * (0.30 * qmMuc + 0.22 * qmRoll));
      float qmGrain = gnoise(vWorldPos * 3.2);
      vec3 qmSolid = vec3(0.92, 0.89, 0.82) * (0.95 + 0.08 * qmGrain) * qmLit * qmAo + vec3(0.96, 0.94, 0.88) * qmRim * 0.05;
      if (qmWood > 0.0) {
        float qmVein = gnoise(vWorldPos * vec3(0.22, 5.0, 2.6) + qmGrain * 1.5);
        qmSolid = mix(qmSolid, mix(vec3(0.20, 0.115, 0.062), vec3(0.36, 0.215, 0.12), qmVein) * qmLit * qmAo + vec3(1.0, 0.90, 0.78) * pow(qmNh, 40.0) * 0.18, qmWood);
      }
      float qmEnv = smoothstep(-0.25, 0.65, reflect(-V, qmN).y);
      qmSolid = mix(qmSolid, vec3(0.86, 0.63, 0.27) * (0.22 + 0.95 * qmEnv) * (0.55 + 0.45 * qmAo) + vec3(1.0, 0.86, 0.55) * (pow(qmNh, 120.0) * 1.4 + qmRim * 0.25), qmBrass);
      col = mix(qmGum, qmSolid, qmHard);
      sulcus *= (1.0 - qmHard) * 0.55;
    }
    if (uQuestGum > 0.5 && !QG_MUSEUM) {
      // Quest: the wall's own shape, without noise, so it is the same at every distance. Its baked shade runs from
      // the crest (0.96) to the foot (0.52); the roots of the teeth above swell under it, one after another.
      float qgDown = clamp((0.96 - vColor.r) / 0.44, 0.0, 1.0);
      // Along a wall that runs east the roots follow x, along one that runs north z, and round a corner one flows into the other.
      float qgSide = vNormal.x * vNormal.x / (vNormal.x * vNormal.x + vNormal.z * vNormal.z + 0.02);
      float qgRoot = 0.5 + 0.5 * mix(cos(vWorldPos.x * ${GUM_ROOT_TURN}), cos(vWorldPos.z * ${GUM_ROOT_TURN}), smoothstep(0.2, 0.8, qgSide));
      // Pale firm gum above a scalloped border, deeper red below it, creases between the roots.
      col *= mix(vec3(1.26, 1.34, 1.32), vec3(1.02, 0.82, 0.86), smoothstep(0.34, 0.54, qgDown + 0.5 * (qgRoot - 0.5)));
      col *= 1.0 - 0.36 * (1.0 - qgRoot) * (1.0 - qgRoot) * qgDown;
      // Dark where it meets the street, and one soft wet light along the lip.
      col *= 1.0 - 0.16 * smoothstep(0.5, 1.0, qgDown);
      col += vec3(1.0, 0.86, 0.86) * pow(max(dot(safeUnit(vNormal), H), 0.0), 22.0) * 0.16 * (0.6 + 0.4 * qgRoot);
    }`,
  },
];

/** The gingiva shader with the gum patch applied; throws, naming it, when an anchor is missing or repeated. */
export function patchGumSource(source: string): string {
  return patchShaderSource(source, GINGIVA_GUM_PATCHES);
}

/** The patch's own uniforms (added beside the material's shared ones, never replacing them). */
export interface GumUniforms {
  uQuestGum: THREE.IUniform<number>;
  uQuestGumNear: THREE.IUniform<THREE.Vector4>;
}

/**
 * Patches a mounted gingiva material in place, before its first compile, and returns the patch's
 * uniforms. Off (the table's look) until the cab turns it on.
 */
export function applyGumPatch(material: THREE.ShaderMaterial): GumUniforms {
  material.fragmentShader = patchGumSource(material.fragmentShader);
  const u: GumUniforms = { uQuestGum: { value: 0 }, uQuestGumNear: { value: new THREE.Vector4() } };
  setGumScale(u, 1);
  Object.assign(material.uniforms, u);
  material.needsUpdate = true;
  return u;
}

/** Enables or disables velvety ceramic gum + matte ivory plaster plinth shading for Museum Arch mode. */
export function setGumMuseum(material: THREE.ShaderMaterial, on: boolean): void {
  setMuseumDefine(material, on);
}

/** Sets the patch's distances for the view's scale (metres per cartridge unit). */
export function setGumScale(u: GumUniforms, metresPerUnit: number): void {
  const M = QUEST_GUM_M;
  u.uQuestGumNear.value.set(M.foldFull / metresPerUnit, M.fold / metresPerUnit, M.fade / metresPerUnit, M.none / metresPerUnit);
}
