import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeWatchAck, encodeWatchAck, type WatchAnswer } from '../src/engine/persistence/watchRecord';
import { FakeJournal, type DataItem } from './helpers/watchWorld';

/**
 * W5a: the journal scripts of tests/fixtures/watchJournal.json, replayed against the reference model
 * (`FakeJournal`, the journal the W2a settlement fixtures run with). The Java `WatchJournal`
 * replays the same file (android/app/src/test/.../WatchJournalFixtureTest.java), so the phone's
 * real journal follows the model the state table was agreed against.
 */

type Step = Record<string, unknown> & { do: string };
interface Case {
  id: string;
  rows: string[];
  title: string;
  steps: Step[];
}

const FIXTURES = join(__dirname, 'fixtures');
const FIXTURE = JSON.parse(readFileSync(join(FIXTURES, 'watchJournal.json'), 'utf8')) as {
  version: number;
  answers: Record<string, WatchAnswer>;
  cases: Case[];
};
const SETTLEMENT = JSON.parse(readFileSync(join(FIXTURES, 'watchSettlement.json'), 'utf8')) as {
  rows: { id: string; subject: string }[];
};

const BRUSH = '/mouthlife/brush/';
const ACK = '/mouthlife/ack/';

const answerOf = (spec: unknown): WatchAnswer => (typeof spec === 'string' ? FIXTURE.answers[spec] : (spec as WatchAnswer));

function recordDict(s: Step): Record<string, unknown> {
  const d: Record<string, unknown> = {
    kind: 'brush',
    v: 1,
    id: s.id,
    brushed: 120,
    floss: 'timed',
    rinse: 'timed',
    rinseOffered: true,
    at: s.at,
  };
  if (s.brushAt !== undefined) d.brushAt = s.brushAt;
  return { ...d, ...((s.dict as Record<string, unknown> | undefined) ?? {}) };
}

class Driver {
  readonly di = new Map<string, DataItem>();
  readonly journal = new FakeJournal(this.di);

  private eraseIdOf(spec: unknown): string {
    return spec === 'current' ? this.journal.eraseId : String(spec);
  }

  step(s: Step): void {
    const j = this.journal;
    switch (s.do) {
      case 'item':
        this.di.set(String(s.path ?? BRUSH + String(s.id)), { from: (s.from as 'watch' | 'phone') ?? 'watch', data: recordDict(s) });
        return;
      case 'items':
        for (let i = 0; i < Number(s.count); i++) {
          const id = `${String(s.prefix)}${i}`;
          this.di.set(BRUSH + id, { from: 'watch', data: recordDict({ do: 'item', id, at: s.at }) });
        }
        return;
      case 'ackItem': {
        const a = answerOf(s.answer);
        this.di.set(ACK + String(s.id), {
          from: s.from as 'watch' | 'phone',
          data: encodeWatchAck({ sessionId: String(s.id), ionsAwarded: a.ions, stampAwarded: a.stamp, fullReward: a.full, seq: Number(s.seq) }),
        });
        return;
      }
      case 'dropItem':
        this.di.delete(BRUSH + String(s.id));
        return;
      case 'receive':
        j.receive(Number(s.nowSec));
        return;
      case 'answered': {
        const result = j.answered({ id: String(s.id), answer: answerOf(s.answer), eraseId: this.eraseIdOf(s.eraseId) });
        expect(result.ok, `answered ${String(s.id)}`).toBe(s.ok);
        return;
      }
      case 'answerAll':
        for (const e of j.snapshot().entries.filter((x) => !x.answer && !x.terminal)) {
          if (!j.entries.has(e.id)) continue;
          expect(j.answered({ id: e.id, answer: answerOf(s.answer), eraseId: j.eraseId }).ok).toBe(true);
        }
        return;
      case 'erased': {
        const answers: Record<string, WatchAnswer> = {};
        for (const [id, spec] of Object.entries((s.answers as Record<string, unknown>) ?? {})) answers[id] = answerOf(spec);
        const result = j.erased({
          id: String(s.id),
          superseded: (s.superseded as string[]) ?? [],
          cutoffMs: Number(s.cutoffMs),
          ...(s.upToN !== undefined ? { upToN: Number(s.upToN) } : {}),
          answers,
          atOnce: Boolean(s.atOnce),
        });
        expect(result, `erased ${String(s.id)}`).toBe(s.result);
        return;
      }
      case 'eraseMany':
        for (let i = 1; i <= Number(s.count); i++) {
          j.erased({ id: `${String(s.prefix)}${i}`, superseded: [], cutoffMs: i * 1000, answers: {}, atOnce: true });
        }
        return;
      case 'bind':
        expect(j.bindCapture(String(s.token)), `bind ${String(s.token)}`).toBe(s.expect);
        return;
      case 'retire':
        j.retireByAge(Number(s.nowSec));
        return;
      case 'ownAcks':
        j.ownAckReconcile();
        return;
      case 'run':
        j.runQueue();
        return;
      case 'hold':
        j.held = true;
        return;
      case 'stepRead':
        j.queueStepRead();
        return;
      case 'release':
        j.held = false;
        j.runQueue();
        return;
      case 'kill':
        j.dropQueue();
        return;
      case 'reload':
        // The model is one object; the Java journal reads its file again here.
        return;
      case 'unreadable':
        j.unreadable = true;
        return;
      case 'readable':
        j.unreadable = false;
        return;
      case 'throws':
        expect(() => this.callFor(s), `throws ${String(s.op)}`).toThrow();
        return;
      case 'check':
        this.check(s);
        return;
      default:
        throw new Error(`unknown step ${s.do}`);
    }
  }

