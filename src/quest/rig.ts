// The rig (docs/quest-plan.md §3.1). The city never moves: it stays at identity in cartridge units,
// because every stage shader works in world space. The player's camera rig carries the inverse
// board transform instead, so the city appears as a table-top model, its drawn board 1.1 m across.
//
// Three frames, all right-handed with y up:
// - cartridge (world): the city's own units, x east, z south (the flat game's camera sits at +z
//   looking north, toward -z);
// - room: metres, the made world's frame (Q0's world): floor at y = 0, table top centred over
//   the origin;
// - rig: the camera's parent, standing in the room at `standAt` (the headset origin).
// Room and cartridge axes are parallel (no rotation): the player at the table's south edge looks
// north, as in the flat game. Pure numbers only, so vitest can check it without three.js.

import { CELL_SIZE } from '../config/gameConfig';
import { countAlloc } from './allocCount';
import { SEAT_HEIGHT_MAX_M, SEAT_HEIGHT_MIN_M } from './comfortPrefs';

const TEST_HOOKS = import.meta.env.DEV || import.meta.env.VITE_TEST_BUILD === '1';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Box3Like {
  min: Vec3;
  max: Vec3;
}

export interface TableTop {
  width: number;
  depth: number;
  /** Height of the top surface above the floor, metres. */
  height: number;
}

/** The drawn board's longer horizontal side on the table (gum skirt included). */
export const DRAWN_ACROSS_M = 1.1;
/** Bare wood shown round the drawn board on every side. */
export const TABLE_RIM_M = 0.05;
/** Air between the wood and the lowest drawn point of the city, so the two never fight for depth. */
export const TABLE_CLEARANCE_M = 0.002;

export interface RigFit {
  /** Metres in the room per cartridge unit. */
  metresPerUnit: number;
  /** The rig's uniform scale: cartridge units per room metre. */
  scale: number;
  /** The cartridge point that sits at the table top's centre: the drawn board's middle, on the wood. */
  anchor: Vec3;
  tableHeight: number;
  /** The table top for this city: the drawn board plus the rim on every side. */
  table: TableTop;
  /** The drawn board's size on the table, metres. */
  drawnWidthM: number;
  drawnDepthM: number;
}

/**
 * Fits a city's drawn board (`board`: crowns, ridges and gum skirt, cartridge units) to the table:
 * its longer horizontal side is `DRAWN_ACROSS_M`, its middle sits over the table top's centre, and its
 * lowest point rests just above the wood. The table top is sized to the drawn board plus
 * `TABLE_RIM_M` all round, so nothing overhangs and the wood shows as a rim. The skyline behind it is
 * scenery and may reach past the table's sides.
 */
export function fitTable(board: Box3Like, tableHeight: number, drawnAcrossM = DRAWN_ACROSS_M): RigFit {
  const w = board.max.x - board.min.x;
  const d = board.max.z - board.min.z;
  const s = drawnAcrossM / Math.max(w, d);
  return {
    metresPerUnit: s,
    scale: 1 / s,
    anchor: { x: (board.min.x + board.max.x) / 2, y: board.min.y - TABLE_CLEARANCE_M / s, z: (board.min.z + board.max.z) / 2 },
    tableHeight,
    table: { width: w * s + 2 * TABLE_RIM_M, depth: d * s + 2 * TABLE_RIM_M, height: tableHeight },
    drawnWidthM: w * s,
    drawnDepthM: d * s,
  };
}

/** Where the rig stands for a fit: centred, a step (0.45 m) back from the table's south edge. */
export function standFor(fit: RigFit, rigHeight = 0): Vec3 {
  return { x: 0, y: rigHeight, z: fit.table.depth / 2 + 0.45 };
}

/** A room point (metres) to cartridge units. */
export function roomToCartridge(fit: RigFit, p: Vec3): Vec3 {
  return {
    x: fit.anchor.x + p.x * fit.scale,
    y: fit.anchor.y + (p.y - fit.tableHeight) * fit.scale,
    z: fit.anchor.z + p.z * fit.scale,
  };
}

