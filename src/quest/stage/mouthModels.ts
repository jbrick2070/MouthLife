// The playable mouth's own 3D teeth and gums (Quest only; the web game keeps its drawn ones).
//
// - The dental arch: glossy teeth standing in scalloped gum ridges all round the board, between it and
//   the skyline, as one batch with its own polished shader (drawn once an eye; what is out of view is
//   skipped in the cab).
// - The contact walls between crowns: rows of real crowns in place of the rounded blocks, each row filling
//   exactly its wall's collision box, in the board's own enamel material. So plaque, dye, seals and the
//   close-up street detail all show on them as before.
//
// The shapes come from one small file (scripts/quest/convertRide.mjs), from the page's own origin.

import * as THREE from 'three';
import { buildAlleyWalls, sampleTerrainHeight } from '../../engine/physics/CollisionSystem';
import type { AABB2D, WorldCartridge } from '../../engine/types';
import { decodeRideKit, type RideModel } from '../finale/rideKit';
import teethUrl from '../assets/mouth/teeth.mlk?url';
import type { PropMesh } from './propAssets';
import { QUEST_CROWN_GREEN, QUEST_PEARL_GLSL } from './streetShader';

export const TOOTH_MODELS = ['tooth_incisor', 'tooth_canine', 'tooth_premolar', 'tooth_molar'] as const;
export type ToothModel = (typeof TOOTH_MODELS)[number];
export type MouthKit = ReadonlyMap<string, RideModel>;

let loading: Promise<MouthKit> | null = null;
let loaded: MouthKit | null = null;

/** The decoded teeth and gums, or null until loadMouthKit() has finished. */
export function mouthKitNow(): MouthKit | null {
  return loaded;
}

/** Checks a decoded kit has every shape; throws naming the missing one. */
export function checkMouthKit(kit: MouthKit): MouthKit {
  for (const name of [...TOOTH_MODELS, 'gum_ridge']) if (!kit.has(name)) throw new Error(`mouth: the teeth file has no ${name}`);
  return kit;
}

/** Fetches and decodes the teeth and gums once (a failed load may be tried again). */
export function loadMouthKit(): Promise<MouthKit> {
  loading ??= fetch(teethUrl)
    .then((r) => {
      if (!r.ok) throw new Error(`mouth: ${teethUrl} answered ${r.status}`);
      return r.arrayBuffer();
    })
    .then((data) => (loaded = checkMouthKit(decodeRideKit(data))))
    .catch((err) => {
      loading = null;
      throw err;
    });
  return loading;
}

// ---------------------------------------------------------------- where everything stands (pure)

export interface ArchPiece {
  model: ToothModel | 'gum_ridge';
  x: number;
  y: number;
  z: number;
  /** Radians about +y; the model's front (+z) faces the board. */
  turn: number;
  /** Metres across, up and deep. */
  size: [number, number, number];
}

/** The arch's measures (cartridge units; a metre each in the cab). */
export const ARCH = {
  /** The ridge's middle line, out from the board's edge; its foot, height and depth. */
  out: 4.4,
  foot: -2.4,
  gumTall: 3.1,
  gumDeep: 6.2,
  /** About how long one ridge of five teeth is. */
  ridge: 23,
  perRidge: 5,
  /** The sockets' middles along a ridge one unit long. */
  sockets: [-0.376, -0.188, 0, 0.188, 0.376],
  toothFoot: -0.35,
} as const;

const TOOTH_TALL: Readonly<Record<ToothModel, number>> = { tooth_incisor: 5.1, tooth_canine: 5.5, tooth_premolar: 4.8, tooth_molar: 4.4 };
const TOOTH_DEEP: Readonly<Record<ToothModel, number>> = { tooth_incisor: 2.7, tooth_canine: 3.3, tooth_premolar: 3.6, tooth_molar: 4.1 };

/** The tooth that belongs at a share (0 the middle, 1 the end) of a side of the arch. */
export function toothAt(share: number): ToothModel {
  if (share > 0.72) return 'tooth_molar';
  if (share > 0.45) return 'tooth_premolar';
  return share > 0.32 ? 'tooth_canine' : 'tooth_incisor';
}

/** The board's outline (every city's playable boxes fill one rectangle). */
export function boardRect(c: Pick<WorldCartridge, 'playableMaskBoxes'>): AABB2D {
  const b = c.playableMaskBoxes;
  return {
    minX: Math.min(...b.map((p) => p.minX)),
    maxX: Math.max(...b.map((p) => p.maxX)),
    minZ: Math.min(...b.map((p) => p.minZ)),
    maxZ: Math.max(...b.map((p) => p.maxZ)),
  };
}

