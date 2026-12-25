// G1.3: the cab's static parts as raw geometry, and the shell body merged from them.
//
// Each raw builder takes plain numbers and returns pieces by matcap kind (gloss paint, satin metal,
// rubber), already in the cab's own frame (metres, the eye at the origin, forward −z), each with its
// name and HYDRA-1 colour. A later GLB can replace one builder behind the same return type.
// buildCabBody() merges the pieces into one geometry per kind (vertex colours keep each part's colour,
// one livery atlas maps the shelf top and the sill tops, every other face reads its white corner), and
// keeps a triangle-range → part lookup, so a ray that meets the merged shell still names the part.
//
// The dash binnacle sits just behind each floating card (DashPanel: 6 mm back, 12 mm larger round it)
// with a satin bezel round it; the cards keep their depth test off and draw over it. Both cards face the
// eye, so what shows is the bezel's front, and a hood that slopes back from its top edge carries the lamps.
// The goal card's frame ends about 25.4° below the eye, over two degrees above the far bristles' tips (about
// 27.7°). Two short links hold it to the gauges' frame, and one short arm holds both, from low on the right
// pillar, to the right of the brush's column, so no line crosses the city between the pillars.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HYDRA_COLORS } from '../../engine/render/EntityBatchRenderer';
import { BRUSH_BASE_ARC_RAD, BRUSH_BASS_ARC_RAD } from '../../config/gameConfig';
import { DASH, GAUGES, placeFacingEye } from '../panel/DashPanel';
import type { CabPaint, MatcapKind } from './cabMaterials';
import { LIVERY_UV, liveryTexture } from './cabLivery';

/** One raw part: its name (what a ray that meets it reports), colour, geometry (cab frame) and livery region. */
export interface CabPiece {
  name: string;
  color: number;
  geometry: THREE.BufferGeometry;
  /** The +y face of a box that reads this livery region (the rest reads the white corner). */
  livery?: 'shelf' | 'sill';
  /** A part of the cockpit model: it brings its own vertex colours and picture coordinates, kept as they are. */
  painted?: true;
}
export type PiecesByKind = Record<MatcapKind, CabPiece[]>;

/** The dash shelf, as Q3a placed it (its top and front edge kept below the bristles' sight line). */
export interface ShelfSpec {
  topY: number;
  frontZ: number;
  backZ: number;
  halfWidth: number;
}

/** How the binnacle frames a card: the back plate and bezel this much larger all round, this far back. */
export const BINNACLE = { margin: 0.012, back: 0.006, plate: 0.012, lip: 0.01, lipInset: 0.002, lipProud: 0.004, rivet: 0.0045 } as const;
/**
 * The hood along the top of a card's frame: a strip that slopes back from the bezel. `face` is how far it runs
 * up the slope and `slopeDeg` how far it is turned from level to the eye: far enough that the lamps on it are
 * seen whole, not so far that it is as dark as the plate behind the card.
 */
export const HOOD = { face: 0.019, thick: 0.006, slopeDeg: 50 } as const;
/** The dial the goal needle turns on: its middle this far over the goal frame's top edge, its radius, and how far its face stands before the card (metres). */
export const NEEDLE_DIAL = { up: 0.0105, radius: 0.0225, rim: 0.002, front: 0.0065 } as const;
/** The rounded front edge of the shelf (radius, metres). */
export const SHELF_ROUND = 0.03;
/**
 * How much the shelf's top falls toward the seat (metres a metre, from the round's back edge). The dash
 * buttons face the eye, so their near edges sit lower than their centres: on a level shelf the slab cut
 * those edges off. A console that leans a little to its pilot leaves every button whole.
 */
export const SHELF_FALL = 0.15;
/** The colour of the grip-tape strip along the shelf's front. */
export const GRIP_COLOR = 0x1f2937;

/** The shelf's top at depth z (cab frame, metres): level to the round's back edge, then falling to the seat. */
export function shelfTopAt(D: ShelfSpec, z: number): number {
  return D.topY - SHELF_FALL * Math.max(0, z - (D.frontZ + SHELF_ROUND));
}

