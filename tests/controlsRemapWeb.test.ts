import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTROLS_COPY_PENDING } from '../src/config/controlsCopyPending';
import {
  type BindingTable,
  type ControlChanges,
  controlDefaults,
  CONTROLS_STORAGE_KEY,
  effectiveTable,
  parseControlModel,
  withControlChanges,
} from '../src/engine/controls/controlBindings';
import type { GuideEnv } from '../src/engine/controls/controlsGuide';
import { GAMEPAD_IDLE, type GamepadSnapshot } from '../src/engine/GamepadInput';
import { InputManager } from '../src/engine/InputManager';
import { ControlsOverlay, type ControlsScreenDeps } from '../src/ui/ControlsOverlay';
import { controlsScreenHtml } from '../src/ui/controlsScreen';
import { isCustomized, listTokens, overridesFor, RESET_ALL_CHANGES } from '../src/ui/controlsRemap';
import { legendContext, pauseButtonLabel } from '../src/ui/controlLabels';

// Slice 2.7 (lane W): remap rows on the web Controls screen. Every row is the guide line and the
// remap surface: chips change on activation and have a remove button, "+ Add" adds a slot, Move opens
// its four direction rows (K8). Capture (F14) baselines what was held when it opened, has an on-screen
// Cancel and cancels with Esc, Cmd-. and pad B; "Choose from a list…" offers exactly what validate
// accepts. Conflicts offer Swap (Change only), Replace and Cancel (K7); an action with a default keeps
// one slot (K6). Per-section resets and Reset all confirm first, then say what happened. The
// controller section's "Button names" picks the glyph family (K10). There is no page here (no jsdom):
// the screen's logic runs through the class, its markup is checked as text.

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
const LEGACY = controlDefaults('legacy', 'web');

afterEach(() => vi.unstubAllGlobals());

const env = (o: Partial<GuideEnv> = {}): GuideEnv => ({
  platform: 'web', coarse: false, fine: true, maxTouchPoints: 0, keyboardSeen: true, padName: null,
  lastGameplayInput: null, iosKeyboard: false, iosController: false, ...o,
});

/** A screen over a stored controls value kept in memory, as InputManager keeps it. */
function remapScreen(stored: string | null = null, o: { input?: 'kbm' | 'pad'; onMac?: boolean; padMapping?: string | null } = {}) {
  const state = { raw: stored, applied: [] as ControlChanges[] };
  const table = (): BindingTable => effectiveTable(parseControlModel(state.raw), 'web', 'legacy');
  const deps: ControlsScreenDeps = {
    // DESIGN-212 F4: each class reads its own mode, as InputManager.getScrubMode(cls) does (under v2 they differ by default).
    getScrubMode: (cls) => (cls === 'pad' ? parseControlModel(state.raw).padScrubMode : parseControlModel(state.raw).scrubMode),
    setScrubMode: vi.fn(),
    isLeftShift: () => false,
    setLeftShift: vi.fn(),
    isSteerEnabled: () => false,
    setSteerEnabled: vi.fn(),
    getEnv: () => env({ padName: o.padMapping === undefined || o.padMapping === 'standard' ? 'Xbox Wireless Controller' : null }),
    getTable: table,
    getPadFamily: () => 'xbox',
    onMac: () => o.onMac ?? false,
    getDefaultsTable: () => LEGACY,
    applyControlChanges: (changes) => {
      state.applied.push(changes);
      state.raw = withControlChanges(state.raw, changes);
    },
    getPadGlyphs: () => parseControlModel(state.raw).padGlyphs,
    getPadMapping: () => (o.padMapping === undefined ? 'standard' : o.padMapping),
  };
  const onClose = vi.fn();
  const screen = new ControlsOverlay(deps, { onClose, startInput: o.input ?? 'kbm' });
  const inner = screen as unknown as { backdrop: unknown; keyHandler: (e: KeyboardEvent) => void; keyUpHandler: (e: KeyboardEvent) => void };
  // A stand-in backdrop: the handlers run, nothing is drawn.
  inner.backdrop = { querySelector: () => null, contains: () => false, remove: () => {}, ownerDocument: { activeElement: null } };
  const key = (code: string, extra: Partial<KeyboardEvent> = {}) => {
    const e = {
      isTrusted: true, code, key: code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false,
      target: null, stopPropagation: vi.fn(), stopImmediatePropagation: vi.fn(), preventDefault: vi.fn(), ...extra,
    };
    inner.keyHandler(e as unknown as KeyboardEvent);
    return e;
  };
  const keyUp = (code: string) => inner.keyUpHandler({ isTrusted: true, code, key: code } as unknown as KeyboardEvent);
  let padButtons = 0;
  const pad = (buttons: number[], extra: Partial<GamepadSnapshot> = {}) => {
    const prev = padButtons;
    padButtons = buttons.reduce((m, i) => m | (1 << i), 0);
    const down = (i: number) => (padButtons & (1 << i)) !== 0 && (prev & (1 << i)) === 0;
    return screen.handleGamepadSample({
      ...GAMEPAD_IDLE, connected: true, buttons: padButtons, anyInput: buttons.length > 0,
      confirmPressed: down(0), backPressed: down(1), ...extra,
    });
  };
  return { screen, state, table, key, keyUp, pad, onClose, model: () => screen.model() };
}

