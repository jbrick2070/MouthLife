import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CONTROLS_STORAGE_KEY,
  controlDefaults,
  effectiveTable,
  parseControlModel,
  validateBinding,
} from '../src/engine/controls/controlBindings';
import { InputManager } from '../src/engine/InputManager';
import { globalKeyAction, pauseKeyToggles } from '../src/ui/hudHelpers';

// Slice 2.3b: the web's global keys (Mute, Full screen) and the stage's pause keys read the table
// by physical key (KeyboardEvent.code), so a layout that prints other letters cannot turn Surge
// into Mute or Scan into Pause (A17). Global keys work on every screen and with a modal open, but
// never while typing, and never on the keys 2-Min Brush owns (A18).

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
const legacy = effectiveTable(parseControlModel(null), 'web', 'legacy');
const v2 = effectiveTable(parseControlModel(null), 'web', 'v2');
const table = (stored: object) => effectiveTable(parseControlModel(JSON.stringify({ v: 1, scrubMode: 'hold', ...stored })), 'web', 'legacy');
const body = { tagName: 'BODY' };
const syncField = { tagName: 'INPUT', type: 'text' };
const key = (code: string, k: string, extra: Record<string, unknown> = {}) => ({ code, key: k, repeat: false, ...extra });

describe('A17: global keys by physical key', () => {
  it('AZERTY: the key printed M (physical Semicolon) is not Mute; physical M printing "," mutes', () => {
    expect(globalKeyAction(key('Semicolon', 'm'), body, legacy)).toBeNull();
    expect(globalKeyAction(key('Semicolon', 'm'), body, v2)).toBeNull(); // Surge under the new defaults
    expect(globalKeyAction(key('KeyM', ','), body, legacy)).toBe('mute');
  });

  it('F is Full screen; Shift never blocks; repeats and Ctrl, Meta and Alt chords do nothing', () => {
    expect(globalKeyAction(key('KeyF', 'f'), body, legacy)).toBe('fullscreen');
    expect(globalKeyAction(key('KeyM', 'M', { shiftKey: true }), body, legacy)).toBe('mute');
    expect(globalKeyAction(key('KeyM', 'm', { repeat: true }), body, legacy)).toBeNull();
    for (const mod of ['ctrlKey', 'metaKey', 'altKey']) {
      expect(globalKeyAction(key('KeyM', 'm', { [mod]: true }), body, legacy), mod).toBeNull();
      expect(globalKeyAction(key('KeyF', 'f', { [mod]: true }), body, legacy), mod).toBeNull();
    }
  });

  it('a slider is not a text field: M still mutes there', () => {
    expect(globalKeyAction(key('KeyM', 'm'), { tagName: 'INPUT', type: 'range' }, legacy)).toBe('mute');
    expect(globalKeyAction(key('KeyF', 'f'), { tagName: 'INPUT', type: 'range' }, legacy)).toBe('fullscreen');
  });

  it('a stored Mute key is the one that mutes', () => {
    const t = table({ kbm: { mute: ['k:17'] } });
    expect(globalKeyAction(key('KeyN', 'n'), body, t)).toBe('mute');
    expect(globalKeyAction(key('KeyM', 'm'), body, t)).toBeNull();
  });
});

describe('A18: typing, and the keys 2-Min Brush owns', () => {
  it('l ; \' p m f typed into the Sync Code field do nothing', () => {
    for (const [code, k] of [['KeyL', 'l'], ['Semicolon', ';'], ['Quote', "'"], ['KeyP', 'p'], ['KeyM', 'm'], ['KeyF', 'f']]) {
      expect(globalKeyAction(key(code, k), syncField, legacy), code).toBeNull();
      expect(globalKeyAction(key(code, k), syncField, v2), code).toBeNull();
      expect(pauseKeyToggles(key(code, k), syncField, false, code === 'KeyP' ? 'pause' : null), code).toBe(false);
    }
    expect(globalKeyAction(key('KeyM', 'm'), { tagName: 'TEXTAREA' }, legacy)).toBeNull();
  });

  it('a custom table cannot put Space, Enter, Esc, Tab or the arrows on Mute or Full screen', () => {
    const defaults = controlDefaults('legacy', 'web');
    for (const t of ['k:44', 'k:40', 'k:41', 'k:43', 'k:79', 'k:80', 'k:81', 'k:82']) {
      for (const action of ['mute', 'fullscreen'] as const) {
        expect(validateBinding(legacy, defaults, { platform: 'web', action, cls: 'kbm', token: t, mode: 'add' }).status, `${t} ${action}`).toBe('refused');
      }
    }
    const stored = table({ kbm: { mute: ['k:44', 'k:41'], fullscreen: ['k:40', 'k:43'] } });
    for (const [code, k] of [['Space', ' '], ['Escape', 'Escape'], ['Enter', 'Enter'], ['Tab', 'Tab']]) {
      expect(globalKeyAction(key(code, k), body, stored), code).toBeNull();
    }
  });

  it('2-Min Brush keeps its own Space and Esc (fixed controls, not the table)', () => {
    const brush = read('src/ui/BrushAlongOverlay.ts');
    expect(brush).toContain("if (e.key === 'Escape') {");
    expect(brush).toContain("(e.code === 'Space' || e.key === ' ') &&");
  });
});

