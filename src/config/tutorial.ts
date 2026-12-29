/**
 * The How to Play guide: twelve short cards, one idea each, illustrated with real pictures of the
 * game (`src/assets/guide/`, photographed from the running game).
 *
 * Shared word for word with the native app (`native-apple/Sources/MouthLifeCore/Config/TutorialGuide.swift`),
 * so both editions teach the same thing and use the same translations. Change them together.
 */

import type { ScrubMode } from '../engine/controls/controlBindings';

export type TutorialPageId =
  | 'home'
  | 'brush'
  | 'dive'
  | 'cleaner'
  | 'buttons'
  | 'floss'
  | 'surge'
  | 'scan'
  | 'enemies'
  | 'helpers'
  | 'cities'
  | 'ready';

/** How the player is controlling the game right now. */
export type TutorialInputScheme = 'touch' | 'mouse' | 'keys' | 'pad';

/**
 * What a keycap stands for (2.3c): an action, whose key or button the guide reads from the live
 * table, the layout and the controller's family; `move` is the four move keys, or the move stick.
 * No key or button name is written here (§2.9 item 8). `toggleAutoScrub` is the controller's RB
 * (DESIGN-212 G1).
 */
export type TutorialKeyRef = 'move' | 'scrub' | 'floss' | 'surge' | 'scan' | 'pause' | 'toggleAutoScrub';

export interface TutorialControlHint {
  /** Drawn as keycaps on the keyboard and controller guides. */
  caps?: readonly TutorialKeyRef[];
  label: string;
  /** Not drawn when its keycaps come back empty (the action has no key or button in the table). */
  optional?: boolean;
}

/** One line of a field-guide card: a real close-up, its name, and what to do about it. */
export interface TutorialRow {
  /** Picture name in `src/assets/guide/` (no extension). */
  image: string;
  name: string;
  tip: string;
}

/** The on-screen controls a dive uses. */
export type TutorialButtonAction = 'move' | 'floss' | 'surge' | 'scan' | 'pause';

export interface TutorialButtonRow {
  action: TutorialButtonAction;
  name: string;
  tip: string;
}

export interface TutorialPage {
  id: TutorialPageId;
  title: string;
  body: string;
  /** The hints for each scheme; for a card that depends on the scrub mode, the Hold ones. */
  controls: Partial<Record<TutorialInputScheme, readonly TutorialControlHint[]>>;
  /** Keyboard and controller hints that change with the scrub mode in force (the Dive card). */
  scrubControls?: Partial<Record<'keys' | 'pad', Readonly<Record<ScrubMode, readonly TutorialControlHint[]>>>>;
  /** Real pictures shown one after another, like a flipbook. None = a drawn picture. */
  frames: readonly string[];
  /** Field-guide rows (Troublemakers, Helpers). */
  rows?: readonly TutorialRow[];
  /** Control rows (Your controls). The picture for each depends on the device in use. */
  buttonRows?: readonly TutorialButtonRow[];
}

const RUB_AND_TURN: readonly TutorialControlHint[] = [
  { label: 'Rub the teeth' },
  { label: 'Drag beside them to turn' },
];
const HANDS_FREE: readonly TutorialControlHint[] = [
  { label: 'Hands-free: just follow along' },
  { label: 'Any toothbrush works, electric too' },
];
const DRAG_ON_TOOTH: readonly TutorialControlHint[] = [{ label: 'Drag on the tooth' }];
const GOLD_GLOW: readonly TutorialControlHint[] = [{ label: 'It glows gold when Surge is ready' }];
const PICK_A_CITY: readonly TutorialControlHint[] = [{ label: 'Pick a city on the Home screen' }];
const FIND_AGAIN: readonly TutorialControlHint[] = [{ label: 'Tap ? on Home to see this again' }];

/**
 * The Dive card's keyboard and controller hints, by the scrub mode in force for that class
 * (DESIGN-212 G1): Hold teaches the scrub key held, Tap on, tap off its latch, and auto-scrub that
 * moving scrubs. The controller also names its Auto-scrub on/off button (RB by default) in every
 * mode, and drops it when nothing is bound to it. Every label is an existing, translated string.
 */
const MOVE: TutorialControlHint = { caps: ['move'], label: 'Move' };
const AUTO_SCRUB_BUTTON: TutorialControlHint = { caps: ['toggleAutoScrub'], label: 'Auto-scrub on/off', optional: true };
const DIVE_KEYS: Readonly<Record<ScrubMode, readonly TutorialControlHint[]>> = {
  hold: [MOVE, { caps: ['scrub'], label: 'Hold to scrub' }],
  toggle: [MOVE, { caps: ['scrub'], label: 'Tap on, tap off' }],
  auto: [{ caps: ['move'], label: 'Scrubs while you move' }],
};
const DIVE_PAD: Readonly<Record<ScrubMode, readonly TutorialControlHint[]>> = {
  hold: [...DIVE_KEYS.hold, AUTO_SCRUB_BUTTON],
  toggle: [...DIVE_KEYS.toggle, AUTO_SCRUB_BUTTON],
  auto: [...DIVE_KEYS.auto, AUTO_SCRUB_BUTTON],
};

