// Street detail for the enamel seen from the cab (docs/quest-cockpit.md §1, "Street detail"), patched
// into the Quest's own copy of the enamel shader, never the shared source: the web build never sees it.
//
// Under the nose the shared shader's plaque edge is the bilinear contour of 25 cm cells, smooth and
// straight. Close to the eye the patch adds:
// - a world-space noise warp of where the plaque (red) is read, at most 12 cm (half a cell), so the
//   film's edge is ragged (lobes of 10-20 cm) and still retreats with the cells the brush clears, while
//   the seal and armour stay exactly on their cells;
// - a fine normal on the thin rim just inside the film, and a faint grain on clean enamel;
// - enamel grain in the colour, and a wet, tight glint on clean enamel against a rough, dull film.
// All of it fades out with distance from the eye (QUEST_STREET_NEAR_M) and is skipped entirely beyond
// it, at uDetail 0, and while uQuestStreet is 0, so the far field and the table cost nothing extra and
// draw exactly as the unpatched shader.
//
// G3.1, the cab's light pool (uQuestLook.x on, uDetail > 0, the cab's street only): the boom-locked
// headlamp lift (OralLighting's headlamp(), which follows HYDRA-1's sim facing) is taken back out, the
// whole street is QUEST_POOL.ambient (about 10% cooler and dimmer, applied to the finished colour so the
// change is the same near and far), and two warm forward lobes ±0.45 m
// across the cab's right axis, from 2.2 m ahead of the seat, follow the cab's seat and heading
// (uQuestLamp), with a soft specular kick on clean enamel inside them. uQuestLook.y scales the lobes (0:
// the ambient change alone). Quieter dense plaque (uQuestLook.z): full plaque 12-18% darker on the near
// street's floor (qsGround), with a low-frequency variation, independent of the pool.
//
// The patch replaces marked anchor lines: exact substrings of the shared shader, kept here. Each anchor
// stays in the patched source, with the Quest's lines before or after it, so taking those out gives the
// shared source back byte for byte (tests/questStreet.test.ts checks that, and fails if a later edit to
// the shared shader drops or duplicates an anchor).

import * as THREE from 'three';

export interface ShaderAnchorPatch {
  /** A short name for test messages. */
  name: string;
  /** The exact line of the shared shader the patch hangs on (kept in place). */
  anchor: string;
  /** Inserted just before the anchor. */
  before?: string;
  /** Inserted just after the anchor. */
  after?: string;
}

/** Full street detail up to this far from the eye; none past the second figure (metres). */
export const QUEST_STREET_NEAR_M = { full: 5, none: 12 } as const;

/**
 * G3.1: the cab's light pool. The street outside it, as a multiplier on the lit colour (linear; about 10%
 * dimmer by luminance and cooler); the lobes' offsets from the seat (metres: ahead, either side across);
 * the lobes' reach ahead (fade-in start and end, fade-out start and end, metres past `ahead`); their
 * width (metres at the start, growth per metre); their warm lift at the middle; the clean-enamel kick.
 */
export const QUEST_POOL = {
  ambient: [0.87, 0.9, 0.95],
  ahead: 2.2,
  side: 0.45,
  reach: [-1.4, 0.6, 3.5, 9.0],
  width: [0.32, 0.08],
  lift: 0.62,
  tint: [1.0, 0.87, 0.66],
  kick: 0.24,
} as const;
/** A GLSL vec3 literal. */
const glslVec3 = (v: readonly number[]) => `vec3(${v.map((x) => x.toFixed(3)).join(', ')})`;
/** G3.1/G3.4: quieter dense plaque: the darkening at full plaque (its least and most, by the variation) and the plaque range it fades in over. */
export const QUEST_DENSE_PLAQUE = { least: 0.12, most: 0.18, from: 0.35, to: 0.85, scale: 0.45 } as const;

