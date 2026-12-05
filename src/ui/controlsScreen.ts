// The web Controls screen's markup and rules (DESIGN §2.13, slice 2.2g-b, K1b), with no page: the
// screen itself is ControlsOverlay.ts. The content comes from the guide model (controlsGuide.ts,
// A35); this file turns it into words, chips and the touch picture. The English here is the design's
// Controls screen string list, translated with every other on-screen string (src/i18n). A string with
// slots goes through the translator whole and is filled afterwards (A38): never joined fragments.

import type { TutorialInputScheme } from '../config/tutorial';
import type { BindingTable, ControlActionName, FlossMode, ScrubMode, SurgeMode } from '../engine/controls/controlBindings';
import {
  type GuideEnv,
  type GuideFixedId,
  guideInputs,
  type GuideInput,
  guideOptions,
  type GuideRow,
  guideRows,
  type GuideTouchId,
  howButtonsWork,
} from '../engine/controls/controlsGuide';
import { fillLabels, spokenKeyName } from '../engine/controls/controlLegend';
import { type PadFamily, padGlyph, padTokenGlyph } from '../engine/controls/padGlyphs';
import { tokenLabel } from './controlLabels';
import { leftShiftToggleLabel, leftShiftWarningHtml } from './controlsUi';
import { tutorialButtonReplicaHtml, tutorialImageUrl } from './TutorialOverlay';

/** Which menu controls the footer shows: the keyboard's, the controller's, or none (touch). */
export type ControlsFooter = 'keys' | 'pad' | null;

export interface ControlsScreenModel {
  env: GuideEnv;
  /** The input whose section is open. */
  input: GuideInput;
  scrubMode: ScrubMode;
  /** "How buttons work": Floss and Surge (2.6). Missing reads Tap and Press. */
  flossMode?: FlossMode;
  surgeMode?: SurgeMode;
  /** SURGE_AUTOFIRE_AVAILABLE: "Fire when full" is offered (missing reads true). */
  surgeAvailable?: boolean;
  leftShift: boolean;
  shiftWarnOpen: boolean;
  onMac: boolean;
  /** Web touch: dragging on the tooth steers (K4). */
  steer: boolean;
  family: PadFamily;
  table: BindingTable;
  /** Printed labels from the keyboard layout (webKeyLabels, 2.3c); US labels without. */
  labels?: Readonly<Record<string, string>>;
  footer: ControlsFooter;
  /** Translates a whole template before its slots are filled (the screen passes uiTranslator.t). */
  t?: (english: string) => string;
}

export const CONTROLS_TITLE = 'Controls';
export const CONTROLS_INTRO = 'How to play with each way you can control MouthLife, and the options for each.';
export const CONTROLS_FOOTER_KEYS = 'Tab Move · Enter Change · Esc Close';
const CONTROLS_FOOTER_PAD = '{0} Change · {1} Back · {2}/{3} Switch input';

const INPUT_NAMES: Record<GuideInput, string> = { touch: 'Touch', kbm: 'Keyboard & Mouse', pad: 'Controller' };

const ACTION_NAMES: Record<ControlActionName | 'move', string> = {
  move: 'Move',
  moveUp: 'Move up',
  moveDown: 'Move down',
  moveLeft: 'Move left',
  moveRight: 'Move right',
  scrub: 'Scrub',
  floss: 'Floss',
  surge: 'Surge',
  scan: 'Scan',
  pause: 'Pause',
  controlsOverlay: 'Controls',
  toggleAutoScrub: 'Auto-scrub on/off',
  mute: 'Mute',
  fullscreen: 'Full screen',
};

/** The web has no Swap sticks until 2.7, so the stick rows always read left to move, right to aim. */
const FIXED_TEXT: Record<GuideFixedId, string> = {
  mouseDrag: 'Drag: steer and scrub',
  mouseDoubleClick: 'Double-click: Floss',
  stickMove: 'Left stick: move',
  stickAim: 'Right stick: aim',
};

