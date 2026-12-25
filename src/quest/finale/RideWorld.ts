// The world the VR ending flies through, in the ride's own metres (ridePath.ts): dark water, the city on
// its quays, the fireworks, the city's sign, the giant tooth, the crystal mountain and the tunnel of
// rings of teeth. The player never moves: step() moves `root` round them.
//
// Every part is one draw (the city and its reflection are BatchedMeshes), and a part that is behind the
// player or not yet reached is not drawn, so the parts' costs never add up.

import * as THREE from 'three';
import { FINALE_TIMES, finaleHash, smooth01 } from '../../config/cityFinale';
import type { PropMesh } from '../stage/propAssets';
import type { RideKit } from './rideKit';
import { arrivalOf, disposeRidePictures, NO_PICTURES, type RidePictures } from './ridePictures';
import { paintedNight, type PaintedNightLook, type RideSky } from './rideSky';
import { fireworkColours, fireworkSparks } from './rideFireworks';
import { looseEmblem, looseOf, STORM, type Loose, type LooseEmblem } from './rideStorm';
import { leadingTooth, type LeadPose } from './rideLead';
import { gumGeometry, gumGrowth, hueBetween, RING_TEETH, ringGum, ringOpening, ringsLeft, ringTooth, toothGrowth } from './ridePortal';
import { canalHalf, CITY_END_Z, CITY_START_Z, PEAK, QUAY_Y, RIDE_PLACES, rideIslets, ridePiers, type RidePlace } from './rideLayout';
import { RING_FLIGHT, RidePath, CITY_RIDE, type RidePose } from './ridePath';
import { CITY_RIDE_WITH_TOUR, hasVrTour, VR_TOUR_SHORE_X, VR_TOUR_START, VR_TOUR_START_Z, vrTourPiers, vrTourPlaces } from './vrTour';
import { CITY_FRAG, CITY_VERT, DOME_FRAG, DOME_VERT, GLOSS_FRAG, GLOSS_VERT, GROUND_FRAG, GROUND_VERT, SPARK_FRAG, SPARK_VERT, WATER_FRAG, WATER_VERT } from './rideShaders';
import { SKY_DOME_ORDER } from '../stage/cabSky';

const T = FINALE_TIMES;
/** The city's lights run this far ahead of the player, in this many seconds: to the horizon while the ride sets off. */
const WAVE_LEAD_M = 150;
const WAVE_SEC = 5;
/** The wave of light this far short of the city has lit nothing. */
const LAMPS_OUT_WAVE = 1000;
/** Nearer than this a building shows its full model; from there to the next its middle copy, if it has one; then the light one. */
const NEAR_M = 34;
const MIDDLE_M = 60;
const REPORT_NEAR_M = 24;
/** The tooth's own light up close, where it is the one thing to look at: a little more than in the flight. Any brighter and its curves burn out. */
const PEARL_GLOW = 0.1;
const NOT_POKED = -10;
const LAMP_STEP_M = 8;
/** The station's floating lights keep this far from the ship's way. */
const LIGHT_CLEAR_M = 6.5;
/** The balloons, boats and islands on the open water, and their reflections, stay until the rings of teeth. */
const WATER_GONE_T = RING_FLIGHT.start;
/** The quays are not drawn once all of them lie this far behind the seat (by their bounds) and nothing on them is. */
const QUAY_BEHIND_M = 20;
export const SIGN = { x: 0, y: 24, z: -107, radius: 7.5, count: 10 } as const;
/** How much of its modelled thickness the maple leaf keeps. */
const LEAF_THIN = 0.42;
/** The hug: metres ahead of the pilot, the tooth's size, and where its face sits (shares of its size). */
const HUG = { away: 5, up: -1.75, size: 3, front: 0.36, crown: 0.62, face: 1.15, apart: 14 } as const;
export { TOOTH } from './rideLead';
export { PEAK } from './rideLayout';
const RING_COUNT = RING_FLIGHT.count;

interface RideLook {
  /** The model the sign's wreath is made of, and whether the city floats in space. */
  sign: string;
  space?: boolean;
  low: number;
  mid: number;
  high: number;
  auroraA: number;
  auroraB: number;
  rim: number;
  bursts: readonly number[];
  /** The crystals' hues, from a mountain's foot to its summit (0 to 1 round the colour circle, and on past 1). */
  crystal: readonly [foot: number, summit: number];
}
const LOOKS: Readonly<Record<string, RideLook>> = {
  toronto: { sign: 'maple_leaf', low: 0x5b3a86, mid: 0x1d2766, high: 0x060a24, auroraA: 0x2ff3c4, auroraB: 0x9a5bff, rim: 0x7fd0ff, bursts: [0xff4d4d, 0xffc94d, 0x5ee7ff, 0xff7ad9, 0xffffff, 0x8dff8a], crystal: [0.65, 0.5] },
  new_orleans: { sign: 'no_trumpet', low: 0x7a3478, mid: 0x341d68, high: 0x0a0622, auroraA: 0xffb838, auroraB: 0xb04dff, rim: 0xffd27f, bursts: [0xffcf3d, 0xb45cff, 0x3ddc84, 0xffe9a8, 0xff7ad9, 0x8dff8a], crystal: [0.75, 1.12] },
  tokyo: { sign: 'blossom', low: 0x9a2f72, mid: 0x2b1b68, high: 0x060524, auroraA: 0xff5fb0, auroraB: 0x4dd8ff, rim: 0xff9ad8, bursts: [0xff5fb0, 0x4dd8ff, 0xffffff, 0xffe14d, 0xc58bff, 0xff8a5c], crystal: [0.68, 0.92] },
  accra: { sign: 'gold_star', low: 0xc4602f, mid: 0x55266a, high: 0x0c0a2c, auroraA: 0xffb03d, auroraB: 0x3df0a0, rim: 0xffc27a, bursts: [0xff4d4d, 0xffd23d, 0x3ddc84, 0xffffff, 0xff9a3d, 0x5ee7ff], crystal: [0.98, 1.12] },
  orbit_aurora: { sign: 'gold_star', space: true, low: 0x17397a, mid: 0x0b1746, high: 0x04061a, auroraA: 0x2ff3c4, auroraB: 0x5a8bff, rim: 0x8fd8ff, bursts: [0x5ee7ff, 0xffffff, 0xffd23d, 0x9a8bff, 0x2ff3c4, 0xff7ad9], crystal: [0.74, 0.45] },
  grand: { sign: 'gold_star', low: 0xb0487a, mid: 0x3a2278, high: 0x080620, auroraA: 0x5ff0d0, auroraB: 0xffb84d, rim: 0xffd9a0, bursts: [0xff4d4d, 0xffcf3d, 0xff5fb0, 0x3ddc84, 0x5ee7ff, 0xffffff], crystal: [0.55, 1.13] },
};
/** The order the campaign flies them in: each ride arrives under the next city's sky. */
const CITY_ORDER = ['toronto', 'new_orleans', 'tokyo', 'accra', 'orbit_aurora'];