export const ENAMEL_STREET_PATCHES: readonly ShaderAnchorPatch[] = [
  {
    name: 'declarations',
    anchor: 'uniform sampler2D uSurfaceTex;',
    after: /* glsl */ `
  // Quest street detail (src/quest/stage/streetShader.ts): on (1) or off (0); full and none distances (units).
  uniform float uQuestStreet;
  uniform vec2 uQuestNear;
  // The ragged edge's warp: its gain on the noise, and the most it moves the plaque read (units: 0.12, about half a cell).
  #define QS_WARP_GAIN 0.3
  #define QS_WARP_MAX 0.12
  #define QS_GRAIN(p) (valueNoise((p) * 9.0) * 0.6 + valueNoise((p) * 23.0 + vec2(3.7, 8.1)) * 0.4)
  // G3.1: the cab's seat (x, z) and forward (x, z); the pool on, its lobes' gain, dense plaque on, metres per unit.
  uniform vec4 uQuestLamp;
  uniform vec4 uQuestLook;`,
  },
  {
    name: 'ragged edge',
    anchor: 'vec4 surf = texture2D(uSurfaceTex, uv);',
    before: /* glsl */ `// Quest: near the eye, read the plaque grid through a world-space noise warp, so the film's edge is ragged.
    // The warp moves the read by at most QS_WARP_MAX (half a 0.25 cell), so the edge stays within half a
    // cell of where the brush cleared; and only the plaque (red) is read warped (here and in the edge's
    // gradient taps, which use uv): the seal, armour and alpha are read back unwarped just below.
    float qsNear = 0.0;
    vec2 qsTrueUv = uv;
    if (uQuestStreet > 0.5 && uDetail > 0 && uGlobalSmoothnessOverride < 0.0) {
      qsNear = 1.0 - smoothstep(uQuestNear.x, uQuestNear.y, distance(cameraPosition, vWorldPos));
    }
    if (qsNear > 0.0) {
      vec2 qp = vWorldPos.xz;
      vec2 qWarp = vec2(valueNoise(qp * 2.7 + vec2(7.3, 2.9)), valueNoise(qp * 2.7 + vec2(3.1, 9.4))) - 0.5;
      qWarp += (vec2(valueNoise(qp * 8.3 + vec2(1.7, 4.2)), valueNoise(qp * 8.3 + vec2(6.6, 0.8))) - 0.5) * 0.45;
      qWarp *= QS_WARP_GAIN * qsNear;
      float qWarpLen = length(qWarp);
      if (qWarpLen > QS_WARP_MAX) qWarp *= QS_WARP_MAX / qWarpLen;
      uv = clamp((qp + qWarp) / uWorldSize, vec2(0.001), vec2(0.999));
    }
    `,
    after: /* glsl */ `
    if (qsNear > 0.0) surf.gba = texture2D(uSurfaceTex, qsTrueUv).gba;`,
  },
  {
    name: 'fine normal',
    anchor: 'vec3 L1 = keyLightDir(normalize(vec3(0.36, 0.86, 0.35)));',
    before: /* glsl */ `// Quest: a fine normal on the rim just inside the film, and a faint grain on clean enamel. Only on
    // the street's floor and gentle slopes (qsGround): the grain is laid out flat (xz), so on a crown's
    // steep wall it would streak.
    float qsGrain = 0.5;
    float qsGround = 0.0;
    if (qsNear > 0.0) {
      qsGround = qsNear * smoothstep(0.55, 0.85, N.y);
      vec2 qp = vWorldPos.xz;
      qsGrain = QS_GRAIN(qp);
      float qgx = QS_GRAIN(qp + vec2(0.03, 0.0)) - qsGrain;
      float qgz = QS_GRAIN(qp + vec2(0.0, 0.03)) - qsGrain;
      float qRim = cleanEdge * (1.0 - smoothstep(0.16, 0.42, rawPlaque));
      N = safeUnit(N - vec3(qgx, 0.0, qgz) * (0.5 * (1.0 - plaqueMask) + 3.0 * qRim) * qsGround);
    }
    `,
  },
  {
    name: 'grain',
    anchor: 'vec3 baseColor = mix(cleanEnamel, plaqueLit, plaqueMask);',
    before: /* glsl */ `// Quest: enamel grain in the colour (and a little in the film).
    if (qsGround > 0.0) {
      cleanEnamel *= 1.0 + (qsGrain - 0.5) * 0.34 * qsGround;
      plaqueLit *= 1.0 + (qsGrain - 0.5) * 0.1 * qsGround;
      // G3: quieter dense plaque, once, with a slow variation across the street (dirty cells only).
      if (uQuestLook.z > 0.5) {
        float qsDense = qsGround * smoothstep(${QUEST_DENSE_PLAQUE.from.toFixed(2)}, ${QUEST_DENSE_PLAQUE.to.toFixed(2)}, rawPlaque);
        float qsSlow = valueNoise(vWorldPos.xz * ${QUEST_DENSE_PLAQUE.scale.toFixed(2)} + vec2(5.3, 1.9));
        plaqueLit *= 1.0 - qsDense * mix(${QUEST_DENSE_PLAQUE.least.toFixed(2)}, ${QUEST_DENSE_PLAQUE.most.toFixed(2)}, qsSlow);
      }
    }
    // G3.1: the lit colour before the boom lamp's lift (the cab's pool replaces it, below).
    float qsPoolV = 0.0;
    float qsPoolOn = 0.0;
    `,
  },
  {
    name: 'light pool',
    anchor: 'baseColor *= 1.0 + headlamp(vWorldPos, N);',
    before: /* glsl */ `// Quest G3.1: keep the colour without the boom lamp's lift, for the cab's pool.
    vec3 qsUnlit = baseColor;
    `,
    after: /* glsl */ `
    // Quest G3.1: in the cab's street (detail on), the boom lamp's lift comes back out; the whole street
    // is a little cooler and dimmer, and two warm lobes ahead of the seat follow the cab's heading.
    // Restrict the twin-lobe exponentials to their near-field coverage, and use d*d (GLSL ES leaves pow undefined for negative bases).
    if (uQuestStreet > 0.5 && uDetail > 0 && uGlobalSmoothnessOverride < 0.0 && uQuestLook.x > 0.1) {
      vec2 qf = uQuestLamp.zw;
      vec2 qd = (vWorldPos.xz - uQuestLamp.xy) * uQuestLook.w;
      float qa = dot(qd, qf) - ${QUEST_POOL.ahead.toFixed(2)};
      if (uQuestLook.y > 0.0 && qa > ${QUEST_POOL.reach[0].toFixed(2)} && qa < ${QUEST_POOL.reach[3].toFixed(2)}) {
        float qs = dot(qd, vec2(-qf.y, qf.x));
        float qw = ${QUEST_POOL.width[0].toFixed(2)} + ${QUEST_POOL.width[1].toFixed(2)} * max(qa, 0.0);
        if (abs(qs) < ${QUEST_POOL.side.toFixed(2)} + 3.0 * qw) {
          float qAlong = smoothstep(${QUEST_POOL.reach[0].toFixed(2)}, ${QUEST_POOL.reach[1].toFixed(2)}, qa) * (1.0 - smoothstep(${QUEST_POOL.reach[2].toFixed(2)}, ${QUEST_POOL.reach[3].toFixed(2)}, qa));
          float qd1 = (qs - ${QUEST_POOL.side.toFixed(2)}) / qw;
          float qd2 = (qs + ${QUEST_POOL.side.toFixed(2)}) / qw;
          float qL = exp(-(qd1 * qd1)) + exp(-(qd2 * qd2));
          qsPoolV = qAlong * min(qL, 1.2) * uQuestLook.y * clamp(N.y, 0.0, 1.0);
        }
      }
      baseColor = qsUnlit * (1.0 + ${glslVec3(QUEST_POOL.tint)} * ${QUEST_POOL.lift.toFixed(2)} * qsPoolV);
      qsPoolOn = uQuestLook.x > 0.5 ? 1.0 : 0.0;
    }`,
  },
  {
    name: 'film and enamel specular',
    anchor: 'float spec = mix(cleanSpec1 + cleanSpec2 + cleanSpecBounce + cleanSheen, dullSpec, plaqueMask);',
    after: /* glsl */ `
    // Quest: clean enamel is wet and glassy (a tight glint broken by the grain); film is rough and dull.
    if (qsGround > 0.0) {
      float qsClean = pow(max(dot(N, H1), 0.0), 120.0) * (0.35 + 0.6 * qsGrain) + cleanSheen * 0.4;
      float qsFilm = pow(max(dot(N, H1), 0.0), 5.0) * 0.05;
      spec = mix(spec, mix(spec + qsClean, qsFilm, plaqueMask), qsGround);
    }
    // Quest G3.1: a soft wet kick on clean enamel inside the pool.
    if (qsPoolV > 0.0) spec += pow(max(dot(N, H1), 0.0), 24.0) * ${QUEST_POOL.kick.toFixed(2)} * qsPoolV * (1.0 - plaqueMask);`,
  },
  {
    name: 'pool ambient',
    anchor: 'gl_FragColor = vec4(filmTone(baseColor), 1.0);',
    // On the final colour, after the specular, sheen and depth cue are added, so the street's change is
    // the same ratio near and far (applied any earlier, the later additive terms dilute it with distance).
    before: /* glsl */ `// Quest G3.1: the cab street's cooler, dimmer ambient, on the finished colour.
    if (qsPoolOn > 0.5) baseColor *= ${glslVec3(QUEST_POOL.ambient)};
    `,
  },
];

