import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONTROLS_STORAGE_KEY, writeScrubWhileMoving } from '../src/engine/controls/controlBindings';
import { EventBus } from '../src/engine/EventBus';
import { decodeSaveFromSyncCode, SaveSystem } from '../src/engine/persistence/SaveSystem';
import { eraseBackToFirstLaunch } from '../src/ui/CompanionHubOverlay';

// A12 (slice 1.3): the controls settings are this device's, like the other comfort settings. They
// never go into the save, an ML2 Sync Code or the backup file, and Erase Save keeps them (Q4: the
// owner's yes, 4 December 2026). Native twin: ControlSettingsIsolationTests.swift.

vi.mock('../src/ui/parentGate', () => ({ askGrownUp: vi.fn(), installParentGate: vi.fn() }));

const T0 = 1_700_000_000_000;

function browserStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, String(v)),
    removeItem: (k) => void data.delete(k),
  };
}

/** The Sync Code and the backup file's text a device with this storage would hand out. */
function exportsOf(storage: Storage): { code: string; backup: string } {
  const saveSys = new SaveSystem(new EventBus(), storage);
  const save = saveSys.load(T0);
  save.playerProfile.displayName = 'Sam';
  save.fluorideIons = 120;
  saveSys.save(save, T0 + 1);
  // The Download button writes exactly this (CompanionHubOverlay, #btn-download-json).
  return { code: saveSys.exportSyncCode(), backup: JSON.stringify(saveSys.getSave(), null, 2) };
}

describe('controls settings stay on the device (A12)', () => {
  let storage: Storage;
  beforeEach(() => {
    storage = browserStorage();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', { localStorage: storage });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('the ML2 code is byte for byte the same with and without the controls key', () => {
    const without = exportsOf(browserStorage());
    expect(writeScrubWhileMoving(true)).toBe(true);
    expect(storage.getItem(CONTROLS_STORAGE_KEY)).not.toBeNull();
    const withKey = exportsOf(storage);
    expect(withKey.code).toBe(without.code);
    expect(withKey.backup).toBe(without.backup);
  });

  it('neither the decoded code nor the backup mentions the controls', () => {
    writeScrubWhileMoving(true);
    const { code, backup } = exportsOf(storage);
    const decoded = JSON.stringify(decodeSaveFromSyncCode(code, T0 + 2));
    for (const text of [decoded, backup]) {
      expect(text).not.toMatch(/controls/i);
      expect(text).not.toContain('scrubMode');
      expect(text).not.toContain('scrubWhileMoving');
    }
  });

  it('a chosen Hold (scrubModeChosen, DESIGN-212 §2.3) stays out of the code and the backup', () => {
    const without = exportsOf(browserStorage());
    storage.setItem(CONTROLS_STORAGE_KEY, '{"v":1,"scrubMode":"hold","scrubModeChosen":true}');
    const withKey = exportsOf(storage);
    expect(withKey.code).toBe(without.code);
    expect(withKey.backup).toBe(without.backup);
    const decoded = JSON.stringify(decodeSaveFromSyncCode(withKey.code, T0 + 2));
    for (const text of [decoded, withKey.backup]) {
      expect(text).not.toContain('scrubModeChosen');
      expect(text).not.toContain('padScrubMode');
    }
  });

  it('Erase Save keeps them, as it keeps the other comfort settings', () => {
    writeScrubWhileMoving(true);
    const before = storage.getItem(CONTROLS_STORAGE_KEY);
    const saveSys = new SaveSystem(new EventBus(), storage);
    saveSys.load(T0);
    eraseBackToFirstLaunch(saveSys);
    expect(storage.getItem(CONTROLS_STORAGE_KEY)).toBe(before);
  });

  it('the save code never reads or writes the key', () => {
    const src = readFileSync(join(__dirname, '..', 'src', 'engine', 'persistence', 'SaveSystem.ts'), 'utf8');
    expect(src).not.toContain('mouthlife.controls');
    expect(src).not.toContain('CONTROLS_STORAGE_KEY');
  });
});
