import * as THREE from 'three';
import { FINALE_TIMES, finaleHash, smooth01 } from '../../../config/cityFinale';
import { MOUNTAIN_3D, WORMHOLE, stageWorld, wormholeCenter, wormholeWindowDistance } from '../../../config/finale3d';
import type { QualityTier } from '../../types';

/**
 * The city's own things drifting through its ending: maple leaves over Toronto, beads and doubloons over New
 * Orleans, cherry blossom over Tokyo, kente over Accra. They fill the sky a low, wide city leaves empty on a tall
 * screen, keep to the sides and behind the mountain during the climb (never across the route), and some have
 * settled on the water at the mountain's foot in a band of low mist. Then this city's spiral into the ring of
 * teeth and the next city's come out from its window's rim. Orbit Aurora has no drift; its mist is the Earth's
 * blue glow. Twin of the app's `FinaleDrift.swift`.
 *
 * Where every piece is comes from the show time alone, so a pause, a skip or a jump always looks right. Under
 * Reduce Motion nothing falls or spins: the same scatter lies still, shown and hidden at the show's cuts. The
 * low tier has none of it.
 */

const T = FINALE_TIMES;

/**
 * How much shows of what stands at the mountain's foot (the mist, the settled pieces, the small landmarks): in
 * with the mountain, out just before the ring; a cut at each under Reduce Motion.
 */
export function finaleBaseAlpha(t: number, reducedMotion: boolean): number {
  // the mountain's own fade (finaleMountain's alpha, without making an object every frame)
  const mountain = smooth01(((t - T.molarEnd) / 0.8) * (reducedMotion ? 1 : 1.5));
  if (reducedMotion) return mountain > 0.5 && t < T.portalOpen ? 1 : 0;
  return mountain * (1 - smooth01((t - (T.portalOpen - 0.4)) / 0.8));
}

/** How much shows of the pieces over the whole sky (the show) and of those down the sides (the climb). */
export function finaleDriftAlphas(t: number, reducedMotion: boolean, out = { sky: 0, sides: 0 }): { sky: number; sides: number } {
  if (reducedMotion) {
    out.sky = t >= T.riseEnd && t < T.molarEnd ? (t < T.blazeEnd ? 0.5 : 1) : 0;
    out.sides = t >= T.molarEnd && t < T.portalOpen ? 1 : 0;
  } else {
    // a few during the fly-by, full for the show, gone as the mountain rises
    const here = 0.45 * smooth01((t - T.riseEnd) / 1.5) + 0.55 * smooth01((t - T.blazeEnd) / 2);
    out.sky = here * (1 - smooth01((t - (T.molarEnd - 0.6)) / 0.8));
    out.sides = smooth01((t - T.molarEnd) / 0.8) * (1 - smooth01((t - (T.portalOpen - 1)) / 0.8));
  }
  return out;
}

/** A box of falling pieces: its middle and sides (world units) and how many are born a second. */
export interface DriftBox {
  readonly middle: readonly [number, number, number];
  readonly size: readonly [number, number, number];
  readonly rate: number;
}

/** Over the whole width of the city, in front of it and behind the sign; born high, so few reach the water. */
export const DRIFT_SKY: readonly DriftBox[] = [{ middle: [0, 24, 4], size: [72, 16, 26], rate: 16 }];
/** The climb: down both sides of the mountain and behind it, clear of the route. */
export const DRIFT_SIDES: readonly DriftBox[] = [
  { middle: [-19, 20, 8], size: [16, 14, 18], rate: 5 },
  { middle: [19, 20, 8], size: [16, 14, 18], rate: 5 },
  { middle: [0, 21, 1], size: [30, 10, 4], rate: 4 },
];
/** Seconds a falling piece lives, give or take one. */
export const DRIFT_LIFE = 9;
/**
 * The falling pieces, matched by eye to the app's captures: SceneKit shows far fewer than its rate times its life
 * (about a dozen on a phone held upright), drawn larger and a little see-through.
 */
