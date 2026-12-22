import * as THREE from 'three';

/**
 * How a city's models are lit, on the stage and in its ending: sky light from above, a warm low sun from the
 * east, a glossy highlight and a cool edge, so the city reads as a toy at sunrise. No scene lights. Windows
 * shine in lamplight and signs in their own colour. Twin of the Metal look in the app's
 * `CityModelLibrary.swift`, piece for piece; both come from the VR edition's `CITY_FRAG`.
 *
 * Written in pieces, so the ending's shader can light its models exactly as the stage does and only change how
 * the windows and the walls follow the show. Expects `uPicture`, `vLocal`, `vWorld`, `vNormal`, `vUv`.
 */
export const CITY_LOOK_SAMPLE = /* glsl */ `
  vec4 cityTex = texture2D(uPicture, vUv);
  // the picture's alpha is the window light: one half is a wall, above it a window
  float cityGlow = max(0.0, cityTex.a * 2.0 - 1.0);
  vec3 cityN = normalize(vNormal);
  vec3 cityV = normalize(cameraPosition - vWorld);
  vec3 citySun = normalize(vec3(0.55, 0.42, 0.72));
  vec3 cityLight = mix(vec3(0.30, 0.33, 0.46), vec3(0.60, 0.66, 0.84), cityN.y * 0.5 + 0.5);
  cityLight += vec3(1.0, 0.80, 0.58) * max(0.0, dot(cityN, citySun)) * 0.78;
  vec3 cityCol = cityTex.rgb * cityLight;
  vec3 cityCell = floor(vLocal * vec3(3.6, 4.2, 3.6));
  float cityOwn = fract(sin(dot(cityCell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
`;

/** Lamplight for windows, a sign's own colour for signs. */
export const CITY_LOOK_SHINE = /* glsl */ `
  vec3 cityLamp = mix(vec3(1.0, 0.70, 0.30), vec3(0.46, 0.86, 1.0), smoothstep(0.0, 0.08, cityTex.b - cityTex.r));
  float cityVivid = max(cityTex.r, max(cityTex.g, cityTex.b)) - min(cityTex.r, min(cityTex.g, cityTex.b));
  float citySign = smoothstep(0.28, 0.5, cityVivid);
  vec3 cityShine = mix(cityLamp * (1.0 + 0.45 * cityTex.g), cityTex.rgb * 1.25 + 0.04, citySign);
`;

/** A glossy highlight and a cool edge, scaled by `strength` (a GLSL expression). */
export const cityLookGloss = (strength: string): string => /* glsl */ `
  vec3 cityHalf = normalize(cityV + citySun);
  cityCol += vec3(1.0, 0.95, 0.86) * pow(max(0.0, dot(cityN, cityHalf)), 42.0) * 0.35 * ${strength};
  cityCol += vec3(0.55, 0.72, 1.0) * pow(1.0 - max(0.0, dot(cityN, cityV)), 3.2) * 0.14 * ${strength};
`;

const STAGE_VERT = /* glsl */ `
  varying vec3 vLocal;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vUv;
  void main() {
    vLocal = position;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormal = mat3(modelMatrix) * normal;
    vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const STAGE_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uPicture;
  uniform vec4 uWindowSteps;
  // The evening haze a far row of buildings stands in: its colour, and how much of it.
  uniform vec4 uHaze;
  varying vec3 vLocal;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vUv;
  void main() {
    ${CITY_LOOK_SAMPLE}
    // each window picks one of the district's four switches from where it stands
    float cityStep = cityOwn < 0.25 ? uWindowSteps.x : cityOwn < 0.5 ? uWindowSteps.y : cityOwn < 0.75 ? uWindowSteps.z : uWindowSteps.w;
    float cityOn = clamp((cityStep - 0.14) / 0.68, 0.0, 1.12);
    ${CITY_LOOK_SHINE}
    // an unlit window is dark glass, not a painted square
    cityCol = mix(cityCol, cityCol * 0.55, cityGlow * (1.0 - min(1.0, cityOn)));
    cityCol = mix(cityCol, cityShine, cityGlow * min(1.0, cityOn));
    cityCol += cityShine * cityGlow * max(0.0, cityOn - 1.0);
    ${cityLookGloss('1.0')}
    cityCol = mix(cityCol, uHaze.rgb, uHaze.a);
    gl_FragColor = vec4(cityCol, 1.0);
    #include <colorspace_fragment>
  }
`;

/** A stage's models in one district: `windowSteps` holds its four light levels (`skylineStepLevel`). */
export function createStageCityMaterial(
  picture: THREE.Texture,
  windowSteps: THREE.Vector4,
  haze?: { colour: number; share: number }
): THREE.ShaderMaterial {
  const tint = new THREE.Color(haze?.colour ?? 0);
  return new THREE.ShaderMaterial({
    uniforms: { uPicture: { value: picture }, uWindowSteps: { value: windowSteps }, uHaze: { value: new THREE.Vector4(tint.r, tint.g, tint.b, haze?.share ?? 0) } },
    vertexShader: STAGE_VERT,
    fragmentShader: STAGE_FRAG,
    toneMapped: false,
    fog: false,
  });
}
