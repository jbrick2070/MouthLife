import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { SaveSystem } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { FKA_WHY_BODY, fkaLineHtml, leftShiftToggleLabel, runsOnMac, SHIFT_WARN, SHIFT_WARN_WINDOWS } from '../src/ui/controlsUi';
import { TelemetryHudOverlay } from '../src/ui/TelemetryHudOverlay';
import { getCartridgeById } from '../src/worlds/worldRegistry';

// Slice 1.4, A20-FKA: on a Mac, Full Keyboard Access can take Space for "press the selected item",
// so the pause sheet carries a permanent line with one toggle, "Scrub automatically: OFF/ON", and
// "Why?". It shows only when the browser runs on a Mac (iPadOS Safari says MacIntel too, but has
// touch points). The native twin is on the Mac pause card (ArcadeHudView; ControlsPauseCardTests).

afterEach(() => vi.unstubAllGlobals());

describe('runs on a Mac', () => {
  it.each([
    ['Chrome on a Mac (userAgentData)', { userAgentData: { platform: 'macOS' }, platform: 'MacIntel', maxTouchPoints: 0 }, true],
    ['Safari on a Mac', { platform: 'MacIntel', maxTouchPoints: 0 }, true],
    ['an Apple silicon Mac reporting MacIntel with one touch point', { platform: 'MacIntel', maxTouchPoints: 1 }, true],
    ['iPadOS Safari (MacIntel with touch points)', { platform: 'MacIntel', maxTouchPoints: 5 }, false],
    ['a touch Mac user agent', { userAgentData: { platform: 'macOS' }, maxTouchPoints: 5 }, false],
    ['Windows', { userAgentData: { platform: 'Windows' }, platform: 'Win32', maxTouchPoints: 0 }, false],
    ['Linux', { platform: 'Linux x86_64', maxTouchPoints: 0 }, false],
    ['no platform at all', {}, false],
  ] as const)('%s', (_name, nav, expected) => {
    expect(runsOnMac(nav)).toBe(expected);
  });

  it('is false with no navigator', () => {
    expect(runsOnMac(undefined)).toBe(false);
  });
});

describe('the line', () => {
  it('asks "Space not scrubbing?" with the toggle OFF while auto-scrub is off', () => {
    const html = fkaLineHtml(false);
    expect(html).toContain('>Space not scrubbing?<');
    expect(html).toMatch(/id="btn-pause-auto-scrub"[^>]*aria-pressed="false"/);
    expect(html).toContain('Scrub automatically: OFF');
    expect(html).not.toContain('Auto-scrub is on');
  });

  it('says "Auto-scrub is on. Moving scrubs." with the toggle ON while it is on', () => {
    const html = fkaLineHtml(true);
    expect(html).toContain('>Auto-scrub is on. Moving scrubs.<');
    expect(html).toMatch(/id="btn-pause-auto-scrub"[^>]*aria-pressed="true"/);
    expect(html).toContain('✓ Scrub automatically: ON');
    expect(html).not.toContain('Space not scrubbing?');
  });

  it('opens the default paragraph from "Why?", and never offers to change a system setting', () => {
    expect(FKA_WHY_BODY).toBe(
      'On a Mac, Full Keyboard Access uses Space to press the selected item, so Space may not reach the game. Turn on Scrub automatically, and moving will scrub. You can also keep Full Keyboard Access and play with Pass-Through: press Control-Option-Command-P to turn it on and again to turn it off. Or change its Select key in System Settings, Accessibility, Keyboard. MouthLife never changes your system settings.'
    );
    for (const on of [false, true]) {
      const html = fkaLineHtml(on);
      expect(html).toMatch(/<summary[^>]*>Why\?<\/summary>/);
      expect(html).toContain(FKA_WHY_BODY);
    }
  });
});

// ---------------------------------------------------------------- the pause sheet, on a stand-in page

interface StandIn {
  innerHTML: string;
  textContent: string;
  querySelector(selector: string): StandIn | null;
  [other: string]: unknown;
}

/** Selectors whose elements the stand-in keeps, so the sheet's updates can be read back. */
const KEPT = ['#pause-fka-question', '#btn-pause-auto-scrub', '#hud-auto-scrub-pill', '#btn-pause-left-shift', '#pause-shift-warn'];

