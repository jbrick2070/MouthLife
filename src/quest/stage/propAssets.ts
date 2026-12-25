// G3.2: the compact prop files (scripts/quest/convertProps.mjs writes them from the generated GLBs) and
// their decoder. The files come in through literal `?url` imports, so only the Quest build (its own
// entry, quest.html) emits them; the web build never imports this module. They are fetched from the
// page's own origin (nothing leaves the device) and decoded once, before the first city's props are
// built and before the prewarm compiles them (main.ts waits on loadPropAssets()).
//
// Layout (little-endian; the converter's header comment has the reasons): a 48-byte header ("MLP1",
// converter version, vertex count, index count, material count, flags, bounds min xyz, max xyz as
// float32), uint16 positions quantized across the bounds, int8 normals, uint8 sRGB colours, optional
// uint16 UVs across 0..1 (flag bit 1; glTF's convention, v down from the picture's top row), an optional
// uint8 mask per vertex (flag bit 0), padding to 2 bytes, uint16 indices.
//
// A textured prop (its file has UVs) also ships its base-colour picture as WebP (PROP_TEXTURE_URLS). The
// loader keeps only the WebP's bytes (a missing picture is null, not a failed load: that landmark draws
// unpainted); decodePropPicture() decodes one, unflipped, when its city mounts, and the city closes it
// when it goes. Its vertex colours are white (the foot darkening only). The gate's picture is the same in
// every city: gateLook.ts decodes it once and keeps it.

import kerbLampUrl from '../assets/props/kerb_lamp.mlp?url';
import kerbLampBulbUrl from '../assets/props/kerb_lamp_bulb.mlp?url';
import districtGateUrl from '../assets/props/district_gate.mlp?url';
import sugarCubesUrl from '../assets/props/sugar_cubes.mlp?url';
import wrappedSweetUrl from '../assets/props/wrapped_sweet.mlp?url';
import torontoWatertowerUrl from '../assets/props/toronto_watertower.mlp?url';
import tokyoVendingUrl from '../assets/props/tokyo_vending.mlp?url';
import neworleansRiverboatUrl from '../assets/props/neworleans_riverboat.mlp?url';
import accraCanoeUrl from '../assets/props/accra_canoe.mlp?url';
import auroraSatelliteUrl from '../assets/props/aurora_satellite.mlp?url';
import districtGateTextureUrl from '../assets/props/district_gate.webp?url';
import torontoWatertowerTextureUrl from '../assets/props/toronto_watertower.webp?url';
import tokyoVendingTextureUrl from '../assets/props/tokyo_vending.webp?url';
import neworleansRiverboatTextureUrl from '../assets/props/neworleans_riverboat.webp?url';
import accraCanoeTextureUrl from '../assets/props/accra_canoe.webp?url';
import auroraSatelliteTextureUrl from '../assets/props/aurora_satellite.webp?url';

export const PROP_ASSET_URLS = {
  kerb_lamp: kerbLampUrl,
  kerb_lamp_bulb: kerbLampBulbUrl,
  district_gate: districtGateUrl,
  sugar_cubes: sugarCubesUrl,
  wrapped_sweet: wrappedSweetUrl,
  toronto_watertower: torontoWatertowerUrl,
  tokyo_vending: tokyoVendingUrl,
  neworleans_riverboat: neworleansRiverboatUrl,
  accra_canoe: accraCanoeUrl,
  aurora_satellite: auroraSatelliteUrl,
} as const;

export type PropAssetName = keyof typeof PROP_ASSET_URLS;
export const PROP_ASSET_NAMES = Object.keys(PROP_ASSET_URLS) as PropAssetName[];

/** The textured props' pictures (each file of these has UVs). */
export const PROP_TEXTURE_URLS: Partial<Record<PropAssetName, string>> = {
  district_gate: districtGateTextureUrl,
  toronto_watertower: torontoWatertowerTextureUrl,
  tokyo_vending: tokyoVendingTextureUrl,
  neworleans_riverboat: neworleansRiverboatTextureUrl,
  accra_canoe: accraCanoeTextureUrl,
  aurora_satellite: auroraSatelliteTextureUrl,
};

