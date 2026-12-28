#!/usr/bin/env node
// Makes the ending flights' light copies take the light right.
//
//   node scripts/quest/rideFar.mjs [<kit.mlk> ...]     without a name: the six kits in src/quest/assets/ride
//
// ride_atlas.py thins every model for the distance, but a corner that is left keeps the light direction it
// had on the full model. On up to 86% of a thinned wall the light then came from the wrong side, and the
// skyline looked like crumpled glass. For every kit (convertRide.mjs calls this at its end):
//
//   <name>_far      keeps its triangles and its places in the picture and gets new light directions, read
//                   from the full model's surface beside each corner: walls come out flat, balloons round;
//   <name>_mid_far  a second light copy for the middle distance, for the models in MIDDLE, whose far copy
//                   lost too much. It is thinned here from the full model, along the picture's own seams.
//                   The tooth's (CROWN) is its crown alone, for the portal, where the gum hides the rest.
//
// Nothing else in a kit changes, and running it again changes nothing. meshoptimizer comes with another
// package; only this script uses it, never the game.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshoptSimplifier } from 'meshoptimizer';

const HEAD = 48;
const FAR = '_far';
const MID = '_mid_far';
/** The models that get a middle copy, with its triangle count (0: as many as the far copy has). */
export const MIDDLE = {
  glass_tower: 0, bank_tower: 0, stadium: 0, toronto_watertower: 0, tooth_boat: 0,
  no_bridge: 0, no_townhouse: 0, no_townhouse_teal: 0, no_shotgun: 0, neworleans_riverboat: 0,
  tk_neon_a: 0, tk_pagoda: 0, tk_clock: 0,
  ac_gate: 0, ac_palm: 0, ac_lighthouse: 0, ac_miswak: 0,
  gr_crown: 1900, gr_lodge: 1500, gr_skiff: 1050, gr_vents: 1000,
  pv_gate: 1800, pv_lens: 1500, pv_spire: 1050, pv_ferry: 1100,
  lc_college: 2300, lc_row: 1600, lc_bridge: 1900, lc_skipjack: 1300,
  au_wing: 0, au_module: 0, au_cupola: 0,
};
/**
 * The teeth of the flights' portal, 144 of them. The gum hides each one's roots, so its middle copy is the crown
 * alone: rounder than the whole far copy with as many triangles. A crown is a dome, so it lies on the picture as
 * one round piece without a seam, in the white of its own tile; paintTooth.mjs paints its shade there.
 */
export const CROWN = {
  model: 'tooth_hero',
  tris: 300,
  /** The share of the tooth's height that is cut away. The gum covers 0.40 of it all round. */
  from: 0.34,
  /** The point inside the crown that every part of it is seen from. */
  heart: [0, 0.62, 0],
  /** Where it lies in the tooth's tile, in pixels of 512, and how far round from its top it reaches (radians). */
  disc: { x: 88, y: 160, radius: 84, round: 2.45 },
};
/** Above this height a middle copy keeps every triangle: the thinning would take the rings off the pagoda's top (pagoda_top.py). */
const KEEP_ABOVE = { tk_pagoda: 0.735 };
/** Neighbouring faces that lean less than this from each other are shaded as one surface. */
const SMOOTH_DEG = 40;
/** How far from a corner the full model's surface is read, as a share of the model's largest side. */
const READ_REACH = 0.035;
const READ_POINTS = 40000;
const cosOf = (deg) => Math.cos((deg * Math.PI) / 180);

/** A kit's files in their order: [{ name, data }]. */
export function openKit(buf) {
  if (buf.toString('latin1', 0, 4) !== 'MLK1') throw new Error('rideFar: not an MLK1 file');
  const jsonLength = buf.readUInt32LE(4);
  const base = Math.ceil((8 + jsonLength) / 4) * 4;
  return JSON.parse(buf.toString('utf8', 8, 8 + jsonLength)).map((e) => ({ name: e.name, data: Buffer.from(buf.subarray(base + e.offset, base + e.offset + e.bytes)) }));
}

const pad4 = (b) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);

/** The other way round, laid out as convertRide.mjs describes. */
export function packKit(files) {
  const bodies = files.map((f) => pad4(f.data));
  let offset = 0;
  const list = files.map((f, i) => {
    const entry = { name: f.name, offset, bytes: f.data.length };
    offset += bodies[i].length;
    return entry;
  });
  const json = Buffer.from(JSON.stringify(list), 'utf8');
  const head = Buffer.alloc(8);
  head.write('MLK1', 0, 'ascii');
  head.writeUInt32LE(json.length, 4);
  return Buffer.concat([pad4(Buffer.concat([head, json])), ...bodies]);
}