function standIn(): StandIn {
  const nothing = (): void => undefined;
  const kept = new Map<string, StandIn>();
  const attrs = new Map<string, string>();
  const el: StandIn = {
    innerHTML: '',
    textContent: '',
    className: '',
    id: '',
    hidden: false,
    style: { setProperty: nothing, removeProperty: nothing },
    classList: { add: nothing, remove: nothing, toggle: nothing, contains: () => false },
    dataset: {},
    firstChild: null,
    firstElementChild: null,
    isConnected: true,
    offsetWidth: 0,
    offsetHeight: 0,
    setAttribute: (k: string, v: string) => void attrs.set(k, v),
    removeAttribute: (k: string) => void attrs.delete(k),
    getAttribute: (k: string) => attrs.get(k) ?? null,
    addEventListener: nothing,
    removeEventListener: nothing,
    appendChild: (child: unknown) => child,
    contains: () => false,
    remove: nothing,
    focus: nothing,
    blur: nothing,
    getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }),
    querySelectorAll: () => [],
    querySelector(selector: string) {
      if (!KEPT.includes(selector)) return null;
      if (!kept.has(selector)) kept.set(selector, standIn());
      return kept.get(selector) ?? null;
    },
  };
  return el;
}

interface HudInside {
  isPaused(): boolean;
  setPaused(p: boolean): void;
  toggleAutoScrubFromPause(): void;
  toggleLeftShiftFromPause(): void;
  confirmLeftShiftFromPause(): void;
  cancelLeftShiftFromPause(): void;
  dispose(): void;
}

function pausedHud(nav: Record<string, unknown>, startOn = false, shiftOn = false) {
  const created: StandIn[] = [];
  const nothing = (): void => undefined;
  vi.stubGlobal('navigator', nav);
  vi.stubGlobal('document', {
    createElement: () => {
      const el = standIn();
      created.push(el);
      return el;
    },
    addEventListener: nothing,
    removeEventListener: nothing,
    visibilityState: 'visible',
    activeElement: null,
    documentElement: { lang: '', classList: { contains: () => false } },
  });
  vi.stubGlobal('window', { addEventListener: nothing, removeEventListener: nothing, innerWidth: 1280, innerHeight: 800, matchMedia: () => ({ matches: false }) });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: nothing });
  vi.stubGlobal('HTMLElement', class {});
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', nothing);
  const bus = new EventBus();
  const data = new Map<string, string>();
  const saveSys = new SaveSystem(bus, { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) });
  saveSys.load(1_700_000_000_000);
  const session = new WorldSession(bus);
  session.loadCartridge(getCartridgeById('world_1'), saveSys.getSave(), 'ARCADE');
  let auto = startOn;
  let shift = shiftOn;
  // Anything else the sheet asks of the input is a no-op here.
  const known = {
    isCoarsePointer: () => false,
    hasSeenTouch: () => false,
    isPointerSteerEnabled: () => false,
    isScrubWhileMoving: () => auto,
    setScrubWhileMoving: (on: boolean) => {
      auto = on;
    },
    isScrubWithLeftShift: () => shift,
    setScrubWithLeftShift: (on: boolean) => {
      shift = on;
    },
    releaseAllInput: nothing,
    setVirtualMove: nothing,
    setVirtualScrubHeld: nothing,
    setVirtualStick: nothing,
  };
  const input = new Proxy(known, { get: (t, k) => (k in t ? t[k as keyof typeof t] : nothing) });
  const scene = { isReducedMotion: () => false, getActiveQualityTier: () => 'medium' };
  const audio = {
    isMuted: () => false,
    toggleMute: nothing,
    getMusicVolume: () => 0.7,
    setMusicVolume: nothing,
    getSfxVolume: () => 0.64,
    setSfxVolume: nothing,
    setPaused: nothing,
    isReducedMotion: () => false,
    toggleReducedMotion: nothing,
    restartDive: nothing,
  };
  type HudParts = ConstructorParameters<typeof TelemetryHudOverlay>;
  const hud = new TelemetryHudOverlay('ARCADE', bus, session, input as unknown as HudParts[3], scene as unknown as HudParts[4], saveSys, nothing, audio as unknown as HudParts[7]);
  hud.mount(standIn() as unknown as HTMLElement);
  const sheet = created.find((el) => el.innerHTML.includes('pause-sheet-title'));
  const top = created[0];
  return { hud: hud as unknown as HudInside, sheet, top, isAuto: () => auto, isShift: () => shift };
}

