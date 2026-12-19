import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { comfortVignetteTarget } from '../src/quest/cockpit/comfort';
import { CabShell } from '../src/quest/cockpit/CabShell';
import {
  cycleVolumeStep,
  DEFAULT_COMFORT_PREFS,
  loadComfortPrefs,
  loadFinaleViewMode,
  qualityRowLabel,
  saveComfortPrefs,
  saveFinaleViewMode,
} from '../src/quest/comfortPrefs';
import { QuestInput, XR_BUTTON, type PadLike } from '../src/quest/input/QuestInput';
import { QUEST_PAGE_TEXT } from '../src/quest/pageText';
import { computeSettingsHitRects, drawSettingsCard } from '../src/quest/panel/cards/settingsCard';
import { stubTextMeasure, UI_BUTTON, validateButtonRects } from '../src/quest/panel/uiKit';
import { applySettingsRow, buildSettingsGroups, SETTINGS_TABS } from '../src/quest/panel/victoryModel';
import { memoryStorage } from '../src/quest/save';
import { resetTuning, TUNING } from '../src/quest/tuning';
import { DEFAULT_GRAPHICS, graphicsForQuality } from '../src/quest/xrGraphics';

function makePad(pressedIndices: readonly number[] = [], axes: readonly [number, number] = [0, 0]): PadLike {
  return {
    axes: [0, 0, axes[0], axes[1]],
    buttons: Array.from({ length: 6 }, (_v, idx) => {
      const down = pressedIndices.includes(idx);
      return { pressed: down, value: down ? 1 : 0 };
    }),
  };
}

function makeFakeCanvasCtx(): { g: CanvasRenderingContext2D; texts: string[] } {
  const texts: string[] = [];
  const grad = { addColorStop() {} };
  const state = { font: '700 38px sans-serif' };
  const g = {
    get font() {
      return state.font;
    },
    set font(v: string) {
      state.font = v;
    },
    fillStyle: '#fff',
    strokeStyle: '#fff',
    lineWidth: 1,
    lineCap: 'round',
    textAlign: 'center',
    textBaseline: 'middle',
    globalAlpha: 1,
    clearRect() {},
    fillRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    arcTo() {},
    quadraticCurveTo() {},
    fill() {},
    stroke() {},
    clip() {},
    save() {},
    restore() {},
    createLinearGradient: () => grad,
    measureText(str: string) {
      const m = /(\d+)\s+(\d+)px/.exec(state.font);
      const weight = m ? Number(m[1]) : 700;
      const px = m ? Number(m[2]) : 38;
      return { width: stubTextMeasure(str, px, weight) };
    },
    fillText(str: string) {
      texts.push(str);
    },
  } as unknown as CanvasRenderingContext2D;
  return { g, texts };
}

afterEach(() => {
  resetTuning();
});

