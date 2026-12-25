// G4: Meshy 3D germs, sugar crystals, and restored colonies for Quest VR (docs/vr-patches/NOTE-models.md §3).
// One shared WebGL shader program (`quest-entity-model`) renders all four instanced meshes:
//   - `quest-germ-near`  (up to 2 nearest germs inside 5 m / 6 m hysteresis, 4,000-tri full copy)
//   - `quest-germ-light` (remaining germs and the bodies of popped ones (germPop.ts), 900-tri light copy, 512 maps)
//   - `quest-sugar-light` (sugar crystal clusters, 600-tri light copy, 512 maps)
//   - `quest-colony-light` (restored colony flowers, 500-tri light copy, 512 maps)
// Keeps `EntityBatchRenderer.ts` and `propAssets.ts` untouched; hides `mutansInst`, `sucroseInst`,
// and `siteInst` only while active in the cab, and falls back cleanly if assets fail to load.

import * as THREE from 'three';
import vrGermUrl from '../assets/vr/vr_germ.mlp?url';
import vrGermTexUrl from '../assets/vr/vr_germ.webp?url';
import vrGermNormUrl from '../assets/vr/vr_germ_normal.webp?url';
import vrGermLightUrl from '../assets/vr/vr_germ_light.mlp?url';
import vrGermLightTexUrl from '../assets/vr/vr_germ_light.webp?url';
import vrGermLightNormUrl from '../assets/vr/vr_germ_light_normal.webp?url';
import vrSugarLightUrl from '../assets/vr/vr_sugar_light.mlp?url';
import vrSugarLightTexUrl from '../assets/vr/vr_sugar_light.webp?url';
import vrSugarLightNormUrl from '../assets/vr/vr_sugar_light_normal.webp?url';
import vrColonyLightUrl from '../assets/vr/vr_colony_light.mlp?url';
import vrColonyLightTexUrl from '../assets/vr/vr_colony_light.webp?url';
import vrColonyLightNormUrl from '../assets/vr/vr_colony_light_normal.webp?url';
import type { EntityBatchRenderer } from '../../engine/render/EntityBatchRenderer';
import type { WorldSession } from '../../engine/sim/WorldSession';
import { TUNING } from '../tuning';
import { helperWakeBurst } from './bursts';
import { CAB_NEAR_FADE_M } from './closeUp';
import { GERM_POP_CAP, germPopShape, GermPops, type GermPopShape } from './germPop';
import { decodeProp, type PropMesh } from './propAssets';

export const GERM_NEAR_CAP = 2;
export const GERM_LIGHT_CAP = 16;
export const SUGAR_CAP = 24;
export const COLONY_CAP = 16;
export const HELPER_WAKE_SEC = 0.9;
export const ENTITY_MODEL_PROGRAM_KEY = 'quest-entity-model';

const GERM_RADIUS_RAW = 0.55;

export interface VrEntityAssetPair {
  readonly mesh: PropMesh;
  readonly color: THREE.Texture | null;
  readonly normal: THREE.Texture | null;
}

export interface VrEntityModelSet {
  readonly germNear: VrEntityAssetPair;
  readonly germLight: VrEntityAssetPair;
  readonly sugarLight: VrEntityAssetPair;
  readonly colonyLight: VrEntityAssetPair;
}

let settled = false;
let loading: Promise<VrEntityModelSet | null> | null = null;
let loadedSet: VrEntityModelSet | null = null;
const allTextures: THREE.Texture[] = [];

function makeTexture(bmp: ImageBitmap, srgb: boolean, maxAnisotropy: number, listed: boolean): THREE.Texture {
  const t = new THREE.Texture(bmp);
  t.addEventListener('dispose', () => bmp.close());
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.flipY = false;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = Math.max(1, Math.min(4, maxAnisotropy));
  t.needsUpdate = true;
  if (listed) allTextures.push(t);
  return t;
}

/** Adds pictures fetched with `listed` off to the upload list, once it is known that they will be drawn. */
export function listEntityTextures(...textures: readonly (THREE.Texture | null)[]): void {
  for (const t of textures) if (t && !allTextures.includes(t)) allTextures.push(t);
}

export async function fetchImage(url: string, srgb: boolean, maxAnisotropy: number, listed = true): Promise<THREE.Texture | null> {
  if (typeof createImageBitmap !== 'function') return null;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const bmp = await createImageBitmap(await res.blob());
  return makeTexture(bmp, srgb, maxAnisotropy, listed);
}

export async function fetchMlp(url: string): Promise<PropMesh> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return decodeProp(await res.arrayBuffer());
}

/** Whether the G4 entity model loader has finished (succeeded or fell back). */
export function vrEntityModelsSettled(): boolean {
  return settled;
}

/** Loaded G4 entity models, or null before load or on fallback. */
export function vrEntityModelsNow(): VrEntityModelSet | null {
  return loadedSet;
}

