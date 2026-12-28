import * as THREE from 'three';
import filmUrl from '../../assets/models/stage/plaque_film.webp?url&no-inline';
import polishUrl from '../../assets/models/stage/enamel_polish.webp?url&no-inline';
import { fetchModelTexture, inTime } from './models/modelFetch';

/**
 * The tooth and gum surface for the city stage, drawn the same but with less work. The surface shader
 * (EnamelBiophysicsMaterial.ts) serves the companion mouth, the stage and the VR edition, so it asks for every pixel
 * things that never change on a stage, and goes through lists of shadows, foam and seals that are mostly empty. On a
 * Pixel 8a that was a third of the whole frame.
 *
 * The shared shader's text stays as it is: the VR edition patches it by its exact lines. This makes a second text
 * from it. Each edit must find its line exactly once; if one does not, the stage keeps the shared shader.
 */
// Flat game only. Metal twin in EnamelShaders.swift.
const HYDRA_SIGHT = /* glsl */ `
uniform vec3 uHydraCenter;
uniform vec2 uHydraAxis;
// The wall stays opaque. Measure the distance from its view ray to a short
// stroke of HYDRA-II in ship space. Only strokes behind this pixel can light it.
float hydraStroke(vec3 p, vec3 eye, vec3 start, vec3 end) {
    vec3 a = p - start;
    vec3 b = end - start;
    vec3 projected = b - eye * dot(b, eye);
    float along = clamp(dot(a, projected) / max(dot(projected, projected), 0.0001), 0.0, 1.0);
    vec3 gap = a - b * along;
    float behind = dot(gap, eye);
    return length(gap - eye * behind) + 0.5 * (1.0 - smoothstep(0.0, 0.28, behind));
}

// Project the two swept foils, cockpit and brush onto the occluding enamel.
// A dark keyline keeps the mint edges visible even on freshly polished teeth.
vec3 hydraSight(vec3 enamel, vec3 offset, vec3 eye, vec2 axis) {
    float depth = dot(offset, eye);
    vec3 side = offset - eye * depth;
    if (depth < -1.2 || dot(side, side) > 3.61) return enamel;
    vec2 across = vec2(-axis.y, axis.x);
    vec3 p = vec3(dot(offset.xz, axis), offset.y, dot(offset.xz, across));
    vec3 v = vec3(dot(eye.xz, axis), eye.y, dot(eye.xz, across));
    float hull = hydraStroke(p, v, vec3(-0.43, 0.0, 0.0), vec3(0.32, 0.0, 0.0)) - 0.36;
    float wingL = hydraStroke(p, v, vec3(0.35, 0.06, -0.72), vec3(-0.88, 0.38, -1.20));
    float wingR = hydraStroke(p, v, vec3(0.35, 0.06, 0.72), vec3(-0.88, 0.38, 1.20));
    float spar = hydraStroke(p, v, vec3(-0.40, 0.13, -0.98), vec3(-0.40, 0.13, 0.98));
    float stem = hydraStroke(p, v, vec3(0.36, -0.07, 0.0), vec3(1.10, -0.32, 0.0));
    float brush = hydraStroke(p, v, vec3(1.10, -0.32, -0.26), vec3(1.10, -0.32, 0.26)) - 0.105;
    float edge = min(min(hull, brush), min(min(wingL, wingR) - 0.125, min(spar, stem) - 0.068));
    if (edge > 0.085) return enamel;

    // A glassy blue fill leaves the tooth's shading visible. The gold brush
    // has a stripe of white bristles on its leading side.
    vec3 ink = vec3(0.028, 0.094, 0.21);
    vec3 ice = vec3(0.57, 1.0, 0.98);
    vec3 tint = mix(vec3(0.02, 0.12, 0.34), vec3(0.04, 0.61, 0.75), smoothstep(-0.32, -0.025, edge));
    vec3 fill = mix(enamel, tint, 0.76);
    vec3 glass = mix(fill, ice, 1.0 - smoothstep(0.006, 0.033, abs(edge + 0.055)));
    vec3 canopy = p - vec3(0.22, 0.16, 0.0);
    float lens = length(canopy - v * dot(canopy, v));
    glass = mix(glass, ice, (1.0 - smoothstep(0.04, 0.15, lens)) * 0.85);
    // Measure across the head perpendicular to both the sight line and
    // the brush bar, so turning the ship never moves the stripe off the bar.
    vec2 normal = vec2(v.y, -v.x) / max(length(v.xy), 0.001);
    float tip = smoothstep(-0.035, 0.031, dot(p.xy - vec2(1.10, -0.32), normal));
    vec3 gold = mix(vec3(1.0, 0.62, 0.12), vec3(1.0, 0.98, 0.73), tip);
    vec3 mark = mix(glass, gold, 1.0 - smoothstep(-0.039, -0.004, brush));
    mark = mix(mark, ink, smoothstep(-0.022, 0.012, edge));
    return mix(mark, enamel, smoothstep(0.023, 0.061, edge));
}
`;

