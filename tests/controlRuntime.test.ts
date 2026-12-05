import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONTROL_KEY_ROWS, type ControlActionName, type ControlPlatform, effectiveTable, parseControlModel } from '../src/engine/controls/controlBindings';
import { fillLabels, keyLabel, learnKeyLabel, legendScheme, legendSlot, type LegendScheme, spokenKeyName, usKeyLabel } from '../src/engine/controls/controlLegend';
import { ControlMailbox, type ControlMailboxState, emptyMailbox } from '../src/engine/controls/controlMailbox';
import { emptyMergeState, type MergeCommand, mergeCommand } from '../src/engine/controls/controlMerge';
import { type ControlLane, ControlResolver, nextPadHeld } from '../src/engine/controls/controlResolver';
import {
  familyFromGamepadId,
  familyFromProductCategory,
  PAD_FAMILIES,
  PAD_GLYPH_TABLE,
  type PadFamily,
  padTokenGlyph,
  resolvePadFamily,
} from '../src/engine/controls/padGlyphs';
import { compactToastText } from '../src/ui/hudHelpers';

// Slice 2.2: the resolver, mailbox, merge, legend and glyph twins. Its twin is
// native-apple/Tests/MouthLifeCoreTests/ControlRuntimeTests.swift; both read
// tests/fixtures/controlBindings.json (resolver, pad, mailbox, command, legend, labels, glyphs).

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fx = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'controlBindings.json'), 'utf8')) as any;

type Step =
  | { op: 'press'; token: string; lane: ControlLane; fresh?: boolean; aim?: { x: number; z: number }; immediate?: string[] }
  | { op: 'release'; token: string; lane: ControlLane }
  | { op: 'letGo' }
  | { op: 'resetScrub'; mode: 'hold' | 'toggle' | 'auto'; cls?: 'kbm' | 'pad' }
  | { op: 'toggleAutoScrub'; raw: string | null; stored: Record<string, unknown>; mode: 'hold' | 'toggle' | 'auto'; cls?: 'kbm' | 'pad'; padMode?: 'hold' | 'toggle' | 'auto' }
  | { op: 'paused'; value: boolean }
  | { op: 'baseline'; lane: ControlLane; tokens: string[] }
  | { op: 'retable'; model: unknown; settings: never }
  | { op: 'letGoLane'; lane: ControlLane }
  | { op: 'dropEdges'; lane: ControlLane }
  | { op: 'publish' }
  | { op: 'step'; analog?: { stickX: number; stickZ: number }; expect: Partial<ControlMailboxState> };

type ResolverVector = { name: string; platform: ControlPlatform; version: 'legacy' | 'v2'; settings: never; steps: Step[] };

// resolver.vectors (A5, A6, A13-pure) and resolver.scrubByClass (DESIGN-212 A59: each class's own scrub mode).
const RESOLVER_SECTIONS: [string, ResolverVector[]][] = [
  ['resolver (A5, A6, A13-pure)', fx.resolver.vectors],
  ['resolver: scrub by class (A59)', fx.resolver.scrubByClass],
];