function all(hints: readonly TutorialControlHint[]): TutorialPage['controls'] {
  return { touch: hints, mouse: hints, keys: hints, pad: hints };
}

export const TUTORIAL_PAGES: readonly TutorialPage[] = [
  {
    id: 'home',
    title: 'Welcome home',
    body: 'This is your mouth. Rub the teeth to polish them, then pick a game at the bottom.',
    controls: all(RUB_AND_TURN),
    frames: ['home'],
  },
  {
    id: 'brush',
    title: '2-Min Brush',
    body: 'Brush your real teeth where the glow shows. A chime means move on. Floss comes next, and a rinse if it is on in Settings.',
    controls: all(HANDS_FREE),
    frames: ['brush-1', 'brush-2'],
  },
  {
    id: 'dive',
    title: 'Dive',
    body: 'Steer the tiny ship over a giant tooth and scrub off the plaque. Clean 90% to win.',
    controls: {
      touch: DRAG_ON_TOOTH,
      mouse: DRAG_ON_TOOTH,
      keys: DIVE_KEYS.hold,
      pad: DIVE_PAD.hold,
    },
    scrubControls: { keys: DIVE_KEYS, pad: DIVE_PAD },
    frames: ['dive-1', 'dive-2', 'dive-3'],
  },
  {
    id: 'cleaner',
    title: 'Meet HYDRA-1',
    body: 'Your tooth-cleaning ship. The brush on its nose scrubs, and its spools shoot floss through tight gaps.',
    controls: all(GOLD_GLOW),
    frames: ['cleaner'],
  },
  {
    id: 'buttons',
    title: 'Your controls',
    body: 'Four tools clean every tooth.',
    controls: {},
    frames: [],
    buttonRows: [
      { action: 'move', name: 'Move and scrub', tip: 'Steer the ship over the plaque.' },
      { action: 'floss', name: 'Floss', tip: 'Shoots thread through tight gaps.' },
      { action: 'surge', name: 'Surge', tip: 'A big wave. It fills as you scrub.' },
      { action: 'scan', name: 'Dye Scan', tip: 'Shows the plaque you missed.' },
      { action: 'pause', name: 'Pause', tip: 'Take a break any time.' },
    ],
  },
  {
    id: 'floss',
    title: 'Floss',
    body: 'Floss cleans the narrow gaps between teeth, where the brush can’t reach.',
    controls: {
      touch: [{ label: 'Double-tap, or tap FLOSS' }],
      mouse: [{ label: 'Double-click, or click FLOSS' }],
      keys: [{ caps: ['floss'], label: 'or right-click' }],
      pad: [{ caps: ['floss'], label: 'Fire floss' }],
    },
    frames: ['floss-1', 'floss-2', 'floss-3'],
  },
  {
    id: 'surge',
    title: 'Fluoride Surge',
    body: 'Scrubbing fills the Surge meter. At 100%, fire a big wave that washes plaque and acid away.',
    controls: {
      touch: [{ label: 'Tap SURGE at 100%' }],
      mouse: [{ label: 'Click SURGE at 100%' }],
      keys: [{ caps: ['surge'], label: 'Fire at 100%' }],
      pad: [{ caps: ['surge'], label: 'Fire at 100%' }],
    },
    frames: ['surge-1', 'surge-2', 'surge-3'],
  },
  {
    id: 'scan',
    title: 'Dye Scan',
    body: 'Pink dye shows the plaque you missed.',
    controls: {
      touch: [{ label: 'Tap SCAN' }],
      mouse: [{ label: 'Click SCAN' }],
      keys: [{ caps: ['scan'], label: 'Show the dye' }],
      pad: [{ caps: ['scan'], label: 'Show the dye' }],
    },
    frames: ['scan-1', 'scan-2'],
  },
  {
    id: 'enemies',
    title: 'Troublemakers',
    body: 'Know them when you see them.',
    controls: {},
    frames: [],
    rows: [
      { image: 't-plaque', name: 'Plaque', tip: 'Sticky yellow film. Scrub it off.' },
      { image: 't-sugar', name: 'Sugar crystal', tip: 'It makes slimes. Floss shatters it.' },
      { image: 't-slime', name: 'Slime', tip: 'Leaves plaque and acid. Scrub or floss it.' },
      { image: 't-acid', name: 'Acid puddle', tip: 'Slows you down. Surge washes it away.' },
      { image: 't-dome', name: 'Slime dome', tip: 'Blocks the brush. Crack it with Floss or Surge.' },
    ],
  },
  {
    id: 'helpers',
    title: 'Helpers',
    body: 'Good things to look for.',
    controls: {},
    frames: [],
    rows: [
      { image: 't-helper-asleep', name: 'Sleeping helper germs', tip: 'Clean around them to wake them.' },
      { image: 't-helper-awake', name: 'Awake helper germs', tip: 'Wake them all to seal the zone.' },
      { image: 't-seal', name: 'Gold seal', tip: 'A gold edge means the zone is sealed.' },
      { image: 't-spring', name: 'Saliva spring', tip: 'Drive through it to wash acid away.' },
      { image: 't-beacon', name: 'Supply beacon', tip: 'Grab it for a Surge boost.' },
    ],
  },
  {
    id: 'cities',
    title: 'New cities',
    body: 'Each city has its own tooth and its own challenge. Win a dive, or earn Stamps with 2-Min Brush, to unlock the next one.',
    controls: all(PICK_A_CITY),
    frames: ['cities'],
  },
  {
    id: 'ready',
    title: 'You’re ready',
    body: 'You can’t lose a tooth, so take your time. Not into the games? The brush, floss and rinse timer is fun on its own.',
    controls: all(FIND_AGAIN),
    frames: [],
  },
];

