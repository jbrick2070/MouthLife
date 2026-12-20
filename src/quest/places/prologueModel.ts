// H3: Pure data, beat copy, Mohs sample layout, and crystal grab/pass helper for PrologueWorld.
// Reuses COSMIC_BEATS and MOHS_SPECIMENS directly from src/ui/CosmicIntroOverlay.ts (zero duplication).

import { COSMIC_BEATS, MOHS_SPECIMENS } from '../../ui/CosmicIntroOverlay';
import { TUNING } from '../tuning';

export interface PrologueBeat {
  readonly tag: string;
  readonly title: string;
  readonly body: string;
}

export interface PrologueSample {
  readonly index: number;
  readonly hardness: string;
  readonly name: string;
  readonly shortName: string;
  readonly formula: string;
  readonly note: string;
  readonly isEnamel: boolean;
}

export interface Vec3Plain {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const SHARED_SINK_MARKER = ' Then time your real';
const VR_SINK_LINE = ' Then take the same care at the sink.';

/**
 * Returns the 4 prologue beats with the final beat swapped to VR's sink line.
 * Fails loudly if the shared sentence changes so parity stays exact.
 */
export function prologueBeats(): PrologueBeat[] {
  const out: PrologueBeat[] = COSMIC_BEATS.map((b) => ({ tag: b.tag, title: b.title, body: b.body }));
  if (out.length === 0) throw new Error('prologue: COSMIC_BEATS is empty');
  const last = out[out.length - 1];
  const cut = last.body.indexOf(SHARED_SINK_MARKER);
  if (cut < 0) {
    throw new Error(`prologue: expected shared marker "${SHARED_SINK_MARKER}" in last beat body, got: ${last.body}`);
  }
  out[out.length - 1] = {
    ...last,
    body: last.body.slice(0, cut) + VR_SINK_LINE,
  };
  return out;
}

/** The 5 Mohs hardness samples in order (gold, iron, enamel, quartz, diamond). */
export const PROLOGUE_SAMPLES: readonly PrologueSample[] = MOHS_SPECIMENS.map((m, index) => ({
  index,
  hardness: m.hardness,
  name: m.name,
  shortName: m.shortName,
  formula: m.formula,
  note: m.note,
  isEnamel: Boolean(m.isEnamel),
}));

/** Evenly spaced local positions along X for the hardness sample row. */
export function samplePositions(count: number = PROLOGUE_SAMPLES.length, spanM: number = TUNING.prologueSampleSpanM.value): Vec3Plain[] {
  const n = Math.max(1, Math.floor(count));
  if (n === 1) return [{ x: 0, y: 0, z: 0 }];
  const out: Vec3Plain[] = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1) - 0.5;
    out.push({ x: u * spanM, y: 0, z: 0 });
  }
  return out;
}

/** Clamps beat navigation to `[0, total - 1]`. */
export function nextBeat(current: number, dir: -1 | 0 | 1, total: number = COSMIC_BEATS.length): number {
  const max = Math.max(0, total - 1);
  return Math.max(0, Math.min(max, Math.round(current) + dir));
}

export type HandSide = 'left' | 'right';

export interface GrabInputHand {
  readonly pos: Vec3Plain;
  readonly held: boolean;
}

/**
 * Pure grab / turn / pass-between-hands tracker for the enamel crystal.
 * Holding squeeze/pinch within `grabRadiusM` picks it up; the other hand squeezing within range
 * smoothly takes ownership (pass between hands).
 */
export class PrologueCrystalGrab {
  holder: HandSide | null = null;
  private prevLeft = false;
  private prevRight = false;
  private armedLeft = true;
  private armedRight = true;

  reset(): void {
    this.holder = null;
    this.prevLeft = true;
    this.prevRight = true;
    this.armedLeft = false;
    this.armedRight = false;
  }

  step(
    crystalPos: Vec3Plain,
    left: GrabInputHand | null,
    right: GrabInputHand | null,
    grabRadiusM: number = TUNING.prologueGrabRadiusM.value,
  ): HandSide | null {
    const lHeld = Boolean(left?.held);
    const rHeld = Boolean(right?.held);
    if (!lHeld) this.armedLeft = true;
    if (!rHeld) this.armedRight = true;
    const lRise = this.armedLeft && lHeld && !this.prevLeft;
    const rRise = this.armedRight && rHeld && !this.prevRight;
    this.prevLeft = lHeld;
    this.prevRight = rHeld;

    const lNear = left ? Math.hypot(left.pos.x - crystalPos.x, left.pos.y - crystalPos.y, left.pos.z - crystalPos.z) <= grabRadiusM : false;
    const rNear = right ? Math.hypot(right.pos.x - crystalPos.x, right.pos.y - crystalPos.y, right.pos.z - crystalPos.z) <= grabRadiusM : false;

    if (this.holder === 'left' && !lHeld) this.holder = null;
    if (this.holder === 'right' && !rHeld) this.holder = null;

    if (rRise && rNear) this.holder = 'right';
    else if (lRise && lNear) this.holder = 'left';
    else if (this.holder === null) {
      if (this.armedLeft && lHeld && lNear) this.holder = 'left';
      else if (this.armedRight && rHeld && rNear) this.holder = 'right';
    }
    return this.holder;
  }
}
