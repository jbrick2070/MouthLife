import { afterEach, describe, expect, it } from 'vitest';
import {
  buildAction,
  chooseHeadset,
  devtoolsSockets,
  entryScript,
  formatLine,
  formatSummary,
  parseAdbDevices,
  parseLog,
  readLine,
  summarize,
  type Snapshot,
} from '../scripts/quest/headsetLib.mjs';
import { FrameTimer, type SceneTimingStats } from '../src/quest/frameTimer';
import { resetTuning, setTuning, TUNING, tuningSnapshot } from '../src/quest/tuning';

const PIXEL = { serial: 'PHONE000000001', state: 'device', manufacturer: 'Google\n' };
const QUEST = { serial: '2G0YC1', state: 'device', manufacturer: 'Oculus\n' };

describe('choosing the headset', () => {
  it('never takes the phone, alone or listed first', () => {
    const alone = chooseHeadset([PIXEL]);
    expect(alone.serial).toBeNull();
    expect(alone.error).toContain('No Quest headset');
    expect(chooseHeadset([PIXEL, QUEST]).serial).toBe(QUEST.serial);
    expect(chooseHeadset([{ ...QUEST, manufacturer: 'Meta' }]).serial).toBe(QUEST.serial);
  });

  it('gives an unauthorized headset its own message', () => {
    const devices = parseAdbDevices('List of devices attached\nPHONE000000001\tdevice\n2G0YC1\tunauthorized\n\n');
    expect(devices).toEqual([
      { serial: 'PHONE000000001', state: 'device' },
      { serial: '2G0YC1', state: 'unauthorized' },
    ]);
    const out = chooseHeadset([PIXEL, { serial: '2G0YC1', state: 'unauthorized' }]);
    expect(out.serial).toBeNull();
    expect(out.error).toContain('Allow');
  });

  it('tries the browser socket before any other', () => {
    const unix = '0: 1 @webview_devtools_remote_77\n0: 2 @oculus_devtools_remote\n0: 3 @chrome_devtools_remote\n0: 4 /dev/socket/x\n';
    expect(devtoolsSockets(unix)).toEqual(['chrome_devtools_remote', 'oculus_devtools_remote', 'webview_devtools_remote_77']);
  });
});

describe('setTuning', () => {
  afterEach(() => resetTuning());

  it('sets a value, held to its range', () => {
    expect(setTuning('strokeCm', 6)).toBeNull();
    expect(TUNING.strokeCm.value).toBe(6);
    expect(setTuning('strokeCm', 1e6)).toBeNull();
    expect(TUNING.strokeCm.value).toBe(TUNING.strokeCm.range[1]);
    expect(setTuning('strokeCm', -1e6)).toBeNull();
    expect(TUNING.strokeCm.value).toBe(TUNING.strokeCm.range[0]);
  });

  it('refuses an unknown name and a non-number, changing nothing', () => {
    const before = tuningSnapshot();
    expect(setTuning('strokeInches', 1)).toContain('Unknown');
    expect(setTuning('toString', 1)).toContain('Unknown');
    expect(setTuning('strokeCm', Number.NaN)).toContain('Invalid');
    expect(setTuning('strokeCm', Number.POSITIVE_INFINITY)).toContain('Invalid');
    expect(tuningSnapshot()).toEqual(before);
  });

  it('keeps a pinch opening wider than it closes', () => {
    expect(setTuning('pinchCloseCm', 3)).toBeNull();
    expect(setTuning('pinchOpenCm', 1)).toBeNull();
    expect(TUNING.pinchOpenCm.value).toBeGreaterThan(TUNING.pinchCloseCm.value);
  });
});

