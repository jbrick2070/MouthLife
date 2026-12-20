// G3.3: ambient motes and fresh-clean bubbles in the cab's air. One THREE.Points of MOTE_CAP points
// (one draw): drifting specks in a MOTE_BOX_M box that travels with the eye (each mote's place wraps
// round inside it, so they never run out or bunch up), and, inside the same cap, a few bubbles that rise
// from a cell scrubbed clean (a mound's or a crumb's pop). Sized in degrees (each point a fixed angle
// across, so a near one never fills the view), clamped to MOTE_PX, faded out toward the box's edge and
// near the eye, brighter inside the cab's light pool (streetShader.ts's lobes). Hidden at the table and,
// in the cab, under Reduce Motion (nothing drawn, so no draw call either).

import * as THREE from 'three';
import { QUEST_POOL } from './streetShader';

/** Points in all: the drifting motes and the bubble slots (BUBBLE_SLOTS of them, at the end). */
export const MOTE_CAP = 220;
export const BUBBLE_SLOTS = 32;
/** The box the motes fill round the eye (metres across, and its floor and ceiling above the ground). */
export const MOTE_BOX_M = 16;
export const MOTE_HEIGHT_M = [0.25, 3.2] as const;
/** Each mote's angle across (degrees, least and most), and the drawn size's clamp (pixels across). */
export const MOTE_DEG = [0.3, 0.54] as const;
export const MOTE_PX = [1.5, 6.5] as const;
/** Drift speed (metres a second, at most, each axis; mostly sideways, a slow rise). */
export const MOTE_DRIFT = { side: 0.12, rise: 0.05 } as const;
/** Faded out over these flat distances from the eye: near (hidden, full) and toward the box's edge (full, hidden). */
export const MOTE_FADE_M = { near: [0.6, 1.4], far: [5.5, 7.8] } as const;
/** Brightness outside and (added) inside the light pool's lobes. */
export const MOTE_GLOW = { base: 0.78, pool: 0.96 } as const;
/** Bubbles: per pop, how long they live (s), how high they rise (m), their size (degrees). */
export const BUBBLE = { perPop: 4, lifeSec: 1.6, rise: 0.7, deg: 0.42 } as const;
export const MOTE_COLOR = 0xdff7f2;
export const BUBBLE_COLOR = 0xeafcff;