/** Reads a packed model (MLP1, convertProps.mjs): its stored whole numbers, and the positions they stand for. */
export function readMesh(data, name = 'model') {
  if (data.toString('latin1', 0, 4) !== 'MLP1') throw new Error(`rideFar: ${name} is not an MLP1 file`);
  const n = data.readUInt32LE(8);
  const count = data.readUInt32LE(12);
  if (data.readUInt32LE(20) !== 2) throw new Error(`rideFar: ${name} must have picture places and no mask`);
  const min = [24, 28, 32].map((o) => data.readFloatLE(o));
  const max = [36, 40, 44].map((o) => data.readFloatLE(o));
  const spot = new Uint16Array(n * 3);
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const uv = new Uint16Array(n * 2);
  for (let i = 0; i < n * 3; i++) {
    spot[i] = data.readUInt16LE(HEAD + i * 2);
    pos[i] = min[i % 3] + (spot[i] / 65535) * (max[i % 3] - min[i % 3]);
    nor[i] = data.readInt8(HEAD + n * 6 + i) / 127;
  }
  for (let i = 0; i < n * 2; i++) uv[i] = data.readUInt16LE(HEAD + n * 12 + i * 2);
  const at = HEAD + n * 16;
  const index = Uint32Array.from({ length: count }, (_, i) => data.readUInt16LE(at + i * 2));
  return { head: data.subarray(0, HEAD), n, spot, pos, nor, uv, index };
}

/** Packs corners ([full model's vertex, light direction in 1/127 steps]) and triangles in `mesh`'s own number steps. */
function writeMesh(mesh, corners, index) {
  const n = corners.length;
  if (n > 65535) throw new Error('rideFar: too many corners');
  const out = Buffer.alloc(HEAD + n * 16 + index.length * 2);
  mesh.head.copy(out, 0);
  out.writeUInt32LE(n, 8);
  out.writeUInt32LE(index.length, 12);
  corners.forEach(([v, dir], i) => {
    for (let k = 0; k < 3; k++) {
      out.writeUInt16LE(mesh.spot[v * 3 + k], HEAD + i * 6 + k * 2);
      out.writeInt8(dir[k], HEAD + n * 6 + i * 3 + k);
      // The colours are white: the picture carries the colour (convertProps.mjs).
      out[HEAD + n * 9 + i * 3 + k] = 255;
    }
    for (let k = 0; k < 2; k++) out.writeUInt16LE(mesh.uv[v * 2 + k], HEAD + n * 12 + i * 4 + k * 2);
  });
  index.forEach((v, i) => out.writeUInt16LE(v, HEAD + n * 16 + i * 2));
  return out;
}

/** Triangle `t`'s own direction, with its area as the fourth number. */
export function faceOf(mesh, t, out = [0, 0, 0, 0]) {
  const [a, b, c] = [0, 1, 2].map((k) => mesh.index[t * 3 + k] * 3);
  const p = mesh.pos;
  const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
  const w = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
  out[0] = u[1] * w[2] - u[2] * w[1];
  out[1] = u[2] * w[0] - u[0] * w[2];
  out[2] = u[0] * w[1] - u[1] * w[0];
  const length = Math.hypot(out[0], out[1], out[2]);
  out[3] = length / 2;
  if (length > 0) for (let k = 0; k < 3; k++) out[k] /= length;
  return out;
}

/** The full model's surface as points with light directions, in a grid, so a corner can read what lies round it. */
function surfaceOf(full) {
  const tris = full.index.length / 3;
  const faces = Array.from({ length: tris }, (_, t) => faceOf(full, t));
  const area = faces.reduce((sum, f) => sum + f[3], 0);
  const cells = new Map();
  let owed = 0;
  let k = 0;
  for (let t = 0; t < tris; t++) {
    owed += (faces[t][3] / area) * READ_POINTS;
    for (; owed >= 1; owed--) {
      // Spread evenly over the triangle, the same on every run.
      let [a, b] = [(0.5 + ++k * 0.7548776662) % 1, (0.5 + k * 0.5698402910) % 1];
      if (a + b > 1) [a, b] = [1 - a, 1 - b];
      const share = [1 - a - b, a, b];
      const point = [0, 0, 0, 0, 0, 0];
      for (let c = 0; c < 3; c++) {
        const v = full.index[t * 3 + c] * 3;
        for (let j = 0; j < 3; j++) {
          point[j] += full.pos[v + j] * share[c];
          point[3 + j] += full.nor[v + j] * share[c];
        }
      }
      const key = [0, 1, 2].map((j) => Math.floor(point[j] / READ_REACH)).join();
      const cell = cells.get(key);
      if (cell) cell.push(point);
      else cells.set(key, [point]);
    }
  }
  return cells;
}

