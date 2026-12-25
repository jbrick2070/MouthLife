import * as THREE from 'three';
import type { HillDef } from '../../types';

/**
 * The flat game's acid puddle: a finely divided disc laid on the hills, with a wobbling round outline, a deep dark
 * middle, a wet rim, slow fizzing bubbles and a glint that moves with the view. Its colour is the instance's
 * (`pickAcidPoolTint`), it is blended, never added, and with its clock held (Reduce Motion) it stands still.
 */

export const ACID_RINGS = 9;
export const ACID_SEGMENTS = 48;
const MAX_HILLS = 12;
/** Height over the ground at the edge, and how much higher the middle swells. */
const LIFT = 0.08;
const SWELL = 0.1;

/** A disc of radius 1 in the ground plane, ringed finely enough to bend over a hill. */
export function acidPuddleGeometry(): THREE.BufferGeometry {
  return new THREE.RingGeometry(0.001, 1, ACID_SEGMENTS, ACID_RINGS).rotateX(-Math.PI / 2);
}

const VERT = /* glsl */ `
  uniform float uTime;
  uniform vec4 uHills[${MAX_HILLS}]; // x, z, radius squared, height (the same hills as sampleHillsHeight)
  varying vec2 vAt;
  varying vec3 vTint;
  varying vec3 vWorld;
  varying vec2 vOff; // from the middle, in world directions, for the swell's glint
  flat varying float vSeed; // flat: some cards round a varying differently in each pixel, and the hash below would not agree

  void main() {
    float r = length(position.xz);
    float a = atan(position.z, position.x);
    vSeed = fract(instanceMatrix[3].x * 0.173 + instanceMatrix[3].z * 0.319);
    float wob = 0.075 * sin(3.0 * a + uTime * 1.1 + vSeed * 6.3) + 0.045 * sin(5.0 * a - uTime * 0.8 + vSeed * 19.0);
    vec3 p = position * (1.0 + wob * r * r);
    vAt = position.xz;
    vTint = instanceColor;
    vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
    float ground = 0.25;
    for (int i = 0; i < ${MAX_HILLS}; i++) {
      vec4 h = uHills[i];
      vec2 d = wp.xz - h.xy;
      float t = max(0.0, 1.0 - dot(d, d) / max(h.z, 0.0001));
      ground += h.w * t * t;
    }
    wp.y = ground + ${LIFT} + ${SWELL} * (1.0 - r * r);
    vWorld = wp.xyz;
    vOff = p.xz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vAt;
  varying vec3 vTint;
  varying vec3 vWorld;
  varying vec2 vOff;
  flat varying float vSeed;

  float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }

  void main() {
    float r = length(vAt);
    float deep = smoothstep(0.05, 0.85, r);
    vec3 col = vTint * mix(0.18, 0.7, deep);
    // The wet rim, and a thin dark line outside it that cuts the puddle out of any plaque.
    float rim = smoothstep(0.74, 0.85, r) * (1.0 - smoothstep(0.86, 0.93, r));
    col = mix(col, mix(vTint, vec3(0.6), 0.4), rim * 0.85);
    col = mix(col, vTint * 0.25, smoothstep(0.91, 0.96, r));

    // Bubbles: each swells for a few seconds, pops into a widening ring and starts again somewhere else.
    for (int i = 0; i < 7; i++) {
      float id = float(i) + vSeed * 31.0;
      float period = 2.4 + 1.6 * hash(id);
      float turn = uTime / period + hash(id + 3.0);
      float age = fract(turn);
      float spot = id + floor(turn) * 7.0;
      float ang = 6.2831853 * hash(spot + 5.0);
      vec2 at = vec2(cos(ang), sin(ang)) * 0.62 * sqrt(hash(spot + 9.0));
      float size = (0.07 + 0.08 * hash(spot + 11.0)) * (0.35 + 0.65 * smoothstep(0.0, 0.8, age));
      float pop = smoothstep(0.82, 1.0, age);
      float d = length(vAt - at) / (size * (1.0 + 0.7 * pop));
      float skin = smoothstep(0.55, 0.85, d) * (1.0 - smoothstep(0.9, 1.05, d));
      float body = (1.0 - smoothstep(0.85, 1.0, d)) * (1.0 - pop);
      col = mix(col, vTint * 0.85, body * 0.55);
      col = mix(col, mix(vTint, vec3(0.65), 0.55), skin * (1.0 - pop * 0.8));
      col = mix(col, vec3(0.66), (1.0 - smoothstep(0.12, 0.3, length(vAt - at - vec2(-0.3, -0.35) * size) / size)) * (1.0 - pop) * 0.8);
    }

    // A soft glint on the swell; it slides as the view moves.
    vec3 N = normalize(vec3(vOff.x * 0.45, 1.0, vOff.y * 0.45));
    vec3 H = normalize(normalize(vec3(-0.35, 0.8, -0.45)) + normalize(cameraPosition - vWorld));
    col = mix(col, mix(vTint, vec3(0.65), 0.6), pow(max(dot(N, H), 0.0), 22.0) * 0.6);

    float edge = 1.0 - smoothstep(1.0 - max(fwidth(r) * 1.5, 0.01), 1.0, r);
    gl_FragColor = vec4(min(col, vec3(0.68)), mix(0.9, 0.82, deep) * edge);
    #include <colorspace_fragment>
  }
`;

export function acidPuddleMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uHills: { value: Array.from({ length: MAX_HILLS }, () => new THREE.Vector4()) } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
  });
}

/** Tells the puddles which city's hills to lie on. */
export function setAcidHills(material: THREE.ShaderMaterial, hills: readonly HillDef[]): void {
  const slots = material.uniforms.uHills.value as THREE.Vector4[];
  slots.forEach((slot, i) => {
    const h = hills[i];
    if (h) slot.set(h.cx, h.cz, h.radius * h.radius, h.height);
    else slot.set(0, 0, 0, 0);
  });
}
