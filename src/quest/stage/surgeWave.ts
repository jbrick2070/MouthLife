// The Surge in the cab: a ring of water that rises just outside the hull, rolls away over the street on
// both sides and sinks at the end. The pilot is always inside the ring, so what they see is the wave's
// long back climbing from a thin lacy foot to a foam lip: that back is the picture (docs/vr-assets.md,
// `street/surge_strip.webp`), and there is no front side to draw.
//
// One mesh for the app. Its positions, normals, colours and picture coordinates are rewritten in place,
// and only while a wave lives. It draws with the see-through glove's shader (cabMaterials.ts), so it
// adds no program. It can fill a third of an eye's view, so its solid middle is drawn before the street:
// the street under it, the dearest thing in the picture, is then never worked out. Only the lacy foot and
// the lip are mixed with what is behind them. The table and the flat game keep their own Surge, painted
// on the enamel.
import * as THREE from 'three';
import { RINSE_WAVE_DURATION_SEC } from '../../config/gameConfig';
import type { AABB2D } from '../../engine/types';
import { matcapTexture, patchMatcap } from '../cockpit/cabMaterials';
import stripUrl from '../assets/street/surge_strip.webp?url';
import { EffectPicture } from './effectPicture';
import type { StreetProps } from './streetProps';

/** The wave's shape: metres in the cab, shares of its life (0 at the pour, 1 when the game's wave ends). */
export const SURGE_WAVE = {
  /** The crest shows from here on; the foot never comes closer than `clear` (the hull and the brush are inside it). */
  start: 1.4,
  clear: 1.25,
  /** Full height from this radius on, and how high that is. */
  full: 2.3,
  height: 0.75,
  /** From the foot to the crest along the ground when it is at full height, how much longer it grows with every metre from there, and the foam lip standing above it. */
  back: 1.15,
  backGrows: 0.18,
  lip: 0.17,
  /**
   * One repeat of the picture along the ring, in radians: the foam keeps its direction from the pilot while the
   * ring grows. Measured in metres it slid sideways past them, and its bright and dark patches flickered at the
   * edges of the view (up to five turns of brightness in a second).
   */
  tile: 0.8,
  /** Sinks from this share of its life; what is left fades out after the game's wave has ended. */
  sinkFrom: 0.72,
  tail: 0.32,
  /** The crest's row in the picture (0 the foot, 1 the lip's top): scripts/quest/paintEffects.mjs `crestV`. */
  crestV: 0.84,
  /**
   * The gold stars it leaves on each side of the road once its crest is `starsFrom` metres out: how far to the
   * side (degrees), how far off, how high over the ground at least and how big (metres), and how much later
   * (seconds). Seen from the seat they stand no more than 15 degrees down (`starsDown`: metres down for each
   * metre off), clear of both cards on the dash.
   */
  starsFrom: 4.4,
  starsDown: 0.26,
  starsLife: 1.1,
  stars: [
    { side: 25, off: 4.1, up: 0.36, radius: 0.25, late: 0 },
    { side: 33, off: 3.8, up: 0.24, radius: 0.13, late: 0.07 },
    { side: 19, off: 4.9, up: 0.3, radius: 0.14, late: 0.13 },
  ],
  /** Reduce Motion: a low ring that stands still and only fades. */
  still: { radius: 3.1, height: 0.34, opacity: 0.85 },
} as const;

/** The matcap's light is about 0.72 (0.48 in linear light) on the back's middle; this brings the picture to its own brightness there. */
const WATER_GAIN = 1.9;
const COLS = 72;
/** How far round the ring reaches from straight ahead; its tapered ends lie behind the cab. */
const REACH_RAD = 2.95;
/** The rows from the foot (0) to the crest (1); the lip's top is one row more. */
const BACK = [0, 0.15, 0.31, 0.48, 0.65, 0.81, 0.93, 1] as const;
const CREST = BACK.length - 1;
/** The picture is solid from this row up to the crest; the foot below it is lace, and so is the lip above. */
const SOLID_ROW = 2;
const ROWS = BACK.length + 1;
const STRIDE = COLS + 1;
export const SURGE_WAVE_TRIANGLES = COLS * (ROWS - 1) * 2;
/** The visual wave may lead or trail the game's by one simulation step, so it glides between two steps. */
const STEP = 1 / 60 / RINSE_WAVE_DURATION_SEC;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** The crest's height (metres) when its front is `radius` metres out, at a share `life` of the wave's life. */
export function surgeCrestHeight(radius: number, life: number): number {
  return SURGE_WAVE.height * smooth(SURGE_WAVE.start - 0.1, SURGE_WAVE.full, radius) * (1 - smooth(SURGE_WAVE.sinkFrom, 1 + SURGE_WAVE.tail * 0.75, life));
}