/** The iPhone Duo row is native only (2.2g-c), so the web has no name for it. */
const TOUCH_NAMES: Record<Exclude<GuideTouchId, 'touchDuo'>, string> = {
  touchSteer: 'Steer and scrub',
  touchFloss: 'Floss',
  touchZip: 'Zip',
  touchSurge: 'Surge',
  touchScan: 'Scan',
  touchPause: 'Pause',
};

/** Web touch rows (§2.13): each names the HUD's own control and the non-gesture way. */
const TOUCH_TEXT: Record<Exclude<GuideTouchId, 'touchSteer' | 'touchDuo'>, string> = {
  touchFloss: 'Tap the Floss ring, or drag from it to aim. Double-tap the tooth for a quick Floss.',
  touchZip: 'When "Tap to Zip!" shows near a narrow gap, tap it to floss through. Until then it reads "Closer to Zip".',
  touchSurge: 'Tap SURGE when it is full. It shows how full it is.',
  touchScan: 'Tap SCAN. It counts down while it recharges.',
  touchPause: 'Tap the pause button at the top. The house button pauses first, then offers the way out.',
};
const TOUCH_PAD = 'Use the pad: drag to move. Holding it scrubs, even when you rest.';
const TOUCH_STEER = 'Drag on the tooth to steer and scrub. Turn this off with Steer.';
const TOUCH_POINTER = 'A pointer works like a finger: click to tap, drag to steer.';

/** The touch picture's numbered callouts, in order (web: "Double-tap the tooth"). */
const CALLOUTS = ['Thumbstick', 'Floss ring', 'Surge', 'Scan', 'Pause', 'Double-tap the tooth', 'Tap to Zip'] as const;