// The last few cells can sit under the back of a pane, invisible from the fixed camera.
// Keep the glass and its cut edge on the actual footprint, beneath Scan and Surge.
const VAULT_EDGE = /* glsl */ `
uniform vec3 uVaultRim;
vec3 vaultEdge(vec3 ground, float armour) {
    vec3 ink = vec3(0.018, 0.072, 0.20);
    vec3 gold = vec3(1.47, 1.13, 0.44);
    vec3 ice = vec3(0.13, 1.30, 1.55);
    vec3 edge = mix(ink, gold, smoothstep(0.32, 0.49, armour));
    edge = mix(edge, ice, smoothstep(0.58, 0.77, armour));
    float bevel = smoothstep(0.055, 0.23, armour) * (1.0 - smoothstep(0.85, 1.0, armour));
    return mix(ground, edge, bevel);
}
`;

const LOOK_EDITS: ReadonlyArray<readonly [from: string, to: string]> = [
  [
    'gl_FragColor.rgb = mix(gl_FragColor.rgb, baseColor / (1.0 + baseColor * 0.34), stageSolid * plaqueMask);',
    `gl_FragColor.rgb = mix(gl_FragColor.rgb, baseColor / (1.0 + baseColor * 0.34), stageSolid * plaqueMask);
    if (crownSide && uHydraCenter.x > 0.0 && abs(vWorldPos.x - uHydraCenter.x) < 4.0
        && vWorldPos.z > uHydraCenter.z - 1.8 && vWorldPos.z < uHydraCenter.z + 7.0) {
      gl_FragColor.rgb = hydraSight(gl_FragColor.rgb, vWorldPos - uHydraCenter, V, uHydraAxis);
    }`,
  ],
  // The arch round the board is for show: the board's plaque, read at its nearest edge, stays off it.
  // A wall's crown fills its collision box, so its widest part read the next cell's plaque: a window with a pale rim.
  // It reads the street a little further out along its own side instead, and wears that as a soft collar at the neck,
  // which comes clean with the street. No read more.
  [
    'vec4 surf = texture2D(uSurfaceTex, uv);',
    'bool rim = vVertColor.g < -1.5;\n    bool crownSide = !rim && vToothId > 0.5;\n    if (crownSide) uv = clamp((vWorldPos.xz + vWorldNormal.xz * 0.45) / uWorldSize, vec2(0.001), vec2(0.999));\n    vec4 surf = rim ? vec4(0.0) : texture2D(uSurfaceTex, uv);\n    float collar = crownSide ? 1.0 - smoothstep(0.02, 0.42, vVertColor.b + 0.05 * sin((vWorldPos.x + vWorldPos.z) * 3.7)) : 1.0;',
  ],
  ['if (uGlobalSmoothnessOverride < 0.0 && uDetail > 0) {\n      vec2 tap', 'if (!rim && !crownSide && uDetail > 0) {\n      vec2 tap'],
  // Cleared enamel sits well under white, so its shape and sheen still show.
  ['if (uDiveLook > 0.5) cleanEnamel *= 0.84;', '// The crowns keep their ivory; the flat ground goes lower, so its mirrored sky has room to read as polish.\n    cleanEnamel *= (vToothId > 0.5 ? vec3(0.72, 0.715, 0.70) : uDetail > 0 ? vec3(0.55, 0.53, 0.485) : vec3(0.66, 0.65, 0.625)) * (rim ? 0.92 : 1.0);'],
  // However many lights meet on it, cleared enamel rolls off before white; plaque has its own roll-off below.
  ['gl_FragColor = vec4(filmTone(baseColor), 1.0);', 'baseColor = mix(rollOff(baseColor * 0.89) * 0.955, baseColor, plaqueMask);\n    gl_FragColor = vec4(filmTone(baseColor), 1.0);'],
  // No pale scrub rim on a crown (around its collar it drew the window's frame again), nor round the ground under a row.
  [
    'float contourEdge = smoothstep(0.07, 0.105, rawPlaque) * (1.0 - smoothstep(0.115, 0.16, rawPlaque));',
    'float contourEdge = crownSide ? 0.0 : smoothstep(0.07, 0.105, rawPlaque) * (1.0 - smoothstep(0.115, 0.16, rawPlaque)) * smoothstep(0.7, 0.98, surf.a);',
  ],
  // Plaque in two tones (the Apple stage has the same five steps). It covers the enamel sooner, so it reads thick.
  [
    'float plaqueMask = cleanEdge * mix(0.68, 0.98, smoothstep(0.18, 0.72, rawPlaque));',
    'float plaqueMask = cleanEdge * mix(0.68, 0.98, uDetail > 0 ? smoothstep(0.14, 0.40, rawPlaque) : smoothstep(0.18, 0.72, rawPlaque));\n    plaqueMask *= collar;',
  ],
  // The Scan dyes what is drawn as plaque: on a crown, the collar only.
  [
    'float dyeAmount = smoothstep(0.10, 0.24, rawPlaque) * waveMask * uDiscloseStrength;',
    'float dyeAmount = smoothstep(0.10, 0.24, rawPlaque) * waveMask * uDiscloseStrength * collar;',
  ],
  // The hollows of the folds are deep in colour, 70 % of the way to the city's thick-plaque colour.
  [
    'slimeAlbedo *= (0.78 + 0.34 * microTex);',
    'slimeAlbedo *= (0.78 + 0.34 * microTex);\n    if (filmOn > 0.0) {\n      vec3 hollow = mix(uPellicleColor, uBiofilmColor * 0.84, 0.7);\n      slimeAlbedo = mix(hollow, slimeAlbedo, max(smoothstep(0.10, 0.50, film.b), uDetail > 1 ? 1.0 - uStageFolds : 0.0));\n    }',
  ],
  // The blue-violet sheen greyed the colour.
  [
    'plaqueLit += sheen * (0.16 + 0.72 * fresnel) * matureBiofilm;',
    'plaqueLit += sheen * (0.16 + 0.72 * fresnel) * matureBiofilm * (filmOn > 0.0 ? 0.4 : 1.0);',
  ],
  // Small wet glints on the crests.
  [
    'baseColor *= 1.0 + headlamp(vWorldPos, N);',
    'baseColor *= 1.0 + headlamp(vWorldPos, N);\n    if (filmOn > 0.0) baseColor += vec3(1.0, 0.98, 0.85) * pow(max(dot(N, H2), 0.0), 40.0) * 0.25 * plaqueMask * smoothstep(0.35, 0.70, film.b);',
  ],
  // The plaque's folds (stage/plaque_film.webp: red and green the tilt, blue the height). Its height stands in for the
  // fine noise, so the picture's one read takes the place of work the shader already did.
  [
    'uniform sampler2D uSurfaceTex;',
    'uniform sampler2D uSurfaceTex;\n  uniform sampler2D uStageFilm;\n  // Strength (0 until the picture is here), repeats in a world unit.\n  uniform vec2 uStageFilmLook;\n  uniform vec3 uStageSkyLow;\n  uniform vec3 uStageSkyHigh;\n  uniform vec3 uStageGum;\n  // Cleared enamel\'s polish (stage/enamel_polish.webp: red and green a slight tilt, blue ivory to pearl).\n  uniform sampler2D uStagePolish;\n  uniform float uStagePolishOn;\n  // How deep the plaque\'s two laid-over pictures read on ultra: 1, less where they looked like molten fire.\n  uniform float uStageFolds;\n  uniform float uPearlRim;\n  varying vec3 vStageWander;',
  ],
  [
    'float microTex = n1 * 0.65 + n2 * 0.35;',
    'vec2 filmAt = vWorldPos.xz * uStageFilmLook.y;\n    // Medium bends the one read, so the swirls do not line up; ultra lays a turned, smaller second copy over it in patches.\n    if (uDetail == 1) filmAt += sin(vWorldPos.zx * vec2(0.55, 0.47) + 1.7 * sin(vWorldPos.xz * vec2(0.41, 0.36))) * 0.3 * uStageFilmLook.y;\n    vec3 film = texture2D(uStageFilm, filmAt).rgb;\n    if (uDetail > 1) {\n      mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);\n      vec3 other = texture2D(uStageFilm, turn * filmAt * 0.73).rgb;\n      vec2 tilt = vec2(other.r - 0.502, 0.502 - other.g) * turn;\n      other.rg = vec2(0.502 + tilt.x, 0.502 - tilt.y);\n      film = mix(other, film, smoothstep(0.35, 0.65, vStageWander.z + (film.b - other.b) * 0.3));\n    }\n    float filmOn = uDetail > 0 ? uStageFilmLook.x * plaqueMask : 0.0;\n    n1 = mix(n1, 0.5 + (n1 - 0.5) * 0.35, filmOn);\n    n2 = mix(n2, film.b, filmOn);\n    float microTex = n1 * 0.65 + n2 * 0.35;',
  ],
  ['n2 = valueNoise(relief * 9.5 + vec2(4.2, 1.9));', 'if (uStageFilmLook.x < 0.5) n2 = valueNoise(relief * 9.5 + vec2(4.2, 1.9));'],
  [
    'vec3 L1 = keyLightDir(normalize(vec3(0.36, 0.86, 0.35)));',
    'float filmGround = filmOn * smoothstep(0.45, 0.8, N.y);\n    N = safeUnit(N + vec3(film.r - 0.502, 0.0, 0.502 - film.g) * 2.4 * filmGround);\n    // One read is the cleared enamel\'s dents, streaks and tone, and the wander of its growth and shimmer lines.\n    vec3 polish = vec3(0.502);\n    if (uDetail > 0) polish = mix(polish, texture2D(uStagePolish, vWorldPos.xz * 0.11).rgb, uStagePolishOn);\n    vec2 polishTilt = vec2(polish.r - 0.502, 0.502 - polish.g) * (1.0 - plaqueMask) * smoothstep(0.45, 0.8, N.y);\n    N = safeUnit(N + vec3(polishTilt.x, 0.0, polishTilt.y) * 0.4);\n    vec3 L1 = keyLightDir(normalize(vec3(0.36, 0.86, 0.35)));',
  ],
  [
    'vec3 baseColor = mix(cleanEnamel, plaqueLit, plaqueMask);',
    '// The folds catch the light, and their hollows sit darker.\n    plaqueLit *= 1.0 + (clamp((film.b - 0.28) * 0.85, -0.18, 0.36) + clamp(dot(N, L1) - max(L1.y, 0.0), -0.5, 0.5) * 0.6) * filmGround * (uDetail > 1 ? uStageFolds : 1.0);\n    if (filmOn > 0.0) plaqueLit *= 0.95;\n    // Polished enamel: warm ivory running to cool pearl, with the city\'s evening sky lying on it. The sky is mixed in,\n    // never added, so it brings colour and depth without more white.\n    if (uDetail > 0 && plaqueMask < 0.97) {\n      cleanEnamel *= mix(vec3(1.04, 0.99, 0.915), vec3(0.96, 0.99, 1.04), polish.b);\n      vec3 mirrored = reflect(-V, safeUnit(N + vec3(polishTilt.x, 0.0, polishTilt.y) * 0.7));\n      float streak = 1.0 - smoothstep(0.0, 0.34, abs(mirrored.y - 0.64));\n      vec3 sky = mix(uStageSkyLow, uStageSkyHigh, smoothstep(0.2, 1.0, mirrored.y));\n      float shine = min(0.45, 0.07 + 0.6 * fresnel + 0.16 * streak * streak) * (1.0 - plaqueMask) * (vToothId > 0.5 ? 0.4 : 1.0);\n      cleanEnamel = mix(cleanEnamel, sky, shine);\n      float rim = uPearlRim * streak * streak * (1.0 - plaqueMask);\n      cleanEnamel = mix(cleanEnamel, sky, 0.16 * rim) + vec3(0.10, 0.12, 0.14) * rim * rim;\n    }\n    vec3 baseColor = mix(cleanEnamel, plaqueLit, plaqueMask);',
  ],
  // Ivory crowns, as on Home: blue shade and haze made them grey metal. Only sculpted crowns carry a tooth number.
  // The tint keeps the brightness (dark crowns are lifted by at most 22 %) and less of the blue haze lands on them.
  // A crown under a strong colour (acid, the gold seal, a wave) keeps it: those tell the player something.
  [
    'vec3 shaded = baseColor * ao * sunLit;\n    baseColor = mix(attenuateOralLight(shaded, vWorldPos), shaded, mouth ? 0.55 : 0.0);',
    '// Under the rows nothing can be painted (the grid\'s alpha): there the floor is gum, not a bare grey plate.\n    if (!rim && vToothId < 0.5) baseColor = mix(uStageGum * (0.45 + 0.55 * wrapDiff), baseColor, smoothstep(0.35, 0.65, surf.a));\n    vec3 shaded = baseColor * ao * sunLit;\n    float strongest = max(baseColor.r, max(baseColor.g, baseColor.b));\n    float tinted = smoothstep(0.30, 0.50, (strongest - min(baseColor.r, min(baseColor.g, baseColor.b))) / max(strongest, 0.001));\n    if (uBChannelMode == 2) tinted = max(tinted, smoothstep(0.34, 0.40, bVal));\n    float crown = step(0.5, vToothId) * (1.0 - plaqueMask) * (1.0 - tinted);\n    float light = dot(shaded, vec3(0.2126, 0.7152, 0.0722));\n    shaded = mix(shaded, light * vec3(1.055, 0.995, 0.885) * (1.0 + 0.22 * (1.0 - smoothstep(0.25, 0.55, light))), 0.85 * crown);\n    baseColor = mix(attenuateOralLight(shaded, vWorldPos), shaded, crown * (rim ? 0.6 : 0.35));',
  ],
  [
    'if (uDiscloseStrength > 0.001) {',
    `if (vaultFocus > 0.0 && surf.b > 0.0) {
      baseColor = mix(baseColor, vaultEdge(baseColor, surf.b), vaultFocus);
    }
    if (uDiscloseStrength > 0.001) {`,
  ],
  // The shimmer lines wander by the polish picture, and the glitter's noise is not worked out at all.
  ['valueNoise(vWorldPos.xz * 1.8) * 4.0);', 'polish.r * 5.0);'],
  ['float prism = valueNoise(vWorldPos.xz * 31.0 + vWorldPos.y * 17.0);', 'float prism = 0.0;'],
  // The same for the fine shimmer lines. Its glitter dots go: they smeared into white scratches down steep walls.
  [
    'float glint = pow(max(dot(N, H1), 0.0), 20.0)',
    'perik *= perikFine;\n      float glint = pow(max(dot(N, H1), 0.0), 20.0)',
  ],
  [
    'baseColor += vec3(0.78, 0.93, 1.0) * shimmerGate',
    '// No glitter dots on the stage: on cleared enamel they read as grit.\n      sparkle = 0.0;\n      baseColor += vec3(0.78, 0.93, 1.0) * shimmerGate',
  ],
  // The broad sheen washed the whole cleared floor to one pale sheet: less of it, and a sooner roll-off.
  [
    'float cleanSheen = uGlobalSmoothnessOverride < 0.0 ? pow(max(dot(N, H1), 0.0), 10.0) * 0.26 : 0.0;',
    'float cleanSheen = pow(max(dot(N, H1), 0.0), 10.0) * 0.12;',
  ],
  // The acid and the slime dome come from yes-or-no cells a quarter unit wide, so their edges were staircases. On ultra
  // four reads around a slowly wandering point make a soft, wavy, liquid edge; medium makes do with one. Only the drawing: which cells hurt is the
  // game's, and unchanged.
  [
    'float bVal = surf.b;',
    `float bVal = surf.b;
    // Between smart aim and Floss range, ease out the liquid distortion.
    // At close range the existing linear read alone locates even a single cell.
    float vaultFocus = 0.0;
    if (uVaultRim.z > 0.0 && !rim && !crownSide && distance(vWorldPos.xz, uVaultRim.xy) < uVaultRim.z) {
      vaultFocus = 1.0 - smoothstep(4.0, 5.2, distance(uVaultRim.xy, uHydraCenter.xz));
    }
    if (vaultFocus < 1.0 && uBChannelMode >= 2 && uDetail == 1 && !rim) {
      // Medium: one read at a wandering point, eased between cell middles, so the edge is soft and keeps its place.
      vec2 size = uWorldSize * 4.0;
      vec2 wander = sin(vWorldPos.zx * vec2(2.9, 3.1) + 1.7 * sin(vWorldPos.xz * vec2(1.3, 1.1)));
      vec2 cellAt = (uv + wander * 0.7 * vec2(0.25) / uWorldSize) * size - 0.5;
      vec2 part = fract(cellAt);
      bVal = texture2D(uSurfaceTex, (floor(cellAt) + part * part * (3.0 - 2.0 * part) + 0.5) / size).b;
    } else if (vaultFocus < 1.0 && uBChannelMode >= 2 && uDetail > 1 && !rim) {
      vec2 cell = vec2(0.25) / uWorldSize;
      vec2 at = uv + (vStageWander.xy - 0.5) * 2.0 * cell;
      vec2 off = cell * 0.375;
      bVal = 0.25 * (texture2D(uSurfaceTex, at + off).b + texture2D(uSurfaceTex, at - off).b
        + texture2D(uSurfaceTex, at + vec2(off.x, -off.y)).b + texture2D(uSurfaceTex, at - vec2(off.x, -off.y)).b);
    }
    if (vaultFocus > 0.0) bVal = mix(bVal, surf.b, vaultFocus);
    bVal *= collar;`,
  ],
];

