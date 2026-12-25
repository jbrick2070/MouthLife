// Low plaque mounds for the cab (docs/quest-cockpit.md §1, "Street detail"): small heaps of film on
// dirty cells near the eye, so plaque under the nose has bulk as well as colour. One InstancedMesh, one
// draw, capped at MOUND_CAP, on the nearest dirty mound sites within MOUND_RADIUS_M of the eye. They sit
// on the terrain through the sim's own sampler, shrink as their cell is brushed, and when a shown
// mound's cell is scrubbed clean it pops (a burst through bursts.ts) and goes. Hidden at the table.
//
// Mound sites lie on a jittered lattice one metre apart (MOUND_SPACING_CELLS cells), each tied to the
// grid cell under it; a site is identified by that cell's index. A burst belongs to one dirty-to-clean
// transition of a displayed site: a mound that leaves because the eye moved away, or because nearer
// dirt pushed it past the cap, goes quietly.

import * as THREE from 'three';
import { CELL_SIZE, CLEAN_THRESHOLD } from '../../config/gameConfig';
import { ORAL_LIGHTING_GLSL } from '../../engine/render/OralLighting';
import { TUNING } from '../tuning';

/** At most this many mounds are drawn: 9,600 triangles an eye (it was 256 of 60 triangles, 15,360). */
export const MOUND_CAP = 192;
/** Only within this far of the eye (metres). */
export const MOUND_RADIUS_M = 12;
/**
 * Behind the head only the mounds this near are drawn (metres), so the cap is spent on the street ahead. The view
 * reaches 72 degrees off the head's own direction at this distance and less beyond it, even looking down.
 */
export const MOUND_BEHIND_M = 3;
/** Mound sites are this many grid cells apart (4 cells: one metre). */
export const MOUND_SPACING_CELLS = 4;
/** A site starts to show a mound at this plaque density... */
export const MOUND_MIN_DENSITY = 0.4;
/** ...and a shown mound stays (shrinking) until its cell is clean (the sim's clean threshold). */
export const MOUND_CLEAN_DENSITY = CLEAN_THRESHOLD;

/** The plaque grid as the mounds read it (a WorldSession's grid satisfies it). */
export interface MoundGrid {
  readonly gridW: number;
  readonly gridH: number;
  readonly density: ArrayLike<number>;
  /** Encoded RGBA of each cell; alpha 0 marks a cell that is not part of the paintable surface. */
  readonly rgbaBuffer: ArrayLike<number>;
}

export interface MoundSite {
  /** The grid cell under the site (its id). */
  cell: number;
  x: number;
  z: number;
  density: number;
}

