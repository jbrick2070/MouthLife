// Particle bursts on the sim's events, as the web game spawns them in src/main.ts (at f671895):
// spring:triggered 482-494, mutans:popped 586-598, floss:sliced 607-617, rinse:surged 619-630,
// disclose:pulsed 632-642, site:restored 644-655, district:sealed 657-669, sucrose:shattered 671-676,
// stephan:buffered 682-691, eps:deflected 697-709, eps:cracked 711-724, fluorapatite:infused 726-737,
// beacon:collected 757-768. Same positions, counts, speeds and colours. Left out: the sounds, the
// hit-stop and controller rumble of `punch` (no head-locked juice on the Quest; haptics come later),
// and the beacon's save write (run.ts takes the beacon from the save).

import * as THREE from 'three';
import type { EventBus } from '../../engine/EventBus';
import { sampleTerrainHeight } from '../../engine/physics/CollisionSystem';
import type { EntityBatchRenderer } from '../../engine/render/EntityBatchRenderer';
import type { WorldSession } from '../../engine/sim/WorldSession';
import { CAB_SPARK, FOAM_TINT, type CabSpark, type SparkSlot } from './sparkShapes';
import type { SurgeWave } from './surgeWave';

/** G5: the four signature moments. */
export type MomentKind = 'zoneSeal' | 'cityWon' | 'surge' | 'dyeScan';

/** G5: canonical durations (seconds) for each signature moment. */
export const MOMENT_DURATION_SEC: Readonly<Record<MomentKind, number>> = {
  zoneSeal: 2.0,
  cityWon: 0.8,
  surge: 1.2,
  dyeScan: 1.6,
};

export interface MomentLookState {
  active: boolean;
  /** Normalized progress in [0, 1] across the moment's duration. */
  progress01: number;
  /** Smooth envelope intensity in [0, 1] (single gentle rise and fall; never strobes). */
  intensity: number;
  /** Block-by-block sweep position in [0, 1] (left to right) for `zoneSeal`; equals `progress01` otherwise. */
  sweep01: number;
  /** True when the calm Reduce Motion form is in effect. */
  calm: boolean;
}

/**
 * G5: Pure look curve for the four moments (`zoneSeal`, `cityWon`, `surge`, `dyeScan`).
 * Never flashes over 3 Hz — uses a single smooth ease-in/out curve (flat gentle fade under Reduce Motion).
 * Pass `out` on hot per-frame paths to allocate zero objects.
 */
export function momentLook(
  kind: MomentKind,
  ageSec: number,
  reducedMotion: boolean,
  out?: MomentLookState,
): MomentLookState {
  const res = out ?? { active: false, progress01: 0, intensity: 0, sweep01: 0, calm: reducedMotion };
  const dur = MOMENT_DURATION_SEC[kind];
  if (!Number.isFinite(ageSec) || ageSec < 0 || ageSec >= dur) {
    res.active = false;
    res.progress01 = ageSec >= dur ? 1 : 0;
    res.intensity = 0;
    res.sweep01 = res.progress01;
    res.calm = reducedMotion;
    return res;
  }
  const t = ageSec / dur;
  // Single smooth hump sin(pi * t) (0.5 Hz or slower, never reverses direction more than once).
  const hump = Math.sin(Math.PI * t);
  if (reducedMotion) {
    res.active = true;
    res.progress01 = t;
    res.intensity = kind === 'cityWon' ? 0.25 : 0.45 * (1 - t);
    res.sweep01 = 0.5;
    res.calm = true;
    return res;
  }
  res.active = true;
  res.progress01 = t;
  res.calm = false;
  if (kind === 'zoneSeal') {
    res.intensity = hump;
    res.sweep01 = t;
    return res;
  }
  if (kind === 'cityWon') {
    // Still breath: quiet gentle hold that eases cleanly to 0 before take-off.
    res.intensity = 0.35 * (1 - t * t);
    res.sweep01 = t;
    return res;
  }
  if (kind === 'dyeScan') {
    // Smooth fade-out after initial reveal (no hard snap-off).
    res.intensity = (1 - t) * (1 - t * 0.35);
    res.sweep01 = t;
    return res;
  }
  // surge
  res.intensity = hump;
  res.sweep01 = t;
  return res;
}

