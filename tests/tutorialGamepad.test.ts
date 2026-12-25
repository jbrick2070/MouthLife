import { afterEach, describe, expect, it, vi } from 'vitest';
import { GAMEPAD_IDLE, GamepadInput, type GamepadSnapshot } from '../src/engine/GamepadInput';
import {
  closeControlsScreen,
  configureControlsScreen,
  ControlsOverlay,
  controlsScreenGamepadSample,
  type ControlsScreenDeps,
  openControlsScreen,
  webGuideEnv,
} from '../src/ui/ControlsOverlay';
import { configureLegendSources, webControlTable } from '../src/ui/controlLabels';
import { TutorialOverlay } from '../src/ui/TutorialOverlay';

const neutral = { ...GAMEPAD_IDLE, connected: true };
const left = { dpadHeld: true, dpadCardinal: true, dpadX: -1 };
const right = { menuStickX: 1 };
const down = { dpadHeld: true, dpadCardinal: true, dpadZ: 1 };
const up = { ...down, dpadZ: -1 };
const confirm = { confirmPressed: true };

function guideFixture(firstDive = true) {
  const ownedClass = 'controller-tutorial-focus';
  let frontDialog = false;
  let sheet: ReturnType<typeof makeSheet>;
  const doc = {
    activeElement: null as unknown,
    defaultView: { innerWidth: 568, innerHeight: 320, getComputedStyle: () => ({ visibility: 'visible' }) },
    querySelectorAll: () => frontDialog ? [sheet, { ...sheet }] : [sheet],
    elementFromPoint: (x: number): unknown => sheet.buttons.find((button) => button.x + 10 === x && button.unobscured),
  };
  const visible = {
    ownerDocument: doc, isConnected: true, closest: () => null, getClientRects: () => [1],
  };

  function makeButton(id: string, x: number) {
    const classes = new Set<string>();
    const button = {
      id, x, unobscured: true, revealable: true, disabled: false, ...visible,
      matches: (selector: string) => selector.includes(':disabled') && button.disabled,
      getBoundingClientRect: () => ({ left: x, top: 0, width: 20, height: 20 }),
      contains: (hit: unknown) => hit === button,
      focus: () => { doc.activeElement = button; },
      classList: { add: classes.add.bind(classes), remove: classes.delete.bind(classes) },
      owned: () => classes.has(ownedClass),
      scrollIntoView: vi.fn(() => { button.unobscured = button.revealable; }),
      click: vi.fn(),
    };
    return button;
  }

  function makeSheet() {
    const skip = makeButton('btn-tutorial-skip', 0);
    const back = makeButton('btn-tutorial-back', 30);
    const next = makeButton('btn-tutorial-next', 60);
    const buttons = [skip, back, next];
    const cue = { hidden: true };
    next.focus();
    const page = {
      ...visible, skip, back, next, buttons, cue, clientHeight: 300, contentHeight: 300, scrollTop: 0,
      get scrollHeight(): number { return this.contentHeight + (cue.hidden ? 0 : 31); },
      querySelectorAll: () => buttons,
      querySelector: (selector: string) => selector === '.tutorial-controller-cue' ? cue : null,
      scrollTo: vi.fn((options: ScrollToOptions): void => { page.scrollTop = options.top ?? 0; }),
    };
    return page;
  }

  sheet = makeSheet();
  const guide = new TutorialOverlay({ scheme: 'pad', firstDive, onClose: vi.fn() });
  Object.assign(guide, { backdrop: { querySelector: () => sheet } });

  return {
    doc, guide,
    get sheet() { return sheet; },
    replaceSheet: () => { sheet = makeSheet(); },
    showForeignDialog: (show: boolean) => { frontDialog = show; },
    sample: (delta: Partial<GamepadSnapshot> = {}, covered = false) =>
      guide.handleGamepadSample({ ...neutral, ...delta }, covered),
  };
}

