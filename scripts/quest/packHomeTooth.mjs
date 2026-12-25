#!/usr/bin/env node
// Packs Home's prize tooth, the lower first molar with five cusps that scripts/quest/prize_tooth.py cuts from its
// original, with its colours and soft shade worked out per vertex:
//
//   node scripts/quest/packHomeTooth.mjs
//
// It has no picture: each vertex gets a colour by height (pearl crown, warm neck, ivory roots) times how much sky
// it sees, found by casting rays at the tooth itself.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { convert, parseGlb, readAccessor } from './convertProps.mjs';

const root = resolve(import.meta.dirname, '../..');
const SOURCE = join(root, 'assets-src/vr/models/tooth_prize.glb');
const OUT = join(root, 'src/quest/assets/vr/vr_home_tooth.mlp');
const RAYS = 160;
/** Shade from farther than this (the tooth is 1 tall) does not count. */
const REACH = 0.7;

const glb = parseGlb(readFileSync(SOURCE), 'tooth_prize');
const prim = glb.json.meshes[0].primitives[0];
const P = readAccessor(glb, prim.attributes.POSITION);
const N = readAccessor(glb, prim.attributes.NORMAL);
const I = readAccessor(glb, prim.indices);

// Triangles as a corner and two edges, for the ray test.
const tri = new Float64Array(I.count * 3);
for (let i = 0; i < I.count; i += 3) {
  for (let k = 0; k < 3; k++) {
    const a = P.values[I.values[i] * 3 + k];
    tri[i * 3 + k] = a;
    tri[i * 3 + 3 + k] = P.values[I.values[i + 1] * 3 + k] - a;
    tri[i * 3 + 6 + k] = P.values[I.values[i + 2] * 3 + k] - a;
  }
}

/** The nearest hit along a ray, or Infinity. */
function hit(ox, oy, oz, dx, dy, dz) {
  let best = Infinity;
  for (let t = 0; t < tri.length; t += 9) {
    const e1x = tri[t + 3], e1y = tri[t + 4], e1z = tri[t + 5];
    const e2x = tri[t + 6], e2y = tri[t + 7], e2z = tri[t + 8];
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const sx = ox - tri[t], sy = oy - tri[t + 1], sz = oz - tri[t + 2];
    const u = (sx * px + sy * py + sz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = (dx * qx + dy * qy + dz * qz) / det;
    if (v < 0 || u + v > 1) continue;
    const d = (e2x * qx + e2y * qy + e2z * qz) / det;
    if (d > 1e-5 && d < best) best = d;
  }
  return best;
}

/** How open the sky is above a vertex: 1 on a free bump, less in a groove or between the roots. */
function openness(i) {
  const n = [0, 1, 2].map((k) => N.values[i * 3 + k]);
  const len = Math.hypot(...n);
  const [nx, ny, nz] = n.map((v) => v / len);
  const side = Math.abs(ny) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let tx = side[1] * nz - side[2] * ny, ty = side[2] * nx - side[0] * nz, tz = side[0] * ny - side[1] * nx;
  const tl = Math.hypot(tx, ty, tz);
  tx /= tl; ty /= tl; tz /= tl;
  const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
  const o = [0, 1, 2].map((k) => P.values[i * 3 + k] + [nx, ny, nz][k] * 0.006);
  let open = 0;
  for (let r = 0; r < RAYS; r++) {
    // Spread evenly, more toward the normal, turned by the golden angle.
    const s = Math.sqrt((r + 0.5) / RAYS);
    const a = r * 2.399963;
    const x = Math.cos(a) * s, y = Math.sin(a) * s, z = Math.sqrt(1 - s * s);
    const d = hit(o[0], o[1], o[2], tx * x + bx * y + nx * z, ty * x + by * y + ny * z, tz * x + bz * y + nz * z);
    open += d >= REACH ? 1 : Math.sqrt(d / REACH) * 0.6;
  }
  return open / RAYS;
}

const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// Linear colours.
const PEARL = [0.94, 0.96, 1.0];
const NECK = [1.0, 0.87, 0.7];
const ROOT = [0.93, 0.74, 0.5];
const TIP = [0.78, 0.55, 0.36];
/** What little light reaches a groove is the night sky's. */
const SHADE = [0.1, 0.13, 0.27];

const colours = new Float32Array(P.count * 3);
for (let i = 0; i < P.count; i++) {
  const [x, y, z] = [0, 1, 2].map((k) => P.values[i * 3 + k]);
  // The edge of the enamel is a wavy line round the neck.
  const h = y + 0.022 * Math.sin(Math.atan2(z, x) * 4 + 0.6);
  let c = mix(TIP, ROOT, smooth(0.0, 0.2, h));
  c = mix(c, NECK, smooth(0.3, 0.44, h));
  c = mix(c, PEARL, smooth(0.45, 0.56, h));
  const open = openness(i);
  const lit = smooth(0.22, 0.9, open);
  const shaded = c.map((v, k) => v * (SHADE[k] + (1 - SHADE[k]) * lit));
  colours.set(shaded, i * 3);
}

// One small GLB in memory, so the converter checks and writes it like every other prop.
const parts = [Float32Array.from(P.values), Float32Array.from(N.values), colours, Uint32Array.from(I.values)];
const bin = Buffer.concat(parts.map((p) => Buffer.from(p.buffer, p.byteOffset, p.byteLength)));
let at = 0;
const bufferViews = parts.map((p) => ({ buffer: 0, byteOffset: (at += p.byteLength) - p.byteLength, byteLength: p.byteLength }));
const json = Buffer.from(
  JSON.stringify({
    asset: { version: '2.0' },
    buffers: [{ byteLength: bin.length }],
    bufferViews,
    accessors: [
      { bufferView: 0, componentType: 5126, count: P.count, type: 'VEC3', min: P.min, max: P.max },
      { bufferView: 1, componentType: 5126, count: P.count, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: P.count, type: 'VEC3' },
      { bufferView: 3, componentType: 5125, count: I.count, type: 'SCALAR' },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 }, indices: 3 }] }],
    nodes: [{ mesh: 0 }],
  }),
);
const padded = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
const head = Buffer.alloc(20);
head.writeUInt32LE(0x46546c67, 0);
head.writeUInt32LE(2, 4);
head.writeUInt32LE(28 + padded.length + bin.length, 8);
head.writeUInt32LE(padded.length, 12);
head.writeUInt32LE(0x4e4f534a, 16);
const binHead = Buffer.alloc(8);
binHead.writeUInt32LE(bin.length, 0);
binHead.writeUInt32LE(0x004e4942, 4);
const { buf, summary } = convert(Buffer.concat([head, padded, binHead, bin]), 'vr_home_tooth', { cap: 3000 });
writeFileSync(OUT, buf);
console.log(`vr_home_tooth.mlp ${buf.length} B, ${summary.vertices} vertices, ${summary.triangles} triangles, sha256 ${createHash('sha256').update(buf).digest('hex')}`);