/**
 * G5: Per-step skyline dial multiplier for `zoneSeal`.
 * Under Reduce Motion, returns 1 (no sweep or fade) so sealed skylines hold 100% static pixels.
 */
export function zoneSealDialBoost(
  rawAgeSec: number,
  stepIndex: number,
  steps: number,
  reducedMotion: boolean,
  scratch?: MomentLookState,
): number {
  if (reducedMotion || rawAgeSec < 0 || rawAgeSec >= MOMENT_DURATION_SEC.zoneSeal) return 1;
  const look = momentLook('zoneSeal', rawAgeSec, false, scratch);
  if (!look.active) return 1;
  const stCenter = (stepIndex + 0.5) / steps;
  const wave = Math.max(0, 1 - Math.abs(look.sweep01 - stCenter) * 3.2);
  return 1 + 0.55 * wave * look.intensity;
}

interface SparkPool {
  particles?: SparkSlot[];
  particleCursor?: number;
  activeParticleCap?: number;
  reducedMotion?: boolean;
}

/** Where the cab stands (units), which way it faces, and the street round it. */
interface CabPlace {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly ground: (x: number, z: number) => number;
}

/**
 * Where an event at the cab itself shows its sparks: under the pilot they would be out of sight, so they rise
 * from the street on both sides of the road, this far to the side (radians) and this far off (units), clear of
 * both cards on the dash.
 */
const BESIDE = { from: 0.42, span: 0.5, near: 1.75, far: 2.5, up: 0.35 } as const;

/**
 * Spawns sparks and says what they are in the cab (sparkShapes.ts); the table draws them as it always has.
 * `out` and `up` change how the cab's sparks fly: shares of the burst's own speed over the street and upward.
 */
function named(fx: EntityBatchRenderer, spark: CabSpark, spawn: () => void, out = 1, up = 1, beside: CabPlace | null = null): void {
  const pool = fx as unknown as SparkPool;
  const from = pool.particleCursor;
  spawn();
  const to = pool.particleCursor;
  const cap = pool.activeParticleCap;
  if (from === undefined || to === undefined || !pool.particles || !cap) return;
  const count = (to - from + cap) % cap;
  for (let n = 0; n < count; n++) {
    const slot = pool.particles[(from + n) % cap];
    if (!slot) return;
    slot.named = spark;
    slot.vx *= out;
    slot.vz *= out;
    slot.vy *= up;
    if (!beside) continue;
    const side = n % 2 === 0 ? 1 : -1;
    const a = beside.heading + side * (BESIDE.from + BESIDE.span * ((n * 0.618) % 1));
    const off = BESIDE.near + (BESIDE.far - BESIDE.near) * ((n * 0.382) % 1);
    const speed = Math.hypot(slot.vx, slot.vz);
    slot.x = beside.x + Math.cos(a) * off;
    slot.z = beside.z + Math.sin(a) * off;
    slot.y = beside.ground(slot.x, slot.z) + BESIDE.up;
    slot.vx = Math.cos(a) * speed;
    slot.vz = Math.sin(a) * speed;
  }
}

/**
 * A plaque mound scrubbed clean in the cab (mounds.ts): a small puff of film-coloured flakes at its
 * cell, the size of the scrub's own sparks. Quest only; the flat game has no mounds. A sugar crumb pops
 * the same way, into sugar.
 */
export function moundPopBurst(fx: EntityBatchRenderer, x: number, groundY: number, z: number, colorHex: number, spark: CabSpark = CAB_SPARK.flake): void {
  named(fx, spark, () => fx.spawnBurst({ x, y: groundY + 0.12, z, count: 7, speed: 1.6, colorHex, size: 0.18, life: 0.45 }));
}

/** A helper wakes (germLook.ts): in the cab small stars rise among the bubbles that `site:restored` throws. */
export function helperWakeBurst(fx: EntityBatchRenderer, x: number, groundY: number, z: number): void {
  named(fx, CAB_SPARK.glint, () => fx.spawnBurst({ x, y: groundY + 0.35, z, count: 14, speed: 3.0, colorHex: 0x6ee7b7, size: 0.48, life: 0.65, upward: 1.8 }));
}

