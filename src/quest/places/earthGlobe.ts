// The Home globe: one material over two baked maps (scripts/quest/bakeHomeEarth.mjs), with the flat
// game's light (EARTH_FRAG) and no noise in the headset. Geometry, material and maps are made once and
// kept. Prewarm uploads the maps when ready, or compiles the same material with its plain-sea fallback.

import * as THREE from 'three';
import maskUrl from '../assets/vr/vr_home_earth_mask.webp?url';
import colorUrl from '../assets/vr/vr_home_earth.webp?url';
import { TUNING } from '../tuning';

/** One turn of the clouds round the globe, in seconds. */
export const CLOUD_TURN_SEC = 600;
/** Where in that turn they start: a clear day over the first cities. */
const CLOUD_START = 0.8;
/** Limit one optional request pair, including decode. Gameplay never waits on this clock. */
export const HOME_MAP_TIMEOUT_MS = 4000;
/** The sun in the room's own directions: upper left, toward the player, side enough to show a night edge. */
export const HOME_SUN_DIR = { x: -0.72, y: 0.4, z: 0.56 } as const;

const VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = mat3(modelMatrix) * normal;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D uColor;
  uniform sampler2D uMask;
  uniform float uReady;
  uniform float uCloudShift;
  uniform vec3 uSunDir;
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 here = texture2D(uMask, vUv).rgb * uReady;
    // The packed picture smears each city's green dot into the red. Taken out here, or the drifting clouds
    // would carry a ghost of every city over the open sea.
    vec3 over = texture2D(uMask, vec2(vUv.x + uCloudShift, vUv.y)).rgb;
    float clouds = max(over.r - over.g * 0.55, 0.0) * uReady;
    vec3 albedo = mix(vec3(0.03, 0.18, 0.38), texture2D(uColor, vUv).rgb, uReady);
    albedo = mix(albedo, vec3(0.86, 0.92, 0.98), clouds * 0.80);
    float lights = here.g * 1.6;
    float land = here.b;

    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float NdotL = dot(N, uSunDir);
    float NdotV = max(dot(N, V), 0.0);
    float dayTerm = smoothstep(-0.18, 0.25, NdotL);

    vec3 lit = albedo * (0.10 + 1.02 * max(NdotL, 0.0));
    lit += vec3(1.0, 0.66, 0.26) * lights * (1.0 - smoothstep(-0.12, 0.16, NdotL)) * (1.0 - clouds * 0.7) * 1.7;

    // Sun on the sea: a tight glint inside a broad sheen.
    float h = max(dot(N, normalize(uSunDir + V)), 0.0);
    lit += vec3(0.65, 0.88, 1.0) * (pow(h, 42.0) * 0.40 + pow(h, 8.0) * 0.08) * (1.0 - land) * (1.0 - clouds) * dayTerm;

    float edge = 1.0 - NdotV;
    float rim = pow(edge, 2.8);
    lit += vec3(0.16, 0.58, 1.0) * rim * 0.78 * (0.22 + 0.78 * dayTerm);
    lit += vec3(0.55, 0.88, 1.0) * pow(edge, 7.0) * 0.55 * (0.30 + 0.70 * dayTerm);
    // Dusk: what is there turns warm just before the dark. Added as light, it lay over the night as a brown stain.
    float dusk = smoothstep(-0.10, 0.05, NdotL) * (1.0 - smoothstep(0.05, 0.30, NdotL));
    lit *= mix(vec3(1.0), vec3(1.55, 0.92, 0.66), dusk * 0.75);

    gl_FragColor = vec4(lit, 1.0);
  }
