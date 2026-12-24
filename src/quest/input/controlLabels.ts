// Pure controller button/stick label resolver for Quest VR (Sprint D1).
// Returns cached label bundles (zero per-frame allocations) matching the physical controller buttons
// the player actually holds across right-handed, left-handed, and one-handed play.

import type { HandPref } from '../comfortPrefs';
import { vrT } from '../i18n/vrText';

export type ControlInputKind = 'controllers' | 'hands' | 'gaze';

/**
 * What the hints should name this frame. With nothing in view in VR (both hands lowered, controllers asleep)
 * it stays what it was, so an open card does not switch to Trigger and back.
 */
export function nextInputKind(
  last: ControlInputKind,
  now: { readonly presenting: boolean; readonly modality: 'controllers' | 'hands' | 'gaze' | 'none'; readonly hands: boolean; readonly lookAndPinch: boolean },
): ControlInputKind {
  if (now.lookAndPinch && (now.modality === 'none' || now.modality === 'gaze')) return 'gaze';
  if (now.hands) return 'hands';
  return now.presenting && now.modality === 'none' ? last : 'controllers';
}

export interface ControlLabelContext {
  readonly hand: HandPref;
  readonly oneHanded: boolean;
  /** Physical hand of the single active controller when known (takes precedence in one-handed mode). */
  readonly soloHand?: 'left' | 'right' | null;
  /** Active input device kind (defaults to 'controllers'). */
  readonly inputKind?: ControlInputKind;
}

export interface ControlNames {
  /** Stable cache key for redraw dirty-checks. */
  readonly key: string;
  /** Active input device kind. */
  readonly inputKind: ControlInputKind;
  /** Active physical hand carrying tool/confirm buttons. */
  readonly toolHand: 'left' | 'right';
  /** Active physical hand carrying the drive stick. */
  readonly driveHand: 'left' | 'right';
  /** Whether one-handed mapping is active. */
  readonly oneHanded: boolean;
  /** Primary tool/confirm button label ('A'/'X' on controllers, 'Quick pinch' with bare hands). */
  readonly confirm: string;
  readonly floss: string;
  /** Secondary tool/back/surge/skip button label ('B'/'Y' on controllers, 'Pinch' with bare hands). */
  readonly back: string;
  readonly surge: string;
  readonly skip: string;
  /** Drive primary button / Dye Scan / Still views shortcut. */
  readonly scan: string;
  readonly views: string;
  /** Drive secondary button / Map shortcut. */
  readonly map: string;
  /** Translatable English key for the drive stick label ('Left Stick', 'Right Stick', 'Stick', or 'Grab stick'). */
  readonly driveStick: 'Left Stick' | 'Right Stick' | 'Stick' | 'Grab stick';
  /** Button held to pause in one-handed mode ('B' or 'Y'), or null in two-handed/hands mode. */
  readonly pauseButton: 'B' | 'Y' | null;
}

const TWO_HAND_RIGHT: ControlNames = {
  key: '2R',
  inputKind: 'controllers',
  toolHand: 'right',
  driveHand: 'left',
  oneHanded: false,
  confirm: 'A',
  floss: 'A',
  back: 'B',
  surge: 'B',
  skip: 'B',
  scan: 'X',
  views: 'X',
  map: 'Y',
  driveStick: 'Left Stick',
  pauseButton: null,
};

const TWO_HAND_LEFT: ControlNames = {
  key: '2L',
  inputKind: 'controllers',
  toolHand: 'left',
  driveHand: 'right',
  oneHanded: false,
  confirm: 'X',
  floss: 'X',
  back: 'Y',
  surge: 'Y',
  skip: 'Y',
  scan: 'A',
  views: 'A',
  map: 'B',
  driveStick: 'Right Stick',
  pauseButton: null,
};

const ONE_HAND_RIGHT: ControlNames = {
  key: '1R',
  inputKind: 'controllers',
  toolHand: 'right',
  driveHand: 'right',
  oneHanded: true,
  confirm: 'A',
  floss: 'A',
  back: 'B',
  surge: 'B',
  skip: 'B',
  scan: 'Grip + A',
  views: 'Grip + A',
  map: 'Grip + B',
  driveStick: 'Stick',
  pauseButton: 'B',
};

const ONE_HAND_LEFT: ControlNames = {
  key: '1L',
  inputKind: 'controllers',
  toolHand: 'left',
  driveHand: 'left',
  oneHanded: true,
  confirm: 'X',
  floss: 'X',
  back: 'Y',
  surge: 'Y',
  skip: 'Y',
  scan: 'Grip + X',
  views: 'Grip + X',
  map: 'Grip + Y',
  driveStick: 'Stick',
  pauseButton: 'Y',
};

const HANDS_RIGHT: ControlNames = {
  key: '3R',
  inputKind: 'hands',
  toolHand: 'right',
  driveHand: 'left',
  oneHanded: false,
  confirm: 'Quick pinch',
  floss: 'Quick pinch',
  back: 'Pinch',
  surge: 'Pinch',
  skip: 'Pinch',
  scan: 'Dash button',
  views: 'Pinch',
  map: 'Dash button',
  driveStick: 'Grab stick',
  pauseButton: null,
};

