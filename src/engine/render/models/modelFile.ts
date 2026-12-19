/**
 * Reads the compact model files (`.mlp`, one mesh; `.mlk`, a city's kit of meshes) that the VR edition's
 * converters write (scripts/quest/convertProps.mjs, convertRide.mjs). The Apple app reads the same files
 * (MouthLifeCore/Render/ModelFile.swift). This is the flat game's own copy of the decoder, so a change in the
 * VR edition's code can never break it; tests/modelFiles.test.ts decodes every file the game ships.
 *
 * `.mlp`, little-endian: a 48-byte header ("MLP1", converter version, vertex count, index count, material
 * count, flags, bounds min xyz and max xyz as float32), uint16 positions across the bounds, int8 normals,
 * uint8 sRGB colours, optional uint16 UVs (flag bit 1; v down from the picture's top row), an optional uint8
 * mask per vertex (flag bit 0), padding to 2 bytes, uint16 indices.
 */

import { runNow } from './inSteps';

/** One decoded mesh: +y up, its foot at y 0, the largest side about one unit (kits) or metres (props). */
export interface ModelMesh {
  readonly vertexCount: number;
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  /** Linear rgb per vertex (white on a mesh whose colour is in its picture). */
  readonly colors: Float32Array;
  readonly uvs: Float32Array | null;
  readonly indices: Uint16Array;
}

/** A kit's model: the full copy and the light one. */
export interface KitModel {
  readonly near: ModelMesh;
  readonly far: ModelMesh;
}

const HEADER_BYTES = 48;
const SRGB_TO_LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const s = i / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
});

/** Vertices read between two places where the work may be interrupted. */
const VERTICES_PER_STEP = 3000;

const magic = (b: Uint8Array): string => (b.byteLength < 4 ? '' : String.fromCharCode(b[0], b[1], b[2], b[3]));

/** Decodes an `.mlp`; throws on a bad header, size or index. */
export function decodeMesh(bytes: Uint8Array, name = 'model'): ModelMesh {
  return runNow(decodeMeshSteps(bytes, name));
}

/** The same, as a job that can be spread over frames (inSteps.ts). */
export function* decodeMeshSteps(bytes: Uint8Array, name = 'model'): Generator<void, ModelMesh> {
  if (bytes.byteLength < HEADER_BYTES || magic(bytes) !== 'MLP1') throw new Error(`models: ${name} is not an MLP1 file`);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = view.getUint32(8, true);
  const indexCount = view.getUint32(12, true);
  const flags = view.getUint32(20, true);
  const min: [number, number, number] = [view.getFloat32(24, true), view.getFloat32(28, true), view.getFloat32(32, true)];
  const max: [number, number, number] = [view.getFloat32(36, true), view.getFloat32(40, true), view.getFloat32(44, true)];
  const hasMask = (flags & 1) !== 0;
  const hasUvs = (flags & 2) !== 0;
  const body = HEADER_BYTES + n * 12 + (hasUvs ? n * 4 : 0) + (hasMask ? n : 0);
  const size = body + (body % 2) + indexCount * 2;
  if (bytes.byteLength !== size) throw new Error(`models: ${name} is ${bytes.byteLength} bytes, its header says ${size}`);

  const positions = new Float32Array(n * 3);
  const normals = new Float32Array(n * 3);
  const colors = new Float32Array(n * 3);
  const uvs = hasUvs ? new Float32Array(n * 2) : null;
  const normalsAt = HEADER_BYTES + n * 6;
  const colorsAt = normalsAt + n * 3;
  const uvsAt = colorsAt + n * 3;
  for (let from = 0; from < n; from += VERTICES_PER_STEP) {
    if (from > 0) yield;
    const to = Math.min(n, from + VERTICES_PER_STEP);
    for (let i = from * 3; i < to * 3; i++) {
      const axis = i % 3;
      positions[i] = min[axis] + (view.getUint16(HEADER_BYTES + i * 2, true) / 65535) * (max[axis] - min[axis]);
      normals[i] = view.getInt8(normalsAt + i) / 127;
      colors[i] = SRGB_TO_LINEAR[bytes[colorsAt + i]];
    }
    if (uvs) for (let i = from * 2; i < to * 2; i++) uvs[i] = view.getUint16(uvsAt + i * 2, true) / 65535;
  }
  yield;
  const indicesAt = body + (body % 2);
  const indices = new Uint16Array(indexCount);
  for (let i = 0; i < indexCount; i++) {
    const v = view.getUint16(indicesAt + i * 2, true);
    if (v >= n) throw new Error(`models: ${name} index ${i} is ${v}, past its ${n} vertices`);
    indices[i] = v;
  }
  return { vertexCount: n, min, max, positions, normals, colors, uvs, indices };
}

/** Splits an `.mlk` into its models; throws on a bad header or a model without its light copy. */
export function decodeKit(data: ArrayBuffer, name = 'kit'): Map<string, KitModel> {
  return runNow(decodeKitSteps(data, name));
}

/** The same, as a job that can be spread over frames (inSteps.ts). */
export function* decodeKitSteps(data: ArrayBuffer, name = 'kit'): Generator<void, Map<string, KitModel>> {
  const bytes = new Uint8Array(data);
  if (bytes.byteLength < 8 || magic(bytes) !== 'MLK1') throw new Error(`models: ${name} is not an MLK1 file`);
  const listBytes = new DataView(data).getUint32(4, true);
  const list = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + listBytes))) as Array<{ name: string; offset: number; bytes: number }>;
  const base = Math.ceil((8 + listBytes) / 4) * 4;
  const meshes = new Map<string, ModelMesh>();
  for (const e of list) {
    meshes.set(e.name, yield* decodeMeshSteps(bytes.subarray(base + e.offset, base + e.offset + e.bytes), e.name));
    yield;
  }
  const kit = new Map<string, KitModel>();
  for (const [model, near] of meshes) {
    if (model.endsWith('_far')) continue;
    const far = meshes.get(`${model}_far`);
    if (!far) throw new Error(`models: ${model} in ${name} has no light copy`);
    kit.set(model, { near, far });
  }
  return kit;
}