/** The arch round a board: gum ridges and the teeth in them. */
export function archPieces(c: Pick<WorldCartridge, 'playableMaskBoxes'>): ArchPiece[] {
  const r = boardRect(c);
  const cx = (r.minX + r.maxX) / 2;
  const cz = (r.minZ + r.maxZ) / 2;
  const out: ArchPiece[] = [];
  const side = (midX: number, midZ: number, alongX: number, alongZ: number, length: number, turn: number, back: boolean) => {
    const n = Math.max(1, Math.round(length / ARCH.ridge));
    const each = length / n;
    const total = n * ARCH.perRidge;
    for (let i = 0; i < n; i++) {
      const at = (i + 0.5) * each - length / 2;
      // Neighbouring ridges run into each other, so no gap shows.
      out.push({ model: 'gum_ridge', x: midX + alongX * at, y: ARCH.foot, z: midZ + alongZ * at, turn, size: [each * 1.06, ARCH.gumTall, ARCH.gumDeep] });
      ARCH.sockets.forEach((s, k) => {
        const slot = i * ARCH.perRidge + k;
        const share = back ? 1 : Math.abs(slot - (total - 1) / 2) / Math.max(1, (total - 1) / 2);
        const model = toothAt(share);
        const a = at + s * each * 1.06;
        out.push({ model, x: midX + alongX * a, y: ARCH.toothFoot, z: midZ + alongZ * a, turn, size: [each * 0.212, TOOTH_TALL[model], TOOTH_DEEP[model]] });
      });
    }
  };
  const w = r.maxX - r.minX + ARCH.out * 2 - 1;
  const d = r.maxZ - r.minZ + ARCH.out * 2 - ARCH.gumDeep;
  side(cx, r.minZ - ARCH.out, 1, 0, w, 0, false);
  side(cx, r.maxZ + ARCH.out, -1, 0, w, Math.PI, false);
  side(r.minX - ARCH.out, cz, 0, -1, d, Math.PI / 2, true);
  side(r.maxX + ARCH.out, cz, 0, 1, d, -Math.PI / 2, true);
  return out;
}

export interface WallTooth {
  model: ToothModel;
  box: AABB2D;
  /** The crown's width runs along x (false: along z). */
  alongX: boolean;
}

/** A contact wall as a row of crowns that together fill its box exactly. */
export function wallTeeth(w: AABB2D): WallTooth[] {
  const dx = w.maxX - w.minX;
  const dz = w.maxZ - w.minZ;
  const alongX = dx >= dz;
  const long = Math.max(dx, dz);
  const short = Math.min(dx, dz);
  const n = Math.max(1, Math.round(long / (short * 1.15)));
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * long;
    const b = ((i + 1) / n) * long;
    const box = alongX ? { minX: w.minX + a, maxX: w.minX + b, minZ: w.minZ, maxZ: w.maxZ } : { minX: w.minX, maxX: w.maxX, minZ: w.minZ + a, maxZ: w.minZ + b };
    return { model: n === 1 ? 'tooth_premolar' : 'tooth_molar', box, alongX };
  });
}

/** The crowns' foot under the ground beside them, and their whole height (units): as tall as the drawn ridges. */
const WALL_FOOT = 0.75;
const WALL_TALL = 2.95;

/** How far outside its wall a crown reads the plaque beside it (the middle of the narrowest alley), and how clear of any other wall (half a cell). */
const REACH = 0.45;
const CLEAR = 0.13;
const inside = (b: AABB2D, x: number, z: number, grow = 0) => x > b.minX - grow && x < b.maxX + grow && z > b.minZ - grow && z < b.maxZ + grow;

/**
 * From a point on a wall's crowns, the way to the nearest stretch of street beside that wall, as [x, z]
 * (units): straight out across one side of the wall, and back onto the board where the wall runs past it.
 */
export function streetBeside(board: AABB2D, walls: readonly AABB2D[], wall: AABB2D, x: number, z: number): [number, number] {
  const onX = Math.max(board.minX + REACH, Math.min(board.maxX - REACH, x));
  const onZ = Math.max(board.minZ + REACH, Math.min(board.maxZ - REACH, z));
  const spots: [number, number][] = [[wall.minX - REACH, onZ], [wall.maxX + REACH, onZ], [onX, wall.minZ - REACH], [onX, wall.maxZ + REACH]];
  let way: [number, number] = [0, 0];
  let nearest = Infinity;
  for (const [sx, sz] of spots) {
    const far = Math.hypot(sx - x, sz - z);
    if (far >= nearest || !inside(board, sx, sz) || walls.some((w) => inside(w, sx, sz, CLEAR))) continue;
    nearest = far;
    way = [sx - x, sz - z];
  }
  return way;
}

