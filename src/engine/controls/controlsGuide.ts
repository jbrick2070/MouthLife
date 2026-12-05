// The Controls screen's content model (DESIGN §2.13, K1a; twin:
// native-apple/Sources/MouthLifeCore/Controls/ControlsGuide.swift), pinned by
// tests/fixtures/controlBindings.json, guide (A35).
//
// Which inputs a device shows, the one the screen opens on, each input's status line, the shared
// "How buttons work" block, the action rows in their groups and the options per input. No strings:
// rows carry actions, tokens and ids, and the screens (2.2g-b, 2.2g-c) turn them into words with the
// label provider. An empty token list reads "Not set".

import { type BindingTable, type ControlActionName, type FlossMode, type ScrubMode, SURGE_AUTOFIRE_AVAILABLE, type SurgeMode, surgeModeInForce } from './controlBindings';

export type GuideInput = 'touch' | 'kbm' | 'pad';
export type GuidePlatform = 'iphone' | 'ipad' | 'mac' | 'web';

export interface GuideEnv {
  platform: GuidePlatform;
  /** Web: `(pointer: coarse)`, `(pointer: fine)` and `navigator.maxTouchPoints`. */
  coarse: boolean;
  fine: boolean;
  maxTouchPoints: number;
  /** A keyboard has been seen (web: a keydown; iOS: `GCKeyboard.coalesced`). */
  keyboardSeen: boolean;
  /** The connected controller's name (web: standard mapping only), or null. */
  padName: string | null;
  /** The last gameplay input, or null. */
  lastGameplayInput: GuideInput | null;
  /** iOS: the keyboard (3.3) and controller (3.4) sections have landed. */
  iosKeyboard: boolean;
  iosController: boolean;
  /**
   * A controller has sent input this session (F5.1; browsers only expose a pad after that, so on the web
   * this is "a pad is connected"). Missing reads false.
   */
  padActive?: boolean;
  /** The screen has been touched (a touch laptop reporting its trackpad as the pointer). Missing reads false. */
  touchSeen?: boolean;
}

export type GuideStatus = 'noKeyboard' | 'noController' | 'padName' | null;

export interface GuideInputEntry {
  input: GuideInput;
  status: GuideStatus;
}

const isIos = (p: GuidePlatform) => p === 'iphone' || p === 'ipad';

/** Every input the platform supports, in switcher order, with its status line. */
export function guideInputs(env: GuideEnv): GuideInputEntry[] {
  const out: GuideInputEntry[] = [];
  const padStatus: GuideStatus = env.padName ? 'padName' : 'noController';
  if (isIos(env.platform)) {
    out.push({ input: 'touch', status: null });
    if (env.iosKeyboard) out.push({ input: 'kbm', status: env.keyboardSeen ? null : 'noKeyboard' });
    if (env.iosController) out.push({ input: 'pad', status: padStatus });
  } else if (env.platform === 'mac') {
    out.push({ input: 'kbm', status: null });
    out.push({ input: 'pad', status: padStatus });
  } else {
    if (env.maxTouchPoints > 0) out.push({ input: 'touch', status: null });
    const touchOnly = env.coarse && !env.fine;
    out.push({ input: 'kbm', status: touchOnly && !env.keyboardSeen ? 'noKeyboard' : null });
    out.push({ input: 'pad', status: padStatus });
  }
  return out;
}

/**
 * The input in use: the one the Controls screen opens on and the How to Play guide's cards
 * (`tutorialSchemeFor`), one rule so the two never disagree (F5.1, Q2).
 * 1. The last gameplay input, if offered (the pad only while a controller is connected).
 * 2. A connected controller that has sent input this session.
 * 3. iPad and iPhone: Keyboard & Mouse with a keyboard attached, else Touch.
 * 4. Web: Touch on a touch-only pointer or once the screen has been touched.
 * 5. Keyboard & Mouse.
 * A controller that is only reported (the iPad simulator's phantom) picks nothing.
 */
export function guideOpensOn(env: GuideEnv): GuideInput {
  const inputs = guideInputs(env).map((e) => e.input);
  const last = env.lastGameplayInput;
  if (last && inputs.includes(last) && (last !== 'pad' || env.padName)) return last;
  if (env.padActive && env.padName && inputs.includes('pad')) return 'pad';
  if (isIos(env.platform)) return env.keyboardSeen && inputs.includes('kbm') ? 'kbm' : 'touch';
  if (env.platform === 'web' && inputs.includes('touch') && ((env.coarse && !env.fine) || env.touchSeen)) return 'touch';
  return inputs.includes('kbm') ? 'kbm' : inputs[0];
}

export interface HowButtonsWork {
  /** The Scrub choice, or null where only the touch line shows (iOS before 3.3/3.4). */
  scrub: { choices: ScrubMode[]; value: ScrubMode } | null;
  /** The Floss choice (2.6), null where Scrub is. */
  floss: { choices: FlossMode[]; value: FlossMode } | null;
  /** The Surge choice (2.6), null where Scrub is and while "Fire when full" is held back (A8). */
  surge: { choices: SurgeMode[]; value: SurgeMode } | null;
  /** "Touch scrubs while you hold." */
  touchLine: boolean;
}

/** The stored Floss and Surge modes and the A8 flag; missing ones are Tap, Press and the flag. */
export interface HowButtonsModes {
  flossMode?: FlossMode;
  surgeMode?: SurgeMode;
  surgeAutoFireAvailable?: boolean;
}

/**
 * The shared block above the switcher: Scrub "Hold · Tap on, tap off · Automatic", Floss
 * "Tap · Hold to repeat" and Surge "Press · Fire when full" (2.6; Surge only while
 * `SURGE_AUTOFIRE_AVAILABLE`, A8). Twin: `ControlsGuide.howButtonsWork`.
 */
