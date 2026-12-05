import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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
import { ControlsOverlay, type ControlsScreenDeps } from '../src/ui/ControlsOverlay';
import { legendContext, tutorialKeycaps, webSwapSticks } from '../src/ui/controlLabels';
import { presetOfDefaults, remapWarningShown } from '../src/ui/controlsRemap';
import { type ControlsScreenModel, controlsScreenHtml, holdChoices, presetSpoken } from '../src/ui/controlsScreen';

// DESIGN-212 lane P (§6, §7): the Controls-screen follow-ups whose English lane S1 landed in the pending
// module before their callers. The swapped stick rows ("Right stick: move", "Left stick: aim"), the How
// to Play move keycap "R-Stick" with Swap sticks on, the Keyboard & Mouse "Right-hand keys" preset row
// (with its confirm and announcement), and the remap warnings for Space (on a Mac) and Enter. Native
// twin: native-apple/Tests/MouthLifeCoreTests/ControlsFollowUps212Tests.swift.

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

afterEach(() => vi.unstubAllGlobals());

const env = (o: Partial<GuideEnv> = {}): GuideEnv => ({
  platform: 'web', coarse: false, fine: true, maxTouchPoints: 0, keyboardSeen: true, padName: 'Xbox Wireless Controller',
  lastGameplayInput: null, iosKeyboard: false, iosController: false, ...o,
});

/** The open warning panel's words (the Left Shift option elsewhere on the screen has its own). */
const warningWords = (html: string): string => /<div id="controls-warning-text">([\s\S]*?)<\/div>/.exec(html)?.[1] ?? '';

function memoryStorage(items: Record<string, string>): Pick<Storage, 'getItem'> {
  return { getItem: (k: string) => items[k] ?? null };
}

/** A v2 screen over a stored value kept in memory: the defaults follow the stored preset, as InputManager's do. */
function v2Screen(stored: string | null = null, o: { input?: 'kbm' | 'pad'; onMac?: boolean } = {}) {
  const state = { raw: stored, applied: [] as ControlChanges[] };
  const table = (): BindingTable => effectiveTable(parseControlModel(state.raw, 'v2'), 'web', 'v2');
  const defaults = (): BindingTable => controlDefaults(parseControlModel(state.raw, 'v2').preset, 'web');
  const deps: ControlsScreenDeps = {
    getScrubMode: (cls) => (cls === 'pad' ? parseControlModel(state.raw, 'v2').padScrubMode : parseControlModel(state.raw, 'v2').scrubMode),
    setScrubMode: vi.fn(),
    isLeftShift: () => false,
    setLeftShift: vi.fn(),
    isSteerEnabled: () => false,
    setSteerEnabled: vi.fn(),
    getEnv: () => env(),
    getTable: table,
    getPadFamily: () => 'xbox',
    onMac: () => o.onMac ?? false,
    getDefaultsTable: defaults,
    applyControlChanges: (changes) => {
      state.applied.push(changes);
      state.raw = withControlChanges(state.raw, changes);
    },
    getPadGlyphs: () => parseControlModel(state.raw, 'v2').padGlyphs,
    getSwapSticks: () => parseControlModel(state.raw, 'v2').swapSticks,
    getPadMapping: () => 'standard',
  };
  const screen = new ControlsOverlay(deps, { onClose: vi.fn(), startInput: o.input ?? 'kbm' });
  const inner = screen as unknown as { backdrop: unknown; keyHandler: (e: KeyboardEvent) => void };
  inner.backdrop = { querySelector: () => null, contains: () => false, remove: () => {}, ownerDocument: { activeElement: null } };
  const key = (code: string, extra: Partial<KeyboardEvent> = {}) =>
    inner.keyHandler({
      isTrusted: true, code, key: code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false,
      target: null, stopPropagation: vi.fn(), stopImmediatePropagation: vi.fn(), preventDefault: vi.fn(), ...extra,
    } as unknown as KeyboardEvent);
  return { screen, state, table, key, model: () => screen.model(), html: () => controlsScreenHtml(screen.model()) };
}

// ---------------------------------------------------------------- the swapped stick rows