/** All loaded G4 textures so prewarm uploads every one before play starts. */
export function vrEntityModelsTextures(): readonly THREE.Texture[] {
  return allTextures;
}

async function settleBatch<T extends readonly unknown[] | []>(
  jobs: T,
): Promise<{ -readonly [P in keyof T]: Awaited<T[P]> }> {
  await Promise.allSettled(jobs);
  return Promise.all(jobs);
}

/** Loads all four G4 dual-texture models once; never rejects (falls back cleanly on error). */
export function loadVrEntityModels(maxAnisotropy = 1): Promise<VrEntityModelSet | null> {
  if (loading) return loading;
  loading = (async () => {
    try {
      const [
        germMesh,
        germCol,
        germNor,
        germLMesh,
        germLCol,
        germLNor,
        sugarMesh,
        sugarCol,
        sugarNor,
        colMesh,
        colCol,
        colNor,
      ] = await settleBatch([
        fetchMlp(vrGermUrl),
        fetchImage(vrGermTexUrl, true, maxAnisotropy),
        fetchImage(vrGermNormUrl, false, maxAnisotropy),
        fetchMlp(vrGermLightUrl),
        fetchImage(vrGermLightTexUrl, true, maxAnisotropy),
        fetchImage(vrGermLightNormUrl, false, maxAnisotropy),
        fetchMlp(vrSugarLightUrl),
        fetchImage(vrSugarLightTexUrl, true, maxAnisotropy),
        fetchImage(vrSugarLightNormUrl, false, maxAnisotropy),
        fetchMlp(vrColonyLightUrl),
        fetchImage(vrColonyLightTexUrl, true, maxAnisotropy),
        fetchImage(vrColonyLightNormUrl, false, maxAnisotropy),
      ]);
      loadedSet = {
        germNear: { mesh: germMesh, color: germCol, normal: germNor },
        germLight: { mesh: germLMesh, color: germLCol, normal: germLNor },
        sugarLight: { mesh: sugarMesh, color: sugarCol, normal: sugarNor },
        colonyLight: { mesh: colMesh, color: colCol, normal: colNor },
      };
    } catch (err) {
      console.warn('G4 entity models did not load; keeping EntityBatchRenderer sprites', err);
      disposeVrEntityModels();
    } finally {
      settled = true;
    }
    return loadedSet;
  })();
  return loading;
}

/** Disposes every texture owned by the G4 singleton once (tests / shutdown). */
export function disposeVrEntityModels(): void {
  for (const t of allTextures) t.dispose();
  allTextures.length = 0;
  loadedSet = null;
}

/** Test-only reset of the G4 singleton loader. */
export function resetVrEntityModelsForTest(): void {
  disposeVrEntityModels();
  settled = false;
  loading = null;
}

// ---------------------------------------------------------------- pure G4 animation & LOD math

/** Calm one-germ-at-a-time blink index (returns -1 when none is blinking or under Reduce Motion). */
export function blinkingId(nowSec: number, count: number, everySec: number, durSec: number, reducedMotion = false): number {
  if (reducedMotion || count <= 0 || everySec <= 0 || durSec <= 0) return -1;
  const cycle = ((nowSec % everySec) + everySec) % everySec;
  if (cycle >= durSec) return -1;
  const turn = Math.floor(nowSec / everySec);
  return ((turn % count) + count) % count;
}

/**
 * Hysteresis LOD selection: at most `maxNear` germs closest to the eye enter inside `inM` and stay
 * until outside `outM`. Writes `1` (full) or `0` (light) into `outMask` with zero allocations.
 */