/** A small, stable hash in [0, 1) for a lattice point. */
function hash01(a: number, b: number, salt: number): number {
  let h = Math.imul(a * 374761393 + b * 668265263 + salt * 2246822519, 1274126177) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The world point of the lattice site (i, j): its block's middle, jittered up to ±0.35 m. */
export function moundSitePoint(i: number, j: number, out: { x: number; z: number } = { x: 0, z: 0 }): { x: number; z: number } {
  const block = MOUND_SPACING_CELLS * CELL_SIZE;
  out.x = (i + 0.5) * block + (hash01(i, j, 1) - 0.5) * 0.7;
  out.z = (j + 0.5) * block + (hash01(i, j, 2) - 0.5) * 0.7;
  return out;
}
const sitePoint = { x: 0, z: 0 };

let sortEyeX = 0;
let sortEyeZ = 0;
const nearerFirst = (a: MoundSite, b: MoundSite) => (a.x - sortEyeX) ** 2 + (a.z - sortEyeZ) ** 2 - ((b.x - sortEyeX) ** 2 + (b.z - sortEyeZ) ** 2);

/**
 * The mounds to draw for an eye at (x, z) (cartridge units): dirty sites within the radius, nearest
 * first, at most `cap`. `shown` holds the cells drawn last time: those stay until their cell is clean
 * (hysteresis), new ones need MOUND_MIN_DENSITY. `out` is filled and returned, its site objects taken
 * from `pool` (kept by the caller from frame to frame, so a frame allocates no new sites). With `look`
 * (where the head looks), what is behind it farther than `behind` is left out. `kept` gets the cells of
 * `shown` that are left out though still dirty (behind the head, or over the cap): the caller remembers them
 * as shown, so a half-scrubbed mound is there again when the head turns back.
 */
export function selectMounds(
  grid: MoundGrid,
  eye: { x: number; z: number },
  radius: number,
  shown: ReadonlySet<number>,
  cap = MOUND_CAP,
  out: MoundSite[] = [],
  pool: MoundSite[] = [],
  look: { x: number; z: number } | undefined = undefined,
  behind = 0,
  kept: Set<number> | undefined = undefined,
): MoundSite[] {
  out.length = 0;
  let n = 0;
  const block = MOUND_SPACING_CELLS * CELL_SIZE;
  const blocksW = Math.ceil(grid.gridW / MOUND_SPACING_CELLS);
  const blocksH = Math.ceil(grid.gridH / MOUND_SPACING_CELLS);
  const i0 = Math.max(0, Math.floor((eye.x - radius) / block) - 1);
  const i1 = Math.min(blocksW - 1, Math.floor((eye.x + radius) / block) + 1);
  const j0 = Math.max(0, Math.floor((eye.z - radius) / block) - 1);
  const j1 = Math.min(blocksH - 1, Math.floor((eye.z + radius) / block) + 1);
  const r2 = radius * radius;
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const p = moundSitePoint(i, j, sitePoint);
      const dx = p.x - eye.x;
      const dz = p.z - eye.z;
      if (dx * dx + dz * dz > r2) continue;
      const gx = Math.floor(p.x / CELL_SIZE);
      const gz = Math.floor(p.z / CELL_SIZE);
      if (gx < 0 || gz < 0 || gx >= grid.gridW || gz >= grid.gridH) continue;
      const cell = gz * grid.gridW + gx;
      if (grid.rgbaBuffer[cell * 4 + 3] === 0) continue;
      const d = grid.density[cell];
      const was = shown.has(cell);
      if (d < (was ? MOUND_CLEAN_DENSITY : MOUND_MIN_DENSITY)) continue;
      if (look && dx * look.x + dz * look.z < 0 && dx * dx + dz * dz > behind * behind) {
        if (was) kept?.add(cell);
        continue;
      }
      const site = pool[n] ?? (pool[n] = { cell: 0, x: 0, z: 0, density: 0 });
      site.cell = cell;
      site.x = p.x;
      site.z = p.z;
      site.density = d;
      out.push(site);
      n++;
    }
  }
  if (out.length > cap) {
    sortEyeX = eye.x;
    sortEyeZ = eye.z;
    out.sort(nearerFirst);
    if (kept) for (let i = cap; i < out.length; i++) if (shown.has(out[i].cell)) kept.add(out[i].cell);
    out.length = cap;
  }
  return out;
}

/**
 * The cells that pop this frame: shown last time, still within the radius, and now clean. Leaving the
 * radius or being evicted at the cap is not a pop.
 */
export function moundPops(
  grid: MoundGrid,
  shownBefore: ReadonlyMap<number, { x: number; z: number }>,
  eye: { x: number; z: number },
  radius: number,
  out: { cell: number; x: number; z: number }[] = [],
  pool: { cell: number; x: number; z: number }[] = [],
): { cell: number; x: number; z: number }[] {
  out.length = 0;
  const r2 = radius * radius;
  shownBefore.forEach((p, cell) => {
    if ((p.x - eye.x) ** 2 + (p.z - eye.z) ** 2 > r2) return;
    if (grid.density[cell] >= MOUND_CLEAN_DENSITY) return;
    const pop = pool[out.length] ?? (pool[out.length] = { cell: 0, x: 0, z: 0 });
    pop.cell = cell;
    pop.x = p.x;
    pop.z = p.z;
    out.push(pop);
  });
  return out;
}

/**
 * A mound's footprint radius and height (metres) for a cell's density: low lumps, about two thirds as
 * tall as wide. Written into `out`, which is required: the frame passes its own scratch object, so
 * nothing is allocated per mound.
 */
export function moundSize(density: number, out: { radius: number; height: number }): { radius: number; height: number } {
  const t = Math.max(0, Math.min(1, density));
  out.radius = 0.1 + 0.12 * t;
  out.height = 0.065 + 0.095 * t;
  return out;
}