describe('remap helpers', () => {
  it('overrides list only the actions that differ from the defaults, and round-trip through the table', () => {
    const edited: BindingTable = JSON.parse(JSON.stringify(LEGACY));
    edited.kbm.floss = ['k:9'];
    edited.kbm.fullscreen = ['k:8'];
    const o = overridesFor(edited, LEGACY, 'kbm');
    expect(o.floss).toEqual(['k:9']);
    expect(o.fullscreen).toEqual(['k:8']);
    expect(o.scan).toBeNull();
    const raw = withControlChanges(null, { kbm: o });
    expect(effectiveTable(parseControlModel(raw), 'web', 'legacy')).toEqual(edited);
    expect(isCustomized(edited, LEGACY, 'kbm')).toBe(true);
    expect(isCustomized(LEGACY, LEGACY, 'kbm')).toBe(false);
  });

  it('A38: the list offers exactly what validate accepts: Esc only for Pause, no Tab or Ctrl, no m:3/m:4', () => {
    const floss = listTokens(LEGACY, LEGACY, 'floss', 'kbm');
    expect(floss).not.toContain('k:41');
    expect(floss).not.toContain('k:43');
    expect(floss).not.toContain('k:224');
    expect(floss).not.toContain('m:3');
    expect(floss).not.toContain('m:4');
    expect(floss).not.toContain('m:0');
    expect(floss).not.toContain('k:8'); // already Floss
    expect(floss).toContain('m:2');
    expect(floss).toContain('k:15');
    expect(floss.some((t) => t.startsWith('p:'))).toBe(false);
    expect(listTokens(LEGACY, LEGACY, 'pause', 'kbm')).not.toContain('k:41'); // already Pause
    const noEsc = { ...LEGACY, kbm: { ...LEGACY.kbm, pause: ['k:19'] } };
    expect(listTokens(noEsc, LEGACY, 'pause', 'kbm')).toContain('k:41');
    const mute = listTokens(LEGACY, LEGACY, 'mute', 'kbm');
    for (const t of ['k:44', 'k:40', 'k:41', 'k:79', 'k:80', 'k:81', 'k:82']) expect(mute).not.toContain(t);
    const pad = listTokens(LEGACY, LEGACY, 'scan', 'pad');
    expect(pad).toContain('p:8');
    expect(pad).toContain('p:9');
    expect(pad).not.toContain('p:16');
    expect(pad.every((t) => t.startsWith('p:'))).toBe(true);
  });

  it('Reset all puts every binding and control option back, and nothing else', () => {
    const raw = withControlChanges('{"v":1,"scrubMode":"auto","layoutNoticeSeen":2,"future":1,"kbm":{"floss":["k:9"]},"pad":{"scan":["p:5"]},"flossMode":"repeat","surgeMode":"autoFire","padGlyphs":"nintendo"}', RESET_ALL_CHANGES);
    const obj = JSON.parse(raw);
    expect(obj.kbm).toBeUndefined();
    expect(obj.pad).toBeUndefined();
    expect(obj).toMatchObject({ scrubMode: 'hold', flossMode: 'tap', surgeMode: 'press', padGlyphs: 'auto', layoutNoticeSeen: 2, future: 1 });
  });
});

