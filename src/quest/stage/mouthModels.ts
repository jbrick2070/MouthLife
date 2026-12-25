// The playable mouth's own 3D teeth and gums (Quest only; the web game keeps its drawn ones).
//
// - The dental arch: glossy teeth standing in scalloped gum ridges all round the board, between it and
//   the skyline, as one batch with its own polished shader (drawn once an eye; what is out of view is
//   skipped in the cab).
// - The contact walls between crowns: rows of real crowns in place of the rounded blocks, each row filling
//   exactly its wall's collision box, in the board's own enamel material. So plaque, dye, seals and the
//   close-up street detail all show on them as before.
//
// The shapes come from one small file (scripts/quest/mouth_shapes.py cuts them from their originals, with a
// baked shade in their colours; scripts/quest/convertRide.mjs packs them), from the page's own origin.

import * as THREE from 'three';
import { buildAlleyWalls, sampleTerrainHeight } from '../../engine/physics/CollisionSystem';
import type { AABB2D, WorldCartridge } from '../../engine/types';
import { decodeRideKit, type RideModel } from '../finale/rideKit';
import teethUrl from '../assets/mouth/teeth.mlk?url';
import { skyMirrorUniforms } from './paintedSky';
import type { PropMesh } from './propAssets';
import { CITY_SKY_LIGHT } from './skyLook';
import { QUEST_CROWN_GREEN, QUEST_PEARL_GLSL } from './streetShader';

export const TOOTH_MODELS = ['tooth_incisor', 'tooth_canine', 'tooth_premolar', 'tooth_molar'] as const;
export type ToothModel = (typeof TOOTH_MODELS)[number];
/** The crowns between districts: the same teeth, cut for standing in the street. */
export const CROWN_MODELS = ['crown_premolar', 'crown_molar'] as const;
export type CrownModel = (typeof CROWN_MODELS)[number];
export type MouthKit = ReadonlyMap<string, RideModel>;

let loading: Promise<MouthKit> | null = null;
let loaded: MouthKit | null = null;

/** The decoded teeth and gums, or null until loadMouthKit() has finished. */
export function mouthKitNow(): MouthKit | null {
  return loaded;
}

/** Checks a decoded kit has every shape; throws naming the missing one. */
export function checkMouthKit(kit: MouthKit): MouthKit {
  for (const name of [...TOOTH_MODELS, ...CROWN_MODELS, 'gum_ridge']) if (!kit.has(name)) throw new Error(`mouth: the teeth file has no ${name}`);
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
  /** Metres across, up and deep: a tooth's whole size, its root end included; a ridge's by its five teeth. */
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
  toothFoot: -0.85,
} as const;

const TOOTH_TALL: Readonly<Record<ToothModel, number>> = { tooth_incisor: 5.6, tooth_canine: 6, tooth_premolar: 5.3, tooth_molar: 4.9 };
const TOOTH_DEEP: Readonly<Record<ToothModel, number>> = { tooth_incisor: 2.7, tooth_canine: 3.3, tooth_premolar: 3.6, tooth_molar: 4.1 };

/**
 * The size of one ridge of five teeth in the ridge's own shape. The shape runs on past them at both ends, exactly
 * along the next ridge, so ridges join without a seam and the arch's corners are closed.
 */
const RIDGE_UNIT = [1, 0.256, 0.39] as const;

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
  model: CrownModel;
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
    return { model: n === 1 ? 'crown_premolar' : 'crown_molar', box, alongX };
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

