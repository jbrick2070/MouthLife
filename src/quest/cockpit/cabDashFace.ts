// The dash's face (graphics pass 2): the ship's name on a light plate in the free centre between the
// button pairs, round collars under the stick and the lever, and the shelf's screws. All of it is plain
// geometry lying on the shelf's sloped top, merged into CabBody like every other static part (0 draw
// calls, no picture: the livery atlas can only darken the hull's blue, so it cannot draw a light plate).
//
// The name was on the shelf before, blue on blue behind the Map button; it is no new word.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HYDRA_COLORS } from '../../engine/render/EntityBatchRenderer';
import { CONTROLS } from './cabControls';
import { onShelf, shelfTopAt, type PiecesByKind, type ShelfSpec } from './cabParts';

/** The name plate (metres): its centre on the shelf, its size, and the letters on it. */
export const NAME_PLATE = { z: -0.315, width: 0.178, depth: 0.044, letter: { width: 0.0155, height: 0.024, stroke: 0.0044, step: 0.0212 } } as const;
/** Letter by letter: a drawing on the ship, so the list of words to translate leaves it out. */
export const SHIP_NAME = ['H', 'Y', 'D', 'R', 'A', '-', '1'] as const;
const PLATE_COLOR = 0xcdeef3;
const STEEL = 0x94a3b8;

/** Each letter as strokes on a unit box (x right, y up), so the name has round ends and corners at any size. */
const STROKES: Record<(typeof SHIP_NAME)[number], readonly (readonly (readonly [number, number])[])[]> = {
  H: [[[0, 0], [0, 1]], [[1, 0], [1, 1]], [[0, 0.5], [1, 0.5]]],
  Y: [[[0, 1], [0.5, 0.48], [1, 1]], [[0.5, 0.48], [0.5, 0]]],
  D: [[[0, 0], [0, 1], [0.45, 1], [0.86, 0.82], [1, 0.5], [0.86, 0.18], [0.45, 0], [0, 0]]],
  R: [[[0, 0], [0, 1], [0.6, 1], [0.93, 0.9], [1, 0.74], [0.93, 0.58], [0.6, 0.47], [0, 0.47]], [[0.52, 0.47], [1, 0]]],
  A: [[[0, 0], [0.5, 1], [1, 0]], [[0.19, 0.36], [0.81, 0.36]]],
  '-': [[[0.12, 0.5], [0.88, 0.5]]],
  '1': [[[0.24, 0.78], [0.58, 1], [0.58, 0]], [[0.22, 0], [0.94, 0]]],
};

/** The name as flat strokes in the plate's own frame (x right, −z ahead: upright from the seat), at height y. */
function nameGeometry(y: number): THREE.BufferGeometry {
  const L = NAME_PLATE.letter;
  const parts: THREE.BufferGeometry[] = [];
  const x0 = -((SHIP_NAME.length - 1) * L.step + L.width) / 2;
  SHIP_NAME.forEach((ch, k) => {
    const at = ([u, v]: readonly [number, number]) => new THREE.Vector2(x0 + k * L.step + u * L.width, (v - 0.5) * L.height);
    for (const line of STROKES[ch]) {
      const p = line.map(at);
      p.forEach((a, i) => {
        parts.push(new THREE.CircleGeometry(L.stroke / 2, 10).translate(a.x, a.y, 0));
        const b = p[i + 1];
        if (!b) return;
        const along = b.clone().sub(a);
        parts.push(new THREE.PlaneGeometry(along.length(), L.stroke).rotateZ(along.angle()).translate((a.x + b.x) / 2, (a.y + b.y) / 2, 0));
      });
    }
  });
  const name = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  if (!name) throw new Error('cab dash face: the name could not be merged');
  // Drawn upright in x/y, then laid down: +y becomes −z (ahead of the seat), the face looks up.
  return name.rotateX(-Math.PI / 2).translate(0, y, 0);
}

