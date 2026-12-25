// Where the toothbrush stands on the street, seen from the cab: one pose for its bristles, its head, the
// boom's end and the sweep arc, so they always move as one brush. Only how the brush is drawn: what gets
// clean is the sim's own fan ahead of HYDRA-1, and nothing here touches it.
//
// - The ground is read from the meshes the street is drawn with, not from the sim's height: the drawn
//   crowns have grooves and a rolled edge the sim does not know, and flat triangles between their corners.
//   With the sim's height the bristles would miss the enamel by more than 5 cm in one pose out of five.
// - The head follows the mean ground under its own footprint at once (a brush that trails the ground by
//   70 ms is 17 cm off on a slope at full speed) and each bristle reaches the ground below it. What can
//   jump is eased: the turn toward a new driving direction, the tilt, the press of a scrub and the lean of
//   the bristles over 70 ms, the arm's reach over 150 ms, and the hop over a steep ridge of gum (BRUSH.hop).
// - No hover: a brush at work stays on the teeth.
//
// No allocation per frame.

import * as THREE from 'three';
import { TUFT_LOCAL_OFFSETS } from '../scrubFeel';

/** The brush's measures (cartridge units, which are the cab's metres, and radians). */
export const BRUSH = {
  /** The middle of the bristles, ahead of HYDRA-1's centre. */
  reach: 1.12,
  /** A bristle's length from the head to its tip, standing on the enamel. */
  bristle: 0.31,
  /** The tips stand this deep in the enamel, so the bristles meet it all round and no light shows under them. */
  sink: 0.026,
  /** How much shorter the bristles are while the brush is pressed on to scrub. */
  press: 0.04,
  /** The small circles of a scrub: how far to the side and ahead, and how many a second. */
  stroke: { side: 0.034, ahead: 0.022, perSec: 2.4 },
  /**
   * The boom is an arm: where the street ahead rises the brush comes nearer, by this share of the rise, and
   * where it falls it reaches farther, so the pilot sees it between the goal card and the dash on hills too
   * (at a fixed reach the card hid most of the head in one pose out of six). No nearer than `near`, or the
   * bristles would sink below the pilot's view, and always inside the fan the sim cleans (1.75 units).
   */
  arm: { share: 0.8, near: 0.8, far: 1.45, easeSec: 0.15 },
  /** Riding, the tips drag behind their roots: the lean for each unit a second, and the most (radians). */
  drag: { perSpeed: 0.032, most: 0.24 },
  /** Each bristle gives this much to reach the ground under it (shares of its length). */
  give: { least: 0.45, most: 1.3 },
  /** The brush leaves HYDRA-1's own ground height by at most this. */
  maxLift: 0.75,
  /**
   * How fast it goes up and down against HYDRA-1 (units a second). Every slope of the teeth is slower, so there
   * it changes nothing; over the steep gum between two teeth, at full speed, the brush would fly up and down
   * by a third of a metre from one frame to the next, right in front of the pilot.
   */
  hop: 4,
  maxPitch: THREE.MathUtils.degToRad(20),
  maxRoll: THREE.MathUtils.degToRad(16),
  /** Where the slope is felt, from the middle of the head: ahead and behind, and to each side. */
  feel: { ahead: 0.16, side: 0.24 },
  easeSec: 0.07,
} as const;

/** The ground's height at a place on the board (cartridge units). */
export type Ground = (x: number, z: number) => number;

/** The height of a flat grid's own triangles (a PlaneGeometry laid down and shaped, as the crowns and the gum are). */
export function gridGround(geometry: THREE.PlaneGeometry): Ground {
  const cols = geometry.parameters.widthSegments;
  const rows = geometry.parameters.heightSegments;
  const row = cols + 1;
  const at = geometry.getAttribute('position').array;
  const x0 = at[0];
  const z0 = at[2];
  const perX = cols / (at[cols * 3] - x0);
  const perZ = rows / (at[row * rows * 3 + 2] - z0);
  return (x, z) => {
    const u = Math.min(cols - 1e-6, Math.max(0, (x - x0) * perX));
    const v = Math.min(rows - 1e-6, Math.max(0, (z - z0) * perZ));
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fu = u - i;
    const fv = v - j;
    const k = (j * row + i) * 3 + 1;
    const a = at[k];
    const b = at[k + row * 3];
    const c = at[k + row * 3 + 3];
    const d = at[k + 3];
    // PlaneGeometry cuts each cell from b to d.
    return fu + fv <= 1 ? a + (d - a) * fu + (b - a) * fv : c + (b - c) * (1 - fu) + (d - c) * (1 - fv);
  };
}

