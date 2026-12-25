import * as THREE from 'three';
import { FINALE_TIMES as T } from '../../../config/cityFinale';

/**
 * The Earth under Station Aurora in its ending: a real curved planet with a lit edge, in place of the drawing's flat
 * one (the camera flies close along the station). It is centred on the axis the skyline bends round, so its edge stays
 * level while the camera goes round it. Twin of the Apple app's `FinaleEarth.swift` (tests/finaleModels.test.ts
 * compares the numbers); the picture is the same one (`AppleModels/earth.jpg` there).
 */
export const FINALE_EARTH = {
  radius: 90,
  /** Its middle: on the skyline's axis, far below. */
  center: [0, -92, -70],
  /** How much of it is made: the cap the camera can ever see (degrees from its top). */
  capDeg: 64,
  /** The picture lies flat on it from above, this many units wide and deep, and mirrored past its edges. */
  picture: [102, 68],
  /** How far the air shows above its edge. */
  air: 9,
  /** Where the sun is about to come up: the direction along the skyline (radians from its middle). */
  sun: 0.08,
  sunWidth: 0.3,
  /** The show's light passes over it this far to either side. */
  reach: 58,
} as const;

/** The cap, with the picture laid on it from above. `lift`: the shell of air round it. `center`: the stage's own. */
export function finaleEarthGeometry(lift = 0, center: readonly [number, number, number] = FINALE_EARTH.center): THREE.BufferGeometry {
  const { radius, capDeg, picture } = FINALE_EARTH;
  const rings = 30;
  const turns = 72;
  const r = radius + lift;
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const down = ((capDeg * Math.PI) / 180) * (i / rings);
    for (let k = 0; k <= turns; k++) {
      const a = (k / turns) * Math.PI * 2;
      const n = [Math.sin(down) * Math.sin(a), Math.cos(down), Math.sin(down) * Math.cos(a)];
      normal.push(...n);
      position.push(center[0] + n[0] * r, center[1] + n[1] * r, center[2] + n[2] * r);
      uv.push(0.5 + (n[0] * r) / picture[0], (n[2] * r) / picture[1]);
      if (i === rings || k === turns) continue;
      const at = i * (turns + 1) + k;
      const below = at + turns + 1;
      index.push(at, below, at + 1, at + 1, below, below + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

const f = (v: number): string => v.toFixed(4);

export const EARTH_VERT = /* glsl */ `
  uniform float uT;
  uniform float uRm;
  uniform vec4 uHaze;
  uniform vec4 uBurstA;
  uniform vec4 uBurstB;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vUv;
  varying float vLit;
  varying vec4 vHazeMix;
  varying vec3 vWash;
  float sm(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
  void main() {
    vUv = uv;
    vNormal = normal;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    // the wave of light goes over it from side to side with the city's, softly
    float side = clamp((wp.x + ${f(FINALE_EARTH.reach)}) / ${f(FINALE_EARTH.reach * 2)}, 0.0, 1.0);
    float pass = uRm > 0.5 ? ${f(T.riseEnd + 1)} : ${f(T.riseEnd)} + side * ${f(T.waveEnd - T.riseEnd)};
    float dim = 1.0 - 0.35 * sm(uT - 14.0);
    vLit = sm((uT - pass) / 1.8) * dim;
    float x = side * 64.0;
    float dA = (x - uBurstA.w) / 15.0;
    float dB = (x - uBurstB.w) / 15.0;
    vWash = uBurstA.rgb * exp(-dA * dA) + uBurstB.rgb * exp(-dB * dB);
    vHazeMix = vec4(uHaze.rgb, clamp(sm((uT - 14.0) / 1.4) * 0.4 * uHaze.w, 0.0, 0.58));
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/** The air's colour in a direction: blue, and warm where the sun is coming up. */
const AIR = /* glsl */ `
  float sunAt(vec3 dir) {
    float a = (atan(-dir.x, -dir.z) - ${f(FINALE_EARTH.sun)}) / ${f(FINALE_EARTH.sunWidth)};
    return exp(-a * a);
  }
  vec3 airColour(float sun) { return mix(vec3(0.07, 0.36, 1.0), vec3(1.0, 0.55, 0.22), sun * 0.8) * (0.55 + 0.75 * sun); }
`;

export const EARTH_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uPicture;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vUv;
  varying float vLit;
  varying vec4 vHazeMix;
  varying vec3 vWash;
  ${AIR}
  void main() {
    vec3 v = normalize(cameraPosition - vWorld);
    float edge = 1.0 - max(0.0, dot(normalize(vNormal), v));
    vec3 tex = texture2D(uPicture, vUv).rgb;
    // the towns' lights come on as the wave of light passes over them
    float towns = smoothstep(0.02, 0.22, tex.r - tex.b);
    vec3 col = tex * (0.45 + 0.6 * vLit) + tex * towns * 2.2 * vLit;
    col = mix(col, airColour(sunAt(-v)) * (0.35 + 0.45 * vLit), pow(edge, 5.0) * 0.85);
    col += vWash * 0.16 * (0.4 + tex);
    col = mix(col, vHazeMix.rgb, vHazeMix.a);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** The air above the edge: how near each line of sight comes to the ground. */
export const EARTH_AIR_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  varying float vLit;
  ${AIR}
  void main() {
    vec3 dir = normalize(vWorld - cameraPosition);
    vec3 to = vec3(${FINALE_EARTH.center.map(f).join(', ')}) - cameraPosition;
    float height = (length(cross(dir, to)) - ${f(FINALE_EARTH.radius)}) / ${f(FINALE_EARTH.air)};
    float sun = sunAt(dir);
    float glow = exp(-max(0.0, height) * mix(7.0, 4.2, sun)) * (1.0 - smoothstep(0.6, 1.0, height));
    gl_FragColor = vec4(airColour(sun) * glow * (0.35 + 0.45 * vLit), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
