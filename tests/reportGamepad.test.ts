import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { GAMEPAD_IDLE, type GamepadSnapshot } from '../src/engine/GamepadInput';
import { MissionReportOverlay, type MissionReportData } from '../src/ui/MissionReportOverlay';

const neutral = { ...GAMEPAD_IDLE, connected: true };
const a = { confirmPressed: true, scrubHeld: true };
const left = { dpadHeld: true, dpadCardinal: true, dpadX: -1 };
const down = { dpadHeld: true, dpadCardinal: true, dpadZ: 1 };

function fixture(overrides: Partial<MissionReportData> = {}) {
  const report: MissionReportData = {
    mode: 'ARCADE', worldId: 'world_1', won: true, bonusRescueIons: 0, unlockedHistoryNoteId: null,
    nextWorldId: 'world_2', nextWorldTitle: 'New Orleans',
    breakdown: {
      restorationPts: 0, techniquePts: 0, ecologyPts: 0, parTimePts: 0, totalScore: 0, grade: 'A',
      cleanlinessPct: 0, sitesRestored: 0, sitesTotal: 0, elapsedSec: 0, ionsEarned: 0,
    },
    ...overrides,
  };
  let lesson = false;
  let shown = false;
  const folded = { open: true, querySelector: () => null };
  let modal = false;
  const doc = {
    activeElement: null as unknown,
    defaultView: { innerWidth: 300, innerHeight: 100, getComputedStyle: () => ({ visibility: 'visible' }) },
    querySelectorAll: () => modal ? [{ ...visible }] : [],
    elementFromPoint(x: number, y: number): unknown {
      return buttons.find((button) => button.hits(x, y));
    },
  };
  const visible = { isConnected: true, ownerDocument: doc, closest: () => null, getClientRects: () => [1] };

  function makeButton(id: string, x: number) {
    const classes = new Set<string>();
    const button = {
      id, ...visible, onScreen: true, disabled: false, centerOnly: false, revealable: true,
      matches: (selector: string) => selector.includes(':disabled') && button.disabled,
      getBoundingClientRect: () => {
        const top = button.onScreen ? 10 : 120;
        return { left: x, top, right: x + 40, bottom: top + 40, width: 40, height: 40 };
      },
      hits(xAt: number, yAt: number): boolean {
        if (!button.onScreen) return false;
        if (button.centerOnly) return xAt === x + 20 && yAt === 30;
        return xAt >= x && xAt <= x + 40 && yAt >= 10 && yAt <= 50;
      },
      classList: { add: classes.add.bind(classes), remove: classes.delete.bind(classes) },
      owned: () => classes.has('controller-report-focus'),
      contains: (current: unknown) => button === current,
      focus: () => { doc.activeElement = button; },
      scrollIntoView: vi.fn(() => { button.onScreen = button.revealable; }),
      click: vi.fn(),
    };
    return button;
  }
  const next = makeButton('btn-report-next', 10);
  const replay = makeButton('btn-report-replay', 70);
  const home = makeButton('btn-report-hub', 130);
  const buttons = report.won && report.nextWorldId ? [next, replay, home] : [replay, home];
  const container = {
    ...visible,
    querySelectorAll: () => buttons,
    // `shown`: a lesson the report itself put up open, which carries `data-shown`
    querySelector: (selector: string) => lesson || (shown && !selector.includes(':not([data-shown])')) ? folded : null,
  };
  const hub = vi.fn();
  const overlay = new MissionReportOverlay(report, { onReturnToHub: hub, onReplay() {}, onNextDive() {} });
  Object.assign(overlay, { container });
  return { next, replay, home, doc, overlay, hub, folded,
    setShown: (open: boolean) => { shown = open; },
    setLesson: (open: boolean) => { lesson = open; },
    setModal: (open: boolean) => { modal = open; },
    sample: (delta: Partial<GamepadSnapshot> = {}, covered = false) =>
      overlay.handleGamepadSample({ ...neutral, ...delta }, covered),
  };
}

