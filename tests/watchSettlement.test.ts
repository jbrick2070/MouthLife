import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import {
  SaveSystem,
  createDefaultSave,
  decodeSaveFromSyncCode,
  encodeSaveToSyncCode,
  mergeConcurrentSaves,
  mergeSaves,
} from '../src/engine/persistence/SaveSystem';
import { LOCAL_SAVE_FIELDS } from '../src/engine/persistence/watchLocal';
import type { MouthLifeSaveV2 } from '../src/engine/types';
import { World, type Expect, type Step } from './helpers/watchWorld';

/**
 * W2a: every row of docs/wearos-settlement-state-table.md, frozen as data in
 * tests/fixtures/watchSettlement.json, run against the real save loader and settlement with the
 * three-layer fakes of tests/helpers/watchWorld.ts (per-key rollback).
 */

interface Row {
  id: string;
  section: string;
  subject: 'page' | 'journal-spec' | 'watch-spec' | 'unit';
  title: string;
  check?: string;
  steps?: Step[];
  variants?: { name: string; steps: Step[]; expect?: Expect }[];
  expect?: Expect;
  final?: boolean;
}

const FIXTURE = JSON.parse(
  readFileSync(join(__dirname, 'fixtures', 'watchSettlement.json'), 'utf8')
) as { version: number; macros: Record<string, Step[]>; rows: Row[] };

const TABLE = readFileSync(join(__dirname, '..', 'docs', 'wearos-settlement-state-table.md'), 'utf8');

const originalTz = process.env.TZ;
beforeEach(() => {
  process.env.TZ = 'America/Toronto';
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  process.env.TZ = originalTz;
});

describe('the settlement fixtures cover the state table', () => {
  it('has one fixture for every row id of the table, and none it does not name', () => {
    // Row ids as the table writes them in its first column: N0, N11b, G13b, E14a, T1, A-E2..E4, M1, RM1, W1.
    const tableIds = new Set<string>();
    for (const line of TABLE.split('\n')) {
      const m = /^\| (N\d+b?|W1|G\d+b?|E\d+[ab]?|T\d|M\d|RM\d|A-E[\d/.E]+) \|/.exec(line);
      if (m) tableIds.add(m[1]);
    }
    const fixtureIds = new Set(FIXTURE.rows.map((r) => r.id));
    // The table's grouped follow-up rows are one fixture each with variants.
    const grouped: Record<string, string> = { 'A-E2..E4': 'A-E2', 'A-E6/E7': 'A-E6', 'A-E10/E11': 'A-E10' };
    for (const id of tableIds) expect(fixtureIds.has(grouped[id] ?? id), `fixture for ${id}`).toBe(true);
    expect(tableIds.size).toBeGreaterThanOrEqual(70);
    for (const id of fixtureIds) expect([...tableIds].some((t) => (grouped[t] ?? t) === id), `${id} is a table row`).toBe(true);
  });
});

function runRow(row: Row, steps: Step[], expectation: Expect): () => Promise<void> {
  return async () => {
    const world = new World(FIXTURE.macros);
    await world.run(steps);
    world.check(expectation);
    if (row.final !== false) await world.finalInvariants();
  };
}

for (const row of FIXTURE.rows) {
  if (row.subject === 'unit') continue;
  describe(`${row.id} (${row.subject}): ${row.title}`, () => {
    if (row.variants) {
      for (const v of row.variants) {
        it(v.name, runRow(row, v.steps, { ...(row.expect ?? {}), ...(v.expect ?? {}) }), 20_000);
      }
    } else {
      it('ends as the table says', runRow(row, row.steps ?? [], row.expect ?? {}), 20_000);
    }
  });
}

// ------------------------------------------------------------------ found after the fixtures

