import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as bindings from '../src/engine/controls/controlBindings';
import { CONTROLS_STORAGE_KEY, parseControlModel, withControlChanges } from '../src/engine/controls/controlBindings';
import { EventBus } from '../src/engine/EventBus';
import { InputManager } from '../src/engine/InputManager';
import { SaveSystem } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import * as controlsUi from '../src/ui/controlsUi';
import { PAUSE_GAMEPAD_TARGETS, TelemetryHudOverlay } from '../src/ui/TelemetryHudOverlay';
import { getCartridgeById } from '../src/worlds/worldRegistry';

// DESIGN-212 §3 (lane F2), A43: the one-time layout notice is gone from both editions, with every
// caller, string, style, test and twin. Nothing pauses and no card shows when the keys change: the old
// keys keep working as "also works" keys. A stored `layoutNoticeSeen` (QA builds only) is now an
// unknown field, kept by every read-modify-write and never added. The native twin is
// native-apple/Tests/MouthLifeCoreTests/NoticeRemovedTests.swift.

const ROOT = join(__dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

/** A43's needles, as the design lists them. */
const NOTICE =
  /layoutNotice|LayoutNotice|LAYOUT_NOTICE|ControlsLaunchNotice|pause-layout-notice|btn-pause-layout|noticeOK|noticeChange|withLaunchNoticeSeen|isLayoutNoticeDue|layoutOkFocused|launchNoticeSeen|noticeDefaultsVersion/;

function filesUnder(rel: string): string[] {
  const abs = join(ROOT, rel);
  if (!existsSync(abs)) return [];
  if (statSync(abs).isFile()) return [rel];
  return readdirSync(abs).flatMap((name) => filesUnder(join(rel, name)));
}

afterEach(() => vi.unstubAllGlobals());

describe('A43: no notice code is left (source text, both editions)', () => {
  it('no needle under src/ (CSS included), native-apple/MouthLifeApp/ or native-apple/Sources/', () => {
    const scanned = [...filesUnder('src'), ...filesUnder('native-apple/MouthLifeApp'), ...filesUnder('native-apple/Sources')]
      .filter((p) => /\.(ts|css|html|swift)$/.test(p))
      // The generated catalogs keep the retired keys until lane S2 prunes the locales.
      .filter((p) => !p.endsWith('L10nCatalogs.swift'));
    expect(scanned.length).toBeGreaterThan(100);
    const hits = scanned.filter((p) => NOTICE.test(readFileSync(join(ROOT, p), 'utf8'))).map((p) => relative(ROOT, join(ROOT, p)));
    expect(hits).toEqual([]);
  });

  it('the notice files are deleted', () => {
    for (const p of [
      'tests/layoutNoticeWeb.test.ts',
      'native-apple/Sources/MouthLifeCore/Controls/ControlsLaunchNotice.swift',
      'native-apple/Tests/MouthLifeCoreTests/LayoutNoticeNativeTests.swift',
    ]) {
      expect(existsSync(join(ROOT, p)), p).toBe(false);
    }
  });

  it('the cores export no notice rule and no notice text', () => {
    for (const name of ['layoutNoticeVersion', 'initialLayoutNoticeSeen', 'layoutNoticeDue']) expect(Object.keys(bindings)).not.toContain(name);
    for (const name of ['LAYOUT_NOTICE', 'layoutNoticeText']) expect(Object.keys(controlsUi)).not.toContain(name);
  });

  it('InputManager takes no launch options: main passes no save state', () => {
    expect(read('src/main.ts')).toContain('new InputManager(canvas, isNativeAndroid())');
    expect(read('src/main.ts')).not.toContain('saveExists');
    expect(read('src/engine/InputManager.ts')).not.toContain('InputManagerOptions');
  });

  it('the pause sheet has no notice buttons for the controller to reach', () => {
    expect(PAUSE_GAMEPAD_TARGETS.join(' ')).not.toContain('layout');
    expect(PAUSE_GAMEPAD_TARGETS[0]).toBe('#btn-pause-resume');
  });
});

describe('A43: a stored layoutNoticeSeen is an unknown field', () => {
  it('the model has no layoutNoticeSeen, whatever is stored', () => {
    for (const raw of [null, '{"v":1,"scrubMode":"hold","layoutNoticeSeen":2}']) {
      expect(Object.keys(parseControlModel(raw))).not.toContain('layoutNoticeSeen');
    }
  });

  it('a write keeps a stored one and never adds one', () => {
    expect(JSON.parse(withControlChanges('{"v":1,"scrubMode":"hold","layoutNoticeSeen":2}', { swapSticks: true }))).toEqual({
      v: 1,
      scrubMode: 'hold',
      layoutNoticeSeen: 2,
      swapSticks: true,
    });
    expect(withControlChanges(null, { swapSticks: true })).not.toContain('layoutNoticeSeen');
  });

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
    const stored = () => JSON.parse(data.get(CONTROLS_STORAGE_KEY) ?? 'null') as Record<string, unknown> | null;
    return { input, stored };
  }

  it('InputManager keeps a stored one through its writes (A43, Swift twin on the raw text)', () => {
    const s = stage('{"v":1,"scrubMode":"hold","layoutNoticeSeen":2}');
    s.input.setScrubMode('toggle');
    s.input.applyControlChanges({ kbm: { floss: ['k:9'] } });
    expect(s.stored()).toMatchObject({ layoutNoticeSeen: 2, scrubMode: 'toggle' });
  });

  it('InputManager never adds one, on a fresh install or an upgrade', () => {
    const s = stage(null);
    s.input.setScrubMode('toggle');
    s.input.applyControlChanges({ kbm: { floss: ['k:9'] } });
    expect(s.stored()).not.toHaveProperty('layoutNoticeSeen');
  });
});