/**
 * The street as it is drawn: the crowns or, where it stands higher, the gum round them. `board` is the
 * stage group as CartridgeMeshBuilder built it. Null for a board made another way (the Museum Arch).
 */
export function drawnStreet(board: THREE.Object3D): Ground | null {
  const grids: Ground[] = [];
  for (const o of board.children) {
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (g?.type === 'PlaneGeometry') grids.push(gridGround(g as THREE.PlaneGeometry));
  }
  if (grids.length !== 2) return null;
  const [crowns, gum] = grids;
  return (x, z) => Math.max(crowns(x, z), gum(x, z));
}

/** What the brush goes by this frame. */
export interface BrushDrive {
  /** HYDRA-1: its place, the ground's height there, and its heading (the sim's: 0 looks along +x). */
  x: number;
  y: number;
  z: number;
  facing: number;
  /** The cab's own heading: the brush turns with it at once. */
  heading: number;
  /** How far the brushing hand has moved the brush along the ground: ahead, and to the right. */
  ahead: number;
  side: number;
  scrubbing: boolean;
  /** The picture's clock (seconds), for the scrub's small circles. */
  nowSec: number;
  /** Under Reduce Motion the brush is placed at once, and only follows. */
  reducedMotion: boolean;
}

/**
 * The brushing hand's move in the cab (x to the right, y up, z back, metres) as a move of the brush along the
 * street. The bristles stay on the ground, so a hand that brushes up and down strokes ahead and back.
 */
export function handOnStreet(sway: Readonly<{ x: number; y: number; z: number }> | null, metresPerUnit: number, out: Pick<BrushDrive, 'ahead' | 'side'>): void {
  out.side = sway ? sway.x / metresPerUnit : 0;
  out.ahead = sway ? Math.max(-0.2, Math.min(0.35, 0.6 * sway.y - sway.z)) / metresPerUnit : 0;
}

