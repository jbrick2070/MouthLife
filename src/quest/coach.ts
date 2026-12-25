// H4: A first city that teaches in VR.
// Reuses the flat game's coach state machine (src/config/firstCityCoach.ts) verbatim with VR-only
// lines per input kind (controllers, hands, gaze), its own Quest storage key (`coach_done_v1` under
// QUEST_KEY_PREFIX via prefixedStorage), a skippable Pause option, and a translucent ghost glove
// (~0.12 m long, 2.5 s loop, still under Reduce Motion) that demonstrates sweep, scan, surge and floss.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  COACH_DONE_HINT_KEY,
  coachAdvance,
  coachApplies,
  coachCurrentStep,
  coachFinished,
  newCoachState,
  type CoachContext,
  type CoachEvent,
  type CoachState,
  type CoachStepId,
} from '../config/firstCityCoach';
import type { StorageLike } from '../engine/persistence/SaveSystem';
import { addFingers, GLOVE_DROP_M, GLOVE_SCALE_M, type GlovePose } from './cockpit/gloveFingers';
import { buildPropGeometry } from './cockpit/vrCabModels';
import type { ControlNames } from './input/controlLabels';
import { vrT } from './i18n/vrText';
import { prefixedStorage } from './save';
import type { PropMesh } from './stage/propAssets';
import { TUNING } from './tuning';

export type CoachInputKind = 'controllers' | 'hands' | 'gaze';

/** Stored via `prefixedStorage` as `${QUEST_KEY_PREFIX}coach_done_v1`. */
export const COACH_SUBKEY = 'coach_done_v1';

/** Ghost glove length (m) and loop period (s) from the VR plan. */
export const GHOST_GLOVE_LEN_M = 0.12;
export const GHOST_GLOVE_LOOP_SEC = 2.5;

const EMPTY_HINTS: ReadonlySet<string> = new Set();
const DONE_HINTS: ReadonlySet<string> = new Set([COACH_DONE_HINT_KEY]);

/** VR-specific coach lines per input kind and step (English keys for `vrT`). */
export const COACH_VR_LINES: Readonly<Record<CoachInputKind, Readonly<Record<CoachStepId, string>>>> = {
  controllers: {
    sweep: 'Push the stick and pull the lever to scrub a tooth',
    helper: 'Scrub a glowing ring to bring a helper back',
    scan: 'Press {0} for Scan to see plaque you missed',
    surge: 'Surge is full. Press {0} for a big wave!',
    seal: 'Clean the whole zone to seal it gold',
    floss: 'Press {0} to Floss Zip through the gap',
  },
  hands: {
    sweep: 'Grab the stick and pull the lever to scrub a tooth',
    helper: 'Scrub a glowing ring to bring a helper back',
    scan: 'Tap the Scan button on the dash to see missed plaque',
    surge: 'Surge is full. Pinch the Surge button for a big wave!',
    seal: 'Clean the whole zone to seal it gold',
    floss: 'Quick pinch to Floss Zip through the gap',
  },
  gaze: {
    sweep: 'Pinch and move your hand to steer and scrub',
    helper: 'Scrub a glowing ring to bring a helper back',
    scan: 'Look at Scan and pinch to reveal plaque',
    surge: 'Surge is full. Look at Surge and pinch!',
    seal: 'Clean the whole zone to seal it gold',
    floss: 'Quick pinch to Floss Zip through the gap',
  },
};

const GHOST_STEPS: ReadonlySet<CoachStepId> = new Set(['sweep', 'scan', 'surge', 'floss']);

export interface CoachGhostPose {
  readonly visible: boolean;
  readonly step: CoachStepId | null;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rotX: number;
  readonly rotY: number;
  readonly rotZ: number;
  readonly scale: number;
  /** Drawn as a left hand (negative x scale). */
  readonly mirrored: boolean;
}

/** Reads whether the first-city VR coach has already finished or been skipped on this headset. */
export function loadCoachDone(base: StorageLike | null): boolean {
  if (!base) return false;
  try {
    return prefixedStorage(base).getItem(COACH_SUBKEY) === '1';
  } catch {
    return false;
  }
}

