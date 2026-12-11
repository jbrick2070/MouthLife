// The web Controls screen's markup and rules (DESIGN §2.13, slice 2.2g-b, K1b), with no page: the
// screen itself is ControlsOverlay.ts. The content comes from the guide model (controlsGuide.ts,
// A35); this file turns it into words, chips and the touch picture. The English here is the design's
// Controls screen string list, translated with every other on-screen string (src/i18n). A string with
// slots goes through the translator whole and is filled afterwards (A38): never joined fragments.

import type { TutorialInputScheme } from '../config/tutorial';
import {
  type BindingClass,
  type BindingTable,
  type BindingWarning,
  type ControlActionName,
  type ControlPreset,
  type FlossMode,
  MAX_SLOTS,
  type PadGlyphs,
  type RefusalReason,
  type ScrubMode,
  type SurgeMode,
} from '../engine/controls/controlBindings';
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
import { fillLabels, keyLabel, SPOKEN_KEY_NAMES, spokenKeyName } from '../engine/controls/controlLegend';
import { type PadFamily, padGlyph, padTokenGlyph } from '../engine/controls/padGlyphs';
import { PAD_BRAND_NAMES } from '../engine/padFamilyNames';
import { tokenLabel } from './controlLabels';
import { isCustomized, PRESET_CHOICES, presetTokens, refusalTemplate, rowCustomized } from './controlsRemap';
import { leftShiftToggleLabel, leftShiftWarningHtml, SHIFT_WARN, SHIFT_WARN_WINDOWS } from './controlsUi';
import { tutorialButtonReplicaHtml, tutorialImageUrl } from './TutorialOverlay';
import { FLOSS_ICON_SVG, STEER_ICON_SVG } from './homeIcon';

/** Which menu controls the footer shows: the keyboard's, the controller's, or none (touch). */
export type ControlsFooter = 'keys' | 'pad' | null;

/** The edit a capture or list is for: a chip's Change (with its token) or "+ Add" (slice 2.7). */
export interface RemapEdit {
  cls: BindingClass;
  action: ControlActionName;
  mode: 'add' | 'change';
  oldToken?: string;
}

/** The one remap panel open under its row (or the reset confirmation), or none. */
export type RemapPanel =
  | ({ kind: 'capture' } & RemapEdit)
  | ({ kind: 'list'; tokens: string[] } & RemapEdit)
  | ({
      kind: 'conflict';
      token: string;
      other: ControlActionName;
      offers: Array<'swap' | 'replace' | 'cancel'>;
      /** Replace would empty an action that has a default (K6): the reason shows. */
      replaceBlocked: boolean;
      warning?: BindingWarning;
    } & RemapEdit)
  | ({ kind: 'warning'; token: string; warning: BindingWarning; resolve?: 'swap' | 'replace' } & RemapEdit)
  | {
      kind: 'refused';
      cls: BindingClass;
      action: ControlActionName;
      reason: RefusalReason;
      /** The refused input's printed label (needsOne names the action instead). */
      label: string;
      /** Remove refused (K6): Change opens capture on that chip. */
      change?: { action: ControlActionName; token: string };
      /** A capture refused: Change captures again for the same edit. */
      retry?: { mode: 'add' | 'change'; oldToken?: string };
    }
  | { kind: 'reset'; scope: 'kbm' | 'pad' | 'all' }
  /** A preset choice that would replace the player's own Floss, Surge or Scan keys asks first (§5.5; DESIGN-212 §6). */
  | { kind: 'preset'; preset: ControlPreset };

/** The remap surface (2.7): present when the host can store changes. */
export interface RemapModel {
  panel: RemapPanel | null;
  /** The defaults in force, for "Custom" and "Reset this row". */
  defaults: BindingTable;
  /** The stored "Button names" choice (K10). */
  glyphs: PadGlyphs;
  /** The stored Swap sticks choice (missing reads off). */
  swapSticks?: boolean;
  /** Move's four direction rows are open (K8). */
  moveOpen: boolean;
  /** No `getLayoutMap`: "Key names fill in as you press them." shows. */
  layoutNamesNote: boolean;
  /** The preset in force; the Right-hand keys row shows only with one (the new defaults, DESIGN-212 §6). */
  preset?: ControlPreset;
}

