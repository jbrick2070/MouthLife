#!/usr/bin/env node
// G3: turns the generated prop GLBs into the Quest's compact prop files (.mlp), with no npm
// dependencies. Run by hand when a prop changes; the build never runs it and never sees a GLB:
//
//   node scripts/quest/convertProps.mjs <source dir with the GLBs> [out dir, default src/quest/assets/props] [--only <name>]
//
// Two kinds of source: vertex-colour props (COLOR_0, NORMAL, POSITION) and textured props (NORMAL,
// POSITION, TEXCOORD_0 and one base-colour texture; PROPS marks them). A textured prop's colours are
// written white (the app's foot darkening still multiplies them) and its picture is written beside it as
// <name>.webp with the `cwebp` tool (Homebrew's webp), the only outside program the converter runs. A
// textured prop with a mask (the gate) brings COLOR_0 as well: red marks the cloth, and nothing else is
// read from it, so its colours are written white like the others'.
//
// It reads each GLB's real accessors (component type, normalization, byte offset and stride: COLOR_0 in
// these files is normalized uint16 VEC4), quantizes them, welds only exact duplicates (corners split by a
// colour or normal edge stay split), and writes, little-endian:
//
//   48-byte header: "MLP1", converter version, vertex count, index count, material count, flags (bit 0: a
//     per-vertex mask byte follows the colours, or the UVs; bit 1: UVs follow the colours), then the bounds (min x y z, max x y z, float32, metres);
//   positions: uint16 x 3 per vertex, quantized across the bounds (error under 0.1 mm on a 12 m prop);
//   normals: int8 x 3 per vertex (round(n * 127));
//   colours: uint8 x 3 per vertex, the linear colour sRGB-encoded (the app decodes back to linear; 8-bit
//     linear would band the dark colours);
//   UVs (if flag bit 1): uint16 x 2 per vertex, quantized across 0..1 (glTF's convention: v runs down
//     the picture from its top row, so the app uploads the picture unflipped);
//   mask (if flag bit 0): uint8 per vertex (the gate's banner, which takes the district's tint);
//   padding to 2 bytes, then the indices: uint16 per index.
//
// Every file is decoded again and checked against its source before it is written: one mesh, one
// primitive (triangles), one material, the attribute set, indices in range, triangle count within its
// prop's cap, bounds against the accessor's min/max, and every triangle corner's position, normal, colour
// and UV within its quantization step of its own source vertex. Any mismatch stops the run with nothing written for that prop.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const CONVERTER_VERSION = 2;
/** The kit shapes' triangle cap (lamps, gates and crumbs are drawn many times over). */
export const MAX_TRIANGLES = 5000;
/** A city's landmark is drawn once: its cap. */
export const LANDMARK_MAX_TRIANGLES = 20000;
const HEADER_BYTES = 48;
/** The shipped picture's WebP quality (cwebp -q). */
export const WEBP_QUALITY = 88;

/** The props shipped (file stem): which carry a mask, which are textured, and each one's triangle cap. */
export const PROPS = {
  kerb_lamp: { cap: MAX_TRIANGLES },
  kerb_lamp_bulb: { cap: MAX_TRIANGLES },
  district_gate: { texture: true, mask: 'banner', cap: MAX_TRIANGLES },
  sugar_cubes: { cap: MAX_TRIANGLES },
  wrapped_sweet: { cap: MAX_TRIANGLES },
  toronto_watertower: { texture: true, cap: LANDMARK_MAX_TRIANGLES },
  tokyo_vending: { texture: true, cap: LANDMARK_MAX_TRIANGLES },
  neworleans_riverboat: { texture: true, cap: LANDMARK_MAX_TRIANGLES },
  accra_canoe: { texture: true, cap: LANDMARK_MAX_TRIANGLES },
  aurora_satellite: { texture: true, cap: LANDMARK_MAX_TRIANGLES },
};

