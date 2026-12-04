import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { codeFromHid, controlDefaults, effectiveTable, parseControlModel, type ScrubMode } from '../src/engine/controls/controlBindings';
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
  for (const v of g.block as { name: string; env: GuideEnv; input: GuideInput; scrubMode: ScrubMode; expect: unknown }[]) {
    it(`How buttons work: ${v.name}`, () => expect(howButtonsWork(v.env, v.input, v.scrubMode)).toEqual(v.expect));
  }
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
 * Interim guard (J5): until 2.3a routes the web through the table, the keys and buttons the game
 * reads are literals in InputManager, GamepadInput and the pause sheet. They must equal
 * `defaults.legacy`, so the guide cannot disagree with the game.
 */
describe('interim guard: today’s web input literals equal defaults.legacy (J5)', () => {
  const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
  const legacy = controlDefaults('legacy', 'web');
  const codes = (tokens: string[]) => tokens.map((t) => codeFromHid(Number(t.slice(2))));

  it('keyboard: movement, Scrub, Floss, Surge, Scan', () => {
    const src = read('src/engine/InputManager.ts');
    const moves: [string, string[]][] = [['moveX -= 1', legacy.kbm.moveLeft], ['moveX += 1', legacy.kbm.moveRight], ['moveZ -= 1', legacy.kbm.moveUp], ['moveZ += 1', legacy.kbm.moveDown]];
    for (const [effect, tokens] of moves) {
      const cond = codes(tokens).map((c) => `this.keysDown.has('${c}')`).join(' || ');
      expect(src, effect).toContain(`if (${cond}) ${effect};`);
    }
    expect(legacy.kbm.scrub).toEqual(['k:44']);
    expect(src).toContain(`this.keysDown.has('${codes(legacy.kbm.scrub)[0]}') ||`);
    expect(src).toContain(`if (code === '${codes(legacy.kbm.floss)[0]}') {`);
    expect(src).toContain(`} else if (code === '${codes(legacy.kbm.surge)[0]}') {`);
    expect(src).toContain(`} else if (code === '${codes(legacy.kbm.scan)[0]}') {`);
    expect([legacy.kbm.floss, legacy.kbm.surge, legacy.kbm.scan].map((t) => t.length)).toEqual([1, 1, 1]);
  });

  it('keyboard: Esc and P pause, F is full screen', () => {
    expect(legacy.kbm.pause).toEqual(['k:41', 'k:19']);
    const hud = read('src/ui/TelemetryHudOverlay.ts');
    expect(hud).toContain("if (e.key === 'Escape') {");
    expect(hud).toContain("(e.key === 'p' || e.key === 'P')");
    expect(codes(legacy.kbm.fullscreen)).toEqual(['KeyF']);
    expect(read('src/main.ts')).toContain("e.code !== 'KeyF'");
  });

  it('controller: the standard buttons GamepadInput reads', () => {
    const src = read('src/engine/GamepadInput.ts');
    const idx = (tokens: string[]) => tokens.map((t) => Number(t.slice(2)));
    expect(src).toContain(`const confirm = down(pad, ${idx(legacy.pad.scrub)[0]});`);
    expect(src).toContain(`const scrubHeld = confirm || down(pad, ${idx(legacy.pad.scrub)[1]}, TRIGGER_THRESHOLD);`);
    expect(src).toContain(`const floss = ${idx(legacy.pad.floss).map((i) => `down(pad, ${i})`).join(' || ')};`);
    expect(src).toContain(`const rinse = ${idx(legacy.pad.surge).map((i) => `down(pad, ${i})`).join(' || ')};`);
    expect(src).toContain(`const scan = down(pad, ${idx(legacy.pad.scan)[0]});`);
    expect(src).toContain(`const pause = down(pad, ${idx(legacy.pad.pause)[0]});`);
    const dirs: [string, string[]][] = [['leftPressed', legacy.pad.moveLeft], ['rightPressed', legacy.pad.moveRight], ['upPressed', legacy.pad.moveUp], ['downPressed', legacy.pad.moveDown]];
    for (const [name, tokens] of dirs) expect(src).toContain(`const ${name} = down(pad, ${idx(tokens)[0]});`);
  });
});