/** Returns the sky-look key a flight transitions toward (cities not in CITY_ORDER keep their own look). */
export function nextLookKey(city: string): string {
  const idx = CITY_ORDER.indexOf(city);
  return idx >= 0 ? CITY_ORDER[(idx + 1) % CITY_ORDER.length] : city;
}

/** The far wall the next city is painted on, in metres. The station is seen up in the sky instead of on the water. */
const ARRIVAL_WALL = { wide: 940, tall: 336, foot: 0 } as const;
const ARRIVAL_IN_THE_SKY = { wide: 780, tall: 279, foot: 44 } as const;
/** The tunnel's swirl starts to open this long before the last ring, and takes this long. */
const IRIS = { before: 2.9, sec: 2.7 } as const;

/** When and where each firework opens: beside and above the route, a little ahead of the player. */
export const BURSTS: readonly { t: number; x: number; y: number; z: number; size: number }[] = [
  { t: 6.6, x: -17, y: 30, z: -84, size: 10 }, { t: 7.6, x: 15, y: 36, z: -104, size: 11 }, { t: 8.6, x: -9, y: 40, z: -112, size: 12 },
  { t: 9.5, x: 18, y: 31, z: -116, size: 10 }, { t: 10.4, x: -20, y: 33, z: -120, size: 13 }, { t: 11.3, x: 10, y: 41, z: -128, size: 13 },
  { t: 12.2, x: -13, y: 30, z: -134, size: 11 }, { t: 13, x: 17, y: 34, z: -140, size: 14 }, { t: 14, x: -18, y: 38, z: -146, size: 14 },
];
/** The hug's and the report's firework clock runs from the first rocket's start and wraps past the last burst's end (14 + 3 s), so none is cut off. */
const SHOW_FROM_SEC = 5.6;
const SHOW_LOOP_SEC = 11.4;
/** The hug is close and its tooth already near white: the bursts light its sea and sky this much, to stay under the whiteness limits. */
const HUG_FLASH = 0.3;

/** One model's copies: in full, for the middle distance (not every model has one), and light. */
interface Copies {
  near: THREE.BufferGeometry;
  mid: THREE.BufferGeometry | null;
  far: THREE.BufferGeometry;
}

function propGeometry(mesh: PropMesh, place: RidePlace | null): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const m = place?.open ? openedHall(mesh, place.open / place.size) : mesh;
  g.setAttribute('position', new THREE.BufferAttribute(m === mesh ? Float32Array.from(m.positions) : m.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(m.uvs!, 2));
  g.setIndex(new THREE.BufferAttribute(m.indices, 1));
  return g;
}

/**
 * City Hall with its two towers `shift` further out (a share of its size) and the round council chamber
 * between them pressed flat, so that the ship passes through. The model is one skin, so every triangle
 * moves as a whole with the part it belongs to: moving the corners one by one pulled the walls into long
 * smears across the gap. Only the plain floor plate stretches.
 */
function openedHall(mesh: PropMesh, shift: number): Pick<PropMesh, 'positions' | 'normals' | 'uvs' | 'indices'> {
  const { positions, normals, indices } = mesh;
  const uvs = mesh.uvs!;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const made = new Map<number, number>();
  const corner = (i: number, part: number): number => {
    const key = i * 4 + part;
    const had = made.get(key);
    if (had !== undefined) return had;
    const [x, y, z] = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
    const out = part === HALL.floor ? (Math.abs(x) > 0.02 ? Math.sign(x) : 0) : part === HALL.left ? -1 : part === HALL.right ? 1 : 0;
    pos.push(x + out * shift, part === HALL.chamber ? 0.05 + (y - 0.05) * 0.6 : y, z);
    nor.push(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]);
    uv.push(uvs[i * 2], uvs[i * 2 + 1]);
    made.set(key, pos.length / 3 - 1);
    return pos.length / 3 - 1;
  };
  for (let k = 0; k < indices.length; k += 3) {
    const [a, b, c] = [indices[k], indices[k + 1], indices[k + 2]];
    const middle = (axis: number) => (positions[a * 3 + axis] + positions[b * 3 + axis] + positions[c * 3 + axis]) / 3;
    const flat = Math.max(positions[a * 3 + 1], positions[b * 3 + 1], positions[c * 3 + 1]) <= HALL.floorTop;
    const round = Math.hypot(middle(0), middle(2) - HALL.chamberZ) < HALL.chamberR && middle(1) < HALL.chamberTop;
    const part = flat ? HALL.floor : round ? HALL.chamber : middle(0) < 0 ? HALL.left : HALL.right;
    index.push(corner(a, part), corner(b, part), corner(c, part));
  }
  return { positions: Float32Array.from(pos), normals: Float32Array.from(nor), uvs: Float32Array.from(uv), indices: Uint16Array.from(index) };
}
/** City Hall's parts, and where they are in the model (shares of its size). */
const HALL = { floor: 0, left: 1, right: 2, chamber: 3, floorTop: 0.078, chamberZ: 0.052, chamberR: 0.224, chamberTop: 0.28 } as const;