describe('first-Dive guide controller', () => {
  it('baselines entry and requires a visible selection before A clicks', () => {
    const { sample, sheet } = guideFixture();
    sample(confirm);
    expect(sheet.next.owned()).toBe(false);
    sample(confirm);
    expect(sheet.next.owned()).toBe(true);
    expect(sheet.next.click).not.toHaveBeenCalled();
    sample(confirm);
    expect(sheet.next.click).toHaveBeenCalledOnce();
  });

  it('focuses Skip, Back and Next in DOM order without paging or wrapping', () => {
    const { sample, sheet } = guideFixture();
    sample(left);
    sample(left);
    expect(sheet.back.owned()).toBe(false);
    sample();
    sample(left);
    expect(sheet.back.owned()).toBe(true);
    sample(left);
    expect(sheet.skip.owned()).toBe(false);
    sample();
    sample(left);
    sample();
    sample(left);
    expect(sheet.skip.owned()).toBe(true);
    sample();
    sample(confirm);
    expect(sheet.skip.click).toHaveBeenCalledOnce();
    sample();
    sample(right);
    expect(sheet.back.owned()).toBe(true);
    sample();
    sample(right);
    sample();
    sample(right);
    expect(sheet.next.owned()).toBe(true);
    expect(sheet.back.click).not.toHaveBeenCalled();
    expect(sheet.next.click).not.toHaveBeenCalled();
  });

  it('uses only enabled actions and baselines a replacement card', () => {
    const fixture = guideFixture();
    fixture.sheet.back.disabled = true;
    fixture.sample();
    fixture.sample(left);
    expect(fixture.sheet.skip.owned()).toBe(true);
    fixture.replaceSheet();
    fixture.sheet.buttons.shift(); // The Done card has no Skip.
    fixture.sample(confirm);
    expect(fixture.sheet.next.owned()).toBe(false);
    fixture.sample(left);
    expect(fixture.sheet.back.owned()).toBe(true);
    expect(fixture.sheet.next.click).not.toHaveBeenCalled();
  });

  it('leaves B inert even when A is pressed after B is already down', () => {
    const { guide, sheet } = guideFixture();
    const pad = new GamepadInput();
    const sample = (...pressed: number[]) => guide.handleGamepadSample(pad.poll([{
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, (_, index) => ({ pressed: pressed.includes(index), value: 0 })),
    }]), false);
    sample();
    sample(0);
    expect(sheet.next.owned()).toBe(true);
    sample();
    sample(1);
    sample(1, 0);
    sample(0);
    sample();
    sample(0, 1);
    expect(sheet.next.click).not.toHaveBeenCalled();
    sample();
    sample(0);
    expect(sheet.next.click).toHaveBeenCalledOnce();
  });

  it('does not fire behind a cover, over an editor, on reconnect or in the manual guide', () => {
    const { doc, sample, sheet, showForeignDialog } = guideFixture();
    sample();
    sample(confirm);
    showForeignDialog(true);
    sample(confirm);
    expect(sheet.next.owned()).toBe(false);
    showForeignDialog(false);
    sample(confirm);
    expect(sheet.next.owned()).toBe(false);
    doc.activeElement = { matches: () => true };
    sample(confirm);
    expect(doc.activeElement).not.toBe(sheet.next);
    doc.activeElement = null;
    sample(confirm, true);
    sample(confirm);
    sample({ baseline: true, ...confirm });
    expect(sheet.next.owned()).toBe(false);
    expect(sheet.next.click).not.toHaveBeenCalled();

    const manual = guideFixture(false);
    manual.sample();
    manual.sample(left);
    manual.sample(confirm);
    expect(manual.doc.activeElement).toBe(manual.sheet.next);
    expect(manual.sheet.next.owned()).toBe(false);
  });

  it('reveals an offscreen action without activating or focusing an obscured action', () => {
    const { doc, sample, sheet } = guideFixture();
    sample();
    sample(confirm);
    sheet.next.unobscured = false;
    sample(confirm);
    expect(sheet.next.scrollIntoView).toHaveBeenCalledTimes(2);
    expect(sheet.next.click).not.toHaveBeenCalled();
    sheet.back.revealable = false;
    sample(left);
    expect(doc.activeElement).toBe(sheet.next);
    expect(sheet.back.owned()).toBe(false);
    sample();
    sample(confirm);
    expect(sheet.next.click).toHaveBeenCalledOnce();
  });

  it('scrolls 60% of the live sheet once per excursion, clamps at extents and disarms A', () => {
    const { doc, sample, sheet } = guideFixture();
    sheet.contentHeight = 800;
    sample();
    sample(left);
    expect(sheet.back.owned()).toBe(true);
    expect(sheet.cue.hidden).toBe(false);
    sample();
    sample({ ...down, ...confirm });
    expect(sheet.scrollTo).toHaveBeenCalledWith({ top: 180, behavior: 'instant' });
    expect(doc.activeElement).toBe(sheet.back);
    expect(sheet.back.owned()).toBe(false);
    expect(sheet.cue.hidden).toBe(false);
    expect(sheet.back.click).not.toHaveBeenCalled();
    sample(down);
    sample(right);
    expect(sheet.scrollTo).toHaveBeenCalledOnce();
    sample();
    sheet.clientHeight = 280;
    sheet.scrollTop = 540;
    sample(down);
    expect(sheet.scrollTop).toBe(551);
    sample();
    sheet.scrollTop = 10;
    sample(up);
    expect(sheet.scrollTop).toBe(0);
    sample();
    sample(confirm);
    expect(sheet.next.owned()).toBe(true);
    expect(sheet.next.click).not.toHaveBeenCalled();
    sample();
    sample(up); // Reading at the upper boundary still disarms A.
    expect(sheet.scrollTop).toBe(0);
    expect(sheet.next.owned()).toBe(false);
    sample();
    sample(confirm);
    expect(sheet.next.click).not.toHaveBeenCalled();
    sample();
    sample(confirm);
    expect(sheet.next.click).toHaveBeenCalledOnce();
  });

  it('preserves ownership for vertical input on a short card and does not show a self-causing cue', () => {
    const { sample, sheet } = guideFixture();
    sample();
    sample(left);
    sample();
    sample(down);
    expect(sheet.back.owned()).toBe(true);
    expect(sheet.cue.hidden).toBe(true);
    expect(sheet.scrollTo).not.toHaveBeenCalled();
    sample();
    sample(confirm);
    expect(sheet.back.click).toHaveBeenCalledOnce();
  });

  it('uses a shared neutral latch across axes, suppresses invalid D-pad chords and prioritizes valid D-pad', () => {
    const { sample, sheet } = guideFixture();
    sheet.contentHeight = 800;
    sample();
    sample({ menuStickZ: 0.649 });
    expect(sheet.scrollTo).not.toHaveBeenCalled();
    sample({ menuStickX: 0.4, menuStickZ: 0.6 });
    expect(sheet.scrollTo).toHaveBeenCalledOnce();
    sample({ menuStickX: -0.95, menuStickZ: 0.25 });
    expect(sheet.back.owned()).toBe(false);
    sample({ menuStickZ: 0.30 });
    sample({ ...up, menuStickX: -1 });
    expect(sheet.scrollTop).toBe(0);
    sample({ menuStickX: -1 });
    expect(sheet.back.owned()).toBe(false);
    sample();
    sample({ dpadHeld: true, dpadX: -1, dpadZ: 1, ...confirm });
    expect(sheet.next.owned()).toBe(false);
    expect(sheet.scrollTo).toHaveBeenCalledTimes(2);
    sample(left);
    expect(sheet.back.owned()).toBe(false);
    sample();
    sample({ menuStickX: -0.5, menuStickZ: 0.5 });
    expect(sheet.back.owned()).toBe(true);
  });
});

