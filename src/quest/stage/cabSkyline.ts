// Skyline depth v1 for the cab (docs/quest-cockpit.md §1, "Three readable distances", far): the city's
// skyline drawing stood up north of the board as solid blocks in two depth rows, three times the flat
// backdrop's size, so from the seat it towers 25-40 degrees over the street instead of lying back like a
// painted board. The table keeps the flat backdrop (CitySkylineBackdrop); the cab hides it and shows
// this. Both are built from the same drawing (cityArtForHost) with the shared geometry helpers.
//
// The window lights still wake up district by district, eased and twinkling exactly as on the backdrop,
// because the blocks are drawn with the backdrop's own materials: its plain material, each district's
// sky dial and stepped dials, and each moving group's light. The backdrop's update() keeps setting those
// materials every frame. CitySkylineBackdrop keeps them private, so they are found by walking its group:
// it adds one mesh per non-empty bucket in a fixed order (buildings; per district its sky, then its
// steps; then each moving group's buildings and lights), and this rebuilds the same buckets from the
// drawing, checks every vertex count against the backdrop's meshes, and takes each mesh's material.
// If the counts ever disagree (the shared backdrop changed), building throws rather than guess.
//
// All of it but the district skies is drawn in one call (skylineBatch.ts); the meshes built here stay in
// the group, not drawn, as the handles for each block's and light's place, district and dial.
//
// Each block keeps its authored district (the backdrop's own skylineDistrictIndex of the drawing's x),
// whatever its new place, and landmarks stay on their side: the drawing is only scaled about the
// board's middle, so Toronto's tower still stands north, a little west of centre.

import * as THREE from 'three';
import { cityArtForHost } from '../../config/citySkylines';
import {
  SKYLINE_ART_WIDTH,
  SKYLINE_LIGHT_STEPS,
  SKYLINE_PROP_PLACE,
  skylineDistrictIndex,
  skylineLightStep,
  skylineMotionPivot,
  skylineMotionState,
  skylinePieceSpanY,
  skylinePropAnchors,
  skylinePropStep,
  type SkylineMotion,
  type SkylinePiece,
} from '../../config/citySkylineGeometry';
import type { CitySkylineBackdrop } from '../../engine/render/CitySkylineBackdrop';
import type { WorldCartridge } from '../../engine/types';
import { buildSkylineBatch, type SkylineBatch, type SkylinePart } from './skylineBatch';

/** The cab skyline's scale against the flat drawing. */
export const CAB_SKYLINE_SCALE = 3;
/** Where the blocks stand (cartridge units; the board's north edge is z = 0, the viewer looks toward −z). */
export const CAB_SKYLINE_PLACE = {
  /** The back plane of the front row and of the back row. */
  frontRowZ: -4.5,
  backRowZ: -10,
  /** The district skies, flat behind both rows. */
  skyZ: -18,
  /** The blocks' feet, under the board's edge. */
  baseY: -0.6,
  /** Every block is at least this deep; later paint stands further forward, by `orderStep` an order. */
  minDepth: 1.5,
  orderStep: 0.03,
  /** How far a light with nothing painted over it stands out from its block: never a whole order, so a streetcar's windows do not share a depth with a block it slides past. */
  lightStep: 0.018,
  /** Roadside props stand at their anchors, upright, at the drawing's own size, this deep, each later piece of paint this much further forward. */
  propDepth: 0.12,
  propOrderStep: 0.005,
} as const;

/**
 * G3 (Neon 8): the blocks' depth, baked into their vertex colours (Quest only; the backdrop's borrowed
 * materials already read vertex colours and are left as they are): a vertical facade gradient (each
 * block's colour times `foot` at its foot, rising to `top` at its top) and the back row lerped `backMix`
 * of the way toward the city's horizon glow, so it reads as further away.
 */
export const CAB_SKYLINE_DEPTH = { foot: 0.8, top: 1.04, backMix: 0.22 } as const;

/** A block's colour tone at drawing height y (in place). */
type Tone = (c: THREE.Color, y: number) => void;

