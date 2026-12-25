import * as THREE from 'three';
import filmUrl from '../../assets/models/stage/plaque_film.webp?url&no-inline';
import { fetchModelTexture } from './models/modelFetch';

/**
 * The tooth and gum surface for the city stage, drawn the same but with less work. The surface shader
 * (EnamelBiophysicsMaterial.ts) serves the companion mouth, the stage and the VR edition, so it asks for every pixel
 * things that never change on a stage, and goes through lists of shadows, foam and seals that are mostly empty. On a
 * Pixel 8a that was a third of the whole frame.
 *
 * The shared shader's text stays as it is: the VR edition patches it by its exact lines. This makes a second text
 * from it. Each edit must find its line exactly once; if one does not, the stage keeps the shared shader.
 */
const LOOK_EDITS: ReadonlyArray<readonly [from: string, to: string]> = [
  // The arch round the board is for show: the board's plaque, read at its nearest edge, stays off it.
  ['vec4 surf = texture2D(uSurfaceTex, uv);', 'bool rim = vVertColor.g < -1.5;\n    vec4 surf = rim ? vec4(0.0) : texture2D(uSurfaceTex, uv);'],
  ['if (uGlobalSmoothnessOverride < 0.0 && uDetail > 0) {\n      vec2 tap', 'if (!rim && uDetail > 0) {\n      vec2 tap'],
  // Cleared enamel sits well under white, so its shape and sheen still show.
  ['if (uDiveLook > 0.5) cleanEnamel *= 0.84;', 'cleanEnamel *= vec3(0.72, 0.715, 0.70) * (rim ? 0.92 : 1.0);'],
  // However many lights meet on it, cleared enamel rolls off before white; plaque has its own roll-off below.
  ['gl_FragColor = vec4(filmTone(baseColor), 1.0);', 'baseColor = mix(rollOff(baseColor * 0.92), baseColor, plaqueMask);\n    gl_FragColor = vec4(filmTone(baseColor), 1.0);'],
  // Plaque in two tones (the Apple stage has the same five steps). It covers the enamel sooner, so it reads thick.
  [
    'float plaqueMask = cleanEdge * mix(0.68, 0.98, smoothstep(0.18, 0.72, rawPlaque));',
    'float plaqueMask = cleanEdge * mix(0.68, 0.98, uDetail > 0 ? smoothstep(0.14, 0.40, rawPlaque) : smoothstep(0.18, 0.72, rawPlaque));',
  ],
  // The hollows of the folds are deep in colour, 70 % of the way to the city's thick-plaque colour.
  [
    'slimeAlbedo *= (0.78 + 0.34 * microTex);',
    'slimeAlbedo *= (0.78 + 0.34 * microTex);\n    if (filmOn > 0.0) {\n      vec3 hollow = mix(uPellicleColor, uBiofilmColor * 0.84, 0.7);\n      slimeAlbedo = mix(hollow, slimeAlbedo, smoothstep(0.10, 0.50, film.b));\n    }',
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
    'uniform sampler2D uSurfaceTex;\n  uniform sampler2D uStageFilm;\n  // Strength (0 until the picture is here), repeats in a world unit.\n  uniform vec2 uStageFilmLook;',
  ],
  [
    'float microTex = n1 * 0.65 + n2 * 0.35;',
    'vec3 film = texture2D(uStageFilm, vWorldPos.xz * uStageFilmLook.y).rgb;\n    float filmOn = uDetail > 0 ? uStageFilmLook.x * plaqueMask : 0.0;\n    n1 = mix(n1, 0.5 + (n1 - 0.5) * 0.35, filmOn);\n    n2 = mix(n2, film.b, filmOn);\n    float microTex = n1 * 0.65 + n2 * 0.35;',
  ],
  ['n2 = valueNoise(relief * 9.5 + vec2(4.2, 1.9));', 'if (uStageFilmLook.x < 0.5) n2 = valueNoise(relief * 9.5 + vec2(4.2, 1.9));'],
  [
    'vec3 L1 = keyLightDir(normalize(vec3(0.36, 0.86, 0.35)));',
    'float filmGround = filmOn * smoothstep(0.45, 0.8, N.y);\n    N = safeUnit(N + vec3(film.r - 0.502, 0.0, 0.502 - film.g) * 2.4 * filmGround);\n    vec3 L1 = keyLightDir(normalize(vec3(0.36, 0.86, 0.35)));',
  ],
  [
    'vec3 baseColor = mix(cleanEnamel, plaqueLit, plaqueMask);',
    '// The folds catch the light, and their hollows sit darker.\n    plaqueLit *= 1.0 + (clamp((film.b - 0.28) * 0.85, -0.18, 0.36) + clamp(dot(N, L1) - max(L1.y, 0.0), -0.5, 0.5) * 0.6) * filmGround;\n    if (filmOn > 0.0) plaqueLit *= 0.95;\n    vec3 baseColor = mix(cleanEnamel, plaqueLit, plaqueMask);',
  ],
  // Ivory crowns, as on Home: blue shade and haze made them grey metal. Only sculpted crowns carry a tooth number.
  // The tint keeps the brightness (dark crowns are lifted by at most 22 %) and less of the blue haze lands on them.
  [
    'vec3 shaded = baseColor * ao * sunLit;\n    baseColor = mix(attenuateOralLight(shaded, vWorldPos), shaded, mouth ? 0.55 : 0.0);',
    'vec3 shaded = baseColor * ao * sunLit;\n    float crown = step(0.5, vToothId) * (1.0 - plaqueMask);\n    float light = dot(shaded, vec3(0.2126, 0.7152, 0.0722));\n    shaded = mix(shaded, light * vec3(1.055, 0.995, 0.885) * (1.0 + 0.22 * (1.0 - smoothstep(0.25, 0.55, light))), 0.85 * crown);\n    baseColor = mix(attenuateOralLight(shaded, vWorldPos), shaded, crown * (rim ? 0.6 : 0.35));',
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
    'float perikFade = smoothstep(0.12, 0.35, hFrac) * (1.0 - smoothstep(0.88, 1.0, hFrac));\n    float perikBand = perikFade > 0.0 ? 0.5 + 0.5 * sin(vWorldPos.y * 58.0 + valueNoise(vWorldPos.xz * 2.3) * 3.2) : 0.0;\n    cleanEnamel *=',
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

/** The stage's shader text, or null when the shared shader no longer has one of the lines above. */
export function stageSurfaceShader(shared: string): string | null {
  let text = shared;
  for (const [from, to] of STAGE_SURFACE_EDITS) {
    const at = text.indexOf(from);
    if (at < 0 || text.indexOf(from, at + 1) >= 0) return null;
    text = text.slice(0, at) + to + text.slice(at + from.length);
  }
  return text;
}

/**
 * The shared surface material for a city stage, or null when its text cannot be made: every live value is the same
 * object, so whatever is set on one shows on the other.
 */
export function createStageSurface(shared: THREE.ShaderMaterial): THREE.ShaderMaterial | null {
  const fragmentShader = stageSurfaceShader(shared.fragmentShader);
  if (!fragmentShader) return null;
  const material = new THREE.ShaderMaterial({
    vertexColors: shared.vertexColors,
    uniforms: { ...shared.uniforms, uStageFilm: { value: null }, uStageFilmLook: { value: new THREE.Vector2(0, FILM_REPEATS) } },
    vertexShader: shared.vertexShader,
    fragmentShader,
  });
  material.defaultAttributeValues = shared.defaultAttributeValues;
  return material;
}

/** How often the plaque's folds repeat in one world unit. */
const FILM_REPEATS = 0.4;

/** Fetches the plaque's folds and turns them on. Without the picture the plaque keeps its plain look. */
export async function loadStageFilm(stage: THREE.ShaderMaterial): Promise<void> {
  try {
    const film = await fetchModelTexture(filmUrl, 'normal');
    film.wrapS = THREE.RepeatWrapping;
    film.wrapT = THREE.RepeatWrapping;
    stage.uniforms.uStageFilm.value = film;
    (stage.uniforms.uStageFilmLook.value as THREE.Vector2).x = 1;
  } catch (error) {
    console.warn('models: the plaque relief could not be loaded; plaque keeps its plain look', error);
  }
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
