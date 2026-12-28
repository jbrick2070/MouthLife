// The web's legends from the live table (DESIGN §2.9, §2.10, §2.13 "Legends and prompts"; slice
// 2.3c): the HUD's hotkey bar, button labels, callouts, hints, goal line and Zip prompt, and the
// tutorial's keycaps. A legend shows the slot `legendSlot` picks for the legend scheme; a key's label
// comes from the layout (webKeyLabels) or the US table, a controller button's from the family table
// (K10). No key or button name is written into a sentence: each template is translated whole and
// then filled (A38), and the special key names are translated as names. With the legacy table, US
// labels and an Xbox pad every line reads exactly as it did before 2.3c.

import type { TutorialInputScheme, TutorialKeyRef } from '../config/tutorial';
import {
  type BindingTable,
  CONTROLS_DEFAULTS_VERSION,
  CONTROLS_STORAGE_KEY,
  type ControlActionName,
  type ControlsDefaultsVersion,
  controlDefaults,
  effectiveTable,
  parseControlModel,
  type ScrubMode,
} from '../engine/controls/controlBindings';
import { fillLabels, keyLabel, type LegendScheme, legendSlot, MOUSE_LABELS, SPECIAL_KEY_LABELS } from '../engine/controls/controlLegend';
import { rightClickFallsBackToFloss } from '../engine/rightClickFloss';
import { familyFromGamepadId, type PadFamily, type PadHost, padTokenGlyph, resolvePadFamily } from '../engine/controls/padGlyphs';

const identity = (s: string): string => s;

// ---------------------------------------------------------------- names to translate

/**
 * Key and mouse names, and the spoken names (§2.9, F18). Listed here so the string list picks them
 * up; tests check this list against controlLegend's tables. Arrows are symbols and stay as they are.
 */
export const KEY_NAME_STRINGS: readonly string[] = [
  'Space',
  'Esc',
  'Enter',
  'Tab',
  'Left Shift',
  'Right Shift',
  'Left-click',
  'Right-click',
  'Middle click',
  'Mouse 4',
  'Mouse 5',
  'Semicolon',
  'Quote',
  'Left Arrow',
  'Right Arrow',
  'Up Arrow',
  'Down Arrow',
  'Escape',
];

/** The glyph table's words (K10): printed for some families, spoken for all. */
export const PAD_NAME_STRINGS: readonly string[] = [
  'Left bumper',
  'Right bumper',
  'Left trigger',
  'Right trigger',
  'View',
  'Menu',
  'Left stick press',
  'Right stick press',
  'Cross',
  'Circle',
  'Square',
  'Triangle',
  'Create',
  'Options',
  'Minus',
  'Plus',
  'bottom face button',
  'right face button',
  'left face button',
  'top face button',
  'left menu button',
  'right menu button',
  'D-pad up',
  'D-pad down',
  'D-pad left',
  'D-pad right',
];

/** The tutorial's keycap for the move stick: the left one, or the right one with Swap sticks on (DESIGN-212 §6). */
const MOVE_STICK = { left: 'L-Stick', right: 'R-Stick' } as const;

// ---------------------------------------------------------------- the web's sources

/** The page's storage, or null where the browser blocks site data (naming `localStorage` throws there). */
function pageStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The stored controls model's table in force: the v2 defaults since 2.12 (for the chosen preset), the player's own changes, plus Left Shift. */
export function webControlTable(storage: Pick<Storage, 'getItem'> | null = pageStorage()): BindingTable {
  return effectiveTable(parseControlModel(readRaw(storage)), 'web', CONTROLS_DEFAULTS_VERSION);
}

/**
 * The scrub mode in force for a How to Play scheme (DESIGN-212 G1), from the same stored value the
 * table comes from: the controller's for `pad`, the keyboard and mouse one otherwise (touch and mouse
 * cards do not read it). Native twin: `TutorialView`'s `scrubModes`.
 */
export function webScrubMode(
  scheme: TutorialInputScheme,
  storage: Pick<Storage, 'getItem'> | null = pageStorage(),
  version: ControlsDefaultsVersion = CONTROLS_DEFAULTS_VERSION,
): ScrubMode {
  const model = parseControlModel(readRaw(storage), version);
  return scheme === 'pad' ? model.padScrubMode : model.scrubMode;
}

/**
 * The stored Swap sticks (the value the stage plays with), for the How to Play move keycap. Native twin:
 * `StageLegend.storedSwapSticks`.
 */
export function webSwapSticks(storage: Pick<Storage, 'getItem'> | null = pageStorage()): boolean {
  return parseControlModel(readRaw(storage)).swapSticks;
}