/** CAB_SKYLINE_DEPTH on one colour (in place): `t` is the height up the block (0 foot, 1 top), `back` the back row. */
export function skylineTone(c: THREE.Color, t: number, back: boolean, horizon: THREE.Color): THREE.Color {
  const D = CAB_SKYLINE_DEPTH;
  c.multiplyScalar(D.foot + (D.top - D.foot) * Math.max(0, Math.min(1, t)));
  if (back) c.lerp(horizon, D.backMix);
  return c;
}

interface Bucket {
  positions: number[];
  colors: number[];
}

type BucketKey = string;

/** One light mesh as the cab draws it, with its authored district and step (−1: the district's smooth dial). */
export interface CabSkylineLight {
  mesh: THREE.Mesh;
  district: number;
  step: number;
  /** A moving group's index, or −1. */
  group: number;
}

const foot = new THREE.Color();
const top = new THREE.Color();

function emptyBucket(): Bucket {
  return { positions: [], colors: [] };
}

function piecesBox(piece: SkylinePiece): { minX: number; maxX: number; minY: number; maxY: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < piece.tris.length; i += 2) {
    minX = Math.min(minX, piece.tris[i]);
    maxX = Math.max(maxX, piece.tris[i]);
    minY = Math.min(minY, piece.tris[i + 1]);
    maxY = Math.max(maxY, piece.tris[i + 1]);
  }
  return { minX, maxX, minY, maxY };
}

/** The piece's colour at drawing height y (its foot-to-top shading, as the backdrop paints it). */
function shade(piece: SkylinePiece, y: number, out: THREE.Color): THREE.Color {
  out.setHex(piece.color);
  if (piece.topColor === null) return out;
  const span = skylinePieceSpanY(piece);
  const t = (y - span.minY) / Math.max(1e-6, span.maxY - span.minY);
  return out.lerp(top.setHex(piece.topColor), t);
}

/** The edges used by exactly one triangle: the piece's outline. */
function outline(tris: number[]): Array<[number, number, number, number]> {
  const key = (x: number, y: number) => `${Math.round(x * 1e4)},${Math.round(y * 1e4)}`;
  const edges = new Map<string, { n: number; e: [number, number, number, number] }>();
  for (let t = 0; t < tris.length; t += 6) {
    for (let k = 0; k < 3; k++) {
      const ax = tris[t + k * 2];
      const ay = tris[t + k * 2 + 1];
      const bx = tris[t + ((k + 1) % 3) * 2];
      const by = tris[t + ((k + 1) % 3) * 2 + 1];
      const ka = key(ax, ay);
      const kb = key(bx, by);
      if (ka === kb) continue;
      const id = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const e = edges.get(id);
      if (e) e.n++;
      else edges.set(id, { n: 1, e: [ax, ay, bx, by] });
    }
  }
  return [...edges.values()].filter((e) => e.n === 1).map((e) => e.e);
}

/** A flat piece at depth z (lights, skies): its triangles as drawn. */
function addFlat(b: Bucket, piece: SkylinePiece, map: (x: number, y: number) => [number, number], z: number, origin: THREE.Vector3, tone?: Tone): void {
  for (let i = 0; i < piece.tris.length; i += 2) {
    const [X, Y] = map(piece.tris[i], piece.tris[i + 1]);
    b.positions.push(X - origin.x, Y - origin.y, z - origin.z);
    shade(piece, piece.tris[i + 1], foot);
    tone?.(foot, piece.tris[i + 1]);
    b.colors.push(foot.r, foot.g, foot.b);
  }
}