/** How much of the wave shows: whole while it rolls, gone at the end of its tail; under Reduce Motion this fade is all that moves. */
export function surgeOpacity(life: number, still: boolean): number {
  if (still) return SURGE_WAVE.still.opacity * smooth(0, 0.3, life) * (1 - smooth(0.75, 1 + SURGE_WAVE.tail, life));
  return smooth(0.165, 0.205, life) * (1 - smooth(0.98, 1 + SURGE_WAVE.tail, life));
}

/** The back's rise at a share `s` of the way from the foot to the crest: slow at the foot, steep in the middle, round at the top. */
const rise = (s: number): number => 0.45 * s * s + 0.55 * s * s * (3 - 2 * s);

/**
 * Water's light, as a matcap: skylight on what faces up, deep where the back is steep, and a wet streak that
 * slides over the back as it rolls. All of it multiplies the picture (nothing is added as white), so the deep
 * water stays deep and the foam never burns out; the vertex colours carry the gain (`WATER_GAIN`).
 */
function waterMatcapPixels(px: number): Uint8Array {
  const out = new Uint8Array(px * px * 4);
  for (let j = 0; j < px; j++) {
    for (let i = 0; i < px; i++) {
      const x = ((i + 0.5) / px) * 2 - 1;
      const y = ((j + 0.5) / px) * 2 - 1;
      const r = Math.min(1, Math.hypot(x, y));
      const streak = Math.exp(-(((y - 0.58 - 0.12 * x) / 0.11) ** 2)) * smooth(0.95, 0.25, Math.abs(x + 0.15));
      const up = 0.66 + 0.14 * smooth(-0.4, 0.9, y) + 0.05 * smooth(0.65, 1, r) * smooth(-0.1, 0.5, y) + 0.07 * streak;
      const k = (j * px + i) * 4;
      out[k] = Math.round(255 * clamp01(up * 0.94));
      out[k + 1] = Math.round(255 * clamp01(up));
      out[k + 2] = Math.round(255 * clamp01(up * 1.04));
      out[k + 3] = 0;
    }
  }
  return out;
}

/** The wave's picture: its back from the foot to the foam lip, repeating round the ring. */
export const surgeStrip = new EffectPicture(stripUrl, 'quest-surge-strip');
surgeStrip.texture.wrapS = THREE.RepeatWrapping;
surgeStrip.texture.wrapT = THREE.ClampToEdgeWrapping;
surgeStrip.texture.anisotropy = 4;

export interface SurgeWaveFrame {
  /** Seconds left of the game's own wave (WorldSession.rinseWaveRemaining; once the run is over, QuestStage counts it down) and how far it reaches (units). */
  remaining: number;
  reach: number;
  /** Where the cab is now (units): the ring rolls away from it, so a driving cab never meets its own wave. */
  x: number;
  z: number;
  metresPerUnit: number;
  frameDt: number;
  reducedMotion: boolean;
}

export class SurgeWave {
  /** Its materials: the lacy edges, and the solid middle. */
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, [THREE.MeshMatcapMaterial, THREE.MeshMatcapMaterial]>;
  private readonly position = new Float32Array(STRIDE * ROWS * 3);
  private readonly normal = new Float32Array(STRIDE * ROWS * 3);
  private readonly color = new Float32Array(STRIDE * ROWS * 3);
  private readonly uv = new Float32Array(STRIDE * ROWS * 2);
  /** Each column's angle from straight ahead, how much of the wave it carries, and its direction (set at the pour). */
  private readonly angle = new Float32Array(STRIDE);
  private readonly taper = new Float32Array(STRIDE);
  private readonly dirX = new Float32Array(STRIDE);
  private readonly dirZ = new Float32Array(STRIDE);
  /** Water's light: uploaded with the city, before the first Surge. */
  readonly matcap = matcapTexture(waterMatcapPixels(64), 64);
  private ground: (x: number, z: number) => number = () => 0;
  private bounds: AABB2D = { minX: -Infinity, maxX: Infinity, minZ: -Infinity, maxZ: Infinity };
  private live = false;
  private age = 0;
  /** How far the wave rolled on in the last update, in seconds of its life: 0 while the game is held. */
  rolledSec = 0;
  /** For the street under it: the crest's distance from the cab now (metres), and how wet the street behind it is (0 to 1). */
  radius = 0;
  wet = 0;
  /** The crest's height now (metres). */
  private crest = 0;
  private starsLeft = true;
  private pours = 0;