const scene = (name: string, totalFrames: number, missedFrames: number): SceneTimingStats => ({
  scene: name,
  samples: totalFrames,
  totalFrames,
  targetHz: 72,
  mixedTargets: false,
  elapsedMs: ((totalFrames + missedFrames) * 1000) / 72,
  expectedPeriods: totalFrames + missedFrames,
  achievedHz: (totalFrames * 72) / (totalFrames + missedFrames || 1),
  lostSlots: missedFrames,
  overBudgetFrames: missedFrames,
  missedFrames,
  onTimePct: totalFrames ? ((totalFrames - missedFrames) / totalFrames) * 100 : 100,
  frameMs: { median: 13.9, p95: 14.2, p99: 20, longest: 40 },
  jsMs: { median: 4, p95: 5, p99: 6, longest: 9 },
});

const snap = (now: number, xrFrames: number, current: SceneTimingStats | null, extra: Partial<Snapshot> = {}): Snapshot => ({
  now,
  loadedAt: 1,
  presenting: true,
  frames: xrFrames,
  xrFrames,
  cityId: 'world_1',
  home: false,
  prologue: false,
  lastError: null,
  drawBudget: { calls: 90, triangles: 200000, programs: 54 },
  hands: {},
  timer: { enabled: true, current },
  readMs: 1,
  ...extra,
});

describe('reading a line', () => {
  it('uses interval budgets for the live delta and the whole-run summary, independently of late VSyncs', () => {
    const timer = new FrameTimer();
    for (let i = 0; i < 100; i++) timer.recordInterval('home', 1000 / 72, 3, 72);
    const a = readLine(snap(0, 100, timer.currentStats()), null, 't');
    for (let i = 0; i < 100; i++) timer.recordInterval('home', 20, 3, 72);
    const b = readLine(snap(2000, 200, timer.currentStats()), a.state, 't');
    expect(b.reading).toMatchObject({ fps: 50, onTimePct: 0, overBudgetFrames: 100, missedFrames: 0 });
    expect(formatLine(b.reading)).toContain('in budget 0%');
    const summary = summarize([a.reading, b.reading]);
    expect(summary.rows[0]).toMatchObject({ onTimePct: 50, missedFrames: 0 });
    expect(formatSummary(summary)).toContain('50%');
  });

  it('takes rate and share on time from the change between reads, place by place', () => {
    const a = readLine(snap(0, 100, scene('home', 100, 10)), null, 't');
    expect(a.reading).toMatchObject({ place: 'home', fps: null, held: true });
    const b = readLine(snap(2000, 244, scene('table:world_1', 100, 4)), a.state, 't');
    expect(b.reading).toMatchObject({ place: 'table:world_1', fps: 72, onTimePct: 96, held: false, run: 0 });
    // Paused: nothing new is timed.
    const c = readLine(snap(4000, 388, scene('table:world_1', 100, 4)), b.state, 't');
    expect(c.reading).toMatchObject({ place: 'table:world_1', held: true, onTimePct: null });
    // Back to a place seen before: only its new frames count.
    const d = readLine(snap(6000, 532, scene('home', 200, 11)), c.state, 't');
    expect(d.reading).toMatchObject({ place: 'home', onTimePct: 99, run: 0 });
  });

  it('starts a new run when the timer was cleared or the page reloaded', () => {
    const a = readLine(snap(0, 100, scene('home', 500, 50)), null, 't');
    const b = readLine(snap(2000, 244, scene('home', 144, 0)), a.state, 't');
    expect(b.reading).toMatchObject({ run: 1, onTimePct: 100 });
    const c = readLine(snap(10, 5, scene('home', 900, 0), { loadedAt: 2 }), b.state, 't');
    expect(c.reloaded).toBe(true);
    expect(c.reading.run).toBe(2);
  });

  it('gives no frame rate across entering VR or a long gap', () => {
    const flat = readLine(snap(0, 100, scene('home', 100, 0), { presenting: false }), null, 't');
    const entered = readLine(snap(2000, 144, scene('home', 72, 0)), flat.state, 't');
    expect(entered.reading).toMatchObject({ fps: null, run: 1 });
    const asleep = readLine(snap(62000, 288, scene('home', 216, 0)), entered.state, 't');
    expect(asleep.reading.fps).toBeNull();
    const awake = readLine(snap(64000, 432, scene('home', 360, 0)), asleep.state, 't');
    expect(awake.reading.fps).toBe(72);
  });
});

