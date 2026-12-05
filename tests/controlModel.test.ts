import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyBindingEdit,
  availableActions,
  CONTROL_ACTIONS,
  controlDefaults,
  effectiveTable,
  parseControlModel,
  validateBinding,
  withControlChanges,
  type BindingTable,
  type ControlPlatform,
} from '../src/engine/controls/controlBindings';

// Slice 2.1, the model twins (A1–A4, A3-global): actions and scopes, the legacy and new default
// tables, the effective table with overrides and repair, validation with Swap/Replace and the
// never-empty rule (K6, K7), and the full settings shape with read-modify-write. Its twin is
// native-apple/Tests/MouthLifeCoreTests/ControlModelTests.swift; both read
// tests/fixtures/controlBindings.json (bindings.actions … effective, settings.model and write).

type Json = Record<string, unknown>;
const fixture = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'controlBindings.json'), 'utf8')) as {
  bindings: {
    actions: { name: string; scope: string }[];
    available: Record<string, string[]>;
    defaults: Record<string, Record<string, BindingTable>>;
    bases: Record<string, { version: 'legacy' | 'v2'; raw: string | null }>;
    validate: Array<{ name: string; platform: ControlPlatform; base: string; action: string; class: 'kbm' | 'pad'; token: string; mode: 'add' | 'change'; oldToken?: string; expect: Json }>;
    edits: Array<{ name: string; platform: ControlPlatform; base: string; edits: Json[]; expect: Json & { status: string; reason?: string; kbm?: Json; pad?: Json } }>;
    effective: Array<{ name: string; platform: ControlPlatform; version: 'legacy' | 'v2'; raw: string | null; expect: { kbm?: Json; pad?: Json } }>;
  };
  settings: {
    model: Array<{ name: string; raw: string | null; version: 'legacy' | 'v2'; expect: Json }>;
    write: Array<{ name: string; raw: string | null; patch: Json; stored: Json }>;
  };
};
const B = fixture.bindings;

function defaultsFor(raw: string | null, version: 'legacy' | 'v2', platform: ControlPlatform): BindingTable {
  return controlDefaults(version === 'legacy' ? 'legacy' : parseControlModel(raw).preset, platform);
}
function base(name: string, platform: ControlPlatform) {
  const b = B.bases[name];
  return { table: effectiveTable(parseControlModel(b.raw), platform, b.version), defaults: defaultsFor(b.raw, b.version, platform) };
}

describe('actions and scopes (2.1)', () => {
  it('lists every action with its scope', () => {
    expect(CONTROL_ACTIONS.map(({ name, scope }) => ({ name, scope }))).toEqual(B.actions);
  });
  it.each(Object.entries(B.available))('%s offers its actions', (platform, names) => {
    expect(availableActions(platform as ControlPlatform)).toEqual(names);
  });
});

describe('default tables (A2)', () => {
  for (const [version, platforms] of Object.entries(B.defaults)) {
    for (const [platform, table] of Object.entries(platforms)) {
      it(`${version} on ${platform}`, () => {
        expect(controlDefaults(version as 'legacy' | 'lsemi' | 'jkl', platform as ControlPlatform)).toEqual(table);
      });
    }
  }
  it('iPhone and iPad use the Mac tables', () => {
    for (const v of ['legacy', 'lsemi', 'jkl'] as const) expect(controlDefaults(v, 'ios')).toEqual(controlDefaults(v, 'mac'));
  });
  it('no token appears twice in a class, and jkl changes exactly three slots', () => {
    for (const v of ['legacy', 'lsemi', 'jkl'] as const) {
      for (const cls of ['kbm', 'pad'] as const) {
        const all = Object.values(controlDefaults(v, 'web')[cls]).flat();
        expect(new Set(all).size, `${v} ${cls}`).toBe(all.length);
      }
    }
    const ls = controlDefaults('lsemi', 'web').kbm;
    const jkl = controlDefaults('jkl', 'web').kbm;
    let changed = 0;
    for (const a of Object.keys(ls) as Array<keyof typeof ls>) ls[a].forEach((t, i) => (changed += t === jkl[a][i] ? 0 : 1));
    expect(changed).toBe(3);
  });
});

describe('effective table: overrides and repair (A4)', () => {
  it.each(B.effective.map((v) => [v.name, v] as const))('%s', (_n, v) => {
    const table = effectiveTable(parseControlModel(v.raw), v.platform, v.version);
    for (const cls of ['kbm', 'pad'] as const) {
      for (const [action, tokens] of Object.entries(v.expect[cls] ?? {})) {
        expect(table[cls][action as keyof BindingTable['kbm']], `${cls}.${action}`).toEqual(tokens);
      }
    }
    // the reverse index holds: one action per token per class
    for (const cls of ['kbm', 'pad'] as const) {
      const all = Object.values(table[cls]).flat();
      expect(new Set(all).size).toBe(all.length);
    }
  });
});

describe('validation (A3, A3-global)', () => {
  it.each(B.validate.map((v) => [v.name, v] as const))('%s', (_n, v) => {
    const { table, defaults } = base(v.base, v.platform);
    const result = validateBinding(table, defaults, {
      platform: v.platform,
      action: v.action as never,
      cls: v.class,
      token: v.token,
      mode: v.mode,
      oldToken: v.oldToken,
    });
    expect(result).toEqual(v.expect);
  });
});

describe('edits: Swap, Replace, remove and the never-empty rule (A3, K6, K7)', () => {
  it.each(B.edits.map((v) => [v.name, v] as const))('%s', (_n, v) => {
    let { table } = base(v.base, v.platform);
    const { defaults } = base(v.base, v.platform);
    let last: { status: string; reason?: string } = { status: 'ok' };
    for (const edit of v.edits) {
      const out = applyBindingEdit(table, defaults, v.platform, edit as never);
      table = out.table;
      last = { status: out.status, ...(out.reason ? { reason: out.reason } : {}) };
    }
    expect(last).toEqual({ status: v.expect.status, ...(v.expect.reason ? { reason: v.expect.reason } : {}) });
    for (const cls of ['kbm', 'pad'] as const) {
      for (const [action, tokens] of Object.entries(v.expect[cls] ?? {})) {
        expect(table[cls][action as keyof BindingTable['kbm']], `${cls}.${action}`).toEqual(tokens);
      }
    }
  });
});

describe('settings model: parse and repair (A4)', () => {
  it.each(fixture.settings.model.map((v) => [v.name, v] as const))('%s', (_n, v) => {
    expect(parseControlModel(v.raw, v.version)).toEqual(v.expect);
  });
});

describe('settings model: read-modify-write (A4)', () => {
  it.each(fixture.settings.write.map((v) => [v.name, v] as const))('%s', (_n, v) => {
    const out = withControlChanges(v.raw, v.patch as never);
    expect(JSON.parse(out)).toEqual(v.stored);
    expect(withControlChanges(out, v.patch as never)).toBe(out);
    expect(out).not.toContain('layoutNoticeSeen');
  });
});
