// What a spark is, in the cab. The pool of sparks is the flat game's (EntityBatchRenderer: one draw), and at
// the table they stay its little solids. In the cab each one is a small picture that faces the eye
// (docs/vr-assets.md, `street/spark_shapes.webp`), so an event is known by what flies: foam and flakes off
// the brush, jelly from a germ, water from the floss, the Surge and the dye, stars from a sealed zone.
//
// A burst names its sparks as it spawns them (`named`, bursts.ts). Sparks nobody named are the pool's own:
// its drifting motes stay the soft dots they were, and what it throws off the scrubbing brush is foam.
// Without the picture every spark is the soft dot.
import * as THREE from 'three';
import shapesUrl from '../assets/street/spark_shapes.webp?url';
import { EffectPicture } from './effectPicture';

export const sparkPicture = new EffectPicture(shapesUrl, 'quest-spark-shapes');

/** The cells of the picture (scripts/quest/paintEffects.mjs `sparks`): two of 256 px over eight of 128 px. */
export const SPARK_CELL = { foam: 0, foam2: 1, bubble: 2, jelly: 3, water: 4, star: 5, flake: 6, dot: 7, crystal: 8, sugar: 9 } as const;
export type SparkCell = (typeof SPARK_CELL)[keyof typeof SPARK_CELL];

/** How a spark behaves: lies on the street, flies and thins out, floats and pops, tumbles, wobbles, streams along its path, or stands upright. */
type Act = 'lie' | 'fly' | 'float' | 'tumble' | 'wobble' | 'stream' | 'stand';

/** One kind of spark: its picture, how wide it is (metres) and how it behaves. */
export interface CabSpark {
  readonly cell: SparkCell;
  readonly width: number;
  readonly act: Act;
  /** Heavier than the pool's own dust: it falls this much faster (units a second, each second) and lands on the street. */
  readonly fall?: number;
}

export const CAB_SPARK = {
  /** Toothpaste foam lying round the brush. */
  clump: { cell: SPARK_CELL.foam, width: 0.27, act: 'lie' },
  /** Foam and suds thrown off the bristles. */
  puff: { cell: SPARK_CELL.foam, width: 0.09, act: 'fly' },
  suds: { cell: SPARK_CELL.bubble, width: 0.08, act: 'float' },
  bubble: { cell: SPARK_CELL.bubble, width: 0.21, act: 'float' },
  jelly: { cell: SPARK_CELL.jelly, width: 0.2, act: 'wobble', fall: 7 },
  drop: { cell: SPARK_CELL.water, width: 0.2, act: 'stream', fall: 5 },
  /** Water off the Surge wave's lip. */
  spray: { cell: SPARK_CELL.water, width: 0.2, act: 'stream', fall: 5 },
  star: { cell: SPARK_CELL.star, width: 0.2, act: 'stand' },
  glint: { cell: SPARK_CELL.star, width: 0.09, act: 'stand' },
  flake: { cell: SPARK_CELL.flake, width: 0.085, act: 'tumble' },
  shell: { cell: SPARK_CELL.flake, width: 0.2, act: 'tumble' },
  crystal: { cell: SPARK_CELL.crystal, width: 0.18, act: 'tumble' },
  sugar: { cell: SPARK_CELL.sugar, width: 0.14, act: 'tumble' },
  /** The pool's drifting motes: the soft dot, at the slot's own size. */
  dot: { cell: SPARK_CELL.dot, width: 0, act: 'fly' },
} as const satisfies Record<string, CabSpark>;
const DOT: CabSpark = CAB_SPARK.dot;

/** A slot of the pool (EntityBatchRenderer keeps the type private), with the name a burst gave it. */
export interface SparkSlot {
  active: boolean;
  ambient: boolean;
  still: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  r: number;
  g: number;
  b: number;
  /** Set as the spark is spawned, taken by the next drawn frame. */
  named?: CabSpark | null;
}

/** Foam's own light over its painted colours: just under them, so it never shines like the enamel. */
export const FOAM_TINT = 0.7;
/** How far a clump's middle stands over the street, as a share of its width: about a quarter of it is in the ground. */
const CLUMP_LIFT = 0.3;

/**
 * A flying spark is never wider than this share of its distance from the eye (about 8 degrees across): one
 * that drifts past the pilot would otherwise loom in front of the face, and pixels are what a headset runs
 * out of first. Foam lying on the street is never that close.
 */