/** A solid block: the piece's face at zFront, and walls back to zBack along its outline (shaded by facing). */
function addBlock(
  b: Bucket,
  piece: SkylinePiece,
  map: (x: number, y: number) => [number, number],
  zBack: number,
  zFront: number,
  origin: THREE.Vector3,
  tone?: Tone,
): void {
  addFlat(b, piece, map, zFront, origin, tone);
  for (const [ax, ay, bx, by] of outline(piece.tris)) {
    const [AX, AY] = map(ax, ay);
    const [BX, BY] = map(bx, by);
    const len = Math.hypot(BX - AX, BY - AY) || 1;
    // Roofs and ledges (flat edges) catch the sky's light; upright walls are in shade.
    const flatness = Math.abs(BX - AX) / len;
    const k = 0.58 + 0.5 * flatness;
    const ca = shade(piece, ay, foot).multiplyScalar(k);
    tone?.(ca, ay);
    const cA = ca.clone();
    const cb = shade(piece, by, foot).multiplyScalar(k);
    tone?.(cb, by);
    const quad: Array<[number, number, number, THREE.Color]> = [
      [AX, AY, zFront, cA],
      [BX, BY, zFront, cb],
      [BX, BY, zBack, cb],
      [AX, AY, zFront, cA],
      [BX, BY, zBack, cb],
      [AX, AY, zBack, cA],
    ];
    for (const [x, y, z, c] of quad) {
      b.positions.push(x - origin.x, y - origin.y, z - origin.z);
      b.colors.push(c.r, c.g, c.b);
    }
  }
}

type PieceBox = ReturnType<typeof piecesBox>;

/** A district's sky: a light shaded from its foot to its top, standing still (drawn in the cab by skyGlow.ts, as light on the dome). */
const isDistrictSky = (p: SkylinePiece) => p.light && p.topColor !== null && p.group === 0;

/** The part of a convex polygon on the left of the line a-b. */
function clipLeft(poly: Array<[number, number]>, ax: number, ay: number, bx: number, by: number): Array<[number, number]> {
  const side = (p: [number, number]) => (bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax);
  const out: Array<[number, number]> = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const sp = side(p);
    const sq = side(q);
    if (sp >= 0) out.push(p);
    if (sp >= 0 !== sq >= 0) {
      const t = sp / (sp - sq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  });
  return out;
}

function signedArea(poly: Array<[number, number]>): number {
  return poly.reduce((sum, p, i) => {
    const q = poly[(i + 1) % poly.length];
    return sum + (p[0] * q[1] - q[0] * p[1]) / 2;
  }, 0);
}

/** A piece's triangle (counter-clockwise), from its first corner's index in `tris`. */
function cornersOf(piece: SkylinePiece, t: number): Array<[number, number]> {
  const c = [0, 2, 4].map((k): [number, number] => [piece.tris[t + k], piece.tris[t + k + 1]]);
  return signedArea(c) < 0 ? c.reverse() : c;
}

/** Whether two pieces of the drawing cover some of the same paint (touching edges do not count). */
function piecesOverlap(p: SkylinePiece, pb: PieceBox, q: SkylinePiece, qb: PieceBox): boolean {
  if (pb.minX >= qb.maxX || qb.minX >= pb.maxX || pb.minY >= qb.maxY || qb.minY >= pb.maxY) return false;
  for (let i = 0; i < p.tris.length; i += 6) {
    const a = cornersOf(p, i);
    for (let j = 0; j < q.tris.length; j += 6) {
      const b = cornersOf(q, j);
      let cut = a;
      for (let k = 0; k < 3 && cut.length > 2; k++) cut = clipLeft(cut, ...b[k], ...b[(k + 1) % 3]);
      if (cut.length > 2 && signedArea(cut) > 1e-4) return true;
    }
  }
  return false;
}

/**
 * Where each light stands (its z, by its index in `pieces`). A light must never share a depth with what is
 * painted under or over it: the two would flicker through each other as the head moves. So it stands in
 * front of its host block's face, of any earlier paint of that row it covers and of the lights under it,
 * and behind the first later block that covers it, the lights between the two sharing the room evenly.
 * With nothing over it, a light stands one `lightStep` out.
 */