export const DRIFT_FALLING = { share: 0.26, size: 1.5, alpha: 0.66 } as const;

/** One piece at a moment: where, how large, turned how far, which of the sheet's eight cells, how solid. */
export interface DriftPiece {
  x: number;
  y: number;
  z: number;
  size: number;
  angle: number;
  cell: number;
  alpha: number;
}
export const driftPiece = (): DriftPiece => ({ x: 0, y: 0, z: 0, size: 0, angle: 0, cell: 0, alpha: 0 });

/** How many pieces a box holds (`density`: the tier's share). */
export function driftCount(box: DriftBox, density: number, reducedMotion: boolean): number {
  return Math.round(box.rate * density * DRIFT_LIFE * (reducedMotion ? 0.6 : DRIFT_FALLING.share));
}

/**
 * Piece `k` of box `seed` at show time `t`: it falls and tumbles through its life, then starts again somewhere
 * else in the box. The box is already full of pieces at every age when the show starts.
 */
export function fallingPiece(box: DriftBox, seed: number, k: number, t: number, out: DriftPiece): DriftPiece {
  const salt = 600 + seed * 40;
  const life = DRIFT_LIFE + 2 * (finaleHash(k, salt) - 0.5);
  const clock = t / life + finaleHash(k, salt + 1);
  const turn = Math.floor(clock);
  const u = clock - turn;
  const age = u * life;
  const id = k * 64 + turn;
  const speed = 1.2 + 1.2 * (finaleHash(id, salt + 5) - 0.5);
  out.x = box.middle[0] + (finaleHash(id, salt + 2) - 0.5) * box.size[0] + 0.1 * age * age;
  out.y = box.middle[1] + (finaleHash(id, salt + 3) - 0.5) * box.size[1] - speed * age - 0.03 * age * age;
  out.z = box.middle[2] + (finaleHash(id, salt + 4) - 0.5) * box.size[2];
  out.size = DRIFT_FALLING.size * (1 + 0.9 * (finaleHash(id, salt + 6) - 0.5));
  out.angle = finaleHash(id, salt + 7) * Math.PI * 2 + ((70 + 280 * (finaleHash(id, salt + 8) - 0.5)) * Math.PI * age) / 180;
  out.cell = Math.floor(finaleHash(id, salt + 9) * 8) % 8;
  // in at birth and out at the end, so none pops
  out.alpha = DRIFT_FALLING.alpha * Math.min(1, u / 0.12, (1 - u) / 0.15);
  return out;
}

/** Piece `k` of the still scatter that stands in for box `seed` under Reduce Motion. */
export function stillPiece(box: DriftBox, seed: number, k: number, out: DriftPiece): DriftPiece {
  const salt = 400 + seed * 10;
  out.x = box.middle[0] + (finaleHash(k, salt) - 0.5) * box.size[0];
  out.y = box.middle[1] + (finaleHash(k, salt + 1) - 0.5) * box.size[1];
  out.z = box.middle[2] + (finaleHash(k, salt + 2) - 0.5) * box.size[2];
  out.size = 1 + 0.9 * (finaleHash(k, salt + 3) - 0.5);
  out.angle = finaleHash(k, salt + 4) * 6.283;
  out.cell = k % 8;
  out.alpha = 1;
  return out;
}

const FOOT = stageWorld(0, MOUNTAIN_3D.footY, 0);
export const SETTLED_PIECES = 22;

/** Piece `k` of those lying on the water, in a band across the front of the mountain's foot. */
export function settledPiece(k: number, out: DriftPiece): DriftPiece {
  const a = finaleHash(k, 301);
  const c = finaleHash(k, 303);
  out.x = FOOT[0] + (a - 0.5) * 30;
  out.y = 0.04 + a * 0.02;
  out.z = FOOT[2] + 2.5 + finaleHash(k, 302) * 7.5;
  out.size = 0.9 + c * 0.8;
  out.angle = c * 6.283;
  out.cell = k % 8;
  out.alpha = 1;
  return out;
}

