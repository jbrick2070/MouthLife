import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TUTORIAL_PAGES, tutorialButtonCaps, tutorialControlsFor, tutorialPageIndex } from '../src/config/tutorial';
// DESIGN-212 G1: the buttons card's keycaps follow the scrub mode; these pins mean Hold.
const TUTORIAL_BUTTON_CAPS = Object.fromEntries(
  (['move', 'floss', 'surge', 'scan', 'pause'] as const).map((a) => [a, tutorialButtonCaps(a, 'hold')]),
) as Record<'move' | 'floss' | 'surge' | 'scan' | 'pause', readonly ('move' | 'scrub' | 'floss' | 'surge' | 'scan' | 'pause')[]>;
import { controlDefaults, effectiveTable, parseControlModel } from '../src/engine/controls/controlBindings';
import { labelsFromLayoutMap, WebKeyLabels, webKeyLabels } from '../src/engine/controls/webKeyLabels';
import { InputManager } from '../src/engine/InputManager';
import { CatalogMatcher } from '../src/i18n/uiTranslator';
import {
  acidPoolHint,
  reefBurstAction,
  bindingList,
  deskFlossText,
  deskScanText,
  deskSurgeText,
  firstDiveHint,
  hudFullscreenHint,
  hudMoveHint,
  KEY_NAME_STRINGS,
  legendContext,
  muteButtonLabel,
  objectiveKeys,
  PAD_NAME_STRINGS,
  pauseButtonLabel,
  surgeFullHint,
  surgeReadyCallout,
  tutorialKeycaps,
  webPadFamily,
  zipReadyText,
} from '../src/ui/controlLabels';
import { compactToastText, computeObjectiveBreadcrumb, type ObjectiveInput } from '../src/ui/hudHelpers';
import { buildTutorialRowsHtml } from '../src/ui/TutorialOverlay';
import { MOUSE_LABELS, SPECIAL_KEY_LABELS, SPOKEN_KEY_NAMES } from '../src/engine/controls/controlLegend';
import { PAD_GLYPH_TABLE } from '../src/engine/controls/padGlyphs';

// Slice 2.3c: the web's labels and legends read the live table (legacy defaults until 2.12), the
// keyboard layout (getLayoutMap, else labels learned from key presses, F17) and the controller's
// family (K10). With the legacy table, US labels and an Xbox pad every legend reads as it did
// before, so the old translations still apply; with another layout, remapped keys or another pad the
// labels follow (A9-A11, A20, A36 glyph cases, W2-W4).

afterEach(() => {
  vi.unstubAllGlobals();
  webKeyLabels.reset();
});

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
const legacy = effectiveTable(parseControlModel(null), 'web', 'legacy');
const table = (stored: object) => effectiveTable(parseControlModel(JSON.stringify({ v: 1, scrubMode: 'hold', ...stored })), 'web', 'legacy');
// DESIGN-212 F4: the defaults in force are v2 now, so the legacy legends name their own defaults (the right-click fallback rule).
const us = (over: Partial<Parameters<typeof legendContext>[0]> = {}) =>
  legendContext({ table: legacy, scheme: 'wasd', family: 'xbox', defaults: controlDefaults('legacy', 'web'), ...over });
/** AZERTY: the keys at W, A, Q, M and ' print Z, Q, A, , and ù. */
const AZERTY = { 'k:26': 'Z', 'k:4': 'Q', 'k:20': 'A', 'k:51': 'M', 'k:52': 'Ù', 'k:16': ',' };
const de = new CatalogMatcher(JSON.parse(read('src/i18n/locales/de.json')));
const tDe = (s: string) => de.translate(s);

