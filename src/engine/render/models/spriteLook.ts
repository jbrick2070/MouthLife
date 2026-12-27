import * as THREE from 'three';

/**
 * How the stage's own 3D models (HYDRA-1, the rolling germ, the sugar crystal, the colony flower) are lit: a glossy
 * toy finish with a clear coat over the baked colours, and the baked detail picture for panel lines and bolts. The
 * flat game's scene has no three.js lights, so the light is worked out here, as the app's studio lights give it
 * (`setupSceneAndLighting` in MouthLifeSceneController.swift): a warm key from the camera's side, a cyan light from
 * behind, a blue fill and a soft sky to reflect. Numbers for each model are the app's
 * (HydraModel.swift, SpriteModels.swift).
 */
export interface SpriteLook {
  colour: THREE.Texture;
  normal: THREE.Texture;
  /** How much of its own colour shines, so it holds in the stage's shade. */
  glow: number;
  normalStrength: number;
  roughness: number;
  clearCoat: number;
  clearCoatRoughness: number;
  /** HYDRA-1 only: the coloured edge light, the lifted body blue and the purple tank's own glow. */
  ship?: boolean;
  /** Only the restored flower. Linear RGB of the discovery, w=0 for the original five cities. */
  flowerAccent?: THREE.Vector4;
}

const VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vUv;
  varying vec3 vTint;
  #ifdef FLOWER
    varying vec3 vFlower;
  #endif
  void main() {
    #ifdef FLOWER
      vFlower = position;
    #endif
    vec4 at = vec4(position, 1.0);
    vec3 n = normal;
    vTint = vec3(1.0);
    #ifdef USE_INSTANCING
      at = instanceMatrix * at;
      n = mat3(instanceMatrix) * n;
    #endif
    #ifdef USE_INSTANCING_COLOR
      vTint = instanceColor;
    #endif
    at = modelMatrix * at;
    vWorld = at.xyz;
    vNormal = mat3(modelMatrix) * n;
    vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * at;
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uColour;
  uniform sampler2D uDetail;
  uniform float uGlow;
  uniform float uDetailStrength;
  uniform vec2 uRoughness; // the paint's, the clear coat's
  uniform float uCoat;
  uniform vec3 uRimTint;
  #ifdef FLOWER
    // Both flower meshes are 2.1 units wide, with the foot at y=0. Work before the
    // instance's bloom and spin. Keep baked shading, without multiplying amber by mint.
    uniform vec4 uFlowerAccent;
    vec3 flowerGlaze(vec3 p, float shade) {
      float r2 = dot(p.xz, p.xz);
      vec3 dye = uFlowerAccent.rgb * uFlowerAccent.rgb;
      vec3 gold = vec3(1.00, 0.52, 0.065);
      float band = 1.0 - smoothstep(0.012, 0.034, abs(p.y - 0.113));
      vec3 base = mix(vec3(0.024, 0.04, 0.11) + dye * 0.21, gold, band);
      vec3 petals = mix(vec3(1.03, 1.00, 0.95), dye * 1.18, smoothstep(0.21, 0.87, r2));
      float heart = 1.0 - smoothstep(0.046, 0.088, r2);
      vec3 flower = mix(base, mix(petals, gold * 1.25, heart), smoothstep(0.185, 0.27, p.y));
      return flower * (0.26 + shade);
    }
  #endif
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vUv;
  varying vec3 vTint;
  #ifdef FLOWER
    varying vec3 vFlower;
  #endif

  const vec3 KEY_DIR = vec3(0.2798, 0.7956, 0.5373);
  const vec3 KEY = vec3(1.0, 0.930, 0.831) * 0.54;
  const vec3 BACK_DIR = vec3(-0.5743, 0.4350, -0.6935);
  const vec3 BACK = vec3(0.040, 0.767, 0.871) * 0.22;
  const vec3 FILL = vec3(0.209, 0.479, 0.716) * 0.12;

  // The baked detail, turned to the surface without stored tangents: the picture's own directions come from how
  // the place and the uv change from one pixel to the next. v runs down the picture, so its up is minus v.
  vec3 detailed(vec3 n) {
    vec3 d = texture2D(uDetail, vUv).xyz * 2.0 - 1.0;
    vec3 px = dFdx(vWorld), py = dFdy(vWorld);
    vec2 tx = dFdx(vUv), ty = dFdy(vUv);
    vec3 a = cross(py, n), b = cross(n, px);
    vec3 across = a * tx.x + b * ty.x;
    vec3 up = -(a * tx.y + b * ty.y);
    float size = max(dot(across, across), dot(up, up));
    if (size <= 0.0) return n;
    float k = inversesqrt(size) * uDetailStrength;
    return normalize(across * (d.x * k) + up * (d.y * k) + n * d.z);
  }

  // A soft daylight sky for the gloss to reflect: bright low down, blue above, dim ground. Rough paint sees a blur.
  vec3 sky(vec3 r, float blur) {
    float up = r.y;
    float edge = mix(0.10, 0.75, blur);
    vec3 above = mix(vec3(0.86, 0.93, 1.0), vec3(0.16, 0.36, 0.72), smoothstep(0.0, 0.85 + 0.3 * blur, up));
    return mix(vec3(0.16, 0.15, 0.15), above, smoothstep(-edge, edge, up)) * 0.30;
  }

  // GGX highlight of one light (times pi, as a light's strength is given for a white surface).
  float shine(float nh, float nv, float nl, float rough) {
    float a = rough * rough;
    float a2 = a * a;
    float d = nh * nh * (a2 - 1.0) + 1.0;
    float k = a * 0.5;
    return a2 / (d * d) * 0.25 / ((nv * (1.0 - k) + k) * (nl * (1.0 - k) + k));
  }

  void light(vec3 dir, vec3 strength, vec3 n, vec3 flatN, vec3 v, float nv, float flatNv, vec2 rough, inout vec3 spread, inout vec3 gloss, inout vec3 coat) {
    vec3 h = normalize(dir + v);
    float nl = max(dot(n, dir), 0.0);
    spread += strength * nl;
    float f = 0.04 + 0.96 * pow(1.0 - max(dot(h, v), 0.0), 5.0);
    gloss += strength * nl * f * shine(max(dot(n, h), 0.0), nv, nl, rough.x);
    float cl = max(dot(flatN, dir), 0.0);
    coat += strength * cl * f * shine(max(dot(flatN, h), 0.0), flatNv, cl, rough.y);
  }

  void main() {
    vec3 flatN = normalize(vNormal);
    vec3 N = detailed(flatN);
    vec3 V = normalize(cameraPosition - vWorld);
    float nv = max(dot(N, V), 0.001);
    float flatNv = max(dot(flatN, V), 0.001);
    vec3 baked = texture2D(uColour, vUv).rgb;
    vec3 paint = baked * vTint;
    #ifdef FLOWER
      if (uFlowerAccent.w > 0.5) paint = flowerGlaze(vFlower, baked.g);
    #endif
    vec3 glow = paint * uGlow;
    #ifdef SHIP
      // lifts the deep body blue a little, darks more than lights, so its panels read
      paint = pow(paint, vec3(0.82));
      glow += uRimTint * pow(1.0 - nv, 2.6) * 0.75;
      glow += paint * clamp((min(paint.r, paint.b) - paint.g) * 3.0, 0.0, 1.0) * 0.45;
    #endif

    // a highlight narrower than a pixel sparkles as the ship moves: widen it by how fast the surface turns
    vec3 turn = fwidth(flatN);
    float spreadOut = min(0.25, dot(turn, turn) * 0.5);
    vec2 rough = vec2(sqrt(sqrt(pow(uRoughness.x, 4.0) + spreadOut)), sqrt(sqrt(pow(uRoughness.y, 4.0) + spreadOut)));

    vec3 spread = FILL + sky(N, 1.0);
    vec3 gloss = vec3(0.0), coat = vec3(0.0);
    light(KEY_DIR, KEY, N, flatN, V, nv, flatNv, rough, spread, gloss, coat);
    light(BACK_DIR, BACK, N, flatN, V, nv, flatNv, rough, spread, gloss, coat);
    float edge = 0.04 + 0.96 * pow(1.0 - nv, 5.0) * (1.0 - uRoughness.x);
    gloss += sky(reflect(-V, N), uRoughness.x) * edge;
    float coatEdge = (0.04 + 0.96 * pow(1.0 - flatNv, 5.0)) * uCoat;
    vec3 col = (paint * spread + gloss + glow) * (1.0 - coatEdge) + coat * uCoat + sky(reflect(-V, flatN), uRoughness.y) * coatEdge;
    gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
    #include <colorspace_fragment>
  }
`;

/** Cool cyan edge light for the ship; warm amber-white on Orbit Aurora's mint floor, where cyan blends in. */
export const COOL_RIM = new THREE.Vector3(0.3, 0.82, 1.0);
export const WARM_RIM = new THREE.Vector3(1.0, 0.8, 0.52);

export function createSpriteMaterial(look: SpriteLook): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    defines: look.ship ? { SHIP: 1 } : look.flowerAccent ? { FLOWER: 1 } : {},
    uniforms: {
      ...(look.flowerAccent && { uFlowerAccent: { value: look.flowerAccent } }),
      uColour: { value: look.colour },
      uDetail: { value: look.normal },
      uGlow: { value: look.glow },
      uDetailStrength: { value: look.normalStrength },
      uRoughness: { value: new THREE.Vector2(look.roughness, look.clearCoatRoughness) },
      uCoat: { value: look.clearCoat },
      uRimTint: { value: COOL_RIM.clone() },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    toneMapped: false,
    fog: false,
  });
}