describe('the pause sheet (A20-FKA)', () => {
  const mac = { userAgentData: { platform: 'macOS' }, platform: 'MacIntel', maxTouchPoints: 0, getGamepads: () => [] };
  const ipad = { platform: 'MacIntel', maxTouchPoints: 5, getGamepads: () => [] };
  const windows = { userAgentData: { platform: 'Windows' }, platform: 'Win32', maxTouchPoints: 0, getGamepads: () => [] };

  it('shows the line on a Mac', () => {
    const { sheet, hud } = pausedHud(mac);
    expect(sheet?.innerHTML).toContain('id="pause-fka"');
    expect(sheet?.innerHTML).toContain(fkaLineHtml(false));
    hud.dispose();
  });

  it('hides it on an iPad (MacIntel with five touch points) and on Windows', () => {
    for (const nav of [ipad, windows]) {
      const { sheet, hud } = pausedHud(nav);
      expect(sheet?.innerHTML).toContain('pause-sheet-title');
      expect(sheet?.innerHTML).not.toContain('pause-fka');
      hud.dispose();
    }
  });

  it('shows the "auto already on" wording when auto-scrub is on', () => {
    const { sheet, hud } = pausedHud(mac, true);
    expect(sheet?.innerHTML).toContain(fkaLineHtml(true));
    hud.dispose();
  });

  it('the toggle turns auto-scrub on and then off without closing the sheet', () => {
    const { hud, sheet, top, isAuto } = pausedHud(mac);
    hud.setPaused(true);
    hud.toggleAutoScrubFromPause();
    expect(isAuto()).toBe(true);
    expect(hud.isPaused()).toBe(true);
    expect(sheet?.querySelector('#pause-fka-question')?.textContent).toBe('Auto-scrub is on. Moving scrubs.');
    const button = sheet?.querySelector('#btn-pause-auto-scrub') as unknown as { textContent: string; getAttribute(k: string): string | null };
    expect(button.textContent).toBe('✓ Scrub automatically: ON');
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(top.querySelector('#hud-auto-scrub-pill')?.hidden).toBe(false);
    hud.toggleAutoScrubFromPause();
    expect(isAuto()).toBe(false);
    expect(hud.isPaused()).toBe(true);
    expect(sheet?.querySelector('#pause-fka-question')?.textContent).toBe('Space not scrubbing?');
    expect(button.textContent).toBe('Scrub automatically: OFF');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(top.querySelector('#hud-auto-scrub-pill')?.hidden).toBe(true);
    hud.dispose();
  });
});

// ---------------------------------------------------------------- slice 1.5: the second toggle

describe('Also scrub with Left Shift on the pause line (slice 1.5)', () => {
  const mac = { userAgentData: { platform: 'macOS' }, platform: 'MacIntel', maxTouchPoints: 0, getGamepads: () => [] };

  it('the line carries the second toggle, OFF or ON, and a closed Mac warning', () => {
    for (const shiftOn of [false, true]) {
      const html = fkaLineHtml(false, shiftOn);
      expect(html).toMatch(new RegExp(`id="btn-pause-left-shift"[^>]*aria-pressed="${shiftOn}"`));
      expect(html).toContain(leftShiftToggleLabel(shiftOn));
      expect(html).toMatch(/id="pause-shift-warn"[^>]*hidden/);
      expect(html).toContain(SHIFT_WARN);
      expect(html).toContain('>Use Left Shift<');
      expect(html).toContain('>Cancel<');
      // The pause line shows only on a Mac: no Windows sentence there.
      expect(html).not.toContain(SHIFT_WARN_WINDOWS);
    }
    expect(leftShiftToggleLabel(true)).toBe('✓ Also scrub with Left Shift: ON');
    expect(leftShiftToggleLabel(false)).toBe('Also scrub with Left Shift: OFF');
  });

  it('turning it on asks first: Cancel keeps it off, "Use Left Shift" turns it on', () => {
    const { hud, sheet, isShift } = pausedHud(mac);
    expect(sheet?.innerHTML).toContain(fkaLineHtml(false, false));
    hud.setPaused(true);
    const warn = () => sheet?.querySelector('#pause-shift-warn') as unknown as { hidden: boolean };
    const button = () => sheet?.querySelector('#btn-pause-left-shift') as unknown as { textContent: string; getAttribute(k: string): string | null };
    hud.toggleLeftShiftFromPause();
    expect(isShift()).toBe(false);
    expect(warn().hidden).toBe(false);
    hud.cancelLeftShiftFromPause();
    expect(isShift()).toBe(false);
    expect(warn().hidden).toBe(true);
    hud.toggleLeftShiftFromPause();
    hud.confirmLeftShiftFromPause();
    expect(isShift()).toBe(true);
    expect(warn().hidden).toBe(true);
    expect(button().textContent).toBe('✓ Also scrub with Left Shift: ON');
    expect(button().getAttribute('aria-pressed')).toBe('true');
    expect(hud.isPaused()).toBe(true);
    hud.dispose();
  });

  it('turning it off needs no warning', () => {
    const { hud, sheet, isShift } = pausedHud(mac, false, true);
    expect(sheet?.innerHTML).toContain(fkaLineHtml(false, true));
    hud.setPaused(true);
    hud.toggleLeftShiftFromPause();
    expect(isShift()).toBe(false);
    expect((sheet?.querySelector('#pause-shift-warn') as unknown as { hidden: boolean }).hidden).toBe(true);
    const button = sheet?.querySelector('#btn-pause-left-shift') as unknown as { textContent: string; getAttribute(k: string): string | null };
    expect(button.textContent).toBe('Also scrub with Left Shift: OFF');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(hud.isPaused()).toBe(true);
    hud.dispose();
  });
});
