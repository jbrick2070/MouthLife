// The crystal's shape, shared by the VR edition and the flat game: a cluster of six-sided enamel rods cut like a
// gem, and the places on the rings its atoms run round. No imports from the rest of the game, so any edition can
// use it; each paints it with its own materials.

import * as THREE from 'three';

export interface EnamelRod {
  readonly x: number;
  readonly z: number;
  readonly baseY: number;
  readonly height: number;
  readonly radius: number;
  /** Direction (about Y) the rod leans toward, and how far. */
  readonly heading: number;
  readonly leanDeg: number;
  readonly twist: number;
}

const MIDDLE_H = 0.2;

function outerRod(k: number, share: number, radius: number, leanDeg: number): EnamelRod {
  const heading = (k / 6) * Math.PI * 2 + 0.26;
  return {
    x: Math.cos(heading) * 0.022,
    z: Math.sin(heading) * 0.022,
    baseY: -0.092,
    height: MIDDLE_H * share,
    radius,
    heading,
    leanDeg,
    twist: 0.35 + k * 0.4,
  };
}

export const ENAMEL_RODS: readonly EnamelRod[] = [
  { x: 0, z: 0, baseY: -0.098, height: MIDDLE_H, radius: 0.028, heading: 0, leanDeg: 0, twist: 0.2 },
  outerRod(0, 0.72, 0.021, 17),
  outerRod(1, 0.58, 0.018, 22),
  outerRod(2, 0.8, 0.022, 13),
  outerRod(3, 0.62, 0.019, 20),
  outerRod(4, 0.76, 0.021, 15),
  outerRod(5, 0.55, 0.018, 21),
];

export const SHOULDER = 0.78;
/** Height share and radius share of the three rings under the point. */
const RINGS: ReadonlyArray<readonly [number, number]> = [
  [0.04, 0.78],
  [0.45, 1],
  [SHOULDER, 1],
];
/** Each wide face spans this much either side of its middle; what is left between two faces is the bevel. */
export const FACE_HALF_RAD = (26 * Math.PI) / 180;
const FACE_SHADE: readonly number[] = [1.05, 0.72, 0.95, 0.66, 1.14, 0.82];
const BODY_GAIN = 1.05;
/** How far a shard's normal may lean from its face's (radians), round the rod and up it. */
const SHARD_YAW = 0.36;
const SHARD_PITCH = 0.2;
/** A face's normals also open toward its sides, so light runs across it rather than filling it. */
const FACE_BEND = 0.16;
/** Where the rows of shards meet above the waist (share of the way up to the shoulder), and how far each may stray. */
const SHARD_ROWS: readonly number[] = [0.3, 0.64];
const SHARD_STRAY = 0.13;

// The blue itself is the matcap's; these only darken the root, and leave the star's warm light its red near the points.
const ROOT_COLOR = new THREE.Color(0x6a63b8);
const MID_COLOR = new THREE.Color(0xb4c8f2);
const TIP_COLOR = new THREE.Color(0xf2f6ff);
/** A bevel's light over the faces beside it. */
const EDGE_GAIN = 2.6;

/** A steady 0..1 for a rod, a face and a shard: the same crystal every time. */
function chance(a: number, b: number, c: number): number {
  const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

export interface EnamelRodGeometry {
  readonly geometry: THREE.BufferGeometry;
  /** Each rod's run of vertices and a point inside it. */
  readonly ranges: ReadonlyArray<{ readonly start: number; readonly count: number; readonly centre: THREE.Vector3 }>;
  /** Recolours the points: `lift` 0 as built, 1 at their brightest. */
  setTipLift(lift: number): void;
}

export function rodQuaternion(rod: EnamelRod): THREE.Quaternion {
  const lean = (rod.leanDeg * Math.PI) / 180;
  const axis = new THREE.Vector3(Math.sin(lean) * Math.cos(rod.heading), Math.cos(lean), Math.sin(lean) * Math.sin(rod.heading));
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
  return q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rod.twist));
}