describe('capture (F14, A22)', () => {
  it('the Enter that opened it is not captured; the next press is', () => {
    const s = remapScreen();
    s.key('Enter');
    s.screen.startEdit('kbm', 'floss', 'change', 'k:8');
    expect(s.model().remap?.panel?.kind).toBe('capture');
    s.key('Enter', { repeat: true });
    expect(s.model().remap?.panel?.kind).toBe('capture');
    s.keyUp('Enter');
    s.key('KeyL');
    expect(s.state.raw && JSON.parse(s.state.raw).kbm).toEqual({ floss: ['k:15'] });
    expect(s.model().remap?.panel).toBeNull();
    expect(s.model().announcement).toBe('Floss is now L.');
  });

  it('keys pressed while capturing reach nothing else (no M mute, no game)', () => {
    const s = remapScreen();
    s.screen.startEdit('kbm', 'scan', 'add');
    const e = s.key('KeyM');
    expect(e.stopPropagation).toHaveBeenCalled();
    expect(e.preventDefault).toHaveBeenCalled();
    // M is Mute's only key: Replace is refused, so only Cancel is offered.
    expect(s.model().remap?.panel).toMatchObject({ kind: 'conflict', other: 'mute', offers: ['cancel'] });
  });

  it('Change E to F: "F is already Full screen." offers Swap first and Cancel; Swap trades them', () => {
    // Full screen has one key and a default, so Replace would empty it and is refused with the reason
    // (K6, validateBinding): Swap is the way.
    const s = remapScreen();
    s.screen.startEdit('kbm', 'floss', 'change', 'k:8');
    s.key('KeyF');
    expect(s.model().remap?.panel).toMatchObject({ kind: 'conflict', token: 'k:9', other: 'fullscreen', offers: ['swap', 'cancel'], replaceBlocked: true });
    expect(controlsScreenHtml(s.model())).toContain('F is already Full screen.');
    expect(controlsScreenHtml(s.model())).toMatch(/id="btn-controls-panel-swap"[\s\S]*id="btn-controls-panel-cancel"/);
    s.screen.resolveConflict('swap');
    expect(s.table().kbm.floss).toEqual(['k:9']);
    expect(s.table().kbm.fullscreen).toEqual(['k:8']);
    expect(s.model().announcement).toBe('Floss is now F.');
  });

  it('K7: Add F to Floss offers no Swap; Full screen has one key, so Replace is refused with the reason', () => {
    const s = remapScreen();
    s.screen.startEdit('kbm', 'floss', 'add');
    s.key('KeyF');
    expect(s.model().remap?.panel).toMatchObject({ kind: 'conflict', offers: ['cancel'], replaceBlocked: true });
    expect(controlsScreenHtml(s.model())).toContain('Full screen needs at least one key.');
    s.screen.resolveConflict('cancel');
    expect(s.state.raw).toBeNull();
  });

  it('Add N to Floss, then Replace takes a key from an action with two', () => {
    const s = remapScreen();
    s.screen.startEdit('kbm', 'floss', 'add');
    s.key('KeyN');
    expect(s.table().kbm.floss).toEqual(['k:8', 'k:17']);
    s.keyUp('KeyN');
    s.screen.startEdit('kbm', 'scan', 'add');
    s.key('KeyN');
    expect(s.model().remap?.panel).toMatchObject({ kind: 'conflict', offers: ['replace', 'cancel'] });
    s.screen.resolveConflict('replace');
    expect(s.table().kbm.floss).toEqual(['k:8']);
    expect(s.table().kbm.scan).toEqual(['k:21', 'k:17']);
  });

  it('the on-screen Cancel, Esc and Cmd-. cancel; nothing is stored', () => {
    const s = remapScreen();
    s.screen.startEdit('kbm', 'floss', 'add');
    s.screen.cancelPanel();
    expect(s.model().remap?.panel).toBeNull();
    s.screen.startEdit('kbm', 'floss', 'add');
    s.key('Escape', { key: 'Escape' });
    expect(s.model().remap?.panel).toBeNull();
    expect(s.onClose).not.toHaveBeenCalled();
    s.screen.startEdit('kbm', 'floss', 'add');
    s.key('Period', { key: '.', metaKey: true });
    expect(s.model().remap?.panel).toBeNull();
    expect(s.state.raw).toBeNull();
  });

  it('Ctrl is refused with the reason; Tab is never captured', () => {
    const s = remapScreen();
    s.screen.startEdit('kbm', 'floss', 'add');
    s.key('Tab', { key: 'Tab' });
    expect(s.model().remap?.panel?.kind).toBe('capture');
    s.key('ControlLeft', { key: 'Control', ctrlKey: true });
    expect(s.model().remap?.panel).toMatchObject({ kind: 'refused' });
    expect(controlsScreenHtml(s.model())).toContain("LCtrl can't be used.");
    expect(s.state.raw).toBeNull();
  });

  it('Esc goes on Pause only through the list, and the live region says so', () => {
    const s = remapScreen('{"v":1,"scrubMode":"hold","kbm":{"pause":["k:19"]}}');
    s.screen.startEdit('kbm', 'pause', 'add');
    s.screen.chooseFromList();
    expect(s.model().remap?.panel?.kind).toBe('list');
    const html = controlsScreenHtml(s.model());
    expect(html).toContain('Choose for Pause');
    expect(html).toContain('data-token="k:41"');
    s.screen.pickFromList('k:41');
    expect(s.table().kbm.pause).toEqual(['k:19', 'k:41']);
    expect(s.model().announcement).toBe('Pause is now Esc.');
  });

  it('Left Shift shows the Shift warning with "Use Left Shift" first', () => {
    const s = remapScreen();
    s.screen.startEdit('kbm', 'scrub', 'add');
    s.key('ShiftLeft', { key: 'Shift', shiftKey: true });
    expect(s.model().remap?.panel?.kind).toBe('warning');
    const html = controlsScreenHtml(s.model());
    expect(html).toContain('Use Left Shift');
    expect(html).toContain("In Chrome and Edge on Windows, Shift+Esc opens the browser's Task Manager.");
    s.screen.confirmWarning();
    expect(s.table().kbm.scrub).toEqual(['k:44', 'k:225']);
  });

  it('a right-click while capturing is captured as m:2; middle click is refused on the web', () => {
    const s = remapScreen();
    s.screen.startEdit('kbm', 'scan', 'add');
    s.screen.captureMouse(1);
    expect(s.model().remap?.panel).toMatchObject({ kind: 'refused' });
    s.screen.startEdit('kbm', 'scan', 'add');
    s.screen.captureMouse(2);
    expect(s.table().kbm.scan).toEqual(['k:21', 'm:2']);
  });
});