/** The most triangles a kit shape may have (lamps, gates and crumbs are drawn many times over), and the material count (the §5 slot-in contract). */
export const PROP_MAX_TRIANGLES = 5000;
/** A city's landmark is drawn once: its cap. */
export const LANDMARK_MAX_TRIANGLES = 20000;
export const PROP_MAX_MATERIALS = 1;
const LANDMARK_ASSETS: ReadonlySet<PropAssetName> = new Set(['toronto_watertower', 'tokyo_vending', 'neworleans_riverboat', 'accra_canoe', 'aurora_satellite']);
/** A shape's triangle cap (scripts/quest/convertProps.mjs PROPS holds the same). */
export function propMaxTriangles(name: PropAssetName): number {
  return LANDMARK_ASSETS.has(name) ? LANDMARK_MAX_TRIANGLES : PROP_MAX_TRIANGLES;
}
const HEADER_BYTES = 48;

/** One decoded prop: metres, +y up, origin at the foot; colours linear. */
export interface PropMesh {
  vertexCount: number;
  indexCount: number;
  materialCount: number;
  min: [number, number, number];
  max: [number, number, number];
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  /** Per vertex, 0 or 255 (the gate's banner), or null. */
  mask: Uint8Array | null;
  /** Per vertex u, v (0..1, v down from the picture's top row) for a textured prop, or null. */
  uvs: Float32Array | null;
  indices: Uint16Array;
  /** A textured prop's WebP bytes, once loadPropAssets() has them; null if it has none or they failed to load. */
  picture?: ArrayBuffer | null;
}

const toLinear = (s: number) => (s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4));
/** sRGB byte to linear, once for all 256. */
const SRGB_TO_LINEAR = Float32Array.from({ length: 256 }, (_, i) => toLinear(i / 255));

/** Decodes a compact prop file; throws on a bad header, size or index. */
export function decodeProp(data: ArrayBuffer | ArrayBufferView, name = 'prop'): PropMesh {
  const buf = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf.byteLength < HEADER_BYTES || String.fromCharCode(buf[0], buf[1], buf[2], buf[3]) !== 'MLP1') throw new Error(`props: ${name} is not an MLP1 file`);
  const n = dv.getUint32(8, true);
  const ni = dv.getUint32(12, true);
  const materialCount = dv.getUint32(16, true);
  const flags = dv.getUint32(20, true);
  const min: [number, number, number] = [dv.getFloat32(24, true), dv.getFloat32(28, true), dv.getFloat32(32, true)];
  const max: [number, number, number] = [dv.getFloat32(36, true), dv.getFloat32(40, true), dv.getFloat32(44, true)];
  const hasMask = (flags & 1) !== 0;
  const hasUv = (flags & 2) !== 0;
  const body = HEADER_BYTES + n * 12 + (hasUv ? n * 4 : 0) + (hasMask ? n : 0);
  const pad = body % 2;
  if (buf.byteLength !== body + pad + ni * 2) throw new Error(`props: ${name} is ${buf.byteLength} bytes, its header says ${body + pad + ni * 2}`);
  const positions = new Float32Array(n * 3);
  const normals = new Float32Array(n * 3);
  const colors = new Float32Array(n * 3);
  let o = HEADER_BYTES;
  for (let i = 0; i < n * 3; i++, o += 2) {
    const k = i % 3;
    positions[i] = min[k] + (dv.getUint16(o, true) / 65535) * (max[k] - min[k]);
  }
  for (let i = 0; i < n * 3; i++, o += 1) normals[i] = dv.getInt8(o) / 127;
  for (let i = 0; i < n * 3; i++, o += 1) colors[i] = SRGB_TO_LINEAR[buf[o]];
  const uvs = hasUv ? new Float32Array(n * 2) : null;
  if (uvs) for (let i = 0; i < n * 2; i++, o += 2) uvs[i] = dv.getUint16(o, true) / 65535;
  const mask = hasMask ? buf.slice(o, o + n) : null;
  o += hasMask ? n : 0;
  o += pad;
  const indices = new Uint16Array(ni);
  for (let i = 0; i < ni; i++, o += 2) {
    const v = dv.getUint16(o, true);
    if (v >= n) throw new Error(`props: ${name} index ${i} is ${v}, past its ${n} vertices`);
    indices[i] = v;
  }
  return { vertexCount: n, indexCount: ni, materialCount, min, max, positions, normals, colors, mask, uvs, indices };
}

