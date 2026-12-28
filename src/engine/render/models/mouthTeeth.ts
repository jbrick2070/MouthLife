import * as THREE from 'three';
import { SKYLINE_PROP_PLACE } from '../../../config/citySkylineGeometry';
import type { ModelMesh } from './modelFile';
import { buildAlleyWalls, sampleTerrainHeight } from '../../physics/CollisionSystem';
import type { AABB2D, WorldCartridge } from '../../types';
import { computeToothSeamsX } from '../toothSeams';

/**
 * The Home and brushing mouth's sculpted teeth (scripts/web-models/exportTeeth.py). Each takes the exact place and
 * size of the crown it stands in for, so tapping, brushing and the brush's path stay as they were. Until they are
 * here, and on a device where a file fails, the mouth keeps its built-up crowns.
 */

export type ToothModelName = 'incisor' | 'canine' | 'premolar' | 'molar';
export type ToothModels = ReadonlyMap<ToothModelName, ModelMesh>;

/** Where one crown stands, in the arch's own space. */
export interface CrownPlace {
  model: ToothModelName;
  /** Keep the shader's original tooth number when the stage is packed west to east. */
  toothId?: number;
  x: number;
  y: number;
  z: number;
  halfW: number;
  halfD: number;
  halfH: number;
  /** Radians about +y; the model's lip side (+z) faces out. */
  yaw: number;
  /** The Brush-Along quadrant, as the enamel shader reads it. */
  encodedQuad: number;
}

/** A stage wall's crowns: their foot under the ground beside them, and their whole height. */
const WALL_FOOT = 0.75;
const WALL_TALL = 2.95;

/** Change the crown height above its buried foot. Keep the collision footprint. */
export function flatWallScale(c: WorldCartridge, wall: AABB2D): number {
  if (c.hostId === 'geyser_reef') {
    if (wall.maxX - wall.minX > 2 * (wall.maxZ - wall.minZ)) return 0.5;
    for (const { endpointA: a, endpointB: b, width } of c.interdentalAlleys) {
      // Only the two flanking teeth at each crossing, never the divider.
      if (wall.minX <= Math.min(a.x, b.x) || wall.maxX >= Math.max(a.x, b.x)) continue;
      if (wall.minZ === a.z + width / 2 || wall.maxZ === a.z - width / 2) return 0.32;
    }
    return 1;
  }
  const canals = c.hostId === 'lantern_canals';
  if (!canals && c.hostId !== 'prism_vault') return 1;
  // Match each lock by its inside face. The wings trail across the north landing.
  for (const { endpointA: a, endpointB: b, width } of c.interdentalAlleys) {
    if (a.x !== b.x || wall.minZ <= Math.min(a.z, b.z) || wall.maxZ >= Math.max(a.z, b.z)) continue;
    if (wall.maxX === a.x - width / 2 || wall.minX === a.x + width / 2) return 0.36;
  }
  return canals ? 0.65 : 1;
}

/** The teeth behind the board, where the gum meets the city: low, so the landmarks stand clear above them. */
const RIM = { out: 0.95, foot: 0.8, tall: 1.95, tallEnds: 2.15, deep: 1.8, wide: 2.5 } as const;
/** The vertex green of a crown no plaque reaches: the stage's shader keeps the board's plaque off it. */
export const STAGE_RIM_FLAG = -2;

/**
 * A stage's teeth: every wall between two districts as a row of crowns that fills its collision box exactly, and the
 * dental arch round the far side and both ends of the board (for show: nothing reaches it).
 */
