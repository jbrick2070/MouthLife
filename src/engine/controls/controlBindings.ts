// The physical key table shared with the native app (twin:
// native-apple/Sources/MouthLifeCore/Controls/ControlBindings.swift), pinned row for row by
// tests/fixtures/controlBindings.json. A key is its USB HID keyboard usage (decimal): the same
// number on every layout, read here from KeyboardEvent.code and on the Mac from NSEvent.keyCode
// (`macKeyCode`, Carbon's kVK value). Stored and compared as the token `k:<usage>`.

export interface ControlKeyRow {
  readonly name: string;
  readonly hid: number;
  readonly code: string;
  readonly macKeyCode: number;
}

const row = (name: string, hid: number, code: string, macKeyCode: number): ControlKeyRow => ({ name, hid, code, macKeyCode });

export const CONTROL_KEY_ROWS: readonly ControlKeyRow[] = [
  row('A', 4, 'KeyA', 0x00), row('B', 5, 'KeyB', 0x0b), row('C', 6, 'KeyC', 0x08),
  row('D', 7, 'KeyD', 0x02), row('E', 8, 'KeyE', 0x0e), row('F', 9, 'KeyF', 0x03),
  row('G', 10, 'KeyG', 0x05), row('H', 11, 'KeyH', 0x04), row('I', 12, 'KeyI', 0x22),
  row('J', 13, 'KeyJ', 0x26), row('K', 14, 'KeyK', 0x28), row('L', 15, 'KeyL', 0x25),
  row('M', 16, 'KeyM', 0x2e), row('N', 17, 'KeyN', 0x2d), row('O', 18, 'KeyO', 0x1f),
  row('P', 19, 'KeyP', 0x23), row('Q', 20, 'KeyQ', 0x0c), row('R', 21, 'KeyR', 0x0f),
  row('S', 22, 'KeyS', 0x01), row('T', 23, 'KeyT', 0x11), row('U', 24, 'KeyU', 0x20),
  row('V', 25, 'KeyV', 0x09), row('W', 26, 'KeyW', 0x0d), row('X', 27, 'KeyX', 0x07),
  row('Y', 28, 'KeyY', 0x10), row('Z', 29, 'KeyZ', 0x06), row('1', 30, 'Digit1', 0x12),
  row('2', 31, 'Digit2', 0x13), row('3', 32, 'Digit3', 0x14), row('4', 33, 'Digit4', 0x15),
  row('5', 34, 'Digit5', 0x17), row('6', 35, 'Digit6', 0x16), row('7', 36, 'Digit7', 0x1a),
  row('8', 37, 'Digit8', 0x1c), row('9', 38, 'Digit9', 0x19), row('0', 39, 'Digit0', 0x1d),
  row('Enter', 40, 'Enter', 0x24), row('Esc', 41, 'Escape', 0x35), row('Backspace', 42, 'Backspace', 0x33),
  row('Tab', 43, 'Tab', 0x30), row('Space', 44, 'Space', 0x31), row('-', 45, 'Minus', 0x1b),
  row('=', 46, 'Equal', 0x18), row('[', 47, 'BracketLeft', 0x21), row(']', 48, 'BracketRight', 0x1e),
  row('\\', 49, 'Backslash', 0x2a), row(';', 51, 'Semicolon', 0x29), row("'", 52, 'Quote', 0x27),
  row('`', 53, 'Backquote', 0x32), row(',', 54, 'Comma', 0x2b), row('.', 55, 'Period', 0x2f),
  row('/', 56, 'Slash', 0x2c), row('CapsLock', 57, 'CapsLock', 0x39), row('F1', 58, 'F1', 0x7a),
  row('F2', 59, 'F2', 0x78), row('F3', 60, 'F3', 0x63), row('F4', 61, 'F4', 0x76),
  row('F5', 62, 'F5', 0x60), row('F6', 63, 'F6', 0x61), row('F7', 64, 'F7', 0x62),
  row('F8', 65, 'F8', 0x64), row('F9', 66, 'F9', 0x65), row('F10', 67, 'F10', 0x6d),
  row('F11', 68, 'F11', 0x67), row('F12', 69, 'F12', 0x6f), row('Insert', 73, 'Insert', 0x72),
  row('Home', 74, 'Home', 0x73), row('PageUp', 75, 'PageUp', 0x74), row('Delete', 76, 'Delete', 0x75),
  row('End', 77, 'End', 0x77), row('PageDown', 78, 'PageDown', 0x79), row('Right', 79, 'ArrowRight', 0x7c),
  row('Left', 80, 'ArrowLeft', 0x7b), row('Down', 81, 'ArrowDown', 0x7d), row('Up', 82, 'ArrowUp', 0x7e),
  row('NumLock', 83, 'NumLock', 0x47), row('Num/', 84, 'NumpadDivide', 0x4b), row('Num*', 85, 'NumpadMultiply', 0x43),
  row('Num-', 86, 'NumpadSubtract', 0x4e), row('Num+', 87, 'NumpadAdd', 0x45), row('NumEnter', 88, 'NumpadEnter', 0x4c),
  row('Num1', 89, 'Numpad1', 0x53), row('Num2', 90, 'Numpad2', 0x54), row('Num3', 91, 'Numpad3', 0x55),
  row('Num4', 92, 'Numpad4', 0x56), row('Num5', 93, 'Numpad5', 0x57), row('Num6', 94, 'Numpad6', 0x58),
  row('Num7', 95, 'Numpad7', 0x59), row('Num8', 96, 'Numpad8', 0x5b), row('Num9', 97, 'Numpad9', 0x5c),
  row('Num0', 98, 'Numpad0', 0x52), row('Num.', 99, 'NumpadDecimal', 0x41), row('ISO§', 100, 'IntlBackslash', 0x0a),
  row('Num=', 103, 'NumpadEqual', 0x51), row('IntlRo', 135, 'IntlRo', 0x5e), row('IntlYen', 137, 'IntlYen', 0x5d),
  row('Lang1', 144, 'Lang1', 0x68), row('Lang2', 145, 'Lang2', 0x66), row('LCtrl', 224, 'ControlLeft', 0x3b),
  row('LShift', 225, 'ShiftLeft', 0x38), row('LAlt', 226, 'AltLeft', 0x3a), row('LMeta', 227, 'MetaLeft', 0x37),
  row('RCtrl', 228, 'ControlRight', 0x3e), row('RShift', 229, 'ShiftRight', 0x3c), row('RAlt', 230, 'AltRight', 0x3d),
  row('RMeta', 231, 'MetaRight', 0x36),
];

