import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { SaveSystem } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { CompanionHubOverlay } from '../src/ui/CompanionHubOverlay';
import { controlDefaults, CONTROLS_STORAGE_KEY, type ScrubMode } from '../src/engine/controls/controlBindings';
import { InputManager } from '../src/engine/InputManager';
import { autoScrubPillHtml, autoScrubToggleLabel, AUTO_SCRUB_ROW_LABEL } from '../src/ui/controlsUi';
import { type GuideEnv } from '../src/engine/controls/controlsGuide';
import { ControlsOverlay } from '../src/ui/ControlsOverlay';
import { TelemetryHudOverlay } from '../src/ui/TelemetryHudOverlay';
import { getCartridgeById } from '../src/worlds/worldRegistry';

// Slice 1.3 on the web: the Settings row "Scrub automatically while moving" (an ON/OFF toggle
// button in Accessibility & Comfort, on every platform) and the HUD pill "Auto-scrub on" shown
// while it is on. There is no page in the test environment: the Home sheet's HTML builder is
// called as it is, and the HUD is mounted on a stand-in page that only keeps what it writes.

const ROOT = join(__dirname, '..');
const T0 = 1_700_000_000_000;

afterEach(() => vi.unstubAllGlobals());

function memorySave(): SaveSystem {
  const data = new Map<string, string>();
  const saveSys = new SaveSystem(new EventBus(), { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) });
  saveSys.load(T0);
  return saveSys;
}

function settingsSheetHtml(on: boolean): string {
  const actions = { isMuted: () => false, isScrubWhileMoving: () => on, onToggleScrubWhileMoving: () => undefined };
  const hub = new CompanionHubOverlay(
    new EventBus(),
    memorySave(),
    actions as unknown as ConstructorParameters<typeof CompanionHubOverlay>[2]
  ) as unknown as { activeModal: string; buildModalHtml(): string };
  hub.activeModal = 'profile';
  return hub.buildModalHtml();
}

interface StandIn {
  innerHTML: string;
  textContent: string;
  querySelector(selector: string): StandIn | null;
  [other: string]: unknown;
}

function standIn(): StandIn {
  const nothing = (): void => undefined;
  return {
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
    setAttribute: nothing,
    removeAttribute: nothing,
    getAttribute: () => null,
    addEventListener: nothing,
    removeEventListener: nothing,
    appendChild: (child: unknown) => child,
    remove: nothing,
    focus: nothing,
    blur: nothing,
    getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }),
    querySelectorAll: () => [],
    querySelector: () => null,
  };
}

/** The HUD's top bar as mounted for a city stage, with the setting on or off. */
function hudTopBar(on: boolean): string {
  const created: StandIn[] = [];
  const nothing = (): void => undefined;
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
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', nothing);
  const bus = new EventBus();
  const saveSys = memorySave();
  const session = new WorldSession(bus);
  session.loadCartridge(getCartridgeById('world_1'), saveSys.getSave(), 'ARCADE');
  const input = {
    isCoarsePointer: () => false,
    hasSeenTouch: () => false,
    isPointerSteerEnabled: () => false,
    isScrubWhileMoving: () => on,
    setVirtualMove: nothing,
    setVirtualScrubHeld: nothing,
    setVirtualStick: nothing,
  };
  const scene = { isReducedMotion: () => false, getActiveQualityTier: () => 'medium' };
  type HudParts = ConstructorParameters<typeof TelemetryHudOverlay>;
  const hud = new TelemetryHudOverlay('ARCADE', bus, session, input as unknown as HudParts[3], scene as unknown as HudParts[4], saveSys, nothing);
  hud.mount(standIn() as unknown as HTMLElement);
  const html = created[0].innerHTML;
  hud.dispose();
  return html;
}

