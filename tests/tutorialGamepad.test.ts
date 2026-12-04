import { describe, expect, it, vi } from 'vitest';
import { GAMEPAD_IDLE, GamepadInput, type GamepadSnapshot } from '../src/engine/GamepadInput';
import { TutorialOverlay } from '../src/ui/TutorialOverlay';

const neutral = { ...GAMEPAD_IDLE, connected: true };
const left = { dpadHeld: true, dpadCardinal: true, dpadX: -1 };
const right = { menuStickX: 1 };
const confirm = { confirmPressed: true };

function guideFixture(firstDive = true) {
  const ownedClass = 'controller-tutorial-focus';
  let frontDialog = false;
  let sheet: ReturnType<typeof makeSheet>;
  const doc = {
    activeElement: null as unknown,
    defaultView: { getComputedStyle: () => ({ visibility: 'visible' }) },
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
    next.focus();
    return { ...visible, skip, back, next, buttons, querySelectorAll: () => buttons };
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
});