const byCode = new Map(CONTROL_KEY_ROWS.map((r) => [r.code, r]));
const byHid = new Map(CONTROL_KEY_ROWS.map((r) => [r.hid, r]));

/** The HID usage a `KeyboardEvent.code` names, or null for a key outside the table. */
export function hidFromCode(code: string): number | null {
  return byCode.get(code)?.hid ?? null;
}

export function codeFromHid(hid: number): string | null {
  return byHid.get(hid)?.code ?? null;
}

export function macKeyCodeFromHid(hid: number): number | null {
  return byHid.get(hid)?.macKeyCode ?? null;
}

export function hidToken(hid: number): string {
  return `k:${hid}`;
}

// ---------------------------------------------------------------- settings (mouthlife.controls.v1)
//
// This device's controls settings, kept beside the other comfort settings in localStorage (the app
// keeps the same JSON in UserDefaults, on the Mac only for now). Never in the save, a Sync Code or
// the backup file. Frozen: the key, `v: 1`, the scrubMode values and HID tokens (`k:225`).
// Ship 1 owns only `scrubMode` and Left Shift in `kbm.scrub`. Every write is read-modify-write: fields this version does not know
// are kept as they were, and nothing is written until the player changes a setting.

export const CONTROLS_STORAGE_KEY = 'mouthlife.controls.v1';

export type ScrubMode = 'hold' | 'toggle' | 'auto';
const SCRUB_MODES: readonly ScrubMode[] = ['hold', 'toggle', 'auto'];

export interface ControlSettings {
  scrubMode: ScrubMode;
  /** "Scrub automatically while moving": scrubMode is auto. */
  scrubWhileMoving: boolean;
  /** "Also scrub with Left Shift" (slice 1.5): kbm.scrub lists k:225. */
  scrubWithLeftShift: boolean;
}

/** Left Shift's token, and Scrub's default keyboard slots (Space). */
const LEFT_SHIFT_TOKEN = 'k:225';
const DEFAULT_KBM_SCRUB: readonly string[] = ['k:44'];

const plainObject = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

/** kbm.scrub when it is a list (its entries are kept as they are), else null. */
function kbmScrub(obj: Record<string, unknown> | null): unknown[] | null {
  const scrub = plainObject(obj?.kbm)?.scrub;
  return Array.isArray(scrub) ? scrub : null;
}

const asScrubMode = (value: unknown): ScrubMode | null =>
  typeof value === 'string' && (SCRUB_MODES as readonly string[]).includes(value) ? (value as ScrubMode) : null;

/** The stored object when it is a version-1 object, or null (missing, not JSON, not an object, other version). */
function storedObject(raw: string | null): Record<string, unknown> | null {
  if (raw === null || raw === '') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;
  return obj.v === 1 ? obj : null;
}

/** The defaults version: today's (legacy) until slice 2.12 switches both editions to v2. */
export type ControlsDefaultsVersion = 'legacy' | 'v2';

/** The keyboard and mouse scrub mode a player who never chose one plays with (DESIGN-212 §2.2): hold under legacy, auto under v2. */
export function defaultScrubMode(version: ControlsDefaultsVersion): ScrubMode {
  return version === 'v2' ? 'auto' : 'hold';
}

/**
 * The keyboard and mouse scrub mode in force (DESIGN-212 §2.2; twin: `ControlSettings.scrubModeInForce`).
 * A stored toggle or auto is kept (only a deliberate writer stores them). A stored hold counts only with
 * `scrubModeChosen` the JSON boolean true, because every generic write also stores a repaired hold;
 * anything else is the version's default. `obj` is the stored version-1 object, or null.
 */
export function scrubModeInForce(obj: Record<string, unknown> | null, version: ControlsDefaultsVersion = CONTROLS_DEFAULTS_VERSION): ScrubMode {
  const m = asScrubMode(obj?.scrubMode);
  if (m === 'toggle' || m === 'auto') return m;
  if (m === 'hold' && obj?.scrubModeChosen === true) return 'hold';
  return defaultScrubMode(version);
}

/**
 * The controller's scrub mode in force (DESIGN-212 §2.2a; twin: `ControlModel.padScrubModeInForce`): the
 * stored `padScrubMode` when it is valid, else hold, under both versions. No generic write repairs it.
 */