const VERT = /* glsl */ `
  attribute vec4 aMote;   // x, y, z (a mote: its place in the box at time 0; a bubble: where it rose from), size (rad)
  attribute vec4 aKind;   // kind (0 mote, 1 bubble), birth (s), drift x, drift z
  uniform vec3 uEye;      // the eye (cartridge units)
  uniform vec4 uBox;      // box across, floor, ceiling (units), metres per unit
  uniform float uTime;
  uniform float uPxPerRad;
  uniform vec4 uQuestLamp;
  uniform vec2 uPxClamp;
  varying float vAlpha;
  varying float vKind;
  float poolAt(vec2 p) {
    vec2 qf = uQuestLamp.zw;
    vec2 qd = (p - uQuestLamp.xy) * uBox.w;
    float qa = dot(qd, qf) - ${QUEST_POOL.ahead.toFixed(2)};
    float qs = dot(qd, vec2(-qf.y, qf.x));
    float qw = ${QUEST_POOL.width[0].toFixed(2)} + ${QUEST_POOL.width[1].toFixed(2)} * max(qa, 0.0);
    float along = smoothstep(${QUEST_POOL.reach[0].toFixed(2)}, ${QUEST_POOL.reach[1].toFixed(2)}, qa) * (1.0 - smoothstep(${QUEST_POOL.reach[2].toFixed(2)}, ${QUEST_POOL.reach[3].toFixed(2)}, qa));
    float qd1 = (qs - ${QUEST_POOL.side.toFixed(2)}) / qw;
    float qd2 = (qs + ${QUEST_POOL.side.toFixed(2)}) / qw;
    return along * min(1.0, exp(-(qd1 * qd1)) + exp(-(qd2 * qd2)));
  }
  void main() {
    vKind = aKind.x;
    vec3 p;
    float a;
    if (aKind.x < 0.5) {
      // A mote: drifted, then wrapped into the box round the eye.
      vec3 drifted = aMote.xyz + vec3(aKind.z, ${MOTE_DRIFT.rise.toFixed(3)} * 0.5, aKind.w) * uTime / uBox.w;
      float hb = uBox.x * 0.5;
      p.xz = uEye.xz + mod(drifted.xz - uEye.xz + hb, uBox.x) - hb;
      p.y = uBox.y + mod(drifted.y - uBox.y, uBox.z - uBox.y);
      float flatD = distance(p.xz, uEye.xz) * uBox.w;
      a = smoothstep(${MOTE_FADE_M.near[0].toFixed(2)}, ${MOTE_FADE_M.near[1].toFixed(2)}, flatD) * (1.0 - smoothstep(${MOTE_FADE_M.far[0].toFixed(2)}, ${MOTE_FADE_M.far[1].toFixed(2)}, flatD));
      // Fade toward the floor and ceiling, so a wrap is never seen.
      float h = (p.y - uBox.y) / (uBox.z - uBox.y);
      a *= smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(0.88, 1.0, h));
      a *= ${MOTE_GLOW.base.toFixed(2)} + ${MOTE_GLOW.pool.toFixed(2)} * poolAt(p.xz);
    } else {
      // A bubble: rises from its cell and fades, with a small wobble.
      float age = (uTime - aKind.y) / ${BUBBLE.lifeSec.toFixed(2)};
      if (age < 0.0 || age > 1.0) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        gl_PointSize = 0.0;
        vAlpha = 0.0;
        return;
      }
      p = aMote.xyz + vec3(sin(age * 9.0 + aKind.z * 6.0) * 0.03, age * ${BUBBLE.rise.toFixed(2)}, cos(age * 7.0 + aKind.w * 6.0) * 0.03) / uBox.w;
      a = smoothstep(0.0, 0.1, age) * (1.0 - smoothstep(0.6, 1.0, age));
    }
    vAlpha = a;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = a > 0.0 ? clamp(aMote.w * uPxPerRad, uPxClamp.x, uPxClamp.y) : 0.0;
  }
`;

const FRAG = /* glsl */ `
  uniform vec3 uMoteColor;
  uniform vec3 uBubbleColor;
  varying float vAlpha;
  varying float vKind;
  void main() {
    vec2 c = gl_PointCoord * 2.0 - 1.0;
    float r = length(c);
    if (r > 1.0) discard;
    float k;
    vec3 col;
    if (vKind < 0.5) {
      k = 1.0 - smoothstep(0.35, 1.0, r);
      col = uMoteColor;
    } else {
      // A bubble: a bright rim, a faint middle.
      k = smoothstep(0.55, 0.8, r) * (1.0 - smoothstep(0.85, 1.0, r)) + 0.15;
      col = uBubbleColor;
    }
    gl_FragColor = vec4(col * k * vAlpha, 1.0);
    #include <colorspace_fragment>
  }
`;

