import * as THREE from 'three';
import { HOME_BALLOON } from '../../../config/homeBalloon';
import { BALLOON_PAINTS, finaleBalloonShape } from './finaleBalloon';
import type { ModelMesh } from './modelFile';

/**
 * What flies past Home's Earth: the game's balloon with one of its own molars in the basket, a face on the tooth and,
 * around the holidays, a red hat. Two meshes with painted corners, so two draws. In the balloon shape's own units
 * until the end, then scaled so that basket to crown of the balloon is one unit, its middle at 0.
 *
 * The tooth is wider than the little basket of the ending's balloons and needs head room under the mouth, so the
 * basket here is wider and hangs lower, on longer ropes. The envelope is the shared one, unchanged.
 */

/** How much lower the basket hangs, and how much wider it is. */
const DROP = 0.45;
const WIDE = 1.7;
/** The envelope's width, and the tooth's share of it. */
const ENVELOPE_WIDE = 1.6;
export const TOOTH_SHARE = 0.45;
const rimTop = (drop: number): number => -1.23 - drop;
const bottom = (drop: number): number => -1.56 - drop;
const TOP = 0.98;
/** The share of the tooth that is down in the basket. */
const SUNK = 0.3;

const ENAMEL = 0xe6dfcd;
const INK = 0x422006;
const GLINT = 0xf2e6c8;
const CHEEK = 0xe58a8f;
const HAT_RED = 0xc22a32;
const CREAM = 0xe8d9b8;

interface Painted {
  position: number[];
  normal: number[];
  color: number[];
}

const painted = (): Painted => ({ position: [], normal: [], color: [] });

function corner(out: Painted, at: ArrayLike<number>, normal: ArrayLike<number>, color: THREE.Color): void {
  out.position.push(at[0], at[1], at[2]);
  out.normal.push(normal[0], normal[1], normal[2]);
  out.color.push(color.r, color.g, color.b);
}

/** A three.js shape, painted one colour. */
function add(out: Painted, shape: THREE.BufferGeometry, hex: number): void {
  const flat = shape.index ? shape.toNonIndexed() : shape;
  const color = new THREE.Color(hex);
  const p = flat.attributes.position;
  const n = flat.attributes.normal;
  for (let i = 0; i < p.count; i++) corner(out, [p.getX(i), p.getY(i), p.getZ(i)], [n.getX(i), n.getY(i), n.getZ(i)], color);
  if (flat !== shape) flat.dispose();
  shape.dispose();
}

function addBalloon(out: Painted, drop: number): void {
  const paints = BALLOON_PAINTS.map((hex, i) => new THREE.Color(i < 2 ? HOME_BALLOON.colors[i] : hex));
  for (const c of finaleBalloonShape()) {
    let [x, y, z] = c.at;
    // the basket, its rim, and the ropes' lower ends
    if (c.paint >= 4 || (c.paint === 3 && y < -1.1)) {
      x *= WIDE;
      z *= WIDE;
      y -= drop;
    }
    corner(out, [x, y, z], c.normal, paints[c.paint]);
  }
}

/** How far the tooth's front reaches at (x, y). */
type Front = (x: number, y: number) => number;
/** A part of the picture plane: from (x0, y0) to (x1, y1). */
type Box = readonly [x0: number, y0: number, x1: number, y1: number];

