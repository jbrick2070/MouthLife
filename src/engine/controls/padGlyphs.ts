// Controller button names by family (DESIGN §2.9, K10; twin:
// native-apple/Sources/MouthLifeCore/Controls/PadGlyphs.swift), pinned by
// tests/fixtures/controlBindings.json, glyphs.
//
// One positional table, family × standard index 0–15. Tokens stay `p:<i>`: only the label changes,
// and bindings never move with the family (on a Switch pad the bottom button still Flosses, labelled
// B). PlayStation shapes and the generic face buttons have spoken names and never rely on colour; the
// generic face buttons are drawn as a four-dot diamond with one dot filled (`symbol`), never a letter.

import type { PadGlyphs } from './controlBindings';

export type PadFamily = 'xbox' | 'playstation' | 'nintendo' | 'generic';
export const PAD_FAMILIES: readonly PadFamily[] = ['xbox', 'playstation', 'nintendo', 'generic'];

export interface PadGlyph {
  /** Printed in legends, hints and toasts. */
  label: string;
  /** Read by screen readers. */
  spoken: string;
  /** What a drawing shows. */
  symbol: string;
}

const DPAD: [string, string][] = [['D-pad up', '↑'], ['D-pad down', '↓'], ['D-pad left', '←'], ['D-pad right', '→']];

function rows(entries: [label: string, spoken: string, symbol?: string][]): PadGlyph[] {
  return [...entries, ...DPAD.map(([s, sym]) => [s, s, sym] as [string, string, string])].map(([label, spoken, symbol]) => ({
    label,
    spoken,
    symbol: symbol ?? label,
  }));
}

export const PAD_GLYPH_TABLE: Readonly<Record<PadFamily, readonly PadGlyph[]>> = {
  xbox: rows([
    ['A', 'A'], ['B', 'B'], ['X', 'X'], ['Y', 'Y'], ['LB', 'Left bumper'], ['RB', 'Right bumper'],
    ['LT', 'Left trigger'], ['RT', 'Right trigger'], ['View', 'View'], ['Menu', 'Menu'],
    ['LS', 'Left stick press'], ['RS', 'Right stick press'],
  ]),
  playstation: rows([
    ['✕', 'Cross'], ['○', 'Circle'], ['□', 'Square'], ['△', 'Triangle'], ['L1', 'L1'], ['R1', 'R1'],
    ['L2', 'L2'], ['R2', 'R2'], ['Create', 'Create'], ['Options', 'Options'], ['L3', 'L3'], ['R3', 'R3'],
  ]),
  nintendo: rows([
    ['B', 'B'], ['A', 'A'], ['Y', 'Y'], ['X', 'X'], ['L', 'L'], ['R', 'R'], ['ZL', 'ZL'], ['ZR', 'ZR'],
    ['−', 'Minus'], ['+', 'Plus'], ['LS', 'Left stick press'], ['RS', 'Right stick press'],
  ]),
  generic: rows([
    ['bottom face button', 'bottom face button', 'diamond.bottom'],
    ['right face button', 'right face button', 'diamond.right'],
    ['left face button', 'left face button', 'diamond.left'],
    ['top face button', 'top face button', 'diamond.top'],
    ['L1', 'L1'], ['R1', 'R1'], ['L2', 'L2'], ['R2', 'R2'],
    ['left menu button', 'left menu button'], ['right menu button', 'right menu button'], ['L3', 'L3'], ['R3', 'R3'],
  ]),
};

/** The glyph for a standard index 0–15, or null. */
export function padGlyph(family: PadFamily, index: number): PadGlyph | null {
  return PAD_GLYPH_TABLE[family][index] ?? null;
}

/** The glyph for a `p:<i>` token, or null. */
export function padTokenGlyph(family: PadFamily, token: string): PadGlyph | null {
  const m = /^p:(\d{1,2})$/.exec(token);
  return m ? padGlyph(family, Number(m[1])) : null;
}

/**
 * The family from a web `Gamepad.id`, lower-cased, first match wins. Only standard-mapping pads are
 * detected; others are generic. A bare "Wireless Controller" with no vendor id is generic.
 */
export function familyFromGamepadId(id: string, mapping = 'standard'): PadFamily {
  if (mapping !== 'standard') return 'generic';
  const s = id.toLowerCase();
  if (/054c/.test(s) || /dualsense|dualshock|playstation|ps4|ps5/.test(s)) return 'playstation';
  if (/057e/.test(s) || /switch|joy-con|pro controller/.test(s)) return 'nintendo';
  if (/045e/.test(s) || /xbox|xinput/.test(s)) return 'xbox';
  return 'generic';
}

/** The family from a native `GCController.productCategory`. */
export function familyFromProductCategory(category: string): PadFamily {
  if (category === 'DualSense' || category === 'DualShock 4') return 'playstation';
  if (category === 'Xbox One') return 'xbox';
  if (/switch|joy-con/i.test(category)) return 'nintendo';
  return 'generic';
}

export type PadHost = 'windows' | 'electron' | 'android' | 'apple' | 'other';

/**
 * The family legends use: the manual choice, else the connected controller's, else the last one seen
 * this session, else xbox on Windows, Electron and Android and generic elsewhere.
 */
export function resolvePadFamily(p: { choice: PadGlyphs; detected: PadFamily | null; lastSeen: PadFamily | null; host: PadHost }): PadFamily {
  if (p.choice !== 'auto') return p.choice;
  if (p.detected) return p.detected;
  if (p.lastSeen) return p.lastSeen;
  return p.host === 'windows' || p.host === 'electron' || p.host === 'android' ? 'xbox' : 'generic';
}
