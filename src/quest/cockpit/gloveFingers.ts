// The pilot gloves' fingers. The glove is one stiff model of a flat hand, so its fingers are bent here, on the
// CPU, in the glove's own buffers: morph targets or a skinned mesh would each cost a shader program.
// Nothing is worked out while a hand keeps its pose, and a frame allocates nothing.

import * as THREE from 'three';

/** What the fingers do: at rest, closed (on a control, or with the grip), the index finger out, or together at the fingertips. */
export type GlovePose = 'open' | 'grip' | 'point' | 'hold';

/** The glove model's own units in metres (it is 15.5 cm long), and how far it moves down to put the palm at the origin. */
export const GLOVE_SCALE_M = 0.155;
export const GLOVE_DROP_M = 0.036;

/** How long the fingers take from one pose to the next, seconds. */
export const GLOVE_BEND_SEC = 0.09;

/**
 * Each pose's turns, in degrees from the model's own flat hand. The four fingers from the index to the little
 * one, each at its knuckle, its middle and its last joint (more curls it into the palm). Then the thumb: in
 * under the palm, down, and its two joints. Last, in metres, how the glove sits on a controller (to the right
 * of a right hand, up, back): a little low and back, so it stays off the cards, and with the index finger
 * out, its tip on the very point that presses the buttons.
 */
const POSES: Readonly<Record<GlovePose, readonly number[]>> = {
  open: [4, 12, 10, /**/ 8, 14, 12, /**/ 11, 16, 12, /**/ 14, 18, 14, /**/ 6, 4, 6, 8, /**/ 0, -0.01, 0.028],
  grip: [44, 62, 24, /**/ 46, 62, 24, /**/ 48, 62, 26, /**/ 52, 60, 28, /**/ 30, 14, 14, 22, /**/ 0, -0.01, 0.028],
  point: [-12, -24, -40, /**/ 50, 72, 34, /**/ 54, 72, 34, /**/ 58, 70, 36, /**/ 34, 16, 20, 26, /**/ 0.0163, -0.0076, 0.0102],
  hold: [14, 22, 14, /**/ 18, 24, 14, /**/ 24, 30, 16, /**/ 30, 34, 18, /**/ 22, 8, 2, 0, /**/ 0, -0.01, 0.028],
};
const NUMBERS = POSES.open.length;
const SEAT = NUMBERS - 3;
/** How far a controller's glove that holds something sits from the grip: right, up, back, in the hand's own axes, metres. */
export const HOLD_SEAT = new THREE.Vector3().fromArray(POSES.hold, SEAT);

/** The four fingers' joints in the glove's metres, (y, z): the knuckle, the middle and the last one. */
const JOINTS = [
  [[0.0095, -0.0215], [0.0045, -0.0465], [-0.0075, -0.06]],
  [[0.012, -0.0215], [0.006, -0.052], [-0.0055, -0.0665]],
  [[0.01, -0.0215], [0.0045, -0.049], [-0.007, -0.0635]],
  [[0.0055, -0.0195], [0, -0.0405], [-0.0095, -0.053]],
] as const;
/** Between one finger and the next: x at the web, and how far the gap leans over by the fingertips. */
const GAPS = [[-0.0095, 0.0028], [0.0103, 0.0035], [0.0268, 0.0075]] as const;
/** The thumb's joints, from the wrist out. */
const THUMB = [[-0.0245, -0.004, 0.0235], [-0.0375, -0.0135, -0.001], [-0.0385, -0.0205, -0.0165]] as const;
const THUMB_FINGER = 4;

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const THUMB_AXIS = new THREE.Vector3(0.15, 1, 0).normalize();