/** A frame lying on the shelf's top at (x, z): +y out of the surface, +z down the slope to the seat. */
export function onShelf(D: ShelfSpec, x: number, z: number): THREE.Matrix4 {
  return new THREE.Matrix4().makeRotationX(Math.atan(SHELF_FALL)).setPosition(x, shelfTopAt(D, z), z);
}

const kinds = (): PiecesByKind => ({ gloss: [], satin: [], rubber: [] });

function placed(geometry: THREE.BufferGeometry, pos: THREE.Vector3Like, rot: THREE.Euler | null = null, scale: THREE.Vector3Like | null = null): THREE.BufferGeometry {
  const o = new THREE.Object3D();
  o.position.set(pos.x, pos.y, pos.z);
  if (rot) o.rotation.copy(rot);
  if (scale) o.scale.set(scale.x, scale.y, scale.z);
  o.updateMatrix();
  return geometry.applyMatrix4(o.matrix);
}

/** A slim rod between two points (cab frame). */
function rodGeometry(a: THREE.Vector3, b: THREE.Vector3, radius: number, segments = 10): THREE.BufferGeometry {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(radius, radius, len, segments);
  const o = new THREE.Object3D();
  o.position.copy(a).add(b).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  o.updateMatrix();
  return g.applyMatrix4(o.matrix);
}

/** The shelf: its slab with a rounded front edge (gloss), the trim strip (satin) and the grip tape (rubber). */
export function buildShelf(D: ShelfSpec): PiecesByKind {
  const out = kinds();
  const R = SHELF_ROUND;
  const depth = D.backZ - D.frontZ - R;
  // The slab behind the round, its top the shelf's top; the round's top meets it and its front is the shelf's front edge.
  // Its top falls a little toward the seat (SHELF_FALL).
  const slab = placed(new THREE.BoxGeometry(D.halfWidth * 2, 2 * R, depth), { x: 0, y: D.topY - R, z: D.frontZ + R + depth / 2 });
  const at = slab.getAttribute('position');
  for (let i = 0; i < at.count; i++) if (at.getY(i) > D.topY - R) at.setY(i, shelfTopAt(D, at.getZ(i)));
  slab.computeVertexNormals();
  out.gloss.push({ name: 'cab-dash', color: HYDRA_COLORS.hull, livery: 'shelf', geometry: slab });
  // The round is the front half of a cylinder along x: a cylinder's vertex is (r sin θ, y, r cos θ), so
  // θ from π/2 to 3π/2 is the half with z <= 0 (forward), and the turn about z stands its axis along x.
  // It spans the slab's full height (2R), its top meets the slab's top and its front is the shelf's front.
  const round = new THREE.CylinderGeometry(R, R, D.halfWidth * 2, 12, 1, false, Math.PI / 2, Math.PI);
  out.gloss.push({ name: 'cab-dash', color: HYDRA_COLORS.hull, geometry: placed(round, { x: 0, y: D.topY - R, z: D.frontZ + R }, new THREE.Euler(0, 0, Math.PI / 2)) });
  // The trim strip sits along the crest, where the round meets the slab's top (sunk a little into both).
  out.satin.push({ name: 'cab-dash-trim', color: HYDRA_COLORS.trim, geometry: placed(new THREE.BoxGeometry(D.halfWidth * 2, 0.015, 0.02), { x: 0, y: D.topY + 0.004, z: D.frontZ + R }) });
  // The grip tape lies on the slab's top, just behind the trim.
  out.rubber.push({ name: 'cab-grip', color: GRIP_COLOR, geometry: new THREE.BoxGeometry(D.halfWidth * 2 - 0.12, 0.003, 0.035).translate(0, 0.0015, 0).applyMatrix4(onShelf(D, 0, D.frontZ + R + 0.03)) });
  return out;
}