export function buildEnamelRodGeometry(): EnamelRodGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  /** Per vertex: how far up its rod it is, for the tips' brightening. */
  const heights: number[] = [];
  const ranges: Array<{ start: number; count: number; centre: THREE.Vector3 }> = [];
  const col = new THREE.Color();
  const flat = new THREE.Vector3();
  const n = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const up = new THREE.Vector3();
  const side = new THREE.Vector3();

  ENAMEL_RODS.forEach((rod, rodIdx) => {
    const q = rodQuaternion(rod);
    const base = new THREE.Vector3(rod.x, rod.baseY, rod.z);
    const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z).applyQuaternion(q).add(base);
    const start = positions.length / 3;
    up.set(0, 1, 0).applyQuaternion(q);
    // Each rod shows another part of the veils.
    const uOff = chance(rodIdx, 1, 3);
    const vOff = chance(rodIdx, 5, 2);

    /** One corner: its place, how far up the rod (0 to 1), where on the veils, and its share across the face (-1 to 1). */
    interface Corner {
      p: THREE.Vector3;
      h: number;
      u: number;
      s: number;
    }
    /** `yaw` and `pitch` lean the shard's normal; `edge` (0 to 1) brightens a bevel. */
    const tri = (c: readonly [Corner, Corner, Corner], shade: number, edge: number, yaw = 0, pitch = 0, bend = 0): void => {
      flat.crossVectors(ab.subVectors(c[1].p, c[0].p), ac.subVectors(c[2].p, c[0].p)).normalize();
      side.crossVectors(up, flat).normalize();
      for (const k of c) {
        n.copy(flat).addScaledVector(side, Math.tan(yaw + bend * k.s)).addScaledVector(up, Math.tan(pitch)).normalize();
        positions.push(k.p.x, k.p.y, k.p.z);
        normals.push(n.x, n.y, n.z);
        uvs.push(k.u + uOff, k.h * 0.92 + vOff);
        if (k.h < 0.5) col.lerpColors(ROOT_COLOR, MID_COLOR, k.h / 0.5);
        else col.lerpColors(MID_COLOR, TIP_COLOR, Math.min(1, (k.h - 0.5) / 0.5));
        col.multiplyScalar(shade * BODY_GAIN * (1 + edge * (EDGE_GAIN - 1) * (0.35 + 0.65 * k.h)));
        colors.push(col.r, col.g, col.b);
        heights.push(k.h);
      }
    };

    /** The point on ring height `h` (radius share `hr`) at angle `a`. */
    const corner = (a: number, h: number, hr: number, s: number): Corner => ({
      p: at(Math.cos(a) * rod.radius * hr, rod.height * h, Math.sin(a) * rod.radius * hr),
      h,
      u: -a / (Math.PI * 2),
      s,
    });
    /** A point part way across a face: on the straight line between its two edges, not on the round. */
    const across = (l: Corner, r: Corner, s: number): Corner => {
      const k = (s + 1) / 2;
      return { p: l.p.clone().lerp(r.p, k), h: l.h + (r.h - l.h) * k, u: l.u + (r.u - l.u) * k, s };
    };
    /** A point part way up an edge. */
    const lift = (a: Corner, b: Corner, k: number, s: number): Corner => ({ p: a.p.clone().lerp(b.p, k), h: a.h + (b.h - a.h) * k, u: a.u + (b.u - a.u) * k, s });

    const root: Corner = { p: at(0, -0.006, 0), h: 0, u: 0, s: 0 };
    const tip: Corner = { p: at(0, rod.height, 0), h: 1, u: 0, s: 0 };
    /** An upright edge from the foot to the shoulder, with the places its rows of shards meet it. */
    const edgeAt = (a: number, s: number, id: number): Corner[] => {
      const [foot, waist, shoulder] = RINGS.map(([h, hr]) => corner(a, h, hr, s));
      return [foot, waist, ...SHARD_ROWS.map((k, r) => lift(waist, shoulder, k + (chance(rodIdx, id, r + 40) - 0.5) * 2 * SHARD_STRAY, s)), shoulder];
    };
    const edges = Array.from({ length: 12 }, (_, i) => {
      const mid = -(Math.floor(i / 2) / 6) * Math.PI * 2;
      return edgeAt(i % 2 === 0 ? mid + FACE_HALF_RAD : mid - FACE_HALF_RAD, i % 2 === 0 ? -1 : 1, i);
    });

    for (let f = 0; f < 6; f++) {
      const left = edges[f * 2];
      const right = edges[f * 2 + 1];
      const shade = FACE_SHADE[f];
      const face = rodIdx * 7 + f;
      // Every row has two seams across it, never at the same place twice.
      const rows = left.map((l, r) => {
        const cut = (which: 0 | 1): Corner => across(l, right[r], (which === 0 ? -0.72 : 0.1) + 0.62 * chance(face, r, which));
        return [l, cut(0), cut(1), right[r]] as const;
      });
      const top = rows[rows.length - 1];
      // The point's facet is shaded the other way round from the face below, so the shoulder reads.
      const pointShade = FACE_SHADE[(f + 3) % 6];
      for (let c = 0; c < 3; c++) {
        tri([root, rows[0][c + 1], rows[0][c]], shade * 0.7, 0);
        tri([top[c], top[c + 1], { ...tip, u: top[1].u }], pointShade * (0.8 + 0.4 * chance(face, c, 51)), 0, (c - 1) * 0.13, 0, FACE_BEND);
      }
      for (let r = 0; r < rows.length - 1; r++) {
        const lo = rows[r];
        const hi = rows[r + 1];
        for (let c = 0; c < 3; c++) {
          const rising = (r + c + f) % 2 === 0;
          for (let half = 0; half < 2; half++) {
            const id = r * 6 + c * 2 + half;
            const yaw = (chance(face, id, 11) * 2 - 1) * SHARD_YAW;
            const pitch = (chance(face, id, 23) * 2 - 1) * SHARD_PITCH;
            // Mostly dim, a few bright: the far facets that happen to catch the light.
            const tone = shade * (0.55 + 1.5 * chance(face, id, 37) ** 3);
            tri(
              rising
                ? half === 0 ? [lo[c], lo[c + 1], hi[c + 1]] : [lo[c], hi[c + 1], hi[c]]
                : half === 0 ? [lo[c], lo[c + 1], hi[c]] : [lo[c + 1], hi[c + 1], hi[c]],
              tone, 0, yaw, pitch, FACE_BEND,
            );
          }
        }
      }

      // The bevel between this face and the next: the two edges' rows meet it at different heights.
      const next = edges[(f * 2 + 2) % 12];
      const wrap = f === 5 ? 1 : 0;
      const far = next.map((c) => ({ ...c, u: c.u + wrap }));
      tri([root, far[0], right[0]], 0.8, 0);
      for (let i = 0, j = 0; i < right.length - 1 || j < far.length - 1; ) {
        const stepRight = j === far.length - 1 || (i < right.length - 1 && right[i + 1].h <= far[j + 1].h);
        if (stepRight) tri([right[i], far[j], right[++i]], 1, 1);
        else tri([right[i], far[j], far[++j]], 1, 1);
      }
      tri([right[right.length - 1], far[far.length - 1], { ...tip, u: far[0].u }], 1, 1);
    }
    ranges.push({ start, count: positions.length / 3 - start, centre: at(0, rod.height * 0.45, 0) });
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  const colorAttr = new THREE.Float32BufferAttribute(colors, 3);
  geometry.setAttribute('color', colorAttr);
  geometry.computeBoundingSphere();
  const built = Float32Array.from(colors);
  return {
    geometry,
    ranges,
    setTipLift(lift: number): void {
      const out = colorAttr.array as Float32Array;
      for (let v = 0; v < heights.length; v++) {
        const gain = 1 + lift * 0.45 * Math.max(0, (heights[v] - 0.55) / 0.45);
        out[v * 3] = built[v * 3] * gain;
        out[v * 3 + 1] = built[v * 3 + 1] * gain;
        out[v * 3 + 2] = built[v * 3 + 2] * gain;
      }
      colorAttr.needsUpdate = true;
    },
  };
}

