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
