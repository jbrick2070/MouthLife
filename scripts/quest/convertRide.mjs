#!/usr/bin/env node
// Turns one city's packed ride models (scripts/quest/ride_atlas.py) into the files the VR ending ships:
// src/quest/assets/ride/<city>.mlk (every model and its light copies, each an MLP1 file) and <city>.webp.
//
//   node scripts/quest/convertRide.mjs <work dir> <city> [out dir] [--only <model>]
//
// --only replaces that model and its far copy in the shipped .mlk; the other models and the picture stay as they are.
//
// The .mlk: "MLK1", uint32 JSON length, the JSON ([{ name, offset, bytes }], offsets from the end of the
// JSON), padding to 4 bytes, then the MLP1 files, each padded to 4. Little-endian.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { convert, parseGlb, readAccessor } from './convertProps.mjs';
import { fixFarCopies, openKit } from './rideFar.mjs';

/** A ride model's triangle cap: flown past once, close up. */
export const RIDE_MAX_TRIANGLES = 8000;

const args = process.argv.slice(2);
const onlyAt = args.indexOf('--only');
const only = onlyAt >= 0 ? args.splice(onlyAt, 2)[1] : null;
const [src, city, outArg] = args;
if (!src || !city) {
  console.error('usage: node scripts/quest/convertRide.mjs <work dir> <city> [out dir] [--only <model>]');
  process.exit(2);
}
const outDir = resolve(outArg ?? join(import.meta.dirname, '../../src/quest/assets/ride'));
mkdirSync(outDir, { recursive: true });
/** Drops slivers the file's number steps would close up (two corners on one spot): they draw nothing. */
function withoutSlivers(buf, name) {
  const glb = parseGlb(buf, name);
  const prim = glb.json.meshes[0].primitives[0];
  const P = readAccessor(glb, prim.attributes.POSITION, name);
  const acc = glb.json.accessors[prim.indices];
  const index = readAccessor(glb, prim.indices, name).values;
  const spot = (i) => [0, 1, 2].map((k) => Math.round(((P.values[i * 3 + k] - P.min[k]) / (P.max[k] - P.min[k])) * 65535)).join();
  const kept = [];
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [spot(index[t]), spot(index[t + 1]), spot(index[t + 2])];
    if (a !== b && b !== c && a !== c) kept.push(index[t], index[t + 1], index[t + 2]);
  }
  const at = (glb.json.bufferViews[acc.bufferView].byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const bin = Buffer.from(glb.bin);
  if (acc.componentType !== 5123 && acc.componentType !== 5125) throw new Error(`convertRide: ${name} has index type ${acc.componentType}`);
  kept.forEach((v, i) => (acc.componentType === 5123 ? bin.writeUInt16LE(v, at + i * 2) : bin.writeUInt32LE(v, at + i * 4)));
  // The index count sits in the JSON chunk, so the file is put together again round the new one.
  acc.count = kept.length;
  const text = Buffer.from(JSON.stringify(glb.json), 'utf8');
  const json = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const chunk = (type, body) => {
    const head = Buffer.alloc(8);
    head.writeUInt32LE(body.length, 0);
    head.write(type, 4, 'latin1');
    return Buffer.concat([head, body]);
  };
  const body = Buffer.concat([chunk('JSON', json), chunk('BIN\0', bin)]);
  const top = Buffer.alloc(12);
  top.write('glTF', 0, 'ascii');
  top.writeUInt32LE(2, 4);
  top.writeUInt32LE(12 + body.length, 8);
  const out = Buffer.concat([top, body]);
  return out;
}

const pad4 = (b) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
const shipped = only ? new Map(openKit(readFileSync(join(outDir, `${city}.mlk`))).map((f) => [f.name, f.data])) : null;
if (only && !(shipped.has(only) && shipped.has(`${only}_far`))) throw new Error(`convertRide: ${city}.mlk has no ${only}`);
// The playable mouth's shapes come without a picture: their colours are a baked shade (scripts/quest/mouth_shapes.py).
// With --only the shipped model says which it is (its picture-places flag): ride_atlas.py --only writes no picture.
const atlas = join(src, `${city}_atlas.png`);
const pictured = shipped ? (shipped.get(only).readUInt32LE(20) & 2) !== 0 : existsSync(atlas);
const list = [];
const bodies = [];
let offset = 0;
const names = shipped ? [...shipped.keys()] : readdirSync(src).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4));
for (const name of names.sort()) {
  const kept = shipped && name !== only && name !== `${only}_far` ? shipped.get(name) : null;
  if (kept) {
    list.push({ name, offset, bytes: kept.length });
    bodies.push(pad4(kept));
    offset += bodies.at(-1).length;
    continue;
  }
  const { buf, summary } = convert(withoutSlivers(readFileSync(join(src, `${name}.glb`)), name), name, { texture: pictured, cap: RIDE_MAX_TRIANGLES });
  list.push({ name, offset, bytes: buf.length });
  bodies.push(pad4(buf));
  offset += bodies.at(-1).length;
  console.log(`${name}: ${summary.triangles} triangles, ${summary.vertices} vertices`);
}
const json = Buffer.from(JSON.stringify(list), 'utf8');
const head = Buffer.alloc(8);
head.write('MLK1', 0, 'ascii');
head.writeUInt32LE(json.length, 4);
const packed = Buffer.concat([pad4(Buffer.concat([head, json])), ...bodies]);
// The flights' light copies get their own light directions, some a middle copy too. The mouth's teeth, the kit
// without a picture, are shaded by the game and bring the originals' own.
const kit = pictured ? await fixFarCopies(packed) : packed;
writeFileSync(join(outDir, `${city}.mlk`), kit);
const sha = (b) => createHash('sha256').update(b).digest('hex');
console.log(`${city}.mlk ${kit.length} B sha256 ${sha(kit)}`);
if (pictured) {
  const webp = join(outDir, `${city}.webp`);
  if (!only) execFileSync('cwebp', ['-quiet', '-q', '86', '-m', '6', '-sharp_yuv', '-exact', '-metadata', 'none', atlas, '-o', webp]);
  console.log(`${city}.webp ${readFileSync(webp).length} B sha256 ${sha(readFileSync(webp))}`);
}