export const STAGE_SURFACE_EDITS: ReadonlyArray<readonly [from: string, to: string]> = [
  // Settled on a stage (SceneManager): the surface grid drives the plaque, the dive's sun and the stage look are on.
  ['uniform float uGlobalSmoothnessOverride;', 'const float uGlobalSmoothnessOverride = -1.0;'],
  ['uniform float uDiveLook;', 'const float uDiveLook = 1.0;'],
  ['uniform float uStageLook;', 'const float uStageLook = 1.0;'],
  // The companion mouth's own: coaching, the tapped tooth, its glow, the rinse wash and the touch ripples.
  ['uniform float uGlobalFluorideGlow;', 'const float uGlobalFluorideGlow = 0.0;'],
  ['uniform bool uBrushAlong;', 'const bool uBrushAlong = false;'],
  ['uniform bool uHomeEnamel;', 'const bool uHomeEnamel = false;'],
  ['uniform int uActiveQuadrant;', 'const int uActiveQuadrant = -1;'],
  ['uniform float uHighlightedTooth;', 'const float uHighlightedTooth = -1.0;'],
  ['uniform vec4 uFlossCue;', 'const vec4 uFlossCue = vec4(0.0, 0.0, 0.0, 1.0);'],
  ['uniform vec3 uRinseWash;', 'const vec3 uRinseWash = vec3(0.0);'],
  ['for (int i = 0; i < 4; i++) {\n      vec4 rp = uRipples[i];', 'for (int i = 0; i < 0; i++) {\n      vec4 rp = uRipples[i];'],
  // Growth lines: on the flat tooth tops they fade to nothing, so their noise is only worked out where they show.
  [
    'float perikBand = 0.5 + 0.5 * sin(vWorldPos.y * 58.0 + valueNoise(vWorldPos.xz * 2.3) * 3.2);\n    float perikFade = smoothstep(0.12, 0.35, hFrac) * (1.0 - smoothstep(0.88, 1.0, hFrac));\n    cleanEnamel *=',
    '// Growth lines stay on the steep sides (on the curved tops they drew rings) and fade when finer than the pixels.\n    float steep = 1.0 - smoothstep(0.35, 0.75, abs(safeUnit(vWorldNormal).y));\n    float perikFine = steep * (1.0 - smoothstep(1.0, 2.6, fwidth(dot(vWorldPos, vec3(0.35, 1.0, 0.22)) * 44.0)));\n    float perikFade = smoothstep(0.12, 0.35, hFrac) * (1.0 - smoothstep(0.88, 1.0, hFrac)) * steep * (1.0 - smoothstep(1.0, 2.6, fwidth(vWorldPos.y * 58.0)));\n    float perikBand = perikFade > 0.0 ? 0.5 + 0.5 * sin(vWorldPos.y * 58.0 + polish.b * 4.0) : 0.0;\n    cleanEnamel *=',
  ],
  // Soft shadows under things: the list is filled from the front, and a spot out of reach costs no square root.
  [
    'for (int i = 0; i < 16; i++) {\n        vec4 cs = uContactShadows[i];\n        if (cs.z <= 0.0) continue;',
    'vec2 shadeAt = vWorldPos.xz - vec2(0.1, 0.24);\n      for (int i = 0; i < 16; i++) {\n        vec4 cs = uContactShadows[i];\n        if (cs.z <= 0.0) break;\n        vec2 away = shadeAt - cs.xy;\n        float awaySq = dot(away, away);\n        if (awaySq >= cs.z * cs.z) continue;',
  ],
  [
    'float d = distance(vWorldPos.xz, cs.xy + (uDiveLook > 0.5 ? vec2(0.1, 0.24) : vec2(-0.22, -0.2)));',
    'float d = sqrt(awaySq);',
  ],
  // Foam: SceneManager lists only the foam that still shows, from the front.
  [
    'if (fm.w <= 0.0) continue;\n      float age = uTime - fm.z;',
    'if (fm.w <= 0.0) break;\n      vec2 foamAway = vWorldPos.xz - fm.xy;\n      float foamSq = dot(foamAway, foamAway);\n      if (foamSq >= 4.41) continue;\n      float age = uTime - fm.z;',
  ],
  ['float d = distance(vWorldPos.xz, fm.xy);', 'float d = sqrt(foamSq);'],
  // District seals: nothing to go through until one is sealed.
  [
    'for (int di = 0; di < 4; di++) {',
    'bool anySeal = max(max(uSealAge[0], uSealAge[1]), max(uSealAge[2], uSealAge[3])) >= 0.0;\n    for (int di = 0; anySeal && di < 4; di++) {',
  ],
  ...LOOK_EDITS,
];