`;

export interface HomeEarth {
  readonly geometry: THREE.SphereGeometry;
  readonly material: THREE.ShaderMaterial;
}

let earth: HomeEarth | null = null;
let maps: readonly THREE.Texture[] = [];
let loading: Promise<void> | null = null;
let settled = false;

/** The globe's geometry (at the tuned radius) and its one material. */
export function homeEarth(): HomeEarth {
  const radius = TUNING.homeGlobeRadiusM.value;
  if (earth && earth.geometry.parameters.radius === radius) return earth;
  earth?.geometry.dispose();
  const material =
    earth?.material ??
    new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: maps[0] ?? null },
        uMask: { value: maps[1] ?? null },
        uReady: { value: maps.length ? 1 : 0 },
        uCloudShift: { value: CLOUD_START },
        uSunDir: { value: new THREE.Vector3(HOME_SUN_DIR.x, HOME_SUN_DIR.y, HOME_SUN_DIR.z).normalize() },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
    });
  material.name = 'quest-home-earth';
  earth = { geometry: new THREE.SphereGeometry(radius, 64, 40), material };
  return earth;
}

/** The material alone: a per-frame caller must not rebuild the geometry under a mesh that is showing it. */
function earthMaterial(): THREE.ShaderMaterial {
  return (earth ?? homeEarth()).material;
}

/** Turns the sun with the room, so a recentred player still sees the day side. */
export function setHomeEarthSun(roomYaw: number): void {
  const sun = earthMaterial().uniforms.uSunDir.value as THREE.Vector3;
  const c = Math.cos(roomYaw);
  const s = Math.sin(roomYaw);
  sun.set(HOME_SUN_DIR.x * c + HOME_SUN_DIR.z * s, HOME_SUN_DIR.y, HOME_SUN_DIR.z * c - HOME_SUN_DIR.x * s).normalize();
}

/** Moves the clouds to where they are `clockSec` after opening. */
export function setHomeEarthClock(clockSec: number): void {
  earthMaterial().uniforms.uCloudShift.value = (CLOUD_START + clockSec / CLOUD_TURN_SEC) % 1;
}

export function homeEarthSettled(): boolean {
  return settled;
}

export function homeEarthTextures(): readonly THREE.Texture[] {
  return maps;
}

async function loadMap(url: string, anisotropy: number, signal: AbortSignal, pending: THREE.Texture[]): Promise<THREE.Texture> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  // three.js ignores flipY for an ImageBitmap, so it is flipped as it is decoded.
  const blob = await res.blob();
  signal.throwIfAborted();
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  // createImageBitmap cannot be aborted. A late decode must not replace a later retry's maps.
  if (signal.aborted) {
    bitmap.close();
    throw signal.reason;
  }
  const texture = new THREE.Texture(bitmap);
  texture.addEventListener('dispose', () => bitmap.close());
  pending.push(texture);
  texture.flipY = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = Math.max(1, Math.min(4, anisotropy));
  texture.needsUpdate = true;
  return texture;
}

/** Loads both maps once. A failure leaves plain sea and may be tried again; it still counts as settled. */
export function loadHomeEarth(anisotropy = 4): Promise<void> {
  if (loading) return loading;
  const controller = new AbortController();
  const pending: THREE.Texture[] = [];
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Globe map timeout')), HOME_MAP_TIMEOUT_MS);
  });
  const pair = Promise.all([
    loadMap(colorUrl, anisotropy, controller.signal, pending),
    loadMap(maskUrl, anisotropy, controller.signal, pending),
  ]);
  loading = Promise.race([pair, timeout]).then(
    (loaded) => {
      const u = homeEarth().material.uniforms;
      maps = loaded;
      u.uColor.value = loaded[0];
      u.uMask.value = loaded[1];
      u.uReady.value = 1;
    },
    (err: unknown) => {
      controller.abort();
      for (const texture of pending) texture.dispose();
      console.warn('home: the globe maps did not load; showing plain sea', err);
      loading = null;
    },
  ).finally(() => {
    clearTimeout(timer);
    settled = true;
  });
  return loading;
}

/** The painted air just outside the globe's edge: a ring, brighter on the sun's side. */
export function paintAtmosphere(canvas: HTMLCanvasElement, edge: number): void {
  const g = canvas.getContext('2d')!;
  const c = canvas.width / 2;
  const ring = g.createRadialGradient(c, c, 0, c, c, c);
  ring.addColorStop(edge - 0.07, 'rgba(70, 170, 255, 0)');
  ring.addColorStop(edge, 'rgba(130, 205, 255, 0.95)');
  ring.addColorStop(edge + 0.04, 'rgba(60, 150, 255, 0.42)');
  ring.addColorStop(1, 'rgba(30, 90, 220, 0)');
  g.fillStyle = ring;
  g.fillRect(0, 0, canvas.width, canvas.height);
  const side = g.createLinearGradient(0, 0, canvas.width, canvas.height * 0.8);
  side.addColorStop(0, 'rgba(0, 0, 0, 1)');
  side.addColorStop(1, 'rgba(0, 0, 0, 0.3)');
  g.globalCompositeOperation = 'destination-in';
  g.fillStyle = side;
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.globalCompositeOperation = 'source-over';
}