/** Puts the molar in the basket; returns its top, and what tells how far its front reaches anywhere within a box. */
function addTooth(out: Painted, molar: ModelMesh, rim: number, light: number): { frontWithin: (box: Box) => Front; top: number } {
  const size = (TOOTH_SHARE * ENVELOPE_WIDE) / (molar.max[0] - molar.min[0]);
  const tall = (molar.max[1] - molar.min[1]) * size;
  const foot = rim - SUNK * tall;
  const at = new Float32Array(molar.vertexCount * 3);
  for (let i = 0; i < molar.vertexCount; i++) {
    at[i * 3] = (molar.positions[i * 3] - (molar.min[0] + molar.max[0]) / 2) * size;
    at[i * 3 + 1] = foot + (molar.positions[i * 3 + 1] - molar.min[1]) * size;
    at[i * 3 + 2] = (molar.positions[i * 3 + 2] - (molar.min[2] + molar.max[2]) / 2) * size;
  }
  const enamel = new THREE.Color(ENAMEL).multiplyScalar(light);
  const color = new THREE.Color();
  for (const i of molar.indices) {
    // the file's colours are the grooves' baked shade
    color.setRGB(enamel.r * molar.colors[i * 3], enamel.g * molar.colors[i * 3 + 1], enamel.b * molar.colors[i * 3 + 2]);
    corner(out, at.subarray(i * 3, i * 3 + 3), molar.normals.subarray(i * 3, i * 3 + 3), color);
  }
  const frontWithin = ([x0, y0, x1, y1]: Box): Front => {
    // Only the front triangles there: the whole tooth, searched for every corner of the face, takes many frames.
    const near: number[] = [];
    for (let t = 0; t < molar.indices.length; t += 3) {
      const [a, b, c] = [molar.indices[t] * 3, molar.indices[t + 1] * 3, molar.indices[t + 2] * 3];
      if (Math.max(at[a + 2], at[b + 2], at[c + 2]) <= 0) continue;
      if (Math.max(at[a], at[b], at[c]) < x0 || Math.min(at[a], at[b], at[c]) > x1) continue;
      if (Math.max(at[a + 1], at[b + 1], at[c + 1]) < y0 || Math.min(at[a + 1], at[b + 1], at[c + 1]) > y1) continue;
      near.push(a, b, c);
    }
    return (x, y) => reach(at, near, x, y);
  };
  return { frontWithin, top: foot + tall };
}

/** How far the foremost of these triangles (three places in `at` each) reaches at (x, y). */
function reach(at: Float32Array, near: readonly number[], x: number, y: number): number {
  let best = 0;
  for (let t = 0; t < near.length; t += 3) {
    const a = near[t];
    const b = near[t + 1];
    const c = near[t + 2];
    const d = (at[b + 1] - at[c + 1]) * (at[a] - at[c]) + (at[c] - at[b]) * (at[a + 1] - at[c + 1]);
    if (Math.abs(d) < 1e-9) continue;
    const u = ((at[b + 1] - at[c + 1]) * (x - at[c]) + (at[c] - at[b]) * (y - at[c + 1])) / d;
    const v = ((at[c + 1] - at[a + 1]) * (x - at[c]) + (at[a] - at[c]) * (y - at[c + 1])) / d;
    if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
    best = Math.max(best, u * at[a + 2] + v * at[b + 2] + (1 - u - v) * at[c + 2]);
  }
  return best;
}

/** The face, laid on the tooth's front: two dark oval eyes with a glint, a smile and rosy cheeks, as in the finale. */
function addFace(out: Painted, frontWithin: (box: Box) => Front, rim: number): void {
  const toPlayer = [0, 0, 1];
  const eyes = rim + 0.245;
  const front = frontWithin([-0.27, eyes - 0.14, 0.27, eyes + 0.075]);
  const on = (x: number, y: number, lift: number): number[] => [x, y, front(x, y) + lift];
  const oval = (x: number, y: number, rx: number, ry: number, lift: number, hex: number): void => {
    const color = new THREE.Color(hex);
    const SIDES = 10;
    const ring = (share: number) =>
      Array.from({ length: SIDES }, (_, i) => {
        const a = (i / SIDES) * 2 * Math.PI;
        return on(x + Math.cos(a) * rx * share, y + Math.sin(a) * ry * share, lift);
      });
    const middle = on(x, y, lift);
    const inner = ring(0.55);
    const outer = ring(1);
    for (let i = 0; i < SIDES; i++) {
      const next = (i + 1) % SIDES;
      for (const p of [middle, inner[i], inner[next], inner[i], outer[i], outer[next], inner[i], outer[next], inner[next]]) corner(out, p, toPlayer, color);
    }
  };
  for (const side of [-1, 1]) {
    oval(side * 0.12, eyes, 0.052, 0.072, 0.03, INK);
    oval(side * 0.12 - 0.014, eyes + 0.024, 0.018, 0.022, 0.042, GLINT);
    oval(side * 0.22, eyes - 0.105, 0.045, 0.032, 0.026, CHEEK);
  }
  const ink = new THREE.Color(INK);
  const STEPS = 10;
  const smile = (off: number) =>
    Array.from({ length: STEPS + 1 }, (_, i) => {
      const a = (1.2 + (0.6 * i) / STEPS) * Math.PI;
      const r = 0.13 + off;
      return on(Math.cos(a) * r, eyes + 0.03 + Math.sin(a) * r, 0.032);
    });
  const upper = smile(-0.018);
  const lower = smile(0.018);
  for (let i = 0; i < STEPS; i++) {
    for (const p of [upper[i], lower[i], lower[i + 1], upper[i], lower[i + 1], upper[i + 1]]) corner(out, p, toPlayer, ink);
  }
}