const fleckColor = new THREE.Color();
/** A germ's jelly: its greens, and the orange of its spots. */
const JELLY_HEX = [0xbef264, 0x8fd93a, 0xbef264, 0xf5b13d] as const;

/**
 * A popped germ in the cab bursts (germPop.ts): its jelly flies out all round, arcs over and lands on the
 * street. `awayX`, `awayZ`: the way from the eye to it; what flies back toward the pilot is slower.
 */
export function germBurst(fx: EntityBatchRenderer, x: number, groundY: number, z: number, awayX: number, awayZ: number): void {
  const count = 12;
  for (let i = 0; i < count; i++) {
    const slot = takeParticleSlot(fx);
    if (!slot) return;
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const back = Math.cos(a) * awayX + Math.sin(a) * awayZ < -0.3;
    const out = (1.3 + 1.5 * Math.random()) * (back ? 0.3 : 1);
    fleckColor.setHex(JELLY_HEX[i % JELLY_HEX.length]);
    slot.active = true;
    slot.ambient = false;
    slot.still = false;
    slot.x = x + Math.cos(a) * 0.4;
    slot.y = groundY + 0.3;
    slot.z = z + Math.sin(a) * 0.4;
    slot.vx = Math.cos(a) * out;
    slot.vy = (1.9 + 1.5 * Math.random()) * (back ? 0.8 : 1);
    slot.vz = Math.sin(a) * out;
    slot.age = 0;
    slot.life = 0.6 + 0.25 * Math.random();
    slot.size = 0.35;
    slot.r = fleckColor.r;
    slot.g = fleckColor.g;
    slot.b = fleckColor.b;
    slot.named = CAB_SPARK.jelly;
  }
}

/**
 * G4.2: one biofilm-coloured fleck flung backward off the brush head while plaque is actively
 * coming off (`bite > 0.3`). Writes directly into the existing `particleInst` pool (zero extra draw
 * calls, and isolated from `spawnBurst` so mound/crumb/seal burst logs never count scrub flecks).
 */
export function scrubFleckBurst(
  fx: EntityBatchRenderer,
  probeX: number,
  groundY: number,
  probeZ: number,
  facingRad: number,
  colorHex: number,
  phaseIndex: number,
): void {
  const internal = fx as unknown as {
    particles?: SparkSlot[];
    particleCursor?: number;
    activeParticleCap?: number;
    reducedMotion?: boolean;
  };
  if (!internal.particles || internal.particleCursor === undefined || !internal.activeParticleCap) return;
  if (internal.reducedMotion) return;
  const cap = Math.max(1, internal.activeParticleCap);
  const idx = internal.particleCursor % cap;
  internal.particleCursor = (internal.particleCursor + 1) % cap;
  const slot = internal.particles[idx];
  if (!slot) return;
  const cos = Math.cos(facingRad);
  const sin = Math.sin(facingRad);
  const lateral = (((phaseIndex * 37) % 11) / 10 - 0.5) * 0.42;
  const backSpd = 1.65 + ((phaseIndex * 13) % 7) * 0.12;
  const sideSpd = lateral * 1.4;
  fleckColor.setHex(colorHex);
  slot.active = true;
  slot.ambient = false;
  slot.still = false;
  slot.x = probeX + cos * 1.12 - sin * lateral;
  slot.y = groundY + 0.14;
  slot.z = probeZ + sin * 1.12 + cos * lateral;
  slot.vx = -cos * backSpd - sin * sideSpd;
  slot.vy = 0.85 + ((phaseIndex * 7) % 5) * 0.1;
  slot.vz = -sin * backSpd + cos * sideSpd;
  slot.age = 0;
  slot.life = 0.38;
  slot.size = 0.17;
  slot.r = fleckColor.r;
  slot.g = fleckColor.g;
  slot.b = fleckColor.b;
  slot.named = CAB_SPARK.flake;
}

