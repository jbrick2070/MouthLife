import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CONTROLS_DEFAULTS_VERSION,
  effectiveTable,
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
// the defaults version both editions read (DESIGN-212 F2: the one-time layout notice is gone). Its twin is
// native-apple/Tests/MouthLifeCoreTests/ControlHoldOptionsTests.swift; both read
// tests/fixtures/controlBindings.json (bindings.defaultsVersion; settings.toggleAutoScrub,
// surgeAutoFireAvailable and surgeModeInForce; resolver.vectors runs the toggleAutoScrub op in
// tests/controlRuntime.test.ts).

const fx = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'controlBindings.json'), 'utf8')) as {
  bindings: { defaultsVersion: 'legacy' | 'v2' };
  settings: {
    toggleAutoScrub: { name: string; raw: string | null; version: 'legacy' | 'v2'; stored: Record<string, unknown>; scrubMode: string }[];
    surgeAutoFireAvailable: boolean;
    surgeModeInForce: { stored: SurgeMode; available: boolean; expect: SurgeMode }[];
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
    // DESIGN-212 F4: this pins the legacy read (an unchosen hold is hold), so it names the version.
    const out = r.toggleAutoScrub('{"v":1,"scrubMode":"hold"}', 'legacy');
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

// DESIGN-212 A42: slice 2.12 flips the defaults to v2 (owner: keyboard auto-scrub on, the controller keeps hold).
describe('the 2.12 defaults flip (DESIGN-212 A42)', () => {
  it('both editions play the v2 defaults', () => {
    expect(CONTROLS_DEFAULTS_VERSION).toBe('v2');
    expect(fx.bindings.defaultsVersion).toBe('v2');
  });

  /** The web stage with no controls key: the table and settings InputManager builds. */
  function freshStage() {
    const model = parseControlModel(null);
    const r = new ControlResolver(effectiveTable(model, 'web', CONTROLS_DEFAULTS_VERSION), {
      scrubMode: model.scrubMode,
      padScrubMode: model.padScrubMode,
      flossMode: model.flossMode,
      surgeMode: model.surgeMode,
    });
    return { r, mb: new ControlMailbox() };
  }

  it("with no key, L ; ' and E Q R and C X Z fire Floss, Surge and Scan", () => {
    const rows: [string, 'flossFire' | 'surgeFire' | 'scanFire'][] = [
      ['k:15', 'flossFire'], ['k:8', 'flossFire'], ['k:6', 'flossFire'],
      ['k:51', 'surgeFire'], ['k:20', 'surgeFire'], ['k:27', 'surgeFire'],
      ['k:52', 'scanFire'], ['k:21', 'scanFire'], ['k:29', 'scanFire'],
    ];
    for (const [token, edge] of rows) {
      const { r, mb } = freshStage();
      r.press(token, 'dom', true);
      r.publish(mb);
      expect(mb.take()[edge], token).toBe(true);
    }
  });

  it('with no key, P pauses', () => {
    const { r } = freshStage();
    expect(r.press('k:19', 'dom', true)).toEqual(['pause']);
  });

  it('with no key, moving with keys scrubs; the stick and the D-pad do not; RT scrubs while held', () => {
    const keys = freshStage();
    keys.r.press('k:26', 'dom', true);
    keys.r.publish(keys.mb);
    expect(keys.mb.take().scrubWhileMoving, 'W').toBe(true);

    const dpad = freshStage();
    dpad.r.press('p:12', 'pad', true);
    dpad.r.publish(dpad.mb);
    expect(dpad.mb.take().scrubWhileMoving, 'D-pad up').toBe(false);

    const stick = freshStage();
    stick.r.publish(stick.mb, { stickX: 0, stickZ: 0.5, aimX: 0, aimZ: 0, aimLive: false });
    expect(stick.mb.take().scrubWhileMoving, 'stick').toBe(false);

    const rt = freshStage();
    rt.r.press('p:7', 'pad', true);
    rt.r.publish(rt.mb);
    expect(rt.mb.take().scrubHeld, 'RT').toBe(true);
  });

  it("with no key, RB turns the controller's auto-scrub on first, and the keyboard's stays on", () => {
    const { r } = freshStage();
    expect(r.press('p:5', 'pad', true)).toEqual(['toggleAutoScrub']);
    const out = r.toggleAutoScrub(null, CONTROLS_DEFAULTS_VERSION, 'pad');
    expect(out.scrubMode).toBe('auto');
    expect(r.padScrubMode).toBe('auto');
    expect(r.scrubMode).toBe('auto');
    const stored = parseControlModel(out.raw);
    expect(stored.padScrubMode).toBe('auto');
    expect(stored.scrubMode).toBe('auto');
  });
});