describe('remove and K6', () => {
  it('the last key of an action with a default cannot be removed: the reason and Change are offered', () => {
    const s = remapScreen();
    s.screen.removeChip('kbm', 'floss', 'k:8');
    expect(s.model().remap?.panel).toMatchObject({ kind: 'refused', change: { action: 'floss', token: 'k:8' } });
    const html = controlsScreenHtml(s.model());
    expect(html).toContain('Floss needs at least one key.');
    expect(html).toContain('id="btn-controls-panel-change"');
    s.screen.changeFromRefusal();
    expect(s.model().remap?.panel).toMatchObject({ kind: 'capture', action: 'floss', mode: 'change', oldToken: 'k:8' });
  });

  it('an action with no default can be emptied and reads Not set', () => {
    const s = remapScreen('{"v":1,"scrubMode":"hold","kbm":{"toggleAutoScrub":["k:17"]}}');
    s.screen.removeChip('kbm', 'toggleAutoScrub', 'k:17');
    expect(s.table().kbm.toggleAutoScrub).toEqual([]);
    expect(s.model().remap?.panel).toBeNull();
    expect(controlsScreenHtml(s.model())).toMatch(/Auto-scrub on\/off<\/span>[\s\S]*?Not set/);
  });

  it('the controller: Floss keeps one button ("needs at least one button")', () => {
    const s = remapScreen('{"v":1,"scrubMode":"hold","pad":{"floss":["p:2"]}}', { input: 'pad' });
    s.screen.removeChip('pad', 'floss', 'p:2');
    expect(controlsScreenHtml(s.model())).toContain('Floss needs at least one button.');
  });
});

