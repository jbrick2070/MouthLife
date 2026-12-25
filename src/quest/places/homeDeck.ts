// The round deck under Home: bevelled plates round a window in the floor, a raised lip with a thin teal
// light, and the stand that carries the trophy shelf. The shapes are built here; the light and the soft
// shadows of the furniture lie in one picture (vr_home_deck.webp), which scripts/quest/bakeHomeDeck.mjs
// bakes from these same shapes and the furniture where HOME_FURNITURE puts it. Move one, bake again.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { matcapTexture } from '../cockpit/cabMaterials';
import { spotTexture } from './enamelCrystal';

/** Metres from the middle of the window, which is at the player's feet. The plates' top is y 0. */
export const DECK = {
  windowR: 0.38, frameR: 0.455, frameH: 0.02, innerR: 0.47, midR: 1.06, outerR: 1.7, lipR: 1.86, lipH: 0.05,
  groove: 0.008, centreZ: -0.05, thick: 0.1, segments: 96,
} as const;
/** Half the width of the square the picture covers. */
export const DECK_PICTURE_HALF_M = 1.9;
/** The head stands this far above the deck: on the real floor for most standing players, clear of the cards when seated. */
export const DECK_BELOW_HEAD_M = { min: 1.45, max: 1.9 } as const;

export interface DeckPlacement {
  readonly pos: readonly [number, number, number];
  readonly scale: number;
  readonly yaw: number;
}
/** What stands on the deck, in the deck's own metres. */
export const HOME_FURNITURE = {
  vr_home_bench: { pos: [0, 0, -0.94], scale: 1.27, yaw: 0 },
  vr_home_lamp: { pos: [-1.1, 0, -1.08], scale: 0.72, yaw: 0.35 },
  vr_home_plant: { pos: [1.08, 0, -1.12], scale: 0.68, yaw: -0.45 },
  // On its stand, beside the "Your progress" card, its front to the player.
  vr_trophy_shelf: { pos: [1.2, 0.7, -0.32], scale: 0.9, yaw: -1.31 },
} as const satisfies Record<string, DeckPlacement>;
/** The lamp's ball: its middle and radius in the lamp model's own units, and where the ball begins. */
export const LAMP_BALL = { y: 0.705, r: 0.309, from: 0.425 } as const;

const TEAL = [0.12, 0.86, 0.72] as const;
/** Two plain patches in the picture, inside the window where no floor lies: for the light strip and for the stand. */
const SWATCH = { light: [-0.12, 0], paint: [0.12, 0] } as const;

type Rgb = readonly [number, number, number];
type Point = readonly [number, number, number];

/** Flat-shaded quads with a planar uv from above (or one patch of the picture) and one colour a corner. */
class Quads {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];
  readonly col: number[] = [];
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly n = new THREE.Vector3();

  /** Corners anticlockwise as seen from the front; `low` colours the last two. `from`: how far out the picture is read. */
  add(p: readonly [Point, Point, Point, Point], color: Rgb = [1, 1, 1], low: Rgb = color, swatch?: readonly [number, number], from = 0): void {
    this.a.set(p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]);
    this.b.set(p[3][0] - p[1][0], p[3][1] - p[1][1], p[3][2] - p[1][2]);
    this.n.crossVectors(this.a, this.b).normalize();
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const q = p[i];
      this.pos.push(q[0], q[1], q[2]);
      this.nor.push(this.n.x, this.n.y, this.n.z);
      const [x, z] = [q[0], q[2] - DECK.centreZ];
      const out = from > 0 ? from / Math.hypot(x, z) : 1;
      const at = swatch ?? [x * out, z * out];
      this.uv.push(at[0] / (2 * DECK_PICTURE_HALF_M) + 0.5, at[1] / (2 * DECK_PICTURE_HALF_M) + 0.5);
      this.col.push(...(i < 2 ? color : low));
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 3));
    return g;
  }
}

const at = (r: number, a: number, y: number): Point => [Math.sin(a) * r, y, DECK.centreZ - Math.cos(a) * r];