for (const [title, vectors] of RESOLVER_SECTIONS) {
  describe(title, () => {
    for (const v of vectors) {
      it(v.name, () => {
        const r = new ControlResolver(effectiveTable(parseControlModel(null), v.platform, v.version), v.settings);
        const mb = new ControlMailbox();
        v.steps.forEach((s, i) => {
          const at = `${v.name} step ${i}`;
          switch (s.op) {
            case 'press':
              expect(r.press(s.token, s.lane, s.fresh ?? true, s.aim ?? null), at).toEqual(s.immediate ?? []);
              break;
            case 'release':
              r.release(s.token, s.lane);
              break;
            case 'letGo':
              r.letGo();
              break;
            case 'resetScrub':
              r.resetScrub(s.mode, s.cls ?? 'kbm');
              break;
            case 'toggleAutoScrub': {
              // 2.6a: the read-modify-write first, then resetScrub with the new mode, for the class pressed.
              const out = r.toggleAutoScrub(s.raw, v.version, s.cls ?? 'kbm');
              expect(JSON.parse(out.raw), at).toEqual(s.stored);
              expect(out.scrubMode, at).toBe(s.mode);
              expect(s.cls === 'pad' ? r.padScrubMode : r.scrubMode, at).toBe(s.mode);
              if (s.padMode) expect(r.padScrubMode, at).toBe(s.padMode);
              break;
            }
            case 'paused':
              r.setPaused(s.value);
              break;
            case 'baseline':
              r.baseline(s.lane, s.tokens);
              break;
            case 'retable':
              r.retable(effectiveTable(parseControlModel(JSON.stringify(s.model)), v.platform, v.version), s.settings);
              break;
            case 'letGoLane':
              r.letGoLane(s.lane);
              break;
            case 'dropEdges':
              r.dropEdges(s.lane);
              break;
            case 'publish':
              r.publish(mb);
              break;
            case 'step': {
              r.publish(mb, s.analog ? { stickX: s.analog.stickX, stickZ: s.analog.stickZ, aimX: 0, aimZ: 0, aimLive: false } : undefined);
              const got = mb.take();
              for (const [k, want] of Object.entries(s.expect)) expect(got[k as keyof ControlMailboxState], `${at}: ${k}`).toBe(want);
              break;
            }
          }
        });
      });
    }
  });
}

describe('controller buttons (A6 RT hysteresis, A13)', () => {
  for (const v of fx.pad.vectors as { name: string; index: number; values: number[]; expect: boolean[] }[]) {
    it(v.name, () => {
      let mask = 0;
      const got = v.values.map((value) => {
        const values = new Array<number>(16).fill(0);
        values[v.index] = value;
        mask = nextPadHeld(mask, values);
        return (mask & (1 << v.index)) !== 0;
      });
      expect(got).toEqual(v.expect);
    });
  }
});

describe('mailbox (A5b)', () => {
  for (const v of fx.mailbox.vectors as { name: string; ops: { op: string; update?: Partial<ControlMailboxState>; expect?: Partial<ControlMailboxState> }[] }[]) {
    it(v.name, () => {
      const mb = new ControlMailbox();
      for (const o of v.ops) {
        if (o.op === 'merge') mb.merge({ ...emptyMailbox(), ...o.update });
        else if (o.op === 'clear') mb.clear();
        else {
          const got = mb.take();
          for (const [k, want] of Object.entries(o.expect ?? {})) expect(got[k as keyof ControlMailboxState], `${v.name}: ${k}`).toBe(want);
        }
      }
    });
  }

  it('A24r: take() returns the same object every call', () => {
    const mb = new ControlMailbox();
    const first = mb.take();
    mb.merge({ ...emptyMailbox(), scanFire: true });
    expect(mb.take()).toBe(first);
    expect(first.scanFire).toBe(true);
  });
});

describe('merge into the session command (§2.7, §2.8)', () => {
  const env = { probe: fx.command.probe as { x: number; z: number }, flossLength: fx.command.flossLength as number };
  type MergeStep = { base: MergeCommand; mailbox: Partial<ControlMailboxState>; zipActive: boolean; surgeAutoReady?: boolean; expect: Partial<MergeCommand> };
  for (const v of fx.command.vectors as { name: string; steps: MergeStep[] }[]) {
    it(v.name, () => {
      const state = emptyMergeState();
      v.steps.forEach((s, i) => {
        // A step that omits surgeAutoReady reads true (command._comment26a).
        const got = mergeCommand(s.base, { ...emptyMailbox(), ...s.mailbox }, { ...env, zipActive: s.zipActive, surgeAutoReady: s.surgeAutoReady ?? true }, state);
        for (const [k, want] of Object.entries(s.expect)) expect(got[k as keyof MergeCommand], `${v.name} step ${i}: ${k}`).toEqual(want);
      });
    });
  }
});