describe('controller capture (A24)', () => {
  it('the A that opened it is not captured; RB can be captured for Scan (Swap with Floss)', () => {
    const s = remapScreen(null, { input: 'pad' });
    s.pad([]);
    s.pad([0]);
    s.screen.startEdit('pad', 'scan', 'change', 'p:1');
    s.pad([0]);
    expect(s.model().remap?.panel?.kind).toBe('capture');
    s.pad([]);
    s.pad([5]);
    expect(s.model().remap?.panel).toMatchObject({ kind: 'conflict', token: 'p:5', other: 'floss', offers: ['swap', 'replace', 'cancel'] });
    s.screen.resolveConflict('swap');
    expect(s.table().pad.scan).toEqual(['p:5']);
    expect(s.table().pad.floss).toEqual(['p:2', 'p:1']);
  });

  it('View and Menu can be captured as targets', () => {
    const s = remapScreen(null, { input: 'pad' });
    s.pad([]);
    s.screen.startEdit('pad', 'floss', 'add');
    s.pad([8]);
    expect(s.table().pad.floss).toEqual(['p:2', 'p:5', 'p:8']);
    s.pad([]);
    s.screen.startEdit('pad', 'surge', 'change', 'p:4');
    s.pad([9]);
    expect(s.model().remap?.panel).toMatchObject({ kind: 'conflict', other: 'pause', offers: ['swap', 'cancel'] });
    s.screen.resolveConflict('swap');
    expect(s.table().pad.surge).toEqual(['p:3', 'p:9']);
    expect(s.table().pad.pause).toEqual(['p:4']);
  });

  it('B cancels; a non-standard controller cannot capture', () => {
    const s = remapScreen(null, { input: 'pad' });
    s.pad([]);
    s.screen.startEdit('pad', 'floss', 'add');
    s.pad([1]);
    expect(s.model().remap?.panel).toBeNull();
    expect(s.onClose).not.toHaveBeenCalled();
    const odd = remapScreen(null, { input: 'pad', padMapping: '' });
    odd.pad([]);
    odd.screen.startEdit('pad', 'floss', 'add');
    odd.pad([3]);
    expect(odd.model().remap?.panel?.kind).toBe('capture');
    expect(odd.state.raw).toBeNull();
  });

  it('a controller connecting during a capture does not switch the section', () => {
    const s = remapScreen(null, { input: 'kbm' });
    s.screen.handleGamepadSample({ ...GAMEPAD_IDLE });
    s.screen.startEdit('kbm', 'floss', 'add');
    s.screen.handleGamepadSample({ ...GAMEPAD_IDLE, connected: true, baseline: true });
    expect(s.model().input).toBe('kbm');
  });

  it('A36 controller only: Change Floss X to Y, Swap with Surge, Scrub to Automatic, Reset all, close', () => {
    const s = remapScreen(null, { input: 'pad' });
    s.pad([]);
    s.pad([0]); // A on the Floss chip
    s.screen.startEdit('pad', 'floss', 'change', 'p:2');
    s.pad([]);
    s.pad([3]);
    s.screen.resolveConflict('swap');
    expect(s.table().pad.floss).toEqual(['p:3', 'p:5']);
    expect(s.table().pad.surge).toEqual(['p:2', 'p:4']);
    s.screen.chooseScrub('auto');
    expect(s.screen['deps'].setScrubMode).toHaveBeenCalledWith('auto', 'pad'); // DESIGN-212 F2: the Controller section's row is the controller's
    s.screen.requestReset('all');
    expect(s.model().remap?.panel).toMatchObject({ kind: 'reset', scope: 'all' });
    s.screen.confirmReset();
    expect(s.table()).toEqual(LEGACY);
    expect(s.model().announcement).toBe('All controls are back to the default.');
    s.pad([]);
    s.pad([1]);
    expect(s.onClose).toHaveBeenCalledOnce();
  });
});