/** A soft red cone whose tip flops over to one side, with a cream band and pompom. */
function addHat(out: Painted, top: number): void {
  const base = top - 0.07;
  /** The middle of each ring (x, y) and its radius, from the band to the tip. */
  const spine: [number, number, number][] = [
    [0, 0, 0.21], [0.01, 0.1, 0.15], [0.05, 0.19, 0.1], [0.13, 0.23, 0.065], [0.22, 0.19, 0.035], [0.27, 0.11, 0.012],
  ];
  const SIDES = 12;
  const ring = (k: number, i: number) => {
    const [x, y, r] = spine[k];
    const [px, py] = spine[Math.max(0, k - 1)];
    const [nx, ny] = spine[Math.min(spine.length - 1, k + 1)];
    const lean = Math.atan2(nx - px, ny - py); // the ring stands square to the spine
    const a = (i / SIDES) * 2 * Math.PI;
    const out1 = [Math.cos(a) * Math.cos(lean), -Math.cos(a) * Math.sin(lean), Math.sin(a)];
    return { at: [x + out1[0] * r, base + y + out1[1] * r, out1[2] * r], normal: out1 };
  };
  const red = new THREE.Color(HAT_RED);
  for (let k = 0; k < spine.length - 1; k++) {
    for (let i = 0; i < SIDES; i++) {
      const [a, b, c, d] = [ring(k, i), ring(k + 1, i), ring(k + 1, i + 1), ring(k, i + 1)];
      for (const p of [a, b, c, a, c, d]) corner(out, p.at, p.normal, red);
    }
  }
  const band = new THREE.TorusGeometry(0.205, 0.042, 6, 18);
  band.rotateX(Math.PI / 2);
  band.translate(0, base + 0.01, 0);
  add(out, band, CREAM);
  const pompom = new THREE.IcosahedronGeometry(0.065, 1);
  pompom.translate(0.28, base + 0.09, 0);
  add(out, pompom, CREAM);
}

/** Turns every triangle to face the way its corners' normals point: only front faces are drawn. */
function faceOut({ position: p, normal: n, color }: Painted): void {
  for (let t = 0; t < p.length; t += 9) {
    const [ux, uy, uz] = [p[t + 3] - p[t], p[t + 4] - p[t + 1], p[t + 5] - p[t + 2]];
    const [vx, vy, vz] = [p[t + 6] - p[t], p[t + 7] - p[t + 1], p[t + 8] - p[t + 2]];
    const along = (uy * vz - uz * vy) * (n[t] + n[t + 3] + n[t + 6]) + (uz * vx - ux * vz) * (n[t + 1] + n[t + 4] + n[t + 7]) + (ux * vy - uy * vx) * (n[t + 2] + n[t + 5] + n[t + 8]);
    if (along >= 0) continue;
    for (const list of [p, n, color]) for (let i = t + 3; i < t + 6; i++) [list[i], list[i + 3]] = [list[i + 3], list[i]];
  }
}

function geometry(out: Painted, low: number): THREE.BufferGeometry {
  faceOut(out);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(out.normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(out.color, 3));
  const size = 1 / (TOP - low);
  g.translate(0, -(TOP + low) / 2, 0);
  g.scale(size, size, size);
  g.computeBoundingSphere();
  return g;
}

/** Half the balloon's width, when it is one unit tall. */
export const HOME_BALLOON_HALF_WIDTH = (ENVELOPE_WIDE / 2) / (TOP - bottom(DROP));

/**
 * The balloon with its tooth and face, and the hat apart (it comes and goes with the date). A headset sees it from
 * below and under another light: it asks for more room under the mouth (`drop`) and a lighter tooth (`light`).
 */
export function buildHomeBalloonShapes(molar: ModelMesh, drop = DROP, light = 1): { body: THREE.BufferGeometry; hat: THREE.BufferGeometry } {
  const body = painted();
  addBalloon(body, drop);
  const tooth = addTooth(body, molar, rimTop(drop), light);
  addFace(body, tooth.frontWithin, rimTop(drop));
  const hat = painted();
  addHat(hat, tooth.top);
  return { body: geometry(body, bottom(drop)), hat: geometry(hat, bottom(drop)) };
}