/** The pool's next slot. Under Reduce Motion there is none, except for what lies still (`atRest`). */
function takeParticleSlot(fx: EntityBatchRenderer, atRest = false): SparkSlot | null {
  const internal = fx as unknown as SparkPool;
  if (!internal.particles || internal.particleCursor === undefined || !internal.activeParticleCap) return null;
  if (internal.reducedMotion && !atRest) return null;
  const cap = Math.max(1, internal.activeParticleCap);
  const idx = internal.particleCursor % cap;
  internal.particleCursor = (internal.particleCursor + 1) % cap;
  return internal.particles[idx] ?? null;
}

/**
 * F5: 2 or 3 pale foam bubbles rising softly off the brush head on a good brush stroke.
 * Writes directly into the existing `particles` pool (0 extra draw calls; pool never grows).
 */
export function foamStrokeBurst(
  fx: EntityBatchRenderer,
  probeX: number,
  groundY: number,
  probeZ: number,
  facingRad: number,
  phaseIndex: number,
): void {
  const cos = Math.cos(facingRad);
  const sin = Math.sin(facingRad);
  const count = (phaseIndex & 1) === 0 ? 3 : 2;
  fleckColor.setHex(0xe0f7fa);
  for (let i = 0; i < count; i++) {
    const slot = takeParticleSlot(fx);
    if (!slot) return;
    const spread = (i - (count - 1) * 0.5) * 0.28 + (((phaseIndex + i * 5) % 5) - 2) * 0.04;
    const ahead = 1.05 + (i % 2) * 0.14;
    slot.active = true;
    slot.ambient = false;
    slot.still = false;
    slot.x = probeX + cos * ahead - sin * spread;
    slot.y = groundY + 0.18 + i * 0.04;
    slot.z = probeZ + sin * ahead + cos * spread;
    slot.vx = -sin * spread * 0.45;
    slot.vy = 0.85 + i * 0.22;
    slot.vz = cos * spread * 0.45;
    slot.age = 0;
    slot.life = 0.52 + i * 0.08;
    slot.size = 0.19;
    slot.r = fleckColor.r;
    slot.g = fleckColor.g;
    slot.b = fleckColor.b;
    slot.named = CAB_SPARK.suds;
  }
}

/** Foam lying on the street round the brush in the cab: how long a clump lasts, how often one is laid, so at most 12 lie there. */
export const FOAM_CLUMP = { lifeSec: 1.75, everySec: 0.15, max: 12 } as const;

/**
 * One clump of toothpaste foam at the edge of the brush, in front of it and to both sides in turn: what lies
 * behind the brush is under the dash, and what lies close before it is behind the brush head. The brush pushes
 * it along at first (`vx`, `vz`: the cab's own speed, units a second), so it piles up; under Reduce Motion it
 * only appears where it lies and fades.
 */
export function foamClumpBurst(fx: EntityBatchRenderer, probe: { readonly x: number; readonly z: number }, facingRad: number, vx: number, vz: number, k: number): void {
  const slot = takeParticleSlot(fx, true);
  if (!slot) return;
  const push = (fx as unknown as SparkPool).reducedMotion ? 0 : 0.92;
  const side = k % 2 === 0 ? 1 : -1;
  // From nearly straight ahead round to beside the bristles, never twice in the same place.
  const turn = side * (0.12 + 1.6 * ((k * 0.618) % 1));
  const out = (k * 0.382) % 1;
  const ahead = 1.12 + Math.cos(turn) * (0.7 + 0.25 * out);
  const aside = Math.sin(turn) * (0.5 + 0.28 * out);
  slot.active = true;
  slot.ambient = false;
  slot.still = true;
  slot.x = probe.x + Math.cos(facingRad) * ahead - Math.sin(facingRad) * aside;
  slot.z = probe.z + Math.sin(facingRad) * ahead + Math.cos(facingRad) * aside;
  slot.vx = vx * push;
  slot.vy = 0;
  slot.vz = vz * push;
  slot.age = 0;
  slot.life = FOAM_CLUMP.lifeSec;
  slot.size = 0.45;
  slot.r = FOAM_TINT;
  slot.g = FOAM_TINT * 1.03;
  slot.b = FOAM_TINT * 1.05;
  slot.named = CAB_SPARK.clump;
}

