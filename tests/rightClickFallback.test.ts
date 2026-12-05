import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { controlDefaults, effectiveTable, parseControlModel } from '../src/engine/controls/controlBindings';
import { rightClickFallsBackToFloss } from '../src/engine/rightClickFloss';
import { legendContext } from '../src/ui/controlLabels';

// The legacy right-click Floss (the "m:2 gap") is driven by the tables, not by the defaults version's
// name, so slice 2.12 switches it off by switching the defaults alone: right-click falls back to Floss
// only while nothing is bound to it and the defaults in force have no right-click slot at all (today's
// table). Under §4's defaults right-click is a Floss slot, so the resolver plays it, and a player who
// removed it keeps it removed.

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

describe('right-click fallback from the tables (2.12 needs no InputManager edit)', () => {
  const legacy = controlDefaults('legacy', 'web');
  const lsemi = controlDefaults('lsemi', 'web');

  it('legacy defaults, right-click unbound: falls back to Floss', () => {
    expect(rightClickFallsBackToFloss(effectiveTable(parseControlModel(null), 'web', 'legacy'), legacy)).toBe(true);
  });

  it('legacy defaults, right-click bound to Scan: the table plays it, no fallback', () => {
    const table = effectiveTable(parseControlModel('{"v":1,"kbm":{"scan":["m:2"]}}'), 'web', 'legacy');
    expect(rightClickFallsBackToFloss(table, legacy)).toBe(false);
  });

  it('new defaults: right-click is a Floss slot, and removing it leaves no fallback', () => {
    const table = effectiveTable(parseControlModel(null), 'web', 'v2');
    expect(table.kbm.floss).toContain('m:2');
    expect(rightClickFallsBackToFloss(table, lsemi)).toBe(false);
    const removed = effectiveTable(parseControlModel('{"v":1,"kbm":{"floss":["k:15","k:8"]}}'), 'web', 'v2');
    expect(removed.kbm.floss).not.toContain('m:2');
    expect(rightClickFallsBackToFloss(removed, lsemi)).toBe(false);
  });

  it('the legends read the same rule', () => {
    const table = effectiveTable(parseControlModel(null), 'web', 'legacy');
    // DESIGN-212 F4: the defaults in force are v2 now, so the legacy case names its own defaults.
    expect(legendContext({ table, scheme: 'wasdMouse', family: 'xbox', defaults: legacy }).rightClickFlosses).toBe(true);
    const removed = effectiveTable(parseControlModel('{"v":1,"kbm":{"floss":["k:15","k:8"]}}'), 'web', 'v2');
    expect(legendContext({ table: removed, scheme: 'wasdMouse', family: 'xbox', defaults: lsemi }).rightClickFlosses).toBe(false);
  });

  it('InputManager names no defaults version in its right-click branch', () => {
    const src = read('src/engine/InputManager.ts');
    expect(src).not.toMatch(/CONTROLS_DEFAULTS_VERSION === 'legacy'/);
    expect(src).toContain('rightClickFallsBackToFloss(');
    expect(read('src/ui/controlLabels.ts')).not.toMatch(/CONTROLS_DEFAULTS_VERSION === 'legacy'/);
  });
});
