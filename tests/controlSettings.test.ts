import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONTROLS_STORAGE_KEY,
  parseControlSettings,
  readControlSettings,
  withScrubWhileMoving,
  withScrubWithLeftShift,
  writeScrubWhileMoving,
  writeScrubWithLeftShift,
} from '../src/engine/controls/controlBindings';

// A4 (Ship 1 subset): mouthlife.controls.v1, read with repair and written by read-modify-write
// that keeps every field it does not own. Its twin is
// native-apple/Tests/MouthLifeCoreTests/ControlSettingsTests.swift; both read
// tests/fixtures/controlBindings.json, settings.

// DESIGN-212 F1: parse and setScrubWhileMoving name their defaults version (legacy), so they keep their meaning after the 2.12 flip.
interface ParseVector { name: string; raw: string | null; version: 'legacy' | 'v2'; scrubMode: string; scrubWhileMoving: boolean }
interface WriteVector { name: string; raw: string | null; version: 'legacy' | 'v2'; scrubWhileMoving: boolean; stored: Record<string, unknown> }
interface ShiftParseVector { name: string; raw: string | null; scrubWithLeftShift: boolean }
interface ShiftWriteVector { name: string; raw: string | null; scrubWithLeftShift: boolean; stored: Record<string, unknown> }
const fixture = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'controlBindings.json'), 'utf8')) as {
  settings: {
    parse: ParseVector[];
    setScrubWhileMoving: WriteVector[];
    parseLeftShift: ShiftParseVector[];
    setScrubWithLeftShift: ShiftWriteVector[];
  };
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
    expect(parseControlSettings(v.raw, v.version)).toMatchObject({ scrubMode: v.scrubMode, scrubWhileMoving: v.scrubWhileMoving });
  });
});

describe('controls settings: Also scrub with Left Shift (slice 1.5, A4)', () => {
  it.each(fixture.settings.parseLeftShift.map((v) => [v.name, v] as const))('reads %s', (_name, v) => {
    expect(parseControlSettings(v.raw).scrubWithLeftShift).toBe(v.scrubWithLeftShift);
  });

  it.each(fixture.settings.setScrubWithLeftShift.map((v) => [v.name, v] as const))('writes: %s', (_name, v) => {
    const out = withScrubWithLeftShift(v.raw, v.scrubWithLeftShift);
    expect(JSON.parse(out)).toEqual(v.stored);
    expect(parseControlSettings(out).scrubWithLeftShift).toBe(v.scrubWithLeftShift);
  });

  it('A4-rmw end to end: auto on, Left Shift added and removed, unknown fields kept, no layoutNoticeSeen', () => {
    let raw: string | null = '{"v":1,"scrubMode":"hold","future":{"x":1},"kbm":{"floss":["k:15"]}}';
    raw = withScrubWhileMoving(raw, true);
    raw = withScrubWithLeftShift(raw, true);
    // DESIGN-212 F1: turning auto on is a deliberate choice, marked with scrubModeChosen; Left Shift keeps it.
    expect(JSON.parse(raw)).toEqual({ v: 1, scrubMode: 'auto', scrubModeChosen: true, future: { x: 1 }, kbm: { floss: ['k:15'], scrub: ['k:44', 'k:225'] } });
    raw = withScrubWithLeftShift(raw, false);
    expect(JSON.parse(raw)).toEqual({ v: 1, scrubMode: 'auto', scrubModeChosen: true, future: { x: 1 }, kbm: { floss: ['k:15'] } });
    expect(raw).not.toContain('layoutNoticeSeen');
  });

  it('the two settings change independently', () => {
    const both = withScrubWhileMoving(withScrubWithLeftShift(null, true), true);
    expect(parseControlSettings(both)).toEqual({ scrubMode: 'auto', scrubWhileMoving: true, scrubWithLeftShift: true });
    expect(parseControlSettings(withScrubWhileMoving(both, false))).toEqual({ scrubMode: 'hold', scrubWhileMoving: false, scrubWithLeftShift: true });
    expect(parseControlSettings(withScrubWithLeftShift(both, false))).toEqual({ scrubMode: 'auto', scrubWhileMoving: true, scrubWithLeftShift: false });
  });
});

describe('controls settings: read-modify-write (A4, A4-rmw)', () => {
  it.each(fixture.settings.setScrubWhileMoving.map((v) => [v.name, v] as const))('%s', (_name, v) => {
    const out = withScrubWhileMoving(v.raw, v.scrubWhileMoving, v.version);
    expect(JSON.parse(out)).toEqual(v.stored);
    // whatever was written reads back as the setting chosen
    expect(parseControlSettings(out, v.version).scrubWhileMoving).toBe(v.scrubWhileMoving);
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

  it('a missing key reads as auto and writes nothing', () => {
    // DESIGN-212 F4: under the v2 defaults a missing key is keyboard auto-scrub (owner decision D1).
    expect(readControlSettings()).toEqual({ scrubMode: 'auto', scrubWhileMoving: true, scrubWithLeftShift: false });
    expect(readControlSettings()).toEqual({ scrubMode: 'auto', scrubWhileMoving: true, scrubWithLeftShift: false });
    expect(storage.writes).toEqual([]);
  });

  it('a corrupt value reads as defaults and is left alone until the player changes something', () => {
    storage.setItem(CONTROLS_STORAGE_KEY, '{{');
    storage.writes.length = 0;
    // DESIGN-212 F4: the defaults are v2, so a corrupt value reads as auto.
    expect(readControlSettings().scrubWhileMoving).toBe(true);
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
      scrubModeChosen: true, // DESIGN-212 F1: a deliberate scrub write is marked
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
    // DESIGN-212 F4: unreadable storage reads the v2 defaults (keyboard auto-scrub).
    expect(readControlSettings()).toEqual({ scrubMode: 'auto', scrubWhileMoving: true, scrubWithLeftShift: false });
    expect(writeScrubWhileMoving(true)).toBe(false);
    expect(writeScrubWithLeftShift(true)).toBe(false);
  });

  it('adding Left Shift is written under the key by read-modify-write, and nowhere else', () => {
    storage.setItem(CONTROLS_STORAGE_KEY, '{"v":1,"scrubMode":"auto","future":{"x":1}}');
    storage.writes.length = 0;
    expect(writeScrubWithLeftShift(true)).toBe(true);
    expect(storage.writes).toEqual([CONTROLS_STORAGE_KEY]);
    expect(JSON.parse(storage.get(CONTROLS_STORAGE_KEY) ?? 'null')).toEqual({ v: 1, scrubMode: 'auto', future: { x: 1 }, kbm: { scrub: ['k:44', 'k:225'] } });
    expect(readControlSettings()).toEqual({ scrubMode: 'auto', scrubWhileMoving: true, scrubWithLeftShift: true });
  });
});
