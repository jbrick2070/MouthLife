import type { GamepadSnapshot } from './GamepadInput';

export type MenuGamepadCommand = 'back' | 'confirm' | 'previous' | 'next';
export type PauseMenuGamepadCommand = Exclude<MenuGamepadCommand, 'back'> | 'resume';

const STICK_ENGAGE = 0.65;
const STICK_RELEASE = 0.30;

/** One move per excursion. A D-pad release cannot hand off an already held stick. */
export function readMenuGamepad(
  directionWasHeld: boolean,
  snap: GamepadSnapshot,
  backPressed: boolean = snap.scanPressed
): { directionHeld: boolean; command: MenuGamepadCommand | null; axis?: 'horizontal' | 'vertical' } {
  const magnitude = Math.hypot(snap.menuStickX, snap.menuStickZ);
  const stickHeld = magnitude > STICK_RELEASE;
  const stickEngaged = magnitude >= STICK_ENGAGE;
  const waitForNeutral = directionWasHeld || snap.baseline;
  const directionHeld = snap.dpadHeld || (waitForNeutral ? stickHeld : stickEngaged);

  if (!snap.connected || snap.baseline) return { directionHeld, command: null };
  if (backPressed) return { directionHeld, command: 'back' };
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
  const { directionHeld, command } = readMenuGamepad(directionWasHeld, snap, snap.scanPressed || snap.pausePressed);
  return { directionHeld, command: command === 'back' ? 'resume' : command };
}