/** How bright a crown's side is where its row ends at an alley, and from where to where (shares of half its width) it gets so. */
const BARE_SIDE = { shade: 0.95, from: 0.5, to: 0.86 } as const;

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
    const row = wallTeeth(wall);
    // Each crown was baked standing between two others. Where the row ends at an alley its side stands free, and
    // the shade of a neighbour that is not there looked like a stain on it.
    const free = (x: number, z: number) => inside(board, x, z) && !walls.some((w) => w !== wall && inside(w, x, z, CLEAR));
    const [midX, midZ] = [(wall.minX + wall.maxX) / 2, (wall.minZ + wall.maxZ) / 2];
    const ends = row[0].alongX ? [free(wall.minX - CLEAR, midZ), free(wall.maxX + CLEAR, midZ)] : [free(midX, wall.minZ - CLEAR), free(midX, wall.maxZ + CLEAR)];
    for (const [k, t] of row.entries()) {
      // The crown's own -x side, then its +x side (a row along z is turned: its own +x looks toward -z).
      const bare = t.alongX ? [k === 0 && ends[0], k === row.length - 1 && ends[1]] : [k === row.length - 1 && ends[1], k === 0 && ends[0]];
      const m = kit.get(t.model)!.near;
      const at = positions.length / 3;
      const bx = t.box.maxX - t.box.minX;
      const bz = t.box.maxZ - t.box.minZ;
      const size = m.max.map((v, k) => v - m.min[k]);
      const sx = (t.alongX ? bx : bz) / size[0];
      const sz = (t.alongX ? bz : bx) / size[2];
      const sy = WALL_TALL / m.max[1];
      for (let i = 0; i < m.vertexCount; i++) {
        const x = (m.positions[i * 3] - (m.min[0] + m.max[0]) / 2) * sx;
        const h = m.positions[i * 3 + 1] / m.max[1];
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
        const last = positions.length - 3;
        const [outX, outZ] = streetBeside(board, walls, wall, positions[last], positions[last + 2]);
        reach.push(outX);
        // The baked shade gathers in the folds and where two crowns touch; the foot is a little darker still.
        const out = (2 * x) / (size[0] * sx);
        const clear = bare[out < 0 ? 0 : 1] ? THREE.MathUtils.smoothstep(Math.abs(out), BARE_SIDE.from, BARE_SIDE.to) : 0;
        const baked = m.colors[i * 3] + Math.max(0, BARE_SIDE.shade - m.colors[i * 3]) * clear;
        colors.push(Math.max(0.45, baked * Math.min(1, 0.6 + h)), QUEST_CROWN_GREEN + outZ, Math.max(0, Math.min(1, (h - 0.25) / 0.72)));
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

/** The darkest the arch's baked shade may make a tooth or the gum (deep between two teeth, at the neck). */
export const ARCH_SHADE_FLOOR = 0.46;

/** Half a tooth's neck where it goes into the gum, along and across the ridge's own shape; the sockets are 0.188 apart. */
const NECK_GLSL = '#define NECK_X 0.078\n#define NECK_Z 0.104\n#define NECK_APART (0.188 / NECK_X)';

const ARCH_VERT = /* glsl */ `
  #include <common>
  #include <batching_pars_vertex>
  ${NECK_GLSL}
  attribute vec3 color;
  varying vec3 vPos;
  varying vec3 vNor;
  varying vec3 vTint;
  varying float vUp;
  varying float vContact;
  varying vec2 vNeck;
  void main() {
    #include <batching_vertex>
    mat3 turn = mat3(batchingMatrix);
    vTint = getBatchingColor(getIndirectIndex(gl_DrawID)).rgb;
    vec4 p = modelMatrix * batchingMatrix * vec4(position, 1.0);
    vPos = p.xyz;
    vNor = mat3(modelMatrix) * (turn * (normal / vec3(dot(turn[0], turn[0]), dot(turn[1], turn[1]), dot(turn[2], turn[2]))));
    vUp = position.y;
    vContact = color.r;
    vNeck = position.xz / vec2(NECK_X, NECK_Z);
    gl_Position = projectionMatrix * viewMatrix * p;
  }
`;

const ARCH_FRAG = /* glsl */ `
  ${NECK_GLSL}
  uniform vec3 uSky;
  uniform vec3 uHorizon;
  uniform vec3 uPaintedSky;
  uniform vec3 uPaintedHorizon;
  uniform float uQuestMirrorOn;
  uniform float uFar;
  ${QUEST_PEARL_GLSL}
  varying vec3 vPos;
  varying vec3 vNor;
  varying vec3 vTint;
  varying float vUp;
  varying float vContact;
  varying vec2 vNeck;
  void main() {
    vec3 n = normalize(vNor);
    vec3 toEye = cameraPosition - vPos;
    float away = length(toEye);
    vec3 v = toEye / away;
    // The city's painted sky, once it is up, lights the mouth in place of the plain one.
    vec3 sky = mix(uSky, uPaintedSky, uQuestMirrorOn);
    vec3 horizon = mix(uHorizon, uPaintedHorizon, uQuestMirrorOn);
    vec3 col;
    if (vTint.g > 0.5) {
      col = questPearl(n, v, vTint, vUp, sky, horizon);
    } else {
      // Gum: coral, wet, lit from inside where it is thin.
      vec3 key = normalize(vec3(0.36, 0.86, 0.35));
      vec3 r = reflect(-v, n);
      float lit = max(0.0, dot(n, key) * 0.6 + 0.4);
      float rim = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
      float shine = max(0.0, dot(r, key));
      col = vTint * (mix(sky, horizon, 0.45) * 0.30 + vec3(0.22) + vec3(0.52, 0.50, 0.46) * lit);
      col += vec3(0.30, 0.06, 0.07) * (rim + 0.25 * lit);
      col += mix(horizon, sky, smoothstep(-0.2, 0.6, r.y)) * rim * 0.6;
      col += vec3(1.0, 0.95, 0.93) * (smoothstep(0.78, 1.0, shine) * 0.20 + pow(shine, 10.0) * 0.12);
      // Deeper and redder round each neck, where the tooth keeps the light out, so every tooth stands in the gum.
      float along = (fract(vNeck.x / NECK_APART + 0.5) - 0.5) * NECK_APART;
      col *= mix(vec3(0.42, 0.26, 0.29), vec3(1.0), smoothstep(0.85, 1.75, length(vec2(along, vNeck.y))));
    }
    // G3: multiply the baked shade AFTER vTint.g > 0.5 so dark teeth never turn into gum.
    col *= vContact;
    col = mix(col, horizon, 1.0 - exp(-away * uFar));
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const ENAMEL_TINT = 0xf6f2ea;

/** One tooth's enamel: up to 6% darker than the brightest, a touch warmer or cooler, as no two teeth are alike. */
export function enamelTint(index: number, out = new THREE.Color()): THREE.Color {
  const dim = 0.94 + 0.06 * ((index * 0.618) % 1);
  const warm = ((index * 0.382 + 0.2) % 1) - 0.5;
  out.setHex(ENAMEL_TINT);
  return out.setRGB(out.r * dim * (1 + warm * 0.03), out.g * dim, out.b * dim * (1 - warm * 0.07));
}

/** The teeth nearest the eye take their close shape: how many at most, how near (units), and how much farther before they give it back. */
export const ARCH_CLOSE = { most: 5, within: 14, slack: 2, everySec: 0.5 } as const;

export interface MouthArch {
  mesh: THREE.BatchedMesh;
  /** Skips teeth out of view (right only where the world is drawn at its own size: the cab). */
  setCulling(on: boolean): void;
  /** Metres per cartridge unit, for the far haze. */
  setScale(metresPerUnit: number): void;
  /** Gives the teeth nearest the eye (units), and the gum they stand in, their close shape; looks twice a second. */
  update(eye: { x: number; z: number }, nowSec: number): void;
  dispose(): void;
}

/** G3: a shape of the arch with its baked shade (darker at the neck, in the folds and between teeth) as its colour. */
export function plainGeometry(m: PropMesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
  g.setAttribute('color', new THREE.BufferAttribute(m.colors.map((v) => ARCH_SHADE_FLOOR + (1 - ARCH_SHADE_FLOOR) * v), 3));
  g.setIndex(new THREE.BufferAttribute(m.indices, 1));
  return g;
}

/** The arch of teeth and gums round a city's board. */
export function buildMouthArch(c: WorldCartridge, kit: MouthKit): MouthArch {
  const pieces = archPieces(c);
  const names = [...new Set(pieces.map((p) => p.model))];
  const farGeos = names.map((n) => plainGeometry(kit.get(n)!.far));
  const nearGeos = names.map((n) => plainGeometry(kit.get(n)!.near));
  const geos = [...farGeos, ...nearGeos];
  const light = CITY_SKY_LIGHT[c.hostId];
  const material = new THREE.ShaderMaterial({
    name: 'quest-mouth-arch',
    vertexShader: ARCH_VERT,
    fragmentShader: ARCH_FRAG,
    uniforms: {
      uSky: { value: new THREE.Color(c.palette.skyTopHex) },
      uHorizon: { value: new THREE.Color(c.palette.skyHorizonHex) },
      uPaintedSky: { value: new THREE.Color(light?.up ?? c.palette.skyTopHex) },
      uPaintedHorizon: { value: new THREE.Color(light?.horizon ?? c.palette.skyHorizonHex) },
      uQuestMirrorOn: skyMirrorUniforms.uQuestMirrorOn,
      uFar: { value: 0.004 },
    },
  });
  const mesh = new THREE.BatchedMesh(pieces.length, geos.reduce((n, g) => n + g.attributes.position.count, 0), geos.reduce((n, g) => n + g.index!.count, 0), material);
  mesh.name = 'quest-mouth-arch';
  const farIds = new Map(names.map((n, i) => [n, mesh.addGeometry(farGeos[i])]));
  const nearIds = new Map(names.map((n, i) => [n, mesh.addGeometry(nearGeos[i])]));
  for (const g of geos) g.dispose();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const enamel = new THREE.Color();
  const gum = new THREE.Color(c.palette.gingivaHex);
  const instances = pieces.map((p, i) => {
    // A shape's close and far copies fill one box, so one placing serves both.
    const shape = kit.get(p.model)!.near;
    const unit = p.model === 'gum_ridge' ? RIDGE_UNIT : [shape.max[0] - shape.min[0], shape.max[1], shape.max[2] - shape.min[2]];
    const id = mesh.addInstance(farIds.get(p.model)!);
    mesh.setMatrixAt(id, m.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromAxisAngle(up, p.turn), new THREE.Vector3(...p.size.map((v, k) => v / unit[k]))));
    mesh.setColorAt(id, p.model === 'gum_ridge' ? gum : enamelTint(i, enamel));
    return { id, far: farIds.get(p.model)!, near: nearIds.get(p.model)! };
  });
  // Each ridge is followed by its own five teeth (archPieces).
  const close = new Uint8Array(pieces.length);
  const wanted = new Uint8Array(pieces.length);
  let lookAgainSec = -Infinity;
  const update = (eye: { x: number; z: number }, nowSec: number): void => {
    if (nowSec < lookAgainSec && nowSec > lookAgainSec - 2 * ARCH_CLOSE.everySec) return;
    lookAgainSec = nowSec + ARCH_CLOSE.everySec;
    wanted.fill(0);
    for (let n = 0; n < ARCH_CLOSE.most; n++) {
      let best = -1;
      let bestFar: number = ARCH_CLOSE.within;
      for (let i = 0; i < pieces.length; i++) {
        if (wanted[i] || pieces[i].model === 'gum_ridge') continue;
        const far = Math.hypot(pieces[i].x - eye.x, pieces[i].z - eye.z) - (close[i] ? ARCH_CLOSE.slack : 0);
        if (far < bestFar) {
          bestFar = far;
          best = i;
        }
      }
      if (best < 0) break;
      wanted[best] = 1;
      wanted[best - (best % (ARCH.perRidge + 1))] = 1;
    }
    for (let i = 0; i < pieces.length; i++) {
      if (wanted[i] === close[i]) continue;
      close[i] = wanted[i];
      mesh.setGeometryIdAt(instances[i].id, close[i] ? instances[i].near : instances[i].far);
    }
  };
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
    update,
    dispose: () => {
      mesh.dispose();
      material.dispose();
    },
  };
}