/** Decodes a picture's bytes, unflipped (null where the platform has no decoder: tests under Node). */
export type PropImageDecoder = ((bytes: ArrayBuffer, name: string) => Promise<ImageBitmap>) | null;
const defaultDecoder: PropImageDecoder =
  typeof createImageBitmap === 'function' ? (bytes) => createImageBitmap(new Blob([bytes], { type: 'image/webp' }), { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }) : null;

/** Whether this platform can decode a prop picture (false under Node: the tests draw landmarks unpainted). */
export const canDecodePropPictures = defaultDecoder !== null;

/**
 * Decodes a textured prop's picture (its city owns the result and closes it). Null if it has no bytes, the
 * platform has no decoder or the decode fails (reported, not thrown: the landmark then draws unpainted).
 */
export async function decodePropPicture(mesh: PropMesh, name: string, decodeImage: PropImageDecoder = defaultDecoder): Promise<ImageBitmap | null> {
  if (!mesh.picture || !decodeImage) return null;
  try {
    return await decodeImage(mesh.picture, name);
  } catch (err) {
    console.warn(`props: ${name}'s picture did not decode; it draws unpainted`, err);
    return null;
  }
}

export type PropAssets = Readonly<Record<PropAssetName, PropMesh>>;

let loading: Promise<PropAssets> | null = null;
let loaded: PropAssets | null = null;

const fetchBytes = (url: string): Promise<ArrayBuffer> => fetch(url).then((r) => {
  if (!r.ok) throw new Error(`props: ${url} answered ${r.status}`);
  return r.arrayBuffer();
});

/** A picture that fails to load leaves its prop unpainted, not every prop missing. */
const fetchPicture = (url: string, name: PropAssetName, fetcher: (url: string) => Promise<ArrayBuffer>): Promise<ArrayBuffer | null> =>
  fetcher(url).catch((err) => {
    console.warn(`props: ${name}'s picture did not load; it draws unpainted`, err);
    return null;
  });

/** Asks again for a picture whose file failed when the props were loaded. */
export async function refetchPropPicture(mesh: PropMesh, name: PropAssetName, fetcher: (url: string) => Promise<ArrayBuffer> = fetchBytes): Promise<void> {
  const url = PROP_TEXTURE_URLS[name];
  if (mesh.picture === null && url) mesh.picture = await fetchPicture(url, name, fetcher);
}

/** Fetches and decodes every prop once (later calls share the same promise), with the textured ones' picture bytes. */
export function loadPropAssets(fetcher: (url: string) => Promise<ArrayBuffer> = fetchBytes): Promise<PropAssets> {
  if (!loading) {
    loading = Promise.all(
      PROP_ASSET_NAMES.map(async (name) => {
        const mesh = decodeProp(await fetcher(PROP_ASSET_URLS[name]), name);
        const url = PROP_TEXTURE_URLS[name];
        if (url && !mesh.uvs) throw new Error(`props: ${name} has a picture but no UVs`);
        if (!url && mesh.uvs) throw new Error(`props: ${name} has UVs but no picture`);
        mesh.picture = url ? await fetchPicture(url, name, fetcher) : null;
        return [name, mesh] as const;
      }),
    ).then((pairs) => {
      const out = Object.fromEntries(pairs) as Record<PropAssetName, PropMesh>;
      for (const [name, m] of pairs) {
        if (m.indexCount / 3 > propMaxTriangles(name) || m.materialCount > PROP_MAX_MATERIALS) throw new Error(`props: ${name} breaks the shape contract (${m.indexCount / 3} triangles, ${m.materialCount} materials)`);
      }
      loaded = out;
      return out;
    });
    // A failed load can be tried again (a later city change asks once more).
    loading.catch(() => {
      loading = null;
    });
  }
  return loading;
}

/** The decoded props, once loadPropAssets() has finished (null until then). */
export function propAssetsNow(): PropAssets | null {
  return loaded;
}
