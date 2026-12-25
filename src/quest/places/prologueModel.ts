// H3: Pure data, beat copy, Mohs sample layout, and crystal grab/pass helper for PrologueWorld.
// Reuses COSMIC_BEATS and MOHS_SPECIMENS directly from src/ui/CosmicIntroOverlay.ts (zero duplication).

import { COSMIC_BEATS, MOHS_SPECIMENS } from '../../ui/CosmicIntroOverlay';
import { vrT } from '../i18n/vrText';
import { buttonDown, XR_BUTTON } from '../input/QuestInput';
import type { RoutedInput, RouterPrefs } from '../input/router';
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

/**
 * A page's text in the player's language. The last page's stands in no language pack as a whole: it is
 * the first sentence of the shared text and VR's own sink line, and each of those has its translation.
 */
export function prologueBody(page: number): string {
  const body = vrT(COSMIC_BEATS[page].body);
  if (page < COSMIC_BEATS.length - 1) return body;
  const first = /^[\s\S]*?(?:。|\.(?=\s|$))/.exec(body)?.[0] ?? body;
  return `${first}${first.endsWith('。') ? '' : ' '}${vrT(VR_SINK_LINE.trim())}`;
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
  /** A second point that can take the crystal: between the fingertips of a pinching hand. */
  readonly reach?: Vec3Plain | null;
}

type HandAxes = { readonly right: Vec3Plain; readonly up: Vec3Plain; readonly forward: Vec3Plain };

/** One physical hand's pose for the prologue, refilled in place every frame. */
export interface PrologueHandScratch {
  readonly pos: { x: number; y: number; z: number };
  axes: HandAxes | null;
  held: boolean;
  tracked: boolean;
  reach: Vec3Plain | null;
  readonly reachPoint: { x: number; y: number; z: number };
}

export function createPrologueHand(): PrologueHandScratch {
  return { pos: { x: 0, y: 0, z: 0 }, axes: null, held: false, tracked: false, reach: null, reachPoint: { x: 0, y: 0, z: 0 } };
}

/**
 * Fills `out` from the tracked hand or controller on the player's physical `side`; null when that side has neither.
 * The router names controllers by role (drive and tool), and in one-handed play there is one controller on either side.
 */
export function fillPrologueHand(
  side: HandSide,
  routed: RoutedInput,
  prefs: Readonly<RouterPrefs>,
  out: PrologueHandScratch,
): PrologueHandScratch | null {
  const hand = routed.hands[side];
  if (hand.tracked) {
    const p = hand.palm.position;
    out.pos.x = p.x;
    out.pos.y = p.y;
    out.pos.z = p.z;
    out.axes = hand.palm;
    out.held = hand.grabbing || hand.pinching;
    out.tracked = true;
    out.reach = null;
    // Also with the other fingers curled, which counts as a grab: the fingertips are still what reaches it.
    if (hand.pinching) {
      const a = hand.thumbTip.position;
      const b = hand.indexTip.position;
      out.reachPoint.x = (a.x + b.x) * 0.5;
      out.reachPoint.y = (a.y + b.y) * 0.5;
      out.reachPoint.z = (a.z + b.z) * 0.5;
      out.reach = out.reachPoint;
    }
    return out;
  }
  const isTool = prefs.oneHanded ? routed.soloHand === side : side === prefs.hand;
  if (prefs.oneHanded && !isTool) return null;
  const grip = isTool ? routed.grips.tool : routed.grips.drive;
  if (!grip) return null;
  const pad = isTool ? routed.tool : routed.drive;
  out.pos.x = grip.position.x;
  out.pos.y = grip.position.y;
  out.pos.z = grip.position.z;
  out.axes = grip;
  out.held = buttonDown(pad, XR_BUTTON.squeeze) || buttonDown(pad, XR_BUTTON.trigger);
  out.tracked = false;
  out.reach = null;
  return out;
}

const within = (a: Vec3Plain, b: Vec3Plain, r: number): boolean => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) <= r;

/**
 * Pure grab / turn / pass-between-hands tracker for the enamel crystal.
 * Holding squeeze/pinch within `grabRadiusM` picks it up; the other hand squeezing within range
 * smoothly takes ownership (pass between hands).
 */
export class PrologueCrystalGrab {
  holder: HandSide | null = null;
  /** The hand that does not hold the crystal is near enough to take it. */
  otherNear = false;
  private prevLeft = false;
  private prevRight = false;
  private armedLeft = true;
  private armedRight = true;

  reset(): void {
    this.holder = null;
    this.otherNear = false;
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

    const lNear = Boolean(left && (within(left.pos, crystalPos, grabRadiusM) || (left.reach && within(left.reach, crystalPos, grabRadiusM))));
    const rNear = Boolean(right && (within(right.pos, crystalPos, grabRadiusM) || (right.reach && within(right.reach, crystalPos, grabRadiusM))));

    if (this.holder === 'left' && !lHeld) this.holder = null;
    if (this.holder === 'right' && !rHeld) this.holder = null;

    if (rRise && rNear) this.holder = 'right';
    else if (lRise && lNear) this.holder = 'left';
    else if (this.holder === null) {
      if (this.armedLeft && lHeld && lNear) this.holder = 'left';
      else if (this.armedRight && rHeld && rNear) this.holder = 'right';
    }
    this.otherNear = this.holder === 'left' ? rNear : this.holder === 'right' && lNear;
    return this.holder;
  }
}