describe('the summary table', () => {
  const reading = (t: string, place: string, run: number, totalFrames: number, missedFrames: number, p99Ms: number, extra = {}) => ({
    type: 'reading', t: `2026-12-24T${t}`, run, place, presenting: true, held: false, fps: 72,
    totalFrames, overBudgetFrames: missedFrames, missedFrames, medianMs: 13.9, p95Ms: 14.5, p99Ms, ...extra,
  });

  it('gives one row a place, counting each run once, and lists the notes', () => {
    const lines = [
      reading('08:00:00', 'home', 0, 144, 4, 20),
      reading('08:00:02', 'home', 0, 288, 8, 30),
      reading('08:00:04', 'home', 1, 112, 0, 16),
      reading('08:00:06', 'world_1', 1, 100, 25, 40),
      reading('08:00:08', 'world_1', 1, 100, 25, 99, { held: true }),
      reading('08:00:10', 'world_1', 1, 100, 25, 99, { presenting: false }),
      { type: 'note', t: '2026-12-24T08:00:07', place: 'world_1', text: 'judder' },
    ];
    const log = `${lines.map((l) => JSON.stringify(l)).join('\n')}\n{"type":"rea`;
    const out = summarize(parseLog(log));
    expect(out.rows).toEqual([
      { place: 'home', samples: 3, medianMs: 13.9, p95Ms: 14.5, p99Ms: 20, onTimePct: 98, missedFrames: 8, worst: { t: '2026-12-24T08:00:02', p99Ms: 30, fps: 72 } },
      { place: 'world_1', samples: 1, medianMs: 13.9, p95Ms: 14.5, p99Ms: 40, onTimePct: 75, missedFrames: 25, worst: { t: '2026-12-24T08:00:06', p99Ms: 40, fps: 72 } },
    ]);
    const printed = formatSummary(out);
    expect(printed).toContain('98%');
    expect(printed).toContain('[world_1] judder');
    expect(formatSummary(summarize([]))).toBe('No readings taken in VR.');
  });

  it('cannot infer the strict budget from a legacy log with only the late count', () => {
    const legacy = reading('08:00:00', 'home', 0, 100, 0, 20, { overBudgetFrames: undefined, onTimePct: 100 });
    const out = summarize([legacy]);
    expect(out.rows[0]).toMatchObject({ onTimePct: null, missedFrames: 0 });
    expect(formatSummary(out)).toContain('--');
  });
});

describe('the build the headset is showing', () => {
  const page = (name: string) =>
    `<head><script src="/other.js"></script><script type="module" crossorigin src="/quest/assets/${name}"></script><link rel="modulepreload" href="/quest/assets/three-1.js"></head>`;

  it('is named by the module script the page loads', () => {
    expect(entryScript(page('quest-Ab12.js'))).toBe('quest-Ab12.js');
    // As the browser writes the tag back.
    expect(entryScript('<script type="module" crossorigin="" src="./assets/quest-Cd34.js?v=1"></script>')).toBe('quest-Cd34.js');
    expect(entryScript('<html><script src="/a.js"></script></html>')).toBeNull();
    expect(entryScript('')).toBeNull();
  });

  it('is left alone when it is the new one, and never reloaded in VR', () => {
    expect(buildAction('a.js', 'a.js', false)).toBe('same');
    expect(buildAction('a.js', 'a.js', true)).toBe('same');
    expect(buildAction('b.js', 'a.js', false)).toBe('reload');
    expect(buildAction('b.js', 'a.js', true)).toBe('wait');
    expect(buildAction('b.js', null, false)).toBe('unknown');
    expect(buildAction(null, 'a.js', false)).toBe('unknown');
  });
});
