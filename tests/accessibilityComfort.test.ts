import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyTextSize,
  BRUSH_HAPTICS,
  readStageZoom,
  readTextSize,
  readVibrationEnabled,
  STAGE_ZOOM_KEY,
  TEXT_SIZE_KEY,
  TEXT_SIZE_SCALE,
  TEXT_SIZES,
  VIBRATION_KEY,
  writeStageZoom,
  writeTextSize,
  writeVibrationEnabled,
} from '../src/engine/comfortPrefs';
import { EventBus } from '../src/engine/EventBus';
import { InputManager } from '../src/engine/InputManager';
import { SaveSystem } from '../src/engine/persistence/SaveSystem';
import { CompanionHubOverlay, TEXT_SIZE_LABELS } from '../src/ui/CompanionHubOverlay';
import { splitDecorativeEmoji } from '../src/ui/hudHelpers';

// The accessibility pass (December 2026): Text Size and Vibration in Settings, Less Camera Motion
// no longer silencing vibration, the in-app switch reaching every reduced-motion rule, Windows High
// Contrast, and what a screen reader hears.

const ROOT = join(__dirname, '..');
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');
const T0 = 1_700_000_000_000;

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k: string) => data.get(k) ?? null,
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
  };
}

/** `<html>` as far as the text size touches it. */
function fakeRoot() {
  const attrs = new Map<string, string>();
  return {
    attrs,
    setAttribute: (k: string, v: string) => void attrs.set(k, v),
    removeAttribute: (k: string) => void attrs.delete(k),
  };
}

let storage: Storage;
beforeEach(() => {
  storage = memoryStorage();
  vi.stubGlobal('localStorage', storage);
});
afterEach(() => vi.unstubAllGlobals());

describe('Camera zoom (the stage HUD button)', () => {
  it('is 1x until chosen, keeps 1x or 2x on this device, and resets anything else to 1x', () => {
    expect(STAGE_ZOOM_KEY).toBe('mouthlife.stageZoom');
    expect(readStageZoom()).toBe(1);
    writeStageZoom(2);
    expect(storage.getItem(STAGE_ZOOM_KEY)).toBe('2');
    expect(readStageZoom()).toBe(2);
    for (const bad of ['3', '0', '1.5', 'big', '']) {
      storage.setItem(STAGE_ZOOM_KEY, bad);
      expect(readStageZoom(), bad).toBe(1);
    }
    writeStageZoom(7);
    expect(storage.getItem(STAGE_ZOOM_KEY)).toBe('1');
  });

  it('sits beside Pause with the translated "Camera zoom" as its spoken name', () => {
    const hud = read('src/ui/TelemetryHudOverlay.ts');
    const nav = hud.slice(hud.indexOf('<div class="hud-nav">'), hud.indexOf('<div class="row-wrap hud-telemetry-pills">'));
    expect(nav.indexOf('id="btn-hud-pause"')).toBeLessThan(nav.indexOf('id="btn-hud-zoom"'));
    expect(nav).toContain('aria-labelledby="hud-zoom-name hud-zoom-level"');
    expect(nav).toContain('<span id="hud-zoom-name" class="sr-only">Camera zoom</span>');
    expect(JSON.parse(read('src/i18n/strings.en.json'))).toContain('Camera zoom');
  });
});

