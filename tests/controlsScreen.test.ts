import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera } from 'three';
import { effectiveTable, parseControlModel, type ScrubMode } from '../src/engine/controls/controlBindings';
import type { GuideEnv } from '../src/engine/controls/controlsGuide';
import { GAMEPAD_IDLE, type GamepadLike, type GamepadSnapshot } from '../src/engine/GamepadInput';
import { InputManager } from '../src/engine/InputManager';
import {
  connectionToast,
  CONTROLS_FOOTER_KEYS,
  controlsFooterText,
  type ControlsScreenModel,
  controlsScreenHtml,
  moveFocusIndex,
  padDisplayName,
  webPadHost,
} from '../src/ui/controlsScreen';
import { ControlsOverlay, webControlTable } from '../src/ui/ControlsOverlay';

// Slice 2.2g-b: the web Controls screen (A36, A37 web). jsdom is not part of this repository, so the
// screen's markup is a pure function checked here as text, its controller and option logic is
// driven through the class without a page, and the wiring is checked in the source. A36's layout
// cases (200% zoom, 320 px, de) belong to the browser harness and W10.

const ROOT = join(__dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const table = effectiveTable(parseControlModel(null), 'web', 'legacy');

const env = (o: Partial<GuideEnv> = {}): GuideEnv => ({
  platform: 'web', coarse: false, fine: true, maxTouchPoints: 0, keyboardSeen: false, padName: null,
  lastGameplayInput: null, iosKeyboard: false, iosController: false, ...o,
});
const touchEnv = (o: Partial<GuideEnv> = {}) => env({ coarse: true, fine: false, maxTouchPoints: 5, ...o });
const model = (o: Partial<ControlsScreenModel> = {}): ControlsScreenModel => ({
  env: env(), input: 'kbm', scrubMode: 'hold', leftShift: false, shiftWarnOpen: false, onMac: false,
  steer: false, family: 'xbox', table, footer: 'keys', ...o,
});

const count = (html: string, re: RegExp) => (html.match(new RegExp(re, 'g')) ?? []).length;
/** The list item of a row, by its action name. */
function row(html: string, name: string): string {
  const m = new RegExp(`<li class="controls-row"[^>]*>\\s*<span class="controls-row-name">${name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}</span>[\\s\\S]*?</li>`).exec(html);
  if (!m) throw new Error(`no row ${name}`);
  return m[0];
}
const chips = (html: string) => Array.from(html.matchAll(/<kbd[^>]*>([^<]*)<\/kbd>/g), (m) => m[1]);

describe('Controls screen markup (A36 roles, K1b layout)', () => {
  it('is a modal dialog titled Controls with Done, and every id is unique', () => {
    const html = controlsScreenHtml(model());
    expect(html).toMatch(/role="dialog" aria-modal="true" aria-labelledby="controls-title"/);
    expect(html).toMatch(/<h2 id="controls-title"[^>]*>Controls<\/h2>/);
    expect(html).toMatch(/<button type="button" id="btn-controls-done"[^>]*>Done<\/button>/);
    expect(html).toContain('How to play with each way you can control MouthLife, and the options for each.');
    const ids = Array.from(html.matchAll(/\bid="([^"]+)"/g), (m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('a tablist shows every input the device supports and selects one', () => {
    const desk = controlsScreenHtml(model());
    expect(desk).toMatch(/role="tablist"/);
    expect(Array.from(desk.matchAll(/role="tab"[^>]*>([^<]+)</g), (m) => m[1])).toEqual(['Keyboard &amp; Mouse', 'Controller']);
    const phone = controlsScreenHtml(model({ env: touchEnv(), input: 'touch' }));
    expect(Array.from(phone.matchAll(/role="tab"[^>]*>([^<]+)</g), (m) => m[1])).toEqual(['Touch', 'Keyboard &amp; Mouse', 'Controller']);
    expect(count(phone, /aria-selected="true"/)).toBe(1);
    expect(phone).toMatch(/id="controls-tab-touch"[^>]*aria-selected="true"[^>]*tabindex="0"/);
    expect(count(phone, /role="tab"[^>]*tabindex="-1"/)).toBe(2);
    expect(phone).toMatch(/role="tabpanel" id="controls-panel" aria-labelledby="controls-tab-touch"/);
  });

  it('status lines: no keyboard on a touch device, no controller, the controller by name', () => {
    expect(controlsScreenHtml(model({ env: touchEnv(), input: 'kbm' }))).toContain('<p class="controls-status">No keyboard detected</p>');
    expect(controlsScreenHtml(model({ env: touchEnv({ keyboardSeen: true }), input: 'kbm' }))).not.toContain('No keyboard detected');
    expect(controlsScreenHtml(model({ input: 'pad' }))).toContain('<p class="controls-status">No controller connected</p>');
    expect(controlsScreenHtml(model({ env: env({ padName: 'Xbox Wireless Controller' }), input: 'pad' })))
      .toContain('<p class="controls-status">Xbox Wireless Controller connected</p>');
    expect(controlsScreenHtml(model())).not.toContain('controls-status');
  });

  it('"How buttons work" leads with the Scrub radiogroup (Hold … Automatic), above the switcher', () => {
    const html = controlsScreenHtml(model());
    expect(html.indexOf('How buttons work')).toBeLessThan(html.indexOf('role="tablist"'));
    // 2.6 adds Tap on, tap off and the Floss and Surge groups (tests/holdOptionsWeb.test.ts).
    expect(count(html, /role="radiogroup"/)).toBe(3);
    expect(html).toMatch(/id="controls-scrub-hold" role="radio" aria-checked="true" tabindex="0"[^>]*>Hold</);
    expect(html).toMatch(/id="controls-scrub-auto" role="radio" aria-checked="false" tabindex="-1"[^>]*>Automatic</);
    expect(controlsScreenHtml(model({ scrubMode: 'auto' }))).toMatch(/id="controls-scrub-auto" role="radio" aria-checked="true"/);
    expect(html).toContain('Automatic scrubs whenever you move.');
    expect(html).not.toContain('Touch scrubs while you hold.');
    expect(controlsScreenHtml(model({ env: touchEnv(), input: 'touch' }))).toContain('Touch scrubs while you hold.');
  });

  it('headed groups Play and Game, then Options, the tutorial and the fixed menu line', () => {
    const html = controlsScreenHtml(model());
    const heads = Array.from(html.matchAll(/<h3[^>]*>([^<]+)<\/h3>/g), (m) => m[1]);
    expect(heads).toEqual(['How buttons work', 'How to play', 'Play', 'Game', 'Options']);
    expect(html).toMatch(/<button type="button" id="btn-controls-tutorial"[^>]*>Play the tutorial again<\/button>/);
    expect(html).toContain('Menu buttons do not change.');
    expect(controlsScreenHtml(model({ input: 'pad' }))).not.toContain('>Options<');
  });

  it('Keyboard & Mouse rows read the live table: Move as one row, chips, fixed mouse rows, Not set', () => {
    const html = controlsScreenHtml(model());
    const move = row(html, 'Move');
    expect(chips(move)).toEqual(['W', 'A', 'S', 'D', '↑', '←', '↓', '→']);
    expect(move).toMatch(/<\/kbd><\/span><span class="controls-or">or<\/span><span class="controls-chips">/);
    expect(chips(row(html, 'Scrub'))).toEqual(['Space']);
    expect(chips(row(html, 'Floss'))).toEqual(['E']);
    expect(chips(row(html, 'Surge'))).toEqual(['Q']);
    expect(chips(row(html, 'Scan'))).toEqual(['R']);
    expect(chips(row(html, 'Pause'))).toEqual(['Esc', 'P']);
    expect(row(html, 'Controls')).toContain('<span class="controls-not-set">Not set</span>');
    expect(row(html, 'Auto-scrub on/off')).toContain('Not set');
    expect(chips(row(html, 'Mute'))).toEqual(['M']);
    expect(chips(row(html, 'Full screen'))).toEqual(['F']);
    expect(html).toContain('<li class="controls-row controls-row-fixed">Drag: steer and scrub</li>');
    expect(html).toContain('<li class="controls-row controls-row-fixed">Double-click: Floss</li>');
    expect(row(controlsScreenHtml(model({ scrubMode: 'auto' })), 'Scrub')).toContain('Scrubs while you move');
    expect(row(html, 'Scrub')).not.toContain('Scrubs while you move');
  });

  it('Left Shift on adds its chip to Scrub', () => {
    const shifted = effectiveTable(parseControlModel(JSON.stringify({ v: 1, kbm: { scrub: ['k:44', 'k:225'] } })), 'web', 'legacy');
    expect(chips(row(controlsScreenHtml(model({ table: shifted, leftShift: true })), 'Scrub'))).toEqual(['Space', 'Left Shift']);
  });

  it('Controller rows use the family labels (K10), with spoken names for shapes', () => {
    const xbox = controlsScreenHtml(model({ input: 'pad' }));
    expect(row(xbox, 'Move')).toContain('Left stick or D-pad');
    expect(chips(row(xbox, 'Scrub'))).toEqual(['A', 'RT']);
    expect(chips(row(xbox, 'Floss'))).toEqual(['X', 'RB']);
    expect(chips(row(xbox, 'Surge'))).toEqual(['Y', 'LB']);
    expect(chips(row(xbox, 'Scan'))).toEqual(['B']);
    expect(chips(row(xbox, 'Pause'))).toEqual(['Menu']);
    expect(xbox).toContain('<li class="controls-row controls-row-fixed">Left stick: move</li>');
    expect(xbox).toContain('<li class="controls-row controls-row-fixed">Right stick: aim</li>');
    const ps = controlsScreenHtml(model({ input: 'pad', family: 'playstation' }));
    const floss = row(ps, 'Floss');
    expect(chips(floss)).toEqual(['□', 'R1']);
    expect(floss).toContain('<span class="sr-only">Square</span><kbd class="controls-chip" aria-hidden="true">□</kbd>');
    expect(floss).toContain('<kbd class="controls-chip">R1</kbd>');
  });

  it('Touch: the picture is the tutorial frame with numbered callouts, inert, hidden and without ids (K2)', () => {
    const html = controlsScreenHtml(model({ env: touchEnv(), input: 'touch' }));
    const picture = /<div class="controls-picture"[\s\S]*?<\/ol>\s*<\/div>/.exec(html)?.[0] ?? '';
    expect(picture).toMatch(/^<div class="controls-picture" inert aria-hidden="true">/);
    expect(picture).not.toMatch(/\bid=/);
    expect(picture).toMatch(/<img [^>]*src="[^"]*dive-1[^"]*"[^>]*alt=""/);
    expect(Array.from(picture.matchAll(/<li>([^<]+)<\/li>/g), (m) => m[1]))
      .toEqual(['Thumbstick', 'Floss ring', 'Surge', 'Scan', 'Pause', 'Double-tap the tooth', 'Tap to Zip']);
    expect(count(picture, /class="controls-callout-n">\d</)).toBe(7);
    expect(controlsScreenHtml(model())).not.toContain('controls-picture');
  });

  it('Touch rows name the HUD controls and the non-gesture way; the steer line follows Steer (K4)', () => {
    const on = controlsScreenHtml(model({ env: touchEnv(), input: 'touch', steer: true }));
    const off = controlsScreenHtml(model({ env: touchEnv(), input: 'touch', steer: false }));
    for (const text of [
      'Use the pad: drag to move. Holding it scrubs, even when you rest.',
      'Tap the Floss ring, or drag from it to aim. Double-tap the tooth for a quick Floss.',
      'When "Tap to Zip!" shows near a narrow gap, tap it to floss through. Until then it reads "Closer to Zip".',
      'Tap SURGE when it is full. It shows how full it is.',
      'Tap SCAN. It counts down while it recharges.',
      'Tap the pause button at the top. The house button pauses first, then offers the way out.',
      'A pointer works like a finger: click to tap, drag to steer.',
    ]) {
      expect(on).toContain(text.replace(/"/g, '&quot;'));
    }
    expect(on).toContain('Drag on the tooth to steer and scrub. Turn this off with Steer.');
    expect(off).not.toContain('Drag on the tooth to steer and scrub.');
    expect(on).not.toContain('<kbd');
  });

  it('options per input: drag to steer on Touch, Left Shift with its warning on Keyboard & Mouse', () => {
    const touchOn = controlsScreenHtml(model({ env: touchEnv(), input: 'touch', steer: true }));
    expect(touchOn).toContain('<span id="controls-steer-label">Drag on the tooth to steer</span>');
    expect(touchOn).toMatch(/id="btn-controls-steer" aria-pressed="true" aria-describedby="controls-steer-label"[^>]*><svg class="home-ico".*?<\/svg><span>Steer: ON</);
    expect(controlsScreenHtml(model({ env: touchEnv(), input: 'touch' }))).toMatch(/id="btn-controls-steer" aria-pressed="false"[^>]*><svg class="home-ico".*?<\/svg><span>Steer: OFF</);
    const kbm = controlsScreenHtml(model());
    expect(kbm).toMatch(/id="btn-controls-left-shift" aria-pressed="false"[^>]*>Also scrub with Left Shift: OFF</);
    expect(kbm).toMatch(/id="controls-shift-warn"[^>]* hidden>/);
    expect(kbm).toContain("In Chrome and Edge on Windows, Shift+Esc opens the browser's Task Manager.");
    expect(controlsScreenHtml(model({ onMac: true }))).not.toContain('Task Manager');
    expect(controlsScreenHtml(model({ shiftWarnOpen: true }))).not.toMatch(/id="controls-shift-warn"[^>]* hidden>/);
    expect(controlsScreenHtml(model({ leftShift: true }))).toMatch(/id="btn-controls-left-shift" aria-pressed="true"[^>]*>✓ Also scrub with Left Shift: ON</);
  });

  it('fixed footer hints match the active input; touch has none', () => {
    expect(controlsScreenHtml(model())).toContain(`<p class="controls-footer">${CONTROLS_FOOTER_KEYS}</p>`);
    expect(CONTROLS_FOOTER_KEYS).toBe('Tab Move · Enter Change · Esc Close');
    expect(controlsFooterText('pad', 'xbox')).toBe('A Change · B Back · LB/RB Switch input');
    expect(controlsFooterText('pad', 'playstation')).toBe('✕ Change · ○ Back · L1/R1 Switch input');
    expect(controlsFooterText('pad', 'nintendo')).toBe('B Change · A Back · L/R Switch input');
    expect(controlsScreenHtml(model({ footer: 'pad', family: 'playstation' }))).toContain('✕ Change · ○ Back · L1/R1 Switch input');
    expect(controlsScreenHtml(model({ footer: null }))).not.toContain('controls-footer');
  });

  it('templates go through the translator whole, never as fragments', () => {
    const t = vi.fn((s: string) => (s === '{0} or {1}' ? '{0} oder {1}' : s === '{0} connected' ? '{0} verbunden' : s));
    const html = controlsScreenHtml(model({ t }));
    expect(row(html, 'Move')).toContain('<span class="controls-or">oder</span>');
    expect(t).toHaveBeenCalledWith('{0} or {1}');
    expect(controlsScreenHtml(model({ t, input: 'pad', env: env({ padName: 'Pad' }) }))).toContain('Pad verbunden');
  });
});

describe('the touch guide matches the HUD (A37, web)', () => {
  const hud = read('src/ui/TelemetryHudOverlay.ts');
  const hudIds = Array.from(hud.matchAll(/\bid="([^"$]+)"/g), (m) => m[1]);

  it('every control the Touch section names exists in the HUD', () => {
    for (const id of ['pad-move', 'ring-floss', 'btn-mob-surge', 'btn-mob-scan', 'btn-hud-pause', 'btn-hud-steer']) {
      expect(hudIds.filter((x) => x === id), id).toHaveLength(1);
    }
    expect(hud).toContain('aria-label="Floss and Floss Zip"');
    const helpers = read('src/ui/hudHelpers.ts');
    expect(helpers).toContain("'🧵 Tap to Zip!'");
    expect(helpers).toContain("'🦷 Closer to Zip'");
  });

  it('with the screen open over the HUD every HUD id stays unique: the screen reuses none', () => {
    for (const m of [
      model({ env: touchEnv(), input: 'touch', steer: true }), model(), model({ input: 'pad', footer: 'pad' }),
    ]) {
      const ids = Array.from(controlsScreenHtml(m).matchAll(/\bid="([^"]+)"/g), (x) => x[1]);
      expect(ids.filter((id) => hudIds.includes(id))).toEqual([]);
      expect(ids.every((id) => id.startsWith('controls-') || id.startsWith('btn-controls-'))).toBe(true);
    }
  });

  it('the double-tap constants are 0.32 s and 44 pt in both isDoubleTap twins', () => {
    expect(read('src/engine/InputManager.ts')).toMatch(/maxMs = 320,\s*maxDistPx = 44\n/);
    expect(read('native-apple/Sources/MouthLifeCore/Sim/WorldSession.swift')).toMatch(/maxDeltaSec: Double = 0\.32,\s*maxDistPt: Double = 44\.0\n/);
  });
});

describe('connection toasts (A36 K5)', () => {
  const ctx = { touchFirst: false, shown: false, controlsOpen: false, finale: false, capture: false };
  it('the controller toast shows once; with no View label it points to Pause', () => {
    // DESIGN-212 F4: 2.12 names the controls button when it has one (A44 below); null keeps the Pause line.
    expect(connectionToast('pad', ctx, null)).toBe('Controller connected. Controls are in Pause.');
    expect(connectionToast('pad', { ...ctx, shown: true }, 'View')).toBe(null);
  });
  it('the keyboard toast shows only on touch-first devices', () => {
    expect(connectionToast('keys', ctx, null)).toBe(null); // DESIGN-212 F4: viewLabel is a required argument
    expect(connectionToast('keys', { ...ctx, touchFirst: true }, null)).toBe('Keyboard connected. Controls are in Pause.');
  });
  it('neither shows with the screen open, over a finale or during a capture', () => {
    for (const block of ['controlsOpen', 'finale', 'capture'] as const) {
      expect(connectionToast('pad', { ...ctx, touchFirst: true, [block]: true }, 'View'), block).toBe(null);
      expect(connectionToast('keys', { ...ctx, touchFirst: true, [block]: true }, null), block).toBe(null);
    }
  });
});

describe('the controller toast names the live controls button (DESIGN-212 A44)', () => {
  const ctx = { touchFirst: false, shown: false, controlsOpen: false, finale: false, capture: false };
  const TEMPLATE = 'Controller connected. Press {0} to see the controls.';

  it('with a label it says which button opens the controls', () => {
    expect(connectionToast('pad', ctx, 'View')).toBe('Controller connected. Press View to see the controls.');
    expect(connectionToast('pad', ctx, 'Create')).toBe('Controller connected. Press Create to see the controls.');
  });

  it('with no controls button in the table it falls back to Pause', () => {
    expect(connectionToast('pad', ctx, null)).toBe('Controller connected. Controls are in Pause.');
  });

  it('the template is translated whole, then filled (A38)', () => {
    const t = (s: string) => (s === TEMPLATE ? '«{0}»' : `~${s}`);
    expect(connectionToast('pad', ctx, 'View', t)).toBe('«View»');
    expect(connectionToast('pad', ctx, null, t)).toBe('~Controller connected. Controls are in Pause.');
    expect(connectionToast('keys', { ...ctx, touchFirst: true }, 'View', t)).toBe('~Keyboard connected. Controls are in Pause.');
  });

  it('the English is the translated pending entry, and the pending module no longer carries it', () => {
    expect(read('src/ui/controlsScreen.ts')).toContain(`'${TEMPLATE}'`);
    expect(read('src/config/controlsCopyPending.ts')).not.toContain("'controls.toast.padView'");
  });

  /** A storage holding one controls value. */
  const storageWith = (raw: string | null) => ({
    getItem: (k: string) => (k === 'mouthlife.controls.v1' ? raw : null),
    setItem: () => undefined,
    removeItem: () => undefined,
  });

  it('takeConnectionToast reads the label from the live table and the family (View, Create, −, left menu button)', async () => {
    const cases: [string, string][] = [['xbox', 'View'], ['playstation', 'Create'], ['nintendo', '−'], ['generic', 'left menu button']];
    for (const [glyphs, label] of cases) {
      vi.resetModules();
      vi.stubGlobal('localStorage', storageWith(JSON.stringify({ v: 1, padGlyphs: glyphs })));
      try {
        const overlay = await import('../src/ui/ControlsOverlay');
        expect(overlay.takeConnectionToast('pad', { touchFirst: false, finale: false, capture: false }), glyphs).toBe(
          `Controller connected. Press ${label} to see the controls.`
        );
        // Once per session.
        expect(overlay.takeConnectionToast('pad', { touchFirst: false, finale: false, capture: false }), glyphs).toBe(null);
      } finally {
        vi.unstubAllGlobals();
      }
    }
  });

  it('takeConnectionToast follows a remapped controls button', async () => {
    vi.resetModules();
    vi.stubGlobal('localStorage', storageWith(JSON.stringify({ v: 1, padGlyphs: 'xbox', pad: { controlsOverlay: ['p:1'] } })));
    try {
      const overlay = await import('../src/ui/ControlsOverlay');
      expect(overlay.takeConnectionToast('pad', { touchFirst: false, finale: false, capture: false })).toBe(
        'Controller connected. Press B to see the controls.'
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('helpers', () => {
  it('controller names drop the browser decoration', () => {
    expect(padDisplayName('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')).toBe('Xbox Wireless Controller');
    expect(padDisplayName('045e-0b13-Xbox Wireless Controller')).toBe('Xbox Wireless Controller');
    expect(padDisplayName('DualSense Wireless Controller (Vendor: 054c Product: 0ce6)')).toBe('DualSense Wireless Controller');
    expect(padDisplayName('  ')).toBe('');
  });
  it('the host family default comes from the browser (K10)', () => {
    expect(webPadHost({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130' })).toBe('windows');
    expect(webPadHost({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 8a) Chrome/130' })).toBe('android');
    expect(webPadHost({ userAgent: 'Mozilla/5.0 (Windows NT 10.0) Electron/33.0' })).toBe('electron');
    expect(webPadHost({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605' })).toBe('apple');
    expect(webPadHost({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Firefox/131' })).toBe('other');
  });
  it('controller lists wrap last to first', () => {
    expect(moveFocusIndex(4, 3, 'next')).toBe(0);
    expect(moveFocusIndex(4, 0, 'previous')).toBe(3);
    expect(moveFocusIndex(4, 1, 'next')).toBe(2);
    expect(moveFocusIndex(4, -1, 'next')).toBe(0);
    expect(moveFocusIndex(4, -1, 'previous')).toBe(3);
    expect(moveFocusIndex(0, -1, 'next')).toBe(-1);
  });
});

// ---------------------------------------------------------------- the screen's logic, no page

function fakeDeps(o: { scrub?: ScrubMode; steer?: boolean; shift?: boolean } = {}) {
  const state: { scrub: ScrubMode; steer: boolean; shift: boolean } = { scrub: o.scrub ?? 'hold', steer: o.steer ?? false, shift: o.shift ?? false };
  return {
    state,
    deps: {
      getScrubMode: () => state.scrub,
      setScrubMode: vi.fn((m: ScrubMode) => { state.scrub = m; }),
      isLeftShift: () => state.shift,
      setLeftShift: vi.fn((on: boolean) => { state.shift = on; }),
      isSteerEnabled: () => state.steer,
      setSteerEnabled: vi.fn((on: boolean) => { state.steer = on; }),
      getEnv: () => env({ padName: null }),
      getTable: () => table,
      getPadFamily: () => 'xbox' as const,
      onMac: () => false,
    },
  };
}

describe('Controls screen logic (A36)', () => {
  it('steer (K4): opening writes nothing; each toggle writes the flipped value once', () => {
    const { deps, state } = fakeDeps({ steer: true });
    const screen = new ControlsOverlay(deps, { onClose: vi.fn() });
    expect(screen.model().steer).toBe(true);
    expect(deps.setSteerEnabled).not.toHaveBeenCalled();
    screen.toggleSteer();
    expect(deps.setSteerEnabled).toHaveBeenCalledExactlyOnceWith(false);
    expect(state.steer).toBe(false);
    expect(screen.model().steer).toBe(false);
  });

  it('Scrub choice writes only on a change; Left Shift asks first, removing it does not', () => {
    const { deps, state } = fakeDeps();
    const changed = vi.fn();
    const screen = new ControlsOverlay(deps, { onClose: vi.fn(), onChanged: changed });
    screen.chooseScrub('hold');
    expect(deps.setScrubMode).not.toHaveBeenCalled();
    screen.chooseScrub('auto');
    expect(deps.setScrubMode).toHaveBeenCalledExactlyOnceWith('auto', 'kbm'); // DESIGN-212 F2: the section's class
    expect(screen.model().scrubMode).toBe('auto');
    screen.toggleLeftShift();
    expect(deps.setLeftShift).not.toHaveBeenCalled();
    expect(screen.model().shiftWarnOpen).toBe(true);
    screen.cancelLeftShift();
    expect(screen.model().shiftWarnOpen).toBe(false);
    screen.toggleLeftShift();
    screen.confirmLeftShift();
    expect(state.shift).toBe(true);
    screen.toggleLeftShift();
    expect(deps.setLeftShift).toHaveBeenLastCalledWith(false);
    expect(changed).toHaveBeenCalledTimes(3);
  });

  it('opens on the input in use and the bumpers switch input, wrapping', () => {
    const { deps } = fakeDeps();
    const screen = new ControlsOverlay({ ...deps, getEnv: () => touchEnv() }, { onClose: vi.fn() });
    expect(screen.model().input).toBe('touch');
    const s = (d: Partial<GamepadSnapshot>) => screen.handleGamepadSample({ ...GAMEPAD_IDLE, connected: true, ...d });
    expect(s({ rbPressed: true })).toBe(true); // the opening sample is a baseline
    expect(screen.model().input).toBe('touch');
    s({});
    s({ rbPressed: true });
    expect(screen.model().input).toBe('kbm');
    expect(screen.model().footer).toBe('pad');
    s({ rbPressed: true });
    s({ rbPressed: true });
    expect(screen.model().input).toBe('touch');
    s({ lbPressed: true });
    expect(screen.model().input).toBe('pad');
  });

  it('a controller connecting while open switches to Controller; B closes', () => {
    const { deps } = fakeDeps();
    const onClose = vi.fn();
    const screen = new ControlsOverlay(deps, { onClose });
    expect(screen.model().input).toBe('kbm');
    screen.handleGamepadSample({ ...GAMEPAD_IDLE });
    screen.handleGamepadSample({ ...GAMEPAD_IDLE, connected: true, baseline: true });
    expect(screen.model().input).toBe('pad');
    screen.handleGamepadSample({ ...GAMEPAD_IDLE, connected: true, backPressed: true });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('an explicit start input wins (the pause sheet opened by a controller)', () => {
    const { deps } = fakeDeps();
    expect(new ControlsOverlay(deps, { onClose: vi.fn(), startInput: 'pad' }).model().input).toBe('pad');
    expect(new ControlsOverlay(deps, { onClose: vi.fn(), startInput: 'touch' }).model().input).toBe('kbm');
  });
});

describe('the screen reads the table in force, not storage (W1)', () => {
  afterEach(() => vi.unstubAllGlobals());
  const shiftChip = /<kbd class="controls-chip">Left Shift<\/kbd>/;

  it('with storage writes failing, a Left Shift turned on for the visit shows on the Scrub row', () => {
    const failing = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); }, removeItem: () => {} };
    vi.stubGlobal('localStorage', failing);
    vi.stubGlobal('window', Object.assign(new EventTarget(), { localStorage: failing }));
    const input = new InputManager(new EventTarget() as unknown as HTMLCanvasElement);
    input.setScrubWithLeftShift(true);
    expect(input.isScrubWithLeftShift()).toBe(true);
    // Nothing was stored, so storage still reads the table without Left Shift; play uses it anyway.
    expect(webControlTable().kbm.scrub).not.toContain('k:225');
    expect(input.getControlTable().kbm.scrub).toContain('k:225');
    const { deps } = fakeDeps();
    const screen = new ControlsOverlay(
      { ...deps, isLeftShift: () => input.isScrubWithLeftShift(), getTable: () => input.getControlTable() },
      { onClose: vi.fn() }
    );
    expect(screen.model().leftShift).toBe(true);
    expect(screen.model().table.kbm.scrub).toContain('k:225');
    expect(controlsScreenHtml(screen.model())).toMatch(shiftChip);
  });

  it("the screen's Mute and Full screen pass-through reads the host's table", () => {
    vi.stubGlobal('localStorage', { getItem: () => null });
    vi.stubGlobal('HTMLElement', class {});
    // The host's table has Mute on N (k:17); storage has nothing, so N is not global there.
    const live = effectiveTable(parseControlModel('{"v":1,"kbm":{"mute":["k:17"]}}'), 'web', 'legacy');
    expect(live.kbm.mute).toEqual(['k:17']);
    const { deps } = fakeDeps();
    const screen = new ControlsOverlay({ ...deps, getEnv: () => env({ keyboardSeen: true }), getTable: () => live }, { onClose: vi.fn() });
    const inner = screen as unknown as { backdrop: unknown; keyHandler: (e: KeyboardEvent) => void };
    inner.backdrop = { querySelector: () => null, contains: () => false };
    const press = (code: string, key: string) => {
      const e = { isTrusted: true, code, key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false,
        target: null, stopPropagation: vi.fn(), preventDefault: vi.fn() };
      inner.keyHandler(e as unknown as KeyboardEvent);
      return e;
    };
    expect(press('KeyN', 'n').stopPropagation).not.toHaveBeenCalled();
    expect(press('KeyM', 'm').stopPropagation).toHaveBeenCalled();
  });
});

describe("the first keyboard press keeps its button (Space activates on keyup)", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function openWithKeys() {
    vi.stubGlobal('HTMLElement', class {});
    vi.useFakeTimers();
    const { deps } = fakeDeps();
    const screen = new ControlsOverlay({ ...deps, getEnv: () => env({ keyboardSeen: false }) }, { onClose: vi.fn() });
    const inner = screen as unknown as {
      backdrop: unknown; render: () => void;
      keyHandler: (e: KeyboardEvent) => void; keyUpHandler: (e: KeyboardEvent) => void;
    };
    inner.backdrop = { querySelector: () => null, contains: () => false };
    const render = vi.spyOn(inner, 'render').mockImplementation(() => {});
    const ev = (code: string, key: string) => ({ isTrusted: true, code, key, repeat: false, ctrlKey: false, metaKey: false,
      altKey: false, shiftKey: false, target: null, stopPropagation: vi.fn(), preventDefault: vi.fn() }) as unknown as KeyboardEvent;
    return { screen, inner, render, ev };
  }

  it('the redraw for a first keyboard waits for the key to come up, so a Space press is not lost', () => {
    const { inner, render, ev } = openWithKeys();
    inner.keyHandler(ev('Space', ' '));
    vi.runAllTimers();
    expect(render).not.toHaveBeenCalled();
    expect(inner.backdrop).not.toBeNull();
    inner.keyUpHandler(ev('Space', ' '));
    expect(render).not.toHaveBeenCalled(); // the keyup's own click comes first
    vi.runAllTimers();
    expect(render).toHaveBeenCalledTimes(1);
    expect(screenModelKeyboardSeen(inner)).toBe(true);
    // Later keys do not redraw again.
    inner.keyHandler(ev('Space', ' '));
    inner.keyUpHandler(ev('Space', ' '));
    vi.runAllTimers();
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('Enter, which presses on keydown, also redraws once after its keyup', () => {
    const { inner, render, ev } = openWithKeys();
    inner.keyHandler(ev('Enter', 'Enter'));
    vi.runAllTimers();
    expect(render).not.toHaveBeenCalled();
    inner.keyUpHandler(ev('Enter', 'Enter'));
    vi.runAllTimers();
    expect(render).toHaveBeenCalledTimes(1);
  });
});

function screenModelKeyboardSeen(inner: unknown): boolean {
  return (inner as ControlsOverlay).model().env.keyboardSeen;
}

describe('the screen owns the controller while open (InputManager hook)', () => {
  function pad(pressed: number[] = []): GamepadLike {
    return { axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: 0 })) };
  }
  afterEach(() => vi.unstubAllGlobals());

  it('gameplay and the pause menu get nothing while it is open, and the first sample after it closes is a baseline', () => {
    vi.stubGlobal('window', new EventTarget());
    const input = new InputManager(new EventTarget() as unknown as HTMLCanvasElement);
    let sample = pad();
    vi.stubGlobal('navigator', { getGamepads: () => [sample] });
    input.setHooks({ onUserGesture: () => {}, onOrbitDrag: () => {}, getMode: () => 'ARCADE', isGameplayPaused: () => true });
    input.onPauseMenuCommand = vi.fn();
    let open = true;
    const seen: GamepadSnapshot[] = [];
    input.onOverlayGamepadSample = (snap) => {
      if (!open) return false;
      seen.push(snap);
      return true;
    };
    const poll = (b: number[] = []) => { sample = pad(b); input.pollGamepad(); };
    poll();
    poll([0]);
    poll([13]);
    poll([1]);
    expect(seen).toHaveLength(4);
    expect(input.onPauseMenuCommand).not.toHaveBeenCalled();
    open = false;
    poll([0]);
    expect(input.onPauseMenuCommand).not.toHaveBeenCalled();
    poll();
    poll([0]);
    expect(input.onPauseMenuCommand).toHaveBeenCalledExactlyOnceWith('confirm');
  });

  it('a stage under the screen stays neutral', () => {
    vi.stubGlobal('window', new EventTarget());
    const input = new InputManager(new EventTarget() as unknown as HTMLCanvasElement);
    let sample = pad();
    vi.stubGlobal('navigator', { getGamepads: () => [sample] });
    input.setHooks({ onUserGesture: () => {}, onOrbitDrag: () => {}, getMode: () => 'ARCADE' });
    input.onOverlayGamepadSample = () => true;
    input.onPauseRequested = vi.fn();
    input.pollGamepad();
    sample = pad([0, 1, 2, 9]);
    input.pollGamepad();
    expect(input.onPauseRequested).not.toHaveBeenCalled();
    expect(input.sampleSessionCommand(new PerspectiveCamera(), { x: 0, z: 0 }, 0, false, 1 / 60)).toMatchObject({
      scrubHeld: false, fireDiscloseRequested: false, fireFlossRequested: false,
    });
  });
});

describe('entry points and wiring (A36, source)', () => {
  it('the pause sheet has a Controls button that opens the screen', () => {
    const hud = read('src/ui/TelemetryHudOverlay.ts');
    expect(hud).toMatch(/<button type="button" id="btn-pause-controls" class="btn btn-sm">Controls<\/button>/);
    expect(hud).toMatch(/q\('#btn-pause-controls'\)\?\.addEventListener\('click'[\s\S]{0,200}openControlsScreen\(/);
  });
  it('Settings has a Controls button under Accessibility & Comfort that lands on "How buttons work"', () => {
    const hub = read('src/ui/CompanionHubOverlay.ts');
    const comfort = hub.split('>Accessibility & Comfort</div>')[1].split('>Brushing</div>')[0];
    expect(comfort).toMatch(/id="btn-open-controls-settings"[^>]*>\s*Controls\s*</);
    expect(hub).toMatch(/openControlsScreen\(\{[^}]*focus: 'scrub'/);
  });
  it('main configures the screen, hands it the controller first, and Back closes it first', () => {
    const main = read('src/main.ts');
    expect(main).toContain('configureControlsScreen(');
    expect(main).toContain('input.onOverlayGamepadSample = (sample) => controlsScreenGamepadSample(sample);');
    expect(main).toMatch(/const handleNativeBack = \(\): void => \{\s*if \(closeControlsScreen\(\)/);
    expect(main).toMatch(/isControlsScreenOpen\(\)/);
  });
  it("the screen and How to Play's key guard read InputManager's live table (W1)", () => {
    const main = read('src/main.ts');
    expect(main).toContain('getTable: () => input.getControlTable(),');
    expect(main).not.toContain('getTable: () => webControlTable()');
    const overlay = read('src/ui/ControlsOverlay.ts');
    expect(overlay).not.toMatch(/globalKeyAction\([^)]*webControlTable\(\)/);
  });
});