/** The tub: the sills with their trim, the side pods and floss spools, and the low nose. */
export function buildTub(): PiecesByKind {
  const out = kinds();
  for (const side of [-1, 1]) {
    out.gloss.push({ name: 'cab-sill', color: HYDRA_COLORS.hull, livery: 'sill', geometry: placed(new THREE.BoxGeometry(0.08, 0.1, 0.8), { x: side * 0.62, y: -0.56, z: 0 }) });
    out.satin.push({ name: 'cab-sill-trim', color: HYDRA_COLORS.trim, geometry: placed(new THREE.BoxGeometry(0.085, 0.012, 0.8), { x: side * 0.62, y: -0.505, z: 0 }) });
    out.gloss.push({ name: 'cab-pod', color: HYDRA_COLORS.pod, geometry: placed(new THREE.CapsuleGeometry(0.13, 0.5, 4, 12), { x: side * 0.82, y: -0.78, z: -0.05 }, new THREE.Euler(Math.PI / 2, 0, 0)) });
    out.satin.push({ name: 'cab-spool', color: HYDRA_COLORS.spool, geometry: placed(new THREE.CylinderGeometry(0.075, 0.075, 0.07, 16), { x: side * 0.82, y: -0.6, z: -0.2 }, new THREE.Euler(0, 0, Math.PI / 2)) });
  }
  out.gloss.push({ name: 'cab-nose', color: HYDRA_COLORS.hull, geometry: placed(new THREE.SphereGeometry(0.3, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), { x: 0, y: -0.9, z: -0.28 }, null, { x: 1.15, y: 0.35, z: 1.4 }) });
  return out;
}

/** The frame: two slim pillars from the shelf's corners up to the roof ring. */
export function buildFrame(D: ShelfSpec, roofY = 0.4): PiecesByKind {
  const out = kinds();
  for (const side of [-1, 1]) {
    out.rubber.push({ name: 'cab-pillar', color: HYDRA_COLORS.strut, geometry: rodGeometry(new THREE.Vector3(side * (D.halfWidth - 0.03), D.topY, D.frontZ + 0.03), new THREE.Vector3(side * 0.5, roofY, -0.3), 0.018) });
  }
  out.satin.push({ name: 'cab-roof-ring', color: HYDRA_COLORS.trim, geometry: placed(new THREE.TorusGeometry(0.58, 0.022, 8, 48), { x: 0, y: roofY, z: 0 }, new THREE.Euler(Math.PI / 2, 0, 0)) });
  return out;
}

/** A card's frame on the dash: its placement (cab frame) and size (metres). */
export interface CardSpec {
  width: number;
  height: number;
  distance: number;
  azimuthDeg: number;
  belowDeg: number;
  /** How far the frame reaches below the card (the margin elsewhere is BINNACLE.margin). */
  bottomMargin: number;
}
export const GOAL_CARD: CardSpec = { width: DASH.width, height: DASH.height, distance: DASH.distance, azimuthDeg: 0, belowDeg: DASH.belowDeg, bottomMargin: BINNACLE.margin };
export const GAUGE_CARD: CardSpec = { width: GAUGES.width, height: GAUGES.height, distance: DASH.distance, azimuthDeg: GAUGES.azimuthDeg, belowDeg: GAUGES.belowDeg, bottomMargin: BINNACLE.margin };

/** A card's frame: half its width, its top and bottom edges (card frame) at the given margins. */
function frameBox(card: CardSpec, inset: number | null): { hw: number; top: number; bottom: number } {
  const side = inset ?? BINNACLE.margin;
  return { hw: card.width / 2 + side, top: card.height / 2 + side, bottom: -(card.height / 2 + (inset ?? card.bottomMargin)) };
}

/** The card's own frame (x right, y up, +z toward the eye) as a matrix in the cab frame. */
export function cardMatrix(card: CardSpec): THREE.Matrix4 {
  const o = new THREE.Object3D();
  placeFacingEye(o, card.distance, card.azimuthDeg, card.belowDeg);
  o.updateMatrix();
  return o.matrix.clone();
}

/** A card-frame point in the cab frame. */
export function onCard(card: CardSpec, x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(x, y, z).applyMatrix4(cardMatrix(card));
}

/**
 * The bezel's inner and outer rims round a card (cab frame, corners in order: bottom left, bottom
 * right, top right, top left), at the lip's front face.
 */