describe('the layout label provider (F17, §2.9)', () => {
  it('getLayoutMap gives every printable key its label, upper-cased by the learning rule', () => {
    const map = new Map([
      ['KeyQ', 'a'],
      ['Quote', 'ù'],
      ['Semicolon', 'm'],
      ['Minus', 'ß'],
      ['Space', ' '],
      ['NotAKey', 'x'],
    ]);
    expect(labelsFromLayoutMap(map)).toEqual({ 'k:20': 'A', 'k:52': 'Ù', 'k:51': 'M', 'k:45': 'ß' });
  });

  it('learns from key presses only with Shift, Alt and AltGraph up, and never a dead key', () => {
    const p = new WebKeyLabels();
    const ev = (code: string, key: string, mods: string[] = []) => ({
      code,
      key,
      shiftKey: mods.includes('Shift'),
      altKey: mods.includes('Alt'),
      getModifierState: (m: string) => mods.includes(m),
    });
    expect(p.learn(ev('Quote', 'ù'))).toBe(true);
    expect(p.learn(ev('Semicolon', ':', ['Shift']))).toBe(false);
    expect(p.learn(ev('BracketLeft', 'Dead'))).toBe(false);
    expect(p.learn(ev('Digit2', '@', ['AltGraph']))).toBe(false);
    expect(p.learn(ev('KeyQ', 'a'))).toBe(true);
    expect(p.learn(ev('KeyQ', 'a'))).toBe(false); // nothing new
    expect(p.labels()).toEqual({ 'k:52': 'Ù', 'k:20': 'A' });
  });

  it('getLayoutMap wins over learned labels, is asked again on refresh, and tells listeners', async () => {
    const p = new WebKeyLabels();
    p.learn({ code: 'KeyQ', key: 'q' });
    let calls = 0;
    const changed = vi.fn();
    p.onChange(changed);
    const nav = { keyboard: { getLayoutMap: async () => (calls++, new Map([['KeyQ', 'a'], ['KeyW', 'z']])) } };
    expect(await p.refresh(nav)).toBe(true);
    expect(p.labels()).toMatchObject({ 'k:20': 'A', 'k:26': 'Z' });
    expect(changed).toHaveBeenCalledTimes(1);
    expect(await p.refresh(nav)).toBe(false); // the same layout: no change
    expect(calls).toBe(2);
    const v = p.version();
    expect(await p.refresh({})).toBe(false); // Safari and Firefox: no keyboard API, learned labels stay
    expect(await p.refresh({ keyboard: { getLayoutMap: () => Promise.reject(new Error('denied')) } })).toBe(false);
    expect(p.version()).toBe(v);
  });
});

describe('legacy legends read as before (US labels, Xbox pad)', () => {
  it('the hotkey bar, buttons, callouts and hints', () => {
    const c = us();
    expect(hudMoveHint(c, 'hold')).toBe('WASD + Click/Space: Scrub');
    expect(hudFullscreenHint(c)).toBe('[F] Full Screen');
    expect(deskFlossText(c)).toBe('🧵 Floss & Zip [Right-Click / E]');
    expect(deskSurgeText(c, 40)).toBe('🌊 Fluoride Surge (40%) [Q]');
    expect(deskSurgeText(c, 'ready')).toBe('🌊 FLUORIDE SURGE READY! [Q]');
    expect(deskScanText(c, 0)).toBe('🔍 Dye Bio-Scan [R]');
    expect(deskScanText(c, 7)).toBe('🔍 Dye Bio-Scan (7s) [R]');
    expect(surgeReadyCallout(c)).toBe('🌊 Surge Ready! [Q]');
    expect(reefBurstAction(c, true)).toBe('Touch a spring or use Surge.');
    expect(reefBurstAction(c, false)).toBe('Touch a spring or use Surge [Q].');
    expect(reefBurstAction(us({ labels: AZERTY }), false)).toBe('Touch a spring or use Surge [A].');
    expect(acidPoolHint(c, true)).toBe('Acid! Touch a spring or use Surge [Q].');
    expect(acidPoolHint(c)).toBe('🌺 Acid pool! Touch a Miswak Spring or fire Surge [Q] to add fluoride.');
    expect(firstDiveHint(c)).toBe('🕹️ Drag on the tooth (or WASD + Space) to scrub • E / 🧵 Floss cleans the narrow gaps!');
    expect(surgeFullHint(c)).toBe('🌊 Surge is full! Press Q or tap Surge to blast a fluoride wave.');
    expect(muteButtonLabel(c)).toBe('Toggle Sound (M)');
    expect(pauseButtonLabel(c)).toBe('Pause Game (Esc or P)');
  });

  it('the controller hint names the family’s buttons: Menu, not a literal Start', () => {
    expect(hudMoveHint(us({ scheme: 'pad' }), 'hold')).toBe('🎮 Stick + A: Scrub • X Floss • Y Surge • B Scan • Menu Pause');
  });

  it('the templates’ translations give the old German lines for the legacy text', () => {
    // 2.3c retired the literal lines; their translations became the templates', so nothing reads differently.
    const c = us({ t: tDe });
    expect(deskSurgeText(c, 40)).toBe('🌊 Fluorid-Schub (40%) [Q]');
    expect(muteButtonLabel(c)).toBe('Ton umschalten (M)');
    expect(pauseButtonLabel(c)).toBe('Spiel pausieren (Esc oder P)');
    expect(hudMoveHint(c, 'hold')).toBe('WASD + Klick/Leertaste: Schrubben');
    expect(hudMoveHint({ ...c, scheme: 'pad' }, 'hold')).toBe('🎮 Stick + A: Schrubben • X Zahnseide • Y Schub • B Scan • Menü Pause');
  });
});

