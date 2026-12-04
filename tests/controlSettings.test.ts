import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONTROLS_STORAGE_KEY,
  parseControlSettings,
  readControlSettings,
  withScrubWhileMoving,
  writeScrubWhileMoving,
} from '../src/engine/controls/controlBindings';

// A4 (Ship 1 subset): mouthlife.controls.v1, read with repair and written by read-modify-write
// that keeps every field it does not own. Its twin is
// native-apple/Tests/MouthLifeCoreTests/ControlSettingsTests.swift; both read
// tests/fixtures/controlBindings.json, settings.

interface ParseVector { name: string; raw: string | null; scrubMode: string; scrubWhileMoving: boolean }
interface WriteVector { name: string; raw: string | null; scrubWhileMoving: boolean; stored: Record<string, unknown> }
const fixture = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'controlBindings.json'), 'utf8')) as {
  settings: { parse: ParseVector[]; setScrubWhileMoving: WriteVector[] };
};

/** A stand-in for localStorage that records every write. */
function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const writes: string[] = [];
  return {
    writes,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      writes.push(k);
      data.set(k, String(v));
    },
    removeItem: (k: string) => {
      writes.push(k);
      data.delete(k);
    },
    get: (k: string) => data.get(k) ?? null,
  };
}

describe('controls settings: parse and repair (A4)', () => {
  it('lives under the frozen key', () => {
    expect(CONTROLS_STORAGE_KEY).toBe('mouthlife.controls.v1');
  });

  it.each(fixture.settings.parse.map((v) => [v.name, v] as const))('%s', (_name, v) => {
    expect(parseControlSettings(v.raw)).toEqual({ scrubMode: v.scrubMode, scrubWhileMoving: v.scrubWhileMoving });
  });
});

describe('controls settings: read-modify-write (A4, A4-rmw)', () => {
  it.each(fixture.settings.setScrubWhileMoving.map((v) => [v.name, v] as const))('%s', (_name, v) => {
    const out = withScrubWhileMoving(v.raw, v.scrubWhileMoving);
    expect(JSON.parse(out)).toEqual(v.stored);
    // whatever was written reads back as the setting chosen
    expect(parseControlSettings(out).scrubWhileMoving).toBe(v.scrubWhileMoving);
  });

  it('never writes layoutNoticeSeen, and writes in a stable order', () => {
    const out = withScrubWhileMoving('{"v":1,"scrubMode":"hold","future":{"x":1}}', true);
    expect(out).not.toContain('layoutNoticeSeen');
    expect(withScrubWhileMoving(out, true)).toBe(out);
  });
});

describe('controls settings: storage', () => {
  let storage: ReturnType<typeof memoryStorage>;
  beforeEach(() => {
    storage = memoryStorage();
    vi.stubGlobal('window', { localStorage: storage });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('a missing key reads as hold and writes nothing', () => {
    expect(readControlSettings()).toEqual({ scrubMode: 'hold', scrubWhileMoving: false });
    expect(readControlSettings()).toEqual({ scrubMode: 'hold', scrubWhileMoving: false });
    expect(storage.writes).toEqual([]);
  });

  it('a corrupt value reads as defaults and is left alone until the player changes something', () => {
    storage.setItem(CONTROLS_STORAGE_KEY, '{{');
    storage.writes.length = 0;
    expect(readControlSettings().scrubWhileMoving).toBe(false);
    expect(storage.writes).toEqual([]);
    expect(storage.get(CONTROLS_STORAGE_KEY)).toBe('{{');
  });

  it('a change is written by read-modify-write under the key, and nowhere else', () => {
    storage.setItem(CONTROLS_STORAGE_KEY, '{"v":1,"scrubMode":"hold","future":{"x":1},"kbm":{"floss":["k:15"]}}');
    storage.writes.length = 0;
    expect(writeScrubWhileMoving(true)).toBe(true);
    expect(storage.writes).toEqual([CONTROLS_STORAGE_KEY]);
    expect(JSON.parse(storage.get(CONTROLS_STORAGE_KEY) ?? 'null')).toEqual({
      v: 1,
      scrubMode: 'auto',
      future: { x: 1 },
      kbm: { floss: ['k:15'] },
    });
    expect(readControlSettings().scrubWhileMoving).toBe(true);
  });

  it('says so when the browser refuses storage', () => {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('blocked');
        },
      },
    });
    expect(readControlSettings()).toEqual({ scrubMode: 'hold', scrubWhileMoving: false });
    expect(writeScrubWhileMoving(true)).toBe(false);
  });
});