export const RING_IN = { count: 16, seconds: 1.7, from: T.portalOpen, gap: 0.12 } as const;
export const RING_OUT = { count: 10, seconds: 2, from: T.portalOpen + 1, gap: 0.18 } as const;

// the ring's frame, as finale3d's wormholeTeeth lays its teeth out: along the tunnel, and two ways across it
const RING_MIDDLE = wormholeCenter();
const AXIS = WORMHOLE.axis;
const ACROSS = [1, 0, 0] as const;
const UP = [
  AXIS[1] * ACROSS[2] - AXIS[2] * ACROSS[1],
  AXIS[2] * ACROSS[0] - AXIS[0] * ACROSS[2],
  AXIS[0] * ACROSS[1] - AXIS[1] * ACROSS[0],
] as const;
const WINDOW_AT = wormholeWindowDistance();

function aroundRing(out: DriftPiece, angle: number, radius: number, along: number): void {
  const c = Math.cos(angle) * radius;
  const s = Math.sin(angle) * radius;
  out.x = RING_MIDDLE[0] + ACROSS[0] * c + UP[0] * s + AXIS[0] * along;
  out.y = RING_MIDDLE[1] + ACROSS[1] * c + UP[1] * s + AXIS[1] * along;
  out.z = RING_MIDDLE[2] + ACROSS[2] * c + UP[2] * s + AXIS[2] * along;
}

/** This city's piece `k` spiralling into the ring from the screen's edges and away down the tunnel. */
export function ringInPiece(k: number, t: number, out: DriftPiece): DriftPiece {
  const u = (t - RING_IN.from - RING_IN.gap * k) / RING_IN.seconds;
  out.alpha = 0;
  if (u <= 0 || u >= 1) return out;
  const phase = finaleHash(k, 501) * 6.283;
  aroundRing(out, phase + 5 * u, 4.8 * Math.pow(1 - u, 1.3) + 0.15, 3 * u * u);
  out.size = (0.8 + finaleHash(k, 502) * 0.45) * (1 - 0.55 * u);
  out.angle = phase + 4 * u;
  out.cell = k % 8;
  // all fade as the camera dives through the ring
  out.alpha = smooth01(u / 0.12) * (1 - smooth01((u - 0.7) / 0.3)) * (1 - smooth01((t - (T.dive + 0.2)) / 0.6));
  return out;
}

/**
 * The next city's piece `k`, from just outside the window's rim (the window is drawn over the 3D scene, so a
 * piece inside it would be hidden) outward and towards the camera.
 */
export function ringOutPiece(k: number, t: number, out: DriftPiece): DriftPiece {
  const u = (t - RING_OUT.from - RING_OUT.gap * k) / RING_OUT.seconds;
  out.alpha = 0;
  if (u <= 0 || u >= 1) return out;
  const phase = finaleHash(50 + k, 501) * 6.283;
  aroundRing(out, phase, WORMHOLE.windowRadius * 1.08 + 1.5 * u, WINDOW_AT - 14 * u);
  out.size = 0.8 + finaleHash(50 + k, 502) * 0.45;
  out.angle = phase - 2.5 * u;
  out.cell = (k * 3) % 8;
  out.alpha = smooth01(u / 0.15) * (1 - smooth01((u - 0.75) / 0.25));
  return out;
}

/** A piece fades as the camera comes near (gone at `gone`, whole `over` further off), so none fills the screen. */
export function nearFade(p: DriftPiece, camera: { x: number; y: number; z: number }, gone = 1.5, over = 2.5): number {
  return smooth01((Math.hypot(p.x - camera.x, p.y - camera.y, p.z - camera.z) - gone) / over);
}

// ---------------------------------------------------------------------------------- drawing

