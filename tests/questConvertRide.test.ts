import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { decodeMlp } from '../scripts/quest/convertProps.mjs';
// @ts-expect-error: a plain script, no types
import { openKit } from '../scripts/quest/rideFar.mjs';

const ROOT = resolve(__dirname, '..');
const RIDE = join(ROOT, 'src/quest/assets/ride');
const work = mkdtempSync(join(tmpdir(), 'convert-ride-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

interface Mesh {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array;
  min: number[];
  max: number[];
}

/** A packed textured model as the GLB ride_atlas.py would hand over: positions, normals, picture places. */
function glbOf(mesh: Mesh): Buffer {
  const parts = [mesh.positions, mesh.normals, mesh.uvs, mesh.indices].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength));
  const bufferViews: { buffer: number; byteOffset: number; byteLength: number }[] = [];
  let at = 0;
  const bin = Buffer.concat(
    parts.map((p) => {
      bufferViews.push({ buffer: 0, byteOffset: at, byteLength: p.length });
      const padded = Buffer.concat([p, Buffer.alloc((4 - (p.length % 4)) % 4)]);
      at += padded.length;
      return padded;
    }),
  );
  const n = mesh.positions.length / 3;
  const text = JSON.stringify({
    asset: { version: '2.0' },
    bufferViews,
    accessors: [
      { bufferView: 0, componentType: 5126, count: n, type: 'VEC3', min: mesh.min, max: mesh.max },
      { bufferView: 1, componentType: 5126, count: n, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: n, type: 'VEC2' },
      { bufferView: 3, componentType: 5123, count: mesh.indices.length, type: 'SCALAR' },
    ],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
  });
  const json = Buffer.from(text + ' '.repeat((4 - (text.length % 4)) % 4));
  const chunk = (type: number, body: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32LE(body.length, 0);
    head.writeUInt32LE(type, 4);
    return Buffer.concat([head, body]);
  };
  const body = Buffer.concat([chunk(0x4e4f534a, json), chunk(0x004e4942, bin)]);
  const top = Buffer.alloc(12);
  top.write('glTF', 0, 'ascii');
  top.writeUInt32LE(2, 4);
  top.writeUInt32LE(12 + body.length, 8);
  return Buffer.concat([top, body]);
}

describe('convertRide.mjs --only', () => {
  it('replaces one textured model in a work folder that holds no city picture (the recipe in pagoda_top.py)', () => {
    const src = join(work, 'src');
    const out = join(work, 'out');
    mkdirSync(src);
    mkdirSync(out);
    for (const f of ['tokyo.mlk', 'tokyo.webp']) copyFileSync(join(RIDE, f), join(out, f));
    const before = new Map<string, Buffer>(openKit(readFileSync(join(out, 'tokyo.mlk'))).map((f: { name: string; data: Buffer }) => [f.name, f.data]));
    for (const name of ['tk_pagoda', 'tk_pagoda_far']) writeFileSync(join(src, `${name}.glb`), glbOf(decodeMlp(before.get(name)!, name) as unknown as Mesh));
    const run = spawnSync(process.execPath, [join(ROOT, 'scripts/quest/convertRide.mjs'), src, 'tokyo', out, '--only', 'tk_pagoda'], { encoding: 'utf8' });
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    const after: { name: string; data: Buffer }[] = openKit(readFileSync(join(out, 'tokyo.mlk')));
    expect(after.map((f) => f.name)).toEqual([...before.keys()]);
    for (const f of after) {
      // Still a textured model (flag 2), and every other model byte for byte as shipped.
      expect(f.data.readUInt32LE(20) & 2, f.name).toBe(2);
      if (!f.name.startsWith('tk_pagoda')) expect(f.data.equals(before.get(f.name)!), f.name).toBe(true);
    }
    expect(readFileSync(join(out, 'tokyo.webp')).equals(readFileSync(join(RIDE, 'tokyo.webp')))).toBe(true);
  }, 60000);
});