interface FingerRig {
  readonly mirror: 1 | -1;
  /** The glove's metres as this geometry's: scaled, then moved up and back. */
  readonly fit: { readonly scale: number; readonly y: number; readonly z: number };
  /** The vertices that move, whose finger each is on, and how far it follows that finger's three joints (0 to 1 each). */
  readonly vertex: Uint16Array;
  readonly finger: Uint8Array;
  readonly follow: Float32Array;
  /** Where they are, and their normals, on the model's own flat right hand. */
  readonly place: Float32Array;
  readonly normal: Float32Array;
  /** The turns the fingers set out from, and as they are now. */
  readonly from: Float32Array;
  readonly now: Float32Array;
  pose: GlovePose | null;
  done: number;
}

const rigs = new WeakMap<THREE.BufferGeometry, FingerRig>();

/** 0 up to `from`, 1 from `to` on, smooth between; either way round. */
function ramp(from: number, to: number, x: number): number {
  const k = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return k * k * (3 - 2 * k);
}

/** How far a point of the flat right hand follows each joint of its finger, written into `out`; returns the finger. */
function followOf(x: number, y: number, z: number, out: number[]): number {
  let finger = THUMB_FINGER;
  if (x < -0.0255 && z < 0.036 && z > -0.04 && !(z < -0.026 && y > -0.004)) {
    // The edge of the back of the hand, above the thumb, stays where it is.
    out[0] = ramp(0.034, 0.014, z) * ramp(-0.0235, -0.0295, x) * ramp(0.01, -0.002, y);
    out[1] = ramp(0.0035, -0.0045, z);
    out[2] = ramp(-0.013, -0.02, z);
  } else {
    const along = Math.max(0, Math.min(1, (-0.028 - z) / 0.045));
    finger = 0;
    for (const [at, lean] of GAPS) if (x > at + lean * along) finger++;
    const [knuckle, middle, last] = JOINTS[finger];
    out[0] = ramp(-knuckle[1] - 0.003, -knuckle[1] + 0.0065, -z);
    // The fingers already droop a little, so their outer joints are cut at a slant.
    out[1] = ramp(-middle[1] - 0.0035, -middle[1] + 0.0035, -z + 0.45 * (middle[0] - y));
    out[2] = ramp(-last[1] - 0.003, -last[1] + 0.003, -z + 0.8 * (last[0] - y));
  }
  out[1] = Math.min(out[0], out[1]);
  out[2] = Math.min(out[1], out[2]);
  return finger;
}

/**
 * Gives a glove's geometry fingers that bend. It must be the glove model's, in its vertex order (more may
 * follow); it stays flat until `bendFingers`. `mirrored`: a left hand. `fit`: how the glove's own metres
 * (15.5 cm long, the origin in the palm) were scaled and then moved, if they were.
 */
export function addFingers(geometry: THREE.BufferGeometry, mirrored: boolean, fit: FingerRig['fit'] = { scale: 1, y: 0, z: 0 }): void {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const nor = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const mirror = mirrored ? -1 : 1;
  const vertex: number[] = [];
  const finger: number[] = [];
  const follow: number[] = [];
  const place: number[] = [];
  const normal: number[] = [];
  const f = [0, 0, 0];
  for (let i = 0; i < pos.count; i++) {
    const x = (pos.getX(i) * mirror) / fit.scale;
    const y = (pos.getY(i) - fit.y) / fit.scale;
    const z = (pos.getZ(i) - fit.z) / fit.scale;
    const which = followOf(x, y, z, f);
    if (f[0] <= 0) continue;
    vertex.push(i);
    finger.push(which);
    follow.push(f[0], f[1], f[2]);
    place.push(x, y, z);
    normal.push(nor.getX(i) * mirror, nor.getY(i), nor.getZ(i));
  }
  pos.setUsage(THREE.DynamicDrawUsage);
  nor.setUsage(THREE.DynamicDrawUsage);
  rigs.set(geometry, {
    mirror,
    fit,
    vertex: Uint16Array.from(vertex),
    finger: Uint8Array.from(finger),
    follow: Float32Array.from(follow),
    place: Float32Array.from(place),
    normal: Float32Array.from(normal),
    from: new Float32Array(NUMBERS),
    now: new Float32Array(NUMBERS),
    pose: null,
    done: 1,
  });
}