export interface ControlsScreenModel {
  env: GuideEnv;
  /** The input whose section is open. */
  input: GuideInput;
  /** The open section's Scrub mode: the controller's in the Controller section, else the keyboard's (DESIGN-212 §2.2a). */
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
  /** Remap rows, capture and resets (2.7); without it the rows are the read-only guide. */
  remap?: RemapModel;
  /** The live region's last result ("Floss is now L."); the screen keeps the region itself. */
  announcement?: string;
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

/** An action's name as the screen shows it (English; translate before filling a template). */
export function controlActionName(action: ControlActionName): string {
  return ACTION_NAMES[action];
}

/** An input section's name ("Keyboard & Mouse"), English. */
export function controlInputName(input: GuideInput): string {
  return INPUT_NAMES[input];
}

/** The fixed rows as they read unswapped (left to move, right to aim). */
const FIXED_TEXT: Record<GuideFixedId, string> = {
  mouseDrag: 'Drag: steer and scrub',
  mouseDoubleClick: 'Double-click: Floss',
  stickMove: 'Left stick: move',
  stickAim: 'Right stick: aim',
};

/** The stick rows with Swap sticks on: the right stick moves and the left aims (DESIGN-212 §6). */
const FIXED_TEXT_SWAPPED: Record<'stickMove' | 'stickAim', string> = {
  stickMove: 'Right stick: move',
  stickAim: 'Left stick: aim',
};

/** The remap warnings for Space (on a Mac) and Enter (§5.2; DESIGN-212 §6). Shift keeps its own words. */
const WARN_SPACE = 'With Full Keyboard Access on, a Mac uses Space to press the selected item, so Space may not reach the game.';
const WARN_ENTER = 'Enter also presses the button that has focus.';

/** The Right-hand keys row, its question and its announcement (DESIGN-212 §6). */
const PRESET_ROW = 'Right-hand keys';
const PRESET_HELP = 'Floss, Surge and Scan, left to right.';
const PRESET_CONFIRM = 'This replaces your own Floss, Surge and Scan keys. Switch?';
export const PRESET_DONE = 'Floss, Surge and Scan are now {0}, {1} and {2}.';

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


// ---------------------------------------------------------------- remap rows (2.7)

const MOVE_ACTIONS: readonly ControlActionName[] = ['moveUp', 'moveDown', 'moveLeft', 'moveRight'];

/** The printed and spoken names of a token, translated (they go into filled templates and attributes). */
function tokenNames(token: string, m: Pick<ControlsScreenModel, 'family' | 'labels'>, t: (s: string) => string): { label: string; spoken: string } {
  const label = tokenLabel(token, { family: m.family, labels: m.labels ?? {}, t });
  if (token.startsWith('p:')) {
    const glyph = padTokenGlyph(m.family, token);
    return { label, spoken: glyph ? t(glyph.spoken) : label };
  }
  const spoken = SPOKEN_KEY_NAMES[token];
  return { label, spoken: spoken ? t(spoken) : label };
}

/** Where the open panel goes: under its row when that row is drawn, else at the top of the section. */
interface RemapDraw {
  remap: RemapModel;
  cls: BindingClass;
  placed: boolean;
}

function panelRowMatch(d: RemapDraw, action: ControlActionName): boolean {
  const p = d.remap.panel;
  return !!p && p.kind !== 'reset' && p.kind !== 'preset' && p.cls === d.cls && p.action === action;
}

/**
 * One remap row: the name, a button per slot ("Floss, slot 1, L": Change) with its ✕ ("Remove L
 * from Floss"), "+ Add" (disabled at 4 slots; none for a global action on the controller), "Reset
 * this row" when it differs from the defaults, and the open panel when it is this row's.
 */
function remapRowHtml(action: ControlActionName, tokens: readonly string[], m: ControlsScreenModel, d: RemapDraw, t: (s: string) => string, note = ''): string {
  const { cls } = d;
  const name = t(ACTION_NAMES[action]);
  const nameId = `controls-name-${cls}-${action}`;
  const chips = tokens.map((token, i) => {
    const { label, spoken } = tokenNames(token, m, t);
    const slot = fillLabels(t('{0}, slot {1}, {2}'), [name, String(i + 1), spoken]);
    const remove = fillLabels(t('Remove {0} from {1}'), [spoken, name]);
    const data = `data-cls="${cls}" data-action="${action}" data-token="${esc(token)}"`;
    return `<span class="controls-chip-pair"><button type="button" id="controls-chip-${cls}-${action}-${i}" class="controls-chip-btn" data-edit="change" ${data} aria-label="${esc(slot)}"><kbd class="controls-chip" aria-hidden="true">${esc(label)}</kbd></button><button type="button" id="controls-remove-${cls}-${action}-${i}" class="controls-chip-remove" data-edit="remove" ${data} aria-label="${esc(remove)}"><span aria-hidden="true">✕</span></button></span>`;
  });
  const value = chips.length > 0 ? `<span class="controls-chips">${chips.join('')}</span>` : '<span class="controls-not-set">Not set</span>';
  // Mute and Full screen are the browser's: the controller has no button for them.
  const canAdd = !(cls === 'pad' && (action === 'mute' || action === 'fullscreen'));
  const add = canAdd
    ? `<button type="button" id="controls-add-${cls}-${action}" class="btn btn-sm controls-add" data-edit="add" data-cls="${cls}" data-action="${action}" aria-describedby="${nameId}"${tokens.length >= MAX_SLOTS ? ' disabled' : ''}><span aria-hidden="true">+ </span>Add</button>`
    : '';
  const reset = rowCustomized(m.table, d.remap.defaults, cls, action)
    ? `<button type="button" id="btn-controls-reset-row-${cls}-${action}" class="btn btn-sm controls-reset-row" data-reset-row="1" data-cls="${cls}" data-action="${action}" aria-describedby="${nameId}">Reset this row</button>`
    : '';
  let panel = '';
  if (panelRowMatch(d, action)) {
    d.placed = true;
    panel = remapPanelHtml(m, t);
  }
  return `<li class="controls-row controls-row-remap"><span class="controls-row-name" id="${nameId}">${esc(name)}</span><span class="controls-row-value">${value}${add}</span>${note}${reset}${panel}</li>`;
}

/** Move as one guide row with "Change", which opens its four direction rows (K8). */
function remapMoveRowsHtml(row: Extract<GuideRow, { kind: 'move' }>, m: ControlsScreenModel, d: RemapDraw, t: (s: string) => string, guideValue: string): string {
  const open = d.remap.moveOpen;
  const nameId = `controls-name-${d.cls}-move`;
  const toggle = `<button type="button" id="btn-controls-move-rows" class="btn btn-sm controls-move-toggle" aria-expanded="${open}" aria-describedby="${nameId}">Change</button>`;
  const head = `<li class="controls-row controls-row-remap"><span class="controls-row-name" id="${nameId}">${esc(ACTION_NAMES.move)}</span><span class="controls-row-value">${guideValue}${toggle}</span></li>`;
  if (!open) return head;
  return head + MOVE_ACTIONS.map((a) => remapRowHtml(a, row.tokens[a as keyof typeof row.tokens], m, d, t)).join('');
}

/** The open panel: capture, the list, a conflict, the Shift warning, a refusal or a reset to confirm. */
function remapPanelHtml(m: ControlsScreenModel, t: (s: string) => string): string {
  const p = m.remap?.panel;
  if (!p) return '';
  const cancel = '<button type="button" id="btn-controls-panel-cancel" class="btn btn-sm">Cancel</button>';
  const box = (labelledBy: string, body: string, actions: string) =>
    `<div class="controls-remap-panel" role="group" aria-labelledby="${labelledBy}">${body}<div class="controls-panel-actions">${actions}</div></div>`;
  const cls: BindingClass = p.kind === 'reset' ? (p.scope === 'pad' ? 'pad' : 'kbm') : p.kind === 'preset' ? 'kbm' : p.cls;
  switch (p.kind) {
    case 'capture': {
      const prompt = fillLabels(t('Press a key, mouse button or controller button for {0}…'), [t(ACTION_NAMES[p.action])]);
      return box(
        'controls-capture-prompt',
        `<p id="controls-capture-prompt" class="controls-capture-prompt" tabindex="-1">${esc(prompt)}</p>`,
        `<button type="button" id="btn-controls-panel-list" class="btn btn-sm">Choose from a list…</button>${cancel}`
      );
    }
    case 'list': {
      const title = fillLabels(t('Choose for {0}'), [t(ACTION_NAMES[p.action])]);
      const use = t('Use {0}');
      const items = p.tokens
        .map((token, i) => {
          const { label, spoken } = tokenNames(token, m, t);
          const aria = spoken !== label ? ` aria-label="${esc(fillLabels(use, [spoken]))}"` : '';
          return `<li><button type="button" id="controls-list-${i}" class="btn btn-sm controls-list-item" data-token="${esc(token)}"${aria}>${esc(fillLabels(use, [label]))}</button></li>`;
        })
        .join('');
      return box('controls-list-title', `<p id="controls-list-title" class="controls-panel-title">${esc(title)}</p><ul class="controls-list">${items}</ul>`, cancel);
    }
    case 'conflict': {
      const { label } = tokenNames(p.token, m, t);
      const text = fillLabels(t('{0} is already {1}.'), [label, t(ACTION_NAMES[p.other])]);
      const blocked = p.replaceBlocked
        ? `<p class="controls-panel-reason">${esc(fillLabels(t(refusalTemplate('needsOne', cls)), [t(ACTION_NAMES[p.other])]))}</p>`
        : '';
      const buttons = p.offers
        .map((o) =>
          o === 'swap'
            ? '<button type="button" id="btn-controls-panel-swap" class="btn btn-sm btn-primary">Swap</button>'
            : o === 'replace'
              ? `<button type="button" id="btn-controls-panel-replace" class="btn btn-sm${p.offers[0] === 'replace' ? ' btn-primary' : ''}">Replace</button>`
              : cancel
        )
        .join('');
      return box('controls-conflict-text', `<p id="controls-conflict-text" class="controls-panel-title"><span aria-hidden="true">⚠️ </span>${esc(text)}</p>${blocked}`, buttons);
    }
    case 'warning': {
      const { label } = tokenNames(p.token, m, t);
      const words =
        p.warning === 'space'
          ? `<p>${esc(t(WARN_SPACE))}</p>`
          : p.warning === 'enter'
            ? `<p>${esc(t(WARN_ENTER))}</p>`
            : `<p>${SHIFT_WARN}</p>${m.onMac ? '' : `<p>${SHIFT_WARN_WINDOWS}</p>`}`;
      return box(
        'controls-warning-text',
        `<div id="controls-warning-text">${words}</div>`,
        `<button type="button" id="btn-controls-panel-use" class="btn btn-sm btn-primary">${esc(fillLabels(t('Use {0}'), [label]))}</button>${cancel}`
      );
    }
    case 'refused': {
      const subject = p.reason === 'needsOne' ? t(ACTION_NAMES[p.action]) : p.label;
      const text = fillLabels(t(refusalTemplate(p.reason, cls)), [subject]);
      const change = p.change || p.retry ? '<button type="button" id="btn-controls-panel-change" class="btn btn-sm btn-primary">Change</button>' : '';
      return box('controls-refusal-text', `<p id="controls-refusal-text" class="controls-panel-title"><span aria-hidden="true">⚠️ </span>${esc(text)}</p>`, `${change}${cancel}`);
    }
    case 'preset':
      return box(
        'controls-preset-confirm',
        `<p id="controls-preset-confirm" class="controls-panel-title">${esc(t(PRESET_CONFIRM))}</p>`,
        `<button type="button" id="btn-controls-preset-switch" class="btn btn-sm btn-primary">Switch</button>${cancel}`
      );
    case 'reset': {
      const input = t(INPUT_NAMES[p.scope === 'all' ? 'kbm' : p.scope]);
      const question = p.scope === 'all' ? t('Reset every control and control option to the default? Your other settings stay.') : fillLabels(t('Reset all {0} controls to the default?'), [input]);
      const confirm = p.scope === 'all' ? t('Reset all controls') : fillLabels(t('Reset {0}'), [input]);
      return box(
        'controls-reset-text',
        `<p id="controls-reset-text" class="controls-panel-title">${esc(question)}</p>`,
        `<button type="button" id="btn-controls-reset-confirm" class="btn btn-sm btn-primary">${esc(confirm)}</button>${cancel}`
      );
    }
  }
}

/** A section's resets: this input's ("Reset Keyboard & Mouse") and Reset all, each confirmed first. */
function remapResetsHtml(m: ControlsScreenModel, cls: BindingClass | null, t: (s: string) => string): string {
  const panel = m.remap?.panel?.kind === 'reset' ? remapPanelHtml(m, t) : '';
  const input = cls
    ? `<button type="button" id="btn-controls-reset-${cls}" class="btn btn-sm" data-reset="${cls}">${esc(fillLabels(t('Reset {0}'), [t(INPUT_NAMES[cls])]))}</button>`
    : '';
  return `<div class="controls-resets">${input}<button type="button" id="btn-controls-reset-all" class="btn btn-sm" data-reset="all">Reset all controls</button></div>${panel}`;
}

function guideRowHtml(row: GuideRow, m: ControlsScreenModel, t: (s: string) => string, d: RemapDraw | null = null): string {
  switch (row.kind) {
    case 'move': {
      if (m.input === 'pad') {
        const stick = esc(row.stick === 'right' ? 'Right stick or D-pad' : 'Left stick or D-pad');
        return d ? remapMoveRowsHtml(row, m, d, t, stick) : rowHtml(ACTION_NAMES.move, stick);
      }
      // "W A S D or the arrow keys": each direction's first slot, then each one's second.
      const order = [row.tokens.moveUp, row.tokens.moveLeft, row.tokens.moveDown, row.tokens.moveRight];
      const group = (i: number) => order.map((slots) => slots[i]).filter((t): t is string => Boolean(t));
      const first = group(0);
      const second = group(1);
      const value =
        second.length > 0
          ? templateHtml(t('{0} or {1}'), [chipsHtml(first, m), chipsHtml(second, m)], (text) => `<span class="controls-or">${text}</span>`)
          : chipsHtml(first, m);
      return d ? remapMoveRowsHtml(row, m, d, t, value) : rowHtml(ACTION_NAMES.move, value);
    }
    case 'action': {
      const note = row.note === 'scrubsWhileYouMove' ? '<span class="controls-row-note">Scrubs while you move</span>' : '';
      if (d) return remapRowHtml(row.action, row.tokens, m, d, t, note);
      return rowHtml(ACTION_NAMES[row.action], chipsHtml(row.tokens, m), note);
    }
    case 'fixed': {
      const swapped = (row.id === 'stickMove' && row.stick === 'right') || (row.id === 'stickAim' && row.stick === 'left');
      const text = swapped ? FIXED_TEXT_SWAPPED[row.id as 'stickMove' | 'stickAim'] : FIXED_TEXT[row.id];
      return `<li class="controls-row controls-row-fixed">${esc(text)}</li>`;
    }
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
    `<span class="tut-btn tut-btn-pill controls-zip-pill">${FLOSS_ICON_SVG}</span>`,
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

/** The Controller section's Swap sticks option. */
const SWAP_STICKS = 'Swap sticks';

/** "Button names" (K10): Automatic, then the families; brand names are not translated. */
const GLYPH_CHOICES: ReadonlyArray<readonly [PadGlyphs, string]> = [
  ['auto', 'Automatic'],
  ['xbox', PAD_BRAND_NAMES.xbox],
  ['playstation', PAD_BRAND_NAMES.playstation],
  ['nintendo', PAD_BRAND_NAMES.nintendo],
  ['generic', 'Generic'],
];

/**
 * A preset's name read aloud: "L, Semicolon, Quote", "J, K, L" (F5.2, Q3; native twin
 * `ControlsScreenCopy.presetSpoken`). The US names, as native reads them, each translated as a name:
 * the page's translator cannot match the joined label.
 */
export function presetSpoken(preset: ControlPreset, t: (s: string) => string): string {
  return presetTokens(preset)
    .map((token) => t(spokenKeyName(token, keyLabel(token)) ?? token))
    .join(', ');
}

/**
 * The Keyboard & Mouse "Right-hand keys" row (§2.13, DESIGN-212 §6): a radiogroup whose names are the
 * preset's live key labels joined in code ("L ; '", "J K L"; AZERTY "L M Ù"), its help line, and the
 * question when the choice would replace the player's own keys.
 */
function presetRowHtml(m: ControlsScreenModel, preset: ControlPreset, t: (s: string) => string): string {
  const choices = PRESET_CHOICES.map(
    (p) =>
      [
        p,
        esc(presetTokens(p).map((token) => tokenLabel(token, { family: m.family, labels: m.labels ?? {}, t: (s) => s })).join(' ')),
        esc(presetSpoken(p, t)),
      ] as const
  );
  const panel = m.remap?.panel?.kind === 'preset' ? remapPanelHtml(m, t) : '';
  return holdChoiceHtml('preset', PRESET_ROW, preset, choices, PRESET_HELP) + panel;
}

function optionsHtml(m: ControlsScreenModel, t: (s: string) => string): string {
  const options = guideOptions(m.input, 'web', false);
  const extra: string[] = [];
  if (m.remap?.preset && m.input === 'kbm') extra.push(presetRowHtml(m, m.remap.preset, t));
  if (m.remap && m.input === 'kbm' && m.remap.layoutNamesNote) extra.push('<p class="controls-note">Key names fill in as you press them.</p>');
  if (m.remap && m.input === 'pad') {
    const on = m.remap.swapSticks === true;
    // State for assistive tech (aria-pressed) and a shape for the eye, never colour alone.
    const mark = on ? '<span aria-hidden="true">✓ </span>' : '';
    extra.push(`<div class="controls-option">
              <button type="button" id="btn-controls-swap-sticks" aria-pressed="${on}" class="btn btn-sm${on ? ' btn-primary' : ''}">${mark}${SWAP_STICKS}</button>
            </div>`);
    extra.push(holdChoiceHtml('glyphs', 'Button names', m.remap.glyphs, GLYPH_CHOICES, ''));
  }
  if (options.length === 0 && extra.length === 0) return '';
  const rows = options.map((o) => {
    if (o === 'steer') {
      return `<div class="controls-option">
              <span id="controls-steer-label">Drag on the tooth to steer</span>
              <button type="button" id="btn-controls-steer" aria-pressed="${m.steer}" aria-describedby="controls-steer-label" class="btn btn-sm${m.steer ? ' btn-primary' : ''}">${STEER_ICON_SVG}<span>${m.steer ? 'Steer: ON' : 'Steer: OFF'}</span></button>
            </div>`;
    }
    return `<div class="controls-option controls-option-stack">
              <button type="button" id="btn-controls-left-shift" aria-pressed="${m.leftShift}" class="btn btn-sm${m.leftShift ? ' btn-primary' : ''}">${leftShiftToggleLabel(m.leftShift)}</button>
              ${leftShiftWarningHtml('controls', m.onMac, m.shiftWarnOpen && !m.leftShift)}
            </div>`;
  });
  return `<h3 class="controls-h3">Options</h3>${rows.join('')}${extra.join('')}`;
}

/** "How buttons work" (§2.13): each choice is labelled by what the hand does, never "toggle" or "assist". */
const SCRUB_CHOICES: ReadonlyArray<readonly [ScrubMode, string]> = [['hold', 'Hold'], ['toggle', 'Tap on, tap off'], ['auto', 'Automatic']];
const FLOSS_CHOICES: ReadonlyArray<readonly [FlossMode, string]> = [['tap', 'Tap'], ['repeat', 'Hold to repeat']];
const SURGE_CHOICES: ReadonlyArray<readonly [SurgeMode, string]> = [['press', 'Press'], ['autoFire', 'Fire when full']];

/** A radiogroup on the screen: the three hold options, the keyboard's Right-hand keys and the controller's Button names. */
export type ChoiceGroup = 'scrub' | 'floss' | 'surge' | 'glyphs' | 'preset';

/** The choices of one radiogroup in order (the screen's arrow keys walk them, wrapping). */
export function holdChoices(group: ChoiceGroup): string[] {
  if (group === 'preset') return [...PRESET_CHOICES];
  const list = group === 'scrub' ? SCRUB_CHOICES : group === 'floss' ? FLOSS_CHOICES : group === 'surge' ? SURGE_CHOICES : GLYPH_CHOICES;
  return list.map(([v]) => v);
}

/**
 * One radiogroup: its name, the choices (one tab stop, the chosen one) and its help line, if any. A
 * choice's optional third part is its spoken name (`aria-label`), where the visible one reads as
 * symbols (the Right-hand keys).
 */
function holdChoiceHtml(
  group: ChoiceGroup,
  name: string,
  value: string,
  choices: ReadonlyArray<readonly [string, string] | readonly [string, string, string]>,
  help: string,
): string {
  const radios = choices
    .map(([v, label, spoken]) => {
      const on = v === value;
      const aria = spoken ? ` aria-label="${spoken}"` : '';
      return `<button type="button" id="controls-${group}-${v}" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-group="${group}" data-value="${v}"${aria} class="controls-seg-btn${on ? ' is-on' : ''}">${label}</button>`;
    })
    .join('');
  return `<div class="controls-seg-row">
          <span id="controls-${group}-label" class="controls-seg-label">${name}</span>
          <div role="radiogroup" aria-labelledby="controls-${group}-label" class="controls-seg">${radios}</div>
        </div>${help ? `
        <p class="controls-help">${help}</p>` : ''}`;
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
  const cls: BindingClass | null = m.input === 'kbm' ? 'kbm' : m.input === 'pad' ? 'pad' : null;
  const draw: RemapDraw | null = m.remap && cls ? { remap: m.remap, cls, placed: false } : null;
  const groups = guideRows(m.input, {
    platform: 'web',
    table: m.table,
    scrubMode: m.scrubMode,
    swapSticks: m.remap?.swapSticks === true,
    steer: m.steer,
    duoFoldSeen: false,
  })
    .map(
      (g) => `<h3 class="controls-h3">${g.group === 'play' ? 'Play' : 'Game'}</h3>
          <ul class="controls-rows">${g.rows.map((r) => guideRowHtml(r, m, t, draw)).join('')}</ul>`
    )
    .join('');
  // A panel whose row is not drawn here (another section's) shows at the top of the section.
  const strayPanel = m.remap?.panel && m.remap.panel.kind !== 'reset' && m.remap.panel.kind !== 'preset' && !draw?.placed ? remapPanelHtml(m, t) : '';
  const custom = m.remap && cls && isCustomized(m.table, m.remap.defaults, cls) ? '<p class="controls-custom-line"><span class="pill-badge controls-custom">Custom</span></p>' : '';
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
        ${strayPanel}
        <h3 class="controls-h3">How to play</h3>
        ${custom}
        ${m.input === 'touch' ? touchPictureHtml() : ''}
        <button type="button" id="btn-controls-tutorial" class="btn btn-sm">Play the tutorial again</button>
        ${groups}
        ${m.input === 'touch' ? `<p class="controls-note">${TOUCH_POINTER}</p>` : ''}
        ${optionsHtml(m, t)}
        ${m.remap ? remapResetsHtml(m, cls, t) : ''}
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
 * The connection toast to show now, or null (K5). The controller toast names the button that opens the
 * Controls screen, `viewLabel` (the label of the first controller slot of the Controls action in the live
 * table: View, Create, − or "left menu button" by family since 2.12), and points to Pause when the table
 * gives it none (DESIGN-212 §3.4). The keyboard toast is only for touch-first devices. Each line is
 * translated whole with `t`, then filled (A38). Twin: `ConnectionToast.text` (IOSKeyboard.swift).
 */
export function connectionToast(
  kind: 'pad' | 'keys',
  c: ConnectionToastContext,
  viewLabel: string | null,
  t: (english: string) => string = (s) => s
): string | null {
  if (c.shown || c.controlsOpen || c.finale || c.capture) return null;
  if (kind === 'pad') {
    return viewLabel === null
      ? t('Controller connected. Controls are in Pause.')
      : fillLabels(t('Controller connected. Press {0} to see the controls.'), [viewLabel]);
  }
  return c.touchFirst ? t('Keyboard connected. Controls are in Pause.') : null;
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