describe('Text Size', () => {
  it('is Standard until chosen, and ignores anything it does not know', () => {
    expect(readTextSize()).toBe('standard');
    storage.setItem(TEXT_SIZE_KEY, 'huge');
    expect(readTextSize()).toBe('standard');
  });

  it('is kept on this device and put on <html> for the stylesheet', () => {
    const root = fakeRoot();
    vi.stubGlobal('document', { documentElement: root });
    writeTextSize('larger');
    expect(storage.getItem(TEXT_SIZE_KEY)).toBe('larger');
    expect(readTextSize()).toBe('larger');
    expect(root.attrs.get('data-text-size')).toBe('larger');
    writeTextSize('large');
    expect(root.attrs.get('data-text-size')).toBe('large');
    // Standard is the page as it always was: no attribute, nothing stored
    writeTextSize('standard');
    expect(root.attrs.has('data-text-size')).toBe(false);
    expect(storage.getItem(TEXT_SIZE_KEY)).toBeNull();
  });

  it('applies at launch from what was stored', () => {
    storage.setItem(TEXT_SIZE_KEY, 'large');
    const root = fakeRoot();
    applyTextSize(readTextSize(), root as unknown as HTMLElement);
    expect(root.attrs.get('data-text-size')).toBe('large');
    expect(read('src/main.ts')).toMatch(/applyTextSize\(readTextSize\(\)\)/);
  });

  it('scales every rem by the same steps the stylesheet uses: 100%, 125%, 150%', () => {
    const css = read('src/styles/main.css');
    expect(TEXT_SIZES).toEqual(['standard', 'large', 'larger']);
    // the root's size is the base (the browser's, or a big monitor's) times the setting's scale
    expect(css).toMatch(/html \{\s*font-size: calc\(var\(--ml-base-font, 100%\) \* var\(--ml-text-scale, 1\)\);/);
    for (const size of ['large', 'larger'] as const) {
      const rule = new RegExp(`html\\[data-text-size='${size}'\\]\\s*\\{\\s*--ml-text-scale:\\s*${TEXT_SIZE_SCALE[size]};`);
      expect(css).toMatch(rule);
    }
    // the big monitors set the base, so a chosen size still adds to it
    expect(css).not.toMatch(/html \{\s*font-size: \d+px;/);
    expect(css).toMatch(/html \{\s*--ml-base-font: 18px;/);
  });
});

describe('Vibration', () => {
  it('is on until switched off, and kept on this device', () => {
    expect(readVibrationEnabled()).toBe(true);
    writeVibrationEnabled(false);
    expect(storage.getItem(VIBRATION_KEY)).toBe('0');
    expect(readVibrationEnabled()).toBe(false);
    writeVibrationEnabled(true);
    expect(readVibrationEnabled()).toBe(true);
  });

  it('decides controller rumble and phone haptics, at the one place both go through', () => {
    const played: number[][] = [];
    const host = { gamepad: { rumble: (k: number, ms: number) => played.push([k, ms]) } };
    InputManager.prototype.rumble.call(host as unknown as InputManager, 0.5, 100);
    expect(played).toEqual([[0.5, 100]]);
    writeVibrationEnabled(false);
    InputManager.prototype.rumble.call(host as unknown as InputManager, 0.9, 220);
    expect(played).toHaveLength(1);
  });

  it('is no longer switched off by Less Camera Motion: that only skips the freeze-frame', () => {
    const main = read('src/main.ts');
    const punch = /const punch = \([^)]*\): void => \{([\s\S]*?)\n  \};/.exec(main)?.[1] ?? '';
    expect(punch).toContain('if (!sceneMgr.isReducedMotion()) clock.requestHitStop(hitStopSec);');
    expect(punch).toMatch(/^\s*input\.rumble\(rumble01, rumbleMs\);/m);
    expect(punch).not.toMatch(/return;/);
  });

  it('gives the 2-Min Brush three distinct pulses, light to firm', () => {
    expect(BRUSH_HAPTICS.quadrant.durationMs).toBeLessThan(BRUSH_HAPTICS.stage.durationMs);
    expect(BRUSH_HAPTICS.stage.durationMs).toBeLessThan(BRUSH_HAPTICS.done.durationMs);
    expect(read('src/main.ts')).toMatch(/onHapticCue: \(cue\) => input\.rumble\(BRUSH_HAPTICS\[cue\]/);
  });
});

describe('Settings: Accessibility & Comfort', () => {
  function sheet(state: { vibration: boolean; textSize: 'standard' | 'large' | 'larger' }): string {
    const data = new Map<string, string>();
    const saveSys = new SaveSystem(new EventBus(), { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) });
    saveSys.load(T0);
    const actions = { isMuted: () => false, isVibrationOn: () => state.vibration, getTextSize: () => state.textSize };
    const hub = new CompanionHubOverlay(
      new EventBus(),
      saveSys,
      actions as unknown as ConstructorParameters<typeof CompanionHubOverlay>[2]
    ) as unknown as { activeModal: string; buildModalHtml(): string };
    hub.activeModal = 'profile';
    return hub.buildModalHtml();
  }

  it('has a Vibration switch that says its state in words', () => {
    const on = sheet({ vibration: true, textSize: 'standard' });
    expect(on).toMatch(/<span id="lbl-vibration"[^>]*>Vibration<\/span>/);
    expect(on).toMatch(/id="btn-toggle-vibration"[\s\S]*?aria-labelledby="lbl-vibration"[\s\S]*?aria-pressed="true"[\s\S]*?✓ On/);
    const off = sheet({ vibration: false, textSize: 'standard' });
    expect(off).toMatch(/id="btn-toggle-vibration"[\s\S]*?aria-pressed="false"[\s\S]*?Off\s*<\/button>/);
  });

  it('offers Standard, Large and Larger as a labelled group, the chosen one pressed', () => {
    const html = sheet({ vibration: true, textSize: 'large' });
    expect(html).toMatch(/<span id="lbl-text-size"[^>]*>Text Size<\/span>/);
    expect(html).toContain('role="group" aria-labelledby="lbl-text-size"');
    for (const size of TEXT_SIZES) {
      const button = new RegExp(`data-text-size="${size}"\\s*aria-pressed="${size === 'large' ? 'true' : 'false'}"\\s*>${TEXT_SIZE_LABELS[size]}</button>`);
      expect(html).toMatch(button);
    }
  });

  it('every new word is in the English list and translated in every language', () => {
    const en: string[] = JSON.parse(read('src/i18n/strings.en.json'));
    const words = ['Vibration', 'Text Size', ...Object.values(TEXT_SIZE_LABELS), '3D view of the teeth'];
    for (const w of words) expect(en, w).toContain(w);
    for (const lang of ['de', 'es', 'fr', 'ja', 'ko', 'pt', 'zh', 'zh-Hant', 'zh-HK']) {
      const catalog: Record<string, string> = JSON.parse(read(`src/i18n/locales/${lang}.json`));
      for (const w of words) expect(catalog[w], `${lang}: ${w}`).toBeTruthy();
    }
  });
});

// ---------------------------------------------------------------- the stylesheets

/** Every selector in a stylesheet (each one of a list, whitespace collapsed), at any depth. */
function selectorsIn(css: string): Set<string> {
  const out = new Set<string>();
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let start = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '{') {
      const prelude = src.slice(start, i).trim();
      if (!prelude.startsWith('@')) for (const s of prelude.split(',')) out.add(s.replace(/\s+/g, ' ').trim());
      start = i + 1;
    } else if (c === '}' || c === ';') {
      start = i + 1;
    }
  }
  return out;
}