/**
 * One frame: bends the fingers on toward `pose` (all the way within GLOVE_BEND_SEC; a longer `dt` puts them
 * there at once). True when they moved. A geometry without fingers, the built-in mitten, is left alone.
 */
export function bendFingers(geometry: THREE.BufferGeometry, pose: GlovePose, dt: number): boolean {
  const rig = rigs.get(geometry);
  if (!rig) return false;
  if (rig.pose !== pose) {
    rig.pose = pose;
    rig.from.set(rig.now);
    rig.done = 0;
  }
  if (rig.done >= 1) return false;
  rig.done = Math.min(1, rig.done + Math.max(0, dt) / GLOVE_BEND_SEC);
  const k = ramp(0, 1, rig.done);
  const to = POSES[pose];
  for (let i = 0; i < NUMBERS; i++) rig.now[i] = rig.from[i] + (to[i] - rig.from[i]) * k;
  writeFingers(rig, geometry);
  return true;
}

/** Moves a glove that stands on a controller's grip to where a hand sits on it. Call it once the glove is placed. */
export function seatOnController(mesh: THREE.Mesh): void {
  const rig = rigs.get(mesh.geometry);
  if (!rig) return;
  mesh.translateX(rig.now[SEAT] * rig.mirror);
  mesh.translateY(rig.now[SEAT + 1]);
  mesh.translateZ(rig.now[SEAT + 2]);
}

const turns = Array.from({ length: 15 }, () => new THREE.Matrix4());
const nextTurn = new THREE.Matrix4();
const pivot = new THREE.Vector3();

/** A turn of `degrees` round the axis through (x, y, z), written into `out`. */
function turnRound(out: THREE.Matrix4, x: number, y: number, z: number, axis: THREE.Vector3, degrees: number): THREE.Matrix4 {
  out.makeRotationAxis(axis, THREE.MathUtils.degToRad(degrees));
  pivot.set(x, y, z).applyMatrix4(out);
  return out.setPosition(x - pivot.x, y - pivot.y, z - pivot.z);
}

function writeFingers(rig: FingerRig, geometry: THREE.BufferGeometry): void {
  const a = rig.now;
  for (let f = 0; f < THUMB_FINGER; f++) {
    for (let j = 0; j < 3; j++) {
      const at = JOINTS[f][j];
      const turn = turns[f * 3 + j];
      // Curling takes the fingertips down and back: a turn the other way about x. Each joint carries the next.
      turnRound(turn, 0, at[0], at[1], X, -a[f * 3 + j]);
      if (j > 0) turn.premultiply(turns[f * 3 + j - 1]);
    }
  }
  const [base, middle, last] = THUMB;
  const t = THUMB_FINGER * 3;
  turnRound(turns[t], base[0], base[1], base[2], Y, -a[t]).multiply(turnRound(nextTurn, base[0], base[1], base[2], X, -a[t + 1]));
  turnRound(turns[t + 1], middle[0], middle[1], middle[2], THUMB_AXIS, -a[t + 2]).premultiply(turns[t]);
  turnRound(turns[t + 2], last[0], last[1], last[2], THUMB_AXIS, -a[t + 3]).premultiply(turns[t + 1]);

  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const nor = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const p = pos.array;
  const n = nor.array;
  const { mirror, fit, vertex, finger, follow, place, normal } = rig;
  for (let i = 0; i < vertex.length; i++) {
    const o = i * 3;
    const px = place[o];
    const py = place[o + 1];
    const pz = place[o + 2];
    const qx = normal[o];
    const qy = normal[o + 1];
    const qz = normal[o + 2];
    const still = 1 - follow[o];
    let x = px * still;
    let y = py * still;
    let z = pz * still;
    let u = qx * still;
    let v = qy * still;
    let w = qz * still;
    for (let j = 0; j < 3; j++) {
      // What follows this joint and not the next one out.
      const part = follow[o + j] - (j < 2 ? follow[o + j + 1] : 0);
      if (part <= 0) continue;
      const e = turns[finger[i] * 3 + j].elements;
      x += part * (e[0] * px + e[4] * py + e[8] * pz + e[12]);
      y += part * (e[1] * px + e[5] * py + e[9] * pz + e[13]);
      z += part * (e[2] * px + e[6] * py + e[10] * pz + e[14]);
      u += part * (e[0] * qx + e[4] * qy + e[8] * qz);
      v += part * (e[1] * qx + e[5] * qy + e[9] * qz);
      w += part * (e[2] * qx + e[6] * qy + e[10] * qz);
    }
    const k = vertex[i] * 3;
    p[k] = x * fit.scale * mirror;
    p[k + 1] = y * fit.scale + fit.y;
    p[k + 2] = z * fit.scale + fit.z;
    const len = Math.sqrt(u * u + v * v + w * w) || 1;
    n[k] = (u / len) * mirror;
    n[k + 1] = v / len;
    n[k + 2] = w / len;
  }
  pos.needsUpdate = true;
  nor.needsUpdate = true;
}