export const SPARK_WIDEST = 0.14;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** How a spark is drawn at one moment: its size (a share of its width), turn (radians), how drawn out it is, and how much it covers. */
export interface SparkPose {
  size: number;
  turn: number;
  stretch: number;
  cover: number;
}

/**
 * A spark's pose at `age` seconds of `life`. `k` tells sparks of one burst apart. Under Reduce Motion (`still`)
 * nothing grows, turns or wobbles: it only fades.
 */
export function sparkPose(act: Act, age: number, life: number, k: number, still: boolean, out: SparkPose): SparkPose {
  const u = clamp01(age / life);
  out.size = 1;
  out.stretch = 1;
  out.turn = act === 'lie' || act === 'stream' ? 0 : act === 'stand' ? ((k % 5) - 2) * 0.16 : k * 2.4;
  if (still) {
    out.cover = smooth(0, 0.12, u) * (1 - smooth(0.55, 1, u));
    return out;
  }
  switch (act) {
    case 'lie':
      // Swells up, settles, and sinks into the street as its bubbles go.
      out.size = 0.35 + 0.75 * smooth(0, 0.14, age) - 0.1 * smooth(0.12, 0.3, age) - 0.24 * smooth(0.6, 1, u);
      out.stretch = 1 - 0.22 * smooth(0.55, 1, u);
      out.cover = smooth(0, 0.05, age) * (1 - smooth(0.68, 1, u));
      return out;
    case 'fly':
      out.size = 1 - 0.35 * u;
      out.cover = 1 - smooth(0.55, 1, u);
      return out;
    case 'float':
      out.size = (0.5 + 0.5 * smooth(0, 0.3, u)) * (1 + 0.25 * smooth(0.86, 1, u));
      out.turn = 0;
      out.cover = 1 - smooth(0.86, 1, u);
      return out;
    case 'tumble':
      out.size = 1 - 0.25 * u;
      out.turn += age * (k % 2 === 0 ? 5 : -6.5);
      out.stretch = 0.7 + 0.3 * Math.cos(age * 8 + k);
      out.cover = 1 - smooth(0.7, 1, u);
      return out;
    case 'wobble':
      out.size = 0.6 + 0.4 * smooth(0, 0.18, u) - 0.2 * smooth(0.6, 1, u);
      out.stretch = 1 + 0.2 * Math.sin(age * 15 + k * 1.7) * (1 - 0.5 * u);
      out.cover = 1 - smooth(0.75, 1, u);
      return out;
    case 'stream':
      out.size = 1 - 0.3 * u;
      out.stretch = 1.15;
      out.cover = 1 - smooth(0.7, 1, u);
      return out;
    case 'stand':
      out.size = 0.4 + 0.72 * smooth(0, 0.16, u) - 0.12 * smooth(0.14, 0.3, u) - 0.3 * smooth(0.7, 1, u);
      out.turn += 0.22 * Math.sin(age * 4 + k);
      out.cover = 1 - smooth(0.72, 1, u);
      return out;
  }
}