const HANDS_LEFT: ControlNames = {
  key: '3L',
  inputKind: 'hands',
  toolHand: 'left',
  driveHand: 'right',
  oneHanded: false,
  confirm: 'Quick pinch',
  floss: 'Quick pinch',
  back: 'Pinch',
  surge: 'Pinch',
  skip: 'Pinch',
  scan: 'Dash button',
  views: 'Pinch',
  map: 'Dash button',
  driveStick: 'Grab stick',
  pauseButton: null,
};

const GAZE_RIGHT: ControlNames = {
  ...HANDS_RIGHT,
  key: '4R',
  inputKind: 'gaze',
};

const GAZE_LEFT: ControlNames = {
  ...HANDS_LEFT,
  key: '4L',
  inputKind: 'gaze',
};

/** Default right-handed, two-handed control names. */
export const DEFAULT_CONTROL_NAMES: ControlNames = TWO_HAND_RIGHT;

/** Resolves the player's current physical button/stick names (returns cached objects; zero allocations). */
export function controlNames(ctx: ControlLabelContext): ControlNames {
  if (ctx.inputKind === 'gaze') {
    return ctx.hand === 'left' ? GAZE_LEFT : GAZE_RIGHT;
  }
  if (ctx.inputKind === 'hands') {
    return ctx.hand === 'left' ? HANDS_LEFT : HANDS_RIGHT;
  }
  if (ctx.oneHanded) {
    const active = ctx.soloHand ?? ctx.hand;
    return active === 'left' ? ONE_HAND_LEFT : ONE_HAND_RIGHT;
  }
  return ctx.hand === 'left' ? TWO_HAND_LEFT : TWO_HAND_RIGHT;
}

type TranslateFn = (english: string, ...args: (string | number)[]) => string;

/** Translated label for the drive-stick / chord button used for Scan or Still views. */
export function formatViewsButton(names: ControlNames, t: TranslateFn = vrT): string {
  return names.oneHanded ? t('Grip + {0}', names.confirm) : names.views;
}

/** Translated label for the drive-stick / chord button used for Map Room. */
export function formatMapButton(names: ControlNames, t: TranslateFn = vrT): string {
  return names.oneHanded ? t('Grip + {0}', names.back) : names.map;
}

/** Translated label for the drive stick ('Left Stick', 'Right Stick', 'Stick', or 'Grab stick'). */
export function formatDriveStick(names: ControlNames, t: TranslateFn = vrT): string {
  if (names.driveStick === 'Grab stick') return t('Grab stick');
  if (names.driveStick === 'Right Stick') return t('Right Stick');
  if (names.driveStick === 'Stick') return t('Stick');
  return t('Left Stick');
}

/** The card footer for a player with no Trigger or Stick in hand, or null when the controller footer applies. */
export function formatTouchFooter(names: ControlNames, t: TranslateFn = vrT): string | null {
  return names.inputKind === 'controllers' ? null : t('Point and pinch, or touch a button');
}

/** The flight's line under "Ready to Fly?": without controllers there is no Trigger to offer. */
export function formatTakeOffLine(names: ControlNames, t: TranslateFn = vrT): string {
  const views = formatViewsButton(names, t);
  return names.inputKind === 'controllers'
    ? t('{0} or Trigger: Take off  •  {1}: Still views', names.confirm, views)
    : t('{0}: Take off  •  {1}: Still views', names.confirm, views);
}

/** Translated dash prompt when ready to Floss Zip immediately. */
export function formatZipReadyPrompt(names: ControlNames, t: TranslateFn = vrT): string {
  if (names.inputKind === 'hands' || names.inputKind === 'gaze') return t('Quick pinch to Floss Zip!');
  return t('Press {0} to Floss Zip!', names.floss);
}

/** Translated dash prompt when facing a gap within glide range. */
export function formatZipGlidePrompt(names: ControlNames, t: TranslateFn = vrT): string {
  if (names.inputKind === 'hands' || names.inputKind === 'gaze') return t('Quick pinch to glide into the gap');
  return t('Press {0} to glide into the gap', names.floss);
}

/** Translated first-run dash hint explaining how to open Pause on the player's current controls. */
export function formatFirstRunPauseLine(names: ControlNames, t: TranslateFn = vrT): string {
  if (names.inputKind === 'gaze') {
    return t('Look for || on the dash to pause.');
  }
  if (names.inputKind === 'hands') {
    return t('Look for || on your wrist or dash to pause.');
  }
  if (names.oneHanded && names.pauseButton) {
    return t('Hold {0} to pause, or look for || on the dash.', names.pauseButton);
  }
  if (names.driveHand === 'right') {
    return t('Hold the right stick down to pause, or look for || on the dash.');
  }
  return t('Hold the left stick down to pause, or look for || on the dash.');
}
