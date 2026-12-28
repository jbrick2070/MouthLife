#!/usr/bin/env node
// Paints the portal's teeth: a molar's fine grooves, and the soft shade beside the neighbours and at the gum.
//
//   node scripts/quest/paintTooth.mjs     (needs `cwebp` and `dwebp`)
//
// The model's own picture is plain white, so the crowns looked like pebbles. All 144 teeth of the flights' portal
// stand the same way in their rings, so their shade is worked out once, from the full model between two others
// in its gum, and kept in the cities' pictures: in the lower half of their alpha, on the crown's round piece
// (rideFar.mjs, CROWN). The upper half is the windows' light, which nothing in that place has.
//
// alpha 1/2 = no shade, 0 = full shade. A shader that reads only the colours sees no change. The pictures' colours
// stay as they are to the byte: only the file's alpha part is written again. Running it again changes nothing.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer';
import { CROWN, crownOf, crownSpot, openKit, readMesh, thin, tileOf } from './rideFar.mjs';

const DIR = join(import.meta.dirname, '../../src/quest/assets/ride');
const CITIES = ['geyser_reef', 'prism_vault', 'lantern_canals', 'accra', 'grand', 'new_orleans', 'orbit_aurora', 'tokyo', 'toronto'];
/** A tooth in its ring, as src/quest/finale/ridePortal.ts stands it there, in metres. */
const RING = { teeth: 12, radius: 4, tooth: 1.75, lean: 0.24, back: 0.12 };
const GUM = { edge: 3.18, rise: 0.34, outside: 4.34, deep: 0.58 };
/** Things farther off than this throw no shade (metres), and how many ways a point looks. */
const REACH = 1.1;
const WAYS = 96;
const DARKEST = 0.45;
const SIDE = CROWN.disc.radius * 2;

/** From the tooth's own places to the ring's, for the tooth `turn` steps along: x outward through the tooth, z toward the player. */
function stand([x, y, z], turn = 0) {
  const [c, s] = [Math.cos(RING.lean), Math.sin(RING.lean)];
  const [up, front] = [(y * c - z * s) * RING.tooth, (y * s + z * c) * RING.tooth];
  const a = (turn / RING.teeth) * Math.PI * 2;
  const [out, side] = [RING.radius - up, -x * RING.tooth];
  return [out * Math.cos(a) - side * Math.sin(a), out * Math.sin(a) + side * Math.cos(a), front - RING.back];
}

/** The gum from one neighbour to the other, as triangles. */
function gumPiece() {
  const out = [];
  const point = (i, j) => {
    const a = ((i / 6 - 1.5) / RING.teeth) * Math.PI * 2;
    const inside = GUM.edge - GUM.rise * Math.sin((a * RING.teeth) / 2) ** 2;
    const b = (j / 10) * Math.PI * 2;
    const r = (inside + GUM.outside) / 2 + ((GUM.outside - inside) / 2) * Math.cos(b);
    return [Math.cos(a) * r, Math.sin(a) * r, GUM.deep * Math.sin(b)];
  };
  for (let i = 0; i < 18; i++) for (let j = 0; j < 10; j++) out.push([point(i, j), point(i + 1, j), point(i, j + 1)], [point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)]);
  return out;
}

/** Triangles as a flat list: a corner and the two edges from it. */
const flat = (tris) => Float64Array.from(tris.flatMap(([a, b, c]) => [...a, ...b.map((x, k) => x - a[k]), ...c.map((x, k) => x - a[k])]));