describe('Q4 after an E5 retry at start (W6 review): the note still comes before watch brushes', () => {
  it('a start whose erase retry lands pays the phone note, then the watch brush', async () => {
    const world = new World(FIXTURE.macros);
    await world.run([
      { use: 'fresh' },
      // E5: the journal does not take the erase; the fresh save holds it
      { do: 'journal', fail: 'erased', times: 99 },
      { do: 'erase' },
      { do: 'flush' },
      { do: 'advance', sec: 600 },
      // in the fresh lineage: one full brush paid, so one full slot is left today; then a phone brush
      // left as a note and a watch brush the journal holds: whichever is paid first takes the slot
      { do: 'phoneBrush', id: 'P0' },
      { do: 'phoneBrush', id: 'P1', noteOnly: true },
      { do: 'watch', id: 'B' },
      { do: 'receive' },
      { do: 'kill' },
      // E6 at the next start: the retry lands, the pass starts again from a fresh snapshot
      { do: 'journal', fail: 'erased', times: 0 },
      { do: 'start' },
    ]);
    world.check({ header: { eraseId: 'e1' }, save: { eraseId: 'e1', answers: { B: 'tip5' } }, note: false, pays: { B: 1 } });
    await world.finalInvariants();
  }, 20_000);

  it('a start whose snapshot fails leaves its start work to the next drain, still before the watch brush', async () => {
    const world = new World(FIXTURE.macros);
    await world.run([
      { use: 'fresh' },
      { do: 'phoneBrush', id: 'P0' },
      { do: 'phoneBrush', id: 'P1', noteOnly: true },
      { do: 'kill' },
      // the listener appends B with the page dead
      { do: 'watch', id: 'B' },
      { do: 'receive' },
      // the start's snapshot fails; the next drain reads one
      { do: 'journal', fail: 'snapshot', times: 1 },
      { do: 'start' },
      { do: 'drain' },
    ]);
    world.check({ save: { answers: { B: 'tip5' } }, note: false, pays: { B: 1 } });
    await world.finalInvariants();
  }, 20_000);

  it('a journal that never reads does not hold back the phone note', async () => {
    const world = new World(FIXTURE.macros);
    await world.run([
      { use: 'fresh' },
      { do: 'phoneBrush', id: 'P1', noteOnly: true },
      { do: 'kill' },
      { do: 'journal', fail: 'snapshot', times: 99 },
      { do: 'start' },
    ]);
    world.check({ note: false });
    expect(world.phonePaid).toBe(1);
  }, 20_000);
});

describe('T4 at a new erase (W6 review): an answered entry the save lost is still carried', () => {
  it('the fresh save carries the journal answer of a full brush whose payment a rollback lost', async () => {
    const world = new World(FIXTURE.macros);
    await world.run([
      { use: 'fresh' },
      { use: 'paidA' },
      { do: 'kill' },
      // the save loses A's payment; the start cannot read the journal, so nothing is re-paid yet
      { do: 'rollback', key: 'save', to: 'fresh' },
      { do: 'journal', fail: 'snapshot', times: 1 },
      { do: 'start' },
      // Erase Save once the journal answers: A is answered (not terminal) in the snapshot it reads
      { use: 'erased' },
    ]);
    world.check({ header: { eraseId: 'e1' }, save: { eraseId: 'e1', ions: 0, answers: { A: 'full100' } }, journal: { A: { state: 'terminal', answer: 'full100' } } });
    await world.finalInvariants();
  }, 20_000);
});

describe('E4 with a brush paid after the erase (W6 review): the re-erase carries terminal answers only', () => {
  it('a rollback to the pre-erase save re-pays the later brush once (N9), never takes its lost answer as paid', async () => {
    const world = new World(FIXTURE.macros);
    await world.run([
      { use: 'fresh' },
      { use: 'paidA' },
      { do: 'mark', as: 'beforeErase' },
      { use: 'erased' },
      { do: 'advance', sec: 600 },
      // B is paid into the fresh save F; the journal holds its answer (not terminal)
      { do: 'watch', id: 'B' },
      { do: 'receive' },
      { do: 'drain' },
      { do: 'watchSync' },
      { do: 'flush' },
      { do: 'kill' },
      // the WebView save goes back to before the erase (E4): rule 3 erases again
      { do: 'rollback', key: 'save', to: 'beforeErase' },
      { do: 'start' },
    ]);
    world.check({
      header: { eraseId: 'e1' },
      save: { eraseId: 'e1', ions: 100, stamps: 1, answers: { B: 'full100' } },
      pays: { A: 1, B: 2 },
      journal: { A: { state: 'terminal' } },
    });
    await world.finalInvariants();
  }, 20_000);
});

// ------------------------------------------------------------------ the two unit rows

const T0 = 1_800_000_000_000;