describe('Report controller destination selection', () => {
  it('requires a sampled grouped A/RT release and a separate acquire before a single click', () => {
    const { sample, next, replay } = fixture();
    next.focus(); // Authored keyboard focus does not confer controller ownership.
    sample({ scrubHeld: true });
    sample({ ...down, scrubHeld: true });
    sample(a);
    expect(replay.owned()).toBe(false);
    expect(next.owned()).toBe(false);
    sample();
    sample(a);
    expect(next.owned()).toBe(true);
    expect(next.click).not.toHaveBeenCalled();
    sample();
    sample({ ...a, backHeld: true });
    sample();
    sample({ ...a, backPressed: true });
    expect(next.click).not.toHaveBeenCalled();
    sample();
    sample(a);
    sample();
    sample(a);
    expect(next.click).toHaveBeenCalledOnce();
  });

  it('reveals offscreen actions on deliberate input, follows DOM order and rejects clipped hits', () => {
    const { sample, next, replay, home } = fixture();
    next.onScreen = false;
    replay.onScreen = false;
    sample();
    expect(next.scrollIntoView).not.toHaveBeenCalled();
    sample(a);
    expect(next.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    expect(next.owned()).toBe(true);
    sample();
    sample(down);
    expect(replay.owned()).toBe(true);
    sample(down);
    expect(home.owned()).toBe(false);
    sample();
    home.centerOnly = true;
    sample(down);
    expect(home.owned()).toBe(false);
    sample();
    home.centerOnly = false;
    sample(down);
    expect(home.owned()).toBe(true);
    sample();
    sample(down);
    expect(home.owned()).toBe(true);
    expect(next.click).not.toHaveBeenCalled();
    sample();
    sample(a);
    expect(home.click).toHaveBeenCalledOnce();
  });

  it('starts a fresh release fence when a lesson, cover or editor goes away and on reconnect', () => {
    const { sample, next, doc, setLesson, setModal } = fixture();
    sample();
    sample(a);
    expect(next.owned()).toBe(true);
    setLesson(true);
    sample(a);
    expect(next.owned()).toBe(false);
    setLesson(false);
    sample(a);
    sample(a);
    expect(next.owned()).toBe(false);
    sample();
    sample(a);
    expect(next.owned()).toBe(true);
    setModal(true);
    sample();
    expect(next.owned()).toBe(false);
    setModal(false);
    sample(a, true);
    doc.activeElement = { matches: () => true };
    sample(a);
    doc.activeElement = null;
    sample({ connected: false });
    sample({ ...a, baseline: true });
    sample(a);
    expect(next.owned()).toBe(false);
    sample();
    sample(a);
    expect(next.owned()).toBe(true);
    expect(next.click).not.toHaveBeenCalled();
  });

  it('works under a field note or lesson the report itself shows open, and Back goes straight Home', () => {
    const { sample, next, overlay, hub, folded, setLesson, setShown } = fixture();
    setShown(true);
    sample();
    sample(a);
    expect(next.owned()).toBe(true);
    sample();
    sample(a);
    expect(next.click).toHaveBeenCalledOnce();
    overlay.handleBackPress();
    expect(hub).toHaveBeenCalledOnce();
    // one the player opened still folds first
    setLesson(true);
    overlay.handleBackPress();
    expect(folded.open).toBe(false);
    expect(hub).toHaveBeenCalledOnce();
    // and every card the report renders open says that it did
    const source = readFileSync('src/ui/MissionReportOverlay.ts', 'utf8');
    const opened = source.match(/class="report-lesson"[^>]*\bopen\b[^>]*>/g) ?? [];
    expect(opened).toHaveLength(2);
    for (const tag of opened) expect(tag).toContain('open data-shown');
  });

  it('defaults to Replay on a loss and to Home on a win with no next destination', () => {
    const { sample, replay, home } = fixture({ won: false });
    sample();
    sample(a);
    expect(replay.owned()).toBe(true);
    sample();
    sample(left);
    expect(replay.owned()).toBe(true);
    sample();
    sample(down);
    expect(home.owned()).toBe(true);

    const won = fixture({ nextWorldId: null, nextWorldTitle: null });
    won.sample();
    won.sample(a);
    expect(won.home.owned()).toBe(true);
    expect(won.home.click).not.toHaveBeenCalled();
  });

  it.each(['world_3', 'world_5'])('presses Next in %s with two presses', (worldId) => {
    const { sample, next } = fixture({ worldId });
    sample();
    sample(a);
    expect(next.owned()).toBe(true);
    expect(next.click).not.toHaveBeenCalled();
    sample();
    sample(a);
    expect(next.click).toHaveBeenCalledOnce();
  });

  it('leaves the pulp rescue report to touch and keys', () => {
    const { sample, next, replay } = fixture({ mode: 'PULP_RESCUE' });
    sample();
    sample(a);
    sample(down);
    expect(next.owned()).toBe(false);
    expect(replay.owned()).toBe(false);
  });
});