const PIECE_VERT = /* glsl */ `
  attribute vec4 aPlace; // the middle, the size
  attribute vec3 aLook;  // the turn, the sheet's cell, how solid
  varying vec2 vUv;
  varying float vAlpha;
  void main() {
    float c = cos(aLook.x);
    float s = sin(aLook.x);
    vec2 corner = mat2(c, s, -s, c) * position.xy * aPlace.w;
    #ifdef ON_WATER
      vec4 view = viewMatrix * vec4(aPlace.xyz + vec3(corner.x, 0.0, corner.y), 1.0);
    #else
      vec4 view = viewMatrix * vec4(aPlace.xyz, 1.0);
      view.xy += corner;
    #endif
    float row = floor(aLook.y / 4.0);
    vUv = vec2((aLook.y - row * 4.0 + position.x + 0.5) / 4.0, (row + 0.5 - position.y) / 2.0);
    vAlpha = aLook.z;
    gl_Position = projectionMatrix * view;
  }
`;

const PIECE_FRAG = /* glsl */ `
  uniform sampler2D uSheet;
  varying vec2 vUv;
  varying float vAlpha;
  void main() {
    vec4 tex = texture2D(uSheet, vUv);
    float a = tex.a * vAlpha;
    if (a < 0.004) discard;
    #ifdef ON_WATER
      // lying in the dusk, a little darker than the ones in the air
      tex.rgb *= 0.57;
    #endif
    gl_FragColor = vec4(tex.rgb, a);
    #include <colorspace_fragment>
  }
`;

/** Pieces off one sheet, in one draw. */
class PieceBatch {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly place: THREE.InstancedBufferAttribute;
  private readonly look: THREE.InstancedBufferAttribute;
  private readonly material: THREE.ShaderMaterial;
  private readonly sheet: THREE.Texture;
  private count = 0;