describe('Settings row: Scrub automatically while moving', () => {
  it('uses the exact words of the design', () => {
    expect(AUTO_SCRUB_ROW_LABEL).toBe('Scrub automatically while moving');
    expect(autoScrubToggleLabel(true)).toBe('✓ Scrub automatically: ON');
    expect(autoScrubToggleLabel(false)).toBe('Scrub automatically: OFF');
  });

  it('shows in Accessibility & Comfort with an ON/OFF toggle button that says its state', () => {
    const off = settingsSheetHtml(false);
    const comfort = off.slice(off.indexOf('Accessibility & Comfort'), off.indexOf('>Brushing<'));
    expect(comfort).toContain('Scrub automatically while moving');
    expect(comfort).toMatch(/id="btn-toggle-auto-scrub"[^>]*aria-pressed="false"/);
    expect(comfort).toContain('Scrub automatically: OFF');
    const on = settingsSheetHtml(true);
    expect(on).toMatch(/id="btn-toggle-auto-scrub"[^>]*aria-pressed="true"/);
    expect(on).toContain('✓ Scrub automatically: ON');
  });

  it('is wired to the setting (by reading the source: the page is not drawn here)', () => {
    const hub = readFileSync(join(ROOT, 'src/ui/CompanionHubOverlay.ts'), 'utf8');
    expect(hub).toMatch(/querySelector\('#btn-toggle-auto-scrub'\)\?\.addEventListener\('click'/);
    expect(hub).toContain('this.actions.onToggleScrubWhileMoving?.()');
    const main = readFileSync(join(ROOT, 'src/main.ts'), 'utf8');
    expect(main).toContain('isScrubWhileMoving: () => input.isScrubWhileMoving()');
    expect(main).toContain('onToggleScrubWhileMoving: () => input.setScrubWhileMoving(!input.isScrubWhileMoving())');
  });
});

describe('HUD pill: Auto-scrub on', () => {
  it('reads "Auto-scrub on" and is hidden while the setting is off', () => {
    expect(autoScrubPillHtml(true)).toContain('>Auto-scrub on<');
    expect(autoScrubPillHtml(true)).not.toMatch(/\shidden/);
    expect(autoScrubPillHtml(false)).toMatch(/\shidden/);
  });

  it('sits beside the goal line in the stage HUD, shown only while auto-scrub is on', () => {
    const on = hudTopBar(true);
    const off = hudTopBar(false);
    for (const html of [on, off]) {
      expect(html).toContain('id="hud-auto-scrub-pill"');
      expect(html.indexOf('id="hud-auto-scrub-pill"')).toBeGreaterThan(html.indexOf('id="hud-objective"'));
    }
    expect(on).toContain(autoScrubPillHtml(true));
    expect(off).toContain(autoScrubPillHtml(false));
  });
});

// ---------------------------------------------------------------- DESIGN-212 lane F2: A51 and A59 consumers

interface Kept {
  innerHTML: string;
  textContent: string;
  hidden: boolean;
  querySelector(selector: string): Kept | null;
  [other: string]: unknown;
}

/** A stand-in that keeps every element asked for, so the HUD's later updates can be read back. */
function keptStandIn(): Kept {
  const el = standIn() as unknown as Kept;
  const kept = new Map<string, Kept>();
  // Hidden until the HUD says otherwise, as the pill's markup starts.
  el.hidden = true;
  el.contains = () => false;
  el.closest = () => null;
  el.matches = () => false;
  el.querySelector = (selector: string) => {
    if (!kept.has(selector)) kept.set(selector, keptStandIn());
    return kept.get(selector) ?? null;
  };
  return el;
}

interface HudScrub {
  width?: number;
  /** The keyboard and mouse mode is auto (Settings' row, the FKA line). */
  kbmAuto?: boolean;
  /** The controller's mode is auto (RB, the Controller section's Scrub row). */
  padAuto?: boolean;
  /** The legend scheme's input: the controller was the last gameplay input. */
  pad?: boolean;
  /** The touch legend is in use (a coarse pointer and touch input). */
  touch?: boolean;
  toggled?: { on: boolean; token: string } | null;
}

function hudStage(o: HudScrub) {
  const created: Kept[] = [];
  const nothing = (): void => undefined;
  vi.stubGlobal('navigator', { userAgentData: { platform: 'macOS' }, platform: 'MacIntel', maxTouchPoints: 0, getGamepads: () => [] });
  vi.stubGlobal('document', {
    createElement: () => {
      const el = keptStandIn();
      created.push(el);
      return el;
    },
    addEventListener: nothing,
    removeEventListener: nothing,
    visibilityState: 'visible',
    activeElement: null,
    documentElement: { lang: '', classList: { contains: () => false } },
  });
  vi.stubGlobal('window', { addEventListener: nothing, removeEventListener: nothing, innerWidth: o.width ?? 1280, innerHeight: 800, matchMedia: () => ({ matches: false }) });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: nothing });
  vi.stubGlobal('HTMLElement', class {});
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', nothing);
  const bus = new EventBus();
  const saveSys = memorySave();
  const session = new WorldSession(bus);
  session.loadCartridge(getCartridgeById('world_1'), saveSys.getSave(), 'ARCADE');
  const state = { kbmAuto: o.kbmAuto ?? false, padAuto: o.padAuto ?? false, toggled: o.toggled ?? null };
  const known = {
    isCoarsePointer: () => o.touch === true,
    hasSeenTouch: () => o.touch === true,
    isPointerSteerEnabled: () => false,
    isScrubWhileMoving: () => state.kbmAuto,
    isPadScrubWhileMoving: () => state.padAuto,
    isScrubWithLeftShift: () => false,
    isScrubToggleOn: () => false,
    takeAutoScrubToggle: () => {
      const t = state.toggled;
      state.toggled = null;
      return t;
    },
    legendInputs: (nowMs: number) => ({ lastGameplayFromPad: o.pad === true, lastMoveWasArrow: false, lastPointerMs: null, nowMs }),
    getGamepadInfo: () => (o.pad ? { id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', mapping: 'standard' } : null),
  };
  const input = new Proxy(known, { get: (t, k) => (k in t ? t[k as keyof typeof t] : () => undefined) });
  const scene = { isReducedMotion: () => false, getActiveQualityTier: () => 'medium' };
  type HudParts = ConstructorParameters<typeof TelemetryHudOverlay>;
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
  const hud = new TelemetryHudOverlay('ARCADE', bus, session, input as unknown as HudParts[3], scene as unknown as HudParts[4], saveSys, nothing, audio as unknown as HudParts[7]);
  const toasts: string[] = [];
  vi.spyOn(hud, 'showToast').mockImplementation((msg: string) => void toasts.push(msg));
  hud.mount(keptStandIn() as unknown as HTMLElement);
  const top = created[0];
  const sheet = created.find((el) => el.innerHTML.includes('pause-sheet-title'));
  const tick = () => (hud as unknown as { tickHoldOptions(): void }).tickHoldOptions();
  const pillShown = () => !top.querySelector('#hud-auto-scrub-pill')?.hidden;
  return { hud, top, sheet, tick, toasts, state, pillShown, session };
}

describe('HYDRA-1 telemetry on compact screens', () => {
  it('skips hidden stats while driving, updates them on pause and restores badges after resize', () => {
    const { hud, top, sheet, session } = hudStage({ touch: true, width: 390 });
    const stats = hud as unknown as { refreshStats(): void; resizeHandler(): void };
    const ph = vi.spyOn(session.chemistry, 'getAveragePh');
    const score = vi.spyOn(session.scoring, 'evaluateBreakdown');
    const districts = top.querySelector('#hud-districts');
    stats.refreshStats();
    expect(ph).not.toHaveBeenCalled();
    expect(score).not.toHaveBeenCalled();
    expect(districts?.innerHTML).toBe('');
    expect(top.querySelector('#hud-clean-pct')?.textContent).toContain('%');
    hud.setPaused(true);
    expect(sheet?.querySelector('#pause-telemetry-summary')?.innerHTML).toContain('pH');
    expect(ph).toHaveBeenCalledOnce();
    hud.setPaused(false);
    Object.assign(window, { innerWidth: 1280 });
    stats.resizeHandler();
    stats.refreshStats();
    expect(score).toHaveBeenCalledTimes(2);
    expect(districts?.innerHTML).toContain('D1');
    hud.dispose();
  });
});

describe('A51: the "Auto-scrub on" pill follows the legend in use (DESIGN-212 §2.1, §2.2a)', () => {
  it('hidden while the touch legend is in use, even with auto on', () => {
    const s = hudStage({ kbmAuto: true, padAuto: true, touch: true });
    expect(s.top.innerHTML).toContain(autoScrubPillHtml(false));
    s.tick();
    expect(s.pillShown()).toBe(false);
    s.hud.dispose();
  });

  it('the keys legend shows the keyboard mode (v2 defaults: keyboard auto, controller hold)', () => {
    const s = hudStage({ kbmAuto: true, padAuto: false });
    expect(s.top.innerHTML).toContain(autoScrubPillHtml(true));
    expect(s.top.innerHTML).toContain('Scrubs while you move');
    s.hud.dispose();
  });

  it('the pad legend shows the controller mode: hidden at the v2 defaults, shown after RB', () => {
    const before = hudStage({ kbmAuto: true, padAuto: false, pad: true });
    expect(before.top.innerHTML).toContain(autoScrubPillHtml(false));
    expect(before.top.innerHTML).toMatch(/id="hud-move-hint">🎮 Stick \+ [^:<]+: Scrub •/);
    before.hud.dispose();
    const after = hudStage({ kbmAuto: false, padAuto: true, pad: true });
    expect(after.top.innerHTML).toContain(autoScrubPillHtml(true));
    expect(after.top.innerHTML).toContain('🎮 Stick: Scrubs while you move');
    after.hud.dispose();
  });
});

describe('A59 consumers on the web: the toast, pill, FKA line and Settings row by class', () => {
  it("RB's toast reads the controller's new mode, and the pad legend's pill follows it", () => {
    const s = hudStage({ kbmAuto: true, padAuto: false, pad: true });
    s.tick();
    expect(s.pillShown()).toBe(false);
    s.state.padAuto = true;
    s.state.toggled = { on: true, token: 'p:5' };
    s.tick();
    expect(s.toasts).toEqual(['Auto-scrub on. RB turns it off.']);
    expect(s.pillShown()).toBe(true);
    s.state.padAuto = false;
    s.state.toggled = { on: false, token: 'p:5' };
    s.tick();
    expect(s.toasts.at(-1)).toBe('Auto-scrub off. RB turns it on.');
    expect(s.pillShown()).toBe(false);
    s.hud.dispose();
  });

  it("a key bound to the toggle changes the keys legend's pill, not the controller's", () => {
    const s = hudStage({ kbmAuto: false, padAuto: false });
    s.tick();
    expect(s.pillShown()).toBe(false);
    s.state.kbmAuto = true;
    s.state.toggled = { on: true, token: 'k:17' };
    s.tick();
    expect(s.toasts).toEqual(['Auto-scrub on. N turns it off.']);
    expect(s.pillShown()).toBe(true);
    s.hud.dispose();
  });

  it("the Mac FKA line reads the keyboard's mode, whatever the controller's", () => {
    const pad = hudStage({ kbmAuto: false, padAuto: true, pad: true });
    expect(pad.sheet?.innerHTML).toContain('Space not scrubbing?');
    pad.hud.dispose();
    const keys = hudStage({ kbmAuto: true, padAuto: false, pad: true });
    expect(keys.sheet?.innerHTML).toContain('Auto-scrub is on. Moving scrubs.');
    keys.hud.dispose();
  });

  it("Settings' row reads and writes the keyboard's mode (source: the page is not drawn here)", () => {
    const main = readFileSync(join(ROOT, 'src/main.ts'), 'utf8');
    expect(main).toContain('isScrubWhileMoving: () => input.isScrubWhileMoving()');
    expect(main).not.toMatch(/onToggleScrubWhileMoving: [^\n]*isPadScrubWhileMoving/);
  });
});

describe('A59 consumers: the Controls screen shows each section its own Scrub mode', () => {
  const env = (): GuideEnv => ({
    platform: 'web', coarse: false, fine: true, maxTouchPoints: 0, keyboardSeen: true, padName: 'Xbox Controller', lastGameplayInput: null,
    iosKeyboard: false, iosController: false,
  });

  function screen(start: 'kbm' | 'pad') {
    const state = { kbm: 'auto' as ScrubMode, pad: 'hold' as ScrubMode };
    const deps = {
      getScrubMode: vi.fn((cls: 'kbm' | 'pad' = 'kbm') => state[cls]),
      setScrubMode: vi.fn((mode: ScrubMode, cls: 'kbm' | 'pad' = 'kbm') => void (state[cls] = mode)),
      isLeftShift: () => false,
      setLeftShift: vi.fn(),
      isSteerEnabled: () => false,
      setSteerEnabled: vi.fn(),
      getEnv: env,
      getTable: () => controlDefaults('legacy', 'web'),
      getPadFamily: () => 'xbox' as const,
      onMac: () => true,
    };
    const overlay = new ControlsOverlay(deps, { startInput: start });
    return { overlay, deps, state };
  }

  it('the Keyboard & Mouse section shows scrubMode, the Controller section padScrubMode', () => {
    expect(screen('kbm').overlay.model()).toMatchObject({ input: 'kbm', scrubMode: 'auto' });
    expect(screen('pad').overlay.model()).toMatchObject({ input: 'pad', scrubMode: 'hold' });
  });

  it("the Controller section's row writes only the controller's mode, once per change", () => {
    const s = screen('pad');
    s.overlay.chooseScrub('hold');
    expect(s.deps.setScrubMode).not.toHaveBeenCalled();
    s.overlay.chooseScrub('auto');
    expect(s.deps.setScrubMode).toHaveBeenCalledExactlyOnceWith('auto', 'pad');
    expect(s.state).toEqual({ kbm: 'auto', pad: 'auto' });
  });

  it("the Keyboard & Mouse section's row writes only the keyboard's mode", () => {
    const s = screen('kbm');
    s.overlay.chooseScrub('auto');
    expect(s.deps.setScrubMode).not.toHaveBeenCalled();
    s.overlay.chooseScrub('hold');
    expect(s.deps.setScrubMode).toHaveBeenCalledExactlyOnceWith('hold', 'kbm');
    expect(s.state).toEqual({ kbm: 'hold', pad: 'hold' });
  });

  it('main hands the class through to InputManager', () => {
    const main = readFileSync(join(ROOT, 'src/main.ts'), 'utf8');
    expect(main).toContain('getScrubMode: (cls) => input.getScrubMode(cls)');
    expect(main).toContain('setScrubMode: (mode, cls) => input.setScrubMode(mode, cls)');
  });
});

describe('InputManager.setScrubMode writes nothing for the mode already in force (Swift twin: ControlsRemap.setScrubMode)', () => {
  function stage(initial: string | null) {
    const data = new Map<string, string>(initial === null ? [] : [[CONTROLS_STORAGE_KEY, initial]]);
    vi.stubGlobal('window', {
      addEventListener: () => {},
      localStorage: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) },
      innerWidth: 1280,
      innerHeight: 800,
    });
    vi.stubGlobal('document', { addEventListener: () => {}, hasFocus: () => true, visibilityState: 'visible', querySelectorAll: () => [] });
    vi.stubGlobal('Element', class {});
    vi.stubGlobal('navigator', { getGamepads: () => [] });
    const input = new InputManager({ addEventListener: () => {}, setPointerCapture: () => {} } as unknown as HTMLCanvasElement);
    return { input, raw: () => data.get(CONTROLS_STORAGE_KEY) ?? null };
  }

  it('no key: choosing the mode in force for either class stores nothing (so nothing is marked as chosen)', () => {
    const s = stage(null);
    s.input.setScrubMode(s.input.getScrubMode('kbm'), 'kbm');
    s.input.setScrubMode(s.input.getScrubMode('pad'), 'pad');
    expect(s.raw()).toBeNull();
  });

  it('a stored value is left byte for byte as it is', () => {
    const before = '{"v":1,"scrubMode":"toggle","padScrubMode":"auto","future":1}';
    const s = stage(before);
    s.input.setScrubMode('toggle');
    s.input.setScrubMode('auto', 'pad');
    expect(s.raw()).toBe(before);
    s.input.setScrubMode('hold', 'pad');
    expect(JSON.parse(s.raw() ?? '{}')).toMatchObject({ scrubMode: 'toggle', padScrubMode: 'hold', future: 1 });
  });
});
