import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CONTROLS_DEFAULTS_VERSION,
  effectiveTable,
  initialLayoutNoticeSeen,
  layoutNoticeDue,
  layoutNoticeVersion,
  parseControlModel,
  SURGE_AUTOFIRE_AVAILABLE,
  surgeModeInForce,
  withToggledAutoScrub,
  type SurgeMode,
} from '../src/engine/controls/controlBindings';
import { ControlMailbox } from '../src/engine/controls/controlMailbox';
import { ControlResolver } from '../src/engine/controls/controlResolver';

// Slice 2.6a (lane T), the pure rules behind the hold options and the defaults flip: the RB
// toggle's read-modify-write and its call order with resetScrub, the Fire when full hold-back flag,
// the defaults version both editions read, and the one-time layout notice (A33). Its twin is
// native-apple/Tests/MouthLifeCoreTests/ControlHoldOptionsTests.swift; both read
// tests/fixtures/controlBindings.json (bindings.defaultsVersion; settings.toggleAutoScrub,
// surgeAutoFireAvailable, surgeModeInForce, noticeVersion and layoutNotice; resolver.vectors runs
// the toggleAutoScrub op in tests/controlRuntime.test.ts).

const fx = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'controlBindings.json'), 'utf8')) as {
  bindings: { defaultsVersion: 'legacy' | 'v2' };
  settings: {
    toggleAutoScrub: { name: string; raw: string | null; version: 'legacy' | 'v2'; stored: Record<string, unknown>; scrubMode: string }[];
    surgeAutoFireAvailable: boolean;
    surgeModeInForce: { stored: SurgeMode; available: boolean; expect: SurgeMode }[];
    noticeVersion: ['legacy' | 'v2', number][];
    layoutNotice: { name: string; raw: string | null; saveExists: boolean; version: 'legacy' | 'v2'; seen: number; due: boolean }[];
  };
};

describe('toggleAutoScrub read-modify-write (A6, §2.7)', () => {
  it.each(fx.settings.toggleAutoScrub.map((v) => [v.name, v] as const))('%s', (_n, v) => {
    const out = withToggledAutoScrub(v.raw, v.version);
    expect(JSON.parse(out)).toEqual(v.stored);
    expect(parseControlModel(out, v.version).scrubMode).toBe(v.scrubMode);
  });

  it('toggling twice from hold or toggle comes back to the same mode', () => {
    for (const start of ['hold', 'toggle'] as const) {
      const raw = JSON.stringify({ v: 1, scrubMode: start });
      // Legacy: a stored hold with no scrubModeChosen is hold in force (under v2 it reads auto; A41).
      const there = withToggledAutoScrub(raw, 'legacy');
      expect(parseControlModel(there, 'legacy').scrubMode).toBe('auto');
      expect(parseControlModel(withToggledAutoScrub(there, 'legacy'), 'legacy').scrubMode).toBe(start);
    }
  });

  it('the resolver stores first, then resets scrub with the new mode (not a let-go)', () => {
    const table = effectiveTable(parseControlModel(null), 'web', 'legacy');
    const r = new ControlResolver(table, { scrubMode: 'hold', flossMode: 'tap', surgeMode: 'press' });
    const mb = new ControlMailbox();
    r.press('k:26', 'dom', true);
    r.press('k:44', 'dom', true);
    const out = r.toggleAutoScrub('{"v":1,"scrubMode":"hold"}');
    expect(out.scrubMode).toBe('auto');
    // DESIGN-212 F1: a deliberate scrub write also stores scrubModeChosen.
    expect(JSON.parse(out.raw)).toEqual({ v: 1, scrubMode: 'auto', scrubModeBeforeAuto: 'hold', scrubModeChosen: true });
    expect(r.scrubMode).toBe('auto');
    r.publish(mb);
    const got = mb.take();
    expect(got.moveZ).toBe(-1);
    expect(got.scrubWhileMoving).toBe(true);
  });
});

describe('Fire when full hold-back (A8)', () => {
  it('the flag is the same in both editions', () => {
    expect(SURGE_AUTOFIRE_AVAILABLE).toBe(fx.settings.surgeAutoFireAvailable);
  });
  it.each(fx.settings.surgeModeInForce.map((v) => [`${v.stored}, available ${v.available}`, v] as const))('%s', (_n, v) => {
    expect(surgeModeInForce(v.stored, v.available)).toBe(v.expect);
  });
  it('a stored autoFire still parses and is kept while held back', () => {
    expect(parseControlModel('{"v":1,"surgeMode":"autoFire"}').surgeMode).toBe('autoFire');
  });
  it('the resolver publishes auto-fire only while the flag is on', () => {
    const r = new ControlResolver(effectiveTable(parseControlModel(null), 'web', 'v2'), { scrubMode: 'hold', flossMode: 'tap', surgeMode: 'autoFire' });
    expect(r.levels().surgeAuto).toBe(SURGE_AUTOFIRE_AVAILABLE);
  });
});

describe('defaults version (2.12 prep)', () => {
  it('both editions read the same defaults version', () => {
    expect(CONTROLS_DEFAULTS_VERSION).toBe(fx.bindings.defaultsVersion);
  });
});

describe('layout notice (A33)', () => {
  it('notice versions', () => {
    for (const [version, n] of fx.settings.noticeVersion) expect(layoutNoticeVersion(version), version).toBe(n);
  });
  it.each(fx.settings.layoutNotice.map((v) => [v.name, v] as const))('%s', (_n, v) => {
    const model = v.raw === null ? null : parseControlModel(v.raw);
    expect(initialLayoutNoticeSeen(model, v.saveExists, v.version)).toBe(v.seen);
    expect(layoutNoticeDue(model, v.saveExists, v.version)).toBe(v.due);
  });
});