const clamp = (v: number, most: number): number => Math.max(-most, Math.min(most, v));
const turnBetween = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export class BrushPose {
  /** The street under the middle of the bristles, in the world. */
  readonly foot = new THREE.Vector3();
  /** HYDRA-1's own centre this frame: the sim's brush cleans a fan ahead of it. */
  readonly from = new THREE.Vector3();
  /** The middle of the bristles at their roots, in the world: the head stands here. */
  readonly root = new THREE.Vector3();
  /** The brush's turn: x ahead, y up out of the street, z to the right. */
  readonly turn = new THREE.Quaternion();
  /** The bristles' length now, before each one's own share. */
  length: number = BRUSH.bristle;
  /** How far the bristles lean back from the way the brush is going, ahead and to the right (radians). */
  readonly drag = { ahead: 0, side: 0 };
  /** Each bristle's own length as a share of BRUSH.bristle. */
  readonly bristles = new Float32Array(TUFT_LOCAL_OFFSETS.length).fill(1);
  /** The heading the brush is drawn at. */
  yaw = 0;
  private off = 0;
  private arm: number = BRUSH.reach;
  private pitch = 0;
  private roll = 0;
  private pressed = 0;
  private lift = 0;
  private lastX = Number.NaN;
  private lastZ = Number.NaN;
  private readonly euler = new THREE.Euler(0, 0, 0, 'YZX');
  private readonly ahead = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly right = new THREE.Vector3();

  /** Stands the brush on `ground` for this frame. A frame with no time in it (a held picture) places it at once. */
  step(d: Readonly<BrushDrive>, ground: Ground, dt: number): this {
    const k = d.reducedMotion || !(dt > 0) ? 1 : 1 - Math.exp(-dt / BRUSH.easeSec);
    const off = turnBetween(d.facing - d.heading);
    this.off = turnBetween(this.off + turnBetween(off - this.off) * k);
    this.pressed += ((d.scrubbing ? 1 : 0) - this.pressed) * k;

    // Scrubbing, the brush makes small circles on the tooth; a hand that brushes for itself needs none.
    const own = d.reducedMotion ? 0 : this.pressed * Math.max(0, 1 - Math.hypot(d.ahead, d.side) / 0.1);
    const turn = d.nowSec * Math.PI * 2 * BRUSH.stroke.perSec;
    const out = d.heading + this.off;
    const rise = ground(d.x + Math.cos(out) * BRUSH.reach, d.z + Math.sin(out) * BRUSH.reach) - d.y;
    const arm = Math.max(BRUSH.arm.near, Math.min(BRUSH.arm.far, BRUSH.reach - rise * BRUSH.arm.share));
    this.arm += (arm - this.arm) * (d.reducedMotion || !(dt > 0) ? 1 : 1 - Math.exp(-dt / BRUSH.arm.easeSec));
    // The hand swings the brush round HYDRA-1's nose, so its neck stays in line with the boom.
    const reach = this.arm + d.ahead + Math.cos(turn) * BRUSH.stroke.ahead * own;
    const yaw = out + (d.side + Math.sin(turn) * BRUSH.stroke.side * own) / reach;
    this.yaw = yaw;
    const fx = Math.cos(yaw);
    const fz = Math.sin(yaw);
    const x = d.x + fx * reach;
    const z = d.z + fz * reach;

    const A = BRUSH.feel.ahead;
    const S = BRUSH.feel.side;
    const front = ground(x + fx * A, z + fz * A);
    const back = ground(x - fx * A, z - fz * A);
    const right = ground(x - fz * S, z + fx * S);
    const left = ground(x + fz * S, z - fx * S);
    const mean = (ground(x, z) * 2 + front + back + right + left) / 6;
    this.pitch += (clamp(Math.atan2(front - back, 2 * A), BRUSH.maxPitch) - this.pitch) * k;
    this.roll += (clamp(Math.atan2(left - right, 2 * S), BRUSH.maxRoll) - this.roll) * k;
    // The first frame, a jump to another place and a frame with no time in it are no ride: placed at once.
    const riding = !d.reducedMotion && dt > 0 && Math.hypot(d.x - this.lastX, d.z - this.lastZ) < 1;
    const lift = clamp(mean - d.y, BRUSH.maxLift);
    this.lift = riding ? this.lift + clamp(lift - this.lift, BRUSH.hop * dt) : lift;
    this.foot.set(x, d.y + this.lift, z);
    this.from.set(d.x, d.y, d.z);

    // The drag goes by HYDRA-1's own way over the street.
    let vx = 0;
    let vz = 0;
    if (riding) {
      vx = (d.x - this.lastX) / dt;
      vz = (d.z - this.lastZ) / dt;
    }
    this.lastX = d.x;
    this.lastZ = d.z;
    this.drag.ahead += (clamp((vx * fx + vz * fz) * BRUSH.drag.perSpeed, BRUSH.drag.most) - this.drag.ahead) * k;
    this.drag.side += (clamp((vz * fx - vx * fz) * BRUSH.drag.perSpeed, BRUSH.drag.most) - this.drag.side) * k;
    this.turn.setFromEuler(this.euler.set(this.roll, -yaw, this.pitch, 'YZX'));

    this.ahead.set(1, 0, 0).applyQuaternion(this.turn);
    this.up.set(0, 1, 0).applyQuaternion(this.turn);
    this.right.set(0, 0, 1).applyQuaternion(this.turn);
    this.length = BRUSH.bristle - BRUSH.press * this.pressed;
    this.root.copy(this.foot).addScaledVector(this.up, this.length);
    // Which way a bristle goes from its root, for each unit down out of the head: the drag takes its tip back.
    const leanAhead = -Math.tan(this.drag.ahead);
    const leanSide = -Math.tan(this.drag.side);
    const wx = this.ahead.x * leanAhead + this.right.x * leanSide - this.up.x;
    const wy = this.ahead.y * leanAhead + this.right.y * leanSide - this.up.y;
    const wz = this.ahead.z * leanAhead + this.right.z * leanSide - this.up.z;
    for (let i = 0; i < TUFT_LOCAL_OFFSETS.length; i++) {
      const o = TUFT_LOCAL_OFFSETS[i];
      const dx = o.x - BRUSH.reach;
      const rx = this.root.x + this.ahead.x * dx + this.right.x * o.z;
      const ry = this.root.y + this.ahead.y * dx + this.right.y * o.z;
      const rz = this.root.z + this.ahead.z * dx + this.right.z * o.z;
      // How far down the ground is. The ground is asked twice, the second time where the tip then stands: a
      // bristle does not hang straight down on a slope, and the grooves are as narrow as the brush.
      let down = this.length;
      for (let ask = 0; ask < 2; ask++) down += (ground(rx + wx * down, rz + wz * down) - ry - wy * down) / wy;
      this.bristles[i] = Math.max(BRUSH.give.least, Math.min(BRUSH.give.most, (down + BRUSH.sink) / BRUSH.bristle));
    }
    return this;
  }
}