/** How many times `needle` occurs in `haystack`. */
export function occurrences(haystack: string, needle: string): number {
  let n = 0;
  for (let i = haystack.indexOf(needle); i >= 0; i = haystack.indexOf(needle, i + needle.length)) n++;
  return n;
}

/**
 * The shader with every patch applied. Throws, naming it, when an anchor is missing or appears more
 * than once (a shared shader edit moved it): the cab would silently lose its street detail otherwise.
 */
export function patchShaderSource(source: string, patches: readonly ShaderAnchorPatch[] = ENAMEL_STREET_PATCHES): string {
  let out = source;
  for (const p of patches) {
    const n = occurrences(out, p.anchor);
    if (n !== 1) throw new Error(`Quest street patch "${p.name}": its anchor appears ${n} times in the enamel shader (needs exactly 1)`);
    out = out.replace(p.anchor, () => `${p.before ?? ''}${p.anchor}${p.after ?? ''}`);
  }
  return out;
}

/** The uniforms the patch reads; their objects are added beside the material's own (never replacing them). */
export interface StreetUniforms {
  uQuestStreet: THREE.IUniform<number>;
  uQuestNear: THREE.IUniform<THREE.Vector2>;
  /** G3.1: the cab's seat (x, z, cartridge units) and its forward (x, z). */
  uQuestLamp: THREE.IUniform<THREE.Vector4>;
  /** G3.1: the pool on (1), its lobes' gain, quieter dense plaque on (1), metres per unit. */
  uQuestLook: THREE.IUniform<THREE.Vector4>;
}

