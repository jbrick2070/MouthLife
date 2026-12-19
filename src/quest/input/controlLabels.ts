// Pure controller button/stick label resolver for Quest VR (Sprint D1).
// Returns cached label bundles (zero per-frame allocations) matching the physical controller buttons
// the player actually holds across right-handed, left-handed, and one-handed play.

import type { HandPref } from '../comfortPrefs';
import { vrT } from '../i18n/vrText';

export interface ControlLabelContext {
  readonly hand: HandPref;
  readonly oneHanded: boolean;
  /** Physical hand of the single active controller when known (takes precedence in one-handed mode). */
  readonly soloHand?: 'left' | 'right' | null;
}

export interface ControlNames {
  /** Stable cache key for redraw dirty-checks. */
  readonly key: string;
  /** Active physical hand carrying tool/confirm buttons. */
  readonly toolHand: 'left' | 'right';
  /** Active physical hand carrying the drive stick. */
  readonly driveHand: 'left' | 'right';
  /** Whether one-handed mapping is active. */
  readonly oneHanded: boolean;
  /** Primary tool/confirm button letter ('A' on right controller, 'X' on left). */
  readonly confirm: 'A' | 'X';
  readonly floss: 'A' | 'X';
  /** Secondary tool/back/surge/skip button letter ('B' on right controller, 'Y' on left). */
  readonly back: 'B' | 'Y';
  readonly surge: 'B' | 'Y';
  readonly skip: 'B' | 'Y';
  /** Drive primary button / Dye Scan / Still views shortcut. */
  readonly scan: string;
  readonly views: string;
  /** Drive secondary button / Map shortcut. */
  readonly map: string;
  /** Translatable English key for the drive stick label ('Left Stick', 'Right Stick', or 'Stick'). */
  readonly driveStick: 'Left Stick' | 'Right Stick' | 'Stick';
  /** Button held to pause in one-handed mode ('B' or 'Y'), or null in two-handed mode (stick click). */
  readonly pauseButton: 'B' | 'Y' | null;
}

const TWO_HAND_RIGHT: ControlNames = {
  key: '2R',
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

/** Default right-handed, two-handed control names. */
export const DEFAULT_CONTROL_NAMES: ControlNames = TWO_HAND_RIGHT;

/** Resolves the player's current physical button/stick names (returns cached objects; zero allocations). */
export function controlNames(ctx: ControlLabelContext): ControlNames {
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

/** Translated label for the drive stick ('Left Stick', 'Right Stick', or 'Stick'). */
export function formatDriveStick(names: ControlNames, t: TranslateFn = vrT): string {
  if (names.driveStick === 'Right Stick') return t('Right Stick');
  if (names.driveStick === 'Stick') return t('Stick');
  return t('Left Stick');
}

/** Translated dash prompt when ready to Floss Zip immediately. */
export function formatZipReadyPrompt(names: ControlNames, t: TranslateFn = vrT): string {
  return t('Press {0} to Floss Zip!', names.floss);
}

/** Translated dash prompt when facing a gap within glide range. */
export function formatZipGlidePrompt(names: ControlNames, t: TranslateFn = vrT): string {
  return t('Press {0} to glide into the gap', names.floss);
}

/** Translated first-run dash hint explaining how to open Pause on the player's current controls. */
export function formatFirstRunPauseLine(names: ControlNames, t: TranslateFn = vrT): string {
  if (names.oneHanded && names.pauseButton) {
    return t('Hold {0} to pause, or look for || on the dash.', names.pauseButton);
  }
  if (names.driveHand === 'right') {
    return t('Hold the right stick down to pause, or look for || on the dash.');
  }
  return t('Hold the left stick down to pause, or look for || on the dash.');
}