describe('How to Play opened from the pause sheet by controller', () => {
  afterEach(() => {
    closeControlsScreen();
    closeControlsScreen();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** The page: the pause sheet's dialog underneath, and whatever the guide draws over it. */
  function pausedPage() {
    let html = '';
    let mounted = false;
    const ringed = new Set<string>();
    const doc = {
      activeElement: null as unknown,
      defaultView: { innerWidth: 900, innerHeight: 700, getComputedStyle: () => ({ visibility: 'visible' }) },
      querySelectorAll: (): unknown[] => (mounted ? [pauseDialog, sheet] : [pauseDialog]),
      elementFromPoint: (x: number): unknown => buttons.find((b) => b.x + 10 === x),
      createElement: () => backdrop,
      body: { appendChild: () => { mounted = true; } },
    };
    const visible = { ownerDocument: doc, isConnected: true, closest: () => null, getClientRects: () => [1] };
    const pauseDialog = { ...visible };
    function makeButton(id: string, x: number) {
      let press = (): void => {};
      const button = {
        id, x, ...visible,
        matches: () => false,
        getBoundingClientRect: () => ({ left: x, top: 0, width: 20, height: 20 }),
        contains: (hit: unknown) => hit === button,
        focus: () => { doc.activeElement = button; },
        classList: { add: () => ringed.add(id), remove: () => ringed.delete(id) },
        scrollIntoView() {},
        addEventListener: (_: string, listener: () => void) => { press = listener; },
        click: () => press(),
      };
      return button;
    }
    const buttons = [makeButton('btn-tutorial-skip', 0), makeButton('btn-tutorial-back', 30), makeButton('btn-tutorial-next', 60)];
    const sheet = {
      ...visible, clientHeight: 300, scrollHeight: 300, scrollTop: 0,
      addEventListener() {},
      querySelectorAll: () => buttons,
      querySelector: () => null,
    };
    const backdrop = {
      set innerHTML(value: string) { html = value; },
      addEventListener() {},
      querySelector: (selector: string): unknown =>
        selector === '.tutorial-sheet' ? sheet : buttons.find((b) => `#${b.id}` === selector) ?? null,
      remove: () => { mounted = false; },
    };
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('HTMLElement', class {});
    return { ringed: () => [...ringed], card: () => Number(/(\d+) \/ \d+/.exec(html)?.[1] ?? 0), shown: () => mounted };
  }

  /** Pause, Controls, "Play the tutorial again", A: all with one real controller. */
  function openByController() {
    const page = pausedPage();
    const pad = new GamepadInput();
    const press = (...pressed: number[]) => controlsScreenGamepadSample(pad.poll([{
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: 0 })),
    }]));
    configureControlsScreen({
      getTable: () => webControlTable(),
      getEnv: () => webGuideEnv({ keyboardSeen: false, pad: null, lastGameplayInput: 'pad', padActive: true, touchSeen: false }),
    } as unknown as ControlsScreenDeps);
    vi.spyOn(ControlsOverlay.prototype, 'mount').mockImplementation(() => {});
    vi.spyOn(ControlsOverlay.prototype, 'handleGamepadSample').mockImplementation(function (this: ControlsOverlay, snap) {
      if (snap.confirmPressed) (this as unknown as { playTutorial(): void }).playTutorial();
      return true;
    });
    openControlsScreen({}, {} as HTMLElement);
    press();
    press(0);
    return { page, press };
  }

  it('turns the cards with A and left or right, and the opening press does nothing', () => {
    const { page, press } = openByController();
    expect(page.card()).toBe(1);
    press(0); // still held
    expect(page.card()).toBe(1);
    press();
    press(0); // Next has focus
    expect(page.card()).toBe(2);
    expect(page.ringed()).toEqual(['btn-tutorial-next']);
    press();
    press(15);
    expect(page.card()).toBe(3);
    press();
    press(14);
    expect(page.card()).toBe(2);
    expect(page.shown()).toBe(true);
  });

  it.each([['B', 1], ['Start', 9]])('closes with %s, keeping that press from the sheet under it', (_, button) => {
    const { page, press } = openByController();
    press();
    expect(press(button)).toBe(true);
    expect(page.shown()).toBe(false);
    expect(press()).toBe(false);
  });
});

describe('the first-Dive controller cue', () => {
  it.each([['xbox', 'A', 'A'], ['playstation', '✕', 'Cross'], ['nintendo', 'B', 'B']] as const)(
    'names the confirm button of a %s controller',
    (family, label, spoken) => {
      configureLegendSources({
        table: () => webControlTable(), scheme: () => 'wasd', family: () => family, labels: () => ({}), t: (s) => s,
      });
      const { sample, sheet } = guideFixture();
      sheet.contentHeight = 800;
      sample();
      sample(left);
      const cue = (sheet.cue as { innerHTML?: string }).innerHTML ?? '';
      expect(cue).toContain(`${label} Focus / Select`);
      expect(cue).toContain(`Press ${spoken} to focus`);
    },
  );
});
