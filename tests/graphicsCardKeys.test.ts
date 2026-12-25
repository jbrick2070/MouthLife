import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { BrushAlongOverlay } from '../src/ui/BrushAlongOverlay';
import { CosmicIntroOverlay } from '../src/ui/CosmicIntroOverlay';
import { mountGraphicsFailureCard } from '../src/ui/graphicsFailureCard';
import { MissionReportOverlay, type MissionReportData } from '../src/ui/MissionReportOverlay';

/** The three screens whose keys reach past a dialog drawn over them. */
function screens() {
  const brush = new BrushAlongOverlay({} as never, {} as never, {} as never, {} as never, {} as never);
  const intro = new CosmicIntroOverlay({
    onBeatChanged: vi.fn(), onFinishOrSkip: vi.fn(), isMuted: () => false, onToggleMute: vi.fn(),
  });
  const home = vi.fn();
  const report = new MissionReportOverlay({ mode: 'ARCADE' } as MissionReportData, {
    onReturnToHub: home, onReplay() {}, onNextDive() {},
  });
  Object.assign(report, { container: { querySelector: () => null, querySelectorAll: () => [] } });
  const spies = {
    brushEnds: vi.spyOn(brush as unknown as { exitToHub(): void }, 'exitToHub').mockImplementation(() => {}),
    brushPauses: vi.spyOn(brush as unknown as { togglePause(): void }, 'togglePause').mockImplementation(() => {}),
    introEnds: (intro as unknown as { callbacks: { onFinishOrSkip: () => void } }).callbacks.onFinishOrSkip,
    reportLeaves: home,
  };
  Object.assign(brush, { view: 'running' });
  const press = (key: string): void => {
    const event = { key, code: key === ' ' ? 'Space' : key, target: null, preventDefault() {} };
    for (const screen of [brush, intro, report]) {
      (screen as unknown as { keyHandler(e: unknown): void }).keyHandler(event);
    }
  };
  return { press, spies };
}

describe('the graphics-failure card', () => {
  const element = () => ({ inert: false, isConnected: true, style: {}, innerHTML: '', querySelector: () => null });
  const behind = [element(), element()];
  const card = element();
  let changed = (): void => {};

  beforeAll(() => {
    vi.stubGlobal('Element', class {});
    vi.stubGlobal('MutationObserver', class {
      constructor(callback: () => void) {
        changed = callback;
      }
      observe(): void {}
    });
    vi.stubGlobal('document', {
      createElement: () => card,
      body: { children: [...behind, card], appendChild() {} },
    });
  });
  afterAll(() => vi.unstubAllGlobals());

  it('lets Escape and Space through while it is not up', () => {
    const { press, spies } = screens();
    press('Escape');
    press(' ');
    expect(spies.brushEnds).toHaveBeenCalledOnce();
    expect(spies.brushPauses).toHaveBeenCalledOnce();
    expect(spies.introEnds).toHaveBeenCalledOnce();
    expect(spies.reportLeaves).toHaveBeenCalledOnce();
  });

  it('keeps every key from the brush, the intro and the report behind it', () => {
    mountGraphicsFailureCard();
    const { press, spies } = screens();
    for (const key of ['Escape', ' ', 'ArrowRight', 'Tab']) press(key);
    for (const spy of Object.values(spies)) expect(spy).not.toHaveBeenCalled();
  });

  it('takes Tab and clicks away from everything behind it, and keeps them away', () => {
    expect(behind.map((el) => el.inert)).toEqual([true, true]);
    expect(card.inert).toBe(false);
    behind[0].inert = false; // a dialog underneath closes and hands back what it had held
    card.inert = true;
    changed();
    expect(behind[0].inert).toBe(true);
    expect(card.inert).toBe(false);
  });
});