export function selectNearGerms(
  distM: ArrayLike<number>,
  prevNear: ArrayLike<number>,
  count: number,
  inM: number,
  outM: number,
  maxNear: number,
  outMask: Uint8Array,
): number {
  const n = Math.min(count, outMask.length);
  for (let i = 0; i < n; i++) outMask[i] = 0;
  if (maxNear <= 0 || n === 0) return 0;
  let picked = 0;
  for (let k = 0; k < maxNear; k++) {
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < n; i++) {
      if (outMask[i]) continue;
      const limit = prevNear[i] ? outM : inM;
      const d = distM[i];
      if (d <= limit && d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    outMask[bestIdx] = 1;
    picked++;
  }
  return picked;
}

export interface GermTrack {
  x: number;
  z: number;
  yawRad: number;
  rollRad: number;
  initialized: boolean;
}

export interface GermMotionOut {
  yawRad: number;
  rollRad: number;
  leanRad: number;
  squashY: number;
  stunMix: number;
}

function wrapAngle(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

/**
 * Computes wheel heading (axle toward player's side, yawed up to `germFaceYawDeg` toward the eye),
 * spin capped at `germMaxSpinRps`, and stunned squash/lean/icy state. Zero allocations.
 */
export function stepGermMotion(
  posX: number,
  posZ: number,
  vx: number,
  vz: number,
  stunRemaining: number,
  track: GermTrack,
  dt: number,
  eyeX: number,
  eyeZ: number,
  reducedMotion: boolean,
  out: GermMotionOut,
): GermMotionOut {
  const stunned = stunRemaining > 0;
  const maxFaceYaw = (TUNING.germFaceYawDeg.value * Math.PI) / 180;
  const maxTurnStep = ((TUNING.germHeadingRateDegS.value * Math.PI) / 180) * Math.max(0, dt);
  const toEyeYaw = Math.atan2(eyeX - posX, eyeZ - posZ);
  let targetYaw = toEyeYaw;
  if (Math.hypot(vx, vz) > 0.08) {
    // Clamp the face-toward-eye yaw relative to the broadside travel direction.
    const moveYaw = Math.atan2(vx, vz);
    const broadA = wrapAngle(moveYaw + Math.PI * 0.5);
    const broadB = wrapAngle(moveYaw - Math.PI * 0.5);
    const chosen = Math.abs(wrapAngle(toEyeYaw - broadA)) <= Math.abs(wrapAngle(toEyeYaw - broadB)) ? broadA : broadB;
    const diff = wrapAngle(toEyeYaw - chosen);
    targetYaw = chosen + Math.max(-maxFaceYaw, Math.min(maxFaceYaw, diff));
  }

  if (!track.initialized) {
    track.x = posX;
    track.z = posZ;
    track.yawRad = targetYaw;
    track.rollRad = 0;
    track.initialized = true;
  } else {
    const travel = Math.hypot(posX - track.x, posZ - track.z);
    if (!reducedMotion && !stunned && travel < 2.0 && dt > 0) {
      const dYaw = wrapAngle(targetYaw - track.yawRad);
      track.yawRad += Math.abs(dYaw) <= maxTurnStep ? dYaw : Math.sign(dYaw) * maxTurnStep;
      const wheelR = GERM_RADIUS_RAW * TUNING.germModelScale.value;
      const rawSpin = travel / Math.max(0.05, wheelR);
      const capSpin = TUNING.germMaxSpinRps.value * Math.PI * 2 * dt;
      const dir = vx >= 0 ? -1 : 1;
      track.rollRad += dir * Math.min(rawSpin, capSpin);
    } else if (travel >= 2.0) {
      // Snap heading on teleport (e.g. respawn or placeGerm) so visuals match immediately.
      track.yawRad = targetYaw;
    } else {
      const dYaw = wrapAngle(targetYaw - track.yawRad);
      track.yawRad += Math.abs(dYaw) <= maxTurnStep ? dYaw : Math.sign(dYaw) * maxTurnStep;
    }
    track.x = posX;
    track.z = posZ;
  }

  out.yawRad = track.yawRad;
  out.rollRad = track.rollRad;
  out.leanRad = stunned && !reducedMotion ? (TUNING.germStunLeanDeg.value * Math.PI) / 180 : 0;
  out.squashY = stunned ? TUNING.germStunSquash.value : 1.0;
  out.stunMix = stunned ? 1.0 : 0.0;
  return out;
}

/** 0.9 s vertical wake stretch for a freshly restored beneficial colony helper (1.0 when calm/done). */
export function helperWakeScale(ageSec: number, reducedMotion: boolean): number {
  if (reducedMotion || ageSec < 0 || ageSec >= HELPER_WAKE_SEC) return 1.0;
  const t = ageSec / HELPER_WAKE_SEC;
  return 1.0 + 0.35 * Math.sin(Math.PI * t) * (1.0 - t);
}

/** How far (units) a thing has sunk into the street when nothing of it is left. */
export const NEAR_SINK = 0.24;

/** How far a crystal reaches from its middle, and a colony at full size (units): each starts to go as its near side comes to `CAB_NEAR_FADE_M.full`. */
const SUGAR_REACH = 0.56;
const COLONY_REACH = 1.05;

/**
 * How much is left of a thing on the street as the cab comes up to it: all of it when its middle is `wholeM`
 * metres from the eye, nothing at `goneM`. It shrinks and sinks into the street, so it never reaches into the
 * cab, and it stays solid all the way (thinned out, it showed as a pattern of dots).
 */
export function nearLeft(distM: number, goneM: number, wholeM: number): number {
  const t = Math.max(0, Math.min(1, (distM - goneM) / Math.max(0.01, wholeM - goneM)));
  const s = t * t * (3 - 2 * t);
  // Most of it goes at first, so little is left by the time it is under the brush.
  return s * s;
}
/** Its width meanwhile, as a share: it ducks more than it narrows. */
export const nearWidth = (left: number): number => 0.4 + 0.6 * left;

// ---------------------------------------------------------------- single-program shader

const ENTITY_VERT = /* glsl */ `
  attribute vec4 aExtra;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vUv;
  varying vec3 vTint;
  varying vec4 vExtra;
  void main() {
    vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vWorld = p.xyz;
    vNormal = normalize(mat3(modelMatrix) * (mat3(instanceMatrix) * normal));
    vUv = uv;
    vTint = instanceColor;
    vExtra = aExtra;
    gl_Position = projectionMatrix * viewMatrix * p;
  }
`;

const ENTITY_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uColour;
  uniform sampler2D uNormal;
  uniform vec3 uSunColor;
  uniform float uRimStrength;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vUv;
  varying vec3 vTint;
  varying vec4 vExtra;       // x = blink, y = stunMix, z = rimScale, w = how thin a popping germ's jelly is

  vec3 detailedNormal(vec3 n) {
    vec3 d = texture2D(uNormal, vUv).xyz * 2.0 - 1.0;
    vec3 px = dFdx(vWorld);
    vec3 py = dFdy(vWorld);
    vec2 tx = dFdx(vUv);
    vec2 ty = dFdy(vUv);
    vec3 a = cross(py, n);
    vec3 b = cross(n, px);
    vec3 across = a * tx.x + b * ty.x;
    vec3 up = -(a * tx.y + b * ty.y);
    float size = max(dot(across, across), dot(up, up));
    if (size <= 1e-8) return n;
    float k = inversesqrt(size) * 0.72;
    return normalize(across * (d.x * k) + up * (d.y * k) + n * max(d.z, 0.05));
  }

  void main() {
    vec3 flatN = normalize(vNormal);
    vec3 N = detailedNormal(flatN);
    vec3 V = normalize(cameraPosition - vWorld);
    float nv = max(dot(N, V), 0.001);

    vec3 albedo = texture2D(uColour, vUv).rgb * vTint;
    // Calm blink subtly dims the front face without flashing.
    albedo *= 1.0 - vExtra.x * 0.22 * max(dot(flatN, V), 0.0);
    // Stunned icy cyan tint.
    albedo = mix(albedo, vec3(0.55, 0.88, 1.0), vExtra.y * 0.55);

    vec3 keyDir = normalize(vec3(0.32, 0.80, 0.52));
    vec3 backDir = normalize(vec3(-0.55, 0.42, -0.72));
    float nl = max(dot(N, keyDir), 0.0);
    float bl = max(dot(N, backDir), 0.0);
    vec3 H = normalize(keyDir + V);
    float spec = pow(max(dot(N, H), 0.0), 36.0) * 0.35;
    float rim = pow(1.0 - nv, 2.6) * uRimStrength * vExtra.z;

    vec3 lit = albedo * (0.34 + 0.72 * nl * uSunColor + 0.22 * bl * vec3(0.35, 0.82, 0.96));
    lit += uSunColor * spec + mix(vec3(0.45, 0.90, 1.0), uSunColor, 0.3) * rim;
    // Stretched thin, jelly glows with the light behind it, in its own colour.
    lit += albedo * vExtra.w * 0.4;
    gl_FragColor = vec4(min(lit, vec3(1.0)), 1.0);
    #include <colorspace_fragment>
  }
`;

function buildGeometryFromProp(mesh: PropMesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(mesh.positions.slice(), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(mesh.normals.slice(), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(mesh.uvs ? mesh.uvs.slice() : new Float32Array(mesh.vertexCount * 2), 2));
  g.setIndex(new THREE.BufferAttribute(mesh.indices.slice(), 1));
  g.computeBoundingSphere();
  return g;
}

export function makeEntityMaterial(pair: VrEntityAssetPair, sunUniform: THREE.IUniform<THREE.Color>, rimUniform: THREE.IUniform<number>): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    name: ENTITY_MODEL_PROGRAM_KEY,
    vertexShader: ENTITY_VERT,
    fragmentShader: ENTITY_FRAG,
    transparent: false,
    depthWrite: true,
    uniforms: {
      uColour: { value: pair.color },
      uNormal: { value: pair.normal },
      uSunColor: sunUniform,
      uRimStrength: rimUniform,
    },
  });
  m.customProgramCacheKey = () => ENTITY_MODEL_PROGRAM_KEY;
  return m;
}

export function makeInst(
  name: string,
  pair: VrEntityAssetPair,
  cap: number,
  mat: THREE.ShaderMaterial,
): { mesh: THREE.InstancedMesh; extra: THREE.InstancedBufferAttribute } {
  const g = buildGeometryFromProp(pair.mesh);
  const extraArr = new Float32Array(cap * 4);
  const extra = new THREE.InstancedBufferAttribute(extraArr, 4);
  extra.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aExtra', extra);
  const mesh = new THREE.InstancedMesh(g, mat, cap);
  mesh.name = name;
  mesh.count = 0;
  mesh.frustumCulled = false;
  // Enable USE_INSTANCING_COLOR identically on all 4 meshes -> exactly 1 WebGL program.
  const white = new THREE.Color(1, 1, 1);
  for (let i = 0; i < cap; i++) mesh.setColorAt(i, white);
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return { mesh, extra };
}

interface EntityVisibilityInternals {
  mutansInst: THREE.InstancedMesh;
  /** The flat game's ring that spreads under a germ. */
  mutansAuraInst: THREE.InstancedMesh;
  sucroseInst: THREE.InstancedMesh;
  siteInst: THREE.InstancedMesh;
}

export interface EntityModelFrame {
  readonly session: WorldSession;
  readonly eye: { readonly x: number; readonly z: number };
  readonly metresPerUnit: number;
  readonly nowSec: number;
  readonly dt: number;
  readonly inCab: boolean;
  readonly reducedMotion: boolean;
  readonly terrainY: (x: number, z: number) => number;
  readonly entities: EntityBatchRenderer;
}

/** Owns the 4 G4 instanced meshes sharing one single WebGL program (`quest-entity-model`). */
export class QuestEntityModels {
  readonly group = new THREE.Group();
  readonly germNearMesh: THREE.InstancedMesh;
  readonly germLightMesh: THREE.InstancedMesh;
  readonly sugarMesh: THREE.InstancedMesh;
  readonly colonyMesh: THREE.InstancedMesh;

  private readonly germNearExtra: THREE.InstancedBufferAttribute;
  private readonly germLightExtra: THREE.InstancedBufferAttribute;
  private readonly sugarExtra: THREE.InstancedBufferAttribute;
  private readonly colonyExtra: THREE.InstancedBufferAttribute;
  private readonly materials: THREE.ShaderMaterial[];
  private readonly sunUniform: THREE.IUniform<THREE.Color>;
  private readonly rimUniform: THREE.IUniform<number>;
  /** Germs popped just now, whose bodies burst before they are gone. */
  readonly pops = new GermPops();

  // Pooled state (zero per-frame allocations).
  private readonly tracks: GermTrack[] = Array.from({ length: GERM_LIGHT_CAP }, () => ({ x: 0, z: 0, yawRad: 0, rollRad: 0, initialized: false }));
  private readonly trackIds = new Int32Array(GERM_LIGHT_CAP).fill(-1);
  private readonly distM = new Float32Array(GERM_LIGHT_CAP);
  private readonly prevNear = new Uint8Array(GERM_LIGHT_CAP);
  private readonly nextNear = new Uint8Array(GERM_LIGHT_CAP);
  private readonly wakeStartSec = new Float64Array(COLONY_CAP).fill(-100);
  private readonly motionOut: GermMotionOut = { yawRad: 0, rollRad: 0, leanRad: 0, squashY: 1, stunMix: 0 };
  private readonly popShape: GermPopShape = { wide: 1, high: 1, deep: 1, thin: 0 };
  /** The last drawn frame's eye, scale and Reduce Motion, for a germ popped between two frames. */
  private readonly last = { x: 0, z: 0, metresPerUnit: 1, still: false };

  private readonly mTrans = new THREE.Matrix4();
  private readonly mYaw = new THREE.Matrix4();
  private readonly mLean = new THREE.Matrix4();
  private readonly mSquash = new THREE.Matrix4();
  private readonly mRoll = new THREE.Matrix4();
  private readonly mScale = new THREE.Matrix4();
  private readonly mOut = new THREE.Matrix4();
  private readonly tmpColor = new THREE.Color();
  private readonly sugarBase = new THREE.Color(0xffffff);
  private readonly colonyBase = new THREE.Color(0xffffff);
  private active = false;
  private disposed = false;

  // Test-only visibility overrides mirroring hideLayer('siteInst' | 'sucroseInst').
  hideColonyOverride = false;
  hideSugarOverride = false;

  constructor(set: VrEntityModelSet, sunHex = 0xfff1d6, sugarHex = 0xd8b4fe) {
    this.group.name = 'quest-entity-models';
    this.sunUniform = { value: new THREE.Color(sunHex) };
    this.rimUniform = { value: TUNING.germRimStrength.value };
    this.sugarBase.setHex(sugarHex).lerp(new THREE.Color(0xffffff), 0.55);

    const mNear = makeEntityMaterial(set.germNear, this.sunUniform, this.rimUniform);
    const mLight = makeEntityMaterial(set.germLight, this.sunUniform, this.rimUniform);
    const mSugar = makeEntityMaterial(set.sugarLight, this.sunUniform, this.rimUniform);
    const mCol = makeEntityMaterial(set.colonyLight, this.sunUniform, this.rimUniform);
    this.materials = [mNear, mLight, mSugar, mCol];

    const gn = makeInst('quest-germ-near', set.germNear, GERM_NEAR_CAP, mNear);
    // The light germs, and the bodies of those that are popping.
    const gl = makeInst('quest-germ-light', set.germLight, GERM_LIGHT_CAP + GERM_POP_CAP, mLight);
    const sg = makeInst('quest-sugar-light', set.sugarLight, SUGAR_CAP, mSugar);
    const co = makeInst('quest-colony-light', set.colonyLight, COLONY_CAP, mCol);

    this.germNearMesh = gn.mesh;
    this.germNearExtra = gn.extra;
    this.germLightMesh = gl.mesh;
    this.germLightExtra = gl.extra;
    this.sugarMesh = sg.mesh;
    this.sugarExtra = sg.extra;
    this.colonyMesh = co.mesh;
    this.colonyExtra = co.extra;

    this.group.add(this.germNearMesh, this.germLightMesh, this.sugarMesh, this.colonyMesh);
  }

  get isActive(): boolean {
    return this.active;
  }

  /** Starts the 0.9 s helper wake stretch and emits a bubble ring from the existing particle pool. */
  onSiteRestored(siteIdx: number, x: number, y: number, z: number, nowSec: number, entities: EntityBatchRenderer, reducedMotion: boolean): void {
    if (siteIdx >= 0 && siteIdx < COLONY_CAP) {
      this.wakeStartSec[siteIdx] = nowSec;
    }
    if (!reducedMotion) helperWakeBurst(entities, x, y, z);
  }

  /**
   * A germ was popped at (x, z). True if its body stays to burst and throws its own drops then; false if there
   * is no body to show (it was never drawn, it is under the cab, or four nearer ones are popping), or under
   * Reduce Motion, where the body only shrinks away: the event throws the drops as it always has.
   */
  popGerm(x: number, z: number): boolean {
    if (!this.active) return false;
    let track = -1;
    // Its place now is a step or so on from where it was last drawn (units).
    let nearest = 1;
    for (let i = 0; i < GERM_LIGHT_CAP; i++) {
      if (this.trackIds[i] === -1) continue;
      const d = Math.hypot(this.tracks[i].x - x, this.tracks[i].z - z);
      if (d < nearest) {
        nearest = d;
        track = i;
      }
    }
    if (track < 0) return false;
    const away = Math.hypot(x - this.last.x, z - this.last.z);
    const distM = away * this.last.metresPerUnit;
    if (distM <= TUNING.germNearFadeGoneM.value) return false;
    const taken = this.pops.take(x, z, this.tracks[track].yawRad, this.tracks[track].rollRad, distM, (x - this.last.x) / away, (z - this.last.z) / away);
    return taken && !this.last.still;
  }

  update(f: EntityModelFrame): void {
    if (this.disposed) return;
    const fx = f.entities as unknown as EntityVisibilityInternals;
    if (!f.inCab) {
      if (this.active) {
        this.active = false;
        this.pops.clear();
        this.group.visible = false;
        fx.mutansInst.visible = true;
        fx.mutansAuraInst.visible = true;
        fx.sucroseInst.visible = true;
        fx.siteInst.visible = true;
      }
      return;
    }

    this.active = true;
    this.group.visible = true;
    // Hide EntityBatchRenderer's fallback sprites without editing EntityBatchRenderer.ts.
    fx.mutansInst.visible = false;
    // From the seat the ring was a pale band as broad as a lane, white where it crossed clean enamel.
    fx.mutansAuraInst.visible = false;
    fx.sucroseInst.visible = false;
    fx.siteInst.visible = false;

    this.rimUniform.value = TUNING.germRimStrength.value;
    this.last.x = f.eye.x;
    this.last.z = f.eye.z;
    this.last.metresPerUnit = f.metresPerUnit;
    this.last.still = f.reducedMotion;
    const germGone = TUNING.germNearFadeGoneM.value;
    const germWhole = TUNING.germNearFadeWholeM.value;

    const mutans = f.session.mutans;
    const mCount = Math.min(mutans.length, GERM_LIGHT_CAP);
    for (let i = 0; i < mCount; i++) {
      const m = mutans[i];
      if (this.trackIds[i] !== m.id) {
        // A germ ahead of this one was removed and the list closed up: this germ takes its own
        // near/light flag and its own motion with it (from its old slot further on, which this loop has not
        // reached yet), so inside the detail band it never swaps model on another germ's flag, and it rolls
        // and turns on where it was. A new germ starts light and upright.
        let ownFlag = 0;
        let moved = false;
        for (let j = i + 1; j < GERM_LIGHT_CAP; j++) {
          if (this.trackIds[j] === m.id) {
            ownFlag = this.prevNear[j];
            const own = this.tracks[j];
            this.tracks[j] = this.tracks[i];
            this.tracks[i] = own;
            moved = true;
            break;
          }
        }
        this.prevNear[i] = ownFlag;
        this.trackIds[i] = m.id;
        if (!moved) this.tracks[i].initialized = false;
      }
      this.distM[i] = Math.hypot(m.pos.x - f.eye.x, m.pos.z - f.eye.z) * f.metresPerUnit;
    }
    // Slots past the last germ keep no id and no flag for a later germ to pick up.
    for (let i = mCount; i < GERM_LIGHT_CAP; i++) {
      this.trackIds[i] = -1;
      this.prevNear[i] = 0;
    }
    selectNearGerms(
      this.distM,
      this.prevNear,
      mCount,
      TUNING.germDetailInM.value,
      TUNING.germDetailOutM.value,
      GERM_NEAR_CAP,
      this.nextNear,
    );
    const blinkIdx = blinkingId(f.nowSec, mCount, TUNING.germBlinkEverySec.value, TUNING.germBlinkDurSec.value, f.reducedMotion);
    const scale = TUNING.germModelScale.value;

    let nearCount = 0;
    let lightCount = 0;
    const nearArr = this.germNearExtra.array as Float32Array;
    const lightArr = this.germLightExtra.array as Float32Array;

    for (let i = 0; i < mCount; i++) {
      this.prevNear[i] = this.nextNear[i];
      const m = mutans[i];
      const mo = stepGermMotion(
        m.pos.x,
        m.pos.z,
        m.vel.x,
        m.vel.z,
        m.stunRemaining,
        this.tracks[i],
        f.dt,
        f.eye.x,
        f.eye.z,
        f.reducedMotion,
        this.motionOut,
      );
      const left = nearLeft(this.distM[i], germGone, germWhole);
      if (left <= 0) continue;
      const wide = scale * nearWidth(left);
      const high = scale * mo.squashY * left;
      const y = f.terrainY(m.pos.x, m.pos.z) - (1 - left) * NEAR_SINK;
      // Squash BEFORE roll so stunned wheels never wobble as they sit.
      this.mTrans.makeTranslation(m.pos.x, y + GERM_RADIUS_RAW * high, m.pos.z);
      this.mYaw.makeRotationY(mo.yawRad);
      this.mLean.makeRotationZ(mo.leanRad);
      this.mSquash.makeScale(wide, high, wide);
      this.mRoll.makeRotationZ(mo.rollRad);
      this.mOut.copy(this.mTrans).multiply(this.mYaw).multiply(this.mLean).multiply(this.mSquash).multiply(this.mRoll);

      const blink = i === blinkIdx ? 1 : 0;
      if (this.nextNear[i] && nearCount < GERM_NEAR_CAP) {
        const k = nearCount * 4;
        nearArr[k] = blink;
        nearArr[k + 1] = mo.stunMix;
        nearArr[k + 2] = 1.0;
        nearArr[k + 3] = 0;
        this.germNearMesh.setMatrixAt(nearCount, this.mOut);
        this.germNearMesh.setColorAt(nearCount, this.tmpColor.setRGB(1, 1, 1));
        nearCount++;
      } else if (lightCount < GERM_LIGHT_CAP) {
        const k = lightCount * 4;
        lightArr[k] = blink;
        lightArr[k + 1] = mo.stunMix;
        lightArr[k + 2] = 1.0;
        lightArr[k + 3] = 0;
        this.germLightMesh.setMatrixAt(lightCount, this.mOut);
        this.germLightMesh.setColorAt(lightCount, this.tmpColor.setRGB(1, 1, 1));
        lightCount++;
      }
    }
    // The bodies of germs popped just now.
    for (let i = 0; i < GERM_POP_CAP; i++) {
      const b = this.pops.bodies[i];
      if (!b.live) continue;
      const shape = germPopShape(b.age, f.reducedMotion, this.popShape);
      const left = nearLeft(Math.hypot(b.x - f.eye.x, b.z - f.eye.z) * f.metresPerUnit, germGone, germWhole);
      const high = scale * shape.high * left;
      if (high <= 0) continue;
      const wide = scale * nearWidth(left);
      this.mTrans.makeTranslation(b.x, f.terrainY(b.x, b.z) - (1 - left) * NEAR_SINK + GERM_RADIUS_RAW * high, b.z);
      this.mYaw.makeRotationY(b.yaw);
      this.mSquash.makeScale(wide * shape.wide, high, wide * shape.deep);
      this.mRoll.makeRotationZ(b.roll);
      this.mOut.copy(this.mTrans).multiply(this.mYaw).multiply(this.mSquash).multiply(this.mRoll);
      const k = lightCount * 4;
      lightArr[k] = 0;
      lightArr[k + 1] = 0;
      // Flat, it is all edge and turned up to the light: without less of both it went nearly white.
      const low = Math.min(1, shape.high);
      lightArr[k + 2] = low + shape.thin;
      lightArr[k + 3] = shape.thin;
      this.germLightMesh.setMatrixAt(lightCount, this.mOut);
      this.germLightMesh.setColorAt(lightCount, this.tmpColor.setScalar(0.72 + 0.28 * low));
      lightCount++;
    }
    this.germNearMesh.count = nearCount;
    if (nearCount > 0) {
      this.germNearMesh.instanceMatrix.needsUpdate = true;
      if (this.germNearMesh.instanceColor) this.germNearMesh.instanceColor.needsUpdate = true;
      this.germNearExtra.needsUpdate = true;
    }

    this.germLightMesh.count = lightCount;
    if (lightCount > 0) {
      this.germLightMesh.instanceMatrix.needsUpdate = true;
      if (this.germLightMesh.instanceColor) this.germLightMesh.instanceColor.needsUpdate = true;
      this.germLightExtra.needsUpdate = true;
    }

    // Sugar crystal clusters.
    const sugars = f.session.sucroseCrystals;
    let sCount = 0;
    const sArr = this.sugarExtra.array as Float32Array;
    if (!this.hideSugarOverride) {
      for (let i = 0; i < sugars.length && sCount < SUGAR_CAP; i++) {
        const s = sugars[i];
        if (!s.intact) continue;
        const left = nearLeft(Math.hypot(s.pos.x - f.eye.x, s.pos.z - f.eye.z) * f.metresPerUnit, CAB_NEAR_FADE_M.hidden, CAB_NEAR_FADE_M.full + SUGAR_REACH * f.metresPerUnit);
        if (left <= 0) continue;
        const y = f.terrainY(s.pos.x, s.pos.z) - (1 - left) * NEAR_SINK;
        const bob = f.reducedMotion ? 0 : Math.sin(f.nowSec * 2.0 + i * 1.1) * 0.04;
        const wide = 0.72 * nearWidth(left);
        this.mTrans.makeTranslation(s.pos.x, y + bob, s.pos.z);
        this.mYaw.makeRotationY(i * 1.37);
        this.mScale.makeScale(wide, 0.72 * left, wide);
        this.mOut.copy(this.mTrans).multiply(this.mYaw).multiply(this.mScale);
        const k = sCount * 4;
        sArr[k] = 0;
        sArr[k + 1] = 0;
        sArr[k + 2] = 0.8;
        sArr[k + 3] = 0;
        this.sugarMesh.setMatrixAt(sCount, this.mOut);
        this.sugarMesh.setColorAt(sCount, this.sugarBase);
        sCount++;
      }
    }
    this.sugarMesh.visible = !this.hideSugarOverride;
    this.sugarMesh.count = sCount;
    if (sCount > 0) {
      this.sugarMesh.instanceMatrix.needsUpdate = true;
      if (this.sugarMesh.instanceColor) this.sugarMesh.instanceColor.needsUpdate = true;
      this.sugarExtra.needsUpdate = true;
    }

    // Beneficial colonies (helpers): wake stretch on site:restored.
    const sites = f.session.sites;
    let cCount = 0;
    const cArr = this.colonyExtra.array as Float32Array;
    if (!this.hideColonyOverride) {
      for (let i = 0; i < sites.length && cCount < COLONY_CAP; i++) {
        const st = sites[i];
        const baseS = st.restored ? 0.68 : 0.44;
        const left = nearLeft(Math.hypot(st.pos.x - f.eye.x, st.pos.z - f.eye.z) * f.metresPerUnit, CAB_NEAR_FADE_M.hidden, CAB_NEAR_FADE_M.full + COLONY_REACH * baseS * f.metresPerUnit);
        if (left <= 0) continue;
        const y = f.terrainY(st.pos.x, st.pos.z) - (1 - left) * NEAR_SINK;
        const stretch = st.restored ? helperWakeScale(f.nowSec - this.wakeStartSec[i], f.reducedMotion) : 1.0;
        this.mTrans.makeTranslation(st.pos.x, y, st.pos.z);
        this.mYaw.makeRotationY(i * 0.91);
        const wide = baseS * nearWidth(left);
        this.mScale.makeScale(wide, baseS * stretch * left, wide);
        this.mOut.copy(this.mTrans).multiply(this.mYaw).multiply(this.mScale);
        const k = cCount * 4;
        cArr[k] = 0;
        cArr[k + 1] = 0;
        cArr[k + 2] = st.restored ? 1.1 : 0.35;
        cArr[k + 3] = 0;
        this.colonyMesh.setMatrixAt(cCount, this.mOut);
        this.colonyMesh.setColorAt(
          cCount,
          st.restored ? this.colonyBase.setRGB(1, 1, 1) : this.colonyBase.setRGB(0.55, 0.62, 0.66),
        );
        cCount++;
      }
    }
    this.colonyMesh.visible = !this.hideColonyOverride;
    this.colonyMesh.count = cCount;
    if (cCount > 0) {
      this.colonyMesh.instanceMatrix.needsUpdate = true;
      if (this.colonyMesh.instanceColor) this.colonyMesh.instanceColor.needsUpdate = true;
      this.colonyExtra.needsUpdate = true;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.group.parent?.remove(this.group);
    for (const mesh of [this.germNearMesh, this.germLightMesh, this.sugarMesh, this.colonyMesh]) {
      mesh.dispose();
      mesh.geometry.dispose();
    }
    for (const mat of this.materials) mat.dispose();
  }
}
