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
  row('A', 4, 'KeyA', 0x00), row('C', 6, 'KeyC', 0x08), row('D', 7, 'KeyD', 0x02),
  row('E', 8, 'KeyE', 0x0e), row('F', 9, 'KeyF', 0x03), row('J', 13, 'KeyJ', 0x26),
  row('K', 14, 'KeyK', 0x28), row('L', 15, 'KeyL', 0x25), row('M', 16, 'KeyM', 0x2e),
  row('P', 19, 'KeyP', 0x23), row('Q', 20, 'KeyQ', 0x0c), row('R', 21, 'KeyR', 0x0f),
  row('S', 22, 'KeyS', 0x01), row('W', 26, 'KeyW', 0x0d), row('X', 27, 'KeyX', 0x07),
  row('Z', 29, 'KeyZ', 0x06),
  row('Enter', 40, 'Enter', 0x24), row('Esc', 41, 'Escape', 0x35), row('Tab', 43, 'Tab', 0x30),
  row('Space', 44, 'Space', 0x31), row(';', 51, 'Semicolon', 0x29), row("'", 52, 'Quote', 0x27),
  row('`', 53, 'Backquote', 0x32), row('CapsLock', 57, 'CapsLock', 0x39),
  row('Right', 79, 'ArrowRight', 0x7c), row('Left', 80, 'ArrowLeft', 0x7b),
  row('Down', 81, 'ArrowDown', 0x7d), row('Up', 82, 'ArrowUp', 0x7e),
  row('ISO§', 100, 'IntlBackslash', 0x0a),
  row('LCtrl', 224, 'ControlLeft', 0x3b), row('LShift', 225, 'ShiftLeft', 0x38),
  row('LAlt', 226, 'AltLeft', 0x3a), row('LMeta', 227, 'MetaLeft', 0x37),
  row('RCtrl', 228, 'ControlRight', 0x3e), row('RShift', 229, 'ShiftRight', 0x3c),
  row('RAlt', 230, 'AltRight', 0x3d), row('RMeta', 231, 'MetaRight', 0x36),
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

/** Reads a stored value (null when the key is missing), repairing what is wrong in it. */
export function parseControlSettings(raw: string | null): ControlSettings {
  const obj = storedObject(raw);
  const scrubMode = asScrubMode(obj?.scrubMode) ?? 'hold';
  return {
    scrubMode,
    scrubWhileMoving: scrubMode === 'auto',
    scrubWithLeftShift: kbmScrub(obj)?.includes(LEFT_SHIFT_TOKEN) ?? false,
  };
}

/**
 * The value to store after turning auto-scrub on or off. Turning it off goes back to the stored
 * `scrubModeBeforeAuto` (written by later versions) when it is hold or toggle, else to hold.
 */
export function withScrubWhileMoving(raw: string | null, on: boolean): string {
  const obj: Record<string, unknown> = storedObject(raw) ?? { v: 1 };
  const current = asScrubMode(obj.scrubMode) ?? 'hold';
  let next: ScrubMode;
  if (on) next = 'auto';
  else if (current !== 'auto') next = current;
  else {
    const before = asScrubMode(obj.scrubModeBeforeAuto);
    next = before && before !== 'auto' ? before : 'hold';
  }
  obj.scrubMode = next;
  return JSON.stringify(obj);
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