export function bezelRims(card: CardSpec): { inner: THREE.Vector3[]; outer: THREE.Vector3[] } {
  const z = BINNACLE.lipProud;
  const rect = (f: { hw: number; top: number; bottom: number }) => [onCard(card, -f.hw, f.bottom, z), onCard(card, f.hw, f.bottom, z), onCard(card, f.hw, f.top, z), onCard(card, -f.hw, f.top, z)];
  return { inner: rect(frameBox(card, BINNACLE.lipInset)), outer: rect(frameBox(card, null)) };
}

/**
 * A card's hood (cab frame): the middle of its face, +y out of the face to the eye, +z down the slope, +x to
 * the right. The face's lower edge lies on the bezel's top edge, a hair behind the bezel's front.
 */
export function hoodFace(card: CardSpec): THREE.Matrix4 {
  const slope = THREE.MathUtils.degToRad(HOOD.slopeDeg);
  const y = frameBox(card, null).top - 0.001 + (HOOD.face / 2) * Math.sin(slope);
  const z = BINNACLE.lipProud - 0.0005 - (HOOD.face / 2) * Math.cos(slope);
  return cardMatrix(card).multiply(new THREE.Matrix4().makeRotationX(slope).setPosition(0, y, z));
}

/** The hood's own strip, its face at `hoodFace`. */
function hoodGeometry(card: CardSpec): THREE.BufferGeometry {
  return new THREE.BoxGeometry(2 * frameBox(card, null).hw, HOOD.thick, HOOD.face).translate(0, -HOOD.thick / 2, 0).applyMatrix4(hoodFace(card));
}

/** The binnacle round one card: back plate (gloss), bezel lip (satin) and four rivets (satin). */
function frameCard(card: CardSpec, out: PiecesByKind): void {
  const B = BINNACLE;
  const m = cardMatrix(card);
  const o = frameBox(card, null);
  const i = frameBox(card, B.lipInset);
  const W = 2 * o.hw;
  const H = o.top - o.bottom;
  const midY = (o.top + o.bottom) / 2;
  // As dark as the card's glass: while a menu is open the cards are put away, and the frames look like screens that are off.
  out.gloss.push({ name: 'cab-binnacle', color: HYDRA_COLORS.keel, geometry: new THREE.BoxGeometry(W, H, B.plate).translate(0, midY, -B.back - B.plate / 2).applyMatrix4(m) });
  // The lip: four bars between the inner and outer rims, from the plate's face to just proud of the card.
  const depth = B.back + B.lipProud;
  const zc = (B.lipProud - B.back) / 2;
  const side = o.hw - i.hw;
  for (const [cx, cy, w, h] of [
    [0, (o.bottom + i.bottom) / 2, W, i.bottom - o.bottom],
    [0, (o.top + i.top) / 2, W, o.top - i.top],
    [-(i.hw + side / 2), (i.top + i.bottom) / 2, side, i.top - i.bottom],
    [i.hw + side / 2, (i.top + i.bottom) / 2, side, i.top - i.bottom],
  ] as const) {
    out.satin.push({ name: 'cab-bezel', color: HYDRA_COLORS.trim, geometry: new THREE.BoxGeometry(w, h, depth).translate(cx, cy, zc).applyMatrix4(m) });
  }
  // Four rivets on the lip's top corners and two low on its sides.
  for (const sx of [-1, 1]) {
    for (const y of [(o.top + i.top) / 2, i.bottom + 0.012]) {
      const rivet = new THREE.SphereGeometry(B.rivet, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2);
      out.satin.push({ name: 'cab-rivet', color: HYDRA_COLORS.trim, geometry: rivet.translate(sx * (i.hw + side / 2), y, B.lipProud).applyMatrix4(m) });
    }
  }
}

/** The radius of the arm that holds the binnacle (metres). */
export const STRUT_RADIUS = 0.0085;
/**
 * How far the bristles' sweep fan (EntityBatchRenderer's bristleArcMesh) can reach, as scales of its
 * base geometry: overdrive scales its length and width by 1.25, the Bass upgrade widens its arc from
 * 95° to 130°, and while scrubbing its width wobbles up to 1.08 + 0.08. tests/questCabParts.test.ts
 * checks these against the renderer's source. The binnacle's struts must clear the widest of them.
 */
