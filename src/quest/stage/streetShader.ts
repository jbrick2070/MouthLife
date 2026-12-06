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
  #define QS_GRAIN(p) (valueNoise((p) * 9.0) * 0.6 + valueNoise((p) * 23.0 + vec2(3.7, 8.1)) * 0.4)`,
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
    }
    `,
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
    }`,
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
  };
  Object.assign(material.uniforms, u);
  material.needsUpdate = true;
  return u;
}

/** Sets the patch's distances for the view's scale (metres per cartridge unit). */
export function setStreetScale(u: StreetUniforms, metresPerUnit: number): void {
  u.uQuestNear.value.set(QUEST_STREET_NEAR_M.full / metresPerUnit, QUEST_STREET_NEAR_M.none / metresPerUnit);
}
