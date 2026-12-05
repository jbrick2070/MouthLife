import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTROLS_COPY_PENDING } from '../src/config/controlsCopyPending';
import { controlDefaults, CONTROLS_DEFAULTS_VERSION, CONTROLS_STORAGE_KEY } from '../src/engine/controls/controlBindings';
import { InputManager } from '../src/engine/InputManager';
import { tokenLabel } from '../src/ui/controlLabels';
import { LAYOUT_NOTICE, layoutNoticeText } from '../src/ui/controlsUi';
import { PAUSE_GAMEPAD_TARGETS, TelemetryHudOverlay } from '../src/ui/TelemetryHudOverlay';

// The one-time layout notice (A33), dormant until 2.12 flips the defaults: it is due only under the
// new defaults, for an install that had a save or a Ship 1 controls key before the flip, and never for
// a fresh install. InputManager reads layoutNoticeSeen once at launch, before any controls write, and
// writes it with the first write when it is not 0 (a fresh install under the new defaults), so that
// write cannot make a fresh install look like an upgrade. The pause card shows it at the first stage
// with keyboard or controller input; OK and "Change controls" store it as seen.

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

afterEach(() => vi.unstubAllGlobals());

function stage(initial: string | null, options: { saveExists?: boolean; noticeDefaultsVersion?: 'legacy' | 'v2' }) {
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
  const canvas = { addEventListener: () => {}, setPointerCapture: () => {} } as unknown as HTMLCanvasElement;
  const input = new InputManager(canvas, false, options);
  const stored = () => (data.has(CONTROLS_STORAGE_KEY) ? JSON.parse(data.get(CONTROLS_STORAGE_KEY) ?? '{}') : null);
  return { input, data, stored };
}

describe('InputManager: when the notice is due (A33)', () => {
  it('never under today\'s defaults, and nothing extra is written', () => {
    expect(CONTROLS_DEFAULTS_VERSION).toBe('legacy');
    const s = stage(null, { saveExists: true });
    expect(s.input.isLayoutNoticeDue()).toBe(false);
    s.input.setScrubMode('toggle');
    expect(s.stored()).toEqual({ v: 1, scrubMode: 'toggle', scrubModeChosen: true }); // DESIGN-212 F1: a chosen scrub mode is marked
  });

  it('new defaults, fresh install (no save, no key): never due, and the first write stores the current version', () => {
    const s = stage(null, { saveExists: false, noticeDefaultsVersion: 'v2' });
    expect(s.input.isLayoutNoticeDue()).toBe(false);
    s.input.setScrubMode('toggle');
    expect(s.stored()).toEqual({ v: 1, scrubMode: 'toggle', scrubModeChosen: true, layoutNoticeSeen: 2 }); // DESIGN-212 F1: marked as chosen
    expect(s.input.isLayoutNoticeDue()).toBe(false);
  });

  it('new defaults, an existing save and no key: due, still due after other writes, seen after OK', () => {
    const s = stage(null, { saveExists: true, noticeDefaultsVersion: 'v2' });
    expect(s.input.isLayoutNoticeDue()).toBe(true);
    s.input.setScrubMode('toggle');
    expect(s.stored()).toEqual({ v: 1, scrubMode: 'toggle', scrubModeChosen: true }); // DESIGN-212 F1: a chosen scrub mode is marked
    expect(s.input.isLayoutNoticeDue()).toBe(true);
    s.input.markLayoutNoticeSeen();
    expect(s.stored()).toMatchObject({ scrubMode: 'toggle', layoutNoticeSeen: 2 });
    expect(s.input.isLayoutNoticeDue()).toBe(false);
  });

  it('new defaults, a Ship 1 key with no layoutNoticeSeen: due even with no save; a seen key is not', () => {
    expect(stage('{"v":1,"scrubMode":"auto"}', { saveExists: false, noticeDefaultsVersion: 'v2' }).input.isLayoutNoticeDue()).toBe(true);
    expect(stage('{"v":1,"scrubMode":"hold","layoutNoticeSeen":2}', { saveExists: true, noticeDefaultsVersion: 'v2' }).input.isLayoutNoticeDue()).toBe(false);
  });

  it('the launch value is read before any write: a later write never turns a fresh install into an upgrade', () => {
    const s = stage(null, { saveExists: false, noticeDefaultsVersion: 'v2' });
    s.input.applyControlChanges({ kbm: { floss: ['k:9'] } });
    expect(s.stored()).toMatchObject({ layoutNoticeSeen: 2 });
    s.input.applyControlChanges({ kbm: null });
    expect(s.stored()).toMatchObject({ layoutNoticeSeen: 2 });
  });

  it('main passes whether a save existed at launch', () => {
    expect(read('src/main.ts')).toContain("saveExists: saveSys.getLoadOutcome() !== 'new'");
  });
});

