import { nextPadHeld } from './controls/controlResolver';

/**
 * Game controller support (Xbox / PlayStation / Switch-style "standard" layout).
 *
 * In play the buttons go through the controls table (`buttons`, the standard indices 0–15 as a
 * mask, with the trigger hysteresis); today's defaults:
 *   Left stick or D-pad .... steer HYDRA-1
 *   Right stick ............ aim the floss
 *   A or right trigger ..... scrub (hold)
 *   X or right bumper ...... floss
 *   Y or left bumper ....... Fluoride Surge
 *   B ...................... dye scan
 *   Start .................. pause
 * Menus read fixed controls from the snapshot: A confirms, B goes back, the D-pad and stick move.
 */

export interface GamepadButtonLike {
  pressed: boolean;
  value: number;
}

export interface GamepadLike {
  index?: number;
  id?: string;
  mapping?: string;
  axes: readonly number[];
  buttons: readonly GamepadButtonLike[];
  connected?: boolean;
  vibrationActuator?: {
    // Typed loosely so both the browser's Gamepad type and test doubles fit.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    playEffect?: (type: any, params?: any) => Promise<unknown>;
    reset?: () => Promise<unknown>;
  } | null;
}

export interface GamepadSnapshot {
  connected: boolean;
  /** The first sample after selecting a controller or returning to the foreground. */
  baseline: boolean;
  moveX: number;
  moveZ: number;
  stickX: number;
  stickZ: number;
  dpadX: number;
  dpadZ: number;
  /** Opposing directions can cancel the vector without releasing the D-pad. */
  dpadHeld: boolean;
  /** Only a single D-pad button can move menu focus. */
  dpadCardinal: boolean;
  menuStickX: number;
  menuStickZ: number;
  /** Right-stick aim, zero when the stick is at rest. */
  aimX: number;
  aimZ: number;
  /**
   * The standard buttons 0–15 held, as a mask (bit i is `buttons[i]`): LT and RT through the
   * hysteresis, every other button at 0.5 or more. Play reads this through the controls table.
   */
  buttons: number;
  scrubHeld: boolean;
  /** B (the menus' back) is held; the first-Dive guide keeps it reserved until it is released. */
  backHeld: boolean;
  /** True only on the frame the button goes down. */
  confirmPressed: boolean;
  flossPressed: boolean;
  rinsePressed: boolean;
  /** B went down: the menus' back. */
  backPressed: boolean;
  pausePressed: boolean;
  /** The bumpers (standard 4 and 5), on the frame they go down: the Controls screen's input switch (K9). */
  lbPressed: boolean;
  rbPressed: boolean;
  /** Any button or stick in use this frame (unlocks audio, hides touch hints). */
  anyInput: boolean;
}

export const GAMEPAD_IDLE: Readonly<GamepadSnapshot> = Object.freeze({
  connected: false,
  baseline: false,
  moveX: 0,
  moveZ: 0,
  stickX: 0,
  stickZ: 0,
  dpadX: 0,
  dpadZ: 0,
  dpadHeld: false,
  dpadCardinal: false,
  menuStickX: 0,
  menuStickZ: 0,
  aimX: 0,
  aimZ: 0,
  buttons: 0,
  scrubHeld: false,
  backHeld: false,
  confirmPressed: false,
  flossPressed: false,
  rinsePressed: false,
  backPressed: false,
  pausePressed: false,
  lbPressed: false,
  rbPressed: false,
  anyInput: false,
});

const STICK_DEADZONE = 0.18;
const AIM_DEADZONE = 0.3;
const STANDARD_TRIGGERS: ReadonlySet<number> = new Set([6, 7]);

/** Radial deadzone: ignores stick drift near the centre and rescales the rest to 0..1. */
export function applyStickDeadzone(x: number, y: number, deadzone = STICK_DEADZONE): { x: number; y: number } {
  const mag = Math.hypot(x, y);
  if (!Number.isFinite(mag) || mag <= deadzone) return { x: 0, y: 0 };
  const scaled = Math.min(1, (mag - deadzone) / (1 - deadzone));
  return { x: (x / mag) * scaled, y: (y / mag) * scaled };
}

