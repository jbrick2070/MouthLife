import * as THREE from 'three';

/**
 * The tooth and gum surface for the city stage, drawn the same but with less work. The surface shader
 * (EnamelBiophysicsMaterial.ts) serves the companion mouth, the stage and the VR edition, so it asks for every pixel
 * things that never change on a stage, and goes through lists of shadows, foam and seals that are mostly empty. On a
 * Pixel 8a that was a third of the whole frame.
 *
 * The shared shader's text stays as it is: the VR edition patches it by its exact lines. This makes a second text
 * from it. Each edit must find its line exactly once; if one does not, the stage keeps the shared shader.
 */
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
    uniforms: shared.uniforms,
    vertexShader: shared.vertexShader,
    fragmentShader,
  });
  material.defaultAttributeValues = shared.defaultAttributeValues;
  return material;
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
