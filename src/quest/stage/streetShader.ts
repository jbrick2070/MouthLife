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
// - the plaque film's folds (plaqueFilm.ts: one small repeating picture) in its normal and shading; not in
//   the museum look.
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
// Clean street (QUEST_STREET_PEARL): polished pearl under the city's own sky, not flat mint-white. Its
// ambient colour comes from the painted sky's softest copy, and it mirrors that sky (paintedSky.ts's
// skyMirrorUniforms), more the flatter it is seen, as wet enamel does: the northern lights and the sunset
// lie on a street the player has cleaned. The far street fades into that same sky. Cab only.
//
// The patch replaces marked anchor lines: exact substrings of the shared shader, kept here. Each anchor
// stays in the patched source, with the Quest's lines before or after it, so taking those out gives the
// shared source back byte for byte (tests/questStreet.test.ts checks that, and fails if a later edit to
// the shared shader drops or duplicates an anchor).

import * as THREE from 'three';
import { plaqueFilmUniforms } from './plaqueFilm';
import { TUNING } from '../tuning';
import { skyMirrorUniforms } from './paintedSky';
import { NOISE_CELLS, streetNoiseUniforms } from './streetNoise';
import { bearingDirection, MOON } from './skyLook';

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
/**
 * Clean enamel on the cab's street. `body`: its own colour (linear). `hollow`: its tint low down (any browner
 * and it reads as dirt that is left). `mint`: a sealed zone's tint. `floor`:
 * the plain light that is always there, so that it never looks dirty under a dark sky. `sky`, `key`: how much of the sky's
 * ambient and of the warm key light it takes. `nacre`: the pearl's colour play. `mirror`: the share of the
 * sky it mirrors head-on and at the flattest angle. `low`: how far the mirrored sky is dimmed near the
 * horizon, where the teeth and houses beside the street stand in the way. `lift`: the light pool on it.
 * `moon`: the moon's glitter. `shine`: the key light's own soft highlight.
 */
export const QUEST_STREET_PEARL = {
  body: [0.95, 0.91, 0.865],
  hollow: [1.0, 0.95, 0.89],
  mint: [0.965, 1.02, 1.0],
  floor: [0.085, 0.078, 0.08],
  sky: 1.4,
  key: 1.3,
  keyTint: [1.0, 0.94, 0.84],
  nacre: 0.034,
  mirror: [0.10, 0.78],
  gain: 1.7,
  low: 0.35,
  lift: 0.34,
  moon: 0.5,
  shine: 0.3,
} as const;
/** A GLSL vec3 literal. */
const glslVec3 = (v: readonly number[]) => `vec3(${v.map((x) => x.toFixed(3)).join(', ')})`;
const moonAt = bearingDirection(MOON.azimuth, MOON.elevation);
/** Where the moon hangs (skyLook.ts), so its glitter lies on the street under it. */
const MOON_GLSL = glslVec3([moonAt.x, moonAt.y, moonAt.z]);
/** G3.1/G3.4: quieter dense plaque: the darkening at full plaque (its least and most, by the variation) and the plaque range it fades in over. */
export const QUEST_DENSE_PLAQUE = { least: 0.12, most: 0.18, from: 0.35, to: 0.85, scale: 0.45 } as const;

/** A vertex green below this marks a 3D crown's corners (the drawn board's is −1; a brush quadrant's is above 0). */
export const QUEST_CROWN_BELOW = -2.5;
/**
 * A crown stands on cells no brush can reach, always clean, so its corners also say how far off the street
 * beside its wall is (units): along x in the tooth-number attribute (the city has no numbered teeth), along
 * z as this plus the distance in the green. The plaque at the crown's foot is read there.
 */
export const QUEST_CROWN_GREEN = -6;

/** A sealed zone's crowns are gold: whole until its wave is over, then fading (seconds since the seal). */
export const QUEST_SEAL_GOLD = { whole: 2.2, gone: 4 } as const;

/** Polished tooth enamel, shared by the arch round the board and the crowns between districts. */
export const QUEST_PEARL_GLSL = /* glsl */ `
  vec3 questPearl(vec3 n, vec3 v, vec3 tint, float up, vec3 skyTop, vec3 skyLow) {
    vec3 key = normalize(vec3(0.36, 0.86, 0.35));
    vec3 r = reflect(-v, n);
    float lit = max(0.0, dot(n, key) * 0.6 + 0.4);
    float rim = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
    // Warm at the foot, cool and clear at the tip.
    vec3 col = tint * mix(vec3(0.98, 0.83, 0.66), vec3(0.98, 1.02, 1.10), smoothstep(0.1, 0.75, up));
    // The sky colours the shade and never lifts it: as much plain light goes as the sky brings.
    vec3 sky = mix(skyLow, skyTop, clamp(0.55 + 0.45 * n.y, 0.0, 1.0)) * 0.45;
    col *= sky + vec3(0.31 - min(0.22, dot(sky, vec3(0.2126, 0.7152, 0.0722)))) + vec3(0.64, 0.61, 0.56) * lit;
    // Wet polish: the sky in place of the enamel along the edges, a broad sheen and one soft round light.
    float shine = max(0.0, dot(r, key));
    col = mix(col, mix(skyLow, skyTop, smoothstep(-0.2, 0.6, r.y)), rim * 0.55);
    return col + vec3(1.0, 0.98, 0.95) * (smoothstep(0.80, 1.0, shine) * 0.26 + pow(shine, 10.0) * 0.10);
  }
`;