function quayGeometry(hasTour: boolean, piers: readonly { x: number; z: number; half: number }[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const index: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], n: number[]) => {
    const at = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d);
    for (let k = 0; k < 4; k++) nor.push(...n);
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  const REACH = 95;
  const shoreAt = (z: number) => {
    if (!hasTour || z <= CITY_START_Z) return canalHalf(z);
    const u = Math.min(1, Math.max(0, (z - CITY_START_Z) / 14));
    const s = u * u * (3 - 2 * u);
    return canalHalf(CITY_START_Z) + (VR_TOUR_SHORE_X - canalHalf(CITY_START_Z)) * s;
  };
  const startZ = hasTour ? VR_TOUR_START_Z : CITY_START_Z;
  for (const side of [-1, 1]) {
    for (let z = startZ; z > CITY_END_Z; z -= 4) {
      const z1 = Math.max(CITY_END_Z, z - 4);
      const [a, b] = [shoreAt(z) * side, shoreAt(z1) * side];
      const top = [[a, QUAY_Y, z], [REACH * side, QUAY_Y, z], [REACH * side, QUAY_Y, z1], [b, QUAY_Y, z1]];
      if (side > 0) quad(top[0], top[1], top[2], top[3], [0, 1, 0]);
      else quad(top[3], top[2], top[1], top[0], [0, 1, 0]);
      const wall = [[a, -0.6, z], [a, QUAY_Y, z], [b, QUAY_Y, z1], [b, -0.6, z1]];
      if (side > 0) quad(wall[0], wall[1], wall[2], wall[3], [-1, 0, 0]);
      else quad(wall[3], wall[2], wall[1], wall[0], [1, 0, 0]);
    }
    const a = shoreAt(startZ) * side;
    const front = [[a, -0.6, startZ], [REACH * side, -0.6, startZ], [REACH * side, QUAY_Y, startZ], [a, QUAY_Y, startZ]];
    if (side > 0) quad(front[0], front[1], front[2], front[3], [0, 0, 1]);
    else quad(front[3], front[2], front[1], front[0], [0, 0, 1]);
  }
  // Stone island plinths supporting the land-based opening tour landmarks above the lagoon.
  for (const pier of piers) {
    const x0 = pier.x - pier.half;
    const x1 = pier.x + pier.half;
    const z0 = pier.z - pier.half;
    const z1 = pier.z + pier.half;
    quad([x0, QUAY_Y, z1], [x1, QUAY_Y, z1], [x1, QUAY_Y, z0], [x0, QUAY_Y, z0], [0, 1, 0]);
    quad([x0, -0.6, z1], [x1, -0.6, z1], [x1, QUAY_Y, z1], [x0, QUAY_Y, z1], [0, 0, 1]);
    quad([x1, -0.6, z0], [x0, -0.6, z0], [x0, QUAY_Y, z0], [x1, QUAY_Y, z0], [0, 0, -1]);
    quad([x0, -0.6, z0], [x0, -0.6, z1], [x0, QUAY_Y, z1], [x0, QUAY_Y, z0], [-1, 0, 0]);
    quad([x1, -0.6, z1], [x1, -0.6, z0], [x1, QUAY_Y, z0], [x1, QUAY_Y, z1], [1, 0, 0]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(index);
  return g;
}

/** A six-sided crystal, a metre high and wide. Its sides take the four painted faces in turn (rideKit.ts loadCrystalFaces). */
function crystalGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const at = (k: number, y: number, r: number) => [Math.cos((k * Math.PI) / 3) * r, y, Math.sin((k * Math.PI) / 3) * r];
  for (let k = 0; k < 6; k++) {
    const [a, b, c, d] = [at(k, 0, 0.5), at(k + 1, 0, 0.5), at(k + 1, 0.8, 0.46), at(k, 0.8, 0.46)];
    pos.push(...a, ...c, ...b, ...a, ...d, ...c, ...d, 0.04, 1, 0.02, ...c);
    const u = (k % 4) / 4;
    uv.push(u, 0, u + 0.25, 0.8, u + 0.25, 0, u, 0, u, 0.8, u + 0.25, 0.8, u, 0.8, u + 0.125, 1, u + 0.25, 0.8);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
/** What crystals without their picture wear: one even grey of about its brightness. */
function plainFaces(): THREE.Texture {
  const grey = new THREE.DataTexture(new Uint8Array([128, 130, 134, 255]), 1, 1);
  grey.colorSpace = THREE.SRGBColorSpace;
  grey.needsUpdate = true;
  return grey;
}

export class RideWorld {
  readonly root = new THREE.Group();
  readonly hasTour: boolean;
  readonly path: RidePath;
  readonly pose: RidePose = { x: 0, y: 0, z: 0, yaw: 0, speed: 0 };
  private readonly look: RideLook;
  private readonly shared: Record<string, THREE.IUniform>;
  private readonly dome: THREE.Mesh;
  private readonly city: THREE.BatchedMesh;
  private readonly mirror: THREE.BatchedMesh;
  private readonly quay: THREE.Mesh;
  private readonly water: THREE.Mesh;
  private readonly shore: THREE.Object3D[];
  private readonly places: { place: RidePlace; nearId: number; midId: number; farId: number; nowId: number; shown: boolean; reach: number }[] = [];
  private readonly looks: { key: string; from: THREE.Color; to: THREE.Color }[] = [];
  /** The city's painted sky, how this flight shows it, and the haze of the sky the flight draws itself. */
  private readonly sky: RideSky | null;
  private readonly painted: PaintedNightLook | null;
  private readonly drawnHaze: THREE.Color;
  private readonly sparks: THREE.Mesh;
  /** The light each firework throws on the city and the sea: its own colour. */
  private readonly burstColours: readonly number[];
  /** The wreath of the city's emblem, and the loose ones that whirl round the ship as it flies through. */
  private readonly sign: THREE.InstancedMesh;
  private readonly loose: Loose;
  /** The ride second the ship reaches the wreath. */
  private readonly signPass: number;
  /** Half an emblem's height, as a share of its size. */
  private readonly emblemMiddle: number;
  private readonly emblem: LooseEmblem = { x: 0, y: 0, z: 0, tumble: 0, spin: 0, roll: 0, size: 0 };
  private readonly tooth: THREE.InstancedMesh;
  private readonly toothMatrix = new THREE.Matrix4();
  private readonly toothGlow: { value: number };
  private readonly lead: LeadPose = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, size: 0 };
  private nearM = NEAR_M;
  private readonly mountain: THREE.InstancedMesh;
  /** Crystal islets standing in the open water before the mountain rises, where the sea has room for them. */
  private readonly islets: THREE.InstancedMesh | null;
  private readonly rings: THREE.InstancedMesh;
  private readonly gums: THREE.InstancedMesh;
  private readonly picture: THREE.Texture;
  private readonly pictureBitmap: ImageBitmap;
  private readonly ownsPicture: boolean;
  private readonly pictures: RidePictures;
  private readonly rise = { value: 0 };
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly e = new THREE.Euler();
  private signBuilt = false;
  private lastSignIn = -1;
  private lastSignClock = -1;
  private ringsBuilt = false;
  private lastRingsOpen = -1;
  private lastRingsClock = -1;

  /** Owns `pictures` from here on. `sky` belongs to the street: it is only read, and only while it is this city's. */
  constructor(private readonly cityId: string, kit: RideKit & { texture?: THREE.Texture }, pictures: RidePictures = NO_PICTURES, sky: RideSky | null = null) {
    const city = cityId;
    const look = LOOKS[city];
    const basePlaces = RIDE_PLACES[city];
    if (!look || !basePlaces) throw new Error(`ride: ${city} has no ride yet`);
    this.burstColours = BURSTS.map((_burst, k) => fireworkColours(k, look.bursts).outer);
    this.hasTour = hasVrTour(city);
    this.path = new RidePath(this.hasTour ? CITY_RIDE_WITH_TOUR : CITY_RIDE);
    const places = this.hasTour ? [...basePlaces, ...vrTourPlaces(city)] : basePlaces;
    const piers = [...(this.hasTour ? vrTourPiers(city) : []), ...ridePiers(city)];
    this.look = look;
    this.root.name = 'ride';
    const color = (hex: number, k = 1) => ({ value: new THREE.Color(hex).multiplyScalar(k) });
    this.shared = {
      uTime: { value: 0 }, uT: { value: 0 }, uWave: { value: 0 }, uEye: { value: new THREE.Vector3() },
      uApart: { value: 0 }, uFlash: { value: new THREE.Color(0) }, uFlashFrom: { value: new THREE.Vector3(0, 40, -120) },
      uSkyLow: color(look.low, 0.62), uSkyMid: color(look.mid, 0.6), uSkyHigh: color(look.high, 0.8),
      uAuroraA: color(look.auroraA, 0.75), uAuroraB: color(look.auroraB, 0.75), uAurora: { value: 0.75 },
      uHaze: color(look.low, 0.4), uRim: color(look.rim, 0.7), uTunnel: { value: 0 }, uIris: { value: -1 }, uLampStep: { value: LAMP_STEP_M },
    };
    const wall = arrivalOf(city) === 'orbit_aurora' ? ARRIVAL_IN_THE_SKY : ARRIVAL_WALL;
    Object.assign(this.shared, { uAhead: { value: pictures.arrival }, uArrive: { value: 0 }, uAheadWall: { value: new THREE.Vector3(wall.wide, wall.tall, wall.foot) } });
    this.painted = paintedNight(city);
    this.sky = this.painted && sky;
    this.drawnHaze = (this.shared.uHaze.value as THREE.Color).clone();
    Object.assign(this.shared, {
      uPaintedSky: this.sky?.cube ?? { value: null }, uPaintedSmall: this.sky?.small ?? { value: null }, uPaintedOn: { value: 0 },
      uPaintedTurn: { value: this.painted?.turn ?? new THREE.Matrix3() }, uPaintedLight: { value: this.painted?.light ?? 1 },
    });
    const shader = (name: string, vertexShader: string, fragmentShader: string, extra: THREE.ShaderMaterialParameters = {}, own: Record<string, THREE.IUniform> = {}) => {
      const used = `${vertexShader}${fragmentShader}`;
      const uniforms = Object.fromEntries(Object.entries({ ...this.shared, ...own }).filter(([k]) => used.includes(k)));
      if (look.space) extra = { ...extra, defines: { ...extra.defines, SPACE: '' } };
      return new THREE.ShaderMaterial({ name: `ride-${name}`, vertexShader, fragmentShader, uniforms, ...extra });
    };
    const add = <O extends THREE.Object3D>(o: O, name: string, order: number): O => {
      o.name = `ride-${name}`;
      o.renderOrder = order;
      o.frustumCulled = false;
      this.root.add(o);
      return o;
    };

    this.dome = add(new THREE.Mesh(new THREE.SphereGeometry(700, 48, 32), shader('sky', DOME_VERT, DOME_FRAG, { side: THREE.BackSide, depthWrite: false })), 'sky', SKY_DOME_ORDER);

    // The city, and the same city upside down under the water (far copies only).
    this.pictureBitmap = kit.picture;
    if (kit.texture) {
      this.picture = kit.texture;
      this.ownsPicture = false;
    } else {
      this.picture = new THREE.Texture(kit.picture);
      this.picture.colorSpace = THREE.SRGBColorSpace;
      this.picture.flipY = false;
      this.picture.premultiplyAlpha = false;
      this.picture.anisotropy = 4;
      this.picture.needsUpdate = true;
      this.ownsPicture = true;
    }
    const pictureUniform = { uPicture: { value: this.picture } };
    const part = (name: string) => {
      const model = kit.models.get(name);
      if (!model) throw new Error(`ride: ${city} has no model ${name}`);
      return model;
    };
    const next = LOOKS[nextLookKey(city)] ?? look;
    for (const [key, hex, k] of [['uSkyLow', next.low, 0.62], ['uSkyMid', next.mid, 0.6], ['uSkyHigh', next.high, 0.8], ['uAuroraA', next.auroraA, 0.75], ['uAuroraB', next.auroraB, 0.75]] as const) {
      this.looks.push({ key, from: (this.shared[key].value as THREE.Color).clone(), to: color(hex, k).value });
    }
    const placeKey = (place: RidePlace) => (place.open ? `${place.model}:open:${place.open}/${place.size}` : place.model);
    const geos = new Map<string, Copies>();
    for (const place of places) {
      const key = placeKey(place);
      if (geos.has(key)) continue;
      const model = part(place.model);
      geos.set(key, { near: propGeometry(model.near, place), mid: model.mid ? propGeometry(model.mid, place) : null, far: propGeometry(model.far, place) });
    }
    const sum = (pick: (g: Copies) => number) => [...geos.values()].reduce((n, g) => n + pick(g), 0);
    const count = (g: THREE.BufferGeometry | null) => g?.getAttribute('position').count ?? 0;
    const tris = (g: THREE.BufferGeometry | null) => g?.getIndex()!.count ?? 0;
    this.city = add(new THREE.BatchedMesh(places.length, sum((g) => count(g.near) + count(g.mid) + count(g.far)), sum((g) => tris(g.near) + tris(g.mid) + tris(g.far)), shader('city', CITY_VERT, CITY_FRAG, {}, pictureUniform)), 'city', 0);
    this.mirror = add(new THREE.BatchedMesh(places.length, sum((g) => count(g.far)), sum((g) => tris(g.far)), shader('mirror', CITY_VERT, CITY_FRAG, { defines: { MIRROR: '' } }, pictureUniform)), 'mirror', -5);
    this.mirror.scale.y = -1;
    const ids = new Map([...geos].map(([name, g]) => [name, { near: this.city.addGeometry(g.near), mid: g.mid && this.city.addGeometry(g.mid), far: this.city.addGeometry(g.far), mirror: this.mirror.addGeometry(g.far) }]));
    for (const g of geos.values()) {
      g.near.dispose();
      g.mid?.dispose();
      g.far.dispose();
    }
    for (const place of places) {
      const id = ids.get(placeKey(place))!;
      this.setPlace(place, 0);
      this.city.setMatrixAt(this.city.addInstance(id.far), this.m);
      this.mirror.setMatrixAt(this.mirror.addInstance(id.mirror), this.m);
      this.places.push({ place, nearId: id.near, midId: id.mid ?? id.far, farId: id.far, nowId: id.far, shown: true, reach: place.size * 0.5 });
    }

    this.quay = add(new THREE.Mesh(quayGeometry(this.hasTour, piers), shader('quay', GROUND_VERT, GROUND_FRAG)), 'quay', 1);
    this.quay.geometry.computeBoundingBox();
    const waterGeo = new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2).translate(0, 0, -100);
    this.water = add(new THREE.Mesh(waterGeo, shader('water', WATER_VERT, WATER_FRAG, { transparent: true, depthWrite: false })), 'water', 2);
    this.shore = look.space ? [this.city] : [this.city, this.mirror, this.quay];
    if (look.space) for (const o of [this.mirror, this.quay, this.water]) o.visible = false;

    this.sparks = add(new THREE.Mesh(this.sparkGeometry(look.space === true, this.hasTour, piers), shader('sparks', SPARK_VERT, SPARK_FRAG, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })), 'sparks', 5);

    /** `polish` is how white the studio window shines in it. */
    const gloss = (name: string, crystal: number, glow: number, riseBy: THREE.IUniform, polish = 0.65, extra: THREE.ShaderMaterialParameters = {}) =>
      shader(name, GLOSS_VERT, GLOSS_FRAG, extra, { uCrystal: { value: crystal }, uGlow: { value: glow }, uPolish: { value: polish }, uPearl: { value: 0 }, uRise: riseBy });
    const still = { value: 1 };

    // The city's sign: a wreath of its own emblem that the player flies through.
    const textured = (name: string, glow: number, polish?: number) => {
      const m = gloss(name, 0, glow, still, polish, { defines: { TEXTURED: '' } });
      m.uniforms.uPicture = pictureUniform.uPicture;
      return m;
    };
    this.pictures = { ...pictures, faces: pictures.faces ?? plainFaces() };
    this.loose = looseOf(look.sign);
    this.signPass = this.path.timeAtZ(SIGN.z);
    this.sign = add(new THREE.InstancedMesh(propGeometry(part(look.sign).near, null), textured('sign', 0.2, 0.3), SIGN.count + this.loose.count), 'sign', 0);
    // White: the teeth of the rings have colours, and the three share one program.
    this.sign.setColorAt(0, _tint.set(0xffffff));
    // A leaf is thin: as modelled it tumbled past like a slab of plastic.
    if (look.sign === 'maple_leaf') {
      const leaf = this.sign.geometry;
      // Thinning turns the light directions too: a copy, so the kit's own stay as they are for the next ride.
      leaf.setAttribute('normal', leaf.getAttribute('normal').clone());
      leaf.scale(1, 1, LEAF_THIN);
    }
    this.sign.geometry.computeBoundingBox();
    this.emblemMiddle = this.sign.geometry.boundingBox!.max.y / 2;
    this.tooth = add(new THREE.InstancedMesh(propGeometry(part('tooth_hero').near, null), textured('tooth', 0.06), 1), 'tooth', 0);
    this.tooth.setColorAt(0, _tint.set(0xffffff));
    this.tooth.setMatrixAt(0, this.toothMatrix.identity());
    this.tooth.instanceMatrix.needsUpdate = true;
    this.toothGlow = (this.tooth.material as THREE.ShaderMaterial).uniforms.uGlow as { value: number };

    const grown = (name: string, riseBy: THREE.IUniform, list: ReturnType<RideWorld['crystals']>) => {
      const m = gloss(name, 1, 0, riseBy, 0, { defines: { TEXTURED: '' } });
      m.uniforms.uPicture = { value: this.pictures.faces };
      const mesh = new THREE.InstancedMesh(crystalGeometry(), m, list.length);
      const tint = new THREE.Color();
      const [foot, summit] = look.crystal;
      list.forEach((c, i) => {
        this.e.set(c.leanX, c.turn, c.leanZ);
        mesh.setMatrixAt(i, this.m.compose(this.p.set(c.x, c.y, c.z), this.q.setFromEuler(this.e), this.s.set(c.wide, c.tall, c.wide)));
        // Up the slope the colour runs from one to the other, each crystal a little off its neighbours.
        const up = Math.min(1, Math.max(0, c.high + (c.shade - 0.5) * 0.34));
        mesh.setColorAt(i, tint.setHSL((foot + (summit - foot) * smooth01(up)) % 1, 0.8, 0.36 + 0.16 * c.high));
      });
      return add(mesh, name, 0);
    };
    this.mountain = grown('mountain', this.rise, this.crystals());
    const islets = rideIslets(city);
    this.islets = islets.length ? grown('islets', still, islets.flatMap((i) => this.crystals(i, 2.4))) : null;

    const tooth = part('tooth_hero');
    this.rings = add(new THREE.InstancedMesh(propGeometry(tooth.mid ?? tooth.far, null), textured('rings', 0.14, 0.16), RING_COUNT * RING_TEETH), 'rings', 0);
    (this.rings.material as THREE.ShaderMaterial).uniforms.uPearl.value = 1;
    this.gums = add(new THREE.InstancedMesh(gumGeometry(), gloss('gums', 1, 0.06, still), RING_COUNT), 'gums', 0);
    const tint = new THREE.Color();
    const hue = (hex: number) => tint.set(hex).getHSL(_hsl).h;
    for (let k = 0; k < RING_COUNT; k++) {
      // The two colours of the northern lights take turns, from this city's to the next one's. The Grand
      // Ending's rings go through all five cities.
      const key = k % 2 ? 'auroraB' : 'auroraA';
      const visited = LOOKS[CITY_ORDER[Math.floor((k * CITY_ORDER.length) / RING_COUNT)]];
      const h = city === 'grand' ? hue(visited[key]) : hueBetween(hue(look[key]), hue(next[key]), k / (RING_COUNT - 1));
      const slot = RING_COUNT - 1 - k;
      this.gums.setColorAt(slot, tint.setHSL(h, 0.88, 0.36));
      tint.setHSL(h, 0.75, 0.5);
      for (let i = 0; i < RING_TEETH; i++) this.rings.setColorAt(slot * RING_TEETH + i, tint);
    }
    this.step(this.path.start, 0);
  }

  private crystals(peak: { x: number; y: number; z: number; foot: number } = PEAK, step = 3.1) {
    const out: { x: number; y: number; z: number; wide: number; tall: number; turn: number; leanX: number; leanZ: number; shade: number; high: number }[] = [];
    const STEP = step;
    for (let row = -12; row <= 12; row++) {
      for (let col = -12; col <= 12; col++) {
        const h = (k: number) => finaleHash(row * 31 + col * 7 + 400 + peak.x, k);
        const x = (col + (row & 1 ? 0.5 : 0)) * STEP + (h(1) - 0.5) * 1.2;
        const z = row * STEP * 0.87 + (h(2) - 0.5) * 1.2;
        const far = Math.hypot(x, z) / peak.foot;
        if (far > 1) continue;
        const top = peak.y * Math.pow(1 - far, 1.25) * (0.82 + 0.3 * h(3)) + 1;
        out.push({ x: peak.x + x, y: -1, z: peak.z + z, wide: 3.6 + h(4) * 1.6, tall: top, turn: h(5) * 3, leanX: (z / peak.foot) * 0.16, leanZ: (-x / peak.foot) * 0.16, shade: h(6), high: 1 - far });
      }
    }
    return out;
  }

  /** Writes a place's pose at `clock` into the scratch matrix: people hop, boats bob, balloons drift. */
  private setPlace(place: RidePlace, clock: number): void {
    const own = place.x * 1.7 + place.z * 0.9;
    let y = place.y ?? QUAY_Y;
    let turn = ((place.turn ?? 0) * Math.PI) / 180;
    let lean = ((place.lean ?? 0) * Math.PI) / 180;
    if (place.idle === 'hop') {
      y += Math.abs(Math.sin(clock * 3.1 + own)) * 0.45;
      lean += Math.sin(clock * 3.1 + own) * 0.1;
    } else if (place.idle === 'bob') {
      y += Math.sin(clock * 1.1 + own) * 0.12;
      // A big ship rolls less: its mast must not swing across the way.
      lean += Math.sin(clock * 0.8 + own) * 0.05 * Math.min(1, 9 / place.size);
    } else if (place.idle === 'float') {
      y += Math.sin(clock * 0.4 + own) * 0.7;
      turn += Math.sin(clock * 0.15 + own) * 0.12;
    }
    this.e.set(0, turn, lean);
    this.m.compose(this.p.set(place.x, y, place.z), this.q.setFromEuler(this.e), this.s.setScalar(place.size));
  }

  /** Whether a spot lies nearer than `metres` to the way the ship flies. */
  private nearRoute(x: number, y: number, z: number, metres: number): boolean {
    const at: RidePose = { x: 0, y: 0, z: 0, yaw: 0, speed: 0 };
    for (let t = this.path.start; t <= this.path.duration; t += 0.1) {
      this.path.at(t, at);
      if (Math.hypot(at.x - x, at.y - y, at.z - z) < metres) return true;
    }
    return false;
  }

  private sparkGeometry(space: boolean, hasTour: boolean, piers: readonly { x: number; z: number; half: number }[]): THREE.InstancedBufferGeometry {
    const from: number[] = [];
    const go: number[] = [];
    const life: number[] = [];
    const a: number[] = [];
    const b: number[] = [];
    const c = new THREE.Color();
    const put = (list: number[], hex: number, k: number) => {
      c.set(hex).multiplyScalar(k);
      list.push(c.r, c.g, c.b);
    };
    const lampStartZ = hasTour ? Math.ceil(VR_TOUR_START_Z / LAMP_STEP_M) * LAMP_STEP_M - LAMP_STEP_M : Math.ceil(CITY_START_Z / LAMP_STEP_M) * LAMP_STEP_M - LAMP_STEP_M;
    const lampEdge = (z: number) => {
      if (!hasTour || z <= CITY_START_Z) return canalHalf(z);
      const u = Math.min(1, Math.max(0, (z - CITY_START_Z) / 14));
      const s = u * u * (3 - 2 * u);
      return canalHalf(CITY_START_Z) + (VR_TOUR_SHORE_X - canalHalf(CITY_START_Z)) * s;
    };
    for (const side of space ? [] : [-1, 1]) {
      for (let z = lampStartZ; z > CITY_END_Z; z -= LAMP_STEP_M) {
        for (const up of [1, -1]) {
          from.push(side * (lampEdge(z) + 0.7), up * (QUAY_Y + 2.7), z);
          go.push(0, 0, 0);
          life.push(0, 0, up > 0 ? 2.6 : 3.2, finaleHash(z + side * 500, 1));
          put(a, 0xffb45c, up > 0 ? 0.9 : 0.4);
          put(b, 0xffb45c, 1);
        }
      }
    }
    if (!space) {
      for (const pier of piers) {
        const inward = pier.x > 0 ? -1 : 1;
        for (const up of [1, -1]) {
          from.push(pier.x + inward * (pier.half - 0.5), up * (QUAY_Y + 2.4), pier.z + pier.half - 0.5);
          go.push(0, 0, 0);
          life.push(0, 0, up > 0 ? 2.2 : 2.8, finaleHash(pier.z * 7 + pier.x, 1));
          put(a, 0xffc86c, up > 0 ? 0.9 : 0.4);
          put(b, 0xffc86c, 1);
        }
      }
    }
    // Little lanterns drift on the open water past the city, or fireflies of light out in space (there they
    // hang at every height, so the ones in the ship's way are left out: up close one is a big white ball).
    for (let i = 0; i < 260; i++) {
      const x = (finaleHash(i, 11) - 0.5) * 130;
      const z = CITY_END_Z - 6 - finaleHash(i, 12) * 90;
      const y = finaleHash(i, 13) * 60 - 12;
      if (space && this.nearRoute(x, y, z, LIGHT_CLEAR_M)) continue;
      for (const up of space ? [1] : [1, -1]) {
        from.push(x, space ? y : up * 0.35, z);
        go.push(0, 0, 0);
        life.push(0, 0, (up > 0 ? 1.15 : 0.9) * (0.8 + 0.5 * finaleHash(i, 14)), finaleHash(i, 15));
        put(a, i % 4 ? 0xffa648 : this.look.auroraA, up > 0 ? 0.9 : 0.35);
        put(b, 0xffa648, 1);
      }
    }
    BURSTS.forEach((burst, k) => {
      for (const spark of fireworkSparks(k, burst, this.look.bursts)) {
        from.push(...spark.from);
        go.push(...spark.go);
        life.push(spark.birth, spark.life, spark.size, spark.mark);
        put(a, ...spark.first);
        put(b, ...spark.last);
      }
    });
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    g.setIndex(quad.getIndex());
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('aFrom', new THREE.InstancedBufferAttribute(new Float32Array(from), 3));
    g.setAttribute('aGo', new THREE.InstancedBufferAttribute(new Float32Array(go), 3));
    g.setAttribute('aLife', new THREE.InstancedBufferAttribute(new Float32Array(life), 4));
    g.setAttribute('aColorA', new THREE.InstancedBufferAttribute(new Float32Array(a), 3));
    g.setAttribute('aColorB', new THREE.InstancedBufferAttribute(new Float32Array(b), 3));
    g.instanceCount = life.length / 4;
    return g;
  }

  /** Puts the world where it belongs at `t` seconds into the ending; `clock` runs the idle motion, `eyeT` places a still view. */
  step(t: number, clock: number, eyeT = t, burstT = t, calm = false): void {
    for (const o of this.root.children) o.visible = true;
    if (this.look.space) {
      this.mirror.visible = false;
      this.quay.visible = false;
      this.water.visible = false;
    }
    this.sparks.position.set(0, 0, 0);
    // The clock starts again with every flight: a touch from an earlier report is not still to come.
    if (clock < this.pokedAt) this.pokedAt = NOT_POKED;
    // Under Reduce Motion the city holds still: no hops, drifting, turning rings or fireworks.
    if (calm) clock = 0;
    const u = this.shared;
    const still = eyeT !== t;
    const pose = this.path.at(eyeT, this.pose);
    u.uT.value = burstT;
    u.uTime.value = clock;
    const wave = smooth01((t - (this.hasTour ? VR_TOUR_START : 1.2)) / WAVE_SEC);
    u.uWave.value = !this.hasTour && t < 1.2 ? 20 : pose.z - WAVE_LEAD_M * wave + (this.hasTour ? 8 : 14) * (1 - wave);
    (u.uEye.value as THREE.Vector3).set(pose.x, pose.y, pose.z);
    this.dome.position.set(pose.x, 0, pose.z);

    this.shared.uApart.value = 0;
    this.lightFromBursts(burstT, calm);

    const peopled = t < WATER_GONE_T;
    for (let i = 0; i < this.shore.length; i++) this.shore[i].visible = peopled;
    if (peopled) {
      const quays = this.quay.geometry.boundingBox!;
      let onQuays = false;
      for (let i = 0; i < this.places.length; i++) {
        const own = this.places[i];
        const { place } = own;
        const away = Math.hypot(place.x - pose.x, place.z - pose.z) - own.reach;
        const near = away < (place.size < 3 ? 16 : this.nearM) && place.z < pose.z + 6 + own.reach;
        const id = near ? own.nearId : away < MIDDLE_M ? own.midId : own.farId;
        if (id !== own.nowId) {
          own.nowId = id;
          this.city.setGeometryIdAt(i, id);
        }
        const shown = place.z < pose.z + 14 + own.reach;
        if (shown && place.z >= quays.min.z) onQuays = true;
        if (shown && place.idle) {
          this.setPlace(place, clock);
          this.city.setMatrixAt(i, this.m);
          if (!this.look.space) this.mirror.setMatrixAt(i, this.m);
        }
        if (shown !== own.shown) {
          own.shown = shown;
          this.city.setVisibleAt(i, shown);
          this.mirror.setVisibleAt(i, shown);
        }
      }
      // The quays are one mesh that is never culled: just before the rings all of it is behind, for both eyes.
      if (this.quay.visible && !onQuays) {
        const fx = -Math.sin(pose.yaw);
        const fz = -Math.cos(pose.yaw);
        // How far ahead of the seat their farthest-ahead corner is.
        const ahead = Math.max((quays.min.x - pose.x) * fx, (quays.max.x - pose.x) * fx) + Math.max((quays.min.z - pose.z) * fz, (quays.max.z - pose.z) * fz);
        this.quay.visible = ahead > -QUAY_BEHIND_M;
      }
    }
    this.sparks.visible = !calm && t < RING_FLIGHT.start + 1;

    const signIn = smooth01((t - 8.5) / 2);
    const wreath = signIn > 0 && pose.z > SIGN.z - 3;
    // The loose emblems need the player in the flight and the clock running: never in a still view.
    const since = t - this.signPass;
    const storm = !still && clock > 0 && since > -STORM.lead && since < STORM.lasts;
    this.sign.visible = wreath || storm;
    if (this.sign.visible && (storm || !this.signBuilt || signIn !== this.lastSignIn || clock !== this.lastSignClock)) {
      this.signBuilt = true;
      this.lastSignIn = signIn;
      this.lastSignClock = clock;
      let n = 0;
      if (wreath) {
        for (let i = 0; i < SIGN.count; i++) {
          const a = (i / SIGN.count) * Math.PI * 2 + clock * 0.18;
          const r = SIGN.radius * (0.3 + 0.7 * signIn);
          this.e.set(0, Math.sin(clock * 0.9 + i) * 0.35, a - Math.PI / 2);
          this.sign.setMatrixAt(n++, this.m.compose(this.p.set(SIGN.x + Math.cos(a) * r, SIGN.y + Math.sin(a) * r, SIGN.z), this.q.setFromEuler(this.e), this.s.setScalar(3.4 * signIn)));
        }
      }
      if (storm) {
        for (let i = 0; i < this.loose.count; i++) {
          const o = looseEmblem(i, this.loose, since, clock, SIGN, this.emblem);
          this.e.set(o.tumble, o.spin, o.roll);
          this.m.compose(this.p.set(o.x, o.y, o.z), this.q.setFromEuler(this.e), this.s.setScalar(o.size));
          // The models stand on their foot: hang these by their middle.
          const e = this.m.elements;
          for (let k = 12; k < 15; k++) e[k] -= e[k - 8] * this.emblemMiddle;
          this.sign.setMatrixAt(n++, this.m);
        }
      }
      // Only what is there is drawn: neither the wreath behind the ship nor emblems that have not let go.
      this.sign.count = n;
      this.sign.instanceMatrix.needsUpdate = true;
    }

    const toothIn = smooth01((t - 14.5) / 2);
    const lead = leadingTooth(still ? 0 : t, this.lead);
    this.tooth.visible = toothIn > 0 && (still ? t < 26 : lead.size > 0);
    this.setToothPose(lead.x, lead.y + Math.sin(clock * 0.7) * 0.4 - (1 - toothIn) * 24, lead.z, -0.35 + Math.sin(clock * 0.35) * 0.35, lead.size);
    this.toothGlow.value = 0.06;

    this.rise.value = smooth01((t - 18.5) / 3);
    if (this.islets) this.islets.visible = t > 5 && t < RING_FLIGHT.start + 1.5;
    this.mountain.visible = this.rise.value > 0 && t < RING_FLIGHT.start + 1.5;

    const open = smooth01((t - (T.portalOpen - 1)) / 1.8);
    const left = ringsLeft(pose.z);
    this.rings.visible = this.gums.visible = open > 0 && left > 0;
    this.rings.count = left * RING_TEETH;
    this.gums.count = left;
    if (this.rings.visible && (!this.ringsBuilt || open !== this.lastRingsOpen || clock !== this.lastRingsClock)) {
      this.ringsBuilt = true;
      this.lastRingsOpen = open;
      this.lastRingsClock = clock;
      for (let k = 0; k < RING_COUNT; k++) {
        const z = RING_FLIGHT.firstZ - k * RING_FLIGHT.spacing;
        const at = this.ringMiddle(z);
        const opening = ringOpening(open, k);
        const spin = clock * (k % 2 ? -0.35 : 0.35) + k * 0.4;
        const slot = RING_COUNT - 1 - k;
        this.gums.setMatrixAt(slot, ringGum(this.m, at.x, at.y, z, spin, gumGrowth(opening)));
        for (let i = 0; i < RING_TEETH; i++) this.rings.setMatrixAt(slot * RING_TEETH + i, ringTooth(this.m, i, at.x, at.y, z, spin, toothGrowth(opening, i)));
      }
      this.rings.instanceMatrix.needsUpdate = true;
      this.gums.instanceMatrix.needsUpdate = true;
    }
    // The swirl comes up all round, then opens from its middle, so that what lies ahead is seen through the last rings.
    const iris = smooth01((t - (RING_FLIGHT.end - IRIS.before)) / IRIS.sec);
    const tunnel = still || iris >= 1 ? 0 : smooth01((t - (RING_FLIGHT.start - 0.5)) / 1.5);
    u.uTunnel.value = tunnel;
    u.uIris.value = iris * 3.6 - 0.3;
    if (!this.look.space) this.water.visible = tunnel < 1 || iris > 0;
    // Behind the swirl one city's sky goes and the next one stands there.
    const beyond = still ? 0 : smooth01(t - RING_FLIGHT.start - 1);
    u.uArrive.value = this.pictures.arrival ? beyond : 0;

    const arrive = still ? 0 : smooth01((t - RING_FLIGHT.start - 1) / 3);
    for (const look of this.looks) {
      const now = u[look.key].value as THREE.Color;
      if (look.key.startsWith('uSky') || arrive <= 0 || arrive >= 1) now.copy(look.from).lerp(look.to, arrive);
      else {
        // The two lights of the swirl go round the colour circle as the rings' gums do, never through olive.
        look.from.getHSL(_hsl);
        look.to.getHSL(_hslTo);
        now.setHSL(hueBetween(_hsl.h, _hslTo.h, arrive), _hsl.s + (_hslTo.s - _hsl.s) * arrive, _hsl.l + (_hslTo.l - _hsl.l) * arrive);
      }
    }
    // The station's flight keeps its painted sky: it ends on the Earth.
    const painted = this.paintedIsUp() ? (this.look.space ? 1 : 1 - beyond) : 0;
    u.uPaintedOn.value = painted;
    const haze = (u.uHaze.value as THREE.Color).copy(this.drawnHaze);
    if (this.painted) haze.lerp(this.painted.haze, painted);

    // The player stays put; the world comes to them.
    this.e.set(0, pose.yaw, 0);
    this.m.compose(this.p.set(pose.x, pose.y, pose.z), this.q.setFromEuler(this.e), this.s.setScalar(1)).invert();
    this.m.decompose(this.root.position, this.root.quaternion, this.root.scale);
  }

  /** Whether this city's painted sky is there to be shown: never another place's, and never half of it. */
  private paintedIsUp(): boolean {
    const sky = this.sky;
    return sky !== null && sky.id === this.cityId && sky.cube.value !== null && sky.small.value !== null;
  }

  /** A firework lights the walls, sea and sky round it, then fades. They open slower than two a second. */
  private lightFromBursts(burstT: number, calm: boolean, gain = 1): void {
    const u = this.shared;
    const flash = u.uFlash.value as THREE.Color;
    flash.setRGB(0, 0, 0);
    if (calm) return;
    for (let k = 0; k < BURSTS.length; k++) {
      const burst = BURSTS[k];
      const age = burstT - burst.t;
      if (age < 0 || age > 2) continue;
      const level = smooth01(age / 0.25) * Math.exp(-age * 2) * 0.5 * gain;
      this.p.set(burst.x, burst.y, burst.z);
      if (level > flash.r + flash.g + flash.b) (u.uFlashFrom.value as THREE.Vector3).copy(this.p);
      _tint.set(this.burstColours[k]);
      flash.r += _tint.r * level;
      flash.g += _tint.g * level;
      flash.b += _tint.b * level;
    }
  }

  /** The middle of the ring at `z`: where the route passes, so every ring is threaded. */
  private ringMiddle(z: number): { x: number; y: number } {
    const cached = this.ringCache.get(z);
    if (cached) return cached;
    const at: RidePose = { x: 0, y: 0, z: 0, yaw: 0, speed: 0 };
    let lo = 20;
    let hi = this.path.duration;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (this.path.at(mid, at).z > z) lo = mid;
      else hi = mid;
    }
    const out = { x: at.x, y: at.y };
    this.ringCache.set(z, out);
    return out;
  }
  private readonly ringCache = new Map<number, { x: number; y: number }>();

  /**
   * The Grand Ending's arrival: the pearl tooth comes up close, opens its eyes and gives a hug, with
   * fireworks over the sea behind it. `face` is the drawn face, a child of this world.
   */
  hug(alpha: number, clock: number, face: THREE.Object3D, calm: boolean): void {
    if (alpha <= 0.01) return;
    const { x, y, z, yaw } = this.pose;
    const size = HUG.size * (0.6 + 0.4 * smooth01(alpha));
    const bob = calm ? 0 : Math.sin(clock * 1.1) * 0.06;
    const dx = -Math.sin(yaw);
    const dz = -Math.cos(yaw);
    this.tooth.visible = true;
    this.setToothPose(x + dx * HUG.away, y + HUG.up + bob, z + dz * HUG.away, yaw, size);
    this.toothGlow.value = PEARL_GLOW;
    // The face sits on the crown's front.
    face.position.set(x + dx * (HUG.away - size * HUG.front), y + HUG.up + bob + size * HUG.crown, z + dz * (HUG.away - size * HUG.front));
    face.rotation.set(0, yaw, 0);
    face.scale.setScalar((size / HUG.size) * HUG.face);
    if (!calm) {
      this.sparks.visible = true;
      this.sparks.position.set(x, y - 22, z + 45);
      // The street's lamps and the sea's lanterns are in the same mesh: they stay dark, away from the street and the sea.
      this.shared.uWave.value = LAMPS_OUT_WAVE;
      this.shared.uT.value = SHOW_FROM_SEC + (clock % SHOW_LOOP_SEC);
      // On both sides of the tooth and not behind it.
      this.shared.uApart.value = HUG.apart;
      // The sea and sky answer the bursts that are up now, not the ride's stopped clock.
      this.lightFromBursts(this.shared.uT.value, calm, HUG_FLASH);
    }
  }

  /**
   * The report's backdrop: the city seen from the water where the ride began, every window lit, fireworks
   * going round after a win, and the pearl tooth turning slowly beside the report. With the real room
   * showing only the tooth is drawn.
   */
  celebrate(clock: number, o: { won: boolean; roomShowing: boolean; still: boolean }): void {
    const SHOW_T = 14;
    // The report card is drawn too: the full models start a little closer to pay for it.
    this.nearM = REPORT_NEAR_M;
    this.step(SHOW_T, clock, this.hasTour ? 2.4 : 1.5, SHOW_FROM_SEC + (clock % SHOW_LOOP_SEC), o.still);
    this.nearM = NEAR_M;
    this.toothGlow.value = PEARL_GLOW;
    if (!o.won) {
      // no fireworks, and so none of their light on the walls and the sea
      this.sparks.visible = false;
      (this.shared.uFlash.value as THREE.Color).setRGB(0, 0, 0);
    }
    if (o.roomShowing) for (const c of this.root.children) c.visible = false;
    this.tooth.visible = true;
    const twirl = Math.max(0, 1 - (clock - this.pokedAt) / 0.9);
    const hop = o.still ? 0 : Math.sin(Math.PI * (1 - twirl)) * (twirl > 0 ? 0.05 : 0);
    this.setToothPose(
      this.pose.x - 0.8,
      this.pose.y + 0.08 + hop + (o.still ? 0 : Math.sin(clock * 0.8) * 0.02),
      this.pose.z - 1.7,
      o.still ? 0.35 : clock * 0.5 + (1 - twirl) ** 2 * (twirl > 0 ? Math.PI * 2 : 0),
      0.34,
    );
  }

  private setToothPose(x: number, y: number, z: number, yaw: number, scale: number): void {
    this.e.set(0, yaw, 0);
    this.toothMatrix.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e), this.s.setScalar(scale));
    this.tooth.setMatrixAt(0, this.toothMatrix);
    this.tooth.instanceMatrix.needsUpdate = true;
  }

  private pokedAt = NOT_POKED;
  /** A flight starts again: an earlier report's touch is over, also for a world this playback does not fly. */
  forgetTouch(): void {
    this.pokedAt = NOT_POKED;
  }
  private readonly aim = new THREE.Ray();
  private readonly middle = new THREE.Vector3();
  /** True while `ray` (in the scene) points at the tooth beside the report; a fresh touch makes it twirl. */
  poke(ray: { origin: { x: number; y: number; z: number }; direction: { x: number; y: number; z: number } }, clock: number): boolean {
    this.tooth.updateWorldMatrix(true, false);
    this.middle.set(0, 0.5, 0).applyMatrix4(this.toothMatrix).applyMatrix4(this.tooth.matrixWorld);
    this.aim.origin.set(ray.origin.x, ray.origin.y, ray.origin.z);
    this.aim.direction.set(ray.direction.x, ray.direction.y, ray.direction.z).normalize();
    const on = this.aim.distanceSqToPoint(this.middle) < 0.2 ** 2 && this.middle.sub(this.aim.origin).dot(this.aim.direction) > 0;
    if (on && clock - this.pokedAt > 1.5) this.pokedAt = clock;
    return on;
  }

  dispose(): void {
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      if ((o as THREE.InstancedMesh).isInstancedMesh || (o as THREE.BatchedMesh).isBatchedMesh) (o as THREE.InstancedMesh).dispose();
    });
    disposeRidePictures(this.pictures);
    if (this.ownsPicture) {
      this.picture.dispose();
      this.pictureBitmap.close?.();
    }
    this.root.removeFromParent();
  }
}

const _tint = new THREE.Color();
const _hsl = { h: 0, s: 0, l: 0 };
const _hslTo = { h: 0, s: 0, l: 0 };