/**
 * The keycaps for a dive control on the buttons card (2.3c): the guide draws the live keys or
 * buttons. Touch and mouse players get a picture of the real on-screen button instead. With
 * auto-scrub in force the move row drops the scrub key, since moving scrubs (DESIGN-212 G1).
 * Native twin: `TutorialGuide.buttonCaps(for:scrubMode:)`.
 */
export function tutorialButtonCaps(action: TutorialButtonAction, scrubMode: ScrubMode): readonly TutorialKeyRef[] {
  if (action === 'move') return scrubMode === 'auto' ? ['move'] : ['move', 'scrub'];
  return [action];
}

/** Words on the guide's own buttons and on the Home screen offer. */
export const TUTORIAL_COPY = {
  buttonLabel: 'How to Play',
  skip: 'Skip',
  back: 'Back',
  next: 'Next',
  done: 'Done',
  replayDemo: 'Play the demo again',
  offerTitle: 'How to play',
  offerBody: 'A one-minute guide to the games and controls.',
  offerAccept: 'Show me',
  offerDecline: 'Not Now',
  // slice 2.2g-d: the links to the Controls screen (the buttons card and the closing card)
  seeAllControls: 'See all controls',
  changeControlsAnyTime: 'Change controls any time from Pause.',
} as const;

/** Every picture the guide uses, so a test can check each one is really in the project. */
export function tutorialImageNames(): string[] {
  const names = new Set<string>();
  for (const page of TUTORIAL_PAGES) {
    for (const f of page.frames) names.add(f);
    for (const r of page.rows ?? []) names.add(r.image);
  }
  return [...names];
}

export function tutorialPageIndex(id: TutorialPageId): number {
  return Math.max(0, TUTORIAL_PAGES.findIndex((p) => p.id === id));
}

/**
 * Control hints for one card, for the scrub mode in force for the scheme's class (the keyboard's
 * for keys, the controller's for pad; touch and mouse ignore it). Unknown schemes fall back to
 * touch, so a card is never blank by mistake. Native twin: `TutorialGuide.controls(for:scheme:scrubMode:)`.
 */
export function tutorialControlsFor(page: TutorialPage, scheme: TutorialInputScheme, scrubMode: ScrubMode): readonly TutorialControlHint[] {
  const byMode = scheme === 'keys' || scheme === 'pad' ? page.scrubControls?.[scheme] : undefined;
  return byMode?.[scrubMode] ?? page.controls[scheme] ?? page.controls.touch ?? [];
}

/**
 * The guide's cards for the input in use (`guideOpensOn`, the Controls screen's rule, so the two screens
 * never disagree; F5.1). A screen counts as touch when it reports a coarse pointer or has been touched
 * (a touch laptop reports its trackpad), the same test the game HUD uses for its thumbstick and tips.
 * Native twin: `TutorialGuide.scheme(for:)`.
 */
export function tutorialSchemeFor(input: 'touch' | 'kbm' | 'pad'): TutorialInputScheme {
  return input === 'touch' ? 'touch' : input === 'pad' ? 'pad' : 'keys';
}