export const SWEEP_FAN_REACH = { overdrive: 1.25, bassArc: BRUSH_BASS_ARC_RAD / BRUSH_BASE_ARC_RAD, scrubPeak: 1.16 } as const;
/**
 * How high up the right pillar the binnacle's arm is clamped (cab frame y, metres): low, so the arm runs
 * over the street beside the ship and never in front of the city.
 */
export const STRUT_PILLAR_Y = -0.3;

/** A point on a pillar (side −1 or 1) at height y (cab frame): the pillars run from the shelf's corners to the roof ring. */
export function pillarAt(D: ShelfSpec, side: number, y: number, roofY = 0.4): THREE.Vector3 {
  const foot = new THREE.Vector3(side * (D.halfWidth - 0.03), D.topY, D.frontZ + 0.03);
  const top = new THREE.Vector3(side * 0.5, roofY, -0.3);
  return foot.lerp(top, (y - D.topY) / (roofY - D.topY));
}

/**
 * What holds the binnacle (cab frame): one short arm, from the middle of the gauges' outer side to a clamp
 * low on the right pillar.
 *
 * Two long rods used to run from high on both pillars to the cards, straight across the city in every
 * forward view. A post up from the dash cannot replace them: the bristles' sweep fan shows right beside
 * the goal card's left edge at a lean, and just under the gauges at the seat.
 */
export function binnacleStruts(D: ShelfSpec): { from: THREE.Vector3; to: THREE.Vector3 }[] {
  const B = BINNACLE;
  const c = GAUGE_CARD;
  // The ball joint's middle is 6 mm out from the frame's side: seen beside the frame, and nowhere through the card.
  return [{ from: onCard(c, c.width / 2 + B.margin + 0.006, 0, -B.back - B.plate / 2), to: pillarAt(D, 1, STRUT_PILLAR_Y) }];
}

/**
 * The two links between the frames (cab frame): the gauges are turned further to the side than the goal card
 * reaches, so from the seat a narrow gap shows between the frames. Each link runs level across it, from
 * within the goal card's plate into the gauges'.
 */
export function frameLinks(): { from: THREE.Vector3; to: THREE.Vector3 }[] {
  const B = BINNACLE;
  const z = -B.back - B.plate / 2;
  const inside = B.margin - 0.004;
  const across = onCard(GOAL_CARD, GOAL_CARD.width / 2 + inside, 0, z);
  const up = onCard(GOAL_CARD, 0, 1, 0).sub(onCard(GOAL_CARD, 0, 0, 0));
  return [-1, 1].map((side) => {
    const to = onCard(GAUGE_CARD, -(GAUGE_CARD.width / 2 + inside), side * 0.022, z);
    return { from: across.clone().addScaledVector(up, (to.y - across.y) / up.y), to };
  });
}

/**
 * The dash binnacle: a frame round the goal card and one round the gauges, each with its hood (the status
 * jewels sit on the gauges', G1.4, the synergy lights and the goal needle's dial on the goal card's), the links
 * between them, and the short arm that holds them, with a ball joint at the gauges' side and a clamp round
 * the pillar.
 */
export function buildBinnacle(D: ShelfSpec): PiecesByKind {
  const out = kinds();
  frameCard(GOAL_CARD, out);
  frameCard(GAUGE_CARD, out);
  out.gloss.push({ name: 'cab-binnacle', color: HYDRA_COLORS.hull, geometry: hoodGeometry(GOAL_CARD) });
  out.gloss.push({ name: 'cab-gauge-hood', color: HYDRA_COLORS.hull, geometry: hoodGeometry(GAUGE_CARD) });
  // The needle's dial: a dark face in a bright rim, standing on the hood and the bezel.
  const N = NEEDLE_DIAL;
  const disc = (radius: number, front: number) => new THREE.CylinderGeometry(radius, radius, 0.01, 28)
    .rotateX(Math.PI / 2)
    .translate(0, frameBox(GOAL_CARD, null).top + N.up, front - 0.005)
    .applyMatrix4(cardMatrix(GOAL_CARD));
  out.satin.push({ name: 'cab-binnacle', color: HYDRA_COLORS.trim, geometry: disc(N.radius, N.front - 0.001) });
  out.gloss.push({ name: 'cab-binnacle', color: HYDRA_COLORS.keel, geometry: disc(N.radius - N.rim, N.front) });
  for (const l of frameLinks()) out.rubber.push({ name: 'cab-binnacle', color: HYDRA_COLORS.strut, geometry: rodGeometry(l.from, l.to, 0.005, 8) });
  for (const s of binnacleStruts(D)) {
    const up = pillarAt(D, 1, 1).sub(s.to).normalize().multiplyScalar(0.02);
    out.rubber.push({ name: 'cab-binnacle-strut', color: HYDRA_COLORS.strut, geometry: rodGeometry(s.from, s.to, STRUT_RADIUS, 12) });
    out.satin.push({ name: 'cab-binnacle-strut', color: HYDRA_COLORS.trim, geometry: placed(new THREE.SphereGeometry(STRUT_RADIUS * 1.75, 14, 8), s.from) });
    out.satin.push({ name: 'cab-binnacle-strut', color: HYDRA_COLORS.trim, geometry: rodGeometry(s.to.clone().sub(up), s.to.clone().add(up), 0.0245, 18) });
  }
  return out;
}