  constructor() {
    const g = new THREE.BufferGeometry();
    const attribute = (data: Float32Array, size: number) => new THREE.BufferAttribute(data, size).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', attribute(this.position, 3));
    g.setAttribute('normal', attribute(this.normal, 3));
    g.setAttribute('uv', attribute(this.uv, 2));
    g.setAttribute('color', attribute(this.color, 3));
    const index = new Uint16Array(SURGE_WAVE_TRIANGLES * 3);
    let k = 0;
    // The edges' rows first, then the solid ones, so each is one draw.
    const rows = Array.from({ length: ROWS - 1 }, (_row, j) => j);
    const solid = (j: number) => j >= SOLID_ROW && j < CREST;
    for (const j of [...rows.filter((j) => !solid(j)), ...rows.filter(solid)]) {
      for (let i = 0; i < COLS; i++) {
        const a = j * STRIDE + i;
        // Front faces look inward, at the pilot.
        index[k++] = a;
        index[k++] = a + 1;
        index[k++] = a + STRIDE;
        index[k++] = a + 1;
        index[k++] = a + STRIDE + 1;
        index[k++] = a + STRIDE;
      }
    }
    g.setIndex(new THREE.BufferAttribute(index, 1));
    const solidFrom = (ROWS - 1 - (CREST - SOLID_ROW)) * COLS * 6;
    // The body first: its lace is mixed over it, and hides nothing behind its holes.
    g.addGroup(solidFrom, index.length - solidFrom, 0);
    g.addGroup(0, solidFrom, 1);
    for (let i = 0; i < STRIDE; i++) {
      const t = (i / COLS) * 2 - 1;
      // More columns ahead, where the pilot looks.
      const a = REACH_RAD * (0.62 * t + 0.38 * t * t * t);
      this.angle[i] = a;
      this.taper[i] = 1 - smooth(2.1, REACH_RAD, Math.abs(a));
    }
    const water = (name: string) => {
      const m = new THREE.MeshMatcapMaterial({ matcap: this.matcap, map: surgeStrip.texture, vertexColors: true, transparent: true });
      m.name = name;
      patchMatcap(m, { value: new THREE.Color(1, 1, 1) }, { value: 0 });
      return m;
    };
    const lace = water('quest-surge-edges');
    lace.depthWrite = false;
    this.mesh = new THREE.Mesh(g, [water('quest-surge-body'), lace]);
    this.mesh.name = 'quest-surge-wave';
    this.mesh.visible = false;
    // Its vertices move every frame it lives, so its bounds would always be a frame old.
    this.mesh.frustumCulled = false;
    // First of the solid things and first of the see-through ones, and its body fills the depth buffer: nothing behind the water is drawn.
    this.mesh.renderOrder = -9;
  }

  /** Whether its picture is here (without it the enamel draws the Surge, as at the table). */
  get ready(): boolean {
    return surgeStrip.loaded !== null;
  }

  /** Whether a wave is on its way. */
  get active(): boolean {
    return this.live;
  }

  /** A new city: its ground, and the enamel's edge, where the wave runs up against the gum. */
  mount(ground: (x: number, z: number) => number, bounds: AABB2D): void {
    this.ground = ground;
    this.bounds = bounds;
    this.stop();
  }

  stop(): void {
    this.live = false;
    this.mesh.visible = false;
    this.wet = 0;
    this.crest = 0;
  }

  /** The Surge was poured in the cab, facing `heading` (0 is +x, a quarter turn is +z). */
  pour(heading: number): void {
    for (let i = 0; i < STRIDE; i++) {
      this.dirX[i] = Math.cos(heading + this.angle[i]);
      this.dirZ[i] = Math.sin(heading + this.angle[i]);
    }
    this.live = true;
    this.age = 0;
    this.pours++;
    this.starsLeft = false;
  }

  /** True once for every wave: when its crest has rolled past the place where the stars stand. */
  leavesStars(): boolean {
    if (this.starsLeft || !this.live || this.age <= 0.2 || (this.radius < SURGE_WAVE.starsFrom && this.radius !== SURGE_WAVE.still.radius)) return false;
    this.starsLeft = true;
    return true;
  }

