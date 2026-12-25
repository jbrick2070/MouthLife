import * as THREE from 'three';
import colorUrl from '../../../assets/models/home_earth.webp?url&no-inline';
import maskUrl from '../../../assets/models/home_earth_mask.webp?url&no-inline';
import { fetchModelTexture } from './modelFetch';

/**
 * The flat game's painted globe: the VR edition's maps (colour; red clouds, green town lights, blue land) and its
 * noise-free light (src/quest/places/earthGlobe.ts, copied because the web page may not import VR files). Until
 * the pictures are here, and on low quality, the backdrop keeps its own noise globe.
 */

/** One turn of the clouds round the globe, in seconds. */
export const CLOUD_TURN_SEC = 600;
/** The brightest the globe may paint, so ice and cloud never read as white light. */
export const HOME_EARTH_CAP = 0.86;

const VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  void main() {
    // The maps are loaded north row first; the sphere's own v runs the other way.
    vUv = vec2(uv.x, 1.0 - uv.y);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = mat3(modelMatrix) * normal;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D uColor;
  uniform sampler2D uMask;
  uniform float uCloudShift;
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 here = texture2D(uMask, vUv).rgb;
    float clouds = texture2D(uMask, vec2(vUv.x + uCloudShift, vUv.y)).r;
    vec3 albedo = texture2D(uColor, vUv).rgb;
    float lights = here.g * 1.6;
    float land = here.b;
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 sun = normalize(vec3(0.55, 0.42, 0.72));
    float NdotL = dot(N, sun);
    float NdotV = clamp(dot(N, V), 0.0, 1.0); // a hair over 1 would send pow below zero
    float dayTerm = smoothstep(-0.18, 0.25, NdotL);
    albedo = mix(albedo, vec3(0.86, 0.92, 0.98), clouds * 0.86);
    vec3 lit = albedo * (0.10 + 1.02 * max(NdotL, 0.0));
    lit += vec3(1.0, 0.72, 0.32) * lights * (1.0 - dayTerm) * (1.0 - clouds * 0.7) * 1.15;
    float h = max(dot(N, normalize(sun + V)), 0.0);
    lit += vec3(0.65, 0.88, 1.0) * (pow(h, 42.0) * 0.40 + pow(h, 8.0) * 0.08) * (1.0 - land) * (1.0 - clouds) * dayTerm;
    float edge = 1.0 - NdotV;
    lit += vec3(0.16, 0.58, 1.0) * pow(edge, 2.8) * 0.78 * (0.22 + 0.78 * dayTerm);
    lit += vec3(0.55, 0.88, 1.0) * pow(edge, 7.0) * 0.55 * (0.30 + 0.70 * dayTerm);
    float dusk = smoothstep(-0.10, 0.05, NdotL) * (1.0 - smoothstep(0.05, 0.30, NdotL));
    lit *= mix(vec3(1.0), vec3(1.55, 0.92, 0.66), dusk * 0.75);
    gl_FragColor = vec4(min(lit, vec3(${HOME_EARTH_CAP})), 1.0);
  }
`;

/** The globe's material once both maps are here; null (and the noise globe stays) if either fails. */
export async function loadHomeEarthMaterial(): Promise<THREE.ShaderMaterial | null> {
  const [color, mask] = await Promise.allSettled([fetchModelTexture(colorUrl, 'normal'), fetchModelTexture(maskUrl, 'normal')]);
  if (color.status !== 'fulfilled' || mask.status !== 'fulfilled') {
    if (color.status === 'fulfilled') color.value.dispose();
    if (mask.status === 'fulfilled') mask.value.dispose();
    console.warn('The globe keeps its noise continents: a map did not load.');
    return null;
  }
  for (const map of [color.value, mask.value]) map.wrapS = THREE.RepeatWrapping; // the date line is no edge
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: color.value }, uMask: { value: mask.value }, uCloudShift: { value: 0 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
}