/**
 * Ultra's slow noises, worked out at the floor's corners (half a unit apart) instead of at every pixel: x and y are the
 * wander of the acid's and the domes' edges, z where the plaque's second picture lies. At every pixel they were the
 * dearest new thing on a Pixel 8a.
 */
const WANDER_GLSL = /* glsl */ `
  uniform int uDetail;
  varying vec3 vStageWander;

  float stageHash(vec2 p) {
    p *= vec2(34.0, 21.0);
    p = (p - 100.0 * floor((p + 0.5) * 0.01)) * 0.01;
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float stageNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(stageHash(i), stageHash(i + vec2(1.0, 0.0)), f.x),
      mix(stageHash(i + vec2(0.0, 1.0)), stageHash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
`;

/** The stage's vertex text: the shared one, and the slow noises. Null when the shared one no longer has its lines. */
export function stageSurfaceVertex(shared: string): string | null {
  const main = 'void main() {';
  const last = 'gl_Position = projectionMatrix * viewMatrix * worldPosition;';
  if (shared.split(main).length !== 2 || shared.split(last).length !== 2) return null;
  return shared
    .replace(main, `${WANDER_GLSL}\n  ${main}`)
    .replace(
      last,
      `${last}\n    vStageWander = uDetail > 1\n      ? vec3(stageNoise(vWorldPos.xz * 1.3), stageNoise(vWorldPos.xz * 1.3 + 17.0), stageNoise(vWorldPos.xz * 0.23))\n      : vec3(0.0);`
    );
}