/** The selectors inside each `@media (... prefers-reduced-motion: reduce ...)` block. */
function reducedMotionSelectors(css: string): string[] {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const found: string[] = [];
  for (const m of src.matchAll(/@media[^{]*prefers-reduced-motion:\s*reduce[^{]*\{/g)) {
    let depth = 1;
    let i = (m.index ?? 0) + m[0].length;
    const bodyStart = i;
    while (depth > 0 && i < src.length) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') depth--;
      i++;
    }
    found.push(...selectorsIn(src.slice(bodyStart, i - 1)));
  }
  return found;
}

describe('Less Camera Motion reaches every rule the system’s Reduce Motion does', () => {
  it.each(['src/styles/main.css', 'src/styles/tutorial.css', 'src/styles/controls.css'])('%s', (file) => {
    const css = read(file);
    const all = selectorsIn(css);
    const missing = reducedMotionSelectors(css).filter((s) => !all.has(`.reduced-motion ${s}`));
    expect(missing).toEqual([]);
  });

  it('finds the rules it checks (the ones the audit found leaking among them)', () => {
    const found = reducedMotionSelectors(read('src/styles/main.css'));
    for (const s of ['.btn', '.zone-fill', '#pacer-card', '.steer-halo', '.finale-line', '.finale-credit']) expect(found).toContain(s);
    expect(reducedMotionSelectors(read('src/styles/tutorial.css'))).toContain('.tut-frame');
  });

  it('the in-app switch is the class on <html> that SceneManager sets', () => {
    expect(read('src/engine/render/SceneManager.ts')).toContain("document.documentElement.classList.toggle('reduced-motion', this.reducedMotion)");
  });
});

describe('Windows High Contrast (forced colours)', () => {
  const css = read('src/styles/main.css');
  const block = /@media \(forced-colors: active\) \{([\s\S]*)\}\s*$/.exec(css)?.[1] ?? '';

  it('keeps every bar fill, filled week dot and pressed button in system colours', () => {
    expect(block).not.toBe('');
    const selectors = selectorsIn(block);
    for (const s of ['.clean-progress-inner', '.zone-fill', '.mini-meter-fill', '.brush-day i.on', ".btn[aria-pressed='true']", '.btn-primary', '.skin-swatch']) {
      expect(selectors, s).toContain(s);
    }
    expect(block).toMatch(/\.brush-day i\.on \{\s*forced-color-adjust: none;\s*background: Highlight;/);
    expect(block).toMatch(/\.brush-day i \{\s*border-color: CanvasText;/);
    expect(block).toMatch(/background: Highlight !important;\s*color: HighlightText !important;/);
    // tracks and cards keep an edge
    for (const s of ['.clean-progress-outer:not(.zone-bar)', '.zone-seg', '.mini-meter-bar', '.glass-card', '.modal-sheet']) {
      expect(selectors, s).toContain(s);
    }
  });
});

describe('the week: brushed and not brushed differ by more than colour', () => {
  it('an empty day is a ring of white at 55% (as in the app), a brushed one a filled dot', () => {
    const css = read('src/styles/main.css');
    expect(css).toMatch(/\.brush-day i \{[^}]*border: 1\.5px solid rgba\(255, 255, 255, 0\.55\);/);
    expect(css).toMatch(/\.brush-day i\.on \{[^}]*background: #5eead4;/);
  });
});

describe('what a screen reader hears', () => {
  it('the 3D view is a picture with a short translated name', () => {
    const main = read('src/main.ts');
    expect(main).toContain("canvas.setAttribute('role', 'img');");
    expect(main).toContain("canvas.setAttribute('aria-label', '3D view of the teeth');");
    expect(read('index.html')).toContain('<canvas id="mouthlife-canvas" role="img" aria-label="3D view of the teeth"></canvas>');
  });

  it('the drag-only thumb pad is hidden from it (the keyboard and a controller move too)', () => {
    const hud = read('src/ui/TelemetryHudOverlay.ts');
    expect(hud).toMatch(/<div id="pad-move" class="virtual-pad ui-interactive" aria-hidden="true">/);
  });

  it('emoji in toasts and banners are split out to be hidden, the words kept in order', () => {
    expect(splitDecorativeEmoji('🌊 Toronto sealed with fluoride!')).toEqual([
      { text: '🌊', emoji: true },
      { text: ' Toronto sealed with fluoride!', emoji: false },
    ]);
    expect(splitDecorativeEmoji('Clean glowing rings to charge 🌊 Surge (+30%)')).toEqual([
      { text: 'Clean glowing rings to charge ', emoji: false },
      { text: '🌊', emoji: true },
      { text: ' Surge (+30%)', emoji: false },
    ]);
    // variation selectors and joined emoji stay one piece; plain symbols and numbers are words
    expect(splitDecorativeEmoji('🛡️ Pulp held at 50%')[0]).toEqual({ text: '🛡️', emoji: true });
    expect(splitDecorativeEmoji('👩‍🔬 Lab')[0]).toEqual({ text: '👩‍🔬', emoji: true });
    expect(splitDecorativeEmoji('+100 F⁻ · 2:00')).toEqual([{ text: '+100 F⁻ · 2:00', emoji: false }]);
    expect(splitDecorativeEmoji('')).toEqual([]);
  });

  it('the HUD toast and the Home banner use it', () => {
    expect(read('src/ui/TelemetryHudOverlay.ts')).toContain('setTextHidingEmoji(this.toastEl,');
    const hub = read('src/ui/CompanionHubOverlay.ts');
    expect(hub).toContain('class="hub-status-banner" data-no-translate>${this.statusBannerHtml()}');
    expect(hub).toContain("icon.setAttribute('aria-hidden', 'true');");
  });
});