export function lightDepths(
  pieces: readonly SkylinePiece[],
  boxes: readonly PieceBox[],
  hostOrderOf: (index: number) => number,
  frontOf: (order: number) => number,
  sameRow: (a: number, b: number) => boolean,
): Map<number, number> {
  const lights = pieces.map((_p, i) => i).filter((i) => pieces[i].light && !isDistrictSky(pieces[i]));
  const under = new Map<number, number[]>(lights.map((i) => [i, lights.filter((j) => j < i && piecesOverlap(pieces[j], boxes[j], pieces[i], boxes[i]))]));
  // The longest run of lights painted one over another on top of each light.
  const above = new Map<number, number>(lights.map((i) => [i, 0]));
  for (const i of [...lights].reverse()) for (const j of under.get(i)!) above.set(j, Math.max(above.get(j)!, above.get(i)! + 1));
  const z = new Map<number, number>();
  for (const i of lights) {
    const host = hostOrderOf(i);
    let from = frontOf(host);
    let to = Infinity;
    pieces.forEach((q, j) => {
      if (q.light || !sameRow(q.order, host) || q.order === host || frontOf(q.order) < from) return;
      if (!piecesOverlap(q, boxes[j], pieces[i], boxes[i])) return;
      if (j < i) from = Math.max(from, frontOf(q.order));
      else to = Math.min(to, frontOf(q.order));
    });
    for (const j of under.get(i)!) if (z.get(j)! < to) from = Math.max(from, z.get(j)!);
    z.set(i, from + Math.min(CAB_SKYLINE_PLACE.lightStep, (to - from) / (above.get(i)! + 2)));
  }
  return z;
}

/** The vertex count of a flat bucket the backdrop builds from these pieces. */
const vertexCount = (pieces: SkylinePiece[]) => pieces.reduce((n, p) => n + p.tris.length / 2, 0);

/** A standing block's roof: the middle of its top edge (cartridge units), its district, and its drawing order. */
export interface SkylineRoof {
  x: number;
  y: number;
  z: number;
  district: number;
  order: number;
}

/**
 * G2.3: the roofs the beacons stand on (pure): the `perDistrict` tallest of each district, then the
 * tallest first across the city (equal heights keep the drawing's order). Toronto's tower comes first.
 */
export function tallestRoofs(roofs: readonly SkylineRoof[], perDistrict: number): SkylineRoof[] {
  const byHeight = [...roofs].sort((a, b) => b.y - a.y || a.order - b.order);
  const taken = new Map<number, number>();
  const out: SkylineRoof[] = [];
  for (const r of byHeight) {
    const n = taken.get(r.district) ?? 0;
    if (n >= perDistrict) continue;
    taken.set(r.district, n + 1);
    out.push(r);
  }
  return out;
}

export class CabSkyline {
  readonly group = new THREE.Group();
  /** The light meshes with their authored district and step (the test hooks sample them). */
  readonly lights: CabSkylineLight[] = [];
  /** Every block mesh with its authored district (−1 for the city-wide buildings mesh). */
  readonly blocks: Array<{ mesh: THREE.Mesh; district: number }> = [];
  /**
   * G2.2, for the haze at the skyline's feet: the standing blocks' front faces at their feet (each one's
   * x range and front z, cartridge units; the board side is +z). Empty without a drawing.
   */
  readonly footFaces: Array<{ x0: number; x1: number; z: number }> = [];
  /** G2.3: every standing block's roof (the moving groups left out), for the beacons. Empty without a drawing. */
  readonly roofs: SkylineRoof[] = [];
  private readonly moving: Array<{ motion: SkylineMotion; node: THREE.Group; rest: THREE.Vector3 }> = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  /** What is drawn: every block and light in one mesh. Null for a city with no drawing. */
  private batch: SkylineBatch | null = null;

