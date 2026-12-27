// Every text the four VR cards draw, in the box the card itself draws it in.
//
// The cards are drawn for real here (Victory, Cities, Pause, Settings) in every language and at every
// text size, onto a canvas whose measureText is the unit tests' stub measure. The UI kit's three text
// entry points are wrapped so each call is seen with the very rectangle the card passed: no size in
// this file is copied from a card. A text "fits" when fitText says so: at 32 px or more, uncut, inside
// its box (a pill's box is the pill less its padding).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { UPGRADE_CATALOG } from '../src/config/upgrades';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { cityChoices } from '../src/quest/cities';
import { DEFAULT_COMFORT_PREFS, type QuestComfortPrefs, type TextSizePref } from '../src/quest/comfortPrefs';
import { getVrLanguage, setVrLanguage, vrT } from '../src/quest/i18n/vrText';
import { controlNames } from '../src/quest/input/controlLabels';
import { drawCitiesCard } from '../src/quest/panel/cards/citiesCard';
import { buildPauseButtons, drawPauseCard } from '../src/quest/panel/cards/pauseCard';
import { drawSettingsCard } from '../src/quest/panel/cards/settingsCard';
import { drawVictoryCard } from '../src/quest/panel/cards/victoryCard';
import { splitWordsOf } from './support/splitWords';
import { stubTextMeasure, UI_CARD, UI_TYPE, uiPillTextRect, type FittedText, type UiRect } from '../src/quest/panel/uiKit';
import {
  applySettingsRow,
  buildCityPickerItems,
  buildSettingsTabRows,
  buildVictoryViewModel,
  SETTINGS_TABS,
  VICTORY_VIEWS,
  type SettingsMutationState,
} from '../src/quest/panel/victoryModel';
import type { QuestMissionReport } from '../src/quest/run';
import { CARD_SLOTS } from './support/questCardSlots';
import { stageLookLabel } from '../src/quest/stageLook';

interface Seen {
  /** 'text' is a card's own fitText call, 'pill' and 'button' the kit's drawn shapes. */
  readonly kind: 'text' | 'pill' | 'button';
  readonly text: string;
  /** The box the text was fitted into. */
  readonly box: UiRect;
  /** The shape a neighbour must stay clear of (the pill or button itself; for plain text, its box). */
  readonly outer: UiRect;
  readonly fit: FittedText;
}

const seen = vi.hoisted(() => ({ list: [] as unknown[] }));

vi.mock('../src/quest/panel/uiKit', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/quest/panel/uiKit')>();
  const fitText: typeof real.fitText = (text, box, opts, measure) => {
    const fit = real.fitText(text, box, opts, measure);
    seen.list.push({ kind: 'text', text, box, outer: box, fit });
    return fit;
  };
  const drawUiPill: typeof real.drawUiPill = (g, rect, label, palette, opts) => {
    const fit = real.drawUiPill(g, rect, label, palette, opts);
    seen.list.push({ kind: 'pill', text: label, box: real.uiPillTextRect(rect, opts?.leadingStar), outer: rect, fit });
    return fit;
  };
  const drawUiButton: typeof real.drawUiButton = (g, rect, palette, opts) => {
    const res = real.drawUiButton(g, rect, palette, opts);
    seen.list.push({ kind: 'button', text: opts.label, box: real.uiButtonLabelRect(rect, res.valueFit !== null), outer: rect, fit: res.labelFit });
    if (res.valueFit) seen.list.push({ kind: 'button', text: opts.value ?? '', box: real.uiButtonValueRect(rect), outer: rect, fit: res.valueFit });
    return res;
  };
  return { ...real, fitText, drawUiPill, drawUiButton };
});

const LANGUAGES = ['en', 'de', 'es', 'fr', 'ja', 'ko', 'pt', 'zh', 'zh-HK', 'zh-Hant'] as const;
const TEXT_SIZES: readonly TextSizePref[] = [1, 1.2, 1.4];