const COMPONENT = {
  5120: { bytes: 1, get: (dv, p) => dv.getInt8(p), norm: 127, signed: true },
  5121: { bytes: 1, get: (dv, p) => dv.getUint8(p), norm: 255 },
  5122: { bytes: 2, get: (dv, p) => dv.getInt16(p, true), norm: 32767, signed: true },
  5123: { bytes: 2, get: (dv, p) => dv.getUint16(p, true), norm: 65535 },
  5125: { bytes: 4, get: (dv, p) => dv.getUint32(p, true), norm: 4294967295 },
  5126: { bytes: 4, get: (dv, p) => dv.getFloat32(p, true), norm: 1 },
};
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function fail(name, msg) {
  throw new Error(`convertProps: ${name}: ${msg}`);
}

/** Parses a GLB: its JSON and its binary chunk. */
export function parseGlb(buf, name = 'glb') {
  if (buf.readUInt32LE(0) !== 0x46546c67) fail(name, 'not a GLB');
  if (buf.readUInt32LE(4) !== 2) fail(name, 'not glTF 2');
  let off = 12;
  let json = null;
  let bin = null;
  while (off < buf.length) {
    const len = buf.readUInt32LE(off);
    const type = buf.readUInt32LE(off + 4);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8'));
    else if (type === 0x004e4942) bin = data;
    off += 8 + len;
  }
  if (!json || !bin) fail(name, 'missing JSON or BIN chunk');
  return { json, bin };
}

/** One accessor as plain numbers (normalized ones scaled to 0..1 or -1..1), with its declared min/max. */
export function readAccessor(glb, index, name = 'glb') {
  const a = glb.json.accessors[index];
  if (!a) fail(name, `accessor ${index} missing`);
  if (a.sparse) fail(name, `accessor ${index} is sparse`);
  const c = COMPONENT[a.componentType];
  if (!c) fail(name, `accessor ${index} has component type ${a.componentType}`);
  const n = WIDTH[a.type];
  if (!n) fail(name, `accessor ${index} has type ${a.type}`);
  const bv = glb.json.bufferViews[a.bufferView];
  const stride = bv.byteStride ?? n * c.bytes;
  const base = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
  if (base + (a.count - 1) * stride + n * c.bytes > (bv.byteOffset ?? 0) + bv.byteLength) fail(name, `accessor ${index} runs past its buffer view`);
  const dv = new DataView(glb.bin.buffer, glb.bin.byteOffset, glb.bin.byteLength);
  const out = new Float64Array(a.count * n);
  for (let i = 0; i < a.count; i++) {
    for (let k = 0; k < n; k++) {
      let v = c.get(dv, base + i * stride + k * c.bytes);
      if (a.normalized) v = c.signed ? Math.max(v / c.norm, -1) : v / c.norm;
      out[i * n + k] = v;
    }
  }
  return { values: out, count: a.count, width: n, min: a.min, max: a.max };
}

const toSrgb = (l) => (l <= 0.0031308 ? 12.92 * l : 1.055 * Math.pow(l, 1 / 2.4) - 0.055);
const toLinear = (s) => (s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4));

/** The gate's banner: the vertices its source marks red (monuments.py's ribbon); the rest are black. */
function bannerMask(marks, width, i) {
  return marks[i * width] > 0.5 && marks[i * width + 1] < 0.5 ? 255 : 0;
}