describe('resets, Move rows, Custom and Button names', () => {
  it('Reset Keyboard & Mouse asks first, then resets only the keyboard', () => {
    const s = remapScreen('{"v":1,"scrubMode":"auto","kbm":{"floss":["k:9"]},"pad":{"scan":["p:8"]}}');
    s.screen.requestReset('kbm');
    expect(controlsScreenHtml(s.model())).toContain('Reset all Keyboard &amp; Mouse controls to the default?');
    s.screen.confirmReset();
    expect(JSON.parse(s.state.raw ?? '{}')).toMatchObject({ scrubMode: 'auto', pad: { scan: ['p:8'] } });
    expect(JSON.parse(s.state.raw ?? '{}').kbm).toBeUndefined();
    expect(s.model().announcement).toBe('Keyboard & Mouse controls are back to the default.');
  });

  it('the markup: chip buttons with slot names, remove buttons, + Add, Custom, resets, Move’s four rows', () => {
    const s = remapScreen('{"v":1,"scrubMode":"hold","kbm":{"surge":["k:51","k:20"]}}');
    let html = controlsScreenHtml(s.model());
    expect(html).toContain('aria-label="Surge, slot 1, Semicolon"');
    expect(html).toContain('aria-label="Remove Q from Surge"');
    expect(html).toMatch(/id="controls-add-kbm-surge"[^>]*>[\s\S]*?Add<\/button>/);
    expect(html).toContain('>Custom<');
    expect(html).toContain('id="btn-controls-reset-row-kbm-surge"');
    expect(html).not.toContain('id="btn-controls-reset-row-kbm-floss"');
    expect(html).toContain('>Reset Keyboard &amp; Mouse<');
    expect(html).toContain('>Reset all controls<');
    expect(html).not.toContain('Move up');
    s.screen.toggleMoveRows();
    html = controlsScreenHtml(s.model());
    for (const name of ['Move up', 'Move down', 'Move left', 'Move right']) expect(html).toContain(`>${name}<`);
    expect(html).toContain('id="controls-add-kbm-moveUp"');
  });

  it('a row reset puts that action back', () => {
    const s = remapScreen('{"v":1,"scrubMode":"hold","kbm":{"surge":["k:51"],"scan":["k:52"]}}');
    s.screen.resetRow('kbm', 'surge');
    expect(JSON.parse(s.state.raw ?? '{}').kbm).toEqual({ scan: ['k:52'] });
  });

  it('K10: Button names offers Automatic, Xbox, PlayStation, Nintendo and Generic, and stores the choice', () => {
    const s = remapScreen(null, { input: 'pad' });
    const html = controlsScreenHtml(s.model());
    expect(html).toContain('>Button names<');
    const radios = Array.from(html.matchAll(/id="controls-glyphs-(\w+)" role="radio" aria-checked="(true|false)"[^>]*>([^<]*)</g), (m) => [m[1], m[2], m[3]]);
    expect(radios).toEqual([
      ['auto', 'true', 'Automatic'],
      ['xbox', 'false', 'Xbox'],
      ['playstation', 'false', 'PlayStation'],
      ['nintendo', 'false', 'Nintendo'],
      ['generic', 'false', 'Generic'],
    ]);
    s.screen.chooseGlyphs('playstation');
    expect(JSON.parse(s.state.raw ?? '{}').padGlyphs).toBe('playstation');
    expect(s.model().remap?.glyphs).toBe('playstation');
  });

  it('global actions take no controller button: no + Add on the controller’s Mute and Full screen rows', () => {
    const html = controlsScreenHtml(remapScreen(null, { input: 'pad' }).model());
    expect(html).not.toContain('id="controls-add-pad-mute"');
    expect(html).not.toContain('id="controls-add-pad-fullscreen"');
    expect(html).toContain('id="controls-add-pad-pause"');
  });
});