  /**
   * Builds the cab skyline from the city's drawing, drawn with `backdrop`'s own materials. A city with
   * no drawing gives an empty group. Throws if the backdrop's meshes do not match the drawing.
   */
  constructor(cartridge: WorldCartridge, backdrop: CitySkylineBackdrop) {
    this.group.name = 'quest-cab-skyline';
    const art = cityArtForHost(cartridge.hostId);
    if (!art) return;
    const P = CAB_SKYLINE_PLACE;
    const S = CAB_SKYLINE_SCALE;
    const districts = cartridge.districts;
    const offsetX = (cartridge.worldWidth - SKYLINE_ART_WIDTH) * 0.5;
    const districtOf = (drawingX: number) => skylineDistrictIndex(districts, drawingX + offsetX);
    const midX = cartridge.worldWidth / 2;
    // The flat backdrop puts drawing x at x + offsetX; the cab scales that about the board's middle.
    const map = (x: number, y: number): [number, number] => [midX + (x + offsetX - midX) * S, P.baseY + y * S];

    // 1. The backdrop's buckets, in its own order, to find its materials.
    const flat = new Map<BucketKey, SkylinePiece[]>();
    const add = (k: BucketKey, p: SkylinePiece) => {
      const list = flat.get(k);
      if (list) list.push(p);
      else flat.set(k, [p]);
    };
    const keyOf = (piece: SkylinePiece, index: number): BucketKey => {
      if (piece.group > 0) return `${piece.light ? 'glight' : 'gbase'}:${piece.group - 1}`;
      if (!piece.light) return 'base';
      if (piece.topColor !== null) return `sky:${districtOf(piece.cx)}`;
      return `step:${districtOf(piece.cx)}:${skylineLightStep(index)}`;
    };
    art.skyline.forEach((p, i) => add(keyOf(p, i), p));
    const anchors = skylinePropAnchors(cartridge.worldWidth, cartridge.worldDepth);
    anchors.forEach((anchor, ai) => {
      const district = skylineDistrictIndex(districts, anchor.x);
      for (const p of art.prop) add(p.light ? `step:${district}:${skylinePropStep(ai)}` : 'base', p);
    });
    const order: BucketKey[] = ['base'];
    districts.forEach((_d, di) => {
      order.push(`sky:${di}`);
      for (let s = 0; s < SKYLINE_LIGHT_STEPS; s++) order.push(`step:${di}:${s}`);
    });
    const meshesInOrder: THREE.Mesh[] = [];
    const nodes: THREE.Object3D[] = [];
    for (const child of backdrop.group.children) {
      if ((child as THREE.Mesh).isMesh) meshesInOrder.push(child as THREE.Mesh);
      else nodes.push(child);
    }
    const material = new Map<BucketKey, THREE.Material>();
    const take = (k: BucketKey, mesh: THREE.Mesh | undefined) => {
      const want = vertexCount(flat.get(k) ?? []);
      const got = mesh?.geometry.getAttribute('position')?.count ?? -1;
      if (got !== want) throw new Error(`Cab skyline: the backdrop's "${k}" mesh has ${got} vertices, the drawing ${want}`);
      material.set(k, mesh!.material as THREE.Material);
    };
    let mi = 0;
    for (const k of order) if ((flat.get(k)?.length ?? 0) > 0) take(k, meshesInOrder[mi++]);
    if (mi !== meshesInOrder.length) throw new Error(`Cab skyline: the backdrop has ${meshesInOrder.length} meshes, the drawing ${mi}`);
    let ni = 0;
    art.motions.forEach((_m, g) => {
      if (!art.skyline.some((p) => p.group === g + 1)) return;
      const node = nodes[ni++];
      const parts = (node?.children ?? []) as THREE.Mesh[];
      let pi = 0;
      for (const k of [`gbase:${g}`, `glight:${g}`]) if ((flat.get(k)?.length ?? 0) > 0) take(k, parts[pi++]);
    });
    if (ni !== nodes.length) throw new Error(`Cab skyline: the backdrop has ${nodes.length} moving groups, the drawing ${ni}`);

    // 2. Rows: earlier paint (the far layers) at the back, later paint at the front, split at the median.
    const orders = art.skyline.filter((p) => !p.light).map((p) => p.order).sort((a, b) => a - b);
    const split = orders.length > 0 ? orders[orders.length >> 1] : 0;
    const rowOf = (o: number) => (o < split ? { back: P.backRowZ, min: orders[0] ?? 0 } : { back: P.frontRowZ, min: split });
    const frontOf = (o: number) => {
      const r = rowOf(o);
      return r.back + P.minDepth + (o - r.min) * P.orderStep;
    };
    // A light stands on the block it is painted over: the nearest earlier building whose outline box
    // holds its middle (so a window never floats a row away from its wall).
    const boxes = art.skyline.map(piecesBox);
    const hostOrder = (index: number): number => {
      const p = art.skyline[index];
      const b = boxes[index];
      const cx = (b.minX + b.maxX) / 2;
      const cy = (b.minY + b.maxY) / 2;
      for (let i = index - 1; i >= 0; i--) {
        const q = art.skyline[i];
        const qb = boxes[i];
        if (q.light || q.group !== p.group || q.order > p.order) continue;
        if (cx >= qb.minX && cx <= qb.maxX && cy >= qb.minY && cy <= qb.maxY) return q.order;
      }
      return p.order;
    };

    const lightZ = lightDepths(art.skyline, boxes, hostOrder, frontOf, (a, b) => rowOf(a).back === rowOf(b).back);

    // G3: each block's facade gradient, and the back row toward the horizon glow.
    const horizon = new THREE.Color(cartridge.palette.skyHorizonHex);
    const toneOf = (p: SkylinePiece): Tone => {
      const span = skylinePieceSpanY(p);
      const back = rowOf(p.order).back === P.backRowZ;
      return (c, y) => {
        skylineTone(c, (y - span.minY) / Math.max(1e-6, span.maxY - span.minY), back, horizon);
      };
    };

    // 3. The cab's own buckets, keyed as the backdrop's, so each gets that bucket's material.
    const cab = new Map<BucketKey, Bucket>();
    const bucket = (k: BucketKey) => {
      let b = cab.get(k);
      if (!b) cab.set(k, (b = emptyBucket()));
      return b;
    };
    const rests = art.motions.map((motion, g) => {
      const pivot = skylineMotionPivot(motion);
      const first = art.skyline.find((p) => p.group === g + 1);
      if (!pivot || !first) return new THREE.Vector3();
      const [X, Y] = map(pivot.x, pivot.y);
      return new THREE.Vector3(X, Y, frontOf(first.order));
    });
    const zero = new THREE.Vector3();
    art.skyline.forEach((p, i) => {
      const k = keyOf(p, i);
      const origin = p.group > 0 ? rests[p.group - 1] : zero;
      if (!p.light) {
        addBlock(bucket(k), p, map, rowOf(p.order).back, frontOf(p.order), origin, toneOf(p));
        // A standing block's front face, where its foot is (the moving groups and anything above the
        // feet left out): the haze's foot band runs along these.
        const b = piecesBox(p);
        const [bx0, by] = map(b.minX, b.minY);
        const [bx1] = map(b.maxX, b.minY);
        if (p.group === 0 && by <= P.baseY + 0.3) this.footFaces.push({ x0: Math.min(bx0, bx1), x1: Math.max(bx0, bx1), z: frontOf(p.order) });
        if (p.group === 0) {
          // The roof: the middle of the outline's highest points, halfway through the block's depth.
          let sum = 0;
          let n = 0;
          for (let t = 0; t < p.tris.length; t += 2) {
            if (p.tris[t + 1] < b.maxY - 1e-6) continue;
            sum += p.tris[t];
            n++;
          }
          const [rx, ry] = map(sum / Math.max(1, n), b.maxY);
          this.roofs.push({ x: rx, y: ry, z: (rowOf(p.order).back + frontOf(p.order)) / 2, district: districtOf(p.cx), order: p.order });
        }
      } else if (isDistrictSky(p)) {
        addFlat(bucket(k), p, map, P.skyZ, origin);
      } else {
        addFlat(bucket(k), p, map, lightZ.get(i)!, origin);
      }
    });
    // Props: upright at their anchors, at the drawing's own size (they are street furniture).
    anchors.forEach((anchor, ai) => {
      const district = skylineDistrictIndex(districts, anchor.x);
      const propMap = (x: number, y: number): [number, number] => [anchor.x + (anchor.mirrored ? -x : x), SKYLINE_PROP_PLACE.baseY + y];
      const back = anchor.z - P.propDepth / 2;
      for (const p of art.prop) {
        const front = anchor.z + P.propDepth / 2 + p.order * P.propOrderStep;
        if (p.light) addFlat(bucket(`step:${district}:${skylinePropStep(ai)}`), p, propMap, front, zero);
        else addBlock(bucket('base'), p, propMap, back, front, zero);
      }
    });

    // 4. Meshes, with the backdrop's materials.
    try {
      const mesh = (k: BucketKey, parent: THREE.Object3D) => {
        const b = cab.get(k);
        if (!b || b.positions.length === 0) return null;
        const geometry = new THREE.BufferGeometry();
        this.geometries.push(geometry);
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(b.positions, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(b.colors, 3));
        geometry.computeBoundingSphere();
        const m = new THREE.Mesh(geometry, material.get(k));
        m.name = `cab-skyline-${k}`;
        parent.add(m);
        return m;
      };
      const parts: SkylinePart[] = [];
      for (const k of order) {
        const m = mesh(k, this.group);
        if (!m) continue;
        const [kind, d, s] = k.split(':');
        if (kind === 'base') this.blocks.push({ mesh: m, district: -1 });
        else this.lights.push({ mesh: m, district: Number(d), step: kind === 'sky' ? -1 : Number(s), group: -1 });
        // The district skies are light on the dome, drawn by skyGlow.ts.
        if (kind !== 'sky') parts.push({ mesh: m, node: null });
      }
      art.motions.forEach((motion, g) => {
        const members = art.skyline.filter((p) => p.group === g + 1);
        if (members.length === 0) return;
        const district = districtOf(members.reduce((sum, p) => sum + p.cx, 0) / members.length);
        const node = new THREE.Group();
        node.position.copy(rests[g]);
        const moves = { group: node, rest: rests[g], maxSlide: motion.kind === 'slide' ? motion.args[0] * CAB_SKYLINE_SCALE : 0 };
        const b = mesh(`gbase:${g}`, node);
        if (b) {
          this.blocks.push({ mesh: b, district });
          parts.push({ mesh: b, node: moves });
        }
        const l = mesh(`glight:${g}`, node);
        if (l) {
          this.lights.push({ mesh: l, district, step: -1, group: g });
          parts.push({ mesh: l, node: moves });
        }
        this.group.add(node);
        this.moving.push({ motion, node, rest: rests[g] });
      });
      this.batch = buildSkylineBatch(parts);
      this.group.add(this.batch.mesh);
    } catch (err) {
      this.dispose();
      throw err;
    }
  }