export function stageCrownPlaces(c: WorldCartridge, flat = true): CrownPlace[] {
  const canals = flat && c.hostId === 'lantern_canals';
  const out: CrownPlace[] = [];
  for (const w of [...c.wallBoxes, ...buildAlleyWalls(c)]) {
    const tall = WALL_TALL * (flat ? flatWallScale(c, w) : 1);
    const dx = w.maxX - w.minX;
    const dz = w.maxZ - w.minZ;
    const alongX = dx >= dz;
    const long = Math.max(dx, dz);
    const short = Math.min(dx, dz);
    const n = Math.max(1, Math.round(long / (short * 1.15)));
    const ground = sampleTerrainHeight(c, (w.minX + w.maxX) / 2, (w.minZ + w.maxZ) / 2);
    for (let i = 0; i < n; i++) {
      const at = ((i + 0.5) / n) * long;
      out.push({
        model: n === 1 ? 'premolar' : 'molar',
        x: alongX ? w.minX + at : (w.minX + w.maxX) / 2,
        y: ground - WALL_FOOT + tall / 2,
        z: alongX ? (w.minZ + w.maxZ) / 2 : w.minZ + at,
        halfW: long / n / 2,
        halfD: short / 2,
        halfH: tall / 2,
        yaw: alongX ? 0 : Math.PI / 2,
        encodedQuad: -1,
      });
    }
  }
  const b = c.playableMaskBoxes;
  const minX = Math.min(...b.map((p) => p.minX));
  const maxX = Math.max(...b.map((p) => p.maxX));
  const minZ = Math.min(...b.map((p) => p.minZ));
  const maxZ = Math.max(...b.map((p) => p.maxZ));
  const seams = computeToothSeamsX(c);
  const row = (fromX: number, fromZ: number, toX: number, toZ: number, yaw: number, back: boolean): void => {
    const length = Math.hypot(toX - fromX, toZ - fromZ);
    const tall = back ? RIM.tallEnds : RIM.tall;
    const n = Math.max(1, Math.round(length / RIM.wide));
    for (let i = 0; i < n; i++) {
      const share = (i + 0.5) / n;
      const side = Math.abs(share - 0.5) * 2;
      const model: ToothModelName = back || side > 0.4 ? 'molar' : 'premolar';
      const x = fromX + (toX - fromX) * share;
      // The gum rises to a point at each seam between teeth: a crown standing there is lifted with it, or only a
      // half-moon of it shows.
      const papilla = Math.max(0, ...seams.map((sx) => Math.exp(-(((x - sx) / 1.35) ** 2))));
      const lift = Math.max(0, 1.05 + 0.75 * papilla - (tall - RIM.foot));
      out.push({
        model,
        x,
        y: -RIM.foot + tall / 2 + lift,
        z: fromZ + (toZ - fromZ) * share,
        halfW: length / n / 2,
        halfD: RIM.deep / 2,
        halfH: tall / 2,
        yaw,
        encodedQuad: STAGE_RIM_FLAG,
      });
    }
  };
  row(minX, minZ - RIM.out, maxX, minZ - RIM.out, 0, false);
  if (canals) {
    // The foils sweep 1.73 units around the hull. Leave 1.80 from its closest
    // approach to either bank and break the row around each harbor lantern.
    // The final lantern ends the arch. The 0.30 units beyond it cannot fit a crown.
    const inset = 2.05;
    const lanternRoom = 0.78;
    let start = minZ;
    for (const fraction of SKYLINE_PROP_PLACE.depthFractions) {
      const lantern = c.worldDepth * fraction;
      const end = lantern - lanternRoom;
      row(minX - inset, start, minX - inset, end, Math.PI / 2, true);
      row(maxX + inset, start, maxX + inset, end, -Math.PI / 2, true);
      start = lantern + lanternRoom;
    }
  } else {
    row(minX - RIM.out, minZ, minX - RIM.out, maxZ, Math.PI / 2, true);
    row(maxX + RIM.out, minZ, maxX + RIM.out, maxZ, -Math.PI / 2, true);
  }
  return out;
}

/** Every crown in one geometry, with the enamel shader's vertex data: shade, quadrant, height up the crown, tooth number + 1. */
export function buildModelCrowns(places: readonly CrownPlace[], models: ToothModels): THREE.BufferGeometry {
  let vertices = 0;
  let corners = 0;
  for (const p of places) {
    const m = models.get(p.model);
    if (!m) throw new Error(`models: no ${p.model}`);
    vertices += m.vertexCount;
    corners += m.indices.length;
  }
  const positions = new Float32Array(vertices * 3);
  const normals = new Float32Array(vertices * 3);
  const colors = new Float32Array(vertices * 3);
  const ids = new Float32Array(vertices);
  const indices = vertices > 65535 ? new Uint32Array(corners) : new Uint16Array(corners);
  let v = 0;
  let k = 0;
  places.forEach((p, tooth) => {
    const m = models.get(p.model)!;
    const from = v;
    const sx = (2 * p.halfW) / (m.max[0] - m.min[0]);
    const sy = (2 * p.halfH) / (m.max[1] - m.min[1]);
    const sz = (2 * p.halfD) / (m.max[2] - m.min[2]);
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    for (let i = 0; i < m.vertexCount; i++, v++) {
      const x = (m.positions[i * 3] - (m.min[0] + m.max[0]) / 2) * sx;
      const h = (m.positions[i * 3 + 1] - m.min[1]) / (m.max[1] - m.min[1]);
      const z = (m.positions[i * 3 + 2] - (m.min[2] + m.max[2]) / 2) * sz;
      positions[v * 3] = p.x + c * x + s * z;
      positions[v * 3 + 1] = p.y - p.halfH + h * 2 * p.halfH;
      positions[v * 3 + 2] = p.z - s * x + c * z;
      const nx = m.normals[i * 3] / sx;
      const ny = m.normals[i * 3 + 1] / sy;
      const nz = m.normals[i * 3 + 2] / sz;
      const length = Math.hypot(nx, ny, nz) || 1;
      normals[v * 3] = (c * nx + s * nz) / length;
      normals[v * 3 + 1] = ny / length;
      normals[v * 3 + 2] = (-s * nx + c * nz) / length;
      // Shade: the grooves' own (baked), then the neck in the gum and the sides that touch the next tooth.
      const neck = h < 0.3 ? 0.55 + 0.45 * (h / 0.3) : 1;
      const side = Math.abs(x) / p.halfW;
      const touch = side > 0.8 ? 1 - 0.8 * (side - 0.8) : 1;
      colors[v * 3] = Math.max(0.35, m.colors[i * 3] * neck * touch);
      colors[v * 3 + 1] = p.encodedQuad;
      colors[v * 3 + 2] = Math.max(0, Math.min(1, (h - 0.18) / 0.8));
      ids[v] = p.toothId ?? tooth + 1;
    }
    for (let i = 0; i < m.indices.length; i++) indices[k++] = from + m.indices[i];
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aToothId', new THREE.BufferAttribute(ids, 1));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  return geometry;
}
