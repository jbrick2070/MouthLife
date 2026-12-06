// The rig (docs/quest-plan.md §3.1). The city never moves: it stays at identity in cartridge units,
// because every stage shader works in world space. The player's camera rig carries the inverse
// board transform instead, so the city appears as a table-top model about a metre across.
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

/** The longer side of a board on the table, when the table leaves room for it. */
export const TABLE_TARGET_ACROSS_M = 1.0;
/** Air between the wood and the lowest drawn point of the city, so the two never fight for depth. */
export const TABLE_CLEARANCE_M = 0.002;

export interface CityExtents {
  worldWidth: number;
  worldDepth: number;
  /** The lowest y of anything drawn on the board (the gum skirt's foot), cartridge units. */
  floorY: number;
}

export interface RigFit {
  /** Metres in the room per cartridge unit. */
  metresPerUnit: number;
  /** The rig's uniform scale: cartridge units per room metre. */
  scale: number;
  /** The cartridge point that sits at the table top's centre. */
  anchor: Vec3;
  tableHeight: number;
  boardWidthM: number;
  boardDepthM: number;
}

/**
 * Fits the whole board (0..worldWidth by 0..worldDepth) onto the table top: its longer side is
 * `TABLE_TARGET_ACROSS_M` unless the table's width or depth is smaller, and it never overhangs either.
 * The board's lowest drawn point rests just above the wood. The gum skirt drawn round the board and
 * the skyline behind it are scenery and may reach past the table's edges.
 */
export function fitTable(ext: CityExtents, table: TableTop): RigFit {
  const s = Math.min(
    TABLE_TARGET_ACROSS_M / Math.max(ext.worldWidth, ext.worldDepth),
    table.width / ext.worldWidth,
    table.depth / ext.worldDepth,
  );
  return {
    metresPerUnit: s,
    scale: 1 / s,
    anchor: { x: ext.worldWidth / 2, y: ext.floorY - TABLE_CLEARANCE_M / s, z: ext.worldDepth / 2 },
    tableHeight: table.height,
    boardWidthM: ext.worldWidth * s,
    boardDepthM: ext.worldDepth * s,
  };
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

/** The rig's transform in the scene for a rig standing at `standAt` in the room. */
export function rigPose(fit: RigFit, standAt: Vec3): { position: Vec3; scale: number } {
  return { position: roomToCartridge(fit, standAt), scale: fit.scale };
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