  /**
   * Detaches (false) or re-attaches (true) the drawn skyline batch mesh from `group`.
   * Removing it before prewarm prevents three.js from compiling its shader beside the 3D city mesh.
   */
  setDrawn(on: boolean): void {
    if (!this.batch) return;
    if (on) {
      if (this.batch.mesh.parent !== this.group) this.group.add(this.batch.mesh);
    } else {
      this.batch.mesh.removeFromParent();
    }
  }

  /** The block or light a ray met, by its own name, when what it hit is the skyline's one drawn mesh. */
  partOf(object: THREE.Object3D, triangle: number): string | null {
    return this.batch !== null && object === this.batch.mesh ? this.batch.partOf(triangle) : null;
  }

  /** Moves the groups that move, as the backdrop moves its own (the same motion helper and clock). */
  update(nowSec: number, reducedMotion: boolean): void {
    for (const m of this.moving) {
      const state = skylineMotionState(m.motion, reducedMotion ? null : nowSec);
      m.node.position.set(m.rest.x + state.dx * CAB_SKYLINE_SCALE, m.rest.y, m.rest.z);
      m.node.rotation.set(0, 0, state.angleRad);
    }
    this.batch?.update();
  }

  /** Disposes the cab's own geometry (the materials are the backdrop's, disposed with it). */
  dispose(): void {
    for (const g of this.geometries) g.dispose();
    this.batch?.dispose();
    this.group.removeFromParent();
    this.group.clear();
  }
}