export const ENAMEL_STREET_PATCHES: readonly ShaderAnchorPatch[] = [
  {
    name: 'declarations',
    anchor: 'uniform sampler2D uSurfaceTex;',
    after: /* glsl */ `
  // Quest street detail (src/quest/stage/streetShader.ts): on (1) or off (0); full and none distances (units).
  uniform float uQuestStreet;
  uniform vec2 uQuestNear;
  // The ragged edge's warp: its gain on the noise, and the most it moves the plaque read (units: 0.12, about half a cell).
  #define QS_WARP_GAIN 0.28
  #define QS_WARP_MAX 0.125
  #define QS_GRAIN(p) (valueNoise((p) * 9.0) * 0.6 + valueNoise((p) * 23.0 + vec2(3.7, 8.1)) * 0.4)
  // G3.1: the cab's seat (x, z) and forward (x, z); the pool on, its lobes' gain, dense plaque on, metres per unit.
  uniform vec4 uQuestLamp;
  uniform vec4 uQuestLook;
  // The plaque film's relief (plaqueFilm.ts): normal x and z, height; its strength (0 off) and tiles a unit.
  uniform sampler2D uQuestFilm;
  uniform vec2 uQuestFilmLook;
  // G2: plaque give (bite, crackStrength, liftOn, giveWetSec) and tuning (giveThin, giveCrackLo, giveCrackHi, giveLiftM).
  uniform vec4 uQuestGive;
  uniform vec4 uQuestGiveTune;
  // The Surge wave in the cab: its middle (x, z), its crest's radius (units) and how strongly it shows (0 off).
  uniform vec4 uQuestSurge;
  // Museum Arch: frayed shoulder drape, perikymata, and warm ceramic gallery lighting.
  // Compiled in only for the museum look (setStreetMuseumArch): no other city pays for it.
  #ifdef QUEST_MUSEUM
    #define QS_MUSEUM true
  #else
    #define QS_MUSEUM false
  #endif
  uniform vec4 uMuseumBoard;
  // The 3D crowns between districts (mouthModels.ts): the sky's two colours, seen in their polish.
  uniform vec3 uQuestSkyTop;
  uniform vec3 uQuestSkyLow;
  ${QUEST_PEARL_GLSL}
  // The painted sky's small copy (linear light), and how much of it is there; the plain gradient until then.
  uniform samplerCube uQuestMirror;
  uniform float uQuestMirrorOn;
  vec3 qsSkyLight(vec3 d, float lod) {
    vec3 plain = mix(uQuestSkyLow, uQuestSkyTop, smoothstep(-0.1, 0.7, d.y));
    return uQuestMirrorOn > 0.0 ? mix(plain, textureLod(uQuestMirror, d, lod).rgb, uQuestMirrorOn) : plain;
  }`,
  },
  {
    name: 'noise picture',
    // The end of the shared valueNoise(): everything below it reads the picture.
    anchor: 'return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);\n  }',
    after: /* glsl */ `
  // Quest: the same noise, its cells in a small picture (streetNoise.ts), so one read does the work of four
  // sums. A street near the eye asks for it more than ten times a pixel, twice over for the two eyes.
  uniform sampler2D uQuestCells;
  float qsNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return textureLod(uQuestCells, (i + f + 0.5) / vec2(${NOISE_CELLS.x.toFixed(1)}, ${NOISE_CELLS.y.toFixed(1)}), 0.0).r;
  }
  #define valueNoise qsNoise`,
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
      float qAng = dot(qp, vec2(3.0, 4.5)) + valueNoise(qp * 2.5 + vec2(7.3, 2.9)) * 3.6 + valueNoise(qp * 6.7 + vec2(1.7, 4.2)) * 1.4;
      float qAmp = (0.72 + 0.28 * valueNoise(qp * 3.7 + vec2(3.1, 9.4))) * QS_WARP_GAIN * qsNear;
      vec2 qWarp = vec2(cos(qAng), sin(qAng)) * qAmp;
      float qWarpLen = length(qWarp);
      if (qWarpLen > QS_WARP_MAX) qWarp *= QS_WARP_MAX / qWarpLen;
      uv = clamp((qp + qWarp) / uWorldSize, vec2(0.001), vec2(0.999));
    }
    if (QS_MUSEUM && vVertColor.g < -0.5) {
      uv = clamp(uv * uWorldSize, uMuseumBoard.xy, uMuseumBoard.zw) / uWorldSize;
      qsTrueUv = clamp(qsTrueUv * uWorldSize, uMuseumBoard.xy, uMuseumBoard.zw) / uWorldSize;
    }
    // The 3D crowns between districts read the street beside their wall (QUEST_CROWN_GREEN).
    bool qsCrown = !QS_MUSEUM && vVertColor.g < ${QUEST_CROWN_BELOW.toFixed(1)};
    vec2 qcWay = vec2(vToothId, vVertColor.g - (${QUEST_CROWN_GREEN.toFixed(1)}));
    if (qsCrown) uv = clamp((vWorldPos.xz + qcWay) / uWorldSize, vec2(0.001), vec2(0.999));
    `,
    after: /* glsl */ `
    if (qsCrown) {
      // Plaque gathers at the gum line and climbs between two teeth: one ragged collar, thick at the foot
      // and a thin film at the top, which goes when the street beside it is cleaned.
      // Between two teeth the ways to the two sides of the wall meet, and the read falls short of the street
      // (alpha 0): there it goes on, out past the wall.
      if (surf.a < 0.5) surf.r = texture2D(uSurfaceTex, clamp((vWorldPos.xz + qcWay * (1.9 / max(length(qcWay), 1e-3))) / uWorldSize, vec2(0.001), vec2(0.999))).r;
      vec2 qcAt = vec2(vWorldPos.x + vWorldPos.z, vWorldPos.y);
      float qcRag = valueNoise(qcAt * vec2(1.6, 0.7) + vec2(3.7, 1.3)) * 0.42 + valueNoise(qcAt * vec2(5.2, 2.6) + vec2(9.2, 4.4)) * 0.14;
      float qcCleft = clamp((0.72 - vVertColor.r) * 3.0, 0.0, 1.0);
      surf = vec4(surf.r * (1.0 - smoothstep(0.02, 0.42, vVertColor.b + 0.20 - qcRag - qcCleft * 0.16)), 0.0, 0.0, 0.0);
      // No seal, acid or armour on a crown (the read below is for the street alone), and the slope reads find nothing.
      uv = vec2(0.002);
      qsTrueUv = uv;
    }
    if (qsNear > 0.0 && !qsCrown) surf.gba = texture2D(uSurfaceTex, qsTrueUv).gba;
    if (QS_MUSEUM) {
      float qmW = clamp(vVertColor.g + 2.0, 0.0, 1.0);
      float qmFray = valueNoise(vWorldPos.xz * 1.7 + vec2(vWorldPos.y * 0.9, 4.1));
      float qmPlay = step(vVertColor.g, -0.5) * smoothstep(0.30, 0.70, qmW + (qmFray - 0.5) * 0.6);
      surf.rgb *= qmPlay;
      if (qmPlay < 0.01) uv = vec2(0.002);
    }`,
  },
  {
    name: 'fine normal',
    anchor: 'vec3 L1 = keyLightDir(normalize(vec3(0.36, 0.86, 0.35)));',
    before: /* glsl */ `// Museum Arch: subtle screen-space perikymata rings along vertical crown flanks (correct at any pose).
    if (QS_MUSEUM) {
      vec2 qmDh = vec2(dFdx(vVertColor.b), dFdy(vVertColor.b));
      vec3 qmDpx = dFdx(vWorldPos);
      vec3 qmDpy = dFdy(vWorldPos);
      float qmFlank = (vVertColor.g < -0.5 ? 1.0 - clamp(vVertColor.g + 2.0, 0.0, 1.0) : 1.0) * (1.0 - smoothstep(0.46, 0.54, vVertColor.b));
      float qmAmp = qmFlank * (1.0 - smoothstep(0.6, 1.4, length(qmDh) * 220.0)) * (1.0 - plaqueMask);
      if (qmAmp > 0.0) {
        float qmC = cos(vVertColor.b * 220.0) * 0.38 * qmAmp;
        vec3 qmR1 = cross(qmDpy, N);
        vec3 qmR2 = cross(N, qmDpx);
        float qmDet = dot(qmDpx, qmR1);
        if (abs(qmDet) > 1e-8) {
          N = safeUnit(abs(qmDet) * N - sign(qmDet) * (qmDh.x * qmR1 + qmDh.y * qmR2) * qmC);
        }
      }
    }
    // Quest: a fine normal on the rim just inside the film, and a faint grain on clean enamel. Only on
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
    // Quest: the film's own folds and flakes, on plaque only. Explicit gradients, because the read sits in a branch.
    vec2 qfUv = vWorldPos.xz * uQuestFilmLook.y;
    vec2 qfDx = dFdx(qfUv);
    vec2 qfDy = dFdy(qfUv);
    float qfHeight = 0.3;
    float qfOn = qsGround * plaqueMask * uQuestFilmLook.x;
    if (!QS_MUSEUM && qfOn > 0.01) {
      vec3 qf3 = textureGrad(uQuestFilm, qfUv, qfDx, qfDy).rgb;
      qfHeight = qf3.b;
      N = safeUnit(N + vec3(qf3.r - 0.502, 0.0, 0.502 - qf3.g) * 2.6 * qfOn);
      // G2: lift tilts the film normal away from the brush within giveLiftM of the seat (off under Reduce Motion).
      if (uQuestGive.x > 0.01 && uQuestGive.z > 0.5) {
        vec2 qGiveOff = vWorldPos.xz - uQuestLamp.xy;
        float qGiveD = length(qGiveOff) * uQuestLook.w;
        float qLift = (1.0 - smoothstep(0.0, uQuestGiveTune.w, qGiveD)) * uQuestGive.x * uQuestGive.z;
        vec2 qGiveDir = qGiveOff / max(length(qGiveOff), 1e-4);
        N = safeUnit(N + vec3(qGiveDir.x, 0.0, qGiveDir.y) * qLift * 0.45 * qfOn);
      }
    }
    // A crown is smooth porcelain; only its collar is soft and lumpy, with a rounded upper lip.
    if (qsCrown) {
      N = safeUnit(vWorldNormal);
      if (plaqueMask > 0.01) {
        float qcLip = cleanEdge * (1.0 - smoothstep(0.14, 0.34, rawPlaque));
        N = safeUnit(N + vec3(n1 - 0.5, (n2 - 0.5) * 0.7 + qcLip * 0.8, n2 - 0.5) * 0.75 * plaqueMask);
      }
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
      // The folds catch the light, and their hollows sit darker.
      if (!QS_MUSEUM && qfOn > 0.01) {
        float qfLit = dot(N, L1) - max(L1.y, 0.0);
        plaqueLit *= 1.0 + (clamp((qfHeight - 0.28) * 0.75, -0.16, 0.34) + clamp(qfLit, -0.5, 0.5) * 0.55) * qfOn;
        // G2: micro-cracks darken plaque along the ridge band between giveCrackLo and giveCrackHi in step with bite.
        if (uQuestGive.x > 0.001) {
          float qCrackMid = (uQuestGiveTune.y + uQuestGiveTune.z) * 0.5;
          float qCrackBand = smoothstep(uQuestGiveTune.y, qCrackMid, qfHeight) * (1.0 - smoothstep(qCrackMid, uQuestGiveTune.z, qfHeight));
          plaqueLit *= 1.0 - qCrackBand * 0.48 * uQuestGive.x * uQuestGive.y * qfOn;
        }
      }
      // G2: thin plaque near the cab seat in step with brush bite (skipped in the museum/table look).
      if (!QS_MUSEUM && uQuestGive.x > 0.001 && plaqueMask > 0.001) {
        float qThinD = length(vWorldPos.xz - uQuestLamp.xy) * uQuestLook.w;
        float qThin = (1.0 - smoothstep(0.0, uQuestGiveTune.w * 1.4, qThinD)) * uQuestGive.x * uQuestGiveTune.x;
        plaqueMask = max(0.0, plaqueMask * (1.0 - qThin));
      }
      // G3: quieter dense plaque, once, with a slow variation across the street (dirty cells only).
      if (uQuestLook.z > 0.5) {
        float qsDense = qsGround * smoothstep(${QUEST_DENSE_PLAQUE.from.toFixed(2)}, ${QUEST_DENSE_PLAQUE.to.toFixed(2)}, rawPlaque);
        float qsSlow = valueNoise(vWorldPos.xz * ${QUEST_DENSE_PLAQUE.scale.toFixed(2)} + vec2(5.3, 1.9));
        plaqueLit *= 1.0 - qsDense * mix(${QUEST_DENSE_PLAQUE.least.toFixed(2)}, ${QUEST_DENSE_PLAQUE.most.toFixed(2)}, qsSlow);
      }
    }
    // The 3D crowns: clean enamel is the arch's own pearl, so both read as one mouth.
    if (qsCrown) {
      // This shader's colours are already the display's (it writes them as they are), so the pearl is brought to match.
      vec3 qcSide = reflect(-V, N);
      vec3 qcTop = uQuestMirrorOn > 0.0 ? qsSkyLight(vec3(0.0, 1.0, 0.0), 5.0) * 1.6 : uQuestSkyTop;
      vec3 qcLow = uQuestMirrorOn > 0.0 ? qsSkyLight(normalize(vec3(qcSide.x, max(qcSide.y, 0.12), qcSide.z)), 3.0) * 1.6 : uQuestSkyLow;
      cleanEnamel = pow(max(questPearl(N, V, vec3(0.92, 0.89, 0.83), vVertColor.b, qcTop, qcLow), vec3(0.0)), vec3(0.4545));
      // The collar stands proud of the enamel: a soft shade just above its edge.
      cleanEnamel *= 1.0 - 0.22 * smoothstep(0.015, 0.085, rawPlaque);
    }
    // How strongly a cue is painted here (acid, the gum's edge, a sealed zone's gold line, the Surge's foam): the sky's mirror leaves it alone.
    float qsCue = 0.0;
    // The cab's clean street: pearl lit by its own city's sky and one warm key light. This shader's colours are the display's.
    float qsPearl = 0.0;
    if (!QS_MUSEUM && uQuestStreet > 0.5 && uDetail > 0 && uGlobalSmoothnessOverride < 0.0 && uQuestLook.x > 0.1 && vVertColor.g >= ${QUEST_CROWN_BELOW.toFixed(1)}) {
      // Nothing on dense plaque (its mask ends at 0.98), which would hide it and pay for it all the same.
      qsPearl = clamp((1.0 - plaqueMask) * 1.0526 - 0.0526, 0.0, 1.0);
      if (qsPearl > 0.0) {
        // Polished: only a trace of the fine relief is left.
        vec3 qpN = safeUnit(mix(safeUnit(vWorldNormal), N, 0.15));
        float qpKey = max(dot(qpN, L1) * 0.62 + 0.38, 0.0);
        vec3 qpLight = qsSkyLight(normalize(qpN + vec3(0.0, 0.35, 0.0)), 5.0) * ${QUEST_STREET_PEARL.sky.toFixed(2)} + ${glslVec3(QUEST_STREET_PEARL.keyTint)} * (${QUEST_STREET_PEARL.key.toFixed(2)} * qpKey * qpKey) + ${glslVec3(QUEST_STREET_PEARL.floor)};
        vec3 qpBody = ${glslVec3(QUEST_STREET_PEARL.body)} * mix(${glslVec3(QUEST_STREET_PEARL.hollow)}, vec3(1.0), smoothstep(0.1, 0.6, hFrac));
        qpBody *= 1.0 + (qsGrain - 0.5) * 0.10 * qsGround;
        // Mother-of-pearl: a slow play of pale colours with the angle and along the tooth.
        vec3 qpNacre = cos(6.2832 * (vec3(0.0, 0.33, 0.67) + NdotV * 1.3 + valueNoise(vWorldPos.xz * 0.55 + vec2(2.7, 6.1)) * 0.8));
        qpBody *= 1.0 + qpNacre * ${QUEST_STREET_PEARL.nacre.toFixed(2)};
        // A sealed zone keeps a breath of its mint; more of it made grey clay of the pearl under a purple sky.
        qpBody *= mix(vec3(1.0), ${glslVec3(QUEST_STREET_PEARL.mint)}, clamp(fluorideSeal, 0.0, 1.0));
        cleanEnamel = mix(cleanEnamel, pow(max(qpBody * qpLight, vec3(0.0)), vec3(0.4545)), min(1.0, qsPearl * 20.0));
      }
    }
    // G3.1: the lit colour before the boom lamp's lift (the cab's pool replaces it, below).
    float qsPoolV = 0.0;
    float qsPoolOn = 0.0;
    // Museum Arch ceramic ivory lighting: warm gallery key + floor bounce + cool skylight rim + pit warmth.
    if (QS_MUSEUM) {
      float qmGallery = step(-0.5, vVertColor.g);
      float qmOff = max(qmGallery, 1.0 - clamp(vVertColor.g + 2.0, 0.0, 1.0));
      float qmClean = 1.0 - plaqueMask;
      vec3 qmKey = vec3(-0.602, 0.602, 0.524);
      float qmK = max(dot(N, qmKey), 0.0);
      float qmFresBase = max(1.0 - NdotV, 0.0001);
      cleanEnamel *= mix(vec3(1.0), vec3(1.04, 0.97, 0.85), (1.0 - smoothstep(0.35, 0.60, hFrac)) * qmClean);
      cleanEnamel -= vec3(0.105, 0.185, 0.25) * fresnel * qmClean * qmOff;
      cleanEnamel += uEnamelBase * (vec3(1.0, 0.92, 0.78) * 0.46 * qmK + vec3(0.95, 0.78, 0.58) * 0.20 * max(-N.y, 0.0)) * qmOff;
      cleanEnamel += vec3(0.50, 0.66, 0.90) * pow(qmFresBase, 3.0) * max(dot(N, vec3(0.566, 0.424, -0.707)) + 0.3, 0.0) * 0.30 * qmOff;
      cleanEnamel += vec3(0.30, 0.20, 0.10) * pow(qmFresBase, 2.0) * qmK * 0.5 * qmClean;
      float qmPit = 1.0 - smoothstep(0.40, 0.66, vVertColor.r);
      cleanEnamel *= mix(vec3(1.0), mix(vec3(0.80), vec3(0.74, 0.58, 0.40), qmGallery), qmPit * 0.6);
    }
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
      baseColor = qsUnlit * (1.0 + ${glslVec3(QUEST_POOL.tint)} * mix(${QUEST_POOL.lift.toFixed(2)}, ${QUEST_STREET_PEARL.lift.toFixed(2)}, qsPearl) * qsPoolV);
      // G5: crisp soft foam crest along the expanding Surge rinse wave (inside existing light-pool block).
      if (uRinseStrength > 0.01) {
        float qRDist = distance(vWorldPos.xz, uRinseOrigin) - uRinseRadius;
        float qRCrest = smoothstep(-1.4, -0.35, qRDist) * (1.0 - smoothstep(-0.2, 0.55, qRDist));
        baseColor = mix(baseColor, vec3(0.84, 0.98, 0.97), clamp(qRCrest * uRinseStrength * 0.65, 0.0, 0.65));
      }
      // The Surge as a wave of its own (surgeWave.ts): behind its foot the street stays wet for a moment,
      // under thin lines of foam that dissolve, and the teeth it passes catch a little of its light.
      if (uQuestSurge.w > 0.01) {
        float qsBehind = uQuestSurge.z - distance(vWorldPos.xz, uQuestSurge.xy);
        // With the Spit Buffer the foam lies there for longer.
        float qsWave = (1.0 - smoothstep(1.8, 5.8, uBufferedRinse ? qsBehind * 0.75 : qsBehind)) * smoothstep(-0.2, 0.6, qsBehind) * uQuestSurge.w;
        if (qsWave > 0.01) {
          float qsLace = valueNoise(vWorldPos.xz * 2.7 + 3.1) * 0.66 + valueNoise(vWorldPos.xz * 7.3) * 0.34;
          baseColor *= mix(vec3(1.0), vec3(0.74, 0.92, 0.97), qsWave * N.y);
          float qsFoam = (1.0 - smoothstep(0.02, 0.09, abs(qsLace - 0.5))) * qsWave;
          baseColor = mix(baseColor, vec3(0.68, 0.89, 0.93), qsFoam * 0.45);
          qsCue = max(qsCue, qsFoam);
        }
        baseColor += vec3(0.0, 0.17, 0.19) * (1.0 - smoothstep(0.0, 2.2, abs(qsBehind))) * (1.0 - clamp(N.y, 0.0, 1.0)) * uQuestSurge.w;
      }
      qsPoolOn = uQuestLook.x > 0.5 ? 1.0 : 0.0;
      // The crowns are lit as the arch is, which the street's cooler ambient never touches.
      if (qsCrown) qsPoolOn = 0.0;
    }`,
  },
  {
    name: 'gum cue under the mirror',
    anchor: 'baseColor = mix(baseColor, mix(sulcusCol, vec3(1.0, 0.90, 0.94), 0.42), sulcusEdge * dash * 0.72);',
    after: '\n      qsCue = sulcusBand;',
  },
  {
    name: 'acid cue under the mirror',
    anchor: 'baseColor = mix(baseColor, mix(uAcidWashTint, vec3(1.0, 0.82, 0.96), 0.62), acidRim * 0.92);',
    after: '\n      qsCue = max(acidCore, acidRim);',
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
      // G2: freshly scrubbed enamel shines wet where a uFoam sample is younger than giveWetSec.
      float qsWet = 0.0;
      if (plaqueMask < 0.15 && uQuestGive.w > 0.01) {
        for (int wi = 0; wi < 12; wi += 2) {
          vec4 wfm = uFoam[wi];
          if (wfm.w <= 0.0) continue;
          float wage = uTime - wfm.z;
          if (wage < 0.0 || wage > uQuestGive.w) continue;
          float wd = distance(vWorldPos.xz, wfm.xy);
          qsWet = max(qsWet, (1.0 - smoothstep(0.35, 1.8, wd)) * (1.0 - wage / uQuestGive.w) * wfm.w);
        }
      }
      if (qsWet > 0.01) spec += (pow(max(dot(N, H1), 0.0), 96.0) * 0.65 + pow(max(dot(N, H1), 0.0), 20.0) * 0.18) * qsWet * (1.0 - smoothstep(0.0, 0.15, plaqueMask)) * qsGround;
    }
    // The pearl street mirrors the sky and the key light on its polished face (below): the fine relief's own
    // sheen would only be grain on it.
    if (qsPearl > 0.0) spec *= mix(1.0, 0.12, qsPearl);
    // The shared shader draws a pale line round every scrubbed patch, a few lines on (contourEdge). From the seat it
    // turns the plaque into a map with drawn borders, so most of it is taken away again. A crown has no such line.
    if (!QS_MUSEUM && !qsCrown && uQuestStreet > 0.5 && uQuestLook.x > 0.1) {
      float qsLine = smoothstep(0.07, 0.105, rawPlaque) * (1.0 - smoothstep(0.115, 0.16, rawPlaque));
      baseColor -= vec3(0.55, 0.96, 0.92) * qsLine * 0.42 * 0.8;
    }
    // Quest G3.1: a soft wet kick on clean enamel inside the pool.
    if (qsPoolV > 0.0) spec += pow(max(dot(N, H1), 0.0), 24.0) * ${QUEST_POOL.kick.toFixed(2)} * qsPoolV * (1.0 - plaqueMask);
    // Museum Arch: gallery spotlight ceramic specular on flanks, ridges & gallery crowns.
    if (QS_MUSEUM) {
      float qmNh = max(dot(N, safeUnit(vec3(-0.602, 0.602, 0.524) + V)), 0.0001);
      spec += (pow(qmNh, 90.0) * 0.55 + pow(qmNh, 14.0) * 0.10) * (1.0 - plaqueMask) * max(step(-0.5, vVertColor.g), 1.0 - clamp(vVertColor.g + 2.0, 0.0, 1.0));
    }
    // A crown's pearl has its own one highlight, so the street's glints stay off it; its collar keeps a wet
    // sheen. Past here the shared shader rims a thin film with cyan and adds sparkle to clean enamel: neither
    // belongs on a crown, so it is told there is no thin film and no bare street enamel.
    if (qsCrown) {
      spec = (dullSpec + pow(max(dot(N, H1), 0.0), 36.0) * 0.20) * plaqueMask;
      rawPlaque = rawPlaque < 0.11 ? 0.0 : max(rawPlaque, 0.2);
      plaqueMask = 1.0;
    }`,
  },
  {
    name: 'cab seal, before its gold',
    anchor: 'baseColor = mix(baseColor, baseColor * vec3(0.94, 1.04, 1.04), 0.45);',
    before: 'vec3 qsPlain = baseColor;\n      ',
  },
  {
    name: 'cab seal celebration',
    anchor: 'baseColor = mix(baseColor, vec3(0.78, 1.0, 0.93), sweep * 0.72);',
    before: 'vec3 qsUnswept = baseColor;\n      ',
    after: /* glsl */ `
      // Quest cab: elevate zone-seal lighting onto vertical tooth walls and ridges so players
      // looking forward inside the cockpit clearly see the golden boundary and celebration wave.
      if (uQuestStreet > 0.5 && uGlobalSmoothnessOverride < 0.0) {
        // The flat game's pale mint sweep fills the view from the seat and burns white. Here it is a band of
        // gold light as bright as the street it runs over, with a thin bright crest.
        // Under Reduce Motion (uQuestGive.z) no wave travels: a sealed zone's crowns hold the gold still instead,
        // the ones far from its gold line too.
        float qsGold = qsCrown && uQuestGive.z < 0.5 ? 1.0 : sweep;
        baseColor = qsUnswept * mix(vec3(1.0), vec3(1.14, 0.98, 0.52), qsGold * 0.9);
        baseColor += vec3(0.30, 0.21, 0.03) * smoothstep(0.86, 1.0, sweep);
        // The gold passes: when the wave is over the crowns are clean porcelain again, not stained yellow. The
        // zone's fine gold line stays on the street.
        float qsStay = 1.0 - smoothstep(${QUEST_SEAL_GOLD.whole.toFixed(1)}, ${QUEST_SEAL_GOLD.gone.toFixed(1)}, age);
        if (qsCrown) baseColor = mix(qsPlain, baseColor, qsStay);
        qsCue = max(qsCue, max(core, bevel * 0.62));
        float qsWall = 1.0 - clamp(N.y, 0.0, 1.0);
        float qsRimWide = 1.0 - smoothstep(0.0, 1.25, abs(sd));
        baseColor += vec3(1.0, 0.82, 0.24) * qsRimWide * (0.14 + 0.34 * qsWall) * goldGlint * qsStay;
        if (age >= 0.0 && age < 2.2) {
          float qsFade = 1.0 - smoothstep(0.6, 2.2, age);
          float qsRiseY = mix(0.2, 3.0, clamp(age / 1.1, 0.0, 1.0));
          float qsBandY = 1.0 - smoothstep(0.0, 1.1, abs(vWorldPos.y - qsRiseY));
          float qsPulse = (0.35 + 0.65 * qsBandY) * (0.08 + 1.12 * qsWall);
          baseColor += vec3(1.0, 0.86, 0.32) * qsFade * qsPulse * 0.72;
        }
      }`,
  },
  {
    name: 'pool ambient',
    anchor: 'gl_FragColor = vec4(filmTone(baseColor), 1.0);',
    // On the final colour, after the specular, sheen and depth cue are added, so the street's change is
    // the same ratio near and far (applied any earlier, the later additive terms dilute it with distance).
    before: /* glsl */ `// Quest G3.1: the cab street's cooler, dimmer ambient, on the finished colour.
    if (qsPoolOn > 0.5) baseColor *= ${glslVec3(QUEST_POOL.ambient)};
    // The clean street mirrors the painted sky, the more the flatter it is seen.
    if (qsPearl > 0.0) {
      vec3 qmN = safeUnit(mix(safeUnit(vWorldNormal), N, 0.06));
      vec3 qmR = reflect(-V, qmN);
      qmR = normalize(vec3(qmR.x, max(qmR.y, 0.03), qmR.z));
      float qmGraze = pow(1.0 - clamp(dot(qmN, V), 0.0, 1.0), 3.0);
      vec3 qmSky = qsSkyLight(qmR, 1.0) * ${QUEST_STREET_PEARL.gain.toFixed(2)} * mix(${(1 - QUEST_STREET_PEARL.low).toFixed(2)}, 1.0, smoothstep(0.03, 0.30, qmR.y));
      float qmMoon = max(dot(qmR, ${MOON_GLSL}), 0.0);
      qmSky += vec3(1.0, 0.95, 0.82) * (pow(qmMoon, 260.0) * ${QUEST_STREET_PEARL.moon.toFixed(2)} + pow(qmMoon, 24.0) * 0.05);
      float qmShare = mix(${QUEST_STREET_PEARL.mirror[0].toFixed(2)}, ${QUEST_STREET_PEARL.mirror[1].toFixed(2)}, qmGraze) * qsPearl * (1.0 - qsCue);
      baseColor = mix(baseColor, pow(max(qmSky, vec3(0.0)), vec3(0.4545)), qmShare);
      baseColor += ${glslVec3(QUEST_STREET_PEARL.keyTint)} * pow(max(dot(qmN, H1), 0.0), 90.0) * ${QUEST_STREET_PEARL.shine.toFixed(2)} * qsPearl;
    }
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
  /** Playable board bounds inset 0.2 u (minX, minZ, maxX, maxZ) for shoulder plaque draping. */
  uMuseumBoard: THREE.IUniform<THREE.Vector4>;
  /** The city sky's top and horizon colours, reflected in the 3D crowns. */
  uQuestSkyTop: THREE.IUniform<THREE.Color>;
  uQuestSkyLow: THREE.IUniform<THREE.Color>;
  uQuestFilm: THREE.IUniform<THREE.Texture | null>;
  /** The plaque film's strength (0 until its picture has loaded) and its repeats per unit; shared by every city (plaqueFilm.ts). */
  uQuestFilmLook: THREE.IUniform<THREE.Vector2>;
  /** The painted sky's small copy and how much of it is there; shared by every city (paintedSky.ts). */
  uQuestMirror: THREE.IUniform<THREE.CubeTexture | null>;
  uQuestMirrorOn: THREE.IUniform<number>;
  /** The shared noise's cells as a small picture; one for the app (streetNoise.ts). */
  uQuestCells: THREE.IUniform<THREE.Texture>;
  /** G2: plaque give state (bite, crackStrength, liftOn, giveWetSec). */
  uQuestGive: THREE.IUniform<THREE.Vector4>;
  /** G2: plaque give tuning (giveThin, giveCrackLo, giveCrackHi, giveLiftM). */
  uQuestGiveTune: THREE.IUniform<THREE.Vector4>;
  /** The Surge wave in the cab (surgeWave.ts): its middle (x, z), its crest's radius and its strength (0 off). */
  uQuestSurge: THREE.IUniform<THREE.Vector4>;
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
    uMuseumBoard: { value: new THREE.Vector4(3.2, 5.2, 60.8, 26.8) },
    uQuestSkyTop: { value: new THREE.Color(0x101a3a) },
    uQuestSkyLow: { value: new THREE.Color(0x3a5a8a) },
    uQuestGive: { value: new THREE.Vector4(0, 1, 1, TUNING.giveWetSec.value) },
    uQuestGiveTune: { value: new THREE.Vector4(TUNING.giveThin.value, TUNING.giveCrackLo.value, TUNING.giveCrackHi.value, TUNING.giveLiftM.value) },
    uQuestSurge: { value: new THREE.Vector4(0, 0, 0, 0) },
    ...plaqueFilmUniforms,
    ...skyMirrorUniforms,
    ...streetNoiseUniforms,
  };
  Object.assign(material.uniforms, u);
  material.needsUpdate = true;
  return u;
}

/** Compiles a patched material with the museum look's shading, or without it. */
export function setMuseumDefine(material: THREE.ShaderMaterial, on: boolean): void {
  if (('QUEST_MUSEUM' in (material.defines ?? {})) === on) return;
  const { QUEST_MUSEUM: _was, ...rest } = (material.defines ?? {}) as Record<string, unknown>;
  material.defines = on ? { ...rest, QUEST_MUSEUM: '' } : rest;
  material.needsUpdate = true;
}

/** Enables or disables Museum Arch enamel shading and updates the inset playable board bounds. */
export function setStreetMuseumArch(
  material: THREE.ShaderMaterial,
  u: StreetUniforms,
  on: boolean,
  board?: { minX: number; minZ: number; maxX: number; maxZ: number },
): void {
  setMuseumDefine(material, on);
  if (board) {
    u.uMuseumBoard.value.set(board.minX + 0.2, board.minZ + 0.2, board.maxX - 0.2, board.maxZ - 0.2);
  }
}

/** Sets the patch's distances for the view's scale (metres per cartridge unit). */
export function setStreetScale(u: StreetUniforms, metresPerUnit: number): void {
  u.uQuestNear.value.set(QUEST_STREET_NEAR_M.full / metresPerUnit, QUEST_STREET_NEAR_M.none / metresPerUnit);
  u.uQuestLook.value.w = metresPerUnit;
}

/** G2: updates plaque give (thin, crack, lift, wet) from the frame's bite envelope and Reduce Motion. Zero allocations. */
export function setStreetGive(u: StreetUniforms, bite: number, reducedMotion: boolean): void {
  const b = Math.max(0, Math.min(1, bite));
  const crackLo = TUNING.giveCrackLo.value;
  const crackHi = Math.max(crackLo + 0.01, TUNING.giveCrackHi.value);
  const liftM = Math.max(0.05, TUNING.giveLiftM.value);
  u.uQuestGive.value.set(b, 1, reducedMotion ? 0 : 1, TUNING.giveWetSec.value);
  u.uQuestGiveTune.value.set(TUNING.giveThin.value, crackLo, crackHi, liftM);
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