/**
 * Move and aim after their dead zones (Swap sticks, DESIGN §2.13): the left stick moves and the right
 * aims, or the other way round when swapped; each stick takes the dead zone of its job. Axes are the
 * standard mapping's (x right, y down), so y is already the game's z. Twin of
 * `PadSampler.gameplaySticks` (tests/fixtures/controlBindings.json, swapSticks).
 */
export function gameplaySticks(axes: readonly number[], swap: boolean): { move: { x: number; y: number }; aim: { x: number; y: number } } {
  const left = { x: axes[0] ?? 0, y: axes[1] ?? 0 };
  const right = { x: axes[2] ?? 0, y: axes[3] ?? 0 };
  const [move, aim] = swap ? [right, left] : [left, right];
  return { move: applyStickDeadzone(move.x, move.y), aim: applyStickDeadzone(aim.x, aim.y, AIM_DEADZONE) };
}

function down(pad: GamepadLike, index: number, threshold = 0.5): boolean {
  const b = pad.buttons[index];
  return !!b && (b.pressed || b.value > threshold);
}

/**
 * The value each standard button is read at: a trigger's own value (a trigger that only says
 * "pressed" reads as fully pressed), and 1 for any other button that says it is pressed.
 */
function buttonValues(pad: GamepadLike): number[] {
  const values = new Array<number>(16).fill(0);
  for (let i = 0; i < 16; i++) {
    const b = pad.buttons[i];
    if (!b) continue;
    const value = Number.isFinite(b.value) ? b.value : 0;
    values[i] = STANDARD_TRIGGERS.has(i) ? (b.pressed && value === 0 ? 1 : value) : b.pressed ? 1 : value;
  }
  return values;
}

export function capGamepadMovement(moveX: number, moveZ: number): { moveX: number; moveZ: number } {
  const magnitude = Math.hypot(moveX, moveZ);
  if (magnitude > 1) return { moveX: moveX / magnitude, moveZ: moveZ / magnitude };
  return { moveX, moveZ };
}

export class GamepadInput {
  private prevConfirm = false;
  private prevFloss = false;
  private prevRinse = false;
  private prevBack = false;
  /** The button mask of the last sample (the trigger hysteresis needs it). */
  private prevButtons = 0;
  private prevPause = false;
  private prevLb = false;
  private prevRb = false;
  private owner: { index: number; id: string | undefined; mapping: string | undefined } | null = null;
  private vibrationActuator: GamepadLike['vibrationActuator'] = null;
  private needsBaseline = true;
  /** Swap sticks: the right stick moves and the left aims (menus keep the left stick). */
  private swapSticks = false;

  /** The stored Swap sticks choice (InputManager sets it whenever the controls settings change). */
  setSwapSticks(swap: boolean): void {
    this.swapSticks = swap;
  }