/** A cartridge point to room metres. */
export function cartridgeToRoom(fit: RigFit, p: Vec3): Vec3 {
  return {
    x: (p.x - fit.anchor.x) * fit.metresPerUnit,
    y: fit.tableHeight + (p.y - fit.anchor.y) * fit.metresPerUnit,
    z: (p.z - fit.anchor.z) * fit.metresPerUnit,
  };
}

/** The slice of a three.js Object3D the rig/table pose needs (kept structural so this file stays three-free). */
interface Placeable {
  position: { set(x: number, y: number, z: number): unknown };
  scale: { setScalar(s: number): unknown };
  rotation?: { set(x: number, y: number, z: number): unknown };
}

/** Where the head stood (reference space, metres) and faced (yaw about y; 0 faces −z) when the table was fitted. */
export interface TableCalibration {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export const DEFAULT_TABLE_CALIB: Readonly<TableCalibration> = { x: 0, y: 0, z: 0, yaw: 0 };

export interface TableRigPose {
  rigPosition: Vec3;
  rigYaw: number;
  rigScale: number;
  roomPosition: Vec3;
  roomYaw: number;
}

/**
 * The rig and room transforms for the table view fitted to `calib` (reference space): the player at
 * `(calib.x, *, calib.z)` facing `calib.yaw` stands at `stand` looking north across the board's centre,
 * while the room (wooden table, floor, sky) stays locked at exact identity alignment over the city.
 * At DEFAULT_TABLE_CALIB (0, 0, 0, 0) this matches `applyRigPose` bit for bit.
 */
export function tableRigPose(fit: RigFit, stand: Vec3, calib: TableCalibration = DEFAULT_TABLE_CALIB): TableRigPose {
  const rigYaw = calib.yaw === 0 ? 0 : -calib.yaw;
  const c = Math.cos(rigYaw);
  const s = Math.sin(rigYaw);
  const base = roomToCartridge(fit, stand);
  const kx = fit.scale * calib.x;
  const kz = fit.scale * calib.z;
  // Ry(rigYaw) * (kx, 0, kz) = (c*kx + s*kz, 0, -s*kx + c*kz)
  const rigPosition: Vec3 = {
    x: base.x - (c * kx + s * kz),
    y: base.y,
    z: base.z - (-s * kx + c * kz),
  };
  // room inside rig counter-rotates by +calib.yaw so room points still land at exact roomToCartridge(fit, q).
  const cr = Math.cos(calib.yaw);
  const sr = Math.sin(calib.yaw);
  const rx = -stand.x;
  const rz = -stand.z;
  const roomPosition: Vec3 = {
    x: (calib.x + (cr * rx + sr * rz)) || 0,
    y: (-stand.y) || 0,
    z: (calib.z + (-sr * rx + cr * rz)) || 0,
  };
  return { rigPosition, rigYaw, rigScale: fit.scale, roomPosition, roomYaw: calib.yaw || 0 };
}

/**
 * Poses the rig (the cameras' parent) and the room inside it: the rig at the stand's cartridge
 * position with the fit's scale, the room offset by minus the stand so its table top lands on the
 * anchor. With a non-zero `calib` (after a table recenter or off-origin entry), places the table in
 * front of the calibrated head while keeping the city at identity.
 */
export function applyRigPose(rig: Placeable, room: Placeable, fit: RigFit, stand: Vec3, calib: TableCalibration = DEFAULT_TABLE_CALIB): void {
  const pose = tableRigPose(fit, stand, calib);
  rig.position.set(pose.rigPosition.x, pose.rigPosition.y, pose.rigPosition.z);
  rig.rotation?.set(0, pose.rigYaw, 0);
  rig.scale.setScalar(pose.rigScale);
  room.position.set(pose.roomPosition.x, pose.roomPosition.y, pose.roomPosition.z);
  room.rotation?.set(0, pose.roomYaw, 0);
}

export interface GridCell {
  gx: number;
  gz: number;
  /** Index into the grid's arrays (`gz * gridW + gx`), as OralSurfaceGrid uses. */
  index: number;
}

/**
 * The surface cell under cartridge (x, z), exactly as OralSurfaceGrid finds it
 * (`Math.floor(x / CELL_SIZE)`). Off the grid is a miss, never clamped: the far edges
 * (x = worldWidth, z = worldDepth) are already outside it, as they are for the sim.
 */
export function cellAt(x: number, z: number, gridW: number, gridH: number): GridCell | null {
  const gx = Math.floor(x / CELL_SIZE);
  const gz = Math.floor(z / CELL_SIZE);
  if (gx < 0 || gz < 0 || gx >= gridW || gz >= gridH) return null;
  return { gx, gz, index: gz * gridW + gx };
}

/** The surface cell under a point on the table (room metres; its height is ignored). */
export function tableCell(fit: RigFit, p: Vec3, gridW: number, gridH: number): GridCell | null {
  const c = roomToCartridge(fit, p);
  return cellAt(c.x, c.z, gridW, gridH);
}

/**
 * Where the preview camera looks and how far back it stands (room metres) to show the board, its
 * gum skirt and the skyline's height. The skyline's width is left out: its sky strips run far past
 * the board on both sides and would shrink the city to a sliver.
 */
export function previewFraming(
  fit: RigFit,
  stage: Box3Like,
  skyline: Box3Like | null,
  vFovDeg: number,
  aspect: number,
): { target: Vec3; distance: number } {
  const lo = cartridgeToRoom(fit, stage.min);
  const hi = cartridgeToRoom(fit, stage.max);
  let top = hi.y;
  let north = lo.z;
  if (skyline) {
    top = Math.max(top, cartridgeToRoom(fit, skyline.max).y);
    north = Math.min(north, cartridgeToRoom(fit, skyline.min).z);
  }
  const min = { x: lo.x, y: fit.tableHeight, z: north };
  const max = { x: hi.x, y: top, z: hi.z };
  // Aim a little below the middle: the board matters more than the sky over the skyline.
  const target = { x: (min.x + max.x) / 2, y: min.y + (max.y - min.y) * 0.3, z: (min.z + max.z) / 2 };
  const radius = Math.hypot(max.x - min.x, max.y - min.y, max.z - min.z) / 2;
  const vHalf = (vFovDeg * Math.PI) / 360;
  const hHalf = Math.atan(Math.tan(vHalf) * aspect);
  const distance = Math.min(3, Math.max(0.6, radius / Math.sin(Math.min(vHalf, hHalf))));
  return { target, distance };
}

// ---- The cab (docs/quest-cockpit.md §1, §2): riding inside HYDRA-1 ----
//
// In the cab the rig carries the player at street level. The headset's reference space (metres) is
// mapped so the calibrated eye (where the head was when the player sat down, `CabCalibration`) lands
// on the seat's eye point in the city, and the calibrated head's facing lands on the cab's heading:
//
//   cartridge = seatEye + Ry(yaw) * scale * (reference - calibratedEye)
//
// so a lean away from the calibrated eye stays a lean, turned with the cab, and a snap turn pivots
// about the seat, never about the room's origin. Only ever a turn about y: no roll, no pitch.

/** Metres per cartridge unit in the cab. Q4 compares 0.8, 1.0 and 1.25 on the headset. */
export const CAB_METRES_PER_UNIT = 1.0;
/** The eye's height above HYDRA-1's seat enamel, metres (raised from 1.0 m for a commanding street view). */
export const CAB_EYE_HEIGHT_M = 1.3;
/** The eye is never closer than this to the terrain under the seat, metres (the hard floor). */
export const CAB_EYE_FLOOR_M = 1.05;
/** How far behind HYDRA-1's centre the seat eye sits along -heading (metres), preserving bristle framing and nose clearance. */
export const CAB_EYE_BACK_M = 0.28;
/** How quickly the eye's height follows the probe's (a first-order low-pass), seconds. */
export const CAB_EYE_TIME_CONSTANT_SEC = 0.18;

/**
 * The cockpit eye's XZ position in cartridge units: `CAB_EYE_BACK_M` behind HYDRA-1's centre along
 * `-headingRad`, keeping the bristles framed between the goal card and dash shelf at the higher eye
 * height while giving the binnacle and headlamps extra clearance from front tooth walls.
 */
export function cabSeatEyeXZ(
  seat: { x: number; z: number },
  headingRad: number,
  metresPerUnit = CAB_METRES_PER_UNIT,
  out: { x: number; z: number } = { x: 0, z: 0 },
): { x: number; z: number } {
  const backUnits = CAB_EYE_BACK_M * cabScale(metresPerUnit);
  out.x = seat.x - Math.cos(headingRad) * backUnits;
  out.z = seat.z - Math.sin(headingRad) * backUnits;
  return out;
}

/** The cab rig's uniform scale: cartridge units per metre. */
export function cabScale(metresPerUnit = CAB_METRES_PER_UNIT): number {
  return 1 / metresPerUnit;
}

/** Where the head was (reference space, metres) and which way it faced (yaw about y; 0 faces −z). */
export interface CabCalibration {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/**
 * Pure D6 seat-height calibration: derives the effective cab calibration from the player's raw
 * seated/standing eye pose (`raw`) and their chosen `seatHeightM` offset (metres, clamped to
 * [SEAT_HEIGHT_MIN_M, SEAT_HEIGHT_MAX_M]). Lowering `calib.y` by `seatHeightM` raises the player's
 * eye in the cockpit by `+seatHeightM` while keeping standing heights (1.1 m, 1.6 m, 1.9 m)
 * identically framed; lean stays measured from `raw`.
 */
export function seatCalibration(raw: Readonly<CabCalibration>, seatHeightM: number): CabCalibration {
  const rawOff = Number.isFinite(seatHeightM) ? seatHeightM : 0;
  const clamped = Math.max(SEAT_HEIGHT_MIN_M, Math.min(SEAT_HEIGHT_MAX_M, rawOff));
  return {
    x: raw.x,
    y: raw.y - clamped,
    z: raw.z,
    yaw: raw.yaw,
  };
}

/**
 * Pure D6 lean distance (metres) measured from the player's raw calibrated head pose (`calibRaw`),
 * never from the seat-height-offset calibration, so adjusting seat height never eats lean margin.
 */
export function cabLeanFromRaw(viewer: Readonly<Vec3>, calibRaw: Readonly<CabCalibration>): number {
  return Math.hypot(viewer.x - calibRaw.x, viewer.y - calibRaw.y, viewer.z - calibRaw.z);
}

/**
 * A heading in the sim's convention (radians; the direction is (cos h, sin h) in x/z, 0 = east, as
 * `probeFacingRad`) as a three.js yaw (rotation about +y; 0 faces −z, north).
 */
export function headingToYaw(headingRad: number): number {
  return -headingRad - Math.PI / 2;
}

/** The unit x/z direction of a heading (sim convention). Writes into `out` when provided. */
export function headingVector(headingRad: number, out?: { x: number; z: number }): { x: number; z: number } {
  const x = Math.cos(headingRad);
  const z = Math.sin(headingRad);
  if (out) {
    out.x = x;
    out.z = z;
    return out;
  }
  if (TEST_HOOKS) countAlloc('headingVector');
  return { x, z };
}

/** The yaw (rotation about +y) a forward direction (x, y, z) faces, ignoring its pitch. */
export function yawOf(forward: Vec3): number {
  return Math.atan2(-forward.x, -forward.z);
}

/** Wraps an angle into (−π, π]. */
export function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

export interface CabRigPose {
  position: Vec3;
  /** Rotation about +y only. */
  yaw: number;
  scale: number;
}

/**
 * The rig's transform that puts the calibrated eye on `seatEye` (cartridge units) facing
 * `headingRad`, at `metresPerUnit`. Writes into `out` when provided.
 */
export function cabRigPose(
  seatEye: Vec3,
  headingRad: number,
  calib: CabCalibration,
  metresPerUnit = CAB_METRES_PER_UNIT,
  out?: CabRigPose,
): CabRigPose {
  const scale = cabScale(metresPerUnit);
  const yaw = headingToYaw(headingRad) - calib.yaw;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  // Ry(yaw) * (scale * calib): x' = c x + s z, z' = −s x + c z.
  const kx = scale * calib.x;
  const ky = scale * calib.y;
  const kz = scale * calib.z;
  const px = seatEye.x - (c * kx + s * kz);
  const py = seatEye.y - ky;
  const pz = seatEye.z - (-s * kx + c * kz);
  if (out) {
    out.position.x = px;
    out.position.y = py;
    out.position.z = pz;
    out.yaw = yaw;
    out.scale = scale;
    return out;
  }
  if (TEST_HOOKS) countAlloc('cabRigPose');
  return {
    position: { x: px, y: py, z: pz },
    yaw,
    scale,
  };
}

/** A reference-space point (metres) through a cab rig pose to cartridge units. */
export function cabToCartridge(pose: CabRigPose, p: Vec3): Vec3 {
  const c = Math.cos(pose.yaw);
  const s = Math.sin(pose.yaw);
  const x = pose.scale * p.x;
  const y = pose.scale * p.y;
  const z = pose.scale * p.z;
  return { x: pose.position.x + c * x + s * z, y: pose.position.y + y, z: pose.position.z - s * x + c * z };
}

/** A cartridge point back to the reference space (metres) of a cab rig pose. */
export function cartridgeToCab(pose: CabRigPose, p: Vec3): Vec3 {
  const c = Math.cos(pose.yaw);
  const s = Math.sin(pose.yaw);
  const dx = p.x - pose.position.x;
  const dz = p.z - pose.position.z;
  return { x: (c * dx - s * dz) / pose.scale, y: (p.y - pose.position.y) / pose.scale, z: (s * dx + c * dz) / pose.scale };
}

/** The slice of a three.js Object3D the cab pose needs. */
interface Turnable extends Placeable {
  rotation: { set(x: number, y: number, z: number): unknown };
}

/** Poses the rig for the cab: only a yaw, never roll or pitch. The room stays at the reference origin. */
export function applyCabPose(rig: Turnable, room: Placeable, pose: CabRigPose): void {
  rig.position.set(pose.position.x, pose.position.y, pose.position.z);
  rig.rotation.set(0, pose.yaw, 0);
  rig.scale.setScalar(pose.scale);
  room.position.set(0, 0, 0);
  room.rotation?.set(0, 0, 0);
}

/**
 * The seat eye's height (cartridge units) for one render frame: low-passed toward the probe's height
 * plus the eye height, then held at least `CAB_EYE_FLOOR_M` above the terrain under the seat
 * (`terrainY`, the sim's own sampler at the seat). `prevY` null (a fresh seat) starts on the target.
 */
export function cabEyeY(prevY: number | null, probeY: number, terrainY: number, dt: number, metresPerUnit = CAB_METRES_PER_UNIT): number {
  const scale = cabScale(metresPerUnit);
  const target = probeY + CAB_EYE_HEIGHT_M * scale;
  const k = 1 - Math.exp(-Math.max(0, dt) / CAB_EYE_TIME_CONSTANT_SEC);
  const y = prevY === null ? target : prevY + (target - prevY) * k;
  return Math.max(y, terrainY + CAB_EYE_FLOOR_M * scale);
}