/** How far along `d` from `p` the first triangle lies, up to `most`; `hit` gets its number and the place on it. */
function shoot(list, p, d, most, hit) {
  let best = most;
  const dx = d[0];
  const dy = d[1];
  const dz = d[2];
  for (let t = 0; t < list.length; t += 9) {
    const fx = list[t + 6];
    const fy = list[t + 7];
    const fz = list[t + 8];
    const px = dy * fz - dz * fy;
    const py = dz * fx - dx * fz;
    const pz = dx * fy - dy * fx;
    const ex = list[t + 3];
    const ey = list[t + 4];
    const ez = list[t + 5];
    const det = ex * px + ey * py + ez * pz;
    if (det > -1e-12 && det < 1e-12) continue;
    const sx = p[0] - list[t];
    const sy = p[1] - list[t + 1];
    const sz = p[2] - list[t + 2];
    const u = (sx * px + sy * py + sz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = sy * ez - sz * ey;
    const qy = sz * ex - sx * ez;
    const qz = sx * ey - sy * ex;
    const v = (dx * qx + dy * qy + dz * qz) / det;
    if (v < 0 || u + v > 1) continue;
    const far = (fx * qx + fy * qy + fz * qz) / det;
    if (far <= 1e-4 || far >= best) continue;
    best = far;
    if (hit) {
      hit.t = t / 9;
      hit.u = u;
      hit.v = v;
    }
  }
  return best;
}

/** `a` smoothed over about `r` pixels, each way in turn; `on` says where the crown is. */
function soften(a, on, r) {
  let from = a;
  for (const step of [1, SIDE]) {
    const to = new Float64Array(a.length);
    for (let i = 0; i < a.length; i++) {
      if (!on[i]) continue;
      let [sum, all] = [0, 0];
      for (let k = -Math.ceil(r * 2.5); k <= r * 2.5; k++) {
        const j = i + k * step;
        if (j < 0 || j >= a.length || !on[j] || (step === 1 && Math.floor(j / SIDE) !== Math.floor(i / SIDE))) continue;
        const w = Math.exp(-(k * k) / (2 * r * r));
        sum += from[j] * w;
        all += w;
      }
      to[i] = sum / all;
    }
    from = to;
  }
  return from;
}

/** The crown's shade on its round piece, 0 (dark) to 1 (none), row by row. */
export async function toothShade(full) {
  await MeshoptSimplifier.ready;
  const crown = crownOf(full);
  const corner = (mesh, i) => [0, 1, 2].map((k) => mesh.pos[mesh.index[i] * 3 + k]);
  const trisOf = (mesh, place) => Array.from({ length: mesh.index.length / 3 }, (_, t) => [0, 1, 2].map((k) => place(corner(mesh, t * 3 + k))));
  const own = flat(trisOf(crown, (p) => p));
  const light = thin(crown, 400, 0.2);
  const round = flat([...[-1, 0, 1].flatMap((turn) => trisOf(light, (p) => stand(p, turn))), ...gumPiece()]);

  const spots = SIDE * SIDE;
  const on = new Uint8Array(spots);
  const open = new Float64Array(spots);
  for (let i = 0; i < spots; i++) {
    // Which way from the crown's heart this pixel lies: crownSpot() backwards.
    const [x, z] = [((i % SIDE) + 0.5) / CROWN.disc.radius - 1, (Math.floor(i / SIDE) + 0.5) / CROWN.disc.radius - 1];
    const out = Math.hypot(x, z);
    const angle = Math.min(out, 1) * CROWN.disc.round;
    const way = [(Math.sin(angle) * x) / (out || 1), Math.cos(angle), (Math.sin(angle) * z) / (out || 1)];
    const hit = {};
    const far = shoot(own, CROWN.heart, way, 9, hit);
    if (far >= 9 || out > 1.04) continue;
    on[i] = 1;
    // The light a point gets: how much of the open air before it is free. Every second one is enough, it is soft.
    if (i % 2 || Math.floor(i / SIDE) % 2) continue;
    const at = CROWN.heart.map((h, k) => h + way[k] * far);
    const n = [0, 1, 2].map((k) => [1 - hit.u - hit.v, hit.u, hit.v].reduce((sum, w, c) => sum + full.nor[crown.index[hit.t * 3 + c] * 3 + k] * w, 0));
    const p = stand(at);
    const tip = stand(at.map((q, k) => q + n[k]));
    const up = tip.map((q, k) => (q - p[k]) / RING.tooth);
    const length = Math.hypot(...up);
    for (let k = 0; k < 3; k++) up[k] /= length;
    const a = Math.abs(up[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
    const s = [up[1] * a[2] - up[2] * a[1], up[2] * a[0] - up[0] * a[2], up[0] * a[1] - up[1] * a[0]];
    const sl = Math.hypot(...s);
    for (let k = 0; k < 3; k++) s[k] /= sl;
    const f = [up[1] * s[2] - up[2] * s[1], up[2] * s[0] - up[0] * s[2], up[0] * s[1] - up[1] * s[0]];
    // Off the lighter copy's surface, which lies a little beside the full one's.
    const start = p.map((q, k) => q + up[k] * 0.03);
    let free = 0;
    for (let w = 0; w < WAYS; w++) {
      const lift = Math.sqrt(1 - (w + 0.5) / WAYS);
      const flatPart = Math.sqrt(1 - lift * lift);
      const turn = w * 2.399963 + i * 0.7;
      const d = [0, 1, 2].map((k) => up[k] * lift + (s[k] * Math.cos(turn) + f[k] * Math.sin(turn)) * flatPart);
      free += shoot(round, start, d, REACH) / REACH;
    }
    open[i] = free / WAYS;
  }
  for (let i = 0; i < spots; i++) open[i] ||= open[i - (i % 2) - (Math.floor(i / SIDE) % 2) * SIDE];
  const air = soften(open, on, 5);
  return { on, shade: Float64Array.from(air, (a, i) => {
    if (!on[i]) return 1;
    const [x, z] = [((i % SIDE) + 0.5) / CROWN.disc.radius - 1, (Math.floor(i / SIDE) + 0.5) / CROWN.disc.radius - 1];
    // Never darker than DARKEST: a dark spot on a tooth would look like a hole in it.
    const air = Math.min(1, Math.max(0, (a - 0.2) / 0.65));
    // The crown comes out of the gum at 0.85 of the round piece: a soft shadow all round seats it there.
    const seat = Math.min(1, Math.max(0, (0.88 - Math.hypot(x, z)) / 0.24));
    return (DARKEST + (1 - DARKEST) * Math.min(air, seat * seat * (3 - 2 * seat))) * (1 - 0.3 * groove(x, z));
  }) };
}

/**
 * The grooves of a molar on the round piece, 0 to 1: a long winding one from side to side, and an arm to the front and
 * one to the back that leave it at two different places. Meeting in one point they would draw a four-pointed star.
 */
function groove(x, z) {
  const line = (along, from, to, off, width) => {
    const ends = Math.min(1, Math.max(0, (along - from) / 0.16)) * Math.min(1, Math.max(0, (to - along) / 0.16));
    return Math.exp(-((off / width) ** 2)) * ends;
  };
  const long = (q) => 0.022 * Math.sin(q * 15 + 0.6);
  return Math.max(
    line(x, -0.3, 0.3, z - long(x), 0.062),
    0.75 * line(z, -0.02, 0.3, x + 0.085, 0.05),
    0.75 * line(-z, -0.02, 0.3, x - 0.075, 0.05),
  );
}

/** A WebP's pixels, row by row, four bytes each. */
function pixels(file) {
  const raw = execFileSync('dwebp', ['-quiet', file, '-pam', '-o', '-'], { maxBuffer: 1 << 26 });
  const at = raw.indexOf('ENDHDR\n') + 7;
  const [width, height] = ['WIDTH', 'HEIGHT'].map((k) => Number(new RegExp(`${k} (\\d+)`).exec(raw.toString('latin1', 0, at))[1]));
  return { width, height, data: Buffer.from(raw.subarray(at)) };
}
/** A WebP file's parts, each with its head. */
function parts(file) {
  const out = [];
  for (let i = 12; i < file.length; ) {
    const size = 8 + file.readUInt32LE(i + 4) + (file.readUInt32LE(i + 4) & 1);
    out.push([file.toString('latin1', i, i + 4), file.subarray(i, i + size)]);
    i += size;
  }
  return out;
}

if (process.argv[1]?.endsWith('paintTooth.mjs')) {
  const temp = mkdtempSync(join(tmpdir(), 'paint-tooth-'));
  try {
    let painted = null;
    const selected = process.argv.slice(2);
    for (const city of selected.length ? selected : CITIES) {
      if (!CITIES.includes(city)) throw new Error('Unknown city ' + city);
      const full = readMesh(openKit(readFileSync(join(DIR, `${city}.mlk`))).find((f) => f.name === CROWN.model).data);
      // The same tooth stands in all cities.
      painted ??= await toothShade(full);
      const [tx, ty] = tileOf(full);
      const file = join(DIR, `${city}.webp`);
      const was = readFileSync(file);
      const { width, height, data } = pixels(file);
      for (let i = 0; i < SIDE * SIDE; i++) {
        if (!painted.on[i]) continue;
        const x = tx + CROWN.disc.x - CROWN.disc.radius + (i % SIDE);
        const y = ty + CROWN.disc.y - CROWN.disc.radius + Math.floor(i / SIDE);
        // In steps of two, which the eye cannot tell and the file is smaller for.
        data[(y * width + x) * 4 + 3] = Math.round(painted.shade[i] * 64) * 2;
      }
      writeFileSync(join(temp, 'in.pam'), Buffer.concat([Buffer.from(`P7\nWIDTH ${width}\nHEIGHT ${height}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n`), data]));
      execFileSync('cwebp', ['-quiet', '-q', '10', '-m', '6', '-exact', '-metadata', 'none', join(temp, 'in.pam'), '-o', join(temp, 'out.webp')]);
      const alpha = parts(readFileSync(join(temp, 'out.webp'))).find(([name]) => name === 'ALPH')[1];
      const body = Buffer.concat(parts(was).map(([name, part]) => (name === 'ALPH' ? alpha : part)));
      const head = Buffer.from('RIFF0000WEBP', 'latin1');
      head.writeUInt32LE(body.length + 4, 4);
      const out = Buffer.concat([head, body]);
      writeFileSync(file, out);
      console.log(`${city}.webp ${was.length} -> ${out.length} B sha256 ${createHash('sha256').update(out).digest('hex')}`);
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