export function padScrubModeInForce(obj: Record<string, unknown> | null): ScrubMode {
  return asScrubMode(obj?.padScrubMode) ?? 'hold';
}

/** Turning auto off goes back to the saved mode when it is hold or toggle, else to hold. */
function modeBeforeAuto(value: unknown): ScrubMode {
  const before = asScrubMode(value);
  return before && before !== 'auto' ? before : 'hold';
}

/**
 * Reads a stored value (null when the key is missing), repairing what is wrong in it. `scrubMode` is the
 * keyboard and mouse mode in force for the defaults version (`scrubModeInForce`).
 */
export function parseControlSettings(raw: string | null, version: ControlsDefaultsVersion = CONTROLS_DEFAULTS_VERSION): ControlSettings {
  const obj = storedObject(raw);
  const scrubMode = scrubModeInForce(obj, version);
  return {
    scrubMode,
    scrubWhileMoving: scrubMode === 'auto',
    scrubWithLeftShift: kbmScrub(obj)?.includes(LEFT_SHIFT_TOKEN) ?? false,
  };
}

/**
 * The value to store after turning auto-scrub on or off (the keyboard and mouse mode: Settings' row and
 * the Mac pause card). Turning it off goes back to the stored `scrubModeBeforeAuto` when it is hold or
 * toggle, else to hold. The current mode is the one in force for `version`, and the choice is marked
 * with `scrubModeChosen: true` (DESIGN-212 §2.2, rule 1).
 */
export function withScrubWhileMoving(raw: string | null, on: boolean, version: ControlsDefaultsVersion = CONTROLS_DEFAULTS_VERSION): string {
  const obj: Record<string, unknown> = storedObject(raw) ?? { v: 1 };
  const current = scrubModeInForce(obj, version);
  let next: ScrubMode;
  if (on) next = 'auto';
  else if (current !== 'auto') next = current;
  else next = modeBeforeAuto(obj.scrubModeBeforeAuto);
  obj.scrubMode = next;
  obj.scrubModeChosen = true;
  return JSON.stringify(obj);
}

/**
 * The value to store after the toggleAutoScrub action (pad RB after 2.12; §2.7), by read-modify-write,
 * for the class of the token pressed (DESIGN-212 §2.2a): `kbm` (a key or mouse button bound to it)
 * toggles `scrubMode`, `pad` toggles the controller's `padScrubMode`. From auto, back to the saved mode
 * before auto (hold when it is missing or not hold or toggle, which is then kept as it was); otherwise the
 * mode in force is saved there and the mode becomes auto. The keyboard write is marked with
 * `scrubModeChosen: true`; the controller's needs no mark (no generic write repairs it). Everything else
 * is kept. Twin: `ControlSettings.withToggledAutoScrub`.
 */
export function withToggledAutoScrub(
  raw: string | null,
  version: ControlsDefaultsVersion = CONTROLS_DEFAULTS_VERSION,
  cls: BindingClass = 'kbm'
): string {
  const obj: Record<string, unknown> = storedObject(raw) ?? { v: 1 };
  if (cls === 'pad') {
    obj.scrubMode = asScrubMode(obj.scrubMode) ?? 'hold';
    const current = padScrubModeInForce(obj);
    if (current === 'auto') {
      obj.padScrubMode = modeBeforeAuto(obj.padScrubModeBeforeAuto);
    } else {
      obj.padScrubModeBeforeAuto = current;
      obj.padScrubMode = 'auto';
    }
    return JSON.stringify(obj);
  }
  const current = scrubModeInForce(obj, version);
  if (current === 'auto') {
    obj.scrubMode = modeBeforeAuto(obj.scrubModeBeforeAuto);
  } else {
    obj.scrubModeBeforeAuto = current;
    obj.scrubMode = 'auto';
  }
  obj.scrubModeChosen = true;
  return JSON.stringify(obj);
}

/**
 * The value to store after a choice on a "How buttons work" Scrub row (DESIGN-212 §2.2a): the Keyboard &
 * Mouse row writes `scrubMode` (Automatic through withScrubWhileMoving, saving the mode in force it
 * replaced), the Controller row writes `padScrubMode` (Automatic saves the controller mode it replaced).
 * Twin: `ControlsRemap.setScrubMode(_:cls:)`.
 */
export function withScrubModeChoice(
  raw: string | null,
  mode: ScrubMode,
  cls: BindingClass = 'kbm',
  version: ControlsDefaultsVersion = CONTROLS_DEFAULTS_VERSION
): string {
  if (cls === 'pad') {
    const current = padScrubModeInForce(storedObject(raw));
    if (mode === 'auto' && current !== 'auto') return withControlChanges(raw, { padScrubMode: 'auto', padScrubModeBeforeAuto: current });
    return withControlChanges(raw, { padScrubMode: mode });
  }
  if (mode !== 'auto') return withControlChanges(raw, { scrubMode: mode });
  const before = scrubModeInForce(storedObject(raw), version);
  const next = withScrubWhileMoving(raw, true, version);
  return before !== 'auto' ? withControlChanges(next, { scrubModeBeforeAuto: before }) : next;
}

/**
 * The value to store after adding or removing Left Shift. Adding writes kbm.scrub = [k:44, k:225]
 * (or adds k:225 to a list a later version wrote); removing takes k:225 out and drops kbm.scrub
 * when what is left equals the default, and kbm when that leaves it empty. Everything else is kept;
 * scrubMode is written too (repaired to hold if bad), so the stored object keeps the Ship 1 shape.
 */