/** Joins several builders' pieces, kind by kind. */
export function joinPieces(...sets: PiecesByKind[]): PiecesByKind {
  const out = kinds();
  for (const s of sets) for (const k of Object.keys(out) as MatcapKind[]) out[k].push(...s[k]);
  return out;
}

/** The parts that hold up the two dash cards: their frames, the gauges' hood, and the rods out to the pillars. */
export const CARD_PARTS: readonly string[] = ['cab-binnacle', 'cab-bezel', 'cab-rivet', 'cab-gauge-hood', 'cab-binnacle-strut'];

/** The same pieces with the cards' parts last, so a merged mesh leaves them out by drawing a little less of itself. */
export function cardsLast(pieces: PiecesByKind): PiecesByKind {
  const holdsCard = (p: CabPiece) => CARD_PARTS.includes(p.name);
  const out = kinds();
  for (const k of Object.keys(out) as MatcapKind[]) out[k].push(...pieces[k].filter((p) => !holdsCard(p)), ...pieces[k].filter(holdsCard));
  return out;
}

/** A merged geometry's parts: the name of each triangle range, in order. */
export interface PartRanges {
  names: string[];
  /** The first triangle of each range; the last range runs to the end. */
  starts: number[];
  triangles: number;
}

/** The part a triangle of a merged geometry belongs to (binary search over the ranges). */
export function partAt(ranges: PartRanges, triangle: number): string | null {
  if (triangle < 0 || triangle >= ranges.triangles) return null;
  let lo = 0;
  let hi = ranges.starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ranges.starts[mid] <= triangle) lo = mid;
    else hi = mid - 1;
  }
  return ranges.names[lo];
}

/** The triangle ranges [first, end) of the named parts in a merged geometry. */
export function partTriangles(ranges: PartRanges, names: readonly string[]): [number, number][] {
  const out: [number, number][] = [];
  for (let k = 0; k < ranges.names.length; k++) {
    if (names.includes(ranges.names[k])) out.push([ranges.starts[k], k + 1 < ranges.starts.length ? ranges.starts[k + 1] : ranges.triangles]);
  }
  return out;
}

const tmpColor = new THREE.Color();