/** Every contact wall's crowns in one geometry, with the enamel shader's vertex colours (shade, the crown's mark, height). */
export function buildWallTeeth(c: WorldCartridge, kit: MouthKit): THREE.BufferGeometry | null {
  const walls = [...c.wallBoxes, ...buildAlleyWalls(c)];
  const board = boardRect(c);
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const reach: number[] = [];
  const index: number[] = [];
  for (const wall of walls) {
    const ground = sampleTerrainHeight(c, (wall.minX + wall.maxX) / 2, (wall.minZ + wall.maxZ) / 2);
    for (const t of wallTeeth(wall)) {
      const m = kit.get(t.model)!.near;
      const at = positions.length / 3;
      const bx = t.box.maxX - t.box.minX;
      const bz = t.box.maxZ - t.box.minZ;
      const size = m.max.map((v, k) => v - m.min[k]);
      const sx = (t.alongX ? bx : bz) / size[0];
      const sz = (t.alongX ? bz : bx) / size[2];
      const sy = WALL_TALL / size[1];
      for (let i = 0; i < m.vertexCount; i++) {
        const x = (m.positions[i * 3] - (m.min[0] + m.max[0]) / 2) * sx;
        const h = (m.positions[i * 3 + 1] - m.min[1]) / size[1];
        const z = (m.positions[i * 3 + 2] - (m.min[2] + m.max[2]) / 2) * sz;
        const nx = m.normals[i * 3] / sx;
        const ny = m.normals[i * 3 + 1] / sy;
        const nz = m.normals[i * 3 + 2] / sz;
        const nl = Math.hypot(nx, ny, nz) || 1;
        const cx = (t.box.minX + t.box.maxX) / 2;
        const cz = (t.box.minZ + t.box.maxZ) / 2;
        // Along z: a quarter turn about +y.
        if (t.alongX) {
          positions.push(cx + x, ground - WALL_FOOT + h * WALL_TALL, cz + z);
          normals.push(nx / nl, ny / nl, nz / nl);
        } else {
          positions.push(cx + z, ground - WALL_FOOT + h * WALL_TALL, cz - x);
          normals.push(nz / nl, ny / nl, -nx / nl);
        }
        // Shade gathers at the foot and where two crowns touch.
        const touch = Math.abs(x) / ((size[0] * sx) / 2);
        const foot = Math.min(1, 0.5 + h * 1.3);
        const last = positions.length - 3;
        const [outX, outZ] = streetBeside(board, walls, wall, positions[last], positions[last + 2]);
        reach.push(outX);
        colors.push(Math.max(0.45, foot * (1 - 0.3 * Math.max(0, touch - 0.75) * 4)), QUEST_CROWN_GREEN + outZ, Math.max(0, Math.min(1, (h - 0.25) / 0.72)));
      }
      for (const v of m.indices) index.push(at + v);
    }
  }
  if (positions.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute('aToothId', new THREE.Float32BufferAttribute(reach, 1));
  g.setIndex(index);
  return g;
}

// ---------------------------------------------------------------- the arch, drawn

export const ARCH_CONTACT = { contactFloor: 0.62, betweenTeethFloor: 0.75 } as const;

const ARCH_VERT = /* glsl */ `
  #include <common>
  #include <batching_pars_vertex>
  attribute vec3 color;
  varying vec3 vPos;
  varying vec3 vNor;
  varying vec3 vTint;
  varying float vUp;
  varying float vContact;
  void main() {
    #include <batching_vertex>
    mat3 turn = mat3(batchingMatrix);
    vTint = getBatchingColor(getIndirectIndex(gl_DrawID)).rgb;
    vec4 p = modelMatrix * batchingMatrix * vec4(position, 1.0);
    vPos = p.xyz;
    vNor = mat3(modelMatrix) * (turn * (normal / vec3(dot(turn[0], turn[0]), dot(turn[1], turn[1]), dot(turn[2], turn[2]))));
    vUp = position.y;
    vContact = color.r;
    gl_Position = projectionMatrix * viewMatrix * p;
  }
`;

const ARCH_FRAG = /* glsl */ `
  uniform vec3 uSky;
  uniform vec3 uHorizon;
  uniform float uFar;
  ${QUEST_PEARL_GLSL}
  varying vec3 vPos;
  varying vec3 vNor;
  varying vec3 vTint;
  varying float vUp;
  varying float vContact;
  void main() {
    vec3 n = normalize(vNor);
    vec3 toEye = cameraPosition - vPos;
    float away = length(toEye);
    vec3 v = toEye / away;
    vec3 col;
    if (vTint.g > 0.5) {
      col = questPearl(n, v, vTint, vUp, uSky, uHorizon);
    } else {
      // Gum: coral, wet, lit from inside where it is thin.
      vec3 key = normalize(vec3(0.36, 0.86, 0.35));
      vec3 r = reflect(-v, n);
      float lit = max(0.0, dot(n, key) * 0.6 + 0.4);
      float rim = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
      float shine = max(0.0, dot(r, key));
      col = vTint * (mix(uSky, uHorizon, 0.45) * 0.30 + vec3(0.22) + vec3(0.52, 0.50, 0.46) * lit);
      col += vec3(0.30, 0.06, 0.07) * (rim + 0.25 * lit);
      col += mix(uHorizon, uSky, smoothstep(-0.2, 0.6, r.y)) * rim * 0.6;
      col += vec3(1.0, 0.95, 0.93) * (smoothstep(0.90, 0.96, shine) * 0.42 + pow(shine, 10.0) * 0.14);
    }
    // G3: multiply contact darkening AFTER vTint.g > 0.5 so dark teeth never turn into gum.
    col *= vContact;
    col = mix(col, uHorizon, 1.0 - exp(-away * uFar));
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const ENAMEL_TINT = 0xf6f2ea;

export interface MouthArch {
  mesh: THREE.BatchedMesh;
  /** Skips teeth out of view (right only where the world is drawn at its own size: the cab). */
  setCulling(on: boolean): void;
  /** Metres per cartridge unit, for the far haze. */
  setScale(metresPerUnit: number): void;
  dispose(): void;
}

function smooth01(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** G3: arch geometry with baked per-vertex contact darkening (base meets gum, sides between teeth). */
export function plainGeometry(m: PropMesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
  const ySpan = Math.max(1e-4, m.max[1] - m.min[1]);
  const cols = new Float32Array(m.vertexCount * 3);
  for (let i = 0; i < m.vertexCount; i++) {
    const yNorm = Math.max(0, Math.min(1, (m.positions[i * 3 + 1] - m.min[1]) / ySpan));
    const baseAo = ARCH_CONTACT.contactFloor + (1 - ARCH_CONTACT.contactFloor) * smooth01(0, 0.32, yNorm);
    const side = Math.abs(m.normals[i * 3]);
    const sideAo = 1 - (1 - ARCH_CONTACT.betweenTeethFloor) * smooth01(0.45, 0.92, side);
    const ao = baseAo * sideAo;
    cols[i * 3] = ao;
    cols[i * 3 + 1] = ao;
    cols[i * 3 + 2] = ao;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.setIndex(new THREE.BufferAttribute(m.indices, 1));
  return g;
}

/** The arch of teeth and gums round a city's board. */
export function buildMouthArch(c: WorldCartridge, kit: MouthKit): MouthArch {
  const pieces = archPieces(c);
  const names = [...new Set(pieces.map((p) => p.model))];
  const geos = names.map((n) => plainGeometry(kit.get(n)!.far));
  const material = new THREE.ShaderMaterial({
    name: 'quest-mouth-arch',
    vertexShader: ARCH_VERT,
    fragmentShader: ARCH_FRAG,
    uniforms: {
      uSky: { value: new THREE.Color(c.palette.skyTopHex) },
      uHorizon: { value: new THREE.Color(c.palette.skyHorizonHex) },
      uFar: { value: 0.004 },
    },
  });
  const mesh = new THREE.BatchedMesh(pieces.length, geos.reduce((n, g) => n + g.attributes.position.count, 0), geos.reduce((n, g) => n + g.index!.count, 0), material);
  mesh.name = 'quest-mouth-arch';
  const ids = new Map(names.map((n, i) => [n, mesh.addGeometry(geos[i])]));
  for (const g of geos) g.dispose();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const enamel = new THREE.Color(ENAMEL_TINT);
  const gum = new THREE.Color(c.palette.gingivaHex);
  for (const p of pieces) {
    const shape = kit.get(p.model)!.far;
    const s = p.size.map((v, k) => v / (shape.max[k] - shape.min[k]));
    const id = mesh.addInstance(ids.get(p.model)!);
    mesh.setMatrixAt(id, m.compose(new THREE.Vector3(p.x, p.y - shape.min[1] * s[1], p.z), q.setFromAxisAngle(up, p.turn), new THREE.Vector3(s[0], s[1], s[2])));
    mesh.setColorAt(id, p.model === 'gum_ridge' ? gum : enamel);
  }
  mesh.sortObjects = false;
  mesh.perObjectFrustumCulled = false;
  return {
    mesh,
    setCulling: (on) => {
      mesh.perObjectFrustumCulled = on;
    },
    setScale: (metresPerUnit) => {
      material.uniforms.uFar.value = 0.004 * metresPerUnit;
    },
    dispose: () => {
      mesh.dispose();
      material.dispose();
    },
  };
}