describe('A10, W2, W3: labels follow the layout', () => {
  it('AZERTY: ZQSD, Surge on the key printed A, Mute on the key printed ","', () => {
    const c = us({ labels: AZERTY });
    expect(hudMoveHint(c, 'hold')).toBe('ZQSD + Click/Space: Scrub');
    expect(deskSurgeText(c, 40)).toBe('🌊 Fluoride Surge (40%) [A]');
    expect(muteButtonLabel(c)).toBe('Toggle Sound (,)');
    expect(firstDiveHint(c)).toBe('🕹️ Drag on the tooth (or ZQSD + Space) to scrub • E / 🧵 Floss cleans the narrow gaps!');
  });

  it('the arrows scheme shows the arrow keys', () => {
    expect(hudMoveHint(us({ scheme: 'arrows' }), 'hold')).toBe('↑←↓→ + Click/Space: Scrub');
  });

  it('a template is translated whole, then filled, and key names are translated (A38)', () => {
    const c = us({ labels: AZERTY, t: tDe });
    const move = hudMoveHint(c, 'hold');
    expect(move).toContain('ZQSD');
    expect(move).toContain(tDe('Space'));
    expect(move).not.toContain('Space');
    expect(deskSurgeText(c, 40)).toBe(tDe('🌊 Fluoride Surge ({0}%) [{1}]').replace('{0}', '40').replace('{1}', 'A'));
    expect(pauseButtonLabel(c)).toBe(tDe('Pause Game ({0})').replace('{0}', tDe('{0} or {1}').replace('{0}', 'Esc').replace('{1}', 'P')));
  });

  it('auto-scrub: the move hint says moving scrubs', () => {
    expect(hudMoveHint(us(), 'auto')).toBe('WASD: Scrubs while you move');
    expect(hudMoveHint(us({ scheme: 'pad' }), 'auto')).toBe('🎮 Stick: Scrubs while you move • X Floss • Y Surge • B Scan • Menu Pause');
  });
});