  constructor(sheet: THREE.Texture, private readonly max: number, order: number, onWater = false) {
    // A copy shares the decoded picture but is this renderer's own to free.
    this.sheet = sheet.clone();
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.place = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('aPlace', this.place);
    this.geometry.setAttribute('aLook', this.look);
    this.geometry.instanceCount = 0;
    this.material = new THREE.ShaderMaterial({
      uniforms: { uSheet: { value: this.sheet } },
      defines: onWater ? { ON_WATER: 1 } : {},
      vertexShader: PIECE_VERT,
      fragmentShader: PIECE_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
  }

  begin(): void {
    this.count = 0;
  }

  add(p: DriftPiece, alpha: number): void {
    const a = p.alpha * alpha;
    if (a <= 0.01 || this.count >= this.max) return;
    this.place.setXYZW(this.count, p.x, p.y, p.z, p.size);
    this.look.setXYZ(this.count, p.angle, p.cell, a);
    this.count++;
  }

  end(): void {
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count === 0) return;
    this.place.needsUpdate = true;
    this.look.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.sheet.dispose();
  }
}

const MIST_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Soft drifting noise, fading at the card's edges: the sunset's colour above, cool white low over the water.
const MIST_FRAG = /* glsl */ `
  uniform vec3 uFx; // show time (0: held still), how much shows
  uniform vec3 uTint;
  varying vec2 vUv;
  float spot(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    vec2 at = vec2(vUv.x, 1.0 - vUv.y); // from the card's top left, as the app's
    vec2 p = vec2(at.x * 6.0 + uFx.x * 0.05, at.y * 2.0);
    float n = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 3; i++) {
      vec2 q = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      n += amp * mix(mix(spot(q), spot(q + vec2(1.0, 0.0)), f.x), mix(spot(q + vec2(0.0, 1.0)), spot(q + vec2(1.0, 1.0)), f.x), f.y);
      p = p * 2.03 + vec2(uFx.x * 0.03, 0.0);
      amp *= 0.5;
    }
    float edge = (1.0 - smoothstep(0.82, 1.0, at.x)) * smoothstep(0.0, 0.18, at.x) * smoothstep(0.0, 0.45, at.y) * (1.0 - smoothstep(0.55, 1.0, at.y));
    vec3 col = mix(uTint, vec3(0.86, 0.92, 1.0), smoothstep(0.25, 0.75, at.y));
    // the app mixes in linear light, where a thin mist shows more over dark water: the power matches its pictures
    float a = pow(clamp((n - 0.28) * 1.4, 0.0, 1.0) * edge * 0.42, 0.62) * uFx.y;
    if (a < 0.004) discard;
    gl_FragColor = vec4(col, a);
    #include <colorspace_fragment>
  }
`;

// The mountain's light on the water: a soft glow lying on it, not a mirror copy.
const GLOW_FRAG = /* glsl */ `
  uniform vec3 uFx;
  uniform vec3 uTint;
  varying vec2 vUv;
  void main() {
    float near = max(0.0, 1.0 - 2.0 * length(vUv - 0.5));
    gl_FragColor = vec4(pow(uTint * near, vec3(2.2)) * uFx.y, 1.0);
    #include <colorspace_fragment>
  }
`;

/** Width, height, and how far in front of and above the mountain's foot each card of mist stands; back to front. */
const MIST_CARDS = [
  [30, 5.5, 5.5, 0.9],
  [34, 4.5, 8.5, 0.3],
  [40, 4.0, 11.5, -0.2],
] as const;

export interface FinaleDriftOptions {
  tier: QualityTier;
  /** A city in orbit: no drift of its own, and the Earth's blue for a mist. */
  inSpace: boolean;
  /** This city's sheet, and that of the city the ring's window opens onto; null and those pieces are left out. */
  sheet: THREE.Texture | null;
  nextSheet: THREE.Texture | null;
}

export class FinaleDrift {
  readonly root = new THREE.Group();
  private readonly density: number;
  private readonly air: PieceBatch | null;
  private readonly settled: PieceBatch | null;
  private readonly next: PieceBatch | null;
  private readonly mist: THREE.Mesh;
  private readonly glow: THREE.Mesh;
  private readonly mistFx = new THREE.Vector3();
  private readonly glowFx = new THREE.Vector3();
  private readonly settledAlpha = { value: -1 };
  private readonly piece = driftPiece();
  private readonly alphas = { sky: 0, sides: 0 };

  constructor(o: FinaleDriftOptions) {
    this.density = o.tier === 'ultra' ? 1 : 0.7;
    const most = (boxes: readonly DriftBox[]): number => boxes.reduce((n, b) => n + Math.max(driftCount(b, this.density, false), driftCount(b, this.density, true)), 0);
    this.air = o.sheet ? new PieceBatch(o.sheet, most(DRIFT_SKY) + most(DRIFT_SIDES) + RING_IN.count, 5) : null;
    this.settled = o.sheet ? new PieceBatch(o.sheet, SETTLED_PIECES, 8, true) : null;
    this.next = o.nextSheet ? new PieceBatch(o.nextSheet, RING_OUT.count, 9) : null;

    const cards = new THREE.BufferGeometry();
    const at: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    MIST_CARDS.forEach(([w, h, dz, dy], i) => {
      for (const [cx, cy] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        at.push(FOOT[0] + (cx - 0.5) * w, FOOT[1] + dy + (cy - 0.5) * h, FOOT[2] + dz);
        uv.push(cx, cy);
      }
      index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    });
    cards.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    cards.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    cards.setIndex(index);
    const soft = { vertexShader: MIST_VERT, transparent: true, depthWrite: false, toneMapped: false };
    this.mist = new THREE.Mesh(
      cards,
      new THREE.ShaderMaterial({
        ...soft,
        fragmentShader: MIST_FRAG,
        uniforms: { uFx: { value: this.mistFx }, uTint: { value: o.inSpace ? new THREE.Vector3(0.25, 0.55, 1) : new THREE.Vector3(1, 0.52, 0.28) } },
      })
    );
    this.mist.renderOrder = 9;
    const pool = new THREE.PlaneGeometry(26, 14);
    pool.rotateX(-Math.PI / 2);
    this.glow = new THREE.Mesh(
      pool,
      new THREE.ShaderMaterial({
        ...soft,
        fragmentShader: GLOW_FRAG,
        blending: THREE.AdditiveBlending,
        uniforms: { uFx: { value: this.glowFx }, uTint: { value: o.inSpace ? new THREE.Vector3(0.3, 0.6, 1) : new THREE.Vector3(0.35, 0.85, 0.9) } },
      })
    );
    this.glow.position.set(FOOT[0], 0.03, FOOT[2] + 3);
    this.glow.renderOrder = 7;
    for (const mesh of [this.mist, this.glow]) mesh.frustumCulled = false;

    for (const part of [this.glow, this.settled?.mesh, this.air?.mesh, this.mist, this.next?.mesh]) if (part) this.root.add(part);
    this.root.visible = false;
  }