const crest = { x: 0, y: 0, z: 0, dirX: 0, dirZ: 0 };
/** Where along the lip the water is breaking now (radians from straight ahead). */
let breaking = 0;

/**
 * Water and foam thrown off the Surge wave's lip while it stands high: they travel with it, arc over and fall
 * behind it, a few from one spot and then a few from the next. `count` this frame; none under Reduce Motion.
 */
export function surgeSpray(fx: EntityBatchRenderer, wave: SurgeWave, count: number, waveSpeed: number): void {
  fleckColor.setHex(0x8fe6ea);
  for (let i = 0; i < count; i++) {
    // Where the pilot sees it: up to about 80 degrees to either side.
    if (Math.random() < 0.22) breaking = (Math.random() * 2 - 1) * 1.4;
    if (!wave.lipAt(breaking + (Math.random() - 0.5) * 0.06, crest)) return;
    const slot = takeParticleSlot(fx);
    if (!slot) return;
    const foam = Math.random() < 0.3;
    const along = waveSpeed * (0.78 + 0.3 * Math.random());
    const aside = (Math.random() * 2 - 1) * 1.1;
    slot.active = true;
    slot.ambient = false;
    slot.still = false;
    slot.x = crest.x;
    slot.y = crest.y;
    slot.z = crest.z;
    slot.vx = crest.dirX * along - crest.dirZ * aside;
    slot.vy = 0.9 + 1.9 * Math.random();
    slot.vz = crest.dirZ * along + crest.dirX * aside;
    slot.age = 0;
    slot.life = 0.42 + 0.25 * Math.random();
    slot.size = 0.3;
    slot.r = foam ? FOAM_TINT : fleckColor.r;
    slot.g = foam ? FOAM_TINT * 1.03 : fleckColor.g;
    slot.b = foam ? FOAM_TINT * 1.05 : fleckColor.b;
    slot.named = foam ? CAB_SPARK.puff : CAB_SPARK.spray;
  }
}

/**
 * F5: A clean-patch completion glint (`soft = false`) or soft remaining-patch hint glint
 * (`soft = true`) when a zone is within 5% of sealing. Writes directly into `particles` (0 extra calls).
 */
export function patchGlintBurst(
  fx: EntityBatchRenderer,
  x: number,
  groundY: number,
  z: number,
  soft = false,
): void {
  const count = soft ? 2 : 4;
  fleckColor.setHex(soft ? 0xfef08a : 0x99f6e4);
  for (let i = 0; i < count; i++) {
    const slot = takeParticleSlot(fx);
    if (!slot) return;
    const ang = (i / count) * Math.PI * 2;
    const rad = soft ? 0.14 : 0.22;
    slot.active = true;
    slot.ambient = false;
    slot.still = false;
    slot.x = x + Math.cos(ang) * rad;
    slot.y = groundY + (soft ? 0.28 : 0.22);
    slot.z = z + Math.sin(ang) * rad;
    slot.vx = Math.cos(ang) * (soft ? 0.18 : 0.65);
    slot.vy = soft ? 0.55 + i * 0.12 : 1.05 + (i % 2) * 0.25;
    slot.vz = Math.sin(ang) * (soft ? 0.18 : 0.65);
    slot.age = 0;
    slot.life = soft ? 0.72 : 0.55;
    slot.size = soft ? 0.24 : 0.26;
    slot.r = fleckColor.r;
    slot.g = fleckColor.g;
    slot.b = fleckColor.b;
    slot.named = CAB_SPARK.glint;
  }
}

/** Optional cab view hint for bursts that should land clearly in forward VR sightlines. */
export interface BurstViewHint {
  inCab(): boolean;
  heading(): number;
  /** Whether the Surge just poured is a wave of its own (surgeWave.ts), which throws its own water. */
  surgeWave?(): boolean;
  /** Whether the body of the germ popped here stays to burst (germPop.ts), and throws its own drops then. */
  germBody?(pos: { readonly x: number; readonly z: number }): boolean;
}