describe('the swapped stick rows (§6)', () => {
  const table = effectiveTable(parseControlModel(null, 'v2'), 'web', 'v2');
  const model = (swapSticks: boolean): ControlsScreenModel => ({
    env: env(), input: 'pad', scrubMode: 'hold', leftShift: false, shiftWarnOpen: false, onMac: false,
    steer: false, family: 'xbox', table, footer: 'pad',
    remap: { panel: null, defaults: controlDefaults('lsemi', 'web'), glyphs: 'auto', moveOpen: false, layoutNamesNote: false, swapSticks },
  });

  it('Swap sticks on: "Right stick: move" and "Left stick: aim" are drawn, the unswapped rows are not', () => {
    const on = controlsScreenHtml(model(true));
    expect(on).toContain('<li class="controls-row controls-row-fixed">Right stick: move</li>');
    expect(on).toContain('<li class="controls-row controls-row-fixed">Left stick: aim</li>');
    expect(on).not.toContain('Left stick: move');
    expect(on).not.toContain('Right stick: aim');
  });

  it('Swap sticks off: the rows read as before', () => {
    const off = controlsScreenHtml(model(false));
    expect(off).toContain('<li class="controls-row controls-row-fixed">Left stick: move</li>');
    expect(off).toContain('<li class="controls-row controls-row-fixed">Right stick: aim</li>');
    expect(off).not.toContain('Right stick: move');
    expect(off).not.toContain('Left stick: aim');
  });
});

// ---------------------------------------------------------------- R-Stick

describe('the How to Play move keycap with Swap sticks on (§6, "R-Stick")', () => {
  const ctx = () => legendContext({ table: effectiveTable(parseControlModel(null, 'v2'), 'web', 'v2'), scheme: 'pad', family: 'xbox' });

  it('the controller guide draws R-Stick when the right stick moves, L-Stick otherwise', () => {
    expect(tutorialKeycaps(['move'], 'pad', ctx(), true)).toEqual(['R-Stick']);
    expect(tutorialKeycaps(['move'], 'pad', ctx(), false)).toEqual(['L-Stick']);
    expect(tutorialKeycaps(['move', 'scrub'], 'pad', ctx(), true)).toEqual(['R-Stick', 'RT']);
  });

  it('the keys guide is not affected by Swap sticks', () => {
    expect(tutorialKeycaps(['move'], 'keys', ctx(), true)).toEqual(['W', 'A', 'S', 'D']);
  });

  it('the keycap is translated whole', () => {
    const t = (s: string) => (s === 'R-Stick' ? 'Stick D' : s);
    expect(tutorialKeycaps(['move'], 'pad', { ...ctx(), t }, true)).toEqual(['Stick D']);
  });

  it('the guide passes the stored Swap sticks (the same value the stage plays with); the keycaps never read storage (F5.4)', () => {
    expect(webSwapSticks(memoryStorage({ [CONTROLS_STORAGE_KEY]: '{"v":1,"swapSticks":true}' }))).toBe(true);
    expect(webSwapSticks(memoryStorage({}))).toBe(false);
    expect(webSwapSticks(null)).toBe(false);
    // No default: the caller states the value, whatever storage holds.
    expect(tutorialKeycaps.length).toBe(4);
    vi.stubGlobal('localStorage', memoryStorage({ [CONTROLS_STORAGE_KEY]: '{"v":1,"swapSticks":true}' }));
    expect(tutorialKeycaps(['move'], 'pad', ctx(), false)).toEqual(['L-Stick']);
    expect(read('src/ui/controlLabels.ts')).not.toMatch(/swapSticks: boolean = webSwapSticks\(\)/);
    // The guide reads the stored value once per render and passes it to every keycap.
    const overlay = read('src/ui/TutorialOverlay.ts');
    expect(overlay).toContain('const swapSticks = webSwapSticks();');
    expect(overlay).toContain('tutorialHintsDrawn(page, this.opts.scheme, scrubMode, swapSticks, legend)');
    expect(overlay).toContain('rowsHtml(page, this.opts.scheme, legend, scrubMode, swapSticks)');
    expect(overlay).toContain('tutorialKeycaps(tutorialButtonCaps(row.action, scrubMode), keyed, legend, swapSticks)');
    expect(overlay).toContain("tutorialKeycaps(h.caps ?? [], scheme, legend, swapSticks)");
    // webSwapSticks is read only by the guide (its own definition aside).
    const readers = ['src/ui/TutorialOverlay.ts', 'src/ui/controlLabels.ts', 'src/ui/ControlsOverlay.ts', 'src/ui/controlsScreen.ts', 'src/main.ts', 'src/ui/CompanionHubOverlay.ts']
      .filter((p) => read(p).includes('webSwapSticks('));
    expect(readers).toEqual(['src/ui/TutorialOverlay.ts', 'src/ui/controlLabels.ts']);
  });
});