function readRaw(storage: Pick<Storage, 'getItem'> | null): string | null {
  try {
    return storage?.getItem(CONTROLS_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

/** Which defaults a host's family falls back to (K10 item 6). */
export function webPadHost(nav: { userAgent?: string } | undefined): PadHost {
  const ua = nav?.userAgent ?? '';
  if (/Electron\//.test(ua)) return 'electron';
  if (/Android/.test(ua)) return 'android';
  if (/Windows/.test(ua)) return 'windows';
  if (/Macintosh|Mac OS X|iPhone|iPad/.test(ua)) return 'apple';
  return 'other';
}

let lastSeenFamily: PadFamily | null = null;
/** The stored glyph choice, parsed again only when the stored value changes (the HUD asks at 10 Hz). */
let glyphsRaw: string | null | undefined;
let glyphsChoice: ReturnType<typeof parseControlModel>['padGlyphs'] = 'auto';

function storedPadGlyphs(storage: Pick<Storage, 'getItem'> | null) {
  const raw = readRaw(storage);
  if (raw !== glyphsRaw) {
    glyphsRaw = raw;
    glyphsChoice = parseControlModel(raw).padGlyphs;
  }
  return glyphsChoice;
}

/** The glyph family: the stored choice, else the connected pad's, else the last seen, else the host's. */
export function webPadFamily(pad: { id: string; mapping: string } | null, storage: Pick<Storage, 'getItem'> | null = pageStorage()): PadFamily {
  const detected = pad ? familyFromGamepadId(pad.id, pad.mapping) : null;
  if (detected) lastSeenFamily = detected;
  return resolvePadFamily({
    choice: storedPadGlyphs(storage),
    detected,
    lastSeen: lastSeenFamily,
    host: webPadHost(typeof navigator === 'undefined' ? undefined : navigator),
  });
}

// ---------------------------------------------------------------- context

export interface LegendContext {
  /** The table legends read, with the legacy right-click Floss added as a slot when it is in force. */
  table: BindingTable;
  scheme: LegendScheme;
  family: PadFamily;
  /** Printed labels for printable keys (webKeyLabels). */
  labels: Readonly<Record<string, string>>;
  /** Right-click Flosses (bound, or the legacy fallback while nothing else holds it). */
  rightClickFlosses: boolean;
  /** Translates a whole template or a name (the page passes uiTranslator.t). */
  t: (english: string) => string;
}

export function legendContext(p: {
  table: BindingTable;
  scheme: LegendScheme;
  family: PadFamily;
  labels?: Readonly<Record<string, string>>;
  /** The defaults in force, for the right-click fallback (InputManager's rule); missing reads this version's. */
  defaults?: BindingTable;
  t?: (english: string) => string;
}): LegendContext {
  const kbm = p.table.kbm;
  const bound = kbm.floss.includes('m:2');
  const rightClickFlosses = bound || rightClickFallsBackToFloss(p.table, p.defaults ?? controlDefaults(CONTROLS_DEFAULTS_VERSION === 'v2' ? 'lsemi' : 'legacy', 'web'));
  const table = rightClickFlosses && !bound ? { ...p.table, kbm: { ...kbm, floss: [...kbm.floss, 'm:2'] } } : p.table;
  return { table, scheme: p.scheme, family: p.family, labels: p.labels ?? {}, rightClickFlosses, t: p.t ?? identity };
}

/** A token's printed label: a controller button from the family table, a key or mouse button by name or layout. */
export function tokenLabel(token: string, ctx: Pick<LegendContext, 'family' | 'labels' | 't'>): string {
  if (token.startsWith('p:')) {
    const glyph = padTokenGlyph(ctx.family, token);
    return glyph ? ctx.t(glyph.label) : token;
  }
  const named = SPECIAL_KEY_LABELS[token] ?? MOUSE_LABELS[token];
  if (named) return ctx.t(named);
  return keyLabel(token, ctx.labels) ?? token;
}

/** The label a legend shows for an action in the context's scheme, or null when it has no slot. */
export function actionLabel(action: ControlActionName, ctx: LegendContext): string | null {
  const slot = legendSlot(action, ctx.scheme, ctx.table);
  return slot === null ? null : tokenLabel(slot, ctx);
}

/** An action's keyboard slots in the locale's list form ("Esc or P"), or null with none. */
export function bindingList(action: ControlActionName, ctx: LegendContext): string | null {
  const labels = ctx.table.kbm[action].map((t) => tokenLabel(t, ctx));
  if (labels.length === 0) return null;
  const or = ctx.t('{0} or {1}');
  return labels.reduce((acc, label) => fillLabels(or, [acc, label]));
}

/** The four move keys in Up, Left, Down, Right order ("WASD"; "↑←↓→" for the arrows scheme). */
export function moveKeysLabel(ctx: LegendContext): string {
  const dirs: ControlActionName[] = ['moveUp', 'moveLeft', 'moveDown', 'moveRight'];
  const arrow = (t: string) => /^k:(79|80|81|82)$/.test(t);
  const picks = dirs.map((d) => {
    const slots = ctx.table.kbm[d];
    return (ctx.scheme === 'arrows' ? slots.find(arrow) : slots.find((t) => !arrow(t))) ?? slots[0] ?? null;
  });
  const labels = picks.map((t) => (t === null ? '' : tokenLabel(t, ctx)));
  return labels.every((l) => [...l].length <= 1) ? labels.join('') : labels.filter(Boolean).join(' ');
}

const notSet = (ctx: LegendContext) => ctx.t('Not set');
const label = (action: ControlActionName, ctx: LegendContext) => actionLabel(action, ctx) ?? notSet(ctx);
/** The keyboard label of an action for lines that always name a key (the first-dive hint). */
const keyboardLabel = (action: ControlActionName, ctx: LegendContext) =>
  actionLabel(action, ctx.scheme === 'pad' ? { ...ctx, scheme: 'wasd' } : ctx) ?? notSet(ctx);

// ---------------------------------------------------------------- the HUD's lines

/** The hotkey bar's move pill: keys and scrub, or the controller's buttons, by the legend scheme. */
export function hudMoveHint(ctx: LegendContext, scrubMode: 'hold' | 'auto'): string {
  const t = ctx.t;
  if (ctx.scheme === 'pad') {
    const rest = [label('floss', ctx), label('surge', ctx), label('scan', ctx), label('pause', ctx)];
    return scrubMode === 'auto'
      ? fillLabels(t('🎮 Stick: Scrubs while you move • {0} Floss • {1} Surge • {2} Scan • {3} Pause'), rest)
      : fillLabels(t('🎮 Stick + {0}: Scrub • {1} Floss • {2} Surge • {3} Scan • {4} Pause'), [label('scrub', ctx), ...rest]);
  }
  return scrubMode === 'auto'
    ? fillLabels(t('{0}: Scrubs while you move'), [moveKeysLabel(ctx)])
    : fillLabels(t('{0} + Click/{1}: Scrub'), [moveKeysLabel(ctx), label('scrub', ctx)]);
}

/** "[F] Full Screen", or null when Full screen has no key. */
export function hudFullscreenHint(ctx: LegendContext): string | null {
  const slot = legendSlot('fullscreen', ctx.scheme === 'pad' ? 'wasd' : ctx.scheme, ctx.table);
  return slot === null ? null : fillLabels(ctx.t('[{0}] Full Screen'), [tokenLabel(slot, ctx)]);
}

/** The desktop Floss button. */
export function deskFlossText(ctx: LegendContext): string {
  if (ctx.scheme !== 'pad' && ctx.rightClickFlosses) {
    const keys = ctx.table.kbm.floss.filter((t) => t !== 'm:2');
    const slot = legendSlot('floss', ctx.scheme === 'wasdMouse' ? 'wasd' : ctx.scheme, { ...ctx.table, kbm: { ...ctx.table.kbm, floss: keys } });
    if (slot !== null) return fillLabels(ctx.t('🧵 Floss & Zip [Right-Click / {0}]'), [tokenLabel(slot, ctx)]);
  }
  return fillLabels(ctx.t('🧵 Floss & Zip [{0}]'), [label('floss', ctx)]);
}

/** The desktop Surge button: its fill, or ready. */
export function deskSurgeText(ctx: LegendContext, pct: number | 'ready'): string {
  return pct === 'ready'
    ? fillLabels(ctx.t('🌊 FLUORIDE SURGE READY! [{0}]'), [label('surge', ctx)])
    : fillLabels(ctx.t('🌊 Fluoride Surge ({0}%) [{1}]'), [String(pct), label('surge', ctx)]);
}

/** The desktop Scan button, with the seconds left while the dye shows. */
export function deskScanText(ctx: LegendContext, sec: number): string {
  return sec > 0
    ? fillLabels(ctx.t('🔍 Dye Bio-Scan ({0}s) [{1}]'), [String(sec), label('scan', ctx)])
    : fillLabels(ctx.t('🔍 Dye Bio-Scan [{0}]'), [label('scan', ctx)]);
}

export function surgeReadyCallout(ctx: LegendContext): string {
  return fillLabels(ctx.t('🌊 Surge Ready! [{0}]'), [label('surge', ctx)]);
}

// The burst already names the acid. The second line gives the next move.
export function reefBurstAction(ctx: LegendContext, touch: boolean): string {
  return touch
    ? ctx.t('Touch a spring or use Surge.')
    : fillLabels(ctx.t('Touch a spring or use Surge [{0}].'), [label('surge', ctx)]);
}

export function acidPoolHint(ctx: LegendContext, reef = false): string {
  if (reef) return fillLabels(ctx.t('Acid! Touch a spring or use Surge [{0}].'), [label('surge', ctx)]);
  return fillLabels(ctx.t('🌺 Acid pool! Touch a Miswak Spring or fire Surge [{0}] to add fluoride.'), [label('surge', ctx)]);
}

/** The first-dive hint for keyboard players (touch screens have their own line). */
export function firstDiveHint(ctx: LegendContext): string {
  const keys = ctx.scheme === 'pad' || ctx.scheme === 'wasdMouse' ? { ...ctx, scheme: 'wasd' as const } : ctx;
  return fillLabels(ctx.t('🕹️ Drag on the tooth (or {0} + {1}) to scrub • {2} / 🧵 Floss cleans the narrow gaps!'), [
    moveKeysLabel(keys),
    keyboardLabel('scrub', keys),
    keyboardLabel('floss', { ...keys, table: { ...keys.table, kbm: { ...keys.table.kbm, floss: keys.table.kbm.floss.filter((t) => t !== 'm:2') } } }),
  ]);
}

export function surgeFullHint(ctx: LegendContext): string {
  return fillLabels(ctx.t('🌊 Surge is full! Press {0} or tap Surge to blast a fluoride wave.'), [label('surge', ctx)]);
}

/** The Zip prompt in range, on a screen with keys or a controller. */
export function zipReadyText(ctx: LegendContext): string {
  return fillLabels(ctx.t('🧵 {0} to Zip!'), [label('floss', ctx)]);
}

/** The labels the goal line inserts (`computeObjectiveBreadcrumb`). */
export function objectiveKeys(ctx: LegendContext): { floss: string; surge: string } {
  return { floss: label('floss', ctx), surge: label('surge', ctx) };
}

/** The mute buttons' accessibility label and tooltip: the keys from the table, dropped when none. */
export function muteButtonLabel(ctx: LegendContext): string {
  const keys = bindingList('mute', ctx);
  return keys === null ? ctx.t('Toggle Sound') : fillLabels(ctx.t('Toggle Sound ({0})'), [keys]);
}

/** The HUD pause button's accessibility label and tooltip. */
export function pauseButtonLabel(ctx: LegendContext): string {
  const keys = bindingList('pause', ctx);
  return keys === null ? ctx.t('Pause Game') : fillLabels(ctx.t('Pause Game ({0})'), [keys]);
}

// ---------------------------------------------------------------- the tutorial

/**
 * The keycaps for a tutorial line: move is the four keys (or the stick that moves: "R-Stick" with Swap
 * sticks on; the caller passes the stored value, F5.4), the rest the legend's slot.
 */
export function tutorialKeycaps(refs: readonly TutorialKeyRef[], scheme: 'keys' | 'pad', ctx: LegendContext, swapSticks: boolean): string[] {
  const c: LegendContext = { ...ctx, scheme: scheme === 'pad' ? 'pad' : 'wasd' };
  const out: string[] = [];
  for (const ref of refs) {
    if (ref === 'move') {
      if (scheme === 'pad') out.push(ctx.t(swapSticks ? MOVE_STICK.right : MOVE_STICK.left));
      else
        for (const d of ['moveUp', 'moveLeft', 'moveDown', 'moveRight'] as const) {
          const slot = c.table.kbm[d].find((t) => !/^k:(79|80|81|82)$/.test(t)) ?? c.table.kbm[d][0];
          if (slot) out.push(tokenLabel(slot, c));
        }
      continue;
    }
    const kbmOnly = scheme === 'keys' && ref === 'floss' ? { ...c, table: { ...c.table, kbm: { ...c.table.kbm, floss: c.table.kbm.floss.filter((t) => t !== 'm:2') } } } : c;
    const l = actionLabel(ref, kbmOnly);
    if (l !== null) out.push(l);
  }
  return out;
}

// ---------------------------------------------------------------- the page's current context

interface LegendSources {
  table: () => BindingTable;
  scheme: () => LegendScheme;
  family: () => PadFamily;
  labels: () => Readonly<Record<string, string>>;
  t: (english: string) => string;
}

let sources: LegendSources | null = null;

/** main.ts hands over where the live table, scheme, family and labels come from, once. */
export function configureLegendSources(s: LegendSources): void {
  sources = s;
}

/** The legend context right now (legacy defaults, US labels and the host's family before main.ts configures it). */
export function currentLegendContext(): LegendContext {
  if (!sources) return legendContext({ table: webControlTable(), scheme: 'wasd', family: webPadFamily(null) });
  return legendContext({ table: sources.table(), scheme: sources.scheme(), family: sources.family(), labels: sources.labels(), t: sources.t });
}