/** Records whether the first-city VR coach is done (never throws if storage is blocked). */
export function saveCoachDone(done: boolean, base: StorageLike | null): void {
  if (!base) return;
  try {
    const store = prefixedStorage(base);
    if (done) store.setItem(COACH_SUBKEY, '1');
    else store.removeItem?.(COACH_SUBKEY);
  } catch {
    // Storage blocked or full: keep running cleanly in memory.
  }
}

/** True when the VR coach should run for this mount (world_1, ARCADE, not yet won, not done/skipped). */
export function vrCoachApplies(
  worldId: string,
  mode: 'ARCADE' | 'PULP_RESCUE',
  cityCompleted: boolean,
  done: boolean,
): boolean {
  return coachApplies(worldId, mode, cityCompleted, done ? DONE_HINTS : EMPTY_HINTS);
}

/** Maps a city EventBus event + payload into a `CoachEvent`, or null if unrelated. */
export function coachEventFor(busEvent: string, payload?: unknown): CoachEvent | null {
  switch (busEvent) {
    case 'actuator:scrub': {
      const newlyCleaned =
        payload && typeof payload === 'object' && 'newlyCleaned' in payload
          ? Number((payload as { newlyCleaned?: unknown }).newlyCleaned)
          : 0;
      return Number.isFinite(newlyCleaned) && newlyCleaned > 0 ? { type: 'scrub', newlyCleaned } : null;
    }
    case 'site:restored':
      return { type: 'helperRestored' };
    case 'disclose:pulsed':
      return { type: 'scanPulsed' };
    case 'rinse:surged':
      return { type: 'surgeFired' };
    case 'district:sealed':
      return { type: 'zoneSealed' };
    case 'floss:sliced':
      return { type: 'zipped' };
    default:
      return null;
  }
}

/**
 * Fills `out` with the cab-local ghost glove pose for `step` at `timeSec` (2.5 s loop; still under Reduce Motion).
 * Left-handed, the glove is a mirrored (left) hand, and the stick and lever cues cross over; the dash does not.
 */
export function computeCoachGhostPose(
  step: CoachStepId | null,
  timeSec: number,
  reducedMotion: boolean,
  out: { x: number; y: number; z: number; rotX: number; rotY: number; rotZ: number; scale: number; mirrored: boolean; visible: boolean; step: CoachStepId | null },
  leftHanded = false,
): CoachGhostPose {
  if (!step || !GHOST_STEPS.has(step)) {
    out.visible = false;
    out.step = null;
    return out;
  }
  const phase = reducedMotion ? 0.25 : ((timeSec % GHOST_GLOVE_LOOP_SEC) + GHOST_GLOVE_LOOP_SEC) % GHOST_GLOVE_LOOP_SEC / GHOST_GLOVE_LOOP_SEC;
  const wave = reducedMotion ? 0 : Math.sin(phase * Math.PI * 2);
  const pulse = reducedMotion ? 0.5 : 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
  out.visible = true;
  out.step = step;
  out.scale = 1;
  out.rotX = 0.25;
  out.rotY = 0;
  out.rotZ = 0;
  switch (step) {
    case 'sweep':
      // Hover near the scrub lever (right side of the shelf) pulling smoothly back and forth.
      out.x = TUNING.coachGhostSweepX.value;
      out.y = TUNING.coachGhostSweepY.value + 0.02 * Math.abs(wave);
      out.z = TUNING.coachGhostSweepZ.value + 0.045 * wave;
      // Turned in and wrist low, so the seat sees fingers and thumb and not the end of the cuff.
      out.rotX = 0.25 + 0.3 * wave;
      out.rotY = 0.8;
      break;
    case 'scan':
      // Tap gently toward the dash Scan area (left-centre).
      out.x = -0.14;
      out.y = -0.27;
      out.z = TUNING.coachGhostDashZ.value + 0.04 * (1 - pulse);
      out.rotX = 0.35;
      out.rotY = 0.6;
      break;
    case 'surge':
      // Press forward toward the right-side Surge action.
      out.x = 0.16;
      out.y = -0.27;
      out.z = TUNING.coachGhostDashZ.value + 0.04 * (1 - pulse);
      out.rotX = 0.35;
      out.scale = 1 + 0.08 * pulse;
      break;
    case 'floss':
      // Quick upward-and-forward pinch cue beside the centre reticle / gap prompt.
      out.x = 0.18;
      out.y = -0.24 + 0.03 * wave;
      out.z = -0.49 - 0.03 * pulse;
      out.rotX = 0.15;
      out.rotY = 0.7;
      out.rotZ = -0.25;
      break;
  }
  out.mirrored = leftHanded;
  if (leftHanded) {
    out.rotY = -out.rotY;
    out.rotZ = -out.rotZ;
    if (step === 'sweep' || step === 'floss') out.x = -out.x;
  }
  return out;
}