/** A band all the way round from (r0, y0) to (r1, y1), seen from above or from inside the ring. */
function band(q: Quads, r0: number, y0: number, r1: number, y1: number, color: Rgb = [1, 1, 1], inner: Rgb = color, swatch?: readonly [number, number], from = 0): void {
  for (let i = 0; i < DECK.segments; i++) {
    const a0 = (i / DECK.segments) * Math.PI * 2;
    const a1 = ((i + 1) / DECK.segments) * Math.PI * 2;
    q.add([at(r1, a0, y1), at(r1, a1, y1), at(r0, a1, y0), at(r0, a0, y0)].reverse() as unknown as [Point, Point, Point, Point], inner, color, swatch, from);
  }
}

/** One ring of plates: each a flat top with four bevels that run down into the grooves. */
function plates(q: Quads, r0: number, r1: number, count: number, turn: number): void {
  const b = DECK.groove;
  const steps = DECK.segments / count;
  for (let k = 0; k < count; k++) {
    const from = ((k + turn) / count) * Math.PI * 2;
    const to = ((k + 1 + turn) / count) * Math.PI * 2;
    // The side bevels are as wide as the others at every radius.
    const edge = (r: number, i: number): number => (i <= 0 ? from + b / r : i >= steps ? to - b / r : from + ((to - from) * i) / steps);
    const outline = (i: number): number => from + ((to - from) * i) / steps;
    for (let i = 0; i < steps; i++) {
      const [i0, i1] = [edge(r0 + b, i), edge(r0 + b, i + 1)];
      const [o0, o1] = [edge(r1 - b, i), edge(r1 - b, i + 1)];
      q.add([at(r0 + b, i0, 0), at(r0 + b, i1, 0), at(r1 - b, o1, 0), at(r1 - b, o0, 0)]);
      q.add([at(r0, outline(i), -b), at(r0, outline(i + 1), -b), at(r0 + b, i1, 0), at(r0 + b, i0, 0)]);
      q.add([at(r1 - b, o0, 0), at(r1 - b, o1, 0), at(r1, outline(i + 1), -b), at(r1, outline(i), -b)]);
    }
    q.add([at(r0, from, -b), at(r0 + b, from + b / (r0 + b), 0), at(r1 - b, from + b / (r1 - b), 0), at(r1, from, -b)]);
    q.add([at(r0 + b, to - b / (r0 + b), 0), at(r0, to, -b), at(r1, to, -b), at(r1 - b, to - b / (r1 - b), 0)]);
  }
}

/** The deck's parts by name, so the bake can light the strip and leave the rest to the paint. */
export function deckParts(): Record<'plates' | 'rims' | 'light' | 'stand', THREE.BufferGeometry> {
  const D = DECK;
  const floor = new Quads();
  plates(floor, D.innerR, D.midR, 8, 0.5);
  plates(floor, D.midR, D.outerR, 16, 0);

  const rims = new Quads();
  const dark: Rgb = [0.25, 0.28, 0.34];
  // The window's frame: a wall down into the opening, a rounded top, and down to the plates.
  const frame = D.windowR + 0.03;
  band(rims, D.windowR, -D.thick, D.windowR, D.frameH - 0.008, [1, 1, 1], dark, undefined, frame);
  band(rims, D.windowR, D.frameH - 0.008, D.windowR + 0.008, D.frameH, [1, 1, 1], [1, 1, 1], undefined, frame);
  band(rims, D.windowR + 0.008, D.frameH, D.frameR - 0.014, D.frameH);
  band(rims, D.frameR - 0.014, D.frameH, D.frameR, D.frameH - 0.014);
  band(rims, D.frameR, D.frameH - 0.014, D.innerR, -D.groove);
  // The lip: up from the plates past the light, a rounded top, and down outside.
  band(rims, D.outerR, -D.groove, D.outerR + 0.022, 0.014);
  band(rims, D.outerR + 0.034, 0.024, D.outerR + 0.06, D.lipH);
  band(rims, D.outerR + 0.06, D.lipH, D.lipR - 0.012, D.lipH);
  band(rims, D.lipR - 0.012, D.lipH, D.lipR, D.lipH - 0.012);
  band(rims, D.lipR, D.lipH - 0.012, D.lipR + 0.001, -D.thick, dark, [1, 1, 1], undefined, D.lipR - 0.03);

  const light = new Quads();
  band(light, D.outerR + 0.022, 0.014, D.outerR + 0.034, 0.024, [1, 1, 1], [1, 1, 1], SWATCH.light);
  // Lit from every side: its shading must not turn it off where it faces away.
  const lit = light.geometry();
  const n = lit.getAttribute('normal');
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);

  return { plates: floor.geometry(), rims: rims.geometry(), light: lit, stand: shelfStand() };
}