/** The cuff's end on the flat right hand: its middle, how wide and how high it is, metres. */
const CUFF = { x: 0.0047, y: 0.0051, halfW: 0.0337, halfH: 0.0312 } as const;
/** The ring round it and the plate that closes it: metres out from the cuff's edge, z, and which colour. */
const RING = [
  [-0.0006, 0.0654, 'trim'], [0.0028, 0.067, 'trim'], [0.0039, 0.0722, 'trim'], [0.0026, 0.078, 'trim'], [-0.0016, 0.0806, 'trim'], [-0.0056, 0.0796, 'lip'],
  [-0.0056, 0.0796, 'plate'], [-0.0074, 0.0778, 'plate'],
] as const;
const RING_SEGMENTS = 14;
/** Colours over the ring's one clean aqua spot of the glove's picture. */
const RING_COLORS = { trim: [1, 1, 1], lip: [0.62, 0.66, 0.72], plate: [0.07, 0.035, 0.09] } as const;
const RING_UV = { u: 0.4629, v: 0.7676 } as const;

/** The ring that finishes the cuff, to merge after the glove's own geometry (position, normal, colour, uv). */
export function cuffRing(mirrored: boolean): THREE.BufferGeometry {
  const s = mirrored ? -1 : 1;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (const [out, z, color] of RING) {
    for (let i = 0; i <= RING_SEGMENTS; i++) {
      const a = (i / RING_SEGMENTS) * Math.PI * 2;
      pos.push(s * (CUFF.x + Math.cos(a) * (CUFF.halfW + out)), CUFF.y + Math.sin(a) * (CUFF.halfH + out), z);
      col.push(...RING_COLORS[color]);
    }
  }
  const row = RING_SEGMENTS + 1;
  const quad = (a: number, b: number, c: number) => (mirrored ? idx.push(a, c, b) : idx.push(a, b, c));
  for (let r = 0; r + 1 < RING.length; r++) {
    // Two rows in the same place only change the colour.
    if (RING[r][1] === RING[r + 1][1]) continue;
    for (let i = 0; i < RING_SEGMENTS; i++) {
      const a = r * row + i;
      quad(a, a + 1, a + row);
      quad(a + 1, a + row + 1, a + row);
    }
  }
  const centre = pos.length / 3;
  pos.push(s * CUFF.x, CUFF.y, RING[RING.length - 1][1]);
  col.push(...RING_COLORS.plate);
  for (let i = 0; i < RING_SEGMENTS; i++) quad((RING.length - 1) * row + i, (RING.length - 1) * row + i + 1, centre);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill([RING_UV.u, RING_UV.v]).flat(), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