describe('the notice text and the pause card (A33)', () => {
  it('fills the template with live labels: the new first slots, the old keys and the controller\'s', () => {
    const table = controlDefaults('lsemi', 'web');
    const label = (token: string) => tokenLabel(token, { family: 'xbox', labels: {}, t: (s) => s });
    expect(layoutNoticeText({ table, previous: controlDefaults('legacy', 'web'), label })).toBe(
      "Controls changed: L, ; and ' now Floss, Surge and Scan (E, Q and R still work). Controller: A Floss, X Scan, RB turns Auto-scrub on and off."
    );
    const ps = (token: string) => tokenLabel(token, { family: 'playstation', labels: {}, t: (s) => s });
    expect(layoutNoticeText({ table, previous: controlDefaults('legacy', 'web'), label: ps })).toContain('Controller: ✕ Floss, □ Scan, R1 turns');
  });

  it('the template is translated whole, then filled', () => {
    const t = vi.fn((s: string) => (s === LAYOUT_NOTICE ? '[{8}|{0}]' : s));
    const label = (token: string) => tokenLabel(token, { family: 'xbox', labels: {}, t: (s) => s });
    expect(layoutNoticeText({ table: controlDefaults('lsemi', 'web'), previous: controlDefaults('legacy', 'web'), label, t })).toBe('[RB|L]');
  });

  it('the pause card carries the notice with OK and "Change controls", reachable by controller', () => {
    const hud = read('src/ui/TelemetryHudOverlay.ts');
    const markup = hud.split("sheet.id = 'hud-pause-sheet';")[1].split('this.container.appendChild(sheet)')[0];
    expect(markup).toMatch(/id="pause-layout-notice"[^>]*hidden/);
    expect(markup).toMatch(/id="btn-pause-layout-ok"[^>]*>OK<\/button>/);
    expect(markup).toMatch(/id="btn-pause-layout-change"[^>]*>Change controls<\/button>/);
    expect(PAUSE_GAMEPAD_TARGETS.slice(0, 3)).toEqual(['#btn-pause-resume', '#btn-pause-layout-ok', '#btn-pause-layout-change']);
    // The HUD asks InputManager, which reads the defaults version: it names none itself.
    expect(hud).toContain('isLayoutNoticeDue');
    expect(hud).not.toMatch(/CONTROLS_DEFAULTS_VERSION === 'legacy'/);
  });

  function hudFixture(o: { due: boolean; last: 'kbm' | 'pad' | 'touch' | null }) {
    const text = { textContent: '' };
    const block = { hidden: true };
    const ok = { focus: vi.fn(), classList: { add: vi.fn(), remove: vi.fn() } };
    const members = new Map<string, unknown>([['#pause-layout-notice', block], ['#pause-layout-notice-text', text], ['#btn-pause-layout-ok', ok]]);
    const sheet = { querySelector: (sel: string) => members.get(sel) ?? null };
    const input = {
      isLayoutNoticeDue: vi.fn(() => o.due),
      getLastGameplayInput: () => o.last,
      markLayoutNoticeSeen: vi.fn(),
      getControlTable: () => controlDefaults('lsemi', 'web'),
    };
    const hud = Object.create(TelemetryHudOverlay.prototype) as TelemetryHudOverlay;
    Object.assign(hud, {
      paused: false,
      pauseSheetEl: sheet,
      input,
      legend: { family: 'xbox', labels: {}, t: (s: string) => s },
      setPaused: vi.fn(function (this: { paused: boolean }, p: boolean) {
        this.paused = p;
      }),
    });
    const tick = (finale = false) => (hud as unknown as { tickLayoutNotice: (f: boolean) => void }).tickLayoutNotice(finale);
    return { hud, tick, block, text, ok, input };
  }

  it('shows once, at the first stage moment with keyboard or controller input, pausing the game', () => {
    const touch = hudFixture({ due: true, last: 'touch' });
    touch.tick();
    expect(touch.block.hidden).toBe(true);
    const f = hudFixture({ due: true, last: 'kbm' });
    f.tick(true); // never over a finale
    expect(f.block.hidden).toBe(true);
    f.tick();
    expect(f.block.hidden).toBe(false);
    expect(f.text.textContent).toContain('Controls changed: L, ; and');
    expect(f.hud.setPaused).toHaveBeenCalledWith(true);
    expect(f.ok.focus).toHaveBeenCalled();
    expect(f.input.markLayoutNoticeSeen).not.toHaveBeenCalled();
  });

  it('not due: nothing shows', () => {
    const f = hudFixture({ due: false, last: 'pad' });
    f.tick();
    expect(f.block.hidden).toBe(true);
    expect(f.hud.setPaused).not.toHaveBeenCalled();
  });

  it('the notice copy has its callers', () => {
    for (const id of ['controls.notice.layout', 'controls.notice.ok', 'controls.change']) expect(CONTROLS_COPY_PENDING[id], id).toBeUndefined();
  });
});
