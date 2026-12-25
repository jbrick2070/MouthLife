// D4: Dedicated loader for VR-exclusive Meshy 7.5 cockpit control models (`src/quest/assets/vr/`),
// built per docs/vr-patches/NOTE-models.md. Keeps `src/quest/assets/props/` and `propAssets.ts`
// untouched for the flat game and Apple app. Loaded before prewarm so 0 shaders compile and
// 0 textures upload mid-play; falls back cleanly to procedural geometry in Node/vitest or on error.

import * as THREE from 'three';
import vrCabGloveUrl from '../assets/vr/vr_cab_glove.mlp?url';
import vrCabGloveTexUrl from '../assets/vr/vr_cab_glove.webp?url';
import vrCabStickUrl from '../assets/vr/vr_cab_stick.mlp?url';
import vrCabStickTexUrl from '../assets/vr/vr_cab_stick.webp?url';
import vrCabLeverUrl from '../assets/vr/vr_cab_lever.mlp?url';
import vrCabLeverTexUrl from '../assets/vr/vr_cab_lever.webp?url';
import vrCabBoomUrl from '../assets/vr/vr_cab_boom.mlp?url';
import vrCabBoomTexUrl from '../assets/vr/vr_cab_boom.webp?url';
import vrCabBrushHeadUrl from '../assets/vr/vr_cab_brush_head.mlp?url';
import vrCabBrushHeadTexUrl from '../assets/vr/vr_cab_brush_head.webp?url';
import { KeptLoad } from '../stage/inTime';
import { decodeProp, type PropMesh } from '../stage/propAssets';

export interface VrCabModelSet {
  readonly glove: PropMesh;
  readonly stick: PropMesh;
  readonly lever: PropMesh;
  readonly boom?: PropMesh | null;
  readonly gloveTexture: THREE.Texture | null;
  readonly stickTexture: THREE.Texture | null;
  readonly leverTexture: THREE.Texture | null;
  readonly boomTexture?: THREE.Texture | null;
  /** The toothbrush head at the end of the boom (brushHead.ts). */
  readonly brushHead?: PropMesh | null;
  readonly brushHeadTexture?: THREE.Texture | null;
}

/**
 * Builds a Three.js BufferGeometry from a decoded `PropMesh`, scaled and shifted into cab metres.
 * `mirrorX` cleanly mirrors a right-hand glove into a left-hand glove by negating X positions and
 * normals and flipping triangle winding so `FrontSide` culling stays intact (no negative scale).
 */
export function buildPropGeometry(
  mesh: PropMesh,
  opts: {
    readonly scaleX: number;
    readonly scaleY: number;
    readonly scaleZ: number;
    readonly offsetX?: number;
    readonly offsetY?: number;
    readonly offsetZ?: number;
    readonly mirrorX?: boolean;
  },
): THREE.BufferGeometry {
  const n = mesh.vertexCount;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const sx = opts.mirrorX ? -opts.scaleX : opts.scaleX;
  const sy = opts.scaleY;
  const sz = opts.scaleZ;
  const ox = opts.offsetX ?? 0;
  const oy = opts.offsetY ?? 0;
  const oz = opts.offsetZ ?? 0;

  // Normal matrix scales by inverse axis scale (sign follows mirrorX).
  const nxScale = 1 / sx;
  const nyScale = 1 / sy;
  const nzScale = 1 / sz;

  for (let i = 0; i < n; i++) {
    const k = i * 3;
    pos[k] = mesh.positions[k] * sx + ox;
    pos[k + 1] = mesh.positions[k + 1] * sy + oy;
    pos[k + 2] = mesh.positions[k + 2] * sz + oz;

    const nx = mesh.normals[k] * nxScale;
    const ny = mesh.normals[k + 1] * nyScale;
    const nz = mesh.normals[k + 2] * nzScale;
    const len = Math.hypot(nx, ny, nz) || 1;
    nor[k] = nx / len;
    nor[k + 1] = ny / len;
    nor[k + 2] = nz / len;

    // White vertex colour multiplies cleanly with the baked WebP texture on shared CabPaint matcaps.
    col[k] = 1;
    col[k + 1] = 1;
    col[k + 2] = 1;
  }

  const idx = new Uint16Array(mesh.indices.length);
  if (opts.mirrorX) {
    for (let i = 0; i < mesh.indices.length; i += 3) {
      idx[i] = mesh.indices[i];
      idx[i + 1] = mesh.indices[i + 2];
      idx[i + 2] = mesh.indices[i + 1];
    }
  } else {
    idx.set(mesh.indices);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (mesh.uvs) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(mesh.uvs), 2));
  }
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

/**
 * Builds the Meshy 7.5 cockpit brush boom geometry (`vr_cab_boom`) in `CabShell.boom`'s local space:
 * local +Y runs from -0.5 (navy housing at BOOM_PIVOT) to +0.5 (sculpted brush head at collar),
 * local +Z maps to cab +Y (up) under `setFromUnitVectors(+Y, forward)`, preserving right-handed
 * FrontSide winding (`(-mx, mz, my)` has determinant +1).
 */
