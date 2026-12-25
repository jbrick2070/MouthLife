// The prologue's crystal: a cluster of six-sided enamel rods with the atoms that build it.
// The rods are cut like a gem: each wide face is a mosaic of shards whose normals lean a little apart, as the
// far facets of a clear stone look through its near ones, so tones cross a face as it turns. Their paint is
// gemPaint.ts: a sapphire matcap and a picture of the veils inside.
// Every material matches the flags of one the prologue already draws, so no shader program is added:
// the matcap ones those of the hardness samples (vertex colours and a picture), the light ones the story card's.
// The atoms are children of the crystal (they follow the hand), but their places are worked out in the
// room's frame, so the crystal's own slow turn never swings a ring down over the card.

import * as THREE from 'three';
import { patchMatcap, type CabPaint } from '../cockpit/cabMaterials';
import { WHITE_MAP } from '../stage/streetProps';
import { TUNING } from '../tuning';
import { gemMatcap, gemVeils } from './gemPaint';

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

/** The cluster is modelled for this `prologueCrystalRadiusM` and scaled from it. */
const MODEL_RADIUS_M = 0.075;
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

const SHOULDER = 0.78;
/** Height share and radius share of the three rings under the point. */
const RINGS: ReadonlyArray<readonly [number, number]> = [
  [0.04, 0.78],
  [0.45, 1],
  [SHOULDER, 1],
];
/** Each wide face spans this much either side of its middle; what is left between two faces is the bevel. */
const FACE_HALF_RAD = (26 * Math.PI) / 180;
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

