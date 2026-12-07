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
import { patchShaderSource, type ShaderAnchorPatch } from './streetShader';

/** Distances from the eye (metres): the folds fade out from .foldFull to .fold; the stipple and glint from .fade to .none. */
export const QUEST_GUM_M = { foldFull: 4, fold: 6, fade: 6, none: 14 } as const;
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
  uniform vec4 uQuestGumNear;`,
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
    if (qgFoldAmt > 0.0) broad *= 1.0 + 0.8 * qgFoldAmt * (0.5 + 0.5 * sin(uMotionTime * 0.7 + qgFold * 9.0));`,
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
    float glint = qgFade < 1.0 ? qgGlint * qgFade : qgGlint;`,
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
 * Patches a mounted gingiva material in place, before its first compile, and returns the patch's two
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

/** Sets the patch's distances for the view's scale (metres per cartridge unit). */
export function setGumScale(u: GumUniforms, metresPerUnit: number): void {
  const M = QUEST_GUM_M;
  u.uQuestGumNear.value.set(M.foldFull / metresPerUnit, M.fold / metresPerUnit, M.fade / metresPerUnit, M.none / metresPerUnit);
}