  /**
   * Stands the gold stars on both sides of the road, seen from the cab at `seat` facing `heading` with the eye
   * at `eyeY`. Where the road falls away they float at the crest's height, so the dash does not hide them.
   */
  standStars(props: Pick<StreetProps, 'starAt'>, seat: { readonly x: number; readonly z: number }, heading: number, eyeY: number, nowSec: number, metresPerUnit: number): void {
    const units = 1 / metresPerUnit;
    SURGE_WAVE.stars.forEach((s, k) => {
      for (const side of [-1, 1]) {
        const a = heading + (side * s.side * Math.PI) / 180;
        const x = seat.x + Math.cos(a) * s.off * units;
        const z = seat.z + Math.sin(a) * s.off * units;
        const low = this.ground(x, z) + s.up * units;
        const y = Math.max(low, Math.min(low + SURGE_WAVE.height * units, eyeY - SURGE_WAVE.starsDown * s.off * units));
        props.starAt(`surge-${k}`, x, y, z, s.radius * units, nowSec + s.late, SURGE_WAVE.starsLife);
      }
    });
  }

  /** A point on the foam lip about `angle` (radians) from straight ahead and which way the wave runs there; false while it is too low to throw anything. */
  lipAt(angle: number, out: { x: number; y: number; z: number; dirX: number; dirZ: number }): boolean {
    if (!this.mesh.visible || this.crest < 0.3) return false;
    let i = 0;
    while (i < COLS && this.angle[i] < angle) i++;
    const v = ((ROWS - 1) * STRIDE + i) * 3;
    out.x = this.position[v];
    out.y = this.position[v + 1];
    out.z = this.position[v + 2];
    out.dirX = this.dirX[i];
    out.dirZ = this.dirZ[i];
    return true;
  }

  /** Moves the wave on. Allocates nothing, and does nothing at all without one. */
  update(f: SurgeWaveFrame): void {
    this.rolledSec = 0;
    if (!this.live) return;
    const from = this.age;
    this.age += f.frameDt / RINSE_WAVE_DURATION_SEC;
    if (f.remaining > 0) {
      const game = 1 - f.remaining / RINSE_WAVE_DURATION_SEC;
      this.age = Math.min(game + STEP, Math.max(game - STEP, this.age));
    } else if (this.age < 1) this.age = 1;
    const life = this.age;
    this.rolledSec = Math.max(0, life - from) * RINSE_WAVE_DURATION_SEC;
    if (life >= 1 + SURGE_WAVE.tail) {
      this.stop();
      return;
    }
    const still = f.reducedMotion;
    const radius = still ? SURGE_WAVE.still.radius : life * f.reach * f.metresPerUnit;
    const opacity = surgeOpacity(life, still);
    this.radius = radius;
    this.wet = still ? opacity : smooth(0, 0.12, life) * (1 - smooth(0.8, 1 + SURGE_WAVE.tail, life));
    this.mesh.visible = opacity > 0.004 && radius >= SURGE_WAVE.start;
    if (!this.mesh.visible) return;
    const [body, lace] = this.mesh.material;
    lace.opacity = body.opacity = opacity;
    // NoBlending and not NormalBlending: with that one Three would make a second program for a solid thing.
    body.transparent = opacity < 1;
    body.blending = body.transparent ? THREE.NormalBlending : THREE.NoBlending;
    this.crest = still ? SURGE_WAVE.still.height : surgeCrestHeight(radius, life);
    this.shape(f, still ? 0 : life, radius, this.crest);
  }

  /** How far (metres) the enamel reaches from the cab along column `i`. */
  private edge(f: SurgeWaveFrame, i: number): number {
    const dx = this.dirX[i];
    const dz = this.dirZ[i];
    const tx = dx > 1e-6 ? (this.bounds.maxX - f.x) / dx : dx < -1e-6 ? (this.bounds.minX - f.x) / dx : Infinity;
    const tz = dz > 1e-6 ? (this.bounds.maxZ - f.z) / dz : dz < -1e-6 ? (this.bounds.minZ - f.z) / dz : Infinity;
    return Math.max(0, Math.min(tx, tz)) * f.metresPerUnit;
  }