  /** Prefer standard mappings and keep the selected controller within that tier. */
  poll(pads: ReadonlyArray<GamepadLike | null | undefined>): GamepadSnapshot {
    let pad: GamepadLike | null = null;
    let padIndex = 0;
    let padIsStandard = false;
    let padIsOwner = false;
    for (let slot = 0; slot < pads.length; slot++) {
      const candidate = pads[slot];
      if (!candidate || candidate.connected === false || candidate.buttons.length === 0) continue;
      const index = candidate.index ?? slot;
      const isStandard = candidate.mapping === 'standard';
      const isOwner = this.owner?.index === index && this.owner.id === candidate.id;
      if (pad) {
        if (padIsStandard && !isStandard) continue;
        if (padIsStandard === isStandard && (padIsOwner || !isOwner)) continue;
      }
      pad = candidate;
      padIndex = index;
      padIsStandard = isStandard;
      padIsOwner = isOwner;
      if (isStandard && isOwner) break;
    }
    if (!pad) {
      this.owner = null;
      this.vibrationActuator = null;
      this.prevButtons = 0;
      return GAMEPAD_IDLE;
    }
    const acquired = this.owner?.index !== padIndex || this.owner.id !== pad.id;
    if (acquired) this.owner = { index: padIndex, id: pad.id, mapping: pad.mapping };
    const baseline = acquired || this.needsBaseline;
    this.needsBaseline = false;
    this.vibrationActuator = pad.vibrationActuator;

    const rawX = pad.axes[0] ?? 0;
    const rawZ = pad.axes[1] ?? 0;
    const sticks = gameplaySticks(pad.axes, this.swapSticks);
    const stick = sticks.move;
    const menuStick = capGamepadMovement(
      Number.isFinite(rawX) ? rawX : 0,
      Number.isFinite(rawZ) ? rawZ : 0
    );
    const leftPressed = down(pad, 14);
    const rightPressed = down(pad, 15);
    const upPressed = down(pad, 12);
    const downPressed = down(pad, 13);
    const dpadX = Number(rightPressed) - Number(leftPressed);
    const dpadZ = Number(downPressed) - Number(upPressed);
    const { moveX, moveZ } = capGamepadMovement(stick.x + dpadX, stick.y + dpadZ);

    const aim = sticks.aim;

    const buttons = nextPadHeld(acquired ? 0 : this.prevButtons, buttonValues(pad));
    this.prevButtons = buttons;
    const confirm = down(pad, 0);
    const scrubHeld = confirm || (buttons & (1 << 7)) !== 0;
    const floss = down(pad, 2) || down(pad, 5);
    const rinse = down(pad, 3) || down(pad, 4);
    const back = down(pad, 1);
    const pause = down(pad, 9);
    const lb = down(pad, 4);
    const rb = down(pad, 5);

    const snap: GamepadSnapshot = {
      connected: true,
      baseline,
      moveX,
      moveZ,
      stickX: stick.x,
      stickZ: stick.y,
      dpadX,
      dpadZ,
      dpadHeld: leftPressed || rightPressed || upPressed || downPressed,
      dpadCardinal: Number(leftPressed) + Number(rightPressed) + Number(upPressed) + Number(downPressed) === 1,
      menuStickX: menuStick.moveX,
      menuStickZ: menuStick.moveZ,
      aimX: aim.x,
      aimZ: aim.y,
      buttons,
      scrubHeld,
      backHeld: back,
      confirmPressed: !baseline && confirm && !this.prevConfirm,
      flossPressed: !baseline && floss && !this.prevFloss,
      rinsePressed: !baseline && rinse && !this.prevRinse,
      backPressed: !baseline && back && !this.prevBack,
      pausePressed: !baseline && pause && !this.prevPause,
      lbPressed: !baseline && lb && !this.prevLb,
      rbPressed: !baseline && rb && !this.prevRb,
      anyInput: moveX !== 0 || moveZ !== 0 || aim.x !== 0 || aim.y !== 0 || scrubHeld || floss || rinse || back || pause,
    };
    this.prevConfirm = confirm;
    this.prevFloss = floss;
    this.prevRinse = rinse;
    this.prevBack = back;
    this.prevPause = pause;
    this.prevLb = lb;
    this.prevRb = rb;
    return snap;
  }

  /** The controller in use: its `Gamepad.id` and mapping (the Controls screen's status line and glyphs). */
  ownerInfo(): { id: string; mapping: string } | null {
    return this.owner ? { id: this.owner.id ?? '', mapping: this.owner.mapping ?? '' } : null;
  }

  /** Invalidate the owner even if its index and id are reused before the next poll. */
  disconnect(index: number, id: string): boolean {
    if (this.owner?.index !== index || this.owner.id !== id) return false;
    this.owner = null;
    this.vibrationActuator = null;
    return true;
  }

  requireBaseline(): void {
    this.needsBaseline = true;
  }

  /** Stop feedback and require a fresh sample while retaining the selected controller. */
  suspend(): void {
    this.requireBaseline();
    const actuator = this.vibrationActuator;
    this.vibrationActuator = null;
    try {
      void actuator?.reset?.().catch(() => {});
    } catch {
      // An actuator may refuse reset after the page loses focus or visibility.
    }
  }

  /** Short rumble on the active controller. Silently does nothing where rumble is unsupported. */
  rumble(strength01: number, durationMs: number): void {
    const actuator = this.vibrationActuator;
    if (!actuator?.playEffect) return;
    const k = Math.max(0, Math.min(1, strength01));
    try {
      void actuator
        .playEffect('dual-rumble', {
          startDelay: 0,
          duration: Math.max(10, Math.min(400, durationMs)),
          weakMagnitude: k,
          strongMagnitude: k * 0.7,
        })
        ?.catch(() => {});
    } catch {
      // Some browsers throw instead of rejecting.
    }
  }
}
