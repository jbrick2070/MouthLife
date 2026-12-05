import type { GamepadSnapshot } from './GamepadInput';

/** `prevSection` and `nextSection` (LB, RB) come only from menus that ask for them (K9). */
export type MenuGamepadCommand = 'back' | 'confirm' | 'previous' | 'next' | 'prevSection' | 'nextSection';
export type PauseMenuGamepadCommand = 'confirm' | 'previous' | 'next' | 'resume';

const STICK_ENGAGE = 0.65;
const STICK_RELEASE = 0.30;

/**
 * One move per excursion. A D-pad release cannot hand off an already held stick. With `sections`,
 * a bumper switches section (LB back, RB on; both at once do nothing); Back still wins.
 */
export function readMenuGamepad(
  directionWasHeld: boolean,
  snap: GamepadSnapshot,
  backPressed: boolean = snap.backPressed,
  sections = false
): { directionHeld: boolean; command: MenuGamepadCommand | null; axis?: 'horizontal' | 'vertical' } {
  const magnitude = Math.hypot(snap.menuStickX, snap.menuStickZ);
  const stickHeld = magnitude > STICK_RELEASE;
  const stickEngaged = magnitude >= STICK_ENGAGE;
  const waitForNeutral = directionWasHeld || snap.baseline;
  const directionHeld = snap.dpadHeld || (waitForNeutral ? stickHeld : stickEngaged);

  if (!snap.connected || snap.baseline) return { directionHeld, command: null };
  if (backPressed) return { directionHeld, command: 'back' };
  if (sections && snap.lbPressed !== snap.rbPressed) return { directionHeld, command: snap.lbPressed ? 'prevSection' : 'nextSection' };
  if (sections && snap.lbPressed) return { directionHeld, command: null };
  if (!directionHeld) return { directionHeld, command: snap.confirmPressed ? 'confirm' : null };
  if (waitForNeutral || (snap.dpadHeld && !snap.dpadCardinal)) return { directionHeld, command: null };

  const horizontal = snap.dpadHeld ? snap.dpadX !== 0 : Math.abs(snap.menuStickX) >= Math.abs(snap.menuStickZ);
  const x = snap.dpadHeld ? snap.dpadX : snap.menuStickX;
  const z = snap.dpadHeld ? snap.dpadZ : snap.menuStickZ;
  return { directionHeld, command: (horizontal ? x : z) < 0 ? 'previous' : 'next', axis: horizontal ? 'horizontal' : 'vertical' };
}

export function readPauseMenuGamepad(
  directionWasHeld: boolean,
  snap: GamepadSnapshot
): { directionHeld: boolean; command: PauseMenuGamepadCommand | null } {
  const { directionHeld, command } = readMenuGamepad(directionWasHeld, snap, snap.backPressed || snap.pausePressed);
  return { directionHeld, command: command === 'back' ? 'resume' : (command as PauseMenuGamepadCommand | null) };
}