// ---------------------------------------------------------------- when to offer it

/** The Home screen offers the guide on this many launches, then leaves it to the ? button. */
export const TUTORIAL_MAX_OFFERS = 3;

/**
 * Raise this to offer the guide again to everyone, players who already saw or opened it included.
 * 2 (November 2026): the owner wanted the guide back in front of players.
 * 3 (2.12): the keys and auto-scrub changed; offered again once in place of the dropped notice.
 * Native twin: `TutorialGuide.edition`.
 */
export const TUTORIAL_EDITION = 3;

export interface TutorialProgress {
  /** Launches on which the offer has been shown. */
  offers: number;
  /** True once the player has opened the guide, from the offer or the ? button. */
  opened: boolean;
}

export const TUTORIAL_PROGRESS_START: Readonly<TutorialProgress> = Object.freeze({ offers: 0, opened: false });

export function shouldOfferTutorial(p: TutorialProgress): boolean {
  return !p.opened && p.offers < TUTORIAL_MAX_OFFERS;
}

export function recordTutorialOffered(p: TutorialProgress): TutorialProgress {
  return { ...p, offers: Math.min(TUTORIAL_MAX_OFFERS, p.offers + 1) };
}

export function recordTutorialOpened(p: TutorialProgress): TutorialProgress {
  return { ...p, opened: true };
}

export const TUTORIAL_STORAGE_KEY = 'mouthlife.tutorial';

type MiniStorage = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): MiniStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadTutorialProgress(storage?: MiniStorage | null): TutorialProgress {
  try {
    const raw = JSON.parse((storage ?? defaultStorage())?.getItem(TUTORIAL_STORAGE_KEY) ?? 'null') as unknown;
    if (!raw || typeof raw !== 'object') return { ...TUTORIAL_PROGRESS_START };
    const rec = raw as Record<string, unknown>;
    // Progress from an earlier edition of the guide starts over, so the new one is offered again.
    const edition = typeof rec.edition === 'number' && Number.isFinite(rec.edition) ? rec.edition : 1;
    if (edition < TUTORIAL_EDITION) return { ...TUTORIAL_PROGRESS_START };
    const offers = typeof rec.offers === 'number' && Number.isFinite(rec.offers) ? rec.offers : 0;
    return {
      offers: Math.max(0, Math.min(TUTORIAL_MAX_OFFERS, Math.floor(offers))),
      opened: rec.opened === true,
    };
  } catch {
    return { ...TUTORIAL_PROGRESS_START };
  }
}

export function saveTutorialProgress(p: TutorialProgress, storage?: MiniStorage | null): boolean {
  try {
    const store = storage ?? defaultStorage();
    if (!store) return false;
    const value = JSON.stringify({ offers: p.offers, opened: p.opened, edition: TUTORIAL_EDITION });
    store.setItem(TUTORIAL_STORAGE_KEY, value);
    return store.getItem(TUTORIAL_STORAGE_KEY) === value;
  } catch {
    return false;
  }
}

/**
 * Decides, for one launch of the game, whether the Home screen shows the offer.
 * The offer counts once per launch, and goes away for that launch as soon as the player answers
 * it or starts a game.
 */
export class TutorialGate {
  private progress: TutorialProgress;
  private countedThisLaunch = false;
  private offerVisible = false;

  constructor(private readonly storage?: MiniStorage | null) {
    this.progress = loadTutorialProgress(storage);
  }

  /** Call each time the Home screen appears. */
  enterHome(): void {
    if (this.countedThisLaunch) return;
    this.countedThisLaunch = true;
    if (!shouldOfferTutorial(this.progress)) return;
    this.offerVisible = true;
    this.progress = recordTutorialOffered(this.progress);
    saveTutorialProgress(this.progress, this.storage);
  }

  isOfferVisible(): boolean {
    return this.offerVisible;
  }

  dismissOffer(): void {
    this.offerVisible = false;
  }

  /** The player opened the guide: never offer it again. */
  markOpened(): void {
    this.offerVisible = false;
    if (this.progress.opened) return;
    this.progress = recordTutorialOpened(this.progress);
    saveTutorialProgress(this.progress, this.storage);
  }

  getProgress(): TutorialProgress {
    return { ...this.progress };
  }

  /**
   * Erase Save: back to how a first launch finds it. The stored progress goes, and so does what
   * this object holds in memory, so the next time Home appears the guide is offered again and
   * the first Dive opens it, without a reload.
   */
  reset(): boolean {
    this.progress = { ...TUTORIAL_PROGRESS_START };
    this.countedThisLaunch = false;
    this.offerVisible = false;
    return saveTutorialProgress(this.progress, this.storage);
  }
}