function coachSlot(step: CoachStepId, kind: CoachInputKind, names?: ControlNames): string | null {
  if (kind !== 'controllers' || !names) return null;
  if (step === 'scan') return names.scan;
  if (step === 'surge') return names.surge;
  if (step === 'floss') return names.floss;
  return null;
}

/** Formats a raw coach line with the player's current physical control labels. */
export function formatCoachLine(step: CoachStepId, kind: CoachInputKind, names?: ControlNames): string {
  const tpl = COACH_VR_LINES[kind][step];
  const slot = coachSlot(step, kind, names);
  return slot !== null ? tpl.replace('{0}', slot) : tpl;
}

/** Translates a coach line while keeping `{0}` button slots intact for non-English locales. */
export function translateCoachLine(
  step: CoachStepId,
  kind: CoachInputKind,
  names?: ControlNames,
  t: (english: string, ...args: (string | number)[]) => string = vrT,
): string {
  const tpl = COACH_VR_LINES[kind][step];
  const slot = coachSlot(step, kind, names);
  return slot !== null ? t(tpl, slot) : t(tpl);
}

/** Owns the active first-city VR coach state, persistence, and zero-alloc ghost pose scratch. */
export class VrCoach {
  private active = false;
  private done = false;
  private state: CoachState = newCoachState();
  private readonly ghostScratch: { x: number; y: number; z: number; rotX: number; rotY: number; rotZ: number; scale: number; mirrored: boolean; visible: boolean; step: CoachStepId | null } = {
    x: 0,
    y: 0,
    z: 0,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
    scale: 1,
    mirrored: false,
    visible: false,
    step: null,
  };

  constructor(
    private readonly storage: StorageLike | null = null,
    private readonly canPersist: () => boolean = () => true,
  ) {
    this.done = loadCoachDone(storage);
  }

  get isActive(): boolean {
    return this.active && !this.done;
  }

  get isDone(): boolean {
    return this.done;
  }

  get snapshot(): CoachState {
    return this.state;
  }

  /** Re-reads storage (e.g., after Erase Save) and resets in-memory progress. */
  reset(): void {
    this.done = loadCoachDone(this.storage);
    this.active = false;
    this.state = newCoachState();
  }

  /** Arms or disarms the coach for a freshly mounted city run. */
  mount(applies: boolean): void {
    this.state = newCoachState();
    this.active = applies && !this.done;
  }

  /** Advances the coach from one gameplay event; persists completion once both seal and floss are done. */
  see(event: CoachEvent): void {
    if (!this.isActive) return;
    this.state = coachAdvance(this.state, event);
    if (coachFinished(this.state)) this.markDone();
  }

  /** Ends the coach immediately (e.g. player tapped "Skip tips" on the Pause card). */
  skip(): void {
    if (this.done && !this.active) return;
    this.markDone();
  }

  /** Ends the coach on `mission:complete`. */
  finish(): void {
    if (!this.active) return;
    this.markDone();
  }

  /** Returns the single step to display right now, or null if inactive or finished. */
  current(ctx: CoachContext): CoachStepId | null {
    if (!this.isActive) return null;
    return coachCurrentStep(this.state, ctx);
  }