function esc(raw: string): string {
  return raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * A translated template with each slot replaced by markup: the literal parts become `literal(text)`,
 * the slots `slots[i]` ("{0} or {1}" → chips, "or", chips; "{1}、{0}" keeps the translator's order).
 */
function templateHtml(template: string, slots: readonly string[], literal: (text: string) => string): string {
  return template
    .split(/(\{\d\})/)
    .map((part) => {
      const m = /^\{(\d)\}$/.exec(part);
      if (m) return slots[Number(m[1])] ?? '';
      const text = part.trim();
      return text ? literal(esc(text)) : '';
    })
    .join('');
}

/**
 * One key or button as a key shape, labelled by the layout (2.3c) or the family; a label read
 * differently ("↑", "□", "LB") carries its spoken name. Names stay English here: the page's
 * translator translates them where they are shown.
 */
function chipHtml(token: string, m: Pick<ControlsScreenModel, 'family' | 'labels'>): string {
  const label = tokenLabel(token, { family: m.family, labels: m.labels ?? {}, t: (s) => s });
  const spoken = token.startsWith('p:') ? (padTokenGlyph(m.family, token)?.spoken ?? label) : (spokenKeyName(token, label) ?? label);
  return spoken !== label
    ? `<span class="sr-only">${esc(spoken)}</span><kbd class="controls-chip" aria-hidden="true">${esc(label)}</kbd>`
    : `<kbd class="controls-chip">${esc(label)}</kbd>`;
}

function chipsHtml(tokens: readonly string[], m: Pick<ControlsScreenModel, 'family' | 'labels'>): string {
  return tokens.length > 0
    ? `<span class="controls-chips">${tokens.map((t) => chipHtml(t, m)).join('')}</span>`
    : '<span class="controls-not-set">Not set</span>';
}

function rowHtml(name: string, value: string, note = ''): string {
  return `<li class="controls-row"><span class="controls-row-name">${esc(name)}</span><span class="controls-row-value">${value}</span>${note}</li>`;
}

function guideRowHtml(row: GuideRow, m: ControlsScreenModel, t: (s: string) => string): string {
  switch (row.kind) {
    case 'move': {
      if (m.input === 'pad') return rowHtml(ACTION_NAMES.move, esc(row.stick === 'right' ? 'Right stick or D-pad' : 'Left stick or D-pad'));
      // "W A S D or the arrow keys": each direction's first slot, then each one's second.
      const order = [row.tokens.moveUp, row.tokens.moveLeft, row.tokens.moveDown, row.tokens.moveRight];
      const group = (i: number) => order.map((slots) => slots[i]).filter((t): t is string => Boolean(t));
      const first = group(0);
      const second = group(1);
      const value =
        second.length > 0
          ? templateHtml(t('{0} or {1}'), [chipsHtml(first, m), chipsHtml(second, m)], (text) => `<span class="controls-or">${text}</span>`)
          : chipsHtml(first, m);
      return rowHtml(ACTION_NAMES.move, value);
    }
    case 'action': {
      const note = row.note === 'scrubsWhileYouMove' ? '<span class="controls-row-note">Scrubs while you move</span>' : '';
      return rowHtml(ACTION_NAMES[row.action], chipsHtml(row.tokens, m), note);
    }
    case 'fixed':
      return `<li class="controls-row controls-row-fixed">${esc(FIXED_TEXT[row.id])}</li>`;
    case 'touch': {
      if (row.id === 'touchDuo') return '';
      const lines = row.id === 'touchSteer' ? [TOUCH_PAD, ...(row.steer ? [TOUCH_STEER] : [])] : [TOUCH_TEXT[row.id]];
      return rowHtml(TOUCH_NAMES[row.id], lines.map((l) => `<span class="controls-row-text">${esc(l)}</span>`).join(''));
    }
  }
}

/**
 * The Touch picture (K2): the tutorial's still frame of the real HUD with the tutorial's button
 * copies and numbered callouts on a fixed layout. No ids, inert and hidden from screen readers: the
 * rows under it are its words. Nothing in it moves.
 */
function touchPictureHtml(): string {
  const url = tutorialImageUrl('dive-1') ?? '';
  const replica: (string | null)[] = [
    tutorialButtonReplicaHtml('move'),
    tutorialButtonReplicaHtml('floss'),
    tutorialButtonReplicaHtml('surge'),
    tutorialButtonReplicaHtml('scan'),
    tutorialButtonReplicaHtml('pause'),
    null,
    '<span class="tut-btn tut-btn-pill controls-zip-pill">🧵</span>',
  ];
  const callouts = replica
    .map((pic, i) => `<span class="controls-callout controls-callout-${i + 1}">${pic ?? ''}<span class="controls-callout-n">${i + 1}</span></span>`)
    .join('');
  return `<div class="controls-picture" inert aria-hidden="true">
            <div class="controls-picture-frame"><img class="controls-picture-img" src="${esc(url)}" alt="" draggable="false" decoding="async">${callouts}</div>
            <ol class="controls-callouts">${CALLOUTS.map((c) => `<li>${esc(c)}</li>`).join('')}</ol>
          </div>`;
}

function statusHtml(m: ControlsScreenModel, t: (s: string) => string): string {
  const status = guideInputs(m.env).find((e) => e.input === m.input)?.status ?? null;
  if (!status) return '';
  const text =
    status === 'noKeyboard' ? 'No keyboard detected' : status === 'noController' ? 'No controller connected' : fillLabels(t('{0} connected'), [m.env.padName ?? '']);
  return `<p class="controls-status">${esc(text)}</p>`;
}

function optionsHtml(m: ControlsScreenModel): string {
  const options = guideOptions(m.input, 'web', false);
  if (options.length === 0) return '';
  const rows = options.map((o) => {
    if (o === 'steer') {
      return `<div class="controls-option">
              <span id="controls-steer-label">Drag on the tooth to steer</span>
              <button type="button" id="btn-controls-steer" aria-pressed="${m.steer}" aria-describedby="controls-steer-label" class="btn btn-sm${m.steer ? ' btn-primary' : ''}">${m.steer ? '🎯 Steer: ON' : '🎯 Steer: OFF'}</button>
            </div>`;
    }
    return `<div class="controls-option controls-option-stack">
              <button type="button" id="btn-controls-left-shift" aria-pressed="${m.leftShift}" class="btn btn-sm${m.leftShift ? ' btn-primary' : ''}">${leftShiftToggleLabel(m.leftShift)}</button>
              ${leftShiftWarningHtml('controls', m.onMac, m.shiftWarnOpen && !m.leftShift)}
            </div>`;
  });
  return `<h3 class="controls-h3">Options</h3>${rows.join('')}`;
}

/** "How buttons work" (§2.13): each choice is labelled by what the hand does, never "toggle" or "assist". */
const SCRUB_CHOICES: ReadonlyArray<readonly [ScrubMode, string]> = [['hold', 'Hold'], ['toggle', 'Tap on, tap off'], ['auto', 'Automatic']];
const FLOSS_CHOICES: ReadonlyArray<readonly [FlossMode, string]> = [['tap', 'Tap'], ['repeat', 'Hold to repeat']];
const SURGE_CHOICES: ReadonlyArray<readonly [SurgeMode, string]> = [['press', 'Press'], ['autoFire', 'Fire when full']];

/** The choices of one hold option in order (the screen's arrow keys walk them, wrapping). */
export function holdChoices(group: 'scrub' | 'floss' | 'surge'): string[] {
  const list = group === 'scrub' ? SCRUB_CHOICES : group === 'floss' ? FLOSS_CHOICES : SURGE_CHOICES;
  return list.map(([v]) => v);
}

/** One hold option: its name, a radiogroup of choices (one tab stop, the chosen one) and its help line. */
function holdChoiceHtml(group: 'scrub' | 'floss' | 'surge', name: string, value: string, choices: ReadonlyArray<readonly [string, string]>, help: string): string {
  const radios = choices
    .map(([v, label]) => {
      const on = v === value;
      return `<button type="button" id="controls-${group}-${v}" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-group="${group}" data-value="${v}" class="controls-seg-btn${on ? ' is-on' : ''}">${label}</button>`;
    })
    .join('');
  return `<div class="controls-seg-row">
          <span id="controls-${group}-label" class="controls-seg-label">${name}</span>
          <div role="radiogroup" aria-labelledby="controls-${group}-label" class="controls-seg">${radios}</div>
        </div>
        <p class="controls-help">${help}</p>`;
}

/** The fixed footer line for the active input, filled with the family's labels (A, B, LB, RB on Xbox). */
export function controlsFooterText(footer: ControlsFooter, family: PadFamily, t: (s: string) => string = (s) => s): string | null {
  if (footer === 'keys') return t(CONTROLS_FOOTER_KEYS);
  if (footer !== 'pad') return null;
  return fillLabels(t(CONTROLS_FOOTER_PAD), [0, 1, 4, 5].map((i) => padGlyph(family, i)?.label ?? ''));
}

/** The whole screen. Ids are prefixed `controls-` / `btn-controls-`, so none can repeat the HUD's (A37). */
export function controlsScreenHtml(m: ControlsScreenModel): string {
  const t = m.t ?? ((s: string) => s);
  const inputs = guideInputs(m.env);
  const block = howButtonsWork(m.env, m.input, m.scrubMode);
  // 2.6 adds "Tap on, tap off" between Hold and Automatic on the web (the guide twin's choices list
  // still reads 2.2g's two until its owner updates it with the native screen).
  const scrub = block.scrub
    ? holdChoiceHtml('scrub', 'Scrub', m.scrubMode, SCRUB_CHOICES, 'Automatic scrubs whenever you move.')
    : '';
  const floss = holdChoiceHtml('floss', 'Floss', m.flossMode ?? 'tap', FLOSS_CHOICES, 'Hold to keep flossing without tapping.');
  const surge = m.surgeAvailable === false ? '' : holdChoiceHtml('surge', 'Surge', m.surgeMode ?? 'press', SURGE_CHOICES, 'Fires by itself as soon as the meter fills.');
  const tabs = inputs
    .map(({ input }) => {
      const on = input === m.input;
      return `<button type="button" role="tab" id="controls-tab-${input}" aria-selected="${on}" aria-controls="controls-panel" tabindex="${on ? 0 : -1}" data-input="${input}" class="controls-tab${on ? ' is-on' : ''}">${esc(INPUT_NAMES[input])}</button>`;
    })
    .join('');
  const groups = guideRows(m.input, {
    platform: 'web',
    table: m.table,
    scrubMode: m.scrubMode,
    swapSticks: false,
    steer: m.steer,
    duoFoldSeen: false,
  })
    .map(
      (g) => `<h3 class="controls-h3">${g.group === 'play' ? 'Play' : 'Game'}</h3>
          <ul class="controls-rows">${g.rows.map((r) => guideRowHtml(r, m, t)).join('')}</ul>`
    )
    .join('');
  const footer = controlsFooterText(m.footer, m.family, t);
  return `<div class="controls-sheet" role="dialog" aria-modal="true" aria-labelledby="controls-title" aria-describedby="controls-intro">
    <div class="controls-head">
      <h2 id="controls-title" class="controls-title">${CONTROLS_TITLE}</h2>
      <button type="button" id="btn-controls-done" class="btn btn-sm btn-primary">Done</button>
    </div>
    <div class="controls-body">
      <p id="controls-intro" class="controls-intro">${CONTROLS_INTRO}</p>
      <section class="controls-how">
        <h3 class="controls-h3">How buttons work</h3>
        ${scrub}
        ${block.touchLine ? '<p class="controls-help">Touch scrubs while you hold.</p>' : ''}
        ${floss}
        ${surge}
      </section>
      <div role="tablist" aria-labelledby="controls-title" class="controls-tabs">${tabs}</div>
      <div role="tabpanel" id="controls-panel" aria-labelledby="controls-tab-${m.input}" class="controls-panel">
        ${statusHtml(m, t)}
        <h3 class="controls-h3">How to play</h3>
        ${m.input === 'touch' ? touchPictureHtml() : ''}
        <button type="button" id="btn-controls-tutorial" class="btn btn-sm">Play the tutorial again</button>
        ${groups}
        ${m.input === 'touch' ? `<p class="controls-note">${TOUCH_POINTER}</p>` : ''}
        ${optionsHtml(m)}
        <p class="controls-note">Menu buttons do not change.</p>
      </div>
    </div>
    ${footer ? `<p class="controls-footer">${esc(footer)}</p>` : ''}
  </div>`;
}

// ---------------------------------------------------------------- rules

export interface ConnectionToastContext {
  /** iPhone, iPad, Android, or the web with `(pointer: coarse)`. */
  touchFirst: boolean;
  /** This toast already showed this session. */
  shown: boolean;
  controlsOpen: boolean;
  finale: boolean;
  capture: boolean;
}

/**
 * The connection toast to show now, or null (K5). Before 2.12 binds View to the Controls overlay
 * the controller toast points to Pause. The keyboard toast is only for touch-first devices.
 */
export function connectionToast(kind: 'pad' | 'keys', c: ConnectionToastContext): string | null {
  if (c.shown || c.controlsOpen || c.finale || c.capture) return null;
  if (kind === 'pad') return 'Controller connected. Controls are in Pause.';
  return c.touchFirst ? 'Keyboard connected. Controls are in Pause.' : null;
}

/** A controller's name from `Gamepad.id`, without Chrome's "(… Vendor: …)" or Firefox's "045e-0b13-". */
export function padDisplayName(id: string): string {
  return id
    .trim()
    .replace(/^[0-9a-f]{4}-[0-9a-f]{4}-/i, '')
    .replace(/\s*\([^()]*\b(?:vendor|standard gamepad)\b[^()]*\)\s*$/i, '')
    .trim();
}

/** Where the page runs, for the controller family default (K10). */
/** Moved to controlLabels.ts with the other legend sources (2.3c). */
export { webPadHost } from './controlLabels';

/**
 * The How to Play scheme for an input section (2.2g-d): Touch is touch, Keyboard & Mouse is the keys
 * guide (the web's desktop default), Controller is the pad guide.
 */
export function tutorialSchemeForInput(input: GuideInput): TutorialInputScheme {
  return input === 'touch' ? 'touch' : input === 'pad' ? 'pad' : 'keys';
}

/** The next control a controller moves to; lists wrap last to first (XAG 112). -1 when there is none. */
export function moveFocusIndex(count: number, index: number, command: 'previous' | 'next'): number {
  if (count <= 0) return -1;
  if (index < 0) return command === 'next' ? 0 : count - 1;
  return (index + (command === 'next' ? 1 : -1) + count) % count;
}