/** The stage's shader text, or null when the shared shader no longer has one of the lines above. */
export function stageSurfaceShader(shared: string): string | null {
  let text = shared;
  for (const [from, to] of STAGE_SURFACE_EDITS) {
    const at = text.indexOf(from);
    if (at < 0 || text.indexOf(from, at + 1) >= 0) return null;
    text = text.slice(0, at) + to + text.slice(at + from.length);
  }
  return HYDRA_SIGHT + VAULT_EDGE + text;
}

/**
 * The shared surface material for a city stage, or null when its text cannot be made: every live value is the same
 * object, so whatever is set on one shows on the other.
 */
export function createStageSurface(shared: THREE.ShaderMaterial): THREE.ShaderMaterial | null {
  const fragmentShader = stageSurfaceShader(shared.fragmentShader);
  const vertexShader = stageSurfaceVertex(shared.vertexShader);
  if (!fragmentShader || !vertexShader) return null;
  const material = new THREE.ShaderMaterial({
    vertexColors: shared.vertexColors,
    uniforms: {
      ...shared.uniforms,
      uHydraCenter: { value: new THREE.Vector3() },
      uHydraAxis: { value: new THREE.Vector2() },
      uStageFilm: { value: null },
      uStageFilmLook: { value: new THREE.Vector2(0, FILM_REPEATS) },
      uStageSkyLow: STAGE_SKY.low,
      uStageSkyHigh: STAGE_SKY.high,
      uStageGum: STAGE_SKY.gum,
      uStagePolish: { value: null },
      uStagePolishOn: { value: 0 },
      uStageFolds: STAGE_SKY.folds,
      uPearlRim: STAGE_SKY.rim,
      uVaultRim: { value: new THREE.Vector3() },
    },
    vertexShader,
    fragmentShader,
  });
  material.defaultAttributeValues = shared.defaultAttributeValues;
  return material;
}