/** The full model's light direction round a corner, of the surfaces that face much as the corner does. */
function readSurface(cells, at, facing) {
  const sum = [0, 0, 0];
  let weight = 0;
  const [cx, cy, cz] = at.map((x) => Math.floor(x / READ_REACH));
  for (let x = cx - 1; x <= cx + 1; x++) {
    for (let y = cy - 1; y <= cy + 1; y++) {
      for (let z = cz - 1; z <= cz + 1; z++) {
        for (const p of cells.get(`${x},${y},${z}`) ?? []) {
          const near = 1 - ((p[0] - at[0]) ** 2 + (p[1] - at[1]) ** 2 + (p[2] - at[2]) ** 2) / READ_REACH ** 2;
          const alike = p[3] * facing[0] + p[4] * facing[1] + p[5] * facing[2] - 0.6;
          if (near <= 0 || alike <= 0) continue;
          const w = near * near * alike;
          weight += w;
          for (let k = 0; k < 3; k++) sum[k] += p[3 + k] * w;
        }
      }
    }
  }
  const length = Math.hypot(...sum);
  return weight > 0.4 && length > 0 ? sum.map((x) => x / length) : null;
}

/** `mesh` with new light directions and no corner stored twice: its triangles and picture places stay as they are. */
export function relight(mesh, cells, smoothDeg = SMOOTH_DEG) {
  const tris = mesh.index.length / 3;
  const faces = Array.from({ length: tris }, (_, t) => faceOf(mesh, t));
  const spotKey = (v) => `${mesh.spot[v * 3]},${mesh.spot[v * 3 + 1]},${mesh.spot[v * 3 + 2]}`;
  const round = new Map();
  for (let i = 0; i < mesh.index.length; i++) {
    const key = spotKey(mesh.index[i]);
    const list = round.get(key);
    if (list) list.push(i);
    else round.set(key, [i]);
  }
  const smooth = cosOf(smoothDeg);
  const dirs = new Array(mesh.index.length);
  for (const corners of round.values()) {
    // Faces round one spot that lean little from each other are one surface; a wall and its roof are two.
    const group = corners.map((_, i) => i);
    const find = (i) => (group[i] === i ? i : (group[i] = find(group[i])));
    const face = corners.map((c) => faces[Math.floor(c / 3)]);
    for (let i = 0; i < corners.length; i++) {
      for (let j = 0; j < i; j++) {
        if (face[i][0] * face[j][0] + face[i][1] * face[j][1] + face[i][2] * face[j][2] >= smooth) group[find(i)] = find(j);
      }
    }
    const v = mesh.index[corners[0]] * 3;
    const at = [mesh.pos[v], mesh.pos[v + 1], mesh.pos[v + 2]];
    for (let g = 0; g < corners.length; g++) {
      if (find(g) !== g) continue;
      const mine = corners.map((_, i) => i).filter((i) => find(i) === g);
      const sum = [0, 0, 0];
      for (const i of mine) for (let k = 0; k < 3; k++) sum[k] += face[i][k] * face[i][3];
      const length = Math.hypot(...sum);
      const own = length > 0 ? sum.map((x) => x / length) : [...face[g].slice(0, 3)];
      const dir = (cells && readSurface(cells, at, own)) || own;
      const packed = dir.map((x) => Math.round(x * 127));
      for (const i of mine) dirs[corners[i]] = packed;
    }
  }
  const seen = new Map();
  const corners = [];
  const index = Array.from(mesh.index, (v, i) => {
    const key = `${spotKey(v)},${mesh.uv[v * 2]},${mesh.uv[v * 2 + 1]},${dirs[i]}`;
    let id = seen.get(key);
    if (id === undefined) {
      id = corners.length;
      seen.set(key, id);
      corners.push([v, dirs[i]]);
    }
    return id;
  });
  return writeMesh(mesh, corners, index);
}

