import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  codeFromHid, controlDefaults, effectiveTable, type FlossMode, parseControlModel, SURGE_AUTOFIRE_AVAILABLE, type ScrubMode, type SurgeMode,
} from '../src/engine/controls/controlBindings';
import {
  type GuideEnv,
  type GuideInput,
  guideInputs,
  guideOpensOn,
  guideOptions,
  type GuidePlatform,
  guideRows,
  howButtonsWork,
  steerEnabled,
} from '../src/engine/controls/controlsGuide';

// Slice 2.2g-a: the Controls screen's content model (A35). Its twin is
// native-apple/Tests/MouthLifeCoreTests/ControlsGuideTests.swift; both read
// tests/fixtures/controlBindings.json, guide.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const g = (JSON.parse(readFileSync(join(__dirname, 'fixtures', 'controlBindings.json'), 'utf8')) as any).guide;

describe('Controls guide model (A35)', () => {
  for (const v of g.inputs as { name: string; env: GuideEnv; inputs: [GuideInput, string | null][]; opensOn: GuideInput }[]) {
    it(`inputs: ${v.name}`, () => {
      expect(guideInputs(v.env).map((e) => [e.input, e.status])).toEqual(v.inputs);
      expect(guideOpensOn(v.env)).toBe(v.opensOn);
    });
  }
  for (const v of g.block as {
    name: string; env: GuideEnv; input: GuideInput; scrubMode: ScrubMode;
    flossMode?: FlossMode; surgeMode?: SurgeMode; surgeAutoFireAvailable?: boolean; expect: unknown;
  }[]) {
    it(`How buttons work: ${v.name}`, () =>
      expect(howButtonsWork(v.env, v.input, v.scrubMode, { flossMode: v.flossMode, surgeMode: v.surgeMode, surgeAutoFireAvailable: v.surgeAutoFireAvailable })).toEqual(v.expect));
  }
  it('How buttons work: defaults to Tap, Press and the A8 flag', () => {
    const mac = (g.block as { env: GuideEnv }[])[1].env;
    expect(howButtonsWork(mac, 'kbm', 'hold').floss).toEqual({ choices: ['tap', 'repeat'], value: 'tap' });
    expect(howButtonsWork(mac, 'kbm', 'hold').surge).toEqual(SURGE_AUTOFIRE_AVAILABLE ? { choices: ['press', 'autoFire'], value: 'press' } : null);
  });
  for (const v of g.rows as { name: string; platform: GuidePlatform; input: GuideInput; scrubMode: ScrubMode; swapSticks: boolean; steer: boolean; duoFoldSeen: boolean; expect: unknown }[]) {
    it(`rows: ${v.name}`, () => {
      const platform = v.platform === 'web' ? 'web' : v.platform === 'mac' ? 'mac' : 'ios';
      const table = effectiveTable(parseControlModel(null), platform, 'legacy');
      expect(guideRows(v.input, { platform: v.platform, table, scrubMode: v.scrubMode, swapSticks: v.swapSticks, steer: v.steer, duoFoldSeen: v.duoFoldSeen })).toEqual(v.expect);
    });
  }
  it('options per input', () => {
    for (const [platform, input, duo, options] of g.options as [GuidePlatform, GuideInput, boolean, string[]][]) {
      expect(guideOptions(input, platform, duo), `${platform} ${input} ${duo}`).toEqual(options);
    }
  });
  it('steer three-state (K4)', () => {
    for (const [stored, coarse, on] of g.steer as ['on' | 'off' | 'auto' | null, boolean, boolean][]) expect(steerEnabled(stored, coarse)).toBe(on);
  });
});

/**
 * Interim guard (J5), after slice 2.3a: the stage reads keys, mouse buttons and the controller
 * through the table the guide shows (webControlTable and InputManager build the same effective
 * table), and since 2.3b so do Pause, Mute and Full screen. Start stays a literal until the menu
 * routes read the table, and must still equal `defaults.legacy`.
 */
describe('interim guard: the web stage reads the guide’s table (J5)', () => {
  const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
  const legacy = controlDefaults('legacy', 'web');
  const codes = (tokens: string[]) => tokens.map((t) => codeFromHid(Number(t.slice(2))));

  it('keyboard, mouse and controller: the stage and the guide build one table', () => {
    const table = "effectiveTable(parseControlModel(this.controlsRaw), 'web', CONTROLS_DEFAULTS_VERSION)";
    expect(read('src/engine/InputManager.ts')).toContain(table);
    // 2.3c: webControlTable moved to controlLabels.ts with the other legend sources.
    expect(read('src/ui/controlLabels.ts')).toContain("effectiveTable(parseControlModel(readRaw(storage)), 'web', CONTROLS_DEFAULTS_VERSION)");
    // DESIGN-212 F4: slice 2.12 flips the defaults to v2.
    expect(read('src/engine/controls/controlBindings.ts')).toContain("export const CONTROLS_DEFAULTS_VERSION: 'legacy' | 'v2' = 'v2';");
  });

  it('keyboard: Pause, Mute and Full screen read the same table (2.3b)', () => {
    expect(legacy.kbm.pause).toEqual(['k:41', 'k:19']);
    expect(codes(legacy.kbm.fullscreen)).toEqual(['KeyF']);
    expect(read('src/ui/TelemetryHudOverlay.ts')).toContain('this.input.keyAction(e.code)');
    expect(read('src/main.ts')).toContain('globalKeyAction(e, e.target, input.getControlTable())');
  });

  it('controller: Start still pauses from the snapshot until 2.3b', () => {
    expect(legacy.pad.pause).toEqual(['p:9']);
    expect(read('src/engine/GamepadInput.ts')).toContain(`const pause = down(pad, ${Number(legacy.pad.pause[0].slice(2))});`);
  });
});
