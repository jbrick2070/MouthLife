import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { SaveSystem } from '../src/engine/persistence/SaveSystem';
import { CompanionHubOverlay } from '../src/ui/CompanionHubOverlay';
import { leftShiftToggleLabel, leftShiftWarningHtml, SHIFT_WARN, SHIFT_WARN_WINDOWS } from '../src/ui/controlsUi';

// Slice 1.5 on the web: the Settings row "Also scrub with Left Shift: OFF/ON" in Accessibility &
// Comfort, on every platform. Turning it on shows the Shift warning inline first, with "Use Left
// Shift" and Cancel; the Windows sentence (Shift+Esc) shows only when the browser is not on a Mac.
// Turning it off needs no warning. The Home sheet's HTML builder is called as it is.

const ROOT = join(__dirname, '..');
const T0 = 1_700_000_000_000;
const MAC = { userAgentData: { platform: 'macOS' }, platform: 'MacIntel', maxTouchPoints: 0 };
const WINDOWS = { userAgentData: { platform: 'Windows' }, platform: 'Win32', maxTouchPoints: 0 };

afterEach(() => vi.unstubAllGlobals());

interface HubInside {
  activeModal: string;
  buildModalHtml(): string;
  requestLeftShift(): void;
  confirmLeftShift(): void;
  cancelLeftShift(): void;
  closeActiveModal(): void;
  openModal(modal: string, openerSel: string): void;
  render(): void;
}

function settings(nav: Record<string, unknown>, startOn = false) {
  vi.stubGlobal('navigator', nav);
  const data = new Map<string, string>();
  const saveSys = new SaveSystem(new EventBus(), { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) });
  saveSys.load(T0);
  let shift = startOn;
  const sets: boolean[] = [];
  const actions = {
    isMuted: () => false,
    isScrubWhileMoving: () => false,
    isScrubWithLeftShift: () => shift,
    onSetScrubWithLeftShift: (on: boolean) => {
      shift = on;
      sets.push(on);
    },
    onPlayUiTap: () => undefined,
  };
  const hub = new CompanionHubOverlay(new EventBus(), saveSys, actions as unknown as ConstructorParameters<typeof CompanionHubOverlay>[2]) as unknown as HubInside;
  hub.activeModal = 'profile';
  hub.render = () => undefined;
  return { hub, sets, isShift: () => shift };
}

describe('the Settings row (slice 1.5)', () => {
  it('shows the toggle with its state, the warning closed', () => {
    for (const on of [false, true]) {
      const html = settings(MAC, on).hub.buildModalHtml();
      expect(html).toMatch(new RegExp(`id="btn-toggle-left-shift"[^>]*aria-pressed="${on}"`));
      expect(html).toContain(leftShiftToggleLabel(on));
      expect(html).toMatch(/id="settings-shift-warn"[^>]*hidden/);
    }
  });

  it('turning it on opens the warning; Cancel closes it with nothing stored', () => {
    const { hub, sets } = settings(MAC);
    hub.requestLeftShift();
    expect(sets).toEqual([]);
    expect(hub.buildModalHtml()).not.toMatch(/id="settings-shift-warn"[^>]*hidden/);
    hub.cancelLeftShift();
    expect(sets).toEqual([]);
    expect(hub.buildModalHtml()).toMatch(/id="settings-shift-warn"[^>]*hidden/);
  });

  it('"Use Left Shift" turns it on; turning it off asks nothing', () => {
    const { hub, sets, isShift } = settings(WINDOWS);
    hub.requestLeftShift();
    hub.confirmLeftShift();
    expect(sets).toEqual([true]);
    expect(isShift()).toBe(true);
    expect(hub.buildModalHtml()).toMatch(/id="settings-shift-warn"[^>]*hidden/);
    hub.requestLeftShift();
    expect(sets).toEqual([true, false]);
    expect(hub.buildModalHtml()).toMatch(/id="settings-shift-warn"[^>]*hidden/);
  });

  it('closing Settings with the warning open closes it: it is closed when Settings opens again (Ship 1 review F4)', () => {
    const { hub, sets } = settings(MAC);
    hub.requestLeftShift();
    expect(hub.buildModalHtml()).not.toMatch(/id="settings-shift-warn"[^>]*hidden/);
    hub.closeActiveModal();
    hub.openModal('profile', '#btn-open-profile');
    expect(hub.buildModalHtml()).toMatch(/id="settings-shift-warn"[^>]*hidden/);
    expect(sets).toEqual([]);
  });

  it('the Windows sentence shows only when the browser is not on a Mac', () => {
    expect(settings(MAC).hub.buildModalHtml()).not.toContain(SHIFT_WARN_WINDOWS);
    const windows = settings(WINDOWS).hub.buildModalHtml();
    expect(windows).toContain(SHIFT_WARN);
    expect(windows).toContain(SHIFT_WARN_WINDOWS);
    // two sentences in two elements, so each matches its own translation
    expect(leftShiftWarningHtml('x', false, true)).toContain(`<p>${SHIFT_WARN}</p>`);
    expect(leftShiftWarningHtml('x', false, true)).toContain(`<p>${SHIFT_WARN_WINDOWS}</p>`);
  });

  it('uses the exact words of the design', () => {
    expect(SHIFT_WARN).toBe(
      'If Sticky Keys is on, or turns on when you press Shift five times, Shift can stay held after you let go. Turn Sticky Keys off if the brush keeps scrubbing.'
    );
    expect(SHIFT_WARN_WINDOWS).toBe("In Chrome and Edge on Windows, Shift+Esc opens the browser's Task Manager.");
  });

  it('is wired to the setting (by reading the source: the page is not drawn here)', () => {
    const main = readFileSync(join(ROOT, 'src', 'main.ts'), 'utf8');
    expect(main).toContain('isScrubWithLeftShift: () => input.isScrubWithLeftShift()');
    expect(main).toContain('onSetScrubWithLeftShift: (on) => input.setScrubWithLeftShift(on)');
    const hub = readFileSync(join(ROOT, 'src', 'ui', 'CompanionHubOverlay.ts'), 'utf8');
    expect(hub).toContain("querySelector('#btn-toggle-left-shift')?.addEventListener('click'");
    expect(hub).toContain("querySelector('#btn-settings-shift-confirm')?.addEventListener('click'");
    expect(hub).toContain("querySelector('#btn-settings-shift-cancel')?.addEventListener('click'");
  });
});