/** Disabled by a zero centre. All playable positions have positive X. */
export function setHydraSight(
  material: THREE.ShaderMaterial, active: boolean, x: number, y: number, z: number, facing: number
): void {
  const center = material.uniforms.uHydraCenter.value as THREE.Vector3;
  if (!active) {
    center.set(0, 0, 0);
    return;
  }
  center.set(x, y, z);
  (material.uniforms.uHydraAxis.value as THREE.Vector2).set(Math.cos(facing), Math.sin(facing));
}

/**
 * The two colours of each city's evening sky that cleared enamel mirrors (screen colours): the horizon's glow and the
 * sky above it, lifted from the city's painted sky.
 */
const CITY_SKY: Readonly<Record<string, readonly [low: number, high: number]>> = {
  toronto: [0xffa65c, 0x6f8fd8],
  new_orleans: [0xfdba74, 0xb06ae0],
  tokyo: [0xf472b6, 0x7c6cf0],
  accra: [0xfdc04a, 0xe0607a],
  orbit_aurora: [0x5eead4, 0x6f8fd8],
  geyser_reef: [0x6effdb, 0x3066af],
  prism_vault: [0xff9bd9, 0x8069fd],
  lantern_canals: [0xffbb57, 0x9555be],
};

/** Shared by every stage surface, so a stage built before the surface is ready still gets its city's sky. */
const STAGE_SKY = { low: { value: new THREE.Color() }, high: { value: new THREE.Color() }, gum: { value: new THREE.Color() }, folds: { value: 1 }, rim: { value: 0 } };