/**
 * How a mound at a flat distance from the eye (metres) is drawn: `fade` (0..1) and `scale` (of its
 * size). It fades in over the last FADE_IN_M before the outer edge (12 m, or nearer where the cap stops
 * short of it), so mounds never pop in: G3.4, by sinking (update() multiplies its radius and height by
 * the fade), no longer by a dithered dissolve, so there is no screen door and no discard. Near the nose it is drawn smaller (down to
 * NEAR_SCALE at NEAR_SCALE_M[0]), so the nearest few do not loom over the sill, and within
 * MOUND_NEAR_FADE_M of the eye (the street entities' near-fade distances) it sinks into the film, gone
 * at the first figure: a smooth settle under the cab rather than a screen-door dissolve close up.
 */
export const MOUND_FADE_IN_M = 1.5;
export const MOUND_NEAR_SCALE = 0.6;
export const MOUND_NEAR_SCALE_M = [1.6, 4.5] as const;
export const MOUND_NEAR_FADE_M = { hidden: 1.15, full: 1.6 } as const;
const smooth01 = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export function moundLook(distM: number, edgeM: number, out: { fade: number; scale: number }): { fade: number; scale: number } {
  const near = MOUND_NEAR_SCALE + (1 - MOUND_NEAR_SCALE) * smooth01(MOUND_NEAR_SCALE_M[0], MOUND_NEAR_SCALE_M[1], distM);
  out.fade = 1 - smooth01(edgeM - MOUND_FADE_IN_M, edgeM, distM);
  out.scale = near * smooth01(MOUND_NEAR_FADE_M.hidden, MOUND_NEAR_FADE_M.full, distM);
  return out;
}

/**
 * G3.4 (Neon 6.2): each mound's own shape, from its cell: its squash (footprint x against z) and its
 * height against moundSize's, in these ranges; and the dark contact collar round its foot (the darkest
 * at the foot, gone by the second figure of the lump's height).
 */
export const MOUND_SQUASH = [0.75, 1.35] as const;
export const MOUND_HEIGHT = [0.65, 1.35] as const;
export const MOUND_COLLAR = { dark: 0.7, top: 0.22 } as const;
/** A cell's squash and height factors (stable for the cell). */
export function moundShape(cell: number, out: { squash: number; height: number }): { squash: number; height: number } {
  out.squash = MOUND_SQUASH[0] + (MOUND_SQUASH[1] - MOUND_SQUASH[0]) * hash01(cell, 17, 3);
  out.height = MOUND_HEIGHT[0] + (MOUND_HEIGHT[1] - MOUND_HEIGHT[0]) * hash01(cell, 29, 5);
  return out;
}

/** What update() hands back at the table: always this one empty list. */
const NO_POPS: { cell: number; x: number; z: number }[] = [];

/**
 * A unit lump (height 1, foot radius 1): soft film heaped up, broad on top and never pointed, its foot
 * meeting the ground tangentially. Not quite round: it bulges and its top sits a little to one side, and
 * each mound is turned its own way.
 */