/**
 * Patches a mounted enamel material in place, before its first compile: its fragment shader gets the
 * street detail and its uniforms gain the patch's two, alongside the shared uniform objects (which stay
 * the same objects, so everything that writes them still reaches this material). Returns the two.
 */
export function applyStreetPatch(material: THREE.ShaderMaterial): StreetUniforms {
  material.fragmentShader = patchShaderSource(material.fragmentShader);
  const u: StreetUniforms = {
    uQuestStreet: { value: 1 },
    uQuestNear: { value: new THREE.Vector2(QUEST_STREET_NEAR_M.full, QUEST_STREET_NEAR_M.none) },
    uQuestLamp: { value: new THREE.Vector4(0, 0, 1, 0) },
    uQuestLook: { value: new THREE.Vector4(1, 1, 1, 1) },
  };
  Object.assign(material.uniforms, u);
  material.needsUpdate = true;
  return u;
}

/** Sets the patch's distances for the view's scale (metres per cartridge unit). */
export function setStreetScale(u: StreetUniforms, metresPerUnit: number): void {
  u.uQuestNear.value.set(QUEST_STREET_NEAR_M.full / metresPerUnit, QUEST_STREET_NEAR_M.none / metresPerUnit);
  u.uQuestLook.value.w = metresPerUnit;
}

/** G3.1: the cab's seat (cartridge units) and heading (sim convention: 0 east, π/2 south) for the shipped light pool and quieter dense plaque. */
export function setStreetLamp(u: StreetUniforms, seat: { x: number; z: number; heading: number }): void {
  u.uQuestLamp.value.set(seat.x, seat.z, Math.cos(seat.heading), Math.sin(seat.heading));
  u.uQuestLook.value.x = 1;
  u.uQuestLook.value.y = 1;
  u.uQuestLook.value.z = 1;
}

/** Test-only helper (tree-shaken out of shipping Quest builds when called only inside `if (TEST_HOOKS)`). */
export type TestLightPool = 'g2' | 'control' | 'ambient' | 'pool';

/** Test-only helper: overrides uQuestLook for A/B/C/control and quiet-plaque comparison renders. */
export function setStreetLookForTest(u: StreetUniforms, pool: TestLightPool, quietPlaque: boolean): void {
  u.uQuestLook.value.x = pool === 'g2' ? 0 : pool === 'control' ? 0.25 : 1;
  u.uQuestLook.value.y = pool === 'pool' ? 1 : 0;
  u.uQuestLook.value.z = quietPlaque ? 1 : 0;
}