function withLocal(save: MouthLifeSaveV2, tag: string): MouthLifeSaveV2 {
  return {
    ...save,
    localWatchAnswers: [
      { id: `${tag}-1`, ions: 100, stamp: true, full: true, fullBrushAtMs: T0 },
      { id: 'shared', ions: 5, stamp: false, full: false },
    ],
    localEraseId: 'e-1',
    localEraseSuperseded: ['root'],
    localWatchEraseCutoffMs: T0 - 5,
    localWatchEraseUpToN: 3,
    localKeptCopyCapture: `cap-${tag}`,
  };
}

describe('G12 (unit): merge shape only', () => {
  it('mergeConcurrentSaves keeps this device\'s local fields, joined by id', () => {
    const base = withLocal(createDefaultSave(T0), 'base');
    const ours = withLocal(createDefaultSave(T0), 'ours');
    const theirs = withLocal(createDefaultSave(T0), 'theirs');
    theirs.localWatchEraseCutoffMs = T0;
    const merged = mergeConcurrentSaves(base, ours, theirs);
    const ids = (merged.localWatchAnswers ?? []).map((a) => a.id).sort();
    expect(ids).toEqual(['ours-1', 'shared', 'theirs-1']);
    expect(merged.localEraseId).toBe('e-1');
    expect(merged.localWatchEraseCutoffMs).toBe(T0);
    expect(merged.localEraseSuperseded).toEqual(['root']);
  });

  it('a stored save of another erase lineage is taken as it is, never merged into', () => {
    const storage = new Map<string, string>();
    const store = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v) };
    const a = new SaveSystem(new EventBus(), store);
    a.load(T0);
    a.getSave().fluorideIons = 300;
    a.save(a.getSave(), T0 + 1);
    const other = { ...createDefaultSave(T0 + 2), localEraseId: 'e-other', saveRevision: 9 };
    storage.set('mouthlife_save_v2', JSON.stringify(other));
    a.refreshFromStorage(T0 + 3);
    expect(a.getSave().localEraseId).toBe('e-other');
    expect(a.getSave().fluorideIons).toBe(0);
  });
});

describe('M5 (unit): merge or import of a save from another device', () => {
  it('keeps this device\'s local fields, and the Sync Code carries none of them', () => {
    const here = withLocal(createDefaultSave(T0), 'here');
    const there = withLocal(createDefaultSave(T0 + 10), 'there');
    there.fluorideIons = 500;
    const code = encodeSaveToSyncCode(there);
    const decoded = decodeSaveFromSyncCode(code, T0 + 20);
    for (const f of LOCAL_SAVE_FIELDS) expect(decoded, f).not.toHaveProperty(f);
    for (const preferImported of [false, true]) {
      const merged = mergeSaves(here, decoded, preferImported);
      expect(merged.fluorideIons).toBe(500);
      expect(merged.localWatchAnswers).toEqual(here.localWatchAnswers);
      expect(merged.localEraseId).toBe('e-1');
      expect(merged.localKeptCopyCapture).toBe('cap-here');
    }
    // Even a hand-made code that carries local fields cannot bring them in.
    const raw = JSON.stringify({ ...there, localEraseId: 'evil', localWatchAnswers: [{ id: 'z', ions: 9, stamp: false, full: false }] });
    const bytes = new TextEncoder().encode(raw);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    const craftedCode = `ML2:${btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
    const merged = mergeSaves(here, decodeSaveFromSyncCode(craftedCode, T0 + 30));
    expect(merged.localEraseId).toBe('e-1');
    expect(merged.localWatchAnswers?.map((a) => a.id)).toEqual(['here-1', 'shared']);
  });

  it('importSyncCode keeps this device\'s local fields', () => {
    const storage = new Map<string, string>();
    const store = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v) };
    const sys = new SaveSystem(new EventBus(), store);
    sys.load(T0);
    Object.assign(sys.getSave(), withLocal(sys.getSave(), 'here'));
    sys.save(sys.getSave(), T0 + 1);
    const there = createDefaultSave(T0 + 5);
    there.fluorideIons = 40;
    sys.importSyncCode(encodeSaveToSyncCode(there), T0 + 6);
    expect(sys.getSave().localEraseId).toBe('e-1');
    expect(sys.getSave().localWatchAnswers?.map((a) => a.id)).toEqual(['here-1', 'shared']);
    expect(sys.getSave().fluorideIons).toBe(40);
  });
});
