// Legends and key labels (DESIGN §2.9, §2.10; twin:
// native-apple/Sources/MouthLifeCore/Controls/ControlLegend.swift), pinned by
// tests/fixtures/controlBindings.json, legend and labels.
//
// Which slot a legend shows for an action, and the printed and spoken label of a token. Labels here
// are English; the UI translates the special-key names and the spoken names through the catalogs.
// Printable keys come from the platform's layout (2.3c, 2.5) or are learned; this module holds the
// US fallback and the learning rule.

import { type BindingTable, CONTROL_KEY_ROWS, type ControlActionName } from './controlBindings';

export type LegendScheme = 'pad' | 'arrows' | 'wasdMouse' | 'wasd';

export interface LegendInputs {
  /** The last gameplay input came from the controller. */
  lastGameplayFromPad: boolean;
  /** The last move token was an arrow key. */
  lastMoveWasArrow: boolean;
  /** When a mouse button or drag last happened (ms), or null. */
  lastPointerMs: number | null;
  nowMs: number;
}

/** A mouse button or drag within this long makes the legend show mouse slots first. */
export const LEGEND_POINTER_WINDOW_MS = 10_000;

export function legendScheme(i: LegendInputs): LegendScheme {
  if (i.lastGameplayFromPad) return 'pad';
  if (i.lastMoveWasArrow) return 'arrows';
  if (i.lastPointerMs !== null && i.nowMs - i.lastPointerMs <= LEGEND_POINTER_WINDOW_MS) return 'wasdMouse';
  return 'wasd';
}

const tok = (hids: number[]) => new Set(hids.map((h) => `k:${h}`));
/** J K L ; ' U I O P H N M , . / */
export const RIGHT_HAND = tok([13, 14, 15, 51, 52, 24, 12, 18, 19, 11, 17, 16, 54, 55, 56]);
/** Q E R T F G Z X C V 1–5 */
export const LEFT_HAND = tok([20, 8, 21, 23, 9, 10, 29, 27, 6, 25, 30, 31, 32, 33, 34]);

/**
 * The token a legend shows for an action: the first slot in the scheme's preferred cluster, else
 * the first slot; null when the action has none ("Not set").
 */
export function legendSlot(action: ControlActionName, scheme: LegendScheme, table: BindingTable): string | null {
  const slots = scheme === 'pad' ? table.pad[action] : table.kbm[action];
  const prefer: ((t: string) => boolean)[] =
    scheme === 'pad'
      ? []
      : scheme === 'wasd'
        ? [(t) => RIGHT_HAND.has(t)]
        : scheme === 'wasdMouse'
          ? [(t) => t.startsWith('m:'), (t) => LEFT_HAND.has(t)]
          : [(t) => LEFT_HAND.has(t)];
  for (const p of prefer) {
    const hit = slots.find(p);
    if (hit) return hit;
  }
  return slots[0] ?? null;
}

// ---------------------------------------------------------------- labels

/** Special keys, from one table (translated by the UI). Arrows are symbols. */
export const SPECIAL_KEY_LABELS: Readonly<Record<string, string>> = {
  'k:44': 'Space', 'k:41': 'Esc', 'k:40': 'Enter', 'k:43': 'Tab', 'k:225': 'Left Shift', 'k:229': 'Right Shift',
  'k:82': '↑', 'k:81': '↓', 'k:80': '←', 'k:79': '→',
};
export const MOUSE_LABELS: Readonly<Record<string, string>> = {
  'm:0': 'Left-click', 'm:1': 'Middle click', 'm:2': 'Right-click', 'm:3': 'Mouse 4', 'm:4': 'Mouse 5',
};
/** Spoken names for accessibility labels (F18); otherwise the printed label is spoken. */
export const SPOKEN_KEY_NAMES: Readonly<Record<string, string>> = {
  'k:51': 'Semicolon', 'k:52': 'Quote', 'k:80': 'Left Arrow', 'k:79': 'Right Arrow', 'k:82': 'Up Arrow', 'k:81': 'Down Arrow',
  'k:44': 'Space', 'k:41': 'Escape',
};

const US_NAMES = new Map<string, string>(CONTROL_KEY_ROWS.map((r) => [`k:${r.hid}`, r.name]));

/** The US label of a keyboard or mouse token, or null for a token this version does not know. */
export function usKeyLabel(token: string): string | null {
  return SPECIAL_KEY_LABELS[token] ?? MOUSE_LABELS[token] ?? US_NAMES.get(token) ?? null;
}

/**
 * The printed label: a special key's or mouse button's name, else the label learned from the layout,
 * else the US table.
 */
export function keyLabel(token: string, learned: Readonly<Record<string, string>> = {}): string | null {
  return SPECIAL_KEY_LABELS[token] ?? MOUSE_LABELS[token] ?? learned[token] ?? US_NAMES.get(token) ?? null;
}

/** The spoken name for a token's accessibility label. */
export function spokenKeyName(token: string, printed: string | null): string | null {
  return SPOKEN_KEY_NAMES[token] ?? printed;
}

/**
 * The label to learn from a key event (F17), or null: only with Shift, Alt and AltGraph up, only a
 * single printable character that is not Dead. Upper-cased only when that gives exactly one
 * character that lower-cases back to the key (so "ß" and Turkish "ı" stay as they are).
 */
export function learnKeyLabel(key: string, mods: { shift: boolean; alt: boolean; altGraph: boolean }): string | null {
  if (mods.shift || mods.alt || mods.altGraph) return null;
  if (key === 'Dead') return null;
  const chars = [...key];
  if (chars.length !== 1) return null;
  const cp = key.codePointAt(0) ?? 0;
  if (cp < 0x20 || (cp >= 0x7f && cp < 0xa0) || key.trim() === '') return null;
  const upper = key.toUpperCase();
  return [...upper].length === 1 && upper.toLowerCase() === key ? upper : key;
}

/** Fills `{0}`, `{1}`… in a (translated) template with labels. */
export function fillLabels(template: string, labels: readonly string[]): string {
  return template.replace(/\{(\d)\}/g, (m, i: string) => labels[Number(i)] ?? m);
}