export function howButtonsWork(env: GuideEnv, input: GuideInput, scrubMode: ScrubMode, modes: HowButtonsModes = {}): HowButtonsWork {
  const iosTouchOnly = isIos(env.platform) && !env.iosKeyboard && !env.iosController;
  const touchLine = input === 'touch';
  if (iosTouchOnly) return { scrub: null, floss: null, surge: null, touchLine };
  const available = modes.surgeAutoFireAvailable ?? SURGE_AUTOFIRE_AVAILABLE;
  return {
    scrub: { choices: ['hold', 'toggle', 'auto'], value: scrubMode },
    floss: { choices: ['tap', 'repeat'], value: modes.flossMode ?? 'tap' },
    surge: available ? { choices: ['press', 'autoFire'], value: surgeModeInForce(modes.surgeMode ?? 'press', true) } : null,
    touchLine,
  };
}

export type GuideTouchId = 'touchSteer' | 'touchFloss' | 'touchZip' | 'touchSurge' | 'touchScan' | 'touchPause' | 'touchDuo';
export type GuideFixedId = 'mouseDrag' | 'mouseDoubleClick' | 'stickMove' | 'stickAim';
export interface GuideMoveTokens { moveUp: string[]; moveDown: string[]; moveLeft: string[]; moveRight: string[] }

export type GuideRow =
  | { kind: 'move'; tokens: GuideMoveTokens; stick?: 'left' | 'right' }
  | { kind: 'action'; action: ControlActionName; tokens: string[]; note?: 'scrubsWhileYouMove' }
  | { kind: 'fixed'; id: GuideFixedId; stick?: 'left' | 'right' }
  | { kind: 'touch'; id: GuideTouchId; steer?: boolean };

export interface GuideGroup {
  group: 'play' | 'game';
  rows: GuideRow[];
}

export interface GuideRowsOptions {
  platform: GuidePlatform;
  table: BindingTable;
  scrubMode: ScrubMode;
  swapSticks: boolean;
  /** Web touch: whether dragging on the tooth steers (steerEnabled). */
  steer: boolean;
  /** Native iPhone: a Duo fold was seen. */
  duoFoldSeen: boolean;
}

/** The action rows of one input: Play (Move, Scrub, Floss, Surge, Scan), then Game. */
export function guideRows(input: GuideInput, o: GuideRowsOptions): GuideGroup[] {
  if (input === 'touch') {
    const rows: GuideRow[] = [
      o.platform === 'web' ? { kind: 'touch', id: 'touchSteer', steer: o.steer } : { kind: 'touch', id: 'touchSteer' },
      { kind: 'touch', id: 'touchFloss' },
      { kind: 'touch', id: 'touchZip' },
      { kind: 'touch', id: 'touchSurge' },
      { kind: 'touch', id: 'touchScan' },
      { kind: 'touch', id: 'touchPause' },
    ];
    if (o.platform === 'iphone' && o.duoFoldSeen) rows.push({ kind: 'touch', id: 'touchDuo' });
    return [{ group: 'play', rows }];
  }
  const cls = input === 'pad' ? 'pad' : 'kbm';
  const t = o.table[cls];
  const moveTokens = { moveUp: [...t.moveUp], moveDown: [...t.moveDown], moveLeft: [...t.moveLeft], moveRight: [...t.moveRight] };
  const moveStick = o.swapSticks ? 'right' : 'left';
  const aimStick = o.swapSticks ? 'left' : 'right';
  const action = (a: ControlActionName): GuideRow =>
    a === 'scrub' && o.scrubMode === 'auto'
      ? { kind: 'action', action: a, tokens: [...t[a]], note: 'scrubsWhileYouMove' }
      : { kind: 'action', action: a, tokens: [...t[a]] };
  const play: GuideRow[] = [
    input === 'pad' ? { kind: 'move', tokens: moveTokens, stick: moveStick } : { kind: 'move', tokens: moveTokens },
    action('scrub'),
    action('floss'),
    action('surge'),
    action('scan'),
    ...(input === 'pad'
      ? ([{ kind: 'fixed', id: 'stickMove', stick: moveStick }, { kind: 'fixed', id: 'stickAim', stick: aimStick }] as GuideRow[])
      : ([{ kind: 'fixed', id: 'mouseDrag' }, { kind: 'fixed', id: 'mouseDoubleClick' }] as GuideRow[])),
  ];
  const gameActions: ControlActionName[] = ['pause', 'controlsOverlay', 'toggleAutoScrub'];
  if (o.platform === 'web') gameActions.push('mute', 'fullscreen');
  return [
    { group: 'play', rows: play },
    { group: 'game', rows: gameActions.map(action) },
  ];
}

export type GuideOption = 'steer' | 'leftHanded' | 'leftShift';

/** The option rows 2.2g shows per input (2.6-2.9 add theirs). */
export function guideOptions(input: GuideInput, platform: GuidePlatform, duoFoldSeen: boolean): GuideOption[] {
  if (input === 'touch') {
    if (platform === 'web') return ['steer'];
    return platform === 'iphone' && duoFoldSeen ? ['leftHanded'] : [];
  }
  if (input === 'kbm') return platform === 'mac' || platform === 'web' ? ['leftShift'] : [];
  return [];
}

/** K4: dragging on the tooth steers when stored on; when unset (auto), on a coarse pointer, as the HUD button reads. */
export function steerEnabled(stored: 'on' | 'off' | 'auto' | null, coarse: boolean): boolean {
  return stored === 'on' || (stored !== 'off' && coarse);
}