describe('A36 HUD labels: remapped and unbound keys', () => {
  it('Pause on P only reads "Pause Game (P)"; with nothing bound the key part is dropped', () => {
    expect(pauseButtonLabel(us({ table: table({ kbm: { pause: ['k:19'] } }) }))).toBe('Pause Game (P)');
    // The table never leaves Mute or Full screen empty (they have defaults); a hand-made one checks the wording.
    const none = { ...legacy, kbm: { ...legacy.kbm, mute: [], fullscreen: [], pause: [] } };
    expect(muteButtonLabel(us({ table: none }))).toBe('Toggle Sound');
    expect(pauseButtonLabel(us({ table: none }))).toBe('Pause Game');
    expect(hudFullscreenHint(us({ table: none }))).toBeNull();
  });

  it('three keys join with the list form; Left Shift is a name, not a letter', () => {
    const t3 = table({ kbm: { pause: ['k:41', 'k:19', 'k:14'] } });
    expect(bindingList('pause', us({ table: t3 }))).toBe('Esc or P or K');
    expect(bindingList('scrub', us({ table: table({ kbm: { scrub: ['k:44', 'k:225'] } }) }))).toBe('Space or Left Shift');
  });

  it('a right-click bound away from Floss leaves the Floss button without it', () => {
    const t = table({ kbm: { scan: ['k:21', 'm:2'] } });
    expect(deskFlossText(us({ table: t }))).toBe('🧵 Floss & Zip [E]');
  });

  it('the Zip prompt names the scheme’s Floss: a key, the right button after a click, or the controller button', () => {
    expect(zipReadyText(us())).toBe('🧵 E to Zip!');
    expect(zipReadyText(us({ scheme: 'wasdMouse' }))).toBe('🧵 Right-click to Zip!');
    expect(zipReadyText(us({ scheme: 'pad' }))).toBe('🧵 X to Zip!');
  });
});

describe('A36 glyph cases and W4 families (K10)', () => {
  it('PlayStation: shapes and Options', () => {
    const c = us({ scheme: 'pad', family: 'playstation' });
    expect(hudMoveHint(c, 'hold')).toBe('🎮 Stick + ✕: Scrub • □ Floss • △ Surge • ○ Scan • Options Pause');
    expect(deskSurgeText(c, 'ready')).toBe('🌊 FLUORIDE SURGE READY! [△]');
    expect(zipReadyText(c)).toBe('🧵 □ to Zip!');
  });

  it('Nintendo keeps the bindings by position: the bottom button is labelled B', () => {
    expect(hudMoveHint(us({ scheme: 'pad', family: 'nintendo' }), 'hold')).toBe('🎮 Stick + B: Scrub • Y Floss • X Surge • A Scan • + Pause');
  });

  it('generic pads name positions, never a letter', () => {
    const line = hudMoveHint(us({ scheme: 'pad', family: 'generic' }), 'hold');
    expect(line).toBe('🎮 Stick + bottom face button: Scrub • left face button Floss • top face button Surge • right face button Scan • right menu button Pause');
  });
});