/** A 2D context that draws nothing and measures text as `stubTextMeasure` does, from the font it was given. */
function stubCanvas(): CanvasRenderingContext2D {
  const state: Record<string, unknown> & { font: string } = {
    font: '700 32px sans-serif',
    measureText(s: string) {
      const m = /^(\d+)\s+(\d+(?:\.\d+)?)px/.exec(state.font);
      if (!m) throw new Error(`unreadable font "${state.font}"`);
      return { width: stubTextMeasure(s, Number(m[2]), Number(m[1])) };
    },
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    createRadialGradient: () => ({ addColorStop: () => undefined }),
  };
  return new Proxy(state, {
    get: (target, prop) => (prop in target ? target[prop as string] : () => undefined),
    set: (target, prop, value) => {
      target[prop as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

const CITIES = cityChoices();
const CAMPAIGN = CITIES.filter((c) => c.id !== 'pulp_rescue');
const GRADES = ['FLUORAPATITE_GOLD', 'S', 'A', 'B', 'C'] as const;
const UPGRADE_NAMES = UPGRADE_CATALOG.map((u) => u.name);

function report(over: Partial<QuestMissionReport> & { grade?: (typeof GRADES)[number] }): QuestMissionReport {
  const { grade = 'S', ...rest } = over;
  return {
    worldId: 'world_1',
    mode: 'ARCADE',
    won: true,
    nextWorldId: 'world_2',
    bonusRescueIons: 0,
    newBest: false,
    campaignMastered: false,
    justMastered: false,
    unlockedHistoryNoteId: null,
    unlockedUpgradeNames: [],
    breakdown: {
      restorationPts: 5000,
      techniquePts: 3500,
      ecologyPts: 2500,
      parTimePts: 2700,
      totalScore: 13700,
      grade,
      cleanlinessPct: 100,
      sitesRestored: 10,
      sitesTotal: 10,
      elapsedSec: 755,
      ionsEarned: 135,
    },
    ...rest,
  } as QuestMissionReport;
}

/** Every shape of report a run can hand the Victory card, with the notes and upgrades the game really has. */
function victoryReports(): { name: string; cityId: string; report: QuestMissionReport }[] {
  const out: { name: string; cityId: string; report: QuestMissionReport }[] = [];
  CAMPAIGN.forEach((c, i) => {
    const next = CAMPAIGN[i + 1]?.id ?? CAMPAIGN[0].id;
    // A first clear unlocks the city's own field note (the cartridge lists it).
    out.push({
      name: `first clear ${c.id}`,
      cityId: c.id,
      report: report({ worldId: c.id, nextWorldId: next, newBest: true, unlockedHistoryNoteId: c.cartridge.historyNoteIds[0] ?? null }),
    });
    out.push({ name: `replay ${c.id}`, cityId: c.id, report: report({ worldId: c.id, nextWorldId: next }) });
    out.push({
      name: `mastered ${c.id}`,
      cityId: c.id,
      report: report({ worldId: c.id, nextWorldId: null, campaignMastered: true, justMastered: true }),
    });
    out.push({ name: `rush ${c.id}`, cityId: c.id, report: report({ worldId: c.id, acidRush: true }) });
  });
  for (const nextWorldId of ['world_6', 'world_8', 'world_7']) {
    out.push({
      name: `campaign invitation to ${nextWorldId}`,
      cityId: 'world_5',
      report: report({ worldId: 'world_5', nextWorldId, campaignMastered: true, justMastered: true }),
    });
  }
  for (const grade of GRADES) {
    out.push({ name: `grade ${grade}`, cityId: 'world_1', report: report({ grade }) });
    out.push({ name: `rush grade ${grade}`, cityId: 'world_1', report: report({ grade, acidRush: true }) });
  }
  out.push({ name: 'rush unsaved', cityId: 'world_1', report: report({ acidRush: true, rushSaveFailed: true }) });
  // One upgrade, and each set of three (the card names three at most).
  for (const name of UPGRADE_NAMES) {
    out.push({ name: `upgrade ${name}`, cityId: 'world_2', report: report({ worldId: 'world_2', unlockedUpgradeNames: [name] }) });
    out.push({
      name: `upgrades without ${name}`,
      cityId: 'world_2',
      report: report({ worldId: 'world_2', unlockedUpgradeNames: UPGRADE_NAMES.filter((n) => n !== name) }),
    });
  }
  out.push({
    name: 'pulp won',
    cityId: 'pulp_rescue',
    report: report({ worldId: 'pulp_rescue', mode: 'PULP_RESCUE', won: true, nextWorldId: null, bonusRescueIons: 60 }),
  });
  out.push({
    name: 'pulp lost',
    cityId: 'pulp_rescue',
    report: report({ worldId: 'pulp_rescue', mode: 'PULP_RESCUE', won: false, nextWorldId: null, bonusRescueIons: 20 }),
  });
  return out;
}

/** The All-Cities card's summary line, as overlayController.ts writes it (the test below checks the wording is still there). */
const CITIES_SUMMARY = {
  some: (earned: number, pristine: number) =>
    `Starlight Sparkle: ${earned}/5 Cusps • ${pristine} Pristine`,
  none: (earned: number) => `Starlight Sparkle: ${earned}/5 Cusps Shining`,
  fresh: '5 campaign cities • 3 bonus cities • Pulp Rescue',
};

const NAME_SETS = [
  controlNames({ hand: 'right', oneHanded: false }),
  controlNames({ hand: 'left', oneHanded: false }),
  controlNames({ hand: 'right', oneHanded: true }),
  controlNames({ hand: 'left', oneHanded: true }),
  controlNames({ hand: 'right', oneHanded: false, inputKind: 'hands' }),
  controlNames({ hand: 'left', oneHanded: false, inputKind: 'hands' }),
  controlNames({ hand: 'right', oneHanded: false, inputKind: 'gaze' }),
];

interface Tally {
  draws: number;
  texts: number;
  /** key -> readable line, one per card, box, language and text. */
  misfits: Map<string, string>;
  overlaps: Set<string>;
  outside: Set<string>;
  /** Per card: each English text drawn, with the least width and height of the boxes it was drawn in. */
  shownByCard: Map<string, Map<string, { w: number; h: number }>>;
}

const tally: Tally = { draws: 0, texts: 0, misfits: new Map(), overlaps: new Set(), outside: new Set(), shownByCard: new Map() };

/** Every word a drawn text breaks in the middle: one line per card, box, language, text size and word. */
const splitWords = new Set<string>();
let drawnTextSize: TextSizePref = 1;

function overlap(a: UiRect, b: UiRect): boolean {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0.5 && h > 0.5;
}

const rectText = (r: UiRect) => `${r.x},${r.y} ${r.w}x${r.h}`;

const inside = (a: UiRect, b: UiRect) =>
  a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.w <= b.x + b.w + 0.5 && a.y + a.h <= b.y + b.h + 0.5;

/** Runs one card draw (it returns the card's hit boxes) and files what it drew. */
function drawn(card: string, lang: string, draw: () => UiRect[]): void {
  seen.list.length = 0;
  const hitRects = draw();
  const list = seen.list as Seen[];
  tally.draws++;
  tally.texts += list.length;
  let shown = tally.shownByCard.get(card);
  if (!shown) tally.shownByCard.set(card, (shown = new Map()));
  const inset = UI_CARD.shellInset;
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (lang === 'en') {
      const least = shown.get(s.text);
      if (!least) shown.set(s.text, { w: s.box.w, h: s.box.h });
      else {
        least.w = Math.min(least.w, s.box.w);
        least.h = Math.min(least.h, s.box.h);
      }
    }
    for (const word of splitWordsOf(s.text, s.fit.lines)) {
      splitWords.add(`${card} ${s.kind} ${s.box.w}x${s.box.h} [${lang}] x${drawnTextSize} ${s.fit.fontPx}px "${word}"`);
    }
    const tall = s.fit.totalHeightPx;
    if (!s.fit.fits || s.fit.fontPx < UI_TYPE.floor || s.fit.widestPx > s.box.w + 0.5 || tall > s.box.h + 0.5) {
      const key = `${card}|${s.kind}|${s.box.w}x${s.box.h}|${lang}|${s.text}`;
      if (!tally.misfits.has(key)) {
        tally.misfits.set(
          key,
          `${card} ${s.kind} ${s.box.w}x${s.box.h} [${lang}] "${s.text}": ${s.fit.lines.length} line(s) of ${s.fit.fontPx}px, ${Math.round(s.fit.widestPx)}px wide, ${tall}px high`,
        );
      }
    }
    const o = s.outer;
    if (o.x < inset || o.y < inset || o.x + o.w > UI_CARD.px - inset || o.y + o.h > UI_CARD.py - inset) {
      tally.outside.add(`${card} ${s.kind} at ${rectText(o)}`);
    }
    // A tile, tab or button owns its box: a text is drawn wholly inside one or clear of it.
    for (const hit of hitRects) {
      if (overlap(o, hit) && !inside(o, hit)) tally.overlaps.add(`${card}: ${s.kind} at ${rectText(o)} crosses the hit box at ${rectText(hit)}`);
    }
    for (let j = i + 1; j < list.length; j++) {
      const t = list[j];
      // A button's label and its value share the button; they are told apart inside drawUiButton.
      if (s.outer === t.outer) continue;
      if (overlap(o, t.outer)) tally.overlaps.add(`${card}: ${s.kind} at ${rectText(o)} and ${t.kind} at ${rectText(t.outer)}`);
    }
  }
}

function drawAllCards(lang: string, textSize: TextSizePref, g: CanvasRenderingContext2D): void {
  const highContrast = false;

  // ---- Victory ----
  const contexts = [
    { inCab: true, finishes: ['pristine', 'pristine', 'polished', 'clean', 'empty'], canWatch: true, home: true, flow: 128 },
    { inCab: false, finishes: ['clean', 'empty', 'empty', 'empty', 'empty'], canWatch: false, home: false, flow: 0 },
    { inCab: true, finishes: undefined, canWatch: true, home: false, flow: 7 },
  ] as const;
  for (const r of victoryReports()) {
    const city = CITIES.find((c) => c.id === r.cityId)!;
    for (const ctx of contexts) {
      const vm = buildVictoryViewModel(r.report, city, CITIES, ctx.inCab, true, ctx.finishes as never, ctx.canWatch, NAME_SETS[0], ctx.home, ctx.flow);
      const base = { vm, selectedIndex: 0, reveal01: 1, litStars: vm.starCount, textSize, highContrast };
      for (const view of VICTORY_VIEWS) {
        for (const armProgress of [1, 0.4]) {
          for (const hasTrophyBeside of view === 'fact' ? [false, true] : [false]) {
            drawn('victory', lang, () => drawVictoryCard(g, { ...base, view, moreOpen: false, armProgress, hasTrophyBeside }));
          }
        }
      }
      for (const names of NAME_SETS) {
        drawn('victory', lang, () =>
          drawVictoryCard(g, { ...base, view: 'result', moreOpen: true, armProgress: 1, hasTrophyBeside: false, controlNames: names }),
        );
      }
    }
  }

  // The main card's footer changes with what is in the player's hands, not with the report.
  const sample = victoryReports()[0];
  const sampleCity = CITIES.find((c) => c.id === sample.cityId)!;
  for (const names of NAME_SETS) {
    const vm = buildVictoryViewModel(sample.report, sampleCity, CITIES, true, true, undefined, false, names);
    for (const view of VICTORY_VIEWS) {
      drawn('victory', lang, () =>
        drawVictoryCard(g, {
          vm, view, moreOpen: false, armProgress: 1, selectedIndex: 0, reveal01: 1, litStars: vm.starCount,
          hasTrophyBeside: false, textSize, highContrast, controlNames: names,
        }),
      );
    }
  }

  // ---- Cities ----
  const saves = [
    { grades: [] as string[], pulp: false, summary: CITIES_SUMMARY.fresh },
    { grades: ['FLUORAPATITE_GOLD', 'S', 'C'], pulp: false, summary: CITIES_SUMMARY.some(3, 1) },
    { grades: ['A', 'B'], pulp: false, summary: CITIES_SUMMARY.none(2) },
    { grades: ['FLUORAPATITE_GOLD', 'FLUORAPATITE_GOLD', 'FLUORAPATITE_GOLD', 'FLUORAPATITE_GOLD', 'FLUORAPATITE_GOLD'], pulp: true, summary: CITIES_SUMMARY.some(5, 5) },
  ];
  for (const s of saves) {
    const save = createDefaultSave(0);
    const worlds = save.worlds as unknown as Record<string, Record<string, unknown>>;
    s.grades.forEach((grade, i) => {
      worlds[CAMPAIGN[i].id] = { ...worlds[CAMPAIGN[i].id], unlocked: true, completed: true, bestGrade: grade };
    });
    if (s.pulp) worlds.pulp_rescue = { ...worlds.pulp_rescue, unlocked: true, completed: true };
    for (const current of CITIES) {
      const items = buildCityPickerItems(CITIES, save, current.id);
      for (const names of NAME_SETS) {
        drawn('cities', lang, () =>
          drawCitiesCard(g, { items, sparkleSummary: s.summary, selectedIndex: 0, textSize, highContrast, controlNames: names }),
        );
      }
    }
  }

  // ---- Pause ----
  const pauseShapes = [
    {},
    { homeAvailable: true },
    { oneHandedOffer: true, homeAvailable: true },
    { oneHandedOffer: true, skipTipsAvailable: true, homeAvailable: true },
    { confirmRestart: true },
  ];
  for (const c of CITIES) {
    for (const shape of pauseShapes) {
      for (const names of NAME_SETS) {
        drawn('pause', lang, () =>
          drawPauseCard(g, {
            cityId: c.id,
            cityTitle: c.cartridge.title,
            buttons: buildPauseButtons(shape),
            confirmRestart: Boolean((shape as { confirmRestart?: boolean }).confirmRestart),
            selectedIndex: 0,
            textSize,
            highContrast,
            controlNames: names,
          }),
        );
      }
    }
  }

  // ---- Settings: each tab, and each row stepped through its values ----
  const looks = [stageLookLabel('classic'), stageLookLabel('museum'), `${stageLookLabel('museum')} (next visit)`, undefined];
  for (const tab of SETTINGS_TABS) {
    const start: SettingsMutationState = {
      comfort: { ...DEFAULT_COMFORT_PREFS } as QuestComfortPrefs,
      muted: false,
      musicVolume: 0.35,
      sfxVolume: 0.65,
      musicSource: 'songs',
      finaleMode: 'ride',
      reducedMotion: false,
    };
    const show = (state: SettingsMutationState, look: string | undefined, names = NAME_SETS[0]) => {
      const rows = buildSettingsTabRows(tab, { ...state, currentCityLabel: CITIES[3].label, stageLookLabel: look });
      drawn('settings', lang, () => drawSettingsCard(g, { tab, rows, selectedIndex: 0, textSize, highContrast, controlNames: names }));
      return rows;
    };
    const rows = show(start, looks[0]);
    for (const look of looks) show(start, look);
    for (const names of NAME_SETS) show(start, looks[0], names);
    show({ ...start, muted: true, musicSource: 'offline', reducedMotion: true }, looks[1]);
    for (const row of rows) {
      let state = start;
      for (let step = 0; step < 12; step++) {
        const next = applySettingsRow(row.id, state);
        state = { ...state, comfort: next.comfort, muted: next.muted, musicVolume: next.musicVolume, sfxVolume: next.sfxVolume, finaleMode: next.finaleMode };
        show(state, looks[0]);
      }
    }
  }
}

describe('VR cards: every drawn text in its drawn box', () => {
  beforeAll(async () => {
    const g = stubCanvas();
    for (const lang of LANGUAGES) {
      await setVrLanguage(lang);
      if (getVrLanguage() !== lang) throw new Error(`the ${lang} pack did not load`);
      for (const textSize of TEXT_SIZES) {
        drawnTextSize = textSize;
        drawAllCards(lang, textSize, g);
      }
    }
    await setVrLanguage('en');
  }, 120_000);

  afterAll(async () => {
    await setVrLanguage('en');
  });

  it('measures text as the unit tests do', () => {
    const g = stubCanvas();
    g.font = '800 45px system-ui, sans-serif';
    expect(g.measureText('Rescue Mode • 救助').width).toBe(stubTextMeasure('Rescue Mode • 救助', 45, 800));
  });

  it('drew every card in every language and text size, with the statuses and badges a player can meet', () => {
    expect(tally.draws).toBeGreaterThan(LANGUAGES.length * TEXT_SIZES.length * 1000);
    expect(tally.texts).toBeGreaterThan(tally.draws * 8);
    const cities = tally.shownByCard.get('cities')!;
    for (const status of ['Pristine', 'Polished', '✓ Clean', 'Ready', '✓ Rescued', 'Rescue Mode', 'HERE']) {
      expect(cities.has(status), status).toBe(true);
    }
    const victory = tally.shownByCard.get('victory')!;
    for (const badge of [
      '✓ ALL 5 ARCHES RESTORED',
      '✓ PULP PROTECTED',
      'SAFE PATCH APPLIED',
      '✓ ARCH RESTORED',
      'Progress will not be saved.',
      'FIELD NOTE UNLOCKED',
      'DENTAL PEARL',
      'Fluoride Gold',
      'Stabilized',
      '★ NEW BEST SCORE!',
    ]) {
      expect(victory.has(badge), badge).toBe(true);
    }
    const pause = tally.shownByCard.get('pause')!;
    for (const c of CITIES) expect(pause.has(c.cartridge.title), c.cartridge.title).toBe(true);
    expect(tally.shownByCard.get('settings')!.size).toBeGreaterThan(40);
  });

  it('writes the All-Cities summary with the wording drawn here', () => {
    const src = readFileSync(join(__dirname, '..', 'src/quest/panel/overlayController.ts'), 'utf8');
    expect(src).toContain('`Starlight Sparkle: ${earned}/5 Cusps • ${pristine} Pristine`');
    expect(src).toContain('`Starlight Sparkle: ${earned}/5 Cusps Shining`');
    expect(src).toContain(`'${CITIES_SUMMARY.fresh}'`);
    expect(vrT(CITIES_SUMMARY.fresh)).toBe(CITIES_SUMMARY.fresh);
  });

  it('fits every text in its drawn box at 32 px or more, in every language', () => {
    expect([...tally.misfits.values()].sort()).toEqual([]);
  });

  it('splits no word', () => {
    expect([...splitWords].sort()).toEqual([]);
  });

  it('keeps every text box, pill and button clear of its neighbours and inside the card', () => {
    expect([...tally.overlaps].sort()).toEqual([]);
    expect([...tally.outside].sort()).toEqual([]);
  });

  it('holds the UI kit test to the drawn boxes: no slot in its table is larger than a box the card draws that text in', () => {
    const tooBig: string[] = [];
    for (const slot of CARD_SLOTS) {
      const shown = tally.shownByCard.get(slot.card)!;
      let matched = 0;
      for (const key of slot.keys) {
        const box = shown.get(key);
        if (!box) continue;
        matched++;
        if (slot.w > box.w || slot.h > box.h) tooBig.push(`${slot.card}.${slot.slot} ${slot.w}x${slot.h} > drawn ${box.w}x${box.h} ("${key}")`);
      }
      if (matched === 0) tooBig.push(`${slot.card}.${slot.slot}: none of its texts is drawn by the card`);
    }
    expect(tooBig).toEqual([]);
  });

  it('gives a pill two lines at the 32 px floor once it is 76 px high', () => {
    const twoLines = UI_TYPE.floor + Math.round(UI_TYPE.floor * 1.13);
    expect(uiPillTextRect({ x: 0, y: 0, w: 300, h: 76 }).h).toBe(twoLines);
    expect(uiPillTextRect({ x: 0, y: 0, w: 300, h: 76 }, true).w).toBeLessThan(uiPillTextRect({ x: 0, y: 0, w: 300, h: 76 }).w);
  });
});
