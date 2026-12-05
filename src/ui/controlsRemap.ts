// The web Controls screen's remap rules that are not the model's (slice 2.7): what an edited table
// stores as overrides, which inputs "Choose from a list…" offers, whether a section is customised,
// what Reset all changes, and the words for a refusal. The model's own rules (validate, edits, the
// effective table) are controlBindings.ts, twinned with the native app.

import {
  type BindingClass,
  type BindingTable,
  type BindingWarning,
  CONTROL_ACTIONS,
  CONTROL_KEY_ROWS,
  type ControlActionName,
  type ControlChanges,
  controlDefaults,
  type ControlPreset,
  type RefusalReason,
  validateBinding,
} from '../engine/controls/controlBindings';

const ACTIONS: readonly ControlActionName[] = CONTROL_ACTIONS.map((a) => a.name);

const same = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((t, i) => t === b[i]);

/**
 * The overrides to store for one class after an edit: an action whose slots differ from the defaults
 * is listed with its slots (it replaces them), any other is dropped (null). Every action that differs
 * is listed, so the effective table gives the edited table back.
 */
export function overridesFor(table: BindingTable, defaults: BindingTable, cls: BindingClass): Partial<Record<ControlActionName, string[] | null>> {
  const out: Partial<Record<ControlActionName, string[] | null>> = {};
  for (const a of ACTIONS) out[a] = same(table[cls][a], defaults[cls][a]) ? null : [...table[cls][a]];
  return out;
}

/** A section shows "Custom" when any of its actions differs from the defaults. */
export function isCustomized(table: BindingTable, defaults: BindingTable, cls: BindingClass): boolean {
  return ACTIONS.some((a) => !same(table[cls][a], defaults[cls][a]));
}

/** One row differs from its defaults ("Reset this row" shows). */
export function rowCustomized(table: BindingTable, defaults: BindingTable, cls: BindingClass, action: ControlActionName): boolean {
  return !same(table[cls][action], defaults[cls][action]);
}

const KBM_TOKENS: readonly string[] = [...CONTROL_KEY_ROWS.map((r) => `k:${r.hid}`), 'm:0', 'm:1', 'm:2', 'm:3', 'm:4'];
const PAD_TOKENS: readonly string[] = Array.from({ length: 17 }, (_, i) => `p:${i}`);

/**
 * "Choose from a list…" (A38): every input of the class that validate accepts for the action and the
 * action does not already have, in table order. Esc shows only for Pause; Tab, Ctrl, Caps Lock, the
 * left button, Mouse 4 and 5 and Guide never show.
 */
export function listTokens(table: BindingTable, defaults: BindingTable, action: ControlActionName, cls: BindingClass): string[] {
  return (cls === 'kbm' ? KBM_TOKENS : PAD_TOKENS).filter((token) => {
    const v = validateBinding(table, defaults, { platform: 'web', action, cls, token, mode: 'change' });
    return v.status !== 'refused' && v.status !== 'duplicate';
  });
}

/**
 * Reset all controls: every binding and every control option back to the default. The layout notice
 * and the Full Keyboard Access offer are not control options, and fields this version does not know
 * are kept. The keyboard scrub mode goes back to the default for the defaults version: a repaired hold
 * with no scrubModeChosen (never "auto", which would read as a choice), and the controller's mode is
 * removed, so it holds again (DESIGN-212 §2.2 rule 6, §2.2a).
 */
export const RESET_ALL_CHANGES: ControlChanges = {
  kbm: null,
  pad: null,
  preset: 'lsemi',
  scrubMode: 'hold',
  scrubModeChosen: null,
  scrubModeBeforeAuto: 'hold',
  padScrubMode: null,
  padScrubModeBeforeAuto: null,
  flossMode: 'tap',
  surgeMode: 'press',
  swapSticks: false,
  padGlyphs: 'auto',
};

/** A refusal's sentence, before translation: `{0}` is the action (needsOne) or the key. */
export function refusalTemplate(reason: RefusalReason, cls: BindingClass): string {
  if (reason === 'needsOne') return cls === 'pad' ? '{0} needs at least one button.' : '{0} needs at least one key.';
  if (reason === 'globalReserved') return "{0} can't be used for Mute or Full screen.";
  return "{0} can't be used.";
}

// ---------------------------------------------------------------- DESIGN-212 lane P

/** The three actions the Right-hand keys preset places, left to right (§4.1, §6). */
export const PRESET_ACTIONS = ['floss', 'surge', 'scan'] as const satisfies readonly ControlActionName[];

/** The preset choices in order; their names are the live key labels, joined in code (no translatable text). */
export const PRESET_CHOICES: readonly ControlPreset[] = ['lsemi', 'jkl'];

/** The keys a preset places for Floss, Surge and Scan (its first slots), left to right. */
export function presetTokens(preset: ControlPreset): string[] {
  const d = controlDefaults(preset, 'web');
  return PRESET_ACTIONS.map((a) => d.kbm[a][0]);
}

/** The preset the defaults in force come from (InputManager builds them from the stored preset). */
export function presetOfDefaults(defaults: BindingTable): ControlPreset {
  const jkl = presetTokens('jkl');
  return PRESET_ACTIONS.every((a, i) => defaults.kbm[a][0] === jkl[i]) ? 'jkl' : 'lsemi';
}

/** Floss, Surge or Scan has keys of the player's own: choosing a preset asks first, since it clears them (§5.5). */
export function presetReplacesOwnKeys(table: BindingTable, defaults: BindingTable): boolean {
  return PRESET_ACTIONS.some((a) => rowCustomized(table, defaults, 'kbm', a));
}

/** The change a preset choice stores: the preset, and Floss, Surge and Scan back to its keys (§5.5). */
export function presetChanges(preset: ControlPreset): ControlChanges {
  return { preset, kbm: { floss: null, surge: null, scan: null } };
}

/**
 * Whether a binding's warning is shown before it is placed (§5.2, §6): Shift and Enter everywhere, Space
 * only on a Mac (Full Keyboard Access takes it there). Native twin: `ControlsRemap.showsWarning`.
 */
export function remapWarningShown(warning: BindingWarning | undefined, onMac: boolean): boolean {
  return warning === 'shift' || warning === 'enter' || (warning === 'space' && onMac);
}