/** One piece made ready to merge: indexed, position/normal/uv only, its colour per vertex, its livery uvs. */
function prepare(p: CabPiece, white: { u: number; v: number }): THREE.BufferGeometry {
  if (p.painted) return p.geometry;
  let g = p.geometry;
  if (!g.index) {
    const idx = Array.from({ length: g.getAttribute('position').count }, (_v, i) => i);
    g.setIndex(idx);
  }
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
  const n = g.getAttribute('position').count;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    uv[i * 2] = white.u;
    uv[i * 2 + 1] = white.v;
  }
  const src = g.getAttribute('uv');
  if (p.livery && src) {
    // A box's +y face is its third group of four vertices (px, nx, py, ny, pz, nz).
    const r = LIVERY_UV[p.livery];
    for (let i = 8; i < 12; i++) {
      uv[i * 2] = r.u0 + src.getX(i) * (r.u1 - r.u0);
      uv[i * 2 + 1] = r.v0 + src.getY(i) * (r.v1 - r.v0);
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  tmpColor.setHex(p.color);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    col[i * 3] = tmpColor.r;
    col[i * 3 + 1] = tmpColor.g;
    col[i * 3 + 2] = tmpColor.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.clearGroups();
  return g;
}

/** Merges one kind's pieces: one geometry, and the range of triangles each piece became. `white` is where plain pieces read the picture. */
export function mergePieces(pieces: CabPiece[], white: { u: number; v: number } = LIVERY_UV.neutral): { geometry: THREE.BufferGeometry; ranges: PartRanges } {
  const ready = pieces.map((p) => prepare(p, white));
  const names: string[] = [];
  const starts: number[] = [];
  let t = 0;
  for (let i = 0; i < ready.length; i++) {
    if (names[names.length - 1] !== pieces[i].name) {
      names.push(pieces[i].name);
      starts.push(t);
    }
    t += ready[i].index!.count / 3;
  }
  const geometry = mergeGeometries(ready, false);
  if (!geometry) throw new Error('cab body: the parts could not be merged');
  // The sources are copied into the merged geometry: released here, once.
  for (const g of ready) g.dispose();
  geometry.computeBoundingSphere();
  return { geometry, ranges: { names, starts, triangles: t } };
}

/** The static shell, merged: one mesh per matcap kind, each naming its parts by triangle. */
export interface CabBody {
  group: THREE.Group;
  meshes: Record<MatcapKind, THREE.Mesh>;
  ranges: Record<MatcapKind, PartRanges>;
  /** The picture on the gloss paint: the livery atlas (owned here), or the cockpit model's (owned by its loader). */
  livery: THREE.Texture;
  /** The part a ray met: the mesh it hit and the triangle. */
  partOf(mesh: THREE.Object3D, triangle: number): string | null;
  /**
   * Draws these pieces instead, in the same three meshes, all three with one picture: the cockpit
   * model with the few code-built parts it leaves. `white` is the picture's white corner.
   */
  adopt(pieces: PiecesByKind, picture: THREE.Texture, white: { u: number; v: number }): void;
  dispose(): void;
}

/**
 * Merges the pieces into the shell body, drawn first (`renderOrder`), never culled (as the parts were),
 * with the paint's three materials (vertex colours, and the livery as their map).
 */
export function buildCabBody(pieces: PiecesByKind, paint: CabPaint, renderOrder: number, anisotropy = 4): CabBody {
  const group = new THREE.Group();
  group.name = 'cab-body';
  const livery = liveryTexture(anisotropy);
  const meshes = {} as Record<MatcapKind, THREE.Mesh>;
  const ranges = {} as Record<MatcapKind, PartRanges>;
  for (const kind of ['gloss', 'satin', 'rubber'] as const) {
    const merged = mergePieces(pieces[kind]);
    // All three wear the livery, one shader program between them; the satin and the rubber read its white corner.
    const material = paint.material(kind, 0xffffff, { vertexColors: true, map: livery });
    const mesh = new THREE.Mesh(merged.geometry, material);
    mesh.name = `cab-body-${kind}`;
    mesh.renderOrder = renderOrder;
    mesh.frustumCulled = false;
    meshes[kind] = mesh;
    ranges[kind] = merged.ranges;
    group.add(mesh);
  }
  let disposed = false;
  return {
    group,
    meshes,
    ranges,
    livery,
    partOf(mesh, triangle) {
      for (const k of ['gloss', 'satin', 'rubber'] as const) if (meshes[k] === mesh) return partAt(ranges[k], triangle);
      return null;
    },
    adopt(next, picture, white) {
      for (const kind of ['gloss', 'satin', 'rubber'] as const) {
        const merged = mergePieces(next[kind], white);
        meshes[kind].geometry.dispose();
        meshes[kind].geometry = merged.geometry;
        meshes[kind].material = paint.material(kind, 0xffffff, { vertexColors: true, map: picture });
        ranges[kind] = merged.ranges;
      }
      livery.dispose();
      this.livery = picture;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const m of Object.values(meshes)) m.geometry.dispose();
      if (this.livery === livery) livery.dispose();
    },
  };
}