describe('InputManager: remap changes take effect at once (setTable lets go)', () => {
  function stage(stored: string | null) {
    const data = new Map<string, string>(stored === null ? [] : [[CONTROLS_STORAGE_KEY, stored]]);
    const listeners = new Map<string, Array<(e: unknown) => void>>();
    const win = {
      addEventListener: (t: string, fn: (e: unknown) => void) => listeners.set(t, [...(listeners.get(t) ?? []), fn]),
      localStorage: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) },
      innerWidth: 1280,
      innerHeight: 800,
    };
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', { addEventListener: () => {}, hasFocus: () => true, visibilityState: 'visible', querySelectorAll: () => [] });
    vi.stubGlobal('Element', class {});
    vi.stubGlobal('navigator', { getGamepads: () => [] });
    const input = new InputManager({ addEventListener: () => {}, setPointerCapture: () => {} } as unknown as HTMLCanvasElement);
    input.setHooks({ onUserGesture: () => {}, onOrbitDrag: () => {}, getMode: () => 'ARCADE' });
    const fire = (t: string, e: Record<string, unknown>) => (listeners.get(t) ?? []).forEach((fn) => fn({ preventDefault: () => {}, repeat: false, ...e }));
    const cam = new THREE.PerspectiveCamera();
    return { input, data, fire, sample: () => input.sampleSessionCommand(cam, { x: 0, z: 0 }, 0, false, 1 / 60) };
  }

  it('a new Floss key plays at once, and a key held through the change needs a fresh press', () => {
    const s = stage(null);
    s.fire('keydown', { code: 'KeyW' });
    s.input.applyControlChanges({ kbm: { floss: ['k:15'] } });
    expect(JSON.parse(s.data.get(CONTROLS_STORAGE_KEY) ?? '{}').kbm).toEqual({ floss: ['k:15'] });
    expect(s.sample()).toMatchObject({ moveZ: 0 });
    s.fire('keydown', { code: 'KeyL' });
    expect(s.sample()).toMatchObject({ fireFlossRequested: true });
    s.fire('keydown', { code: 'KeyE' });
    expect(s.sample()).toMatchObject({ fireFlossRequested: false });
    // DESIGN-212 F4: InputManager plays the v2 defaults since 2.12.
    expect(s.input.getDefaultsTable()).toEqual(controlDefaults('lsemi', 'web'));
  });

  it('A32: with Pause on P only, Esc does nothing and P pauses; the HUD button says "Pause Game (P)"', () => {
    const s = stage('{"v":1,"scrubMode":"hold","kbm":{"pause":["k:19"]}}');
    expect(s.input.keyAction('Escape')).toBeNull();
    expect(s.input.keyAction('KeyP')).toBe('pause');
    expect(pauseButtonLabel(legendContext({ table: s.input.getControlTable(), scheme: 'wasd', family: 'xbox' }))).toBe('Pause Game (P)');
    // The HUD Pause button is a real button: Tab reaches it and Enter presses it.
    expect(read('src/ui/TelemetryHudOverlay.ts')).toMatch(/<button[^>]*id="btn-hud-pause"/);
  });

  it('a stored Controls key (controlsOverlay) asks the HUD to open the screen', () => {
    const s = stage('{"v":1,"scrubMode":"hold","kbm":{"controlsOverlay":["k:17"]}}');
    s.fire('keydown', { code: 'KeyN' });
    expect(s.input.takeControlsOverlayRequest()).toBe('kbm');
    expect(s.input.takeControlsOverlayRequest()).toBeNull();
  });
});

describe('wiring and copy', () => {
  it('main hands the screen the remap seams', () => {
    const main = read('src/main.ts');
    expect(main).toContain('applyControlChanges: (changes) => input.applyControlChanges(changes)');
    expect(main).toContain('getDefaultsTable: () => input.getDefaultsTable()');
  });

  it('the 2.7 copy has its callers', () => {
    for (const id of [
      'controls.layoutNamesFill', 'controls.remap.add', 'controls.remap.remove', 'controls.remap.slot', 'controls.remap.change',
      'controls.capture.prompt', 'controls.capture.chooseList', 'controls.capture.done', 'controls.list.title', 'controls.list.use',
      'controls.conflict.already', 'controls.conflict.swap', 'controls.conflict.replace', 'controls.refuse.cantUse',
      'controls.refuse.cantUseGlobal', 'controls.refuse.needsKey', 'controls.refuse.needsButton', 'controls.preset.custom',
      'controls.reset.row', 'controls.reset.input', 'controls.reset.input.confirm', 'controls.reset.input.done', 'controls.resetAll',
      'controls.resetAll.confirm', 'controls.resetAll.done', 'controls.option.buttonNames', 'controls.glyphs.generic',
    ]) {
      expect(CONTROLS_COPY_PENDING[id], id).toBeUndefined();
    }
  });
});