  /** One frame at show time `t`, seen from `camera`. */
  update(t: number, reducedMotion: boolean, camera: { x: number; y: number; z: number }): void {
    const p = this.piece;
    const { sky, sides } = finaleDriftAlphas(t, reducedMotion, this.alphas);
    if (this.air) {
      this.air.begin();
      this.scatter(DRIFT_SKY, 0, sky, t, reducedMotion, camera);
      this.scatter(DRIFT_SIDES, DRIFT_SKY.length, sides, t, reducedMotion, camera);
      // the ring is a still cross-fade under Reduce Motion, and nothing spirals
      if (!reducedMotion && t >= RING_IN.from) {
        for (let k = 0; k < RING_IN.count; k++) if (ringInPiece(k, t, p).alpha > 0) this.air.add(p, nearFade(p, camera));
      }
      this.air.end();
    }
    if (this.next) {
      this.next.begin();
      if (!reducedMotion && t >= RING_OUT.from) {
        for (let k = 0; k < RING_OUT.count; k++) if (ringOutPiece(k, t, p).alpha > 0) this.next.add(p, nearFade(p, camera));
      }
      this.next.end();
    }
    const base = finaleBaseAlpha(t, reducedMotion);
    if (this.settled && base !== this.settledAlpha.value) {
      this.settledAlpha.value = base;
      this.settled.begin();
      for (let k = 0; k < SETTLED_PIECES; k++) this.settled.add(settledPiece(k, p), base);
      this.settled.end();
    }
    this.mist.visible = this.glow.visible = base > 0.01;
    this.mistFx.set(reducedMotion ? 0 : t, base, 0);
    this.glowFx.set(0, base * 0.55, 0);
    this.root.visible = this.mist.visible || !!this.air?.mesh.visible || !!this.next?.mesh.visible;
  }

  private scatter(boxes: readonly DriftBox[], seed: number, alpha: number, t: number, reducedMotion: boolean, camera: { x: number; y: number; z: number }): void {
    if (!this.air || alpha <= 0.01) return;
    const p = this.piece;
    for (let b = 0; b < boxes.length; b++) {
      const n = driftCount(boxes[b], this.density, reducedMotion);
      for (let k = 0; k < n; k++) {
        if (reducedMotion) stillPiece(boxes[b], seed + b, k, p);
        else fallingPiece(boxes[b], seed + b, k, t, p);
        // The Apple app mixes a half-seen piece with the night sky in light, a browser in screen colours, which is far darker.
        p.alpha = Math.pow(p.alpha * alpha, 1 / 2.2);
        // the hero shot flies through them: one right at the lens would cover the fireworks
        this.air.add(p, nearFade(p, camera, 5, 5));
      }
    }
  }

  dispose(): void {
    for (const batch of [this.air, this.settled, this.next]) batch?.dispose();
    for (const mesh of [this.mist, this.glow]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  }
}