describe('the stage’s pause keys read the table (A17 Dvorak)', () => {
  it('a key bound to Pause toggles it; physical R printing "p" on Dvorak is Scan, not Pause', () => {
    expect(pauseKeyToggles(key('KeyP', 'p'), body, false, 'pause')).toBe(true);
    expect(pauseKeyToggles(key('KeyP', 'r'), body, true, 'pause')).toBe(true);
    expect(pauseKeyToggles(key('KeyR', 'p'), body, false, 'scan')).toBe(false);
  });

  it('Esc pauses when bound, and on the pause sheet always resumes, even when it is not bound', () => {
    expect(pauseKeyToggles(key('Escape', 'Escape'), body, false, 'pause')).toBe(true);
    expect(pauseKeyToggles(key('Escape', 'Escape'), body, false, null)).toBe(false);
    expect(pauseKeyToggles(key('Escape', 'Escape'), body, true, null)).toBe(true);
    expect(pauseKeyToggles(key('Escape', 'Escape'), syncField, false, 'pause')).toBe(true);
  });

  it('repeats and chords do not toggle Pause', () => {
    expect(pauseKeyToggles(key('KeyP', 'p', { repeat: true }), body, false, 'pause')).toBe(false);
    expect(pauseKeyToggles(key('Escape', 'Escape', { metaKey: true }), body, true, 'pause')).toBe(false);
  });
});

describe('InputManager tells the HUD and main.ts what a key is bound to', () => {
  function stage(stored: string | null) {
    const data = new Map<string, string>(stored === null ? [] : [[CONTROLS_STORAGE_KEY, stored]]);
    const listeners: Array<(e: Record<string, unknown>) => void> = [];
    vi.stubGlobal('window', {
      addEventListener: (type: string, fn: (e: Record<string, unknown>) => void) => {
        if (type === 'keydown') listeners.push(fn);
      },
      localStorage: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) },
      innerWidth: 1280,
      innerHeight: 800,
    });
    vi.stubGlobal('document', { hasFocus: () => true, visibilityState: 'visible', addEventListener: () => {}, querySelectorAll: () => [] });
    vi.stubGlobal('Element', class {});
    vi.stubGlobal('navigator', { getGamepads: () => [] });
    const input = new InputManager({ addEventListener: () => {} } as unknown as HTMLCanvasElement);
    input.setHooks({ onUserGesture: () => {}, onOrbitDrag: () => {}, getMode: () => 'ARCADE' });
    const camera = new THREE.PerspectiveCamera();
    return {
      input,
      keyDown: (code: string, target: unknown = null) => {
        for (const fn of listeners) fn({ code, key: code, repeat: false, target, preventDefault: () => {} });
      },
      sample: () => input.sampleSessionCommand(camera, { x: 0, z: 0 }, 0, false, 1 / 60),
    };
  }

  it('keyAction and the table in force follow the stored settings', () => {
    const s = stage('{"v":1,"scrubMode":"hold","kbm":{"pause":["k:19"],"mute":["k:17"]}}');
    expect(s.input.keyAction('KeyP')).toBe('pause');
    expect(s.input.keyAction('Escape')).toBeNull();
    expect(s.input.keyAction('KeyN')).toBe('mute');
    expect(s.input.keyAction('KeyE')).toBe('floss');
    expect(s.input.keyAction('IntlRo')).toBeNull();
    expect(s.input.getControlTable().kbm.mute).toEqual(['k:17']);
  });

  it('Dvorak: physical R printing "p" Scans in a stage', () => {
    const s = stage(null);
    s.keyDown('KeyR');
    expect(s.sample().fireDiscloseRequested).toBe(true);
  });

  it('keys typed into a text field in a stage do nothing', () => {
    const s = stage(null);
    const field = new (globalThis.Element as unknown as new () => object)();
    Object.assign(field, { tagName: 'INPUT', closest: () => null });
    for (const code of ['KeyE', 'KeyQ', 'KeyR', 'KeyW', 'Space']) s.keyDown(code, field);
    expect(s.sample()).toMatchObject({ moveZ: 0, scrubHeld: false, fireFlossRequested: false, fireRinseRequested: false, fireDiscloseRequested: false });
  });
});

describe('source: one global listener before every gate, and the HUD asks the table', () => {
  it('main.ts dispatches Mute and Full screen from the table, on every screen', () => {
    const main = read('src/main.ts');
    expect(main).toContain('const action = globalKeyAction(e, e.target, input.getControlTable());');
    expect(main).not.toContain('shouldHandleGlobalMuteKey');
    expect(main).not.toContain("e.code !== 'KeyF'");
  });

  it('the HUD toggles Pause from the table, with the pause sheet’s fixed Esc', () => {
    const hud = read('src/ui/TelemetryHudOverlay.ts');
    expect(hud).toContain('pauseKeyToggles(e, e.target, this.paused, this.input.keyAction(e.code))');
    expect(hud).not.toContain("(e.key === 'p' || e.key === 'P')");
  });
});