  private shape(f: SurgeWaveFrame, t: number, radius: number, height: number): void {
    const { position: p, uv, color } = this;
    const units = 1 / f.metresPerUnit;
    const shift = (this.pours * 0.37) % 1;
    // It spreads a little as it sinks.
    const spread = 1 + 0.35 * smooth(SURGE_WAVE.sinkFrom, 1.1, t);
    for (let i = 0; i < STRIDE; i++) {
      const a = this.angle[i];
      const dx = this.dirX[i];
      const dz = this.dirZ[i];
      // No two stretches of the crest are alike: it swells, dips and bows along the ring, and that travels.
      const swell = 0.6 * Math.sin(a * 2.7 + t * 5.1 + this.pours) + 0.4 * Math.sin(a * 6.1 - t * 6.7 + 1.3);
      const wall = this.edge(f, i) - 0.15;
      const over = Math.max(0, radius - wall);
      const r = Math.max(SURGE_WAVE.clear + 0.05, Math.min(radius + 0.09 * swell, wall));
      // Against the gum it stops, piles up for a moment and drains.
      const h = height * this.taper[i] * (0.84 + 0.16 * swell) * (1 - smooth(0.1, 1.1, over));
      const back = Math.min((SURGE_WAVE.back + SURGE_WAVE.backGrows * Math.max(0, r - SURGE_WAVE.full)) * spread, r - SURGE_WAVE.clear) * (0.35 + 0.65 * this.taper[i]);
      const lip = SURGE_WAVE.lip * clamp01(h / 0.3) * (0.9 + 0.25 * swell);
      const u = shift + a / SURGE_WAVE.tile;
      const yFoot = this.ground(f.x + dx * (r - back) * units, f.z + dz * (r - back) * units);
      const yMid = this.ground(f.x + dx * (r - back * 0.5) * units, f.z + dz * (r - back * 0.5) * units);
      const yCrest = this.ground(f.x + dx * r * units, f.z + dz * r * units);
      const light = WATER_GAIN * (1 + 0.07 * swell + 0.05 * Math.sin(a * 11.3 + 0.7));
      for (let j = 0; j < ROWS; j++) {
        const s = j > CREST ? 1 : BACK[j];
        const out = (r - back * (1 - s)) * units;
        const base = s < 0.5 ? yFoot + (yMid - yFoot) * s * 2 : yMid + (yCrest - yMid) * (s * 2 - 1);
        const up = 0.035 + h * rise(s) + (j > CREST ? lip : 0);
        const v = j * STRIDE + i;
        p[v * 3] = f.x + dx * out;
        p[v * 3 + 1] = base + up * units;
        p[v * 3 + 2] = f.z + dz * out;
        uv[v * 2] = u;
        // The picture's rows run from the lip (0) down to the foot (1).
        uv[v * 2 + 1] = j > CREST ? 0 : 1 - s * SURGE_WAVE.crestV;
        // The deep water gets the full gain; the foam above it less, so it stays a tint and not white.
        const gain = light * (1 - 0.24 * smooth(0.35, 0.9, s));
        color[v * 3] = gain * (0.98 - 0.06 * s);
        color[v * 3 + 1] = gain * (0.92 + 0.08 * s);
        color[v * 3 + 2] = gain * (1.04 - 0.02 * s);
      }
    }
    this.shade();
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;
    g.attributes.uv.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
  }

  /** Normals from the neighbours; the lip looks inward and up, so its foam is lit evenly. */
  private shade(): void {
    const { position: p, normal: n } = this;
    for (let j = 0; j <= CREST; j++) {
      const below = (j === 0 ? 0 : j - 1) * STRIDE;
      const above = (j === CREST ? CREST : j + 1) * STRIDE;
      for (let i = 0; i < STRIDE; i++) {
        const l = j * STRIDE + (i === 0 ? 0 : i - 1);
        const m = j * STRIDE + (i === COLS ? COLS : i + 1);
        const ax = p[m * 3] - p[l * 3];
        const ay = p[m * 3 + 1] - p[l * 3 + 1];
        const az = p[m * 3 + 2] - p[l * 3 + 2];
        const bx = p[(above + i) * 3] - p[(below + i) * 3];
        const by = p[(above + i) * 3 + 1] - p[(below + i) * 3 + 1];
        const bz = p[(above + i) * 3 + 2] - p[(below + i) * 3 + 2];
        // Along the ring times up its back: inward and up.
        const nx = ay * bz - az * by;
        const ny = az * bx - ax * bz;
        const nz = ax * by - ay * bx;
        const k = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        const v = (j * STRIDE + i) * 3;
        n[v] = nx * k;
        n[v + 1] = ny * k;
        n[v + 2] = nz * k;
      }
    }
    for (let i = 0; i < STRIDE; i++) {
      const v = ((CREST + 1) * STRIDE + i) * 3;
      n[v] = -this.dirX[i] * 0.8;
      n[v + 1] = 0.6;
      n[v + 2] = -this.dirZ[i] * 0.8;
    }
  }

  dispose(): void {
    this.stop();
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    for (const m of this.mesh.material) m.dispose();
    this.matcap.dispose();
  }
}