export function withScrubWithLeftShift(raw: string | null, on: boolean): string {
  const obj: Record<string, unknown> = storedObject(raw) ?? { v: 1 };
  obj.scrubMode = asScrubMode(obj.scrubMode) ?? 'hold';
  const current = kbmScrub(obj);
  if (on) {
    const kbm = plainObject(obj.kbm) ?? {};
    const list = current ? [...current] : [...DEFAULT_KBM_SCRUB];
    if (!list.includes(LEFT_SHIFT_TOKEN)) list.push(LEFT_SHIFT_TOKEN);
    kbm.scrub = list;
    obj.kbm = kbm;
  } else if (current) {
    const kbm = plainObject(obj.kbm) as Record<string, unknown>;
    const list = current.filter((t) => t !== LEFT_SHIFT_TOKEN);
    const isDefault = list.length === DEFAULT_KBM_SCRUB.length && list.every((t, i) => t === DEFAULT_KBM_SCRUB[i]);
    if (isDefault) delete kbm.scrub;
    else kbm.scrub = list;
    if (Object.keys(kbm).length === 0) delete obj.kbm;
  }
  return JSON.stringify(obj);
}

type ReadStorage = Pick<Storage, 'getItem'>;
type WriteStorage = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): WriteStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** This device's controls settings. Reading never writes. */
export function readControlSettings(storage: ReadStorage | null = defaultStorage()): ControlSettings {
  try {
    return parseControlSettings(storage?.getItem(CONTROLS_STORAGE_KEY) ?? null);
  } catch {
    return parseControlSettings(null);
  }
}