/** Sets the sky the city's cleared enamel mirrors, and the gum colour of the ground under its rows of teeth. */
export function setStageSky(hostId: string, gumHex: number): void {
  const [low, high] = CITY_SKY[hostId] ?? CITY_SKY.toronto;
  STAGE_SKY.low.value.setHex(low, THREE.LinearSRGBColorSpace);
  STAGE_SKY.high.value.setHex(high, THREE.LinearSRGBColorSpace);
  STAGE_SKY.gum.value.setHex(gumHex, THREE.LinearSRGBColorSpace);
  // Accra's gold plaque under two pictures looked alight: shallower folds there.
  STAGE_SKY.rim.value = ['geyser_reef', 'prism_vault', 'lantern_canals'].includes(hostId) ? 1 : 0;
  STAGE_SKY.folds.value = hostId === 'accra' ? 0.5 : 1;
}

/** How often the plaque's folds repeat in one world unit. */
const FILM_REPEATS = 0.4;

/**
 * Fetches the plaque's folds and the enamel's polish and turns each on. Without one the surface keeps its plain look;
 * one that is long in coming is not waited for, and is turned on when it comes.
 */
export async function loadStageFilm(stage: THREE.ShaderMaterial): Promise<void> {
  let gone = false;
  stage.addEventListener('dispose', () => (gone = true));
  const fetched = async (url: string, what: string, turnOn: (picture: THREE.Texture) => void): Promise<null> => {
    try {
      const picture = await fetchModelTexture(url, 'normal');
      picture.wrapS = THREE.RepeatWrapping;
      picture.wrapT = THREE.RepeatWrapping;
      if (gone) picture.dispose();
      else turnOn(picture);
    } catch (error) {
      console.warn(`models: the ${what} could not be loaded; it keeps its plain look`, error);
    }
    return null;
  };
  await Promise.all([
    inTime(fetched(filmUrl, 'plaque relief', (film) => {
      stage.uniforms.uStageFilm.value = film;
      (stage.uniforms.uStageFilmLook.value as THREE.Vector2).x = 1;
    })),
    inTime(fetched(polishUrl, "enamel's polish", (polish) => {
      stage.uniforms.uStagePolish.value = polish;
      stage.uniforms.uStagePolishOn.value = 1;
    })),
  ]);
}

/** How far above and below a spot the ground it darkens can lie: the crowns' walls stand well inside this. */
const SPOT_REACH = 4;
const viewing = new THREE.Matrix4();
const view = new THREE.Frustum();
const around = new THREE.Sphere();

/**
 * The soft shadow spots (x, z, radius) the camera can see, copied to the front of `out`; answers how many. The
 * surface goes through the whole list for every pixel, and of 16 only two to four are on a phone's screen.
 */
export function shadowsInView(
  spots: ReadonlyArray<THREE.Vector3>,
  count: number,
  camera: THREE.Camera,
  out: ReadonlyArray<THREE.Vector3>
): number {
  camera.updateMatrixWorld();
  view.setFromProjectionMatrix(viewing.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  let shown = 0;
  for (let i = 0; i < count && shown < out.length; i++) {
    const spot = spots[i];
    if (spot.z <= 0) continue;
    // where the shader draws it: leaning a little away from the sun
    around.center.set(spot.x + 0.1, 1, spot.y + 0.24);
    around.radius = spot.z + SPOT_REACH;
    if (view.intersectsSphere(around)) out[shown++].copy(spot);
  }
  return shown;
}