describe('A11: the goal line and toasts', () => {
  const dome: ObjectiveInput = {
    mode: 'ARCADE',
    worldCleanRatio: 0.2,
    districtClean: [0.2],
    sealed: [false],
    sitesLeftOpen: 0,
    domesRemaining: true,
    surgeReady: false,
  };

  it('labels go into the goal line; true keeps the old keys and false the lines without keys', () => {
    expect(computeObjectiveBreadcrumb(dome, { floss: 'L', surge: ';' })).toBe('🛡️ Crack the dome: Floss [L] or Surge [;]!');
    expect(computeObjectiveBreadcrumb(dome, true)).toBe('🛡️ Crack the dome: Floss [E] or Surge [Q]!');
    expect(computeObjectiveBreadcrumb(dome, false)).toBe('🛡️ Crack the dome: Floss or Surge!');
    const sealing = { ...dome, domesRemaining: false, districtClean: [0.85, 0.86], sealed: [false, false], surgeReady: true };
    expect(computeObjectiveBreadcrumb(sealing, { floss: 'L', surge: 'Ù' })).toBe('Almost clean! Fire Fluoride Surge [Ù] to seal!');
    expect(computeObjectiveBreadcrumb({ ...sealing, districtClean: [0.86], sealed: [false] }, { floss: 'L', surge: 'Ù' })).toBe('Fire Fluoride Surge [Ù] to seal final district!');
    expect(computeObjectiveBreadcrumb({ ...dome, domesRemaining: false, districtClean: [0.2], surgeReady: true }, { floss: 'L', surge: 'LB' })).toBe('Scrub enamel → fire Surge [LB] to seal!');
    expect(computeObjectiveBreadcrumb({ ...dome, domesRemaining: false }, { floss: 'L', surge: 'Y' })).toBe('Scrub enamel → bring back colonies → Surge [Y]!');
  });

  it('objectiveKeys gives the scheme’s labels', () => {
    expect(objectiveKeys(us())).toEqual({ floss: 'E', surge: 'Q' });
    expect(objectiveKeys(us({ scheme: 'pad', family: 'playstation' }))).toEqual({ floss: '□', surge: '△' });
    expect(objectiveKeys(us({ labels: AZERTY }))).toEqual({ floss: 'E', surge: 'A' });
  });

  it('the compact toast strips labels of up to twelve characters', () => {
    expect(compactToastText('Fire Surge [Esc] now', true)).toBe('Fire Surge now');
    expect(compactToastText('🌊 Surge Ready! [LB]', true)).toBe('🌊 Surge Ready!');
    expect(compactToastText('🌊 Surge Ready! [Right-click]', true)).toBe('🌊 Surge Ready!');
    expect(compactToastText('🌊 Surge Ready! [abcdefghijklm]', true)).toBe('🌊 Surge Ready! [abcdefghijklm]');
  });
});