// ---------------------------------------------------------------- the preset row

describe('the Right-hand keys preset row (§6)', () => {
  it('shows in the Keyboard & Mouse options as a radiogroup with live labels and its help line', () => {
    const s = v2Screen();
    const html = s.html();
    expect(html).toMatch(/<span id="controls-preset-label" class="controls-seg-label">Right-hand keys<\/span>/);
    expect(html).toMatch(/role="radiogroup" aria-labelledby="controls-preset-label"/);
    expect(html).toMatch(/id="controls-preset-lsemi" role="radio" aria-checked="true"[^>]*>L ; '<\/button>/);
    expect(html).toMatch(/id="controls-preset-jkl" role="radio" aria-checked="false"[^>]*>J K L<\/button>/);
    expect(html).toContain('<p class="controls-help">Floss, Surge and Scan, left to right.</p>');
    expect(holdChoices('preset')).toEqual(['lsemi', 'jkl']);
  });

  it('the option names are the layout labels joined in code (AZERTY: "L M Ù")', () => {
    const s = v2Screen();
    const m = { ...s.model(), labels: { 'k:51': 'M', 'k:52': 'Ù' } };
    expect(controlsScreenHtml(m)).toMatch(/id="controls-preset-lsemi"[^>]*>L M Ù<\/button>/);
  });

  it('the option buttons are read aloud as the native screen reads them (F5.2, Q3: presetSpoken)', () => {
    const id = (x: string) => x;
    expect(presetSpoken('lsemi', id)).toBe('L, Semicolon, Quote');
    expect(presetSpoken('jkl', id)).toBe('J, K, L');
    const html = v2Screen().html();
    expect(html).toMatch(/id="controls-preset-lsemi" role="radio"[^>]* aria-label="L, Semicolon, Quote"[^>]*>L ; '<\/button>/);
    expect(html).toMatch(/id="controls-preset-jkl" role="radio"[^>]* aria-label="J, K, L"[^>]*>J K L<\/button>/);
    // The US names, as on native, whatever the layout prints on the keys.
    const s = v2Screen();
    expect(controlsScreenHtml({ ...s.model(), labels: { 'k:51': 'M', 'k:52': 'Ù' } })).toContain('aria-label="L, Semicolon, Quote"');
    // Each key name is translated as a name (the page translator cannot match the joined label).
    const de = JSON.parse(read('src/i18n/locales/de.json')) as Record<string, string>;
    const t = (x: string) => de[x] ?? x;
    expect(presetSpoken('lsemi', t)).toBe('L, Semikolon, Apostroph');
    expect(controlsScreenHtml({ ...s.model(), t })).toContain('aria-label="L, Semikolon, Apostroph"');
    // The other radiogroups keep their visible names as their names.
    expect(html).not.toMatch(/id="controls-scrub-[a-z]+"[^>]* aria-label=/);
  });

  it('is hidden in the Controller section, and when the screen has no preset (legacy defaults)', () => {
    expect(v2Screen(null, { input: 'pad' }).html()).not.toContain('controls-preset-');
    const s = v2Screen();
    const m = s.model();
    expect(controlsScreenHtml({ ...m, remap: m.remap ? { ...m.remap, preset: undefined } : undefined })).not.toContain('controls-preset-');
  });

  it('the screen reads the preset from the defaults in force', () => {
    expect(presetOfDefaults(controlDefaults('lsemi', 'web'))).toBe('lsemi');
    expect(presetOfDefaults(controlDefaults('jkl', 'web'))).toBe('jkl');
    expect(v2Screen('{"v":1,"preset":"jkl"}').model().remap?.preset).toBe('jkl');
    expect(v2Screen().model().remap?.preset).toBe('lsemi');
  });

  it('with no own Floss, Surge or Scan keys, choosing J K L switches at once and says so', () => {
    const s = v2Screen();
    s.screen.choosePreset('jkl');
    expect(s.model().remap?.panel).toBeNull();
    expect(parseControlModel(s.state.raw, 'v2').preset).toBe('jkl');
    expect(s.table().kbm.floss[0]).toBe('k:13');
    expect(s.table().kbm.surge[0]).toBe('k:14');
    expect(s.table().kbm.scan[0]).toBe('k:15');
    expect(s.model().announcement).toBe('Floss, Surge and Scan are now J, K and L.');
    s.screen.choosePreset('lsemi');
    expect(s.model().announcement).toBe("Floss, Surge and Scan are now L, ; and '.");
    expect(s.table().kbm.floss[0]).toBe('k:15');
  });

  it('choosing the preset already in force changes nothing', () => {
    const s = v2Screen();
    s.screen.choosePreset('lsemi');
    expect(s.state.applied).toEqual([]);
    expect(s.model().announcement).toBe('');
  });

  it('with own Floss keys it asks first: Switch and Cancel; Cancel changes nothing', () => {
    const s = v2Screen('{"v":1,"kbm":{"floss":["k:10"]}}');
    s.screen.choosePreset('jkl');
    expect(s.model().remap?.panel).toEqual({ kind: 'preset', preset: 'jkl' });
    expect(s.state.applied).toEqual([]);
    const html = s.html();
    expect(html).toContain('This replaces your own Floss, Surge and Scan keys. Switch?');
    expect(html).toMatch(/<button type="button" id="btn-controls-preset-switch" class="btn btn-sm btn-primary">Switch<\/button>/);
    expect(html).toContain('id="btn-controls-panel-cancel"');
    // The question shows under the preset row, not at the top of the section.
    expect(html.indexOf('This replaces your own')).toBeGreaterThan(html.indexOf('controls-preset-label'));
    s.screen.cancelPanel();
    expect(s.model().remap?.panel).toBeNull();
    expect(s.state.applied).toEqual([]);
    expect(parseControlModel(s.state.raw, 'v2').preset).toBe('lsemi');
  });

  it('Switch clears the own Floss, Surge and Scan keys (§5.5), keeps every other override, and says the new keys', () => {
    const s = v2Screen('{"v":1,"kbm":{"floss":["k:10"],"scan":["k:11"],"pause":["k:41","k:19","k:18"]},"pad":{"floss":["p:1"]}}');
    s.screen.choosePreset('jkl');
    expect(s.model().remap?.panel?.kind).toBe('preset');
    s.screen.confirmPreset();
    const stored = JSON.parse(s.state.raw ?? '{}');
    expect(stored.preset).toBe('jkl');
    expect(stored.kbm).toEqual({ pause: ['k:41', 'k:19', 'k:18'] });
    expect(stored.pad).toEqual({ floss: ['p:1'] });
    expect(s.table().kbm.floss[0]).toBe('k:13');
    expect(s.model().remap?.panel).toBeNull();
    expect(s.model().announcement).toBe('Floss, Surge and Scan are now J, K and L.');
  });

  it('the overlay wires the radios, Switch and the arrow keys to the preset', () => {
    const overlay = read('src/ui/ControlsOverlay.ts');
    expect(overlay).toContain("id === 'btn-controls-preset-switch'");
    expect(overlay).toContain("group === 'preset'");
    expect(overlay).toContain("CONTROLS_DEFAULTS_VERSION === 'v2'");
  });
});

// ---------------------------------------------------------------- Space and Enter

describe('the remap warnings for Space (on a Mac) and Enter (§6)', () => {
  it('which warnings show: Shift and Enter everywhere, Space only on a Mac', () => {
    expect(remapWarningShown('shift', false)).toBe(true);
    expect(remapWarningShown('enter', false)).toBe(true);
    expect(remapWarningShown('enter', true)).toBe(true);
    expect(remapWarningShown('space', true)).toBe(true);
    expect(remapWarningShown('space', false)).toBe(false);
    expect(remapWarningShown(undefined, true)).toBe(false);
  });

  // Scrub on G leaves Space free, so adding it to Surge is a plain add with the Space warning.
  const spaceFree = '{"v":1,"kbm":{"scrub":["k:10"]}}';

  it('on a Mac, Space shows the Full Keyboard Access warning with "Use Space" and Cancel; Use places it', () => {
    const s = v2Screen(spaceFree, { onMac: true });
    s.screen.startEdit('kbm', 'surge', 'add');
    s.key('Space', { key: ' ' });
    expect(s.model().remap?.panel).toMatchObject({ kind: 'warning', token: 'k:44', warning: 'space' });
    const html = s.html();
    expect(warningWords(html)).toBe('<p>With Full Keyboard Access on, a Mac uses Space to press the selected item, so Space may not reach the game.</p>');
    expect(html).toContain('>Use Space</button>');
    expect(html).toContain('id="btn-controls-panel-cancel"');
    expect(s.state.applied).toEqual([]);
    s.screen.confirmWarning();
    expect(s.table().kbm.surge).toContain('k:44');
    expect(s.model().announcement).toBe('Surge is now Space.');
  });

  it('not on a Mac, Space is placed with no warning', () => {
    const s = v2Screen(spaceFree, { onMac: false });
    s.screen.startEdit('kbm', 'surge', 'add');
    s.key('Space', { key: ' ' });
    expect(s.model().remap?.panel).toBeNull();
    expect(s.table().kbm.surge).toContain('k:44');
  });

  it('Enter shows its warning everywhere; Cancel changes nothing', () => {
    for (const onMac of [false, true]) {
      const s = v2Screen(null, { onMac });
      s.screen.startEdit('kbm', 'surge', 'add');
      s.key('Enter', { key: 'Enter' });
      expect(s.model().remap?.panel).toMatchObject({ kind: 'warning', token: 'k:40', warning: 'enter' });
      const html = s.html();
      expect(warningWords(html)).toBe('<p>Enter also presses the button that has focus.</p>');
      expect(html).toContain('>Use Enter</button>');
      s.screen.cancelPanel();
      expect(s.state.applied).toEqual([]);
    }
  });

  it('a Space conflict on a Mac: Replace, then the warning, then it is placed', () => {
    const s = v2Screen('{"v":1,"kbm":{"scrub":["k:44","k:10"]}}', { onMac: true });
    s.screen.startEdit('kbm', 'surge', 'add');
    s.key('Space', { key: ' ' });
    expect(s.model().remap?.panel).toMatchObject({ kind: 'conflict', other: 'scrub', warning: 'space' });
    s.screen.resolveConflict('replace');
    expect(s.model().remap?.panel).toMatchObject({ kind: 'warning', warning: 'space', resolve: 'replace' });
    s.screen.confirmWarning();
    expect(s.table().kbm.surge).toContain('k:44');
    expect(s.table().kbm.scrub).toEqual(['k:10']);
  });

  it('the Shift warning keeps its own words', () => {
    const s = v2Screen(null, { onMac: true });
    s.screen.startEdit('kbm', 'scrub', 'add');
    s.key('ShiftLeft', { key: 'Shift', shiftKey: true });
    const html = s.html();
    expect(html).toContain('Use Left Shift');
    expect(warningWords(html)).toContain('Sticky Keys');
    expect(warningWords(html)).not.toContain('Full Keyboard Access on, a Mac uses Space');
    expect(warningWords(html)).not.toContain('Enter also presses');
  });
});

// ---------------------------------------------------------------- the pending module

describe('lane P strings have their callers (§7)', () => {
  const ids = [
    'controls.fixed.rightStickMove', 'controls.fixed.leftStickAim', 'tutorial.moveStickRight', 'controls.preset.row',
    'controls.preset.help', 'controls.preset.confirm', 'controls.preset.switch', 'controls.preset.done',
    'controls.warn.space', 'controls.warn.enter',
  ];

  it('none of them is pending any more', () => {
    for (const id of ids) expect(CONTROLS_COPY_PENDING[id], id).toBeUndefined();
  });

  it('their English is written at the web callers', () => {
    const screen = read('src/ui/controlsScreen.ts');
    for (const english of [
      'Right stick: move', 'Left stick: aim', 'Right-hand keys', 'Floss, Surge and Scan, left to right.',
      'This replaces your own Floss, Surge and Scan keys. Switch?', '>Switch</button>', 'Floss, Surge and Scan are now {0}, {1} and {2}.',
      'With Full Keyboard Access on, a Mac uses Space to press the selected item, so Space may not reach the game.',
      'Enter also presses the button that has focus.',
    ]) {
      expect(screen.includes(english) || read('src/ui/ControlsOverlay.ts').includes(english), english).toBe(true);
    }
    expect(read('src/ui/controlLabels.ts')).toContain("'R-Stick'");
  });
});