const SPARK_VERT = /* glsl */ `
  // Cell, width (metres; 0 for the soft dot at its own size), turn, cover; and the way its top points (none: by
  // its turn) with how drawn out it is (w; below zero on the street, where nothing can come at the eye).
  attribute vec4 aSpark;
  attribute vec4 aSparkWay;
  uniform vec4 uQuestNear;
  uniform float uParticleScale;
  uniform vec2 uParticleFade;
  uniform float uSparkPicture;
  varying vec2 vQ;
  varying vec3 vCol;
  varying float vFade;
  varying vec3 vCell;
  void main() {
    vec3 centre = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    // The slot's size (its matrix's scale) times the flat game's icosahedron radius, smaller in the cab.
    float slot = length((modelMatrix * instanceMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
    float s = slot * 0.22 * uParticleScale;
    vec4 mv = viewMatrix * vec4(centre, 1.0);
    vec2 up = vec2(0.0, 1.0);
    float drawn = 1.0;
    vFade = 1.0;
    vCell = vec3(0.25, 0.75, 0.25);
    if (uSparkPicture > 0.5 && aSpark.y > 0.0 && slot > 0.002) {
      s = aSpark.y * 0.5 / uQuestNear.y;
      vec2 way = (viewMatrix * vec4(aSparkWay.xyz, 0.0)).xy;
      float speed = length(way);
      up = speed > 0.01 ? way / speed : vec2(-sin(aSpark.z), cos(aSpark.z));
      drawn = abs(aSparkWay.w);
      vFade = aSpark.w;
      float c = aSpark.x - 2.0;
      vCell = c < -0.5 ? vec3(aSpark.x * 0.5, 0.0, 0.5) : vec3(mod(c, 4.0) * 0.25, 0.5 + floor(c * 0.25 + 0.01) * 0.25, 0.25);
    }
    vQ = position.xy * 2.0;
    mv.xy += (vec2(up.y, -up.x) * vQ.x / drawn + up * vQ.y * drawn) * s;
    gl_Position = projectionMatrix * mv;
    #ifdef USE_INSTANCING_COLOR
      vCol = instanceColor;
    #else
      vCol = vec3(1.0);
    #endif
    float d = distance(cameraPosition, centre) * uQuestNear.y;
    if (aSparkWay.w >= 0.0) vFade *= clamp((d - uParticleFade.x) / (uParticleFade.y - uParticleFade.x), 0.0, 1.0);
    // Faded away altogether: no size either, so it costs no pixels.
    if (vFade <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;

const SPARK_FRAG = /* glsl */ `
  uniform sampler2D uSparkShapes;
  uniform float uSparkPicture;
  varying vec2 vQ;
  varying vec3 vCol;
  varying float vFade;
  varying vec3 vCell;
  void main() {
    vec4 t = texture2D(uSparkShapes, vCell.xy + (vQ * vec2(0.5, -0.5) + 0.5) * vCell.z);
    float disc = max(0.0, 1.0 - dot(vQ, vQ));
    if (uSparkPicture < 0.5) t = vec4(vec3(0.74 + 0.26 * disc), pow(disc, 1.5) * 0.9);
    float a = t.a * vFade;
    if (a < 0.012) discard;
    // The painted light in the event's colour; only a painted highlight is paler than that colour.
    vec3 c = t.rgb * vCol * 1.35;
    c += (1.0 - min(vCol, 1.0)) * smoothstep(0.86, 1.0, min(t.r, min(t.g, t.b))) * 0.42;
    gl_FragColor = linearToOutputTexel(vec4(c, a));
  }
