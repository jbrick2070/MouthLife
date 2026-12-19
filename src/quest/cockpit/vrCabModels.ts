// D4: Dedicated loader for VR-exclusive Meshy 7.5 cockpit control models (`src/quest/assets/vr/`),
// built per docs/vr-patches/NOTE-models.md. Keeps `src/quest/assets/props/` and `propAssets.ts`
// untouched for the flat game and Apple app. Loaded once before prewarm so 0 shaders compile and
// 0 textures upload mid-play; falls back cleanly to procedural geometry in Node/vitest or on error.

import * as THREE from 'three';
import vrCabGloveUrl from '../assets/vr/vr_cab_glove.mlp?url';
import vrCabGloveTexUrl from '../assets/vr/vr_cab_glove.webp?url';
import vrCabStickUrl from '../assets/vr/vr_cab_stick.mlp?url';
import vrCabStickTexUrl from '../assets/vr/vr_cab_stick.webp?url';
import vrCabLeverUrl from '../assets/vr/vr_cab_lever.mlp?url';
import vrCabLeverTexUrl from '../assets/vr/vr_cab_lever.webp?url';
import { decodeProp, type PropMesh } from '../stage/propAssets';

export interface VrCabModelSet {
  readonly glove: PropMesh;
  readonly stick: PropMesh;
  readonly lever: PropMesh;
  readonly gloveTexture: THREE.Texture | null;
  readonly stickTexture: THREE.Texture | null;
  readonly leverTexture: THREE.Texture | null;
}

/**
 * Builds a Three.js BufferGeometry from a decoded `PropMesh`, scaled and shifted into cab metres.
 * `mirrorX` cleanly mirrors a left-hand glove into a right-hand glove by negating X positions and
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

async function fetchTexture(url: string, anisotropy: number): Promise<THREE.Texture | null> {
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

async function fetchMlp(url: string, name: string): Promise<PropMesh | null> {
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

let loading: Promise<VrCabModelSet | null> | null = null;
let loaded: VrCabModelSet | null = null;
let settled = false;

export function vrCabModelsNow(): VrCabModelSet | null {
  return loaded;
}

export function vrCabModelsSettled(): boolean {
  return settled;
}

const VR_CAB_LOAD_TIMEOUT_MS = 5000;

/** Loads the 3 Meshy 7.5 cockpit control models and their WebP maps once per page run (bounded by a timeout so a stalled fetch never blocks prewarm). */
export function loadVrCabModels(anisotropy = 8): Promise<VrCabModelSet | null> {
  if (settled) return Promise.resolve(loaded);
  if (loading) return loading;
  loading = (async () => {
    const fetchAll = Promise.all([
      fetchMlp(vrCabGloveUrl, 'vr_cab_glove'),
      fetchMlp(vrCabStickUrl, 'vr_cab_stick'),
      fetchMlp(vrCabLeverUrl, 'vr_cab_lever'),
      fetchTexture(vrCabGloveTexUrl, anisotropy),
      fetchTexture(vrCabStickTexUrl, anisotropy),
      fetchTexture(vrCabLeverTexUrl, anisotropy),
    ]);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), VR_CAB_LOAD_TIMEOUT_MS);
    });
    const res = await Promise.race([fetchAll, timeout]);
    if (timer !== null) clearTimeout(timer);
    if (!res) {
      // Timed out: clean up any textures if the fetch later resolves, and fall back to procedural meshes.
      void fetchAll.then((late) => {
        late[3]?.dispose();
        late[4]?.dispose();
        late[5]?.dispose();
      });
      loaded = null;
      settled = true;
      return null;
    }
    const [glove, stick, lever, gloveTexture, stickTexture, leverTexture] = res;
    if (glove && stick && lever) {
      loaded = { glove, stick, lever, gloveTexture, stickTexture, leverTexture };
    } else {
      gloveTexture?.dispose();
      stickTexture?.dispose();
      leverTexture?.dispose();
      loaded = null;
    }
    settled = true;
    return loaded;
  })();
  return loading;
}