  private callFor(s: Step): unknown {
    const j = this.journal;
    switch (s.op) {
      case 'snapshot':
        return j.snapshot();
      case 'answered':
        return j.answered({ id: String(s.id), answer: answerOf(s.answer), eraseId: j.eraseId });
      case 'erased':
        return j.erased({ id: 'e-throws', superseded: [], cutoffMs: 1, answers: {}, atOnce: true });
      case 'bind':
        return j.bindCapture(String(s.token));
      default:
        throw new Error(`unknown op ${String(s.op)}`);
    }
  }

  private check(s: Step): void {
    const snap = this.journal.snapshot();
    const h = s.header as Record<string, unknown> | undefined;
    if (h) {
      if (h.eraseId !== undefined) expect(snap.eraseId, 'eraseId').toBe(h.eraseId);
      if (h.seen !== undefined) expect(snap.seenEraseIds, 'seen').toEqual(h.seen);
      if (h.cutoffMs !== undefined) expect(snap.cutoffMs, 'cutoffMs').toBe(h.cutoffMs);
      if (h.lastN !== undefined) expect(snap.lastN, 'lastN').toBe(h.lastN);
      if (h.seqN !== undefined) expect(this.journal.seqN, 'seqN').toBe(h.seqN);
      if (h.seenCount !== undefined) expect(snap.seenEraseIds.length, 'seenCount').toBe(h.seenCount);
      if (h.seenFirst !== undefined) expect(snap.seenEraseIds[0], 'seenFirst').toBe(h.seenFirst);
      for (const id of (h.seenHas as string[]) ?? []) expect(snap.seenEraseIds, `seen has ${id}`).toContain(id);
      for (const id of (h.seenLacks as string[]) ?? []) expect(snap.seenEraseIds, `seen lacks ${id}`).not.toContain(id);
    }
    for (const [id, want] of Object.entries((s.entries as Record<string, Record<string, unknown>>) ?? {})) {
      const e = snap.entries.find((x) => x.id === id);
      const state = !e ? 'none' : e.terminal ? (e.unresolved ? 'Tu' : 'T') : e.answer ? 'A' : 'R';
      if (want.state !== undefined) expect(state, `${id} state`).toBe(want.state);
      if (!e) continue;
      if (want.n !== undefined) expect(e.n, `${id} n`).toBe(want.n);
      if (want.seq !== undefined) expect(e.seq, `${id} seq`).toBe(want.seq);
      if (want.answer !== undefined) expect(e.answer, `${id} answer`).toEqual(answerOf(want.answer));
      if (want.receivedAtSec !== undefined) expect(e.receivedAtSec, `${id} receivedAtSec`).toBe(want.receivedAtSec);
      if (want.record !== undefined) expect(e.record !== undefined, `${id} record`).toBe(want.record);
    }
    for (const [id, want] of Object.entries((s.acks as Record<string, Record<string, unknown> | null>) ?? {})) {
      const item = this.di.get(ACK + id);
      if (want === null) {
        expect(item, `ack ${id}`).toBeUndefined();
        continue;
      }
      const ack = item ? decodeWatchAck(item.data) : null;
      expect(ack, `ack ${id}`).not.toBeNull();
      const a = answerOf(want.answer);
      expect({ ions: ack!.ionsAwarded, stamp: ack!.stampAwarded, full: ack!.fullReward }, `ack ${id} answer`).toEqual(a);
      expect(ack!.seq, `ack ${id} seq`).toBe(want.seq);
    }
    if (s.count !== undefined) expect(snap.entries.length, 'count').toBe(s.count);
    if (s.ackCount !== undefined) expect([...this.di.keys()].filter((p) => p.startsWith(ACK)).length, 'ackCount').toBe(s.ackCount);
  }
}

describe('the journal fixture', () => {
  it('names every journal-spec row of the settlement fixtures', () => {
    const named = new Set(FIXTURE.cases.flatMap((c) => c.rows));
    const spec = SETTLEMENT.rows.filter((r) => r.subject === 'journal-spec').map((r) => r.id);
    expect(spec.sort()).toEqual(['G15', 'G16', 'M4', 'N15', 'N16', 'N18']);
    for (const id of spec) expect(named.has(id), `a journal case for ${id}`).toBe(true);
  });

  it('has unique case ids', () => {
    const ids = FIXTURE.cases.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('FakeJournal replays the journal fixture (the model the Java journal twins)', () => {
  for (const c of FIXTURE.cases) {
    it(`${c.id}: ${c.title}`, () => {
      const d = new Driver();
      c.steps.forEach((s, i) => {
        try {
          d.step(s);
        } catch (err) {
          throw new Error(`step ${i} (${s.do}): ${(err as Error).message}`);
        }
      });
    });
  }
});