describe('C4: Four-tab Settings card geometry, Quality scales, live wiring, and page parity', () => {
  it('validates >= 96 px height and >= 16 px gaps across 1..6 rows + 4 tabs + Back button and renders at 1.4x', () => {
    for (let rowCount = 1; rowCount <= 6; rowCount++) {
      const rects = computeSettingsHitRects(rowCount);
      expect(rects.length).toBe(rowCount + SETTINGS_TABS.length + 1);
      for (const r of rects) {
        expect(r.h).toBeGreaterThanOrEqual(UI_BUTTON.minHeight);
      }
      expect(validateButtonRects(rects)).toEqual({ ok: true, errors: [] });
    }

    const allGroups = buildSettingsGroups({
      comfort: DEFAULT_COMFORT_PREFS,
      muted: false,
      stageLookLabel: 'Classic',
      includeUnwired: true,
    });
    for (const group of allGroups) {
      const { g, texts } = makeFakeCanvasCtx();
      const rects = drawSettingsCard(g, {
        tab: group.id,
        rows: group.rows,
        selectedIndex: 0,
        textSize: 1.4,
        highContrast: true,
      });
      expect(rects.length).toBe(group.rows.length + SETTINGS_TABS.length + 1);
      expect(texts).toContain('Settings');
      expect(texts).toContain(group.title);
    }
  });

  it('keeps DEFAULT_GRAPHICS unchanged, binds Standard/High to TUNING scales + details, and notes scale applies next VR entry', () => {
    expect(DEFAULT_GRAPHICS).toEqual({ foveation: 1, framebufferScale: 1, detail: 1 });
    expect(TUNING.standardScale.range).toEqual([0.8, 1.0]);
    expect(TUNING.standardScale.default).toBe(1.0);
    expect(TUNING.highScale.default).toBe(1.2);

    expect(graphicsForQuality('standard')).toEqual({ foveation: 1, framebufferScale: 1.0, detail: 1 });
    expect(graphicsForQuality('high')).toEqual({ foveation: 1, framebufferScale: 1.2, detail: 2 });

    // Owner headset override via TUNING (e.g. trying 0.9 on Quest 3S) flows straight into Standard quality.
    TUNING.standardScale.value = 0.9;
    expect(graphicsForQuality('standard').framebufferScale).toBeCloseTo(0.9, 6);
    expect(qualityRowLabel('standard')).toContain('next VR');
    expect(qualityRowLabel('high')).toContain('next VR');
  });

  it('wires Full speed hold vs toggle, Comfort edge off/normal/strong, Glass canopy/porthole, volumes, and Ending across reload', () => {
    // 1. Full speed: hold vs toggle in QuestInput.
    const qi = new QuestInput();
    qi.setView('cab');
    qi.setFullSpeedMode('toggle');
    // Baseline at rest.
    qi.sampleFrame({
      left: makePad(),
      right: makePad(),
      keys: null,
      head: { x: 0, y: 1.2, z: 0 },
      boardCentre: { x: 0, y: 0, z: 0 },
      aim: null,
      dt: 0.016,
    });
    expect(qi.speedTier).not.toBe('full');
    // Press grip -> toggles Full ON and stays ON after grip is released!
    qi.sampleFrame({
      left: makePad([XR_BUTTON.squeeze]),
      right: makePad(),
      keys: null,
      head: { x: 0, y: 1.2, z: 0 },
      boardCentre: { x: 0, y: 0, z: 0 },
      aim: null,
      dt: 0.016,
    });
    expect(qi.speedTier).toBe('full');
    qi.sampleFrame({
      left: makePad(),
      right: makePad(),
      keys: null,
      head: { x: 0, y: 1.2, z: 0 },
      boardCentre: { x: 0, y: 0, z: 0 },
      aim: null,
      dt: 0.016,
    });
    expect(qi.speedTier).toBe('full');
    // Press grip again -> toggles Full OFF!
    qi.sampleFrame({
      left: makePad([XR_BUTTON.squeeze]),
      right: makePad(),
      keys: null,
      head: { x: 0, y: 1.2, z: 0 },
      boardCentre: { x: 0, y: 0, z: 0 },
      aim: null,
      dt: 0.016,
    });
    expect(qi.speedTier).not.toBe('full');

    // Release grip, then toggle Full ON again; switching out of cab view clears toggled Full speed.
    qi.sampleFrame({
      left: makePad(),
      right: makePad(),
      keys: null,
      head: { x: 0, y: 1.2, z: 0 },
      boardCentre: { x: 0, y: 0, z: 0 },
      aim: null,
      dt: 0.016,
    });
    qi.sampleFrame({
      left: makePad([XR_BUTTON.squeeze]),
      right: makePad(),
      keys: null,
      head: { x: 0, y: 1.2, z: 0 },
      boardCentre: { x: 0, y: 0, z: 0 },
      aim: null,
      dt: 0.016,
    });
    expect(qi.speedTier).toBe('full');
    qi.setView('table');
    qi.sampleFrame({
      left: makePad(),
      right: makePad(),
      keys: null,
      head: { x: 0, y: 1.2, z: 0 },
      boardCentre: { x: 0, y: 0, z: 0 },
      aim: null,
      dt: 0.016,
    });
    qi.setView('cab');
    qi.sampleFrame({
      left: makePad(),
      right: makePad(),
      keys: null,
      head: { x: 0, y: 1.2, z: 0 },
      boardCentre: { x: 0, y: 0, z: 0 },
      aim: null,
      dt: 0.016,
    });
    expect(qi.speedTier).not.toBe('full');

    // Under Reduce Motion, activating Ending leaves the stored finale mode untouched.
    const rmEnding = applySettingsRow('ending', {
      comfort: DEFAULT_COMFORT_PREFS,
      muted: false,
      finaleMode: 'lookouts',
      reducedMotion: true,
    });
    expect(rmEnding.finaleMode).toBe('lookouts');

    // 2. Comfort edge: Off = 0, Strong > Normal when moving, 0 when parked.
    expect(comfortVignetteTarget('off', 5.0, 4.5, 9.2, 0.8)).toBe(0);
    expect(comfortVignetteTarget('strong', 0, 4.5, 9.2, 0)).toBe(0);
    const normalMoving = comfortVignetteTarget('normal', 4.5, 4.5, 9.2, 0);
    const strongMoving = comfortVignetteTarget('strong', 4.5, 4.5, 9.2, 0);
    expect(normalMoving).toBeCloseTo(0.5, 5);
    expect(strongMoving).toBeGreaterThan(normalMoving);

    // 3. Cockpit Glass: Canopy vs Porthole live on CabShell.
    const shell = new CabShell();
    expect(shell.glass).toBe('canopy');
    expect(shell.pod.visible).toBe(false);
    shell.setGlass('porthole');
    expect(shell.glass).toBe('porthole');
    expect(shell.pod.visible).toBe(true);
    shell.dispose();

    // 4. Volume cycling + Ending persistence across reload in Quest-prefixed storage.
    expect(cycleVolumeStep(0.35)).toBe(0.5);
    expect(cycleVolumeStep(0.5)).toBe(0.75);
    expect(cycleVolumeStep(0.75)).toBe(1);
    expect(cycleVolumeStep(1)).toBe(0);

    const store = memoryStorage();
    saveComfortPrefs({
      ...DEFAULT_COMFORT_PREFS,
      fullSpeed: 'toggle',
      speed: 'cruise',
      quality: 'high',
      turnMode: 'smooth',
      vignette: 'strong',
      glass: 'porthole',
      haptics: false,
      textSize: 1.4,
      highContrast: true,
      language: 'de',
    }, store);
    saveFinaleViewMode('lookouts', store);

    const reloadedPrefs = loadComfortPrefs(store);
    expect(reloadedPrefs.fullSpeed).toBe('toggle');
    expect(reloadedPrefs.quality).toBe('high');
    expect(reloadedPrefs.vignette).toBe('strong');
    expect(reloadedPrefs.glass).toBe('porthole');
    expect(reloadedPrefs.textSize).toBe(1.4);
    expect(reloadedPrefs.highContrast).toBe(true);
    expect(reloadedPrefs.language).toBe('de');
    expect(loadFinaleViewMode(false, store)).toBe('lookouts');
  });

  it('includes every wired 4-tab setting on quest.html and in QUEST_PAGE_TEXT without losing existing controls', () => {
    const html = readFileSync(join(__dirname, '..', 'quest.html'), 'utf8');
    const requiredIds = [
      'quest-city',
      'quest-hand',
      'quest-one-handed',
      'quest-full-speed',
      'quest-speed',
      'quest-quality',
      'quest-look',
      'quest-turn',
      'quest-vignette',
      'quest-glass',
      'quest-ending',
      'quest-sound-mute',
      'quest-music-vol',
      'quest-sfx-vol',
      'quest-haptics',
      'quest-text-size',
      'quest-high-contrast',
      'quest-captions',
      'quest-language',
      'quest-erase',
    ];
    for (const id of requiredIds) {
      expect(html).toContain(`id="${id}"`);
    }
    const selectors = new Set(QUEST_PAGE_TEXT.map((e) => e.selector));
    expect(selectors.has('#quest-hand-label')).toBe(true);
    expect(selectors.has('#quest-one-handed')).toBe(true);
    expect(selectors.has('#quest-full-speed-label')).toBe(true);
    expect(selectors.has('#quest-quality-label')).toBe(true);
    expect(selectors.has('#quest-vignette-label')).toBe(true);
    expect(selectors.has('#quest-glass-label')).toBe(true);
    expect(selectors.has('#quest-ending-label')).toBe(true);
    expect(selectors.has('#quest-text-size-label')).toBe(true);
    expect(selectors.has('#quest-high-contrast')).toBe(true);
    expect(selectors.has('#quest-captions')).toBe(true);
    expect(selectors.has('#quest-language-label')).toBe(true);
  });
});