function rodQuaternion(rod: EnamelRod): THREE.Quaternion {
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

// --- Atoms ---

export type EnamelElement = 'calcium' | 'phosphate' | 'oxygen' | 'fluoride';
const ELEMENTS: readonly EnamelElement[] = ['calcium', 'phosphate', 'oxygen', 'fluoride'];
const ELEMENT_HEX: Record<EnamelElement, number> = { calcium: 0xfde68a, phosphate: 0xfb923c, oxygen: 0xf87171, fluoride: 0x2dd4bf };

/** Radius, pitch (about X), roll (about Z) and turning speed of each ring. */
const ORBITS: ReadonlyArray<{ r: number; pitch: number; roll: number; speed: number }> = [
  { r: 0.15, pitch: -0.3, roll: 0.5, speed: 0.7 },
  { r: 0.18, pitch: -0.3, roll: -0.48, speed: -0.55 },
  { r: 0.21, pitch: -0.42, roll: 0.04, speed: 0.45 },
];
const SLOTS_PER_RING = 8;
/** The eight places on a ring: six of the star atoms and two of fluoride, opposite each other. */
const RING_ELEMENTS: readonly EnamelElement[] = [
  'calcium', 'fluoride', 'phosphate', 'oxygen', 'calcium', 'fluoride', 'phosphate', 'oxygen',
];
export const ENAMEL_ATOMS: ReadonlyArray<{ readonly element: EnamelElement; readonly ring: number; readonly slot: number }> = ORBITS.flatMap(
  (_, ring) => RING_ELEMENTS.map((element, slot) => ({ element, ring, slot })),
);

const ATOM_RADIUS_M = 0.0085;
const STREAM_SEC = 3;
const STREAM_STAGGER_SEC = 1;
const FLUORIDE_EVERY_SEC = 0.5;
const FLUORIDE_FLIGHT_SEC = 0.6;
/** How long atoms take to move to their new places when the part changes. */
const SETTLE_SEC = 0.8;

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

/** Where each fluoride atom locks on: the outward face of each outer rod, near its shoulder. */
function fluorideSeats(): THREE.Vector3[] {
  return ENAMEL_RODS.slice(1).map((rod) => {
    const q = rodQuaternion(rod);
    const inv = q.clone().invert();
    const outward = new THREE.Vector3(Math.cos(rod.heading), 0, Math.sin(rod.heading)).applyQuaternion(inv);
    // The wide face that looks most nearly away from the middle.
    const step = Math.PI / 3;
    const a = Math.round(Math.atan2(outward.z, outward.x) / step) * step;
    const r = rod.radius * Math.cos(FACE_HALF_RAD) + ATOM_RADIUS_M * 0.5;
    return new THREE.Vector3(Math.cos(a) * r, rod.height * 0.62, Math.sin(a) * r)
      .applyQuaternion(q)
      .add(new THREE.Vector3(rod.x, rod.baseY, rod.z));
  });
}

/** Where each atom comes in from: far off, always above and beyond the crystal, never past the player's face. */
function streamStart(i: number): THREE.Vector3 {
  const frac = (v: number) => v - Math.floor(v);
  return new THREE.Vector3(Math.cos(i * 2.39996), 0.35 + 0.7 * frac(i * 0.618), -0.25 - 0.9 * frac(i * 0.381))
    .normalize()
    .multiplyScalar(1.25 + 0.5 * frac(i * 0.754));
}

// --- Light (glow and halos) ---

/** A soft round spot, white, its strength in alpha: `tints` side by side make one atlas. */
export function spotTexture(tints: readonly number[], px: number, core: number): THREE.DataTexture {
  const w = px * tints.length;
  const data = new Uint8Array(w * px * 4);
  const rgb = new THREE.Color();
  tints.forEach((hex, t) => {
    rgb.setHex(hex, THREE.LinearSRGBColorSpace);
    for (let j = 0; j < px; j++) {
      for (let i = 0; i < px; i++) {
        const r = Math.hypot(((i + 0.5) / px) * 2 - 1, ((j + 0.5) / px) * 2 - 1);
        const fall = Math.max(0, 1 - r);
        const alpha = Math.min(1, fall * fall * (1 + core * Math.max(0, 1 - r * 2.5)));
        const k = (j * w + t * px + i) * 4;
        data[k] = Math.round(rgb.r * 255);
        data[k + 1] = Math.round(rgb.g * 255);
        data[k + 2] = Math.round(rgb.b * 255);
        data[k + 3] = Math.round(alpha * 255);
      }
    }
  });
  const tex = new THREE.DataTexture(data, w, px);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** The story card's flags, so the program is shared. */
export function lightMaterial(map: THREE.Texture): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    fog: false,
    toneMapped: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** Glow colour, strength and size in each of the four parts. */
const GLOW: ReadonlyArray<{ color: THREE.Color; strength: number; size: number; lift: number }> = [
  { color: new THREE.Color(0x3b82f6), strength: 0.6, size: 1, lift: 0 },
  { color: new THREE.Color(0x3b82f6), strength: 0.4, size: 0.8, lift: 0 },
  { color: new THREE.Color(0x14b8a6), strength: 0.75, size: 1.05, lift: 0.15 },
  { color: new THREE.Color(0x60a5fa), strength: 1, size: 1.3, lift: 1 },
];
const GLOW_SIZE_M = 0.42;
const GLOW_BEHIND_M = 0.075;
const HALO_HALF_M = 0.022;
/** The faint line each ring of atoms runs on: its colour, width and pieces. */
const TRACK_HEX = 0x466594;
const TRACK_HALF_M = 0.0045;
const TRACK_STEPS = 48;

export interface EnamelCrystal {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshMatcapMaterial>;
  setBeat(i: number): void;
  /**
   * Call after the mesh has been posed for the frame. `toViewer` points from the crystal to the player's
   * head, in the mesh's parent frame.
   */
  update(clockSec: number, dt: number, reducedMotion: boolean, held?: boolean, toViewer?: THREE.Vector3): void;
  /** Where atom `i` is now, in the mesh's own frame. */
  atomPosition(i: number, out: THREE.Vector3): THREE.Vector3;
  dispose(): void;
}

const NO_TINT: THREE.IUniform<number> = { value: 0 };

/** The rods' paint, for the crystal and the enamel sample. Its two pictures are kept; dispose only the material. */
export function gemMaterial(paint: CabPaint): THREE.MeshMatcapMaterial {
  const m = new THREE.MeshMatcapMaterial({ matcap: gemMatcap(), color: 0xffffff, vertexColors: true, map: gemVeils() });
  m.name = 'prologue-paint-gem';
  // A gem keeps its own blue: the cab's paint leans toward the city's colour, this does not.
  patchMatcap(m, paint.tint, NO_TINT);
  return m;
}

export function buildEnamelCrystal(paint: CabPaint): EnamelCrystal {
  const gloss = (): THREE.MeshMatcapMaterial => {
    const m = new THREE.MeshMatcapMaterial({ matcap: paint.matcaps.gloss, color: 0xffffff, vertexColors: true, map: WHITE_MAP });
    m.name = 'prologue-paint-gloss';
    patchMatcap(m, paint.tint, paint.tintMix);
    return m;
  };

  const rods = buildEnamelRodGeometry();
  const rodScale = TUNING.prologueCrystalRadiusM.value / MODEL_RADIUS_M;
  rods.geometry.scale(rodScale, rodScale, rodScale);
  const mesh = new THREE.Mesh(rods.geometry, gemMaterial(paint));
  mesh.name = 'quest-prologue-crystal';

  // All 24 atoms in one geometry (one draw call); their vertices are moved, never their material.
  const count = ENAMEL_ATOMS.length;
  const ball = new THREE.SphereGeometry(ATOM_RADIUS_M, 10, 8);
  const ballPos = Float32Array.from(ball.getAttribute('position').array);
  const ballNor = ball.getAttribute('normal').array;
  const ballIdx = ball.getIndex()!.array;
  const verts = ballPos.length / 3;
  const atomPos = new THREE.BufferAttribute(new Float32Array(ballPos.length * count), 3);
  atomPos.setUsage(THREE.DynamicDrawUsage);
  const atomNor = new Float32Array(ballPos.length * count);
  const atomCol = new Float32Array(ballPos.length * count);
  const atomIdx: number[] = [];
  const tmpColor = new THREE.Color();
  ENAMEL_ATOMS.forEach((atom, a) => {
    atomNor.set(ballNor, a * ballPos.length);
    tmpColor.setHex(ELEMENT_HEX[atom.element]);
    for (let v = 0; v < verts; v++) tmpColor.toArray(atomCol, (a * verts + v) * 3);
    for (let k = 0; k < ballIdx.length; k++) atomIdx.push(ballIdx[k] + a * verts);
  });
  ball.dispose();
  const atomGeo = new THREE.BufferGeometry();
  atomGeo.setAttribute('position', atomPos);
  atomGeo.setAttribute('normal', new THREE.BufferAttribute(atomNor, 3));
  atomGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(verts * count * 2), 2));
  atomGeo.setAttribute('color', new THREE.BufferAttribute(atomCol, 3));
  atomGeo.setIndex(atomIdx);
  const atomMesh = new THREE.Mesh(atomGeo, gloss());
  atomMesh.name = 'quest-prologue-atoms';
  atomMesh.frustumCulled = false;

  // A halo for each atom (what makes it a point of light while still far off), then the rings' tracks,
  // drawn together from one strip of spots: one tile an element and one for the tracks.
  const tiles = ELEMENTS.length + 1;
  const trackBase = count * 4;
  const trackVerts = ORBITS.length * (TRACK_STEPS + 1) * 2;
  const haloPos = new THREE.BufferAttribute(new Float32Array((trackBase + trackVerts) * 3), 3);
  haloPos.setUsage(THREE.DynamicDrawUsage);
  const haloUv = new Float32Array((trackBase + trackVerts) * 2);
  const haloIdx: number[] = [];
  ENAMEL_ATOMS.forEach((atom, a) => {
    const tile = ELEMENTS.indexOf(atom.element);
    const u0 = tile / tiles;
    const u1 = (tile + 1) / tiles;
    haloUv.set([u0, 0, u1, 0, u1, 1, u0, 1], a * 8);
    const v = a * 4;
    haloIdx.push(v, v + 1, v + 2, v, v + 2, v + 3);
  });
  // A track samples the line down the middle of its spot, so it is bright along its centre and soft at its sides.
  const trackU = (ELEMENTS.length + 0.5) / tiles;
  for (let ring = 0; ring < ORBITS.length; ring++) {
    for (let i = 0; i <= TRACK_STEPS; i++) {
      const v = trackBase + (ring * (TRACK_STEPS + 1) + i) * 2;
      haloUv.set([trackU, 0.2, trackU, 0.8], v * 2);
      if (i < TRACK_STEPS) haloIdx.push(v, v + 1, v + 3, v, v + 3, v + 2);
    }
  }
  const haloGeo = new THREE.BufferGeometry();
  haloGeo.setAttribute('position', haloPos);
  haloGeo.setAttribute('uv', new THREE.BufferAttribute(haloUv, 2));
  haloGeo.setIndex(haloIdx);
  const haloTex = spotTexture([...ELEMENTS.map((e) => ELEMENT_HEX[e]), TRACK_HEX], 32, 1.5);
  const haloMesh = new THREE.Mesh(haloGeo, lightMaterial(haloTex));
  haloMesh.name = 'quest-prologue-halos';
  haloMesh.frustumCulled = false;
  haloMesh.renderOrder = 6;

  const glowTex = spotTexture([0xffffff], 64, 0.5);
  const glowGeo = new THREE.PlaneGeometry(GLOW_SIZE_M, GLOW_SIZE_M);
  const glow = new THREE.Mesh(glowGeo, lightMaterial(glowTex));
  glow.name = 'quest-prologue-glow';
  glow.renderOrder = 5;

  mesh.add(glow, atomMesh, haloMesh);

  const seats = fluorideSeats().map((s) => s.multiplyScalar(rodScale));
  const starts = ENAMEL_ATOMS.map((_, i) => streamStart(i));
  const current = ENAMEL_ATOMS.map(() => new THREE.Vector3());
  const from = ENAMEL_ATOMS.map(() => new THREE.Vector3());
  /** The rings' frame inside the crystal's: undoes its turn while idle, kept as it was while held. */
  const frame = new THREE.Quaternion();
  /** How far a hand has turned the rings from upright; eased away once it lets go. */
  const ringTurn = new THREE.Quaternion();
  const upright = new THREE.Quaternion();
  const unturn = new THREE.Quaternion();
  const target = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const facing = new THREE.Quaternion();
  const ahead = new THREE.Vector3(0, 0, 1);
  const look3 = new THREE.Vector3();

  let beat = 0;
  let beatSec = 0;
  let settle = 1;
  let phase = 0;
  let spin = 1;
  /** The atoms' size: 0 while the hardness samples are out. */
  let shown = 1;
  /** How wide the rings' tracks are drawn, 0 to 1. */
  let tracks = 0;
  let glowStrength = GLOW[0].strength;
  let glowScale = GLOW[0].size;
  const glowColor = glow.material.color.copy(GLOW[0].color);

  const ease = (t: number) => {
    const u = Math.max(0, Math.min(1, t));
    return u * u * (3 - 2 * u);
  };

  function update(clockSec: number, dt: number, reducedMotion: boolean, held = false, toViewer?: THREE.Vector3): void {
    const step = Math.max(0, Math.min(0.05, dt));
    beatSec += step;
    const blend = reducedMotion ? 1 : Math.min(1, step * 4);
    settle = reducedMotion ? 1 : Math.min(1, settle + step / SETTLE_SEC);
    spin = held ? Math.max(0, spin - step * 2) : Math.min(1, spin + step * 2);
    if (!reducedMotion) phase += step * spin;
    const want = beat === 1 ? 0 : 1;
    shown = reducedMotion ? want : want > shown ? Math.min(1, shown + step * 2) : Math.max(0, shown - step * 2);

    unturn.copy(mesh.quaternion).invert();
    if (held) ringTurn.copy(mesh.quaternion).multiply(frame);
    else {
      if (reducedMotion) ringTurn.identity();
      else ringTurn.slerp(upright, Math.min(1, step * 6));
      frame.copy(unturn).multiply(ringTurn);
    }

    // The light quads face the player's head, however the crystal is turned or wherever it is held.
    look3.copy(toViewer ?? ahead);
    if (look3.lengthSq() < 1e-8) look3.copy(ahead);
    facing.setFromUnitVectors(ahead, look3.normalize());
    glow.quaternion.copy(unturn).multiply(facing);
    right.set(1, 0, 0).applyQuaternion(glow.quaternion);
    up.set(0, 1, 0).applyQuaternion(glow.quaternion);
    const pos = atomPos.array as Float32Array;
    const halo = haloPos.array as Float32Array;
    let fluoride = 0;
    for (let a = 0; a < count; a++) {
      const atom = ENAMEL_ATOMS[a];
      orbitPoint(atom.ring, (atom.slot / SLOTS_PER_RING) * Math.PI * 2 + atom.ring * 0.33 + phase * ORBITS[atom.ring].speed, target);
      let far = 0;
      if (beat === 0 && !reducedMotion) {
        const delay = ((a * 7) % count) * (STREAM_STAGGER_SEC / count);
        const e = ease((beatSec - delay) / STREAM_SEC);
        far = 1 - e;
        if (far > 0) {
          // A spiral that tightens as the atom arrives, always kept above the straight way in.
          const angle = far * Math.PI * 4 + a;
          const wide = 0.22 * far * Math.min(1, e * 3);
          offset.copy(starts[a]).multiplyScalar(far);
          offset.x += Math.cos(angle) * wide;
          offset.y += Math.sin(angle) * wide;
          target.add(offset);
        }
      }
      target.applyQuaternion(frame);

      let locked = 0;
      if (atom.element === 'fluoride') {
        // Each takes the face of its own outer rod.
        const k = fluoride++;
        if (beat === 2) {
          locked = reducedMotion ? 1 : ease((beatSec - SETTLE_SEC * 0.5 - k * FLUORIDE_EVERY_SEC) / FLUORIDE_FLIGHT_SEC);
          target.lerp(seats[k], locked);
        }
      }
      const at = current[a];
      if (settle < 1) at.lerpVectors(from[a], target, ease(settle));
      else at.copy(target);

      const size = shown * (1 + locked * 0.2);
      const base = a * ballPos.length;
      for (let v = 0; v < ballPos.length; v += 3) {
        pos[base + v] = at.x + ballPos[v] * size;
        pos[base + v + 1] = at.y + ballPos[v + 1] * size;
        pos[base + v + 2] = at.z + ballPos[v + 2] * size;
      }
      const half = shown * (HALO_HALF_M + 0.022 * far);
      for (let c = 0; c < 4; c++) {
        const sx = c === 1 || c === 2 ? half : -half;
        const sy = c >= 2 ? half : -half;
        const i = a * 12 + c * 3;
        halo[i] = at.x + right.x * sx + up.x * sy;
        halo[i + 1] = at.y + right.y * sx + up.y * sy;
        halo[i + 2] = at.z + right.z * sx + up.z * sy;
      }
    }
    // The tracks widen out of nothing as the first atoms arrive, and never jump when the part changes.
    const trackWant = beat === 1 ? 0 : beat === 0 && !reducedMotion ? ease((beatSec - STREAM_SEC * 0.6) / (STREAM_SEC * 0.6)) : 1;
    tracks = reducedMotion ? trackWant : tracks + Math.max(-step * 2, Math.min(step * 1.5, trackWant - tracks));
    for (let ring = 0; ring < ORBITS.length; ring++) {
      for (let i = 0; i <= TRACK_STEPS; i++) {
        orbitPoint(ring, (i / TRACK_STEPS) * Math.PI * 2, target);
        // Widened away from the ring's centre in the player's view.
        offset.set(target.x, target.y, 0).normalize().multiplyScalar(TRACK_HALF_M * tracks);
        const v = (trackBase + (ring * (TRACK_STEPS + 1) + i) * 2) * 3;
        right.copy(target).sub(offset).applyQuaternion(frame).toArray(halo, v);
        right.copy(target).add(offset).applyQuaternion(frame).toArray(halo, v + 3);
      }
    }
    atomPos.needsUpdate = true;
    haloPos.needsUpdate = true;
    atomMesh.visible = shown > 0;
    haloMesh.visible = shown > 0;

    const look = GLOW[beat];
    glowColor.lerp(look.color, blend);
    glowStrength += (look.strength - glowStrength) * blend;
    glowScale += (look.size - glowScale) * blend;
    const breathe = reducedMotion ? 0 : Math.sin(clockSec * 1.3) * 0.04;
    glow.material.opacity = glowStrength;
    glow.scale.setScalar(glowScale * (1 + breathe));
    glow.position.set(0, 0.012, -GLOW_BEHIND_M).applyQuaternion(glow.quaternion);
  }

  return {
    mesh,
    setBeat(i: number): void {
      beat = Math.max(0, Math.min(GLOW.length - 1, Math.round(i)));
      beatSec = 0;
      for (let a = 0; a < count; a++) from[a].copy(current[a]);
      // The first part has its own way in.
      settle = beat === 0 ? 1 : 0;
      rods.setTipLift(GLOW[beat].lift);
    },
    update,
    atomPosition(i: number, out: THREE.Vector3): THREE.Vector3 {
      return out.copy(current[i]);
    },
    dispose(): void {
      mesh.clear();
      for (const g of [rods.geometry, atomGeo, haloGeo, glowGeo]) g.dispose();
      for (const m of [mesh.material, atomMesh.material, haloMesh.material, glow.material]) m.dispose();
      haloTex.dispose();
      glowTex.dispose();
    },
  };
}