describe('legends (A9)', () => {
  for (const v of fx.legend.scheme as { name: string; inputs: never; expect: LegendScheme }[]) {
    it(`scheme: ${v.name}`, () => expect(legendScheme(v.inputs)).toBe(v.expect));
  }
  it('slots', () => {
    for (const v of fx.legend.slot as { version: 'legacy' | 'v2'; action: ControlActionName; scheme: LegendScheme; expect: string | null; label?: string }[]) {
      const slot = legendSlot(v.action, v.scheme, effectiveTable(parseControlModel(null), 'web', v.version));
      expect(slot, `${v.version} ${v.action} ${v.scheme}`).toBe(v.expect);
      if (v.label) expect(padTokenGlyph('xbox', slot ?? '')?.label).toBe(v.label);
    }
  });
});

describe('labels (A10, A11)', () => {
  it('US labels', () => {
    for (const [token, label] of fx.labels.us as [string, string][]) expect(usKeyLabel(token), token).toBe(label);
  });
  it('every key and mouse token has a US label', () => {
    for (const r of CONTROL_KEY_ROWS) expect(usKeyLabel(`k:${r.hid}`), r.name).toBeTruthy();
    for (let m = 0; m <= 4; m++) expect(usKeyLabel(`m:${m}`)).toBeTruthy();
  });
  it('learning (F17)', () => {
    for (const v of fx.labels.learn as { key: string; mods: Record<string, boolean>; expect: string | null }[]) {
      expect(learnKeyLabel(v.key, { shift: false, alt: false, altGraph: false, ...v.mods }), JSON.stringify(v)).toBe(v.expect);
    }
  });
  it('the shown label prefers special names, then the learned label', () => {
    for (const v of fx.labels.shown as { token: string; learned: Record<string, string>; expect: string }[]) {
      expect(keyLabel(v.token, v.learned)).toBe(v.expect);
    }
  });
  it('spoken names (F18)', () => {
    for (const [token, printed, spoken] of fx.labels.spoken as [string, string, string][]) expect(spokenKeyName(token, printed)).toBe(spoken);
  });
  it('templates and compact toasts (A11)', () => {
    for (const v of fx.labels.fill as { template: string; labels: string[]; expect: string }[]) expect(fillLabels(v.template, v.labels)).toBe(v.expect);
    for (const [msg, compact] of fx.labels.compactToast as [string, string][]) {
      expect(compactToastText(msg, true)).toBe(compact);
      expect(compactToastText(msg, false)).toBe(msg);
    }
  });
});

describe('glyph families (A39, K10)', () => {
  it('Gamepad.id', () => {
    for (const [id, mapping, family] of fx.glyphs.ids as [string, string, PadFamily][]) expect(familyFromGamepadId(id, mapping), id).toBe(family);
  });
  it('productCategory', () => {
    for (const [cat, family] of fx.glyphs.categories as [string, PadFamily][]) expect(familyFromProductCategory(cat), cat).toBe(family);
  });
  it('the table, with a label and a spoken name for 0-15 in every family', () => {
    expect(PAD_GLYPH_TABLE).toEqual(fx.glyphs.table);
    for (const f of PAD_FAMILIES) {
      expect(PAD_GLYPH_TABLE[f]).toHaveLength(16);
      for (const g of PAD_GLYPH_TABLE[f]) expect(g.label && g.spoken && g.symbol).toBeTruthy();
    }
    expect(PAD_FAMILIES.map((f) => PAD_GLYPH_TABLE[f][0].spoken)).toEqual(['A', 'Cross', 'B', 'bottom face button']);
  });
  it('resolution: manual choice, detected, last seen, host default', () => {
    for (const v of fx.glyphs.resolve as { expect: PadFamily }[]) expect(resolvePadFamily(v as never), JSON.stringify(v)).toBe(v.expect);
  });
});
