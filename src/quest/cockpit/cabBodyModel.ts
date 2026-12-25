// The moulded cockpit (graphics pass 2): one model for the dash with its padded edge, the sills and the
// nose, in place of their boxes and half-spheres. It is made by scripts/quest/cab/cab_body.py to the
// numbers in cabParts.ts, in cab metres, so nothing here is scaled or moved.
//
// Its colours are vertex colours and its picture only darkens them (seams, wear, the ship's name, baked
// shade), as the livery atlas did, so it is painted with the three matcaps the cab already has. Its
// triangles come in part order and one byte a vertex says which part, so the merged shell still names
// what a ray meets. If the files do not load, the code-built shapes in cabParts.ts stay.

import * as THREE from 'three';
import bodyUrl from '../assets/vr/vr_cab_body.mlp?url';
import bodyPictureUrl from '../assets/vr/vr_cab_body.webp?url';
import type { PropMesh } from '../stage/propAssets';
import type { MatcapKind } from './cabMaterials';
import type { PiecesByKind } from './cabParts';
import { fetchMlp, fetchTexture } from './vrCabModels';

/** The model's parts by number: the name a ray reports and the paint. The same list as PARTS in cab_body.py. */
export const CAB_BODY_PARTS: readonly { readonly name: string; readonly kind: MatcapKind }[] = [
  { name: 'cab-dash', kind: 'gloss' },
  { name: 'cab-dash', kind: 'satin' },
  { name: 'cab-dash', kind: 'rubber' },
  { name: 'cab-dash-trim', kind: 'satin' },
  { name: 'cab-grip', kind: 'rubber' },
  { name: 'cab-stick-boot', kind: 'rubber' },
  { name: 'cab-lever-boot', kind: 'rubber' },
  { name: 'cab-sill', kind: 'gloss' },
  { name: 'cab-sill-trim', kind: 'satin' },
  { name: 'cab-sill-trim', kind: 'rubber' },
  { name: 'cab-nose', kind: 'gloss' },
  { name: 'cab-nose', kind: 'satin' },
];

/** The white corner of the model's picture: what the cab's code-built pieces read, so it changes nothing on them. */
export const CAB_BODY_WHITE = { u: 1 - 14 / 1024, v: 1 - 14 / 1024 } as const;

export interface CabBodyModel {
  readonly mesh: PropMesh;
  readonly texture: THREE.Texture;
}

/** The model as cab pieces, one for each part, with its own colours and picture coordinates. */
export function cabBodyPieces(mesh: PropMesh): PiecesByKind {
  const { mask, uvs, indices } = mesh;
  if (!mask || !uvs) throw new Error('cab body model: it needs part numbers and picture coordinates');
  const out: PiecesByKind = { gloss: [], satin: [], rubber: [] };
  const local = new Int32Array(mesh.vertexCount).fill(-1);
  for (let start = 0; start < indices.length; ) {
    const id = mask[indices[start]];
    const part = CAB_BODY_PARTS[id];
    if (!part) throw new Error(`cab body model: part ${id} has no name`);
    let end = start;
    while (end < indices.length && mask[indices[end]] === id) end++;
    // The part's own vertices, renumbered from 0.
    const used: number[] = [];
    const index = new Uint16Array(end - start);
    for (let k = start; k < end; k++) {
      const v = indices[k];
      if (local[v] < 0) {
        local[v] = used.length;
        used.push(v);
      }
      index[k - start] = local[v];
    }
    const take = (from: Float32Array, size: number) => {
      const to = new Float32Array(used.length * size);
      used.forEach((v, i) => to.set(from.subarray(v * size, v * size + size), i * size));
      return new THREE.BufferAttribute(to, size);
    };
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', take(mesh.positions, 3));
    geometry.setAttribute('normal', take(mesh.normals, 3));
    geometry.setAttribute('uv', take(uvs, 2));
    geometry.setAttribute('color', take(mesh.colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    for (const v of used) local[v] = -1;
    out[part.kind].push({ name: part.name, color: 0xffffff, geometry, painted: true });
    start = end;
  }
  return out;
}

const LOAD_TIMEOUT_MS = 5000;
let loading: Promise<CabBodyModel | null> | null = null;
let loaded: CabBodyModel | null = null;
let settled = false;

export function cabBodyModelNow(): CabBodyModel | null {
  return loaded;
}

export function cabBodyModelSettled(): boolean {
  return settled;
}

/** Loads the cockpit and its picture once a page run. A slow or broken load leaves the built-in cab, and never holds the prewarm. */
export function loadCabBodyModel(anisotropy = 8): Promise<CabBodyModel | null> {
  loading ??= (async () => {
    const both = Promise.all([fetchMlp(bodyUrl, 'vr_cab_body'), fetchTexture(bodyPictureUrl, anisotropy)]);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), LOAD_TIMEOUT_MS);
    });
    const res = await Promise.race([both, late]);
    clearTimeout(timer);
    if (res?.[0] && res[1]) loaded = { mesh: res[0], texture: res[1] };
    else {
      // A picture that comes without its model, or too late, is let go.
      void both.then(([, picture]) => picture?.dispose());
      console.warn('[quest] the cockpit model did not load; drawing the built-in cab');
    }
    settled = true;
    return loaded;
  })();
  return loading;
}