/** The stored controls value as it is (null when missing or unreadable). Reading never writes. */
export function readControlsRaw(storage: ReadStorage | null = defaultStorage()): string | null {
  try {
    return storage?.getItem(CONTROLS_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

/** Stores the player's choice. Returns false when it could not be kept past this visit. */
export function writeScrubWhileMoving(on: boolean, storage: WriteStorage | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(CONTROLS_STORAGE_KEY, withScrubWhileMoving(storage.getItem(CONTROLS_STORAGE_KEY), on));
    return true;
  } catch {
    return false;
  }
}

/** Stores "Also scrub with Left Shift". Returns false when it could not be kept past this visit. */
export function writeScrubWithLeftShift(on: boolean, storage: WriteStorage | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(CONTROLS_STORAGE_KEY, withScrubWithLeftShift(storage.getItem(CONTROLS_STORAGE_KEY), on));
    return true;
  } catch {
    return false;
  }
}

// ================================================================ the model (slice 2.1)
//
// Actions and scopes, the default tables (today's legacy table, and the new lsemi and jkl presets
// that 2.12 switches to), the effective table, validation and edits, and the full settings shape.
// Pinned by the fixture's bindings.actions … effective and settings.model and write.

export type ControlPlatform = 'web' | 'mac' | 'ios';
export type ControlScope = 'stage' | 'global';
export type ControlActionName =
  | 'moveUp' | 'moveDown' | 'moveLeft' | 'moveRight' | 'scrub' | 'floss' | 'surge' | 'scan'
  | 'pause' | 'controlsOverlay' | 'toggleAutoScrub' | 'mute' | 'fullscreen';
export type BindingClass = 'kbm' | 'pad';
export type BindingTable = Record<BindingClass, Record<ControlActionName, string[]>>;
export type DefaultsVersion = 'legacy' | 'lsemi' | 'jkl';
export type ControlPreset = 'lsemi' | 'jkl';

export const CONTROL_ACTIONS: readonly { name: ControlActionName; scope: ControlScope }[] = (
  ['moveUp', 'moveDown', 'moveLeft', 'moveRight', 'scrub', 'floss', 'surge', 'scan', 'pause', 'controlsOverlay', 'toggleAutoScrub', 'mute', 'fullscreen'] as const
).map((name) => ({ name, scope: name === 'mute' || name === 'fullscreen' ? 'global' : 'stage' }));
const ACTION_NAMES = CONTROL_ACTIONS.map((a) => a.name);
const isGlobal = (a: ControlActionName): boolean => a === 'mute' || a === 'fullscreen';

/** The actions a platform offers: Mute and Full screen are the browser's, so web only. */
export function availableActions(platform: ControlPlatform): ControlActionName[] {
  return ACTION_NAMES.filter((a) => platform === 'web' || !isGlobal(a));
}

/** At most this many slots per action per class. */
export const MAX_SLOTS = 4;

const LEGACY_KBM: Partial<Record<ControlActionName, string[]>> = {
  moveUp: ['k:26', 'k:82'], moveDown: ['k:22', 'k:81'], moveLeft: ['k:4', 'k:80'], moveRight: ['k:7', 'k:79'],
  scrub: ['k:44'], floss: ['k:8'], surge: ['k:20'], scan: ['k:21'], pause: ['k:41', 'k:19'], mute: ['k:16'], fullscreen: ['k:9'],
};
const LEGACY_PAD: Partial<Record<ControlActionName, string[]>> = {
  moveUp: ['p:12'], moveDown: ['p:13'], moveLeft: ['p:14'], moveRight: ['p:15'],
  scrub: ['p:0', 'p:7'], floss: ['p:2', 'p:5'], surge: ['p:3', 'p:4'], scan: ['p:1'], pause: ['p:9'],
};
const LSEMI_KBM: Partial<Record<ControlActionName, string[]>> = {
  moveUp: ['k:26', 'k:82'], moveDown: ['k:22', 'k:81'], moveLeft: ['k:4', 'k:80'], moveRight: ['k:7', 'k:79'],
  scrub: ['k:44'], floss: ['k:15', 'k:8', 'k:6', 'm:2'], surge: ['k:51', 'k:20', 'k:27'], scan: ['k:52', 'k:21', 'k:29'],
  pause: ['k:41', 'k:19'], mute: ['k:16'], fullscreen: ['k:9'],
};
const V2_PAD: Partial<Record<ControlActionName, string[]>> = {
  moveUp: ['p:12'], moveDown: ['p:13'], moveLeft: ['p:14'], moveRight: ['p:15'],
  scrub: ['p:7'], floss: ['p:0', 'p:4'], surge: ['p:3', 'p:6'], scan: ['p:2'],
  pause: ['p:9'], controlsOverlay: ['p:8'], toggleAutoScrub: ['p:5'],
};
/** Preset jkl: J, K and L take the first Floss, Surge and Scan slots. */
const JKL_FIRST: Partial<Record<ControlActionName, string>> = { floss: 'k:13', surge: 'k:14', scan: 'k:15' };

function fullTable(kbm: Partial<Record<ControlActionName, string[]>>, pad: Partial<Record<ControlActionName, string[]>>): BindingTable {
  const out = { kbm: {}, pad: {} } as BindingTable;
  for (const a of ACTION_NAMES) {
    out.kbm[a] = [...(kbm[a] ?? [])];
    out.pad[a] = [...(pad[a] ?? [])];
  }
  return out;
}

/**
 * A default table for a platform. `legacy` is today's (Mac: no P; web: plus P, M and F); `lsemi`
 * and `jkl` are §4's, which 2.12 switches to. Native platforms drop Mute and Full screen.
 */
export function controlDefaults(version: DefaultsVersion, platform: ControlPlatform): BindingTable {
  let table: BindingTable;
  if (version === 'legacy') {
    table = fullTable(LEGACY_KBM, LEGACY_PAD);
    if (platform !== 'web') table.kbm.pause = ['k:41'];
  } else {
    table = fullTable(LSEMI_KBM, V2_PAD);
    if (version === 'jkl') {
      for (const [a, t] of Object.entries(JKL_FIRST) as [ControlActionName, string][]) table.kbm[a][0] = t;
    }
  }
  if (platform !== 'web') {
    table.kbm.mute = [];
    table.kbm.fullscreen = [];
  }
  return table;
}

// ---------------------------------------------------------------- tokens and validation

interface ParsedToken { cls: BindingClass; kind: 'k' | 'm' | 'p'; n: number }

/** A token this version knows, or null: `k:<hid>` in the key table, `m:0`…`m:4`, `p:0`…`p:16`, numbers with no leading zero (as Swift). */
function parseToken(token: unknown): ParsedToken | null {
  if (typeof token !== 'string') return null;
  const m = /^([kmp]):(0|[1-9]\d{0,2})$/.exec(token);
  if (!m) return null;
  const n = Number(m[2]);
  const kind = m[1] as 'k' | 'm' | 'p';
  if (kind === 'k') return byHid.has(n) ? { cls: 'kbm', kind, n } : null;
  if (kind === 'm') return n <= 4 ? { cls: 'kbm', kind, n } : null;
  return n <= 16 ? { cls: 'pad', kind, n } : null;
}

const MODIFIER_HIDS = new Set([224, 226, 227, 228, 230, 231]);
const GLOBAL_RESERVED_HIDS = new Set([44, 40, 41, 43, 79, 80, 81, 82]);

export type RefusalReason =
  | 'unavailable' | 'unknownToken' | 'wrongClass' | 'modifier' | 'capsLock' | 'tab' | 'escPauseOnly'
  | 'leftClick' | 'guide' | 'browserHistory' | 'middleClick' | 'globalReserved' | 'full' | 'needsOne';
export type BindingWarning = 'space' | 'shift' | 'enter';

/** Why a token can never go on an action (before looking at the table), or null. */
function refusal(platform: ControlPlatform, action: ControlActionName, cls: BindingClass, token: string): RefusalReason | null {
  if (!availableActions(platform).includes(action)) return 'unavailable';
  const t = parseToken(token);
  if (!t) return 'unknownToken';
  if (t.cls !== cls) return 'wrongClass';
  if (t.kind === 'k') {
    if (MODIFIER_HIDS.has(t.n)) return 'modifier';
    if (t.n === 57) return 'capsLock';
    if (t.n === 43) return 'tab';
    if (t.n === 41 && action !== 'pause') return 'escPauseOnly';
    if (isGlobal(action) && GLOBAL_RESERVED_HIDS.has(t.n)) return 'globalReserved';
  } else if (t.kind === 'm') {
    if (t.n === 0) return 'leftClick';
    if (platform === 'web' && (t.n === 3 || t.n === 4)) return 'browserHistory';
    if (platform === 'web' && t.n === 1) return 'middleClick';
  } else if (t.n === 16) {
    return 'guide';
  }
  return null;
}

function warningFor(token: string): BindingWarning | null {
  if (token === 'k:44') return 'space';
  if (token === 'k:225' || token === 'k:229') return 'shift';
  if (token === 'k:40') return 'enter';
  return null;
}

export interface BindingRequest {
  platform: ControlPlatform;
  action: ControlActionName;
  cls: BindingClass;
  token: string;
  /** `change` replaces `oldToken` (a chip); `add` is "+ Add". */
  mode: 'add' | 'change';
  oldToken?: string;
}

export type BindingValidation =
  | { status: 'ok'; warning?: BindingWarning }
  | { status: 'refused'; reason: RefusalReason }
  | { status: 'duplicate' }
  | {
      status: 'conflict';
      other: ControlActionName;
      offers: Array<'swap' | 'replace' | 'cancel'>;
      replaceBlocked?: 'needsOne';
      warning?: BindingWarning;
    };

const holderOf = (table: BindingTable, cls: BindingClass, token: string): ControlActionName | null =>
  ACTION_NAMES.find((a) => table[cls][a].includes(token)) ?? null;

/** An action that has a default in a class can never be left empty there (K6). */
const needsOne = (defaults: BindingTable, cls: BindingClass, action: ControlActionName): boolean => defaults[cls][action].length > 0;

/**
 * Checks one binding before it is made (§5.2, K6, K7). `defaults` is the default table in force,
 * which says which actions may never be empty.
 */
export function validateBinding(table: BindingTable, defaults: BindingTable, req: BindingRequest): BindingValidation {
  const { platform, action, cls, token, mode, oldToken } = req;
  const reason = refusal(platform, action, cls, token);
  if (reason) return { status: 'refused', reason };
  const slots = table[cls][action];
  if (slots.includes(token)) return { status: 'duplicate' };
  if (mode === 'add' && slots.length >= MAX_SLOTS) return { status: 'refused', reason: 'full' };
  const warning = warningFor(token);
  const other = holderOf(table, cls, token);
  if (other && other !== action) {
    const offers: Array<'swap' | 'replace' | 'cancel'> = [];
    if (mode === 'change' && oldToken && slots.includes(oldToken) && !refusal(platform, other, cls, oldToken)) offers.push('swap');
    const blocked = table[cls][other].length === 1 && needsOne(defaults, cls, other);
    if (!blocked) offers.push('replace');
    offers.push('cancel');
    return {
      status: 'conflict',
      other,
      offers,
      ...(blocked ? { replaceBlocked: 'needsOne' as const } : {}),
      ...(warning ? { warning } : {}),
    };
  }
  return warning ? { status: 'ok', warning } : { status: 'ok' };
}

export interface BindingEdit {
  op: 'add' | 'change' | 'remove';
  class: BindingClass;
  action: ControlActionName;
  token: string;
  oldToken?: string;
  /** How to settle a conflict; without it a conflict changes nothing. */
  resolve?: 'swap' | 'replace';
}

export interface BindingEditResult {
  table: BindingTable;
  status: 'ok' | 'refused' | 'duplicate' | 'conflict';
  reason?: RefusalReason;
}

function cloneTable(t: BindingTable): BindingTable {
  const out = { kbm: {}, pad: {} } as BindingTable;
  for (const a of ACTION_NAMES) {
    out.kbm[a] = [...t.kbm[a]];
    out.pad[a] = [...t.pad[a]];
  }
  return out;
}

/** Applies one edit from the Controls screen; a refused or unsettled edit returns the table as it was. */
export function applyBindingEdit(table: BindingTable, defaults: BindingTable, platform: ControlPlatform, edit: BindingEdit): BindingEditResult {
  const cls = edit.class;
  const { action, token } = edit;
  if (edit.op === 'remove') {
    const slots = table[cls][action];
    if (!slots.includes(token)) return { table, status: 'ok' };
    if (slots.length === 1 && needsOne(defaults, cls, action)) return { table, status: 'refused', reason: 'needsOne' };
    const next = cloneTable(table);
    next[cls][action] = slots.filter((t) => t !== token);
    return { table: next, status: 'ok' };
  }
  const v = validateBinding(table, defaults, { platform, action, cls, token, mode: edit.op, oldToken: edit.oldToken });
  if (v.status === 'refused') return { table, status: 'refused', reason: v.reason };
  if (v.status === 'duplicate') return { table, status: 'duplicate' };
  const next = cloneTable(table);
  const place = (): void => {
    const slots = next[cls][action];
    const at = edit.op === 'change' && edit.oldToken ? slots.indexOf(edit.oldToken) : -1;
    if (at >= 0) slots[at] = token;
    else slots.push(token);
  };
  if (v.status === 'conflict') {
    if (edit.resolve === 'swap' && v.offers.includes('swap') && edit.oldToken) {
      const theirs = next[cls][v.other];
      theirs[theirs.indexOf(token)] = edit.oldToken;
      place();
      return { table: next, status: 'ok' };
    }
    if (edit.resolve === 'replace') {
      if (!v.offers.includes('replace')) return { table, status: 'refused', reason: 'needsOne' };
      next[cls][v.other] = next[cls][v.other].filter((t) => t !== token);
      place();
      return { table: next, status: 'ok' };
    }
    return { table, status: 'conflict' };
  }
  place();
  return { table: next, status: 'ok' };
}

// ---------------------------------------------------------------- the full settings shape

export type FlossMode = 'tap' | 'repeat';
export type SurgeMode = 'press' | 'autoFire';
export type PadGlyphs = 'auto' | 'xbox' | 'playstation' | 'nintendo' | 'generic';
export type BindingOverrides = Partial<Record<ControlActionName, string[]>>;

/** Every field of mouthlife.controls.v1 this version knows, repaired. */
export interface ControlModel {
  preset: ControlPreset;
  kbm: BindingOverrides;
  pad: BindingOverrides;
  /** The keyboard and mouse scrub mode in force for the defaults version (DESIGN-212 §2.2). */
  scrubMode: ScrubMode;
  /** A deliberate keyboard scrub choice is stored (the flag with a valid stored mode); for tests, no UI reads it. */
  scrubModeChosen: boolean;
  scrubModeBeforeAuto: 'hold' | 'toggle';
  /** The controller's scrub mode in force (DESIGN-212 §2.2a): hold unless one was chosen. */
  padScrubMode: ScrubMode;
  padScrubModeBeforeAuto: 'hold' | 'toggle';
  flossMode: FlossMode;
  surgeMode: SurgeMode;
  swapSticks: boolean;
  padGlyphs: PadGlyphs;
  layoutNoticeSeen: number;
  fkaOffer: 'shown' | null;
}

const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;

/** Known actions with their valid tokens of the class, de-duplicated and capped (the table drops refused ones later). */
function parseOverrides(value: unknown, cls: BindingClass): BindingOverrides {
  const obj = plainObject(value);
  const out: BindingOverrides = {};
  if (!obj) return out;
  for (const a of ACTION_NAMES) {
    const list = obj[a];
    if (!Array.isArray(list)) continue;
    const tokens: string[] = [];
    for (const t of list) {
      if (tokens.length >= MAX_SLOTS) break;
      const p = parseToken(t);
      if (p && p.cls === cls && !tokens.includes(t as string)) tokens.push(t as string);
    }
    out[a] = tokens;
  }
  return out;
}

/**
 * Reads a stored value (null when the key is missing), repairing every known field. The scrub modes are
 * the ones in force for the defaults version (`scrubModeInForce`, `padScrubModeInForce`).
 */
export function parseControlModel(raw: string | null, version: ControlsDefaultsVersion = CONTROLS_DEFAULTS_VERSION): ControlModel {
  const obj = storedObject(raw);
  const notice = obj?.layoutNoticeSeen;
  return {
    preset: oneOf(obj?.preset, ['lsemi', 'jkl'] as const, 'lsemi'),
    kbm: parseOverrides(obj?.kbm, 'kbm'),
    pad: parseOverrides(obj?.pad, 'pad'),
    scrubMode: scrubModeInForce(obj, version),
    scrubModeChosen: obj?.scrubModeChosen === true && asScrubMode(obj.scrubMode) !== null,
    scrubModeBeforeAuto: oneOf(obj?.scrubModeBeforeAuto, ['hold', 'toggle'] as const, 'hold'),
    padScrubMode: padScrubModeInForce(obj),
    padScrubModeBeforeAuto: oneOf(obj?.padScrubModeBeforeAuto, ['hold', 'toggle'] as const, 'hold'),
    flossMode: oneOf(obj?.flossMode, ['tap', 'repeat'] as const, 'tap'),
    surgeMode: oneOf(obj?.surgeMode, ['press', 'autoFire'] as const, 'press'),
    swapSticks: obj?.swapSticks === true,
    padGlyphs: oneOf(obj?.padGlyphs, ['auto', 'xbox', 'playstation', 'nintendo', 'generic'] as const, 'auto'),
    layoutNoticeSeen: typeof notice === 'number' && Number.isInteger(notice) && notice >= 0 && notice < 1e9 ? notice : 0,
    fkaOffer: obj?.fkaOffer === 'shown' ? 'shown' : null,
  };
}

/** The defaults both editions play with: today's (legacy) until slice 2.12 switches to v2. */
export const CONTROLS_DEFAULTS_VERSION: 'legacy' | 'v2' = 'legacy';

/**
 * Surge "Fire when full" ships only once A8 passes in both editions (§2.7; it does, so it is on). While
 * false, a stored `autoFire` still parses and is kept, but acts as press, and the Controls screens hide
 * the choice. Twin: `ControlModel.surgeAutoFireAvailable`.
 */
export const SURGE_AUTOFIRE_AVAILABLE: boolean = true;

/** The Surge mode in force: a stored autoFire acts as press while Fire when full is held back. */
export function surgeModeInForce(stored: SurgeMode, available: boolean = SURGE_AUTOFIRE_AVAILABLE): SurgeMode {
  return stored === 'autoFire' && available ? 'autoFire' : 'press';
}

// ---------------------------------------------------------------- the one-time layout notice (A33)

/** The defaults version a layout notice tells the player about: none under legacy, 2 under the new defaults. */
export function layoutNoticeVersion(version: 'legacy' | 'v2'): number {
  return version === 'v2' ? 2 : 0;
}

/**
 * `layoutNoticeSeen` in force. `model` is null when no controls key is stored. With a key, it is the
 * stored value (0 when missing or bad: Ship 1 never writes it). With no key and no save, a fresh install
 * starts at the current notice version, so it is never told about a change it never saw; with no key
 * but a save, it is 0. Read it once at launch, before any controls write: the first write (which keeps
 * Ship 1's shape and has no layoutNoticeSeen) would otherwise make a fresh install read as an upgrade,
 * so the caller writes this value along with it when it is not 0. Twin: `ControlModel.initialLayoutNoticeSeen`.
 */
export function initialLayoutNoticeSeen(model: ControlModel | null, saveExists: boolean, version: 'legacy' | 'v2'): number {
  if (model) return model.layoutNoticeSeen;
  return saveExists ? 0 : layoutNoticeVersion(version);
}

/**
 * Whether the one-time layout notice is due (A33; shown at the first stage with keyboard or controller
 * input; OK and "Change controls" write `layoutNoticeSeen = layoutNoticeVersion(version)`). Never under
 * legacy defaults. Twin: `ControlModel.layoutNoticeDue`.
 */
export function layoutNoticeDue(model: ControlModel | null, saveExists: boolean, version: 'legacy' | 'v2'): boolean {
  const current = layoutNoticeVersion(version);
  return current > 0 && initialLayoutNoticeSeen(model, saveExists, version) < current;
}

/**
 * The table in force: the defaults (legacy, or the model's preset under the new defaults), then the
 * overrides (an action listed replaces its default slots; refused tokens and unavailable actions are
 * ignored), keeping one action per token per class. An override never takes the last slot of an
 * action that has a default, and an action with a default left empty gets its defaults back.
 */
export function effectiveTable(model: ControlModel, platform: ControlPlatform, version: 'legacy' | 'v2'): BindingTable {
  const defaults = controlDefaults(version === 'legacy' ? 'legacy' : model.preset, platform);
  const table = cloneTable(defaults);
  const available = availableActions(platform);
  for (const cls of ['kbm', 'pad'] as const) {
    const overrides = model[cls];
    const listed = ACTION_NAMES.filter((a) => available.includes(a) && overrides[a] !== undefined);
    const claimed = new Set<string>();
    // Overrides claim their tokens first, in action order.
    for (const a of listed) {
      const mine: string[] = [];
      for (const t of overrides[a] ?? []) {
        if (claimed.has(t) || refusal(platform, a, cls, t)) continue;
        const holder = ACTION_NAMES.find((b) => !listed.includes(b) && table[cls][b].includes(t));
        if (holder && table[cls][holder].length === 1 && needsOne(defaults, cls, holder)) continue;
        if (holder) table[cls][holder] = table[cls][holder].filter((x) => x !== t);
        mine.push(t);
        claimed.add(t);
      }
      table[cls][a] = mine;
    }
    // An action with a default left empty gets back those of its defaults nobody holds.
    for (const a of ACTION_NAMES) {
      if (table[cls][a].length > 0 || !needsOne(defaults, cls, a)) continue;
      table[cls][a] = defaults[cls][a].filter((t) => holderOf(table, cls, t) === null);
    }
    for (const a of ACTION_NAMES) if (!available.includes(a)) table[cls][a] = [];
  }
  return table;
}

/**
 * A change to the stored settings: a field's new value, or null to drop it (fkaOffer, scrubModeChosen and
 * the controller's scrub fields); under kbm and pad, an action's list, or null to drop it.
 */
export interface ControlChanges {
  preset?: ControlPreset;
  scrubMode?: ScrubMode;
  /** true marks a deliberate keyboard scrub choice; null removes the mark (Reset all). A change of scrubMode that leaves it out writes true. */
  scrubModeChosen?: true | null;
  scrubModeBeforeAuto?: 'hold' | 'toggle';
  /** The controller's scrub mode (DESIGN-212 §2.2a); null removes it (Reset all), so the controller holds again. */
  padScrubMode?: ScrubMode | null;
  padScrubModeBeforeAuto?: 'hold' | 'toggle' | null;
  flossMode?: FlossMode;
  surgeMode?: SurgeMode;
  swapSticks?: boolean;
  padGlyphs?: PadGlyphs;
  layoutNoticeSeen?: number;
  fkaOffer?: 'shown' | null;
  kbm?: Partial<Record<ControlActionName, string[] | null>> | null;
  pad?: Partial<Record<ControlActionName, string[] | null>> | null;
}

/**
 * The value to store after a change, by read-modify-write: only the changed fields are written,
 * everything else (unknown fields, other overrides) is kept, scrubMode is written (repaired) so the
 * Ship 1 shape holds, and an emptied kbm or pad object goes. A change that sets scrubMode and does not
 * name scrubModeChosen also writes `scrubModeChosen: true` (DESIGN-212 §2.2, rule 2); other changes
 * never write it. Writing the same change twice gives the same text.
 */
export function withControlChanges(raw: string | null, changes: ControlChanges): string {
  const obj: Record<string, unknown> = storedObject(raw) ?? { v: 1 };
  obj.scrubMode = asScrubMode(obj.scrubMode) ?? 'hold';
  for (const [key, value] of Object.entries(changes)) {
    if (key === 'kbm' || key === 'pad') {
      if (value === null) {
        delete obj[key];
        continue;
      }
      const target = { ...(plainObject(obj[key]) ?? {}) };
      for (const [action, list] of Object.entries(value as Record<string, string[] | null>)) {
        if (list === null) delete target[action];
        else target[action] = [...list];
      }
      if (Object.keys(target).length > 0) obj[key] = target;
      else delete obj[key];
    } else if (value === null) {
      delete obj[key];
    } else if (value !== undefined) {
      obj[key] = value;
    }
  }
  if (changes.scrubMode !== undefined && changes.scrubModeChosen === undefined) obj.scrubModeChosen = true;
  return JSON.stringify(obj);
}