describe('tutorial keycaps and pad rows come from the live table (§2.9 item 8)', () => {
  it('the buttons card names actions, not keys', () => {
    expect(TUTORIAL_BUTTON_CAPS).toEqual({ move: ['move', 'scrub'], floss: ['floss'], surge: ['surge'], scan: ['scan'], pause: ['pause'] });
  });

  it('keys: legacy labels, the layout’s letters, and Pause by the legend rule (right hand first: P)', () => {
    const c = us();
    expect(tutorialKeycaps(TUTORIAL_BUTTON_CAPS.move, 'keys', c, false)).toEqual(['W', 'A', 'S', 'D', 'Space']);
    expect(tutorialKeycaps(TUTORIAL_BUTTON_CAPS.floss, 'keys', c, false)).toEqual(['E']);
    expect(tutorialKeycaps(TUTORIAL_BUTTON_CAPS.pause, 'keys', c, false)).toEqual(['P']);
    expect(tutorialKeycaps(TUTORIAL_BUTTON_CAPS.move, 'keys', us({ labels: AZERTY }), false)).toEqual(['Z', 'Q', 'S', 'D', 'Space']);
  });

  it('pad: the family’s labels', () => {
    expect(tutorialKeycaps(TUTORIAL_BUTTON_CAPS.move, 'pad', us(), false)).toEqual(['L-Stick', 'A']);
    expect(tutorialKeycaps(TUTORIAL_BUTTON_CAPS.scan, 'pad', us(), false)).toEqual(['B']);
    expect(tutorialKeycaps(TUTORIAL_BUTTON_CAPS.pause, 'pad', us(), false)).toEqual(['Menu']);
    expect(tutorialKeycaps(TUTORIAL_BUTTON_CAPS.floss, 'pad', us({ family: 'playstation' }), false)).toEqual(['□']);
  });

  it('the tool cards and the buttons card draw the same keycaps', () => {
    const page = (id: (typeof TUTORIAL_PAGES)[number]['id']) => TUTORIAL_PAGES[tutorialPageIndex(id)];
    const caps = (id: (typeof TUTORIAL_PAGES)[number]['id'], scheme: 'keys' | 'pad') =>
      tutorialControlsFor(page(id), scheme, 'hold').flatMap((h) => tutorialKeycaps(h.caps ?? [], scheme, us({ family: 'playstation' }), false));
    expect(caps('dive', 'keys')).toEqual(['W', 'A', 'S', 'D', 'Space']);
    expect(caps('floss', 'pad')).toEqual(['□']);
    expect(caps('surge', 'pad')).toEqual(['△']);
    expect(caps('scan', 'pad')).toEqual(['○']);
    const pad = buildTutorialRowsHtml(page('buttons'), 'pad', 'hold', false, us({ family: 'playstation' }));
    expect(pad).toContain('>L-Stick</kbd>');
    expect(pad).toContain('>✕</kbd>');
    expect(pad).toContain('>Options</kbd>');
  });

  it('no controller button is a literal in the tutorial data (A31)', () => {
    const src = read('src/config/tutorial.ts');
    expect(src).not.toContain('TUTORIAL_BUTTON_KEYS');
    expect(src).not.toMatch(/keys: \[(?:'|\{ keys)/);
  });
});

describe('A31: key and button names are translated', () => {
  it('every special key, mouse button and spoken name is in the list', () => {
    const arrows = new Set(['↑', '↓', '←', '→']);
    const names = [...Object.values(SPECIAL_KEY_LABELS), ...Object.values(MOUSE_LABELS), ...Object.values(SPOKEN_KEY_NAMES)].filter((n) => !arrows.has(n));
    for (const n of names) expect(KEY_NAME_STRINGS, n).toContain(n);
  });

  it('every glyph label and spoken name with words in it is in the list', () => {
    for (const rows of Object.values(PAD_GLYPH_TABLE)) {
      for (const g of rows) {
        for (const s of [g.label, g.spoken]) if (/[A-Za-z]{2,}/.test(s) && !/^[LR][123]$|^Z[LR]$|^[LR][BTS]$/.test(s)) expect(PAD_NAME_STRINGS, s).toContain(s);
      }
    }
  });
});

describe('InputManager feeds the legends', () => {
  function stage() {
    const data = new Map<string, string>();
    const listeners = new Map<string, Array<(e: Record<string, unknown>) => void>>();
    const on = (type: string, fn: (e: Record<string, unknown>) => void) => listeners.set(type, [...(listeners.get(type) ?? []), fn]);
    vi.stubGlobal('window', {
      addEventListener: on,
      localStorage: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) },
      innerWidth: 1280,
      innerHeight: 800,
    });
    vi.stubGlobal('document', { hasFocus: () => true, visibilityState: 'visible', addEventListener: () => {}, querySelectorAll: () => [] });
    vi.stubGlobal('Element', class {});
    const layout = { calls: 0 };
    vi.stubGlobal('navigator', { getGamepads: () => [], keyboard: { getLayoutMap: async () => (layout.calls++, new Map([['KeyQ', 'a']])) } });
    const canvasListeners = new Map<string, (e: Record<string, unknown>) => void>();
    const input = new InputManager({
      addEventListener: (type: string, fn: (e: Record<string, unknown>) => void) => canvasListeners.set(type, fn),
      setPointerCapture: () => {},
      releasePointerCapture: () => {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 800 }),
    } as unknown as HTMLCanvasElement);
    input.setHooks({ onUserGesture: () => {}, onOrbitDrag: () => {}, getMode: () => 'ARCADE' });
    const fire = (type: string, e: Record<string, unknown>) => {
      for (const fn of listeners.get(type) ?? []) fn(e);
    };
    return {
      input,
      layout,
      data,
      keyDown: (code: string, key = code, extra: Record<string, unknown> = {}) =>
        fire('keydown', { code, key, repeat: false, target: null, preventDefault: () => {}, getModifierState: () => false, ...extra }),
      keyUp: (code: string) => fire('keyup', { code, key: code, target: null, preventDefault: () => {} }),
      focus: () => fire('focus', {}),
      camera: new THREE.PerspectiveCamera(),
    };
  }

  it('asks for the layout at start and again on focus; learns from key presses', async () => {
    const s = stage();
    await Promise.resolve();
    expect(s.layout.calls).toBe(1);
    s.focus();
    expect(s.layout.calls).toBe(2);
    s.keyDown('Quote', 'ù');
    expect(webKeyLabels.labels()['k:52']).toBe('Ù');
    s.keyDown('Semicolon', ':', { shiftKey: true });
    expect(webKeyLabels.labels()['k:51']).toBeUndefined();
  });

  it('the legend scheme: arrows after an arrow move, WASD after a letter move', () => {
    const s = stage();
    expect(s.input.legendInputs(0)).toMatchObject({ lastGameplayFromPad: false, lastMoveWasArrow: false, lastPointerMs: null });
    s.keyDown('ArrowUp');
    s.keyUp('ArrowUp');
    expect(s.input.legendInputs(0).lastMoveWasArrow).toBe(true);
    s.keyDown('KeyW');
    expect(s.input.legendInputs(0).lastMoveWasArrow).toBe(false);
    s.keyDown('KeyE'); // not a move: the last move stays
    expect(s.input.legendInputs(0).lastMoveWasArrow).toBe(false);
  });
});