export function buildMeshyBoomGeometry(mesh: PropMesh): THREE.BufferGeometry {
  const n = mesh.vertexCount;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const sx = 0.42;
  const sy = 1.0;
  const sz = 0.42;
  const yCentre = 0.13;
  const invSx = 1 / sx;
  const invSy = 1 / sy;
  const invSz = 1 / sz;

  for (let i = 0; i < n; i++) {
    const k = i * 3;
    const mx = mesh.positions[k];
    const my = mesh.positions[k + 1];
    const mz = mesh.positions[k + 2];
    pos[k] = -mx * sx;
    pos[k + 1] = mz * sy;
    pos[k + 2] = (my - yCentre) * sz;

    const nx = -mesh.normals[k] * invSx;
    const ny = mesh.normals[k + 2] * invSy;
    const nz = mesh.normals[k + 1] * invSz;
    const len = Math.hypot(nx, ny, nz) || 1;
    nor[k] = nx / len;
    nor[k + 1] = ny / len;
    nor[k + 2] = nz / len;

    col[k] = 1;
    col[k + 1] = 1;
    col[k + 2] = 1;
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (mesh.uvs) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(mesh.uvs), 2));
  }
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(mesh.indices), 1));
  g.computeBoundingSphere();
  return g;
}

export async function fetchTexture(url: string, anisotropy: number): Promise<THREE.Texture | null> {
  if (typeof fetch !== 'function' || typeof createImageBitmap !== 'function') return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const bitmap = await createImageBitmap(blob, {
      imageOrientation: 'none',
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    });
    const tex = new THREE.Texture(bitmap);
    tex.addEventListener('dispose', () => bitmap.close());
    tex.colorSpace = THREE.SRGBColorSpace;
    // glTF UVs run v down from the top row of the image.
    tex.flipY = false;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(8, Math.max(1, anisotropy));
    tex.needsUpdate = true;
    return tex;
  } catch {
    return null;
  }
}

export async function fetchMlp(url: string, name: string): Promise<PropMesh | null> {
  if (typeof fetch !== 'function') return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return decodeProp(buf, name);
  } catch {
    return null;
  }
}

type Hands = Pick<VrCabModelSet, 'glove' | 'stick' | 'lever' | 'gloveTexture' | 'stickTexture' | 'leverTexture'>;
interface Part {
  readonly mesh: PropMesh;
  readonly texture: THREE.Texture | null;
}

const VR_CAB_LOAD_TIMEOUT_MS = 5000;

// Each comes, and is asked for again, by itself: the cab does without its boom model or brush head.
const hands = new KeptLoad<Hands>('[quest] the cab models are late; drawing the built-in cab for now');
const boom = new KeptLoad<Part>('[quest] the boom model is late; the plain one for now');
const head = new KeptLoad<Part>('[quest] the brush head is late; the boom keeps its plain one for now');
let set: VrCabModelSet | null = null;

/** The models that are there, or null without the gloves, stick and lever. The same object until one more comes. */
export function vrCabModelsNow(): VrCabModelSet | null {
  const got = hands.value;
  if (!got) return null;
  if (!set || set.boom !== (boom.value?.mesh ?? null) || set.brushHead !== (head.value?.mesh ?? null)) {
    set = {
      ...got,
      boom: boom.value?.mesh ?? null,
      boomTexture: boom.value?.texture ?? null,
      brushHead: head.value?.mesh ?? null,
      brushHeadTexture: head.value?.texture ?? null,
    };
  }
  return set;
}

export function vrCabModelsSettled(): boolean {
  return hands.settled && boom.settled && head.settled;
}

async function askHands(anisotropy: number): Promise<Hands | null> {
  const [glove, stick, lever, gloveTexture, stickTexture, leverTexture] = await Promise.all([
    fetchMlp(vrCabGloveUrl, 'vr_cab_glove'),
    fetchMlp(vrCabStickUrl, 'vr_cab_stick'),
    fetchMlp(vrCabLeverUrl, 'vr_cab_lever'),
    fetchTexture(vrCabGloveTexUrl, anisotropy),
    fetchTexture(vrCabStickTexUrl, anisotropy),
    fetchTexture(vrCabLeverTexUrl, anisotropy),
  ]);
  if (glove && stick && lever) return { glove, stick, lever, gloveTexture, stickTexture, leverTexture };
  gloveTexture?.dispose();
  stickTexture?.dispose();
  leverTexture?.dispose();
  console.warn('[quest] a cab model could not be read; drawing the built-in cab');
  return null;
}

async function askPart(url: string, textureUrl: string, name: string, anisotropy: number): Promise<Part | null> {
  const [mesh, texture] = await Promise.all([fetchMlp(url, name), fetchTexture(textureUrl, anisotropy)]);
  if (mesh) return { mesh, texture };
  texture?.dispose();
  console.warn(`[quest] ${name} did not load; the cab keeps its plain one`);
  return null;
}

/**
 * Loads the Meshy 7.5 cockpit control, boom and brush head models and their WebP maps (bounded by a timeout so
 * a stalled fetch never blocks prewarm). What comes late is worn from the next warm-up on.
 */
export function loadVrCabModels(anisotropy = 8): Promise<VrCabModelSet | null> {
  return Promise.all([
    hands.load(() => askHands(anisotropy), VR_CAB_LOAD_TIMEOUT_MS),
    boom.load(() => askPart(vrCabBoomUrl, vrCabBoomTexUrl, 'vr_cab_boom', anisotropy), VR_CAB_LOAD_TIMEOUT_MS),
    head.load(() => askPart(vrCabBrushHeadUrl, vrCabBrushHeadTexUrl, 'vr_cab_brush_head', anisotropy), VR_CAB_LOAD_TIMEOUT_MS),
  ]).then(vrCabModelsNow);
}

/** For a fresh warm-up: asks again for the models that failed to load. */
export function retryVrCabModels(anisotropy = 8): void {
  const again = [hands.retry(), boom.retry(), head.retry()];
  if (again.includes(true)) void loadVrCabModels(anisotropy);
}