/** Two posts on round feet under the trophy shelf. */
function shelfStand(): THREE.BufferGeometry {
  const s = HOME_FURNITURE.vr_trophy_shelf;
  const turn = new THREE.Matrix4().makeRotationY(s.yaw).setPosition(s.pos[0], 0, s.pos[2]);
  // Up between the shelf's brackets, into the underside of its board.
  const top = s.pos[1] + 0.16 * s.scale;
  const profile = [[0, 0.018], [0.05, 0.018], [0.06, 0.012], [0.062, 0], [0.062, 0]].reverse();
  const foot = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 20);
  const posts = [-0.3, 0.3].flatMap((x) => [
    foot.clone().translate(x, 0, 0),
    new THREE.CylinderGeometry(0.017, 0.022, top - 0.016, 16, 1, true).translate(x, 0.016 + (top - 0.016) / 2, 0),
    new THREE.CylinderGeometry(0.026, 0.026, 0.02, 16, 1, true).translate(x, 0.12, 0),
  ]);
  foot.dispose();
  const flat = posts.map((g) => {
    const one = g.index ? g.toNonIndexed() : g;
    if (one !== g) g.dispose();
    const p = one.getAttribute('position');
    const col = new Float32Array(p.count * 3);
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const collar = Math.hypot(p.getX(i) - Math.sign(p.getX(i)) * 0.3, p.getZ(i)) > 0.024 && p.getY(i) > 0.1;
      // Darker toward the floor, as the furniture's own paint is.
      const k = 0.5 + 0.5 * Math.min(1, p.getY(i) / 0.35);
      col.set(collar ? TEAL.map((v) => v * 0.5) : [k * 0.86, k * 0.9, k * 0.95], i * 3);
      uv.set([SWATCH.paint[0] / (2 * DECK_PICTURE_HALF_M) + 0.5, SWATCH.paint[1] / (2 * DECK_PICTURE_HALF_M) + 0.5], i * 2);
    }
    one.setAttribute('color', new THREE.BufferAttribute(col, 3));
    one.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return one;
  });
  const merged = mergeGeometries(flat, false)!;
  for (const g of flat) g.dispose();
  return merged.applyMatrix4(turn);
}

export function buildHomeDeckGeometry(): THREE.BufferGeometry {
  const parts = Object.values(deckParts());
  const merged = mergeGeometries(parts, false)!;
  for (const g of parts) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

const DECK_MATCAP_PX = 64;

/**
 * How the deck's paint takes the light, as a matcap (see cabMaterials.ts): even on the plates, a little
 * brighter toward the far edge as polished floors are, and a crisp edge on the bevels toward the upper left.
 * The furniture's satin would lay a grey veil over a dark floor.
 */
export function deckMatcapPixels(px = DECK_MATCAP_PX): Uint8Array {
  const out = new Uint8Array(px * px * 4);
  const c = new THREE.Color();
  for (let j = 0; j < px; j++) {
    for (let i = 0; i < px; i++) {
      const x = ((i + 0.5) / px) * 2 - 1;
      const y = ((j + 0.5) / px) * 2 - 1;
      const side = THREE.MathUtils.smoothstep(Math.abs(x), 0.35, 0.8) * Math.sign(-x);
      const light = THREE.MathUtils.clamp(0.82 + 0.16 * y + 0.22 * side, 0.3, 1);
      const glint = 0.16 * THREE.MathUtils.smoothstep(-x * 0.75 + y * 0.66, 0.72, 0.98) + 0.012 * THREE.MathUtils.smoothstep(y, 0.3, 0.8);
      c.setRGB(light * 0.97, light * 0.99, light, THREE.LinearSRGBColorSpace).convertLinearToSRGB();
      out.set([Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255), Math.round(glint * 255)], (j * px + i) * 4);
    }
  }
  return out;
}