export type EnamelElement = 'calcium' | 'phosphate' | 'oxygen' | 'fluoride';

/** Radius, pitch (about X), roll (about Z) and turning speed of each ring. */
export const ORBITS: ReadonlyArray<{ r: number; pitch: number; roll: number; speed: number }> = [
  { r: 0.15, pitch: -0.3, roll: 0.5, speed: 0.7 },
  { r: 0.18, pitch: -0.3, roll: -0.48, speed: -0.55 },
  { r: 0.21, pitch: -0.42, roll: 0.04, speed: 0.45 },
];
export const SLOTS_PER_RING = 8;
/** The eight places on a ring: six of the star atoms and two of fluoride, opposite each other. */
const RING_ELEMENTS: readonly EnamelElement[] = [
  'calcium', 'fluoride', 'phosphate', 'oxygen', 'calcium', 'fluoride', 'phosphate', 'oxygen',
];
export const ENAMEL_ATOMS: ReadonlyArray<{ readonly element: EnamelElement; readonly ring: number; readonly slot: number }> = ORBITS.flatMap(
  (_, ring) => RING_ELEMENTS.map((element, slot) => ({ element, ring, slot })),
);

/** A place on a ring in the room's frame, relative to the crystal. */
export function orbitPoint(ring: number, angle: number, out: THREE.Vector3): THREE.Vector3 {
  const o = ORBITS[ring];
  const x = Math.cos(angle) * o.r;
  const z = Math.sin(angle) * o.r;
  const y = -Math.sin(o.pitch) * z;
  const c = Math.cos(o.roll);
  const s = Math.sin(o.roll);
  return out.set(x * c - y * s, x * s + y * c, z * Math.cos(o.pitch));
}