// Full-sized spray can flash across the cab as the particles pass the pilot's eyes.
// Match the droplets of the flanking waves. Keep the larger bursts on the table.
const CAB_SPRAY_SIZE = 0.34;

/** Subscribes the bursts to a run's bus; returns the function that unsubscribes them. */
export function wireBursts(
  bus: EventBus,
  fx: EntityBatchRenderer,
  session: WorldSession,
  viewHint?: BurstViewHint,
): () => void {
  const ground = (x: number, z: number, fallback: number) => (session.cartridge ? sampleTerrainHeight(session.cartridge, x, z) : fallback);
  type Burst = Parameters<EntityBatchRenderer['spawnBurst']>[0];
  /** Sparks from a thing on the street (a germ, a crystal, a colony, the floss's end): they fly from it. */
  const from = (spark: CabSpark, spawn: () => void, out = 1, up = 1) => {
    if (viewHint?.inCab()) named(fx, spark, spawn, out, up);
    else spawn();
  };
  /** Sparks of an event at the cab itself (a spring driven over, the dye, a sealed zone): in the cab they rise beside the road (BESIDE). */
  const round = (spark: CabSpark, params: Burst, out = 1, up = 1) => {
    if (!viewHint?.inCab()) fx.spawnBurst(params);
    else named(fx, spark, () => fx.spawnBurst(params), out, up, { ...session.probePos, heading: viewHint.heading(), ground: (x, z) => ground(x, z, session.probeY) });
  };
  const off = [
    bus.on('spring:triggered', ({ pos }) => {
      round(CAB_SPARK.bubble, { x: pos.x, y: session.probeY + 0.55, z: pos.z, count: 10, speed: 3.1, colorHex: 0x67e8f9, size: 0.36, life: 0.55 }, 0.6, 0.9);
    }),
    bus.on('mutans:popped', ({ pos }) => {
      if (viewHint?.inCab() && viewHint.germBody?.(pos)) return;
      from(CAB_SPARK.jelly, () => fx.spawnBurst({ x: pos.x, y: session.probeY + 0.5, z: pos.z, count: 6, speed: 2.2, colorHex: 0xbef264, size: 0.35, life: 0.4 }));
    }),
    bus.on('floss:sliced', ({ to, zipped }) => {
      from(CAB_SPARK.drop, () => fx.spawnBurst({ x: to.x, y: session.probeY + 0.6, z: to.z, count: zipped ? 16 : 9, speed: 4.5, colorHex: 0x67e8f9 }), 0.5, 0.8);
    }),
    bus.on('rinse:surged', ({ origin }) => {
      if (viewHint?.inCab() && viewHint.surgeWave?.()) return;
      const heading = session.probeFacingRad;
      const fwdX = Math.cos(heading);
      const fwdZ = Math.sin(heading);
      const rightX = -fwdZ;
      const rightZ = fwdX;
      from(CAB_SPARK.drop, () => fx.spawnBurst({ x: origin.x, y: session.probeY + 0.7, z: origin.z, count: 28, speed: 6.2, colorHex: 0x2dd4bf, size: viewHint?.inCab() ? CAB_SPRAY_SIZE : 1, life: 0.9 }));
      // F4: two rolling side waves flanking the probe's heading, ending in one slow calm mist burst.
      from(CAB_SPARK.drop, () => fx.spawnBurst({
        x: origin.x + fwdX * 0.8 - rightX * 1.6,
        y: session.probeY + 0.65,
        z: origin.z + fwdZ * 0.8 - rightZ * 1.6,
        count: 14,
        speed: 4.8,
        colorHex: 0x5eead4,
        size: CAB_SPRAY_SIZE,
        life: 0.95,
      }));
      from(CAB_SPARK.drop, () => fx.spawnBurst({
        x: origin.x + fwdX * 0.8 + rightX * 1.6,
        y: session.probeY + 0.65,
        z: origin.z + fwdZ * 0.8 + rightZ * 1.6,
        count: 14,
        speed: 4.8,
        colorHex: 0x5eead4,
        size: CAB_SPRAY_SIZE,
        life: 0.95,
      }));
      from(CAB_SPARK.drop, () => fx.spawnBurst({
        x: origin.x,
        y: session.probeY + 0.9,
        z: origin.z,
        count: 12,
        speed: 0.8,
        colorHex: 0x99f6e4,
        size: 0.3,
        life: 1.6,
      }));
    }),
    bus.on('disclose:pulsed', ({ origin }) => {
      round(CAB_SPARK.drop, { x: origin.x, y: session.probeY + 0.6, z: origin.z, count: 14, speed: 5.0, colorHex: 0xf472b6 }, 0.6, 0.8);
    }),
    bus.on('site:restored', ({ pos }) => {
      from(CAB_SPARK.bubble, () => fx.spawnBurst({ x: pos.x, y: 1.5, z: pos.z, count: 18, speed: 4.2, colorHex: 0x5eead4 }), 0.35, 0.6);
    }),
    bus.on('district:sealed', () => {
      const cab = viewHint?.inCab() ? viewHint : null;
      round(CAB_SPARK.star, { x: session.probePos.x, y: session.probeY + 0.8, z: session.probePos.z, count: 36, speed: 7.5, colorHex: 0x5eead4, size: cab ? CAB_SPRAY_SIZE : 1, life: 1.0 });
      if (cab) {
        // Also spawn a 24k gold celebration fountain ~2.2 m ahead at elevated eye height (outside
        // CAB_PARTICLE_FADE_M 0.4-1.3 m and clear of close ridges) directly in forward cockpit view.
        const h = cab.heading();
        const fxX = session.probePos.x + Math.cos(h) * 2.2;
        const fxZ = session.probePos.z + Math.sin(h) * 2.2;
        const fxY = ground(fxX, fxZ, session.probeY) + 1.55;
        from(CAB_SPARK.star, () => fx.spawnBurst({ x: fxX, y: fxY, z: fxZ, count: 24, speed: 6.2, colorHex: 0xfacc15, size: 0.42, life: 1.25 }));
      }
    }),
    bus.on('sucrose:shattered', ({ pos }) => {
      from(CAB_SPARK.sugar, () => fx.spawnShatter(pos.x, ground(pos.x, pos.z, 0.5), pos.z, 12), 0.5, 0.8);
    }),
    bus.on('stephan:buffered', ({ pos }) => {
      round(CAB_SPARK.drop, { x: pos.x, y: session.probeY + 0.6, z: pos.z, count: 16, speed: 3.8, colorHex: 0x38bdf8 }, 0.7, 0.8);
    }),
    bus.on('eps:deflected', ({ pos }) => {
      // The brush slides off the hard dome: chips, not a germ's jelly.
      round(CAB_SPARK.shell, { x: pos.x, y: session.probeY + 0.5, z: pos.z, count: 8, speed: 2.8, colorHex: 0xa78bfa, size: 0.35, life: 0.4 });
    }),
    bus.on('eps:cracked', ({ pos, via }) => {
      const pieces = { x: pos.x, y: ground(pos.x, pos.z, 0.6) + 0.6, z: pos.z, count: via === 'rinse' ? 24 : 18, speed: 5.2, colorHex: 0x34d399, life: 0.75 };
      // The Surge cracks a dome from the cab's own place.
      if (via === 'rinse') round(CAB_SPARK.shell, pieces, 0.6, 0.8);
      else from(CAB_SPARK.shell, () => fx.spawnBurst(pieces), 0.6, 0.8);
    }),
    bus.on('fluorapatite:infused', ({ pos }) => {
      round(CAB_SPARK.crystal, { x: pos.x, y: session.probeY + 0.65, z: pos.z, count: 20, speed: 4.4, colorHex: 0x2dd4bf, life: 0.8 }, 0.6, 0.8);
    }),
    bus.on('beacon:collected', ({ pos }) => {
      round(CAB_SPARK.star, { x: pos.x, y: 1.4, z: pos.z, count: 16, speed: 4.0, colorHex: 0xfde047 }, 0.6, 0.9);
    }),
  ];
  return () => {
    for (const o of off) o();
  };
}