/** A small, stable hash in [0, 1). */
function hash(i: number, salt: number): number {
  let h = Math.imul(i * 374761393 + salt * 668265263, 1274126177) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export interface MoteFrame {
  nowSec: number;
  eye: { x: number; y: number; z: number };
  /** The ground's height near the eye (cartridge units): the box's floor and ceiling stand on it. */
  groundY: number;
  metresPerUnit: number;
  cab: boolean;
  reducedMotion: boolean;
}

export class AmbientMotes {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly material: THREE.ShaderMaterial;
  readonly mote: THREE.BufferAttribute;
  readonly kind: THREE.BufferAttribute;
  private nextBubble = 0;

  constructor() {
    const mote = new Float32Array(MOTE_CAP * 4);
    const kind = new Float32Array(MOTE_CAP * 4);
    const motes = MOTE_CAP - BUBBLE_SLOTS;
    for (let i = 0; i < MOTE_CAP; i++) {
      const deg = MOTE_DEG[0] + (MOTE_DEG[1] - MOTE_DEG[0]) * hash(i, 4);
      mote.set([(hash(i, 1) - 0.5) * MOTE_BOX_M, MOTE_HEIGHT_M[0] + (MOTE_HEIGHT_M[1] - MOTE_HEIGHT_M[0]) * hash(i, 2), (hash(i, 3) - 0.5) * MOTE_BOX_M, THREE.MathUtils.degToRad(i < motes ? deg : BUBBLE.deg)], i * 4);
      // Motes drift sideways, each its own way; a bubble slot starts unborn (long ago).
      kind.set(i < motes ? [0, 0, (hash(i, 5) * 2 - 1) * MOTE_DRIFT.side, (hash(i, 6) * 2 - 1) * MOTE_DRIFT.side] : [1, -1e6, hash(i, 7), hash(i, 8)], i * 4);
    }
    const g = new THREE.BufferGeometry();
    // Positions are made in the shader; three needs a position attribute for the draw's count.
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOTE_CAP * 3), 3));
    this.mote = new THREE.BufferAttribute(mote, 4).setUsage(THREE.DynamicDrawUsage);
    this.kind = new THREE.BufferAttribute(kind, 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aMote', this.mote);
    g.setAttribute('aKind', this.kind);
    this.material = new THREE.ShaderMaterial({
      name: 'quest-ambient-motes',
      uniforms: {
        uEye: { value: new THREE.Vector3() },
        uBox: { value: new THREE.Vector4(MOTE_BOX_M, MOTE_HEIGHT_M[0], MOTE_HEIGHT_M[1], 1) },
        uTime: { value: 0 },
        uPxPerRad: { value: 500 },
        uQuestLamp: { value: new THREE.Vector4(0, 0, 1, 0) },
        uPxClamp: { value: new THREE.Vector2(MOTE_PX[0], MOTE_PX[1]) },
        uMoteColor: { value: new THREE.Color(MOTE_COLOR) },
        uBubbleColor: { value: new THREE.Color(BUBBLE_COLOR) },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.name = 'quest-ambient-motes';
    // Placed in the shader round the eye: never culled.
    this.points.frustumCulled = false;
    this.points.visible = false;
    // After the opaque street and the props' shadows, with the other additive glows.
    this.points.renderOrder = -0.1;
    // Each eye's own pixels per radian (the XR eyes are drawn one after the other).
    const viewport = new THREE.Vector4();
    this.points.onBeforeRender = (renderer, _scene, camera) => {
      renderer.getCurrentViewport(viewport);
      this.material.uniforms.uPxPerRad.value = (camera.projectionMatrix.elements[5] * viewport.w) / 2;
    };
  }

  /** Clears all fresh-clean bubble slots (called on city mount/replace so prior-city bubbles never carry over). */
  resetBubbles(): void {
    const motes = MOTE_CAP - BUBBLE_SLOTS;
    for (let i = motes; i < MOTE_CAP; i++) this.kind.setY(i, -1e6);
    this.nextBubble = 0;
    this.kind.needsUpdate = true;
  }

  /** Bubbles from a cell scrubbed clean at (x, groundY, z), born now (cartridge units). */
  bubblesAt(x: number, groundY: number, z: number, nowSec: number, metresPerUnit: number, count: number = BUBBLE.perPop): void {
    if (!this.points.visible) return;
    const n = Math.max(0, Math.min(BUBBLE_SLOTS, Math.round(count)));
    if (n === 0) return;
    const motes = MOTE_CAP - BUBBLE_SLOTS;
    for (let k = 0; k < n; k++) {
      const slot = motes + (this.nextBubble++ % BUBBLE_SLOTS);
      const a = (k / n) * Math.PI * 2 + nowSec;
      const r = (0.12 + 0.1 * (k % 2)) / metresPerUnit;
      this.mote.setXYZ(slot, x + Math.cos(a) * r, groundY + 0.05 / metresPerUnit, z + Math.sin(a) * r);
      this.kind.setY(slot, nowSec + k * 0.08);
    }
    this.mote.needsUpdate = true;
    this.kind.needsUpdate = true;
  }

  /** One frame: shown in the cab unless Reduce Motion; the box follows the eye, the glow the pool (`lamp`: the street's uQuestLamp value). */
  update(f: MoteFrame, lamp: THREE.Vector4): void {
    const on = f.cab && !f.reducedMotion;
    this.points.visible = on;
    if (!on) return;
    const u = this.material.uniforms;
    (u.uEye.value as THREE.Vector3).set(f.eye.x, f.eye.y, f.eye.z);
    (u.uBox.value as THREE.Vector4).set(MOTE_BOX_M / f.metresPerUnit, f.groundY + MOTE_HEIGHT_M[0] / f.metresPerUnit, f.groundY + MOTE_HEIGHT_M[1] / f.metresPerUnit, f.metresPerUnit);
    u.uTime.value = f.nowSec;
    (u.uQuestLamp.value as THREE.Vector4).copy(lamp);
  }

  dispose(): void {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    this.material.dispose();
  }
}

/**
 * Test-only helper (standalone so Vite tree-shakes it out of the shipping Quest build when called
 * only inside `if (TEST_HOOKS)`): where each point is drawn now (cartridge units) and its angle across
 * (degrees), as the shader places it. Bubbles not alive are left out.
 */
export function drawnMotes(motes: AmbientMotes, eye: { x: number; z: number }, nowSec: number): Array<{ kind: 'mote' | 'bubble'; x: number; y: number; z: number; deg: number }> {
  const box = motes.material.uniforms.uBox.value as THREE.Vector4;
  const out: Array<{ kind: 'mote' | 'bubble'; x: number; y: number; z: number; deg: number }> = [];
  const m = motes.mote.array as Float32Array;
  const k = motes.kind.array as Float32Array;
  const mod = (a: number, n: number) => a - n * Math.floor(a / n);
  for (let i = 0; i < MOTE_CAP; i++) {
    const deg = THREE.MathUtils.radToDeg(m[i * 4 + 3]);
    if (k[i * 4] < 0.5) {
      const dx = m[i * 4] + (k[i * 4 + 2] * nowSec) / box.w;
      const dy = m[i * 4 + 1] + (MOTE_DRIFT.rise * 0.5 * nowSec) / box.w;
      const dz = m[i * 4 + 2] + (k[i * 4 + 3] * nowSec) / box.w;
      const half = box.x / 2;
      out.push({ kind: 'mote', x: eye.x + mod(dx - eye.x + half, box.x) - half, y: box.y + mod(dy - box.y, box.z - box.y), z: eye.z + mod(dz - eye.z + half, box.x) - half, deg });
    } else {
      const age = (nowSec - k[i * 4 + 1]) / BUBBLE.lifeSec;
      if (age < 0 || age > 1) continue;
      out.push({ kind: 'bubble', x: m[i * 4], y: m[i * 4 + 1] + (age * BUBBLE.rise) / box.w, z: m[i * 4 + 2], deg });
    }
  }
  return out;
}

const savedBubblesForTest = new WeakMap<AmbientMotes, Float32Array>();

/**
 * Test-only helper (tree-shaken out of shipping Quest builds when called only inside `if (TEST_HOOKS)`):
 * hides or restores only the fresh-clean bubble slots while leaving all ambient motes visible at the same clock.
 */
export function setBubblesHiddenForTest(motes: AmbientMotes, hide: boolean): void {
  const first = MOTE_CAP - BUBBLE_SLOTS;
  if (hide) {
    if (!savedBubblesForTest.has(motes)) {
      const saved = new Float32Array(BUBBLE_SLOTS);
      for (let k = 0; k < BUBBLE_SLOTS; k++) {
        saved[k] = motes.kind.getY(first + k);
        motes.kind.setY(first + k, -1e6);
      }
      savedBubblesForTest.set(motes, saved);
      motes.kind.needsUpdate = true;
    }
  } else {
    const saved = savedBubblesForTest.get(motes);
    if (saved) {
      for (let k = 0; k < BUBBLE_SLOTS; k++) motes.kind.setY(first + k, saved[k]);
      savedBubblesForTest.delete(motes);
      motes.kind.needsUpdate = true;
    }
  }
}