`;

/** The pool's look in the cab: one quad per slot, and each frame what that slot is and how it stands. */
export class SparkShapes {
  readonly geometry = new THREE.PlaneGeometry(1, 1);
  readonly material: THREE.ShaderMaterial;
  private readonly spark: THREE.InstancedBufferAttribute;
  private readonly way: THREE.InstancedBufferAttribute;
  private readonly kinds: CabSpark[];
  /** Each slot's age when it was last drawn, or -1 while it is empty: a younger spark is a new one. */
  private readonly lastAge: Float32Array;
  private readonly pose: SparkPose = { size: 1, turn: 0, stretch: 1, cover: 1 };
  private ground: ((x: number, z: number) => number) | null = null;

  constructor(near: THREE.IUniform<THREE.Vector4>, scale: number, fade: { readonly hidden: number; readonly full: number }, slots: number) {
    this.spark = new THREE.InstancedBufferAttribute(new Float32Array(slots * 4), 4);
    this.way = new THREE.InstancedBufferAttribute(new Float32Array(slots * 4), 4);
    this.spark.setUsage(THREE.DynamicDrawUsage);
    this.way.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('aSpark', this.spark);
    this.geometry.setAttribute('aSparkWay', this.way);
    this.kinds = new Array<CabSpark>(slots).fill(DOT);
    this.lastAge = new Float32Array(slots).fill(-1);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uQuestNear: near,
        uParticleScale: { value: scale },
        uParticleFade: { value: new THREE.Vector2(fade.hidden, fade.full) },
        uSparkShapes: { value: null },
        uSparkPicture: { value: 0 },
      },
      vertexShader: SPARK_VERT,
      fragmentShader: SPARK_FRAG,
      transparent: true,
      depthWrite: false,
    });
  }

  /** The street the foam lies on. */
  mount(ground: ((x: number, z: number) => number) | null): void {
    this.ground = ground;
  }

  /** The cab's look comes on: names given at the table are not for it. */
  reset(slots: readonly SparkSlot[]): void {
    this.lastAge.fill(-1);
    for (const p of slots) p.named = null;
  }

  /** What slot `i` shows (test hooks and tests). */
  kindOf(i: number): CabSpark {
    return this.kinds[i];
  }

  /** How much of slot `i` the last frame drew, 0 to 1: a spark thins out at the end of its life (test hooks and tests). */
  coverOf(i: number): number {
    return this.spark.getW(i);
  }

  /** One frame, after the pool has moved its sparks and written `inst`, for an eye at `eye` (units). Allocates nothing. */
  update(slots: SparkSlot[], inst: Pick<THREE.InstancedMesh, 'count' | 'instanceColor' | 'instanceMatrix'>, eye: { readonly x: number; readonly y: number; readonly z: number }, metresPerUnit: number, reducedMotion: boolean): void {
    const picture = sparkPicture.loaded;
    this.material.uniforms.uSparkShapes.value = picture;
    this.material.uniforms.uSparkPicture.value = picture ? 1 : 0;
    const spark = this.spark.array;
    const way = this.way.array;
    // The pool wrote where each spark is before this gives those on the street their height: that goes in too, or a
    // new clump would blink for one frame at the height where its slot's last spark went out.
    const placed = inst.instanceMatrix.array;
    const pose = this.pose;
    const n = Math.min(inst.count, slots.length, this.lastAge.length);
    let any = false;
    for (let i = 0; i < n; i++) {
      const p = slots[i];
      const before = this.lastAge[i];
      if (!p.active) {
        this.lastAge[i] = -1;
        continue;
      }
      any = true;
      const named = p.named ?? null;
      const fresh = before < 0 || p.age < before || named !== null;
      if (fresh) {
        p.named = null;
        this.kinds[i] = named ?? (p.ambient ? DOT : i % 3 === 0 ? CAB_SPARK.suds : CAB_SPARK.puff);
        if (named === null && !p.ambient) {
          // The brush's own foam is white in the flat game; here it wears foam's grey, from its first drawn frame on.
          p.r = FOAM_TINT;
          p.g = FOAM_TINT * 1.03;
          p.b = FOAM_TINT * 1.05;
          inst.instanceColor?.setXYZ(i, p.r, p.g, p.b);
        }
      }
      const dt = fresh ? 0 : p.age - before;
      this.lastAge[i] = p.age;
      const kind = this.kinds[i];
      const o = i * 4;
      if (kind === DOT) {
        spark[o + 1] = 0;
        way[o + 3] = 1;
        continue;
      }
      sparkPose(kind.act, p.age, p.life, i, reducedMotion || (p.still && kind.act !== 'lie'), pose);
      // No two of a burst are the same size.
      const width = kind.width * (0.6 + 0.65 * ((i * 0.618) % 1));
      // Every other piece of foam is the second clump.
      spark[o] = kind.cell === SPARK_CELL.foam && i % 2 === 1 ? SPARK_CELL.foam2 : kind.cell;
      const streams = kind.act === 'stream';
      const lies = kind.act === 'lie';
      const off = Math.sqrt((p.x - eye.x) ** 2 + (p.y - eye.y) ** 2 + (p.z - eye.z) ** 2) * metresPerUnit;
      spark[o + 1] = lies ? width * pose.size : Math.min(width * pose.size, off * SPARK_WIDEST);
      spark[o + 2] = pose.turn;
      spark[o + 3] = pose.cover;
      way[o] = streams ? p.vx : 0;
      way[o + 1] = streams ? p.vy : lies ? 1 : 0;
      way[o + 2] = streams ? p.vz : 0;
      way[o + 3] = lies ? -pose.stretch : pose.stretch;
      if (kind.fall && !p.still && this.ground) {
        p.vy -= kind.fall * dt;
        const land = this.ground(p.x, p.z) + (width * 0.3) / metresPerUnit;
        if (p.vy < 0 && p.y < land) {
          p.y = land;
          placed[i * 16 + 13] = land;
          p.vx = p.vy = p.vz = 0;
          // Jelly lies there and wobbles; water is soon gone.
          if (streams) p.age = Math.max(p.age, p.life * 0.75);
        }
      }
      if (lies) {
        // Pushed along by the brush at first, it drags to a stop on the street.
        const drag = Math.exp(-1.5 * dt);
        p.vx *= drag;
        p.vz *= drag;
        if (this.ground) {
          p.y = this.ground(p.x, p.z) + (width * pose.size * CLUMP_LIFT) / metresPerUnit;
          placed[i * 16 + 13] = p.y;
        }
      }
    }
    if (any) {
      this.spark.needsUpdate = true;
      this.way.needsUpdate = true;
    }
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