/** The full model thinned to about `tris` triangles; corners split only for the shading are joined first, so the seams that stay are the picture's. */
export function thin(full, tris, maxError = 0.08, keepAbove = Infinity) {
  const seen = new Map();
  const pick = [];
  const to = new Uint32Array(full.n);
  for (let v = 0; v < full.n; v++) {
    const key = `${full.spot[v * 3]},${full.spot[v * 3 + 1]},${full.spot[v * 3 + 2]},${full.uv[v * 2]},${full.uv[v * 2 + 1]}`;
    let id = seen.get(key);
    if (id === undefined) {
      id = pick.length;
      seen.set(key, id);
      pick.push(v);
    }
    to[v] = id;
  }
  const pos = new Float32Array(pick.length * 3);
  pick.forEach((v, i) => pos.set(full.pos.subarray(v * 3, v * 3 + 3), i * 3));
  const whole = [];
  const rest = [];
  for (let t = 0; t < full.index.length; t += 3) {
    const corners = Array.from(full.index.subarray(t, t + 3), (v) => to[v]);
    (corners.every((v) => pos[v * 3 + 1] > keepAbove) ? whole : rest).push(...corners);
  }
  const [index] = MeshoptSimplifier.simplify(Uint32Array.from(rest), pos, 3, tris * 3, maxError);
  return { ...full, index: Uint32Array.from([...index, ...whole], (v) => pick[v]) };
}

/** Where a point of the tooth lies on the crown's round piece, from the piece's middle, in shares of its radius: over 1 is below the crown. */
export function crownSpot(x, y, z) {
  const [dx, dy, dz] = [x - CROWN.heart[0], y - CROWN.heart[1], z - CROWN.heart[2]];
  const out = Math.atan2(Math.hypot(dx, dz), dy) / CROWN.disc.round / (Math.hypot(dx, dz) || 1);
  return [dx * out, dz * out];
}

/** The left upper corner of a model's own tile in the picture, in pixels. */
export function tileOf(mesh) {
  let [u, v] = [65535, 65535];
  for (let i = 0; i < mesh.n; i++) {
    u = Math.min(u, mesh.uv[i * 2]);
    v = Math.min(v, mesh.uv[i * 2 + 1]);
  }
  return [u, v].map((x) => Math.floor((x / 65535) * 4) * 512);
}

/** The full tooth's crown, open below, with its places on the round piece. */
export function crownOf(full) {
  const [tx, ty] = tileOf(full);
  const uv = new Uint16Array(full.n * 2);
  for (let v = 0; v < full.n; v++) {
    const spot = crownSpot(full.pos[v * 3], full.pos[v * 3 + 1], full.pos[v * 3 + 2]);
    const reach = Math.max(1, Math.hypot(...spot));
    spot.forEach((x, k) => {
      const px = [tx + CROWN.disc.x, ty + CROWN.disc.y][k] + (x / reach) * CROWN.disc.radius;
      uv[v * 2 + k] = Math.round((px / 2048) * 65535);
    });
  }
  const index = [];
  for (let t = 0; t < full.index.length; t += 3) {
    const corners = full.index.subarray(t, t + 3);
    if (corners.some((v) => full.pos[v * 3 + 1] > CROWN.from)) index.push(...corners);
  }
  return { ...full, uv, index: Uint32Array.from(index) };
}

/** A kit (the .mlk file's bytes) with its light copies put right. */
export async function fixFarCopies(kit) {
  await MeshoptSimplifier.ready;
  const files = openKit(kit).filter((f) => !f.name.endsWith(MID));
  const by = new Map(files.map((f) => [f.name, f.data]));
  const out = [];
  for (const { name, data } of files) {
    if (name.endsWith(FAR)) continue;
    const far = by.get(`${name}${FAR}`);
    if (!far) throw new Error(`rideFar: ${name} has no far copy`);
    const full = readMesh(data, name);
    const cells = surfaceOf(full);
    const farMesh = readMesh(far, `${name}${FAR}`);
    out.push({ name, data }, { name: `${name}${FAR}`, data: relight(farMesh, cells) });
    if (name in MIDDLE) out.push({ name: `${name}${MID}`, data: relight(thin(full, MIDDLE[name] || farMesh.index.length / 3, undefined, KEEP_ABOVE[name]), cells) });
    if (name === CROWN.model) out.push({ name: `${name}${MID}`, data: relight(thin(crownOf(full), CROWN.tris, 0.2), cells, 180) });
  }
  return packKit(out);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = join(import.meta.dirname, '../../src/quest/assets/ride');
  const named = process.argv.slice(2);
  const kits = named.length ? named : ['accra', 'grand', 'new_orleans', 'orbit_aurora', 'tokyo', 'toronto'].map((c) => join(dir, `${c}.mlk`));
  for (const file of kits) {
    if (kits.length > 1) {
      // A process each: what the thinning library did before moves its next answer by a few triangles.
      execFileSync(process.execPath, [fileURLToPath(import.meta.url), file], { stdio: 'inherit' });
      continue;
    }
    const kit = await fixFarCopies(readFileSync(file));
    writeFileSync(file, kit);
    console.log(`${basename(file)} ${kit.length} B sha256 ${createHash('sha256').update(kit).digest('hex')}`);
  }
}