/** Reads a GLB and returns its compact file (a Buffer) and a summary; throws on any mismatch. */
export function convert(buf, name, opts = {}) {
  const glb = parseGlb(buf, name);
  const { json } = glb;
  if ((json.meshes ?? []).length !== 1) fail(name, `${json.meshes?.length ?? 0} meshes, expected 1`);
  const prims = json.meshes[0].primitives;
  if (prims.length !== 1) fail(name, `${prims.length} primitives, expected 1`);
  const prim = prims[0];
  if ((prim.mode ?? 4) !== 4) fail(name, `primitive mode ${prim.mode}, expected triangles`);
  const materialCount = (json.materials ?? []).length;
  if (materialCount > 1) fail(name, `${materialCount} materials, expected 1`);
  const textured = PROPS[name]?.texture === true || opts.texture === true;
  const attrs = Object.keys(prim.attributes).sort().join(',');
  const hasMask = PROPS[name]?.mask === 'banner' || opts.mask === 'banner';
  const wantAttrs = !textured ? 'COLOR_0,NORMAL,POSITION' : hasMask ? 'COLOR_0,NORMAL,POSITION,TEXCOORD_0' : 'NORMAL,POSITION,TEXCOORD_0';
  if (attrs !== wantAttrs) fail(name, `attributes ${attrs}, expected ${wantAttrs}`);
  if (textured && json.materials?.[0]?.pbrMetallicRoughness?.baseColorTexture?.index === undefined) fail(name, 'no base colour texture');
  for (const node of json.nodes ?? []) {
    if (node.matrix || node.translation || node.rotation || node.scale) fail(name, 'a node carries a transform');
  }
  const P = readAccessor(glb, prim.attributes.POSITION, name);
  const N = readAccessor(glb, prim.attributes.NORMAL, name);
  const n = P.count;
  // A textured prop's colours are white (its picture carries the colour).
  const C = textured ? { values: new Float64Array(n * 3).fill(1), count: n, width: 3 } : readAccessor(glb, prim.attributes.COLOR_0, name);
  const T = textured ? readAccessor(glb, prim.attributes.TEXCOORD_0, name) : null;
  const marks = hasMask ? readAccessor(glb, prim.attributes.COLOR_0, name) : null;
  if (marks && (marks.count !== n || marks.width < 3)) fail(name, 'the cloth marks do not match the vertices');
  if (prim.indices === undefined) fail(name, 'no index buffer');
  const I = readAccessor(glb, prim.indices, name);
  if (P.width !== 3 || N.width !== 3 || N.count !== n || C.count !== n || (T && (T.width !== 2 || T.count !== n))) fail(name, 'attribute widths or counts disagree');
  if (C.width !== 3 && C.width !== 4) fail(name, `COLOR_0 width ${C.width}`);
  if (I.count % 3 !== 0) fail(name, `${I.count} indices is not whole triangles`);
  const tris = I.count / 3;
  const cap = opts.cap ?? PROPS[name]?.cap ?? MAX_TRIANGLES;
  if (tris > cap) fail(name, `${tris} triangles, over the ${cap} cap`);
  for (let i = 0; i < I.count; i++) if (!(I.values[i] >= 0 && I.values[i] < n && Number.isInteger(I.values[i]))) fail(name, `index ${i} = ${I.values[i]} out of range`);

  // Bounds from the positions, checked against the accessor's own min/max.
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      const v = P.values[i * 3 + k];
      if (!Number.isFinite(v)) fail(name, `position ${i} is not finite`);
      min[k] = Math.min(min[k], v);
      max[k] = Math.max(max[k], v);
    }
  }
  if (P.min && P.max) {
    for (let k = 0; k < 3; k++) {
      if (Math.abs(P.min[k] - min[k]) > 1e-4 || Math.abs(P.max[k] - max[k]) > 1e-4) fail(name, `bounds ${min}..${max} disagree with the accessor's ${P.min}..${P.max}`);
    }
  }
  const minF = Float32Array.from(min);
  const maxF = Float32Array.from(max);
  const col4 = C.width === 4 ? C.values : Float64Array.from({ length: n * 4 }, (_, j) => (j % 4 === 3 ? 1 : C.values[(j >> 2) * 3 + (j % 4)]));
  // Quantize every source vertex, then weld exact duplicates (same quantized position, normal, colour and
  // mask: lossless; corners split by a colour or normal edge stay split).
  const qPos = new Uint16Array(n * 3);
  const qNor = new Int8Array(n * 3);
  const qCol = new Uint8Array(n * 3);
  const qMask = new Uint8Array(n);
  const qUv = new Uint16Array(n * 2);
  for (let i = 0; i < n; i++) {
    if (T) {
      for (let k = 0; k < 2; k++) {
        const u = T.values[i * 2 + k];
        if (!(u >= -1e-6 && u <= 1 + 1e-6)) fail(name, `UV ${i} channel ${k} = ${u} out of 0..1`);
        qUv[i * 2 + k] = Math.round(Math.max(0, Math.min(1, u)) * 65535);
      }
    }
    const len = Math.hypot(N.values[i * 3], N.values[i * 3 + 1], N.values[i * 3 + 2]);
    if (!(len > 0.5 && len < 1.5)) fail(name, `normal ${i} has length ${len}`);
    if (Math.abs(col4[i * 4 + 3] - 1) > 1e-3) fail(name, `colour ${i} has alpha ${col4[i * 4 + 3]}, expected 1`);
    for (let k = 0; k < 3; k++) {
      const span = maxF[k] - minF[k];
      qPos[i * 3 + k] = Math.max(0, Math.min(65535, span > 0 ? Math.round(((P.values[i * 3 + k] - minF[k]) / span) * 65535) : 0));
      qNor[i * 3 + k] = Math.max(-127, Math.min(127, Math.round((N.values[i * 3 + k] / len) * 127)));
      const l = col4[i * 4 + k];
      if (!(l >= -1e-6 && l <= 1 + 1e-6)) fail(name, `colour ${i} channel ${k} = ${l} out of 0..1`);
      qCol[i * 3 + k] = Math.round(toSrgb(Math.max(0, Math.min(1, l))) * 255);
    }
    if (marks) qMask[i] = bannerMask(marks.values, marks.width, i);
  }
  const ids = new Map();
  const weldOf = new Uint32Array(n);
  const keep = [];
  for (let i = 0; i < n; i++) {
    const key = `${qPos[i * 3]},${qPos[i * 3 + 1]},${qPos[i * 3 + 2]},${qNor[i * 3]},${qNor[i * 3 + 1]},${qNor[i * 3 + 2]},${qCol[i * 3]},${qCol[i * 3 + 1]},${qCol[i * 3 + 2]},${qMask[i]},${qUv[i * 2]},${qUv[i * 2 + 1]}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = keep.length;
      ids.set(key, id);
      keep.push(i);
    }
    weldOf[i] = id;
  }
  const m = keep.length;
  // After the weld (the GLB may split corners the file need not).
  if (m > 65535) fail(name, `${m} vertices do not fit uint16 indices`);
  const uvBytes = T ? m * 4 : 0;
  const pad = (HEADER_BYTES + m * 12 + uvBytes + (hasMask ? m : 0)) % 2;
  const size = HEADER_BYTES + m * 12 + uvBytes + (hasMask ? m : 0) + pad + I.count * 2;
  const out = Buffer.alloc(size);
  out.write('MLP1', 0, 'ascii');
  out.writeUInt32LE(CONVERTER_VERSION, 4);
  out.writeUInt32LE(m, 8);
  out.writeUInt32LE(I.count, 12);
  out.writeUInt32LE(Math.max(1, materialCount), 16);
  out.writeUInt32LE((hasMask ? 1 : 0) | (T ? 2 : 0), 20);
  for (let k = 0; k < 3; k++) {
    out.writeFloatLE(minF[k], 24 + k * 4);
    out.writeFloatLE(maxF[k], 36 + k * 4);
  }
  let o = HEADER_BYTES;
  for (const i of keep) for (let k = 0; k < 3; k++, o += 2) out.writeUInt16LE(qPos[i * 3 + k], o);
  for (const i of keep) for (let k = 0; k < 3; k++, o += 1) out.writeInt8(qNor[i * 3 + k], o);
  for (const i of keep) for (let k = 0; k < 3; k++, o += 1) out.writeUInt8(qCol[i * 3 + k], o);
  if (T) for (const i of keep) for (let k = 0; k < 2; k++, o += 2) out.writeUInt16LE(qUv[i * 2 + k], o);
  let masked = 0;
  if (hasMask) {
    for (const i of keep) {
      if (qMask[i]) masked++;
      out.writeUInt8(qMask[i], o);
      o += 1;
    }
    if (masked === 0) fail(name, 'the banner mask selected no vertex');
  }
  o += pad;
  for (let i = 0; i < I.count; i++, o += 2) out.writeUInt16LE(weldOf[I.values[i]], o);
  if (o !== size) fail(name, `wrote ${o} of ${size} bytes`);

  // Decode what was written and hold it to the source.
  const d = decodeMlp(out, name);
  if (d.vertexCount !== m || d.indexCount !== I.count || d.materialCount !== 1) fail(name, 'header round trip');
  for (let k = 0; k < 3; k++) if (Math.abs(d.min[k] - min[k]) > 1e-5 || Math.abs(d.max[k] - max[k]) > 1e-5) fail(name, 'bounds round trip');
  // Every corner of every triangle, through the welded index, against its own source vertex.
  let worstPos = 0;
  let worstNor = 0;
  let worstCol = 0;
  let worstUv = 0;
  for (let t = 0; t < I.count; t++) {
    const i = I.values[t];
    const j = d.indices[t];
    if (j >= m) fail(name, `index ${t} round trip out of range`);
    for (let k = 0; k < 3; k++) {
      const step = (maxF[k] - minF[k]) / 65535;
      const e = Math.abs(d.positions[j * 3 + k] - P.values[i * 3 + k]);
      if (e > step * 0.5 + 1e-6) fail(name, `corner ${t}: position off by ${e} m (step ${step})`);
      worstPos = Math.max(worstPos, e);
    }
    const len = Math.hypot(N.values[i * 3], N.values[i * 3 + 1], N.values[i * 3 + 2]);
    const dot = (d.normals[j * 3] * N.values[i * 3] + d.normals[j * 3 + 1] * N.values[i * 3 + 1] + d.normals[j * 3 + 2] * N.values[i * 3 + 2]) / len / Math.hypot(d.normals[j * 3], d.normals[j * 3 + 1], d.normals[j * 3 + 2]);
    if (dot < 0.9995) fail(name, `corner ${t}: normal off (cos ${dot})`);
    worstNor = Math.max(worstNor, Math.acos(Math.min(1, dot)));
    for (let k = 0; k < 3; k++) {
      const src = Math.max(0, Math.min(1, col4[i * 4 + k]));
      // Half an sRGB level, taken back to linear at this colour.
      const tol = Math.abs(toLinear(Math.min(1, toSrgb(src) + 0.5 / 255)) - src) + 1e-6;
      const e = Math.abs(d.colors[j * 3 + k] - src);
      if (e > tol) fail(name, `corner ${t}: colour channel ${k} off by ${e} (tolerance ${tol})`);
      worstCol = Math.max(worstCol, e);
    }
    if (hasMask && d.mask[j] !== qMask[i]) fail(name, `corner ${t}: mask round trip`);
    if (T) {
      if (!d.uvs) fail(name, 'UVs round trip');
      for (let k = 0; k < 2; k++) {
        const e = Math.abs(d.uvs[j * 2 + k] - T.values[i * 2 + k]);
        if (e > 0.5 / 65535 + 1e-6) fail(name, `corner ${t}: UV channel ${k} off by ${e}`);
        worstUv = Math.max(worstUv, e);
      }
    }
  }
  // The source's triangles, all still there: no degenerate triangle made by the weld.
  for (let t = 0; t < I.count; t += 3) {
    const a = d.indices[t], b = d.indices[t + 1], c = d.indices[t + 2];
    if ((a === b || b === c || a === c) && !(I.values[t] === I.values[t + 1] || I.values[t + 1] === I.values[t + 2] || I.values[t] === I.values[t + 2])) fail(name, `triangle ${t / 3} collapsed by the weld`);
  }
  return {
    buf: out,
    summary: { name, sourceVertices: n, vertices: m, triangles: tris, bytes: size, masked, textured: !!T, min, max, worstPositionM: worstPos, worstNormalRad: worstNor, worstColour: worstCol, worstUv },
  };
}

/** Decodes a compact prop file (the same layout src/quest/stage/propAssets.ts reads in the app). */
export function decodeMlp(buf, name = 'mlp') {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== 'MLP1') fail(name, 'not an MLP1 file');
  const n = dv.getUint32(8, true);
  const ni = dv.getUint32(12, true);
  const materialCount = dv.getUint32(16, true);
  const flags = dv.getUint32(20, true);
  const min = [0, 1, 2].map((k) => dv.getFloat32(24 + k * 4, true));
  const max = [0, 1, 2].map((k) => dv.getFloat32(36 + k * 4, true));
  const positions = new Float32Array(n * 3);
  const normals = new Float32Array(n * 3);
  const colors = new Float32Array(n * 3);
  const mask = flags & 1 ? new Uint8Array(n) : null;
  const uvs = flags & 2 ? new Float32Array(n * 2) : null;
  let o = HEADER_BYTES;
  for (let i = 0; i < n * 3; i++, o += 2) positions[i] = min[i % 3] + (dv.getUint16(o, true) / 65535) * (max[i % 3] - min[i % 3]);
  for (let i = 0; i < n * 3; i++, o += 1) normals[i] = dv.getInt8(o) / 127;
  for (let i = 0; i < n * 3; i++, o += 1) colors[i] = toLinear(dv.getUint8(o) / 255);
  if (uvs) for (let i = 0; i < n * 2; i++, o += 2) uvs[i] = dv.getUint16(o, true) / 65535;
  if (mask) for (let i = 0; i < n; i++, o += 1) mask[i] = dv.getUint8(o);
  o += o % 2;
  const indices = new Uint16Array(ni);
  for (let i = 0; i < ni; i++, o += 2) indices[i] = dv.getUint16(o, true);
  if (o !== buf.byteLength) fail(name, `decoded ${o} of ${buf.byteLength} bytes`);
  return { vertexCount: n, indexCount: ni, materialCount, min, max, positions, normals, colors, mask, uvs, indices };
}

/** A textured GLB's base-colour picture: its bytes and MIME type. */
export function baseColorImage(buf, name = 'glb') {
  const glb = parseGlb(buf, name);
  const tex = glb.json.materials?.[0]?.pbrMetallicRoughness?.baseColorTexture;
  const img = glb.json.images?.[glb.json.textures?.[tex?.index]?.source];
  if (!img || img.bufferView === undefined) fail(name, 'no embedded base colour picture');
  const bv = glb.json.bufferViews[img.bufferView];
  return { bytes: glb.bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength), mime: img.mimeType };
}

/** The shipped WebP of a textured GLB's picture (cwebp, quality WEBP_QUALITY, sharp RGB-to-YUV, no metadata). */
export function webpOf(buf, name = 'glb') {
  const { bytes, mime } = baseColorImage(buf, name);
  if (mime !== 'image/png') fail(name, `base colour picture is ${mime}, expected image/png`);
  const dir = mkdtempSync(join(tmpdir(), 'mlp-'));
  try {
    writeFileSync(join(dir, 'in.png'), bytes);
    execFileSync('cwebp', ['-quiet', '-q', String(WEBP_QUALITY), '-m', '6', '-sharp_yuv', '-metadata', 'none', join(dir, 'in.png'), '-o', join(dir, 'out.webp')]);
    return readFileSync(join(dir, 'out.webp'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function main() {
  const args = process.argv.slice(2);
  const onlyAt = args.indexOf('--only');
  const only = onlyAt >= 0 ? args.splice(onlyAt, 2)[1] : null;
  if (only && !(only in PROPS)) {
    console.error(`--only ${only}: not a prop (${Object.keys(PROPS).join(', ')})`);
    process.exit(2);
  }
  const [src, outArg] = args;
  if (!src) {
    console.error('usage: node scripts/quest/convertProps.mjs <source dir with the GLBs> [out dir]');
    process.exit(2);
  }
  const outDir = resolve(outArg ?? join(import.meta.dirname, '../../src/quest/assets/props'));
  mkdirSync(outDir, { recursive: true });
  let total = 0;
  for (const name of only ? [only] : Object.keys(PROPS)) {
    const buf = readFileSync(join(src, `${name}.glb`));
    const { buf: mlp, summary: s } = convert(buf, name);
    const webp = s.textured ? webpOf(buf, name) : null;
    writeFileSync(join(outDir, `${name}.mlp`), mlp);
    if (webp) writeFileSync(join(outDir, `${name}.webp`), webp);
    total += s.bytes + (webp?.length ?? 0);
    const sha = createHash('sha256').update(buf).digest('hex');
    console.log(
      `${name}.mlp ${s.bytes} B, ${s.vertices} vertices (${s.sourceVertices} in the GLB), ${s.triangles} triangles${s.masked ? `, ${s.masked} masked` : ''}${webp ? `, ${name}.webp ${webp.length} B` : ''}; size ${s.max.map((v, k) => (v - s.min[k]).toFixed(2)).join(' x ')} m; worst error ${(s.worstPositionM * 1000).toFixed(3)} mm, ${((s.worstNormalRad * 180) / Math.PI).toFixed(2)} deg, colour ${s.worstColour.toFixed(4)}${s.textured ? `, UV ${s.worstUv.toExponential(1)}` : ''}; source sha256 ${sha}`,
    );
  }
  console.log(`total ${total} B (converter version ${CONVERTER_VERSION})`);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) main();