  /** Returns the ghost glove pose for `step` (static when `timeSec` is omitted / `reducedMotion` is true). */
  ghost(step: CoachStepId | null, timeSec = 0, reducedMotion = false, leftHanded = false): CoachGhostPose | null {
    if (!this.isActive || !step || !GHOST_STEPS.has(step)) {
      this.ghostScratch.visible = false;
      this.ghostScratch.step = null;
      return null;
    }
    return computeCoachGhostPose(step, timeSec, reducedMotion, this.ghostScratch, leftHanded);
  }

  private markDone(): void {
    this.active = false;
    this.done = true;
    if (this.canPersist()) saveCoachDone(true, this.storage);
  }
}

/** The real glove at ghost size, centred. The model is a right hand, palm down, fingers toward -z. */
function ghostGloveFromModel(glove: PropMesh): THREE.BufferGeometry {
  const k = GHOST_GLOVE_LEN_M / (glove.max[2] - glove.min[2]);
  const offsetY = (-k * (glove.min[1] + glove.max[1])) / 2;
  const offsetZ = (-k * (glove.min[2] + glove.max[2])) / 2;
  const ghost = buildPropGeometry(glove, {
    scaleX: k,
    scaleY: k,
    scaleZ: k,
    offsetY,
    offsetZ,
  });
  // The pilot glove's own metres, scaled and moved to this one's.
  const scale = k / GLOVE_SCALE_M;
  addFingers(ghost, false, { scale, y: scale * GLOVE_DROP_M + offsetY, z: offsetZ });
  return ghost;
}

/** What the teaching glove's fingers do: round the lever, one finger out to the dash, or together for the pinch. */
export function ghostFingers(step: CoachStepId | null): GlovePose {
  if (step === 'sweep') return 'grip';
  return step === 'floss' ? 'hold' : 'point';
}

/** A hand-sized shape made of boxes, for when the glove model did not load. */
function ghostGloveFromBoxes(): THREE.BufferGeometry {
  const parts = [
    // Palm (~0.06 m wide x 0.025 m thick x 0.065 m long)
    new THREE.BoxGeometry(0.056, 0.024, 0.062).translate(0, 0, 0),
    // Cuff (+z wrist)
    new THREE.CylinderGeometry(0.024, 0.028, 0.03, 10).rotateX(Math.PI / 2).translate(0, -0.002, 0.044),
    // Curled fingers (-z forward tip; total length ~0.12 m)
    new THREE.BoxGeometry(0.05, 0.02, 0.044).translate(0, 0.003, -0.045),
    // Thumb
    new THREE.BoxGeometry(0.018, 0.018, 0.038).rotateY(0.55).translate(-0.034, -0.003, -0.016),
  ];
  const ready = parts.map((g) => {
    const nonIdx = g.index ? g.toNonIndexed() : g;
    if (nonIdx !== g) g.dispose();
    for (const a of Object.keys(nonIdx.attributes)) {
      if (a !== 'position' && a !== 'normal' && a !== 'uv') nonIdx.deleteAttribute(a);
    }
    nonIdx.clearGroups();
    // White, so the material's colour is the glove's colour, as on the model.
    const col = new Float32Array(nonIdx.getAttribute('position').count * 3).fill(1);
    nonIdx.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return nonIdx;
  });
  const merged = mergeGeometries(ready, false);
  for (const g of ready) g.dispose();
  if (!merged) throw new Error('ghost glove: geometry merge failed');
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Builds the ~0.12 m see-through ghost glove on a material with D4's glove program (0 new programs):
 * the real glove model when it loaded, so its picture lies where it was painted, else plain boxes.
 */
export function buildGhostGlove(material: THREE.Material, glove: PropMesh | null = null, renderOrder = -8): THREE.Mesh {
  const mesh = new THREE.Mesh(glove ? ghostGloveFromModel(glove) : ghostGloveFromBoxes(), material);
  mesh.name = 'quest-coach-ghost-glove';
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  return mesh;
}