describe('webPadFamily reads the stored glyph choice without re-parsing it each tick (N6)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('parses the stored value once while it is unchanged, and again when it changes', () => {
    let raw: string | null = '{"v":1,"padGlyphs":"playstation"}';
    const storage = { getItem: vi.fn(() => raw) };
    const parse = vi.spyOn(JSON, 'parse');
    expect(webPadFamily(null, storage)).toBe('playstation');
    const first = parse.mock.calls.length;
    for (let i = 0; i < 20; i++) expect(webPadFamily(null, storage)).toBe('playstation');
    expect(parse.mock.calls.length).toBe(first);
    raw = '{"v":1,"padGlyphs":"nintendo"}';
    expect(webPadFamily(null, storage)).toBe('nintendo');
    expect(parse.mock.calls.length).toBe(first + 1);
    raw = null;
    expect(webPadFamily({ id: 'Xbox Wireless Controller', mapping: 'standard' }, storage)).toBe('xbox');
  });
});

describe('source: the HUD, the guide and the tutorial use the providers', () => {
  const hud = read('src/ui/TelemetryHudOverlay.ts');

  it('no literal key or button in the HUD’s legends', () => {
    for (const lit of ['[Q]', '[R]', 'Toggle Sound (M)', 'Pause Game (Esc or P)', 'Stick + A', '[Right-Click / E]', 'WASD + Click/Space', "'[F] Full Screen'", 'Press E / Right-Click']) {
      expect(hud, lit).not.toContain(lit);
    }
    expect(hud).toContain('webPadFamily(this.input.getGamepadInfo?.() ?? null)');
    expect(hud).toContain('legendScheme(this.input.legendInputs?.(now)');
    expect(hud).toContain('computeObjectiveBreadcrumb(objectiveInput, keys ? objectiveKeys(legend) : false)');
  });

  it('the other screens’ mute buttons read the table', () => {
    for (const f of ['src/ui/MissionReportOverlay.ts', 'src/ui/BrushAlongOverlay.ts', 'src/ui/CosmicIntroOverlay.ts', 'src/ui/CompanionHubOverlay.ts']) {
      expect(read(f), f).not.toContain('Toggle Sound (M)');
      expect(read(f), f).toContain('muteButtonLabel(');
    }
  });

  it('the Controls screen shows layout-aware labels and redraws when they change', () => {
    expect(read('src/ui/controlsScreen.ts')).toContain('tokenLabel(');
    const overlay = read('src/ui/ControlsOverlay.ts');
    expect(overlay).toContain('webKeyLabels.onChange(');
    expect(overlay).toContain('labels: webKeyLabels.labels()');
  });

  it('the tutorial draws its keycaps from the live table', () => {
    expect(read('src/ui/TutorialOverlay.ts')).toContain('tutorialKeycaps(');
  });
});