/** A flat plate with round corners and a soft edge, lying on y = 0 (metres): its side, its bevel and its top. */
function plateGeometry(width: number, depth: number, corner: number, thick: number): THREE.BufferGeometry {
  const bevel = 0.0008;
  const turns = 5;
  const count = 4 * turns;
  const pos: number[] = [];
  /** One outline round the plate at height y, drawn in by `inset`: counter-clockwise seen from above. */
  const outline = (inset: number, y: number) => {
    for (let k = 0; k < count; k++) {
      const q = Math.floor(k / turns);
      const a = ((q + (k % turns) / (turns - 1)) * Math.PI) / 2;
      const sx = q === 0 || q === 3 ? 1 : -1;
      const sz = q < 2 ? 1 : -1;
      pos.push(sx * (width / 2 - corner) + Math.cos(a) * (corner - inset), y, -(sz * (depth / 2 - corner) + Math.sin(a) * (corner - inset)));
    }
  };
  // Each band has its own two outlines, so its edges stay crisp.
  const idx: number[] = [];
  const band = (i0: number, y0: number, i1: number, y1: number) => {
    const base = pos.length / 3;
    outline(i0, y0);
    outline(i1, y1);
    for (let k = 0; k < count; k++) {
      const n = (k + 1) % count;
      idx.push(base + k, base + n, base + count + k, base + n, base + count + n, base + count + k);
    }
  };
  band(0, 0, 0, thick - bevel);
  band(0, thick - bevel, bevel, thick);
  const top = pos.length / 3;
  outline(bevel, thick);
  pos.push(0, thick, 0);
  for (let k = 0; k < count; k++) idx.push(top + k, top + ((k + 1) % count), top + count);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A slotted screw head standing on y = 0: the steel head, and its dark slot. */
function screw(radius: number, turn: number): { head: THREE.BufferGeometry; slot: THREE.BufferGeometry } {
  return {
    head: new THREE.CylinderGeometry(radius * 0.8, radius, 0.0022, 10).translate(0, 0.0011, 0),
    slot: new THREE.PlaneGeometry(radius * 1.35, radius * 0.32).rotateX(-Math.PI / 2).rotateY(turn).translate(0, 0.0025, 0),
  };
}

/** Where the shelf's screws stand (cab x and z, metres): the corners, and the ends of the middle panel. */
const SCREWS: readonly (readonly [number, number])[] = [
  [-0.53, -0.345], [-0.53, -0.281], [0.53, -0.345], [0.53, -0.281],
  [-0.318, -0.28], [0.318, -0.28],
];

export function dashFacePieces(D: ShelfSpec): PiecesByKind {
  const out: PiecesByKind = { gloss: [], satin: [], rubber: [] };
  const P = NAME_PLATE;
  const plate = onShelf(D, 0, P.z);
  // A trim-coloured rim, the light plate on it, the name on that, and a screw at each end. The screws have a
  // name of their own: the rivets ('cab-rivet') are the cards', which the ending's flight puts away.
  out.satin.push({ name: 'cab-dash-trim', color: HYDRA_COLORS.trim, geometry: plateGeometry(P.width, P.depth, 0.011, 0.002).applyMatrix4(plate) });
  out.satin.push({ name: 'cab-dash', color: PLATE_COLOR, geometry: plateGeometry(P.width - 0.005, P.depth - 0.005, 0.009, 0.0032).applyMatrix4(plate) });
  out.gloss.push({ name: 'cab-dash', color: HYDRA_COLORS.keel, geometry: nameGeometry(0.0036).applyMatrix4(plate) });
  const heads: [THREE.Matrix4, number, number][] = [-1, 1].map((side) => [plate.clone().multiply(new THREE.Matrix4().makeTranslation(side * (P.width / 2 - 0.0075), 0.0032, 0)), 0.0032, side * 0.5]);
  SCREWS.forEach(([x, z], i) => heads.push([onShelf(D, x, z), 0.0058, 0.4 + i * 1.1]));
  for (const [m, radius, turn] of heads) {
    const s = screw(radius, turn);
    out.satin.push({ name: 'cab-screw', color: STEEL, geometry: s.head.applyMatrix4(m) });
    out.rubber.push({ name: 'cab-screw', color: HYDRA_COLORS.collar, geometry: s.slot.applyMatrix4(m) });
  }
  // The stick and the lever stand level at the shelf's front height; a round collar fills the step the
  // slope leaves under their boots.
  for (const c of [CONTROLS.stick, CONTROLS.lever]) {
    const top = D.topY + 0.003;
    const low = shelfTopAt(D, D.backZ);
    out.satin.push({ name: 'cab-dash-trim', color: HYDRA_COLORS.trim, geometry: new THREE.CylinderGeometry(0.0395, 0.043, top - low, 28).translate(c.x, (top + low) / 2, c.z) });
  }
  return out;
}