export function lumpGeometry(): THREE.BufferGeometry {
  // 10 segments round and 4 rings, 50 triangles a mound. Up to MOUND_CAP are drawn per eye, most of them
  // a few pixels high. The normals come from the true curve,
  // (1 - r^2.4)^1.6 high at radius r, so four rings shade as a round top.
  const rings = [1, 0.78, 0.44, 0];
  const across = 10;
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  rings.forEach((r, i) => {
    const h = (1 - r ** 2.4) ** 1.6;
    const fall = 1.6 * 2.4 * (1 - r ** 2.4) ** 0.6 * r ** 1.4;
    const n = Math.hypot(1, fall);
    for (let k = 0; k <= across; k++) {
      const a = (k / across) * Math.PI * 2;
      const bulge = 0.917 + 0.06 * Math.sin(2 * a + 1.1) + 0.04 * Math.sin(3 * a + 2.3);
      position.push(Math.sin(a) * r * bulge + 0.1 * h, h, Math.cos(a) * r * bulge - 0.06 * h);
      normal.push((Math.sin(a) * fall) / n, 1 / n, (Math.cos(a) * fall) / n);
      if (i === 0 || k === 0) continue;
      const [b, c] = [i * (across + 1) + k, (i - 1) * (across + 1) + k];
      index.push(c - 1, c, b - 1);
      if (r > 0) index.push(c, b, b - 1);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setIndex(index);
  return g;
}

/** The enamel uniforms the mounds share (the same objects, so the city's palette, light and dye reach them). */
const SHARED_UNIFORMS = ['uPellicleColor', 'uBiofilmColor', 'uEnamelBase', 'uDiveLook', 'uDepthCue', 'uHeadlamp', 'uDetail', 'uMotionTime', 'uSunShadowMap', 'uSunShadowMatrix', 'uSunShadow', 'uDiscloseOrigin', 'uDiscloseRadius', 'uDiscloseStrength'] as const;

const MOUND_VERT = /* glsl */ `
  attribute vec3 aMound; // density, fade, tint
  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying vec3 vMound;
  varying float vLumpY;
  void main() {
    vLumpY = position.y;
    mat4 m = modelMatrix * instanceMatrix;
    vec4 wp = m * vec4(position, 1.0);
    // The normal through the inverse transpose of the instance's rotation and non-uniform scale.
    mat3 m3 = mat3(m);
    vec3 s2 = vec3(dot(m3[0], m3[0]), dot(m3[1], m3[1]), dot(m3[2], m3[2]));
    vNormalW = normalize(m3 * (normal / max(s2, vec3(1e-8))));
    vWorldPos = wp.xyz;
    vMound = aMound;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

// The enamel's own plaque shading (EnamelBiophysicsMaterial.ts: the film's albedo, coverage and lit
// terms, its dull sheen, the depth cue, the disclosing dye and the film tone), on the lump's own normal:
// a lump's top matches the film round it, its sunward side is brighter and its far side darker.
const MOUND_FRAG = /* glsl */ `
  uniform vec3 uPellicleColor;
  uniform vec3 uBiofilmColor;
  uniform vec3 uEnamelBase;
  uniform vec2 uDiscloseOrigin;
  uniform float uDiscloseRadius;
  uniform float uDiscloseStrength;
  ${ORAL_LIGHTING_GLSL}
  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying vec3 vMound;
  varying float vLumpY;
  void main() {
    float density = vMound.x;
    vec3 N = safeUnit(vNormalW);
    vec3 V = safeUnit(cameraPosition - vWorldPos);
    vec3 L1 = keyLightDir(normalize(vec3(0.36, 0.86, 0.35)));
    vec3 L2 = fillLightDir(normalize(vec3(-0.48, 0.62, -0.62)));
    float NdotL1 = max(dot(N, L1), 0.0);
    float wrapDiff = max(0.0, (dot(N, L1) + 0.45) / 1.45);
    float fillDiff = max(0.0, (dot(N, L2) + 0.35) / 1.35) * 0.42;
    if (uDiveLook > 0.5) fillDiff *= 1.0 + 0.9 * (1.0 - wrapDiff);
    vec3 cleanEnamel = uEnamelBase * (0.34 + 0.6 * wrapDiff + fillDiff * 0.9);
    if (uDiveLook > 0.5) cleanEnamel *= 0.84;
    float matureBiofilm = smoothstep(0.52, 0.84, density);
    float plaqueMask = mix(0.68, 0.98, smoothstep(0.18, 0.72, density));
    vec3 slimeAlbedo = mix(uPellicleColor, uBiofilmColor * 0.84, matureBiofilm) * vMound.z;
    vec3 plaqueLit = slimeAlbedo * (0.34 + 0.62 * NdotL1 + 0.20 * fillDiff
      + uDiveLook * (0.07 + 0.3 * fillDiff * (1.0 - wrapDiff)));
    vec3 c = mix(cleanEnamel, plaqueLit, plaqueMask);
    // G3.4: a dark contact collar round the foot, so a lump sits in the film rather than on it.
    c *= mix(${MOUND_COLLAR.dark.toFixed(2)}, 1.0, smoothstep(0.0, ${MOUND_COLLAR.top.toFixed(2)}, vLumpY));
    c += vec3(0.94, 0.99, 1.0) * pow(max(dot(N, safeUnit(L1 + V)), 0.0), 9.0) * 0.14;
    c = attenuateOralLight(c, vWorldPos);
    if (uDiscloseStrength > 0.001) {
      float distD = distance(vWorldPos.xz, uDiscloseOrigin);
      float waveMask = 1.0 - smoothstep(uDiscloseRadius - 1.5, uDiscloseRadius + 0.5, distD);
      float violetBlend = smoothstep(0.54, 0.80, density);
      vec3 dyeColor = mix(vec3(1.0, 0.32, 0.66), vec3(0.54, 0.14, 0.96), violetBlend);
      float dyeShade = clamp(0.70 + 0.34 * NdotL1 + 0.14 * fillDiff, 0.64, 1.12);
      c = mix(c, dyeColor * dyeShade, smoothstep(0.10, 0.24, density) * waveMask * uDiscloseStrength * mix(0.58, 0.80, violetBlend));
    }
    gl_FragColor = vec4(filmTone(c), 1.0);
  }
`;

export interface MoundFrame {
  grid: MoundGrid;
  /** The eye, cartridge units. */
  eye: { x: number; z: number };
  /** Where the head looks. Left out: the mounds are drawn all round the eye. */
  look?: { x: number; z: number };
  metresPerUnit: number;
  /** The height of the street as it is drawn under a point: a mound lies on what the pilot sees. */
  terrainY(x: number, z: number): number;
  /** False at the table: nothing drawn, nothing tracked. */
  inCab: boolean;
  /** G2: smoothed brush-bite envelope [0..1] for shrinking mounds near the seat. */
  bite?: number;
  /** G2: cab seat (x, z, cartridge units) around which mounds give way during a bite. */
  seat?: { x: number; z: number } | null;
}

const UP = new THREE.Vector3(0, 1, 0);
/** How far to each side the slope under a mound is measured (cartridge units, about its own radius). */
const LIE_REACH = 0.22;

export class PlaqueMounds {
  readonly mesh: THREE.InstancedMesh;
  private readonly material: THREE.ShaderMaterial;
  /** Per instance: density, fade, tint. */
  private readonly look: THREE.InstancedBufferAttribute;
  /**
   * The cells drawn now, with where their mound stands (the site objects themselves), and last frame's
   * map, kept to be refilled: the two swap every frame, so no map or position object is made per frame.
   */
  private shown = new Map<number, { x: number; z: number }>();
  private spare = new Map<number, { x: number; z: number }>();
  /** The cells whose mounds stay until they are clean: those drawn, and half-scrubbed ones out of view. */
  private shownCells = new Set<number>();
  private spareCells = new Set<number>();
  private readonly sites: MoundSite[] = [];
  /** The site objects, reused every frame (last frame's are read for its pops before they are refilled). */
  private readonly sitePool: MoundSite[] = [];
  private readonly pops: { cell: number; x: number; z: number }[] = [];
  private readonly popPool: { cell: number; x: number; z: number }[] = [];
  private readonly placer = new THREE.Object3D();
  /** Scratch for each mound's size and look (update() writes them for every mound; nothing new per mound). */
  private readonly size = { radius: 0, height: 0 };
  private readonly lookNow = { fade: 0, scale: 0 };
  private readonly shapeNow = { squash: 1, height: 1 };
  private readonly matScratch = new Float32Array(16);
  /** Fixed MOUND_CAP cache of the ground's height and slope, invalidated on grid/terrain change, mount, reset, table entry, and dispose. */
  private readonly cachedCell = new Int32Array(MOUND_CAP).fill(-1);
  private readonly cachedX = new Float64Array(MOUND_CAP);
  private readonly cachedZ = new Float64Array(MOUND_CAP);
  private readonly cachedY = new Float64Array(MOUND_CAP);
  /** How each mound lies: turned its own way, then leant onto the slope under it (quaternions). */
  private readonly cachedLie = new Float64Array(MOUND_CAP * 4);
  private readonly normal = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private cachedGrid: MoundGrid | null = null;
  private cachedTerrain: ((x: number, z: number) => number) | null = null;
  private cachedCount = 0;
  /** The most mounds ever drawn at once (for the test hook). */
  maxCount = 0;

  constructor() {
    const geo = lumpGeometry();
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(MOUND_CAP * 3), 3);
    this.look.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aMound', this.look);
    // Until a city mounts, the uniforms stand alone (the defaults of the enamel's own).
    const uniforms: Record<string, THREE.IUniform> = {
      uPellicleColor: { value: new THREE.Color(0xd9e35b) },
      uBiofilmColor: { value: new THREE.Color(0x9aa83a) },
      uEnamelBase: { value: new THREE.Color(0xf4f1e8) },
      uDiveLook: { value: 0 },
      uDepthCue: { value: new THREE.Vector2(1000, 0) },
      uHeadlamp: { value: new THREE.Vector4() },
      uDetail: { value: 1 },
      uMotionTime: { value: 0 },
      uSunShadowMap: { value: null },
      uSunShadowMatrix: { value: new THREE.Matrix4() },
      uSunShadow: { value: new THREE.Vector4() },
      uDiscloseOrigin: { value: new THREE.Vector2() },
      uDiscloseRadius: { value: 0 },
      uDiscloseStrength: { value: 0 },
    };
    this.material = new THREE.ShaderMaterial({ name: 'quest-plaque-mound', uniforms, vertexShader: MOUND_VERT, fragmentShader: MOUND_FRAG });
    this.mesh = new THREE.InstancedMesh(geo, this.material, MOUND_CAP);
    this.mesh.name = 'quest-plaque-mounds';
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // The bounding sphere is recomputed whenever the instances change (update()), so culling is right
    // without anything else refreshing it.
    this.mesh.frustumCulled = true;
  }

  /**
   * A new city: the mounds take its enamel's palette, light, depth cue and dye uniforms (the same
   * objects, so every change to them reaches the mounds as it reaches the street round them).
   */
  mount(enamelUniforms: Record<string, THREE.IUniform>): void {
    for (const k of SHARED_UNIFORMS) if (enamelUniforms[k]) this.material.uniforms[k] = enamelUniforms[k];
    // three.js keeps the uniform objects it bound with the compiled program: a new version rebinds them.
    this.material.needsUpdate = true;
    this.reset();
  }

  private invalidateCache(): void {
    this.cachedCell.fill(-1);
    this.cachedGrid = null;
    this.cachedTerrain = null;
    this.cachedCount = 0;
  }

  /** Forgets every shown mound without a pop (a new city or run). */
  reset(): void {
    this.shown.clear();
    this.spare.clear();
    this.shownCells.clear();
    this.spareCells.clear();
    this.mesh.count = 0;
    this.invalidateCache();
  }

  /** The mounds now drawn (cell and position, cartridge units). */
  get drawn(): { cell: number; x: number; z: number }[] {
    return [...this.shown].map(([cell, p]) => ({ cell, x: p.x, z: p.z }));
  }

  /**
   * One frame: the pops (cells scrubbed clean while shown) are returned for the caller to burst. It
   * allocates nothing: the sites, pops, maps and per-mound scratch are reused, the list returned is the
   * pooled pop list (or, at the table, one shared empty list), and each mound's distance is measured once.
   */
  update(f: MoundFrame): { cell: number; x: number; z: number }[] {
    if (!f.inCab) {
      this.mesh.visible = false;
      if (this.shown.size > 0 || this.cachedCount > 0 || this.cachedGrid !== null || this.cachedTerrain !== null) {
        this.reset();
      }
      return NO_POPS;
    }
    if (f.grid !== this.cachedGrid || f.terrainY !== this.cachedTerrain) {
      this.cachedCell.fill(-1);
      this.cachedGrid = f.grid;
      this.cachedTerrain = f.terrainY;
    }
    const radius = MOUND_RADIUS_M / f.metresPerUnit;
    const pops = moundPops(f.grid, this.shown, f.eye, radius, this.pops, this.popPool);
    const remembered = this.spareCells;
    remembered.clear();
    const sites = selectMounds(f.grid, f.eye, radius, this.shownCells, MOUND_CAP, this.sites, this.sitePool, f.look, MOUND_BEHIND_M / f.metresPerUnit, remembered);
    const next = this.spare;
    next.clear();
    const scale = 1 / f.metresPerUnit;
    // The outer edge the mounds fade in toward: 12 m, or the farthest one kept where the cap stops short.
    let edgeM = MOUND_RADIUS_M;
    if (sites.length >= MOUND_CAP) {
      // The farthest kept mound, by squared distance (one square root, after the loop).
      let far2 = 0;
      for (let i = 0; i < sites.length; i++) {
        const dx = sites[i].x - f.eye.x;
        const dz = sites[i].z - f.eye.z;
        far2 = Math.max(far2, dx * dx + dz * dz);
      }
      edgeM = Math.min(edgeM, Math.sqrt(far2) * f.metresPerUnit);
    }
    const look = this.look.array as Float32Array;
    const matArr = this.mesh.instanceMatrix.array as Float32Array;
    const matScratch = this.matScratch;
    const size = this.size;
    const lk = this.lookNow;
    const bite = Math.max(0, Math.min(1, f.bite ?? 0));
    const seatX = f.seat ? f.seat.x : f.eye.x;
    const seatZ = f.seat ? f.seat.z : f.eye.z;
    const liftM = TUNING.giveLiftM.value;
    const giveThin = TUNING.giveThin.value;
    let matrixDirty = false;
    let lookDirty = false;
    for (let i = 0; i < sites.length; i++) {
      const s = sites[i];
      moundSize(s.density, size);
      moundLook(Math.hypot(s.x - f.eye.x, s.z - f.eye.z) * f.metresPerUnit, edgeM, lk);
      const fade = lk.fade;
      // G2: mounds within giveLiftM of the seat shrink smoothly through their existing scale in step with bite.
      let biteScale = 1;
      if (bite > 0.001 && liftM > 0) {
        const seatDistM = Math.hypot(s.x - seatX, s.z - seatZ) * f.metresPerUnit;
        if (seatDistM < liftM) {
          const prox = 1 - smooth01(0, liftM, seatDistM);
          biteScale = 1 - Math.min(0.45, bite * giveThin * prox);
        }
      }
      // G3.4: far mounds sink (radius and height times the fade) instead of dissolving.
      const k = lk.scale * fade * scale * biteScale;
      const shape = moundShape(s.cell, this.shapeNow);
      let y: number;
      if (this.cachedCell[i] === s.cell && this.cachedX[i] === s.x && this.cachedZ[i] === s.z) {
        y = this.cachedY[i];
        this.placer.quaternion.fromArray(this.cachedLie, i * 4);
      } else {
        y = f.terrainY(s.x, s.z);
        this.normal.set(f.terrainY(s.x - LIE_REACH, s.z) - f.terrainY(s.x + LIE_REACH, s.z), 2 * LIE_REACH, f.terrainY(s.x, s.z - LIE_REACH) - f.terrainY(s.x, s.z + LIE_REACH)).normalize();
        this.placer.quaternion.setFromUnitVectors(UP, this.normal).multiply(this.turn.setFromAxisAngle(UP, (s.cell % 7) * 0.9)).toArray(this.cachedLie, i * 4);
        this.cachedCell[i] = s.cell;
        this.cachedX[i] = s.x;
        this.cachedZ[i] = s.z;
        this.cachedY[i] = y;
      }
      this.placer.position.set(s.x, y - 0.01 * scale, s.z);
      this.placer.scale.set(size.radius * k * shape.squash, size.height * k * shape.height, size.radius * k);
      this.placer.updateMatrix();
      const elems = this.placer.matrix.elements;
      const mBase = i * 16;
      let mChanged = false;
      for (let j = 0; j < 16; j++) {
        matScratch[j] = elems[j];
        if (matScratch[j] !== matArr[mBase + j]) mChanged = true;
      }
      if (mChanged) {
        for (let j = 0; j < 16; j++) matArr[mBase + j] = matScratch[j];
        matrixDirty = true;
      }
      // The film's own grain averages 0.95 of its albedo (0.78 + 0.34 x mean noise); each lump varies about it.
      const lBase = i * 3;
      const d32 = Math.fround(s.density);
      const f32 = Math.fround(fade);
      const t32 = Math.fround(0.9 + (s.cell % 5) * 0.025);
      if (look[lBase] !== d32 || look[lBase + 1] !== f32 || look[lBase + 2] !== t32) {
        look[lBase] = d32;
        look[lBase + 1] = f32;
        look[lBase + 2] = t32;
        lookDirty = true;
      }
      next.set(s.cell, s);
      remembered.add(s.cell);
    }
    this.spareCells = this.shownCells;
    this.shownCells = remembered;
    this.spare = this.shown;
    this.shown = next;
    const count = sites.length;
    const countChanged = count !== this.cachedCount;
    for (let i = count; i < this.cachedCount; i++) this.cachedCell[i] = -1;
    this.cachedCount = count;
    this.mesh.count = count;
    this.maxCount = Math.max(this.maxCount, count);
    this.mesh.visible = count > 0;
    if (count > 0) {
      if (matrixDirty) {
        this.mesh.instanceMatrix.clearUpdateRanges();
        this.mesh.instanceMatrix.addUpdateRange(0, count * 16);
        this.mesh.instanceMatrix.needsUpdate = true;
      }
      if (lookDirty) {
        this.look.clearUpdateRanges();
        this.look.addUpdateRange(0, count * 3);
        this.look.needsUpdate = true;
      }
      // Keep the bounds true to the instances drawn now (they change as transforms or active count change).
      if (matrixDirty || countChanged) {
        this.mesh.computeBoundingSphere();
      }
    }
    return pops;
  }

  dispose(): void {
    this.invalidateCache();
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh.dispose();
    this.mesh.removeFromParent();
  }
}