/** The ball's own light, as a matcap: warm white in the middle, deep amber at its outline, and no highlight. */
export function lampMatcapPixels(px = DECK_MATCAP_PX): Uint8Array {
  const out = new Uint8Array(px * px * 4);
  for (let j = 0; j < px; j++) {
    for (let i = 0; i < px; i++) {
      const r = Math.min(1, Math.hypot(((i + 0.5) / px) * 2 - 1, ((j + 0.5) / px) * 2 - 0.85));
      const near = THREE.MathUtils.smoothstep(r, 0, 0.75);
      const rim = THREE.MathUtils.smoothstep(r, 0.6, 1);
      out.set([255 - 28 * rim, 231 - 34 * near - 58 * rim, 192 - 74 * near - 62 * rim, 0].map(Math.round), (j * px + i) * 4);
    }
  }
  return out;
}

export const deckMatcap = (): THREE.DataTexture => matcapTexture(deckMatcapPixels(), DECK_MATCAP_PX);
export const lampMatcap = (): THREE.DataTexture => matcapTexture(lampMatcapPixels(), DECK_MATCAP_PX);

/** Takes the ball out of the lamp, so it can be lit while the foot stays painted: the same vertices, two index lists. */
export function takeLampBall(lamp: THREE.BufferGeometry): THREE.BufferGeometry {
  const y = lamp.getAttribute('position');
  const index = lamp.index!.array;
  const foot: number[] = [];
  const round: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const t = [index[i], index[i + 1], index[i + 2]];
    (t.every((v) => y.getY(v) >= LAMP_BALL.from) ? round : foot).push(...t);
  }
  const ball = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(lamp.attributes)) ball.setAttribute(name, a);
  ball.setIndex(round);
  ball.computeBoundingSphere();
  lamp.setIndex(foot);
  return ball;
}

/** The glow round the lamp and two faint reflections in the window's glass, added over what lies behind: one draw. */
export function deckLights(): { readonly geometry: THREE.BufferGeometry; readonly texture: THREE.DataTexture } {
  const tile = (w: number, h: number, u0: number): THREE.PlaneGeometry => {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * 0.5);
    return g;
  };
  const lamp = HOME_FURNITURE.vr_home_lamp;
  const y = LAMP_BALL.y * lamp.scale;
  const eye = new THREE.Matrix4().lookAt(new THREE.Vector3(0, 1.6, 0), new THREE.Vector3(lamp.pos[0], y, lamp.pos[2]), new THREE.Vector3(0, 1, 0));
  const glass = (w: number, h: number, x: number, z: number) => tile(w, h, 0.5).rotateX(-Math.PI / 2).rotateY(0.62).translate(x, 0.004, DECK.centreZ + z);
  const parts = [
    tile(1.02, 1.02, 0).applyMatrix4(eye.setPosition(lamp.pos[0], y, lamp.pos[2])),
    glass(0.62, 0.1, -0.05, -0.06),
    glass(0.42, 0.035, 0.04, 0.05),
  ];
  const geometry = mergeGeometries(parts, false)!;
  for (const g of parts) g.dispose();
  geometry.computeBoundingSphere();
  return { geometry, texture: spotTexture([0xb47c3c, 0x384a5a], 64, 0.5) };
}