// ---------------------------------------------------------------- the HUD, on a stand-in page

interface StandIn {
  innerHTML: string;
  textContent: string;
  hidden: boolean;
  querySelector(selector: string): StandIn | null;
  [other: string]: unknown;
}

function standIn(): StandIn {
  const nothing = (): void => undefined;
  const kept = new Map<string, StandIn>();
  return {
    innerHTML: '',
    textContent: '',
    className: '',
    id: '',
    hidden: true,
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
    contains: () => false,
    closest: () => null,
    matches: () => false,
    remove: nothing,
    focus: nothing,
    blur: nothing,
    getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }),
    querySelectorAll: () => [],
    querySelector(selector: string) {
      if (!kept.has(selector)) kept.set(selector, standIn());
      return kept.get(selector) ?? null;
    },
  };
}

describe('A43 web DOM: an upgrade install is never paused by a card', () => {
  it('the first keyboard and controller input in a stage never pauses and shows no card', () => {
    const created: StandIn[] = [];
    const nothing = (): void => undefined;
    vi.stubGlobal('navigator', { platform: 'MacIntel', maxTouchPoints: 0, getGamepads: () => [] });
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
    // An upgrade install: a save exists (and no controls key is stored).
    const saveSys = new SaveSystem(bus, { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) });
    saveSys.load(1_700_000_000_000);
    const session = new WorldSession(bus);
    session.loadCartridge(getCartridgeById('world_1'), saveSys.getSave(), 'ARCADE');
    let last: 'kbm' | 'pad' = 'kbm';
    // The input says what the removed notice used to read (due, keys in use), so a leftover caller would pause.
    const known = {
      isCoarsePointer: () => false,
      hasSeenTouch: () => false,
      isPointerSteerEnabled: () => false,
      isScrubWhileMoving: () => false,
      isScrubWithLeftShift: () => false,
      getLastGameplayInput: () => last,
      isLayoutNoticeDue: () => true,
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
    hud.mount(standIn() as unknown as HTMLElement);
    const sheet = created.find((el) => el.innerHTML.includes('pause-sheet-title'));
    expect(sheet?.innerHTML).toContain('pause-sheet-title');
    expect(sheet?.innerHTML).not.toMatch(/pause-layout|Controls changed/);
    const setPaused = vi.spyOn(hud, 'setPaused');
    const ticks = hud as unknown as { tickHoldOptions(): void; tickControlsRequest(f: boolean): void; tickLayoutNotice?: (f: boolean) => void };
    for (const from of ['kbm', 'pad'] as const) {
      last = from;
      ticks.tickHoldOptions();
      ticks.tickControlsRequest(false);
      ticks.tickLayoutNotice?.(false);
    }
    expect(setPaused).not.toHaveBeenCalled();
    expect(hud.isPaused()).toBe(false);
    expect(read('src/ui/TelemetryHudOverlay.ts')).not.toContain('tickLayoutNotice');
    hud.dispose();
  });
});
