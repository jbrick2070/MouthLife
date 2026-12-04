import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CONTROL_KEY_ROWS,
  codeFromHid,
  hidFromCode,
  hidToken,
  macKeyCodeFromHid,
} from '../src/engine/controls/controlBindings';

// The physical key table, shared with the native app. Its twin is
// native-apple/Tests/MouthLifeCoreTests/ControlBindingsTests.swift; both read
// tests/fixtures/controlBindings.json. Change the table, the fixture and both tests together.

interface Row { name: string; hid: number; code: string; kVK: number }
interface Fixture {
  bindings: {
    keys: Row[];
    legacyMac: { hid: number; action: string }[];
    legacyMacUnbound: number[];
  };
}

const fixture = JSON.parse(
  readFileSync(join(__dirname, 'fixtures', 'controlBindings.json'), 'utf8'),
) as Fixture;
const rows = fixture.bindings.keys;

describe('physical key table (A1)', () => {
  it('matches the shared fixture row for row', () => {
    expect(CONTROL_KEY_ROWS.map(({ name, hid, code, macKeyCode }) => ({ name, hid, code, kVK: macKeyCode }))).toEqual(rows);
  });

  it('round trips every row between code, HID usage and Mac key code', () => {
    for (const row of rows) {
      expect(hidFromCode(row.code), row.name).toBe(row.hid);
      expect(codeFromHid(row.hid), row.name).toBe(row.code);
      expect(macKeyCodeFromHid(row.hid), row.name).toBe(row.kVK);
      expect(hidToken(row.hid), row.name).toBe(`k:${row.hid}`);
    }
    expect(new Set(rows.map((r) => r.hid)).size).toBe(rows.length);
    expect(new Set(rows.map((r) => r.code)).size).toBe(rows.length);
    expect(new Set(rows.map((r) => r.kVK)).size).toBe(rows.length);
  });

  it('knows nothing of keys outside the table', () => {
    // The full table (2.1) still leaves out F13 and up, Fn, the media keys and Print Screen.
    expect(hidFromCode('F13')).toBeNull();
    expect(hidFromCode('PrintScreen')).toBeNull();
    expect(hidFromCode('')).toBeNull();
    expect(codeFromHid(70)).toBeNull();
    expect(macKeyCodeFromHid(70)).toBeNull();
  });

  it("names only table rows in the Mac's defaults, each row once", () => {
    const listed = [...fixture.bindings.legacyMac.map((v) => v.hid), ...fixture.bindings.legacyMacUnbound];
    expect([...listed].sort((a, b) => a - b)).toEqual(rows.map((r) => r.hid).sort((a, b) => a - b));
  });
});
