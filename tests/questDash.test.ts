import { describe, expect, it } from 'vitest';
import { FLOSS_COOLDOWN_SEC } from '../src/config/gameConfig';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { LEAN_FADE_START_M, leanFade, vignetteInnerDeg, vignetteTarget, VIGNETTE_MEDIUM_DEG, VIGNETTE_TIGHT_DEG } from '../src/quest/cockpit/comfort';
import { CAB_SPEED_MPS } from '../src/quest/input/mapping';
import { DASH, DASH_TEXT_BOX, DASH_TEXT_PX, GAUGES } from '../src/quest/panel/DashPanel';
import { fitDashText, gaugeModel } from '../src/quest/panel/panelModel';
import { vrCartridge } from '../src/quest/stage/QuestStage';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Quest slice Q3a (docs/quest-cockpit.md §1, §2): the dash's goal line never drops below the size that
// the eye sees as Latin caps of 14 mm and CJK glyphs of 18 mm at 0.75 m, wrapping instead; its gauges
// read the sim; the comfort numbers (vignette by speed, the lean fade) are as agreed. The drawn glyph
// heights are measured in the browser (scripts/quest/smoke.mjs).

/** A measure like a proportional font: Latin at 0.55 em a character, CJK (and kana) a full em. */
const measure = (text: string, px: number) => [...text].reduce((w, ch) => w + (/[　-鿿＀-￯]/.test(ch) ? 1 : 0.55) * px, 0);
const MAX = 980;
/** Canvas pixels to a millimetre as it looks at 0.75 m, the distance the rule is made for: the card stands further out, and is as much larger. */
const PX_PER_MM = (DASH.px / DASH.width / 1000) * (DASH.distance / 0.75);

describe('the dash goal line', () => {
  it('its smallest size keeps caps over 14 mm and CJK over 18 mm (with system fonts\' usual proportions)', () => {
    const emMm = DASH_TEXT_PX.minPx / PX_PER_MM;
    // A cap height is about 0.7 em in system sans fonts (0.66 at the least); a CJK glyph about 0.88 em (0.85 at the least).
    expect(emMm * 0.66).toBeGreaterThanOrEqual(14);
    expect(emMm * 0.85).toBeGreaterThanOrEqual(18);
    expect(DASH.distance).toBe(0.83);
    expect(DASH.belowDeg).toBe(19.7);
    // Seen from the seat a pixel is as large as it was on the 0.5 m card at 0.75 m, and as wide as it is high.
    expect(1 / PX_PER_MM).toBeGreaterThanOrEqual(0.999 * (500 / 1024));
    expect(DASH.height / DASH.py).toBeCloseTo(DASH.width / DASH.px, 5);
    expect(GAUGES.height / GAUGES.py).toBeCloseTo(GAUGES.width / GAUGES.px, 5);
  });

  const CASES = [
    'Restore 10 colonies — scrub glowing rings!',
    'Stelle 10 Kolonien wieder her — schrubbe die leuchtenden Ringe und fädle durch die Gassen!',
    'Supercalifragilisticexpialidociousbristlesweepingwithoutanyspacesatallanywhere',
    'コロニーを10個復活させよう — 光るリングをこすって、路地をフロスで通り抜けよう！',
    '酸の時計が止まる前に最後の地区を封印しよう',
  ];
  for (const text of CASES) {
    it(`fits without shrinking below the floor: "${text.slice(0, 24)}…"`, () => {
      const fit = fitDashText(text, MAX, measure, DASH_TEXT_PX);
      expect(fit.fontPx).toBeGreaterThanOrEqual(DASH_TEXT_PX.minPx);
      expect(fit.fontPx).toBeLessThanOrEqual(DASH_TEXT_PX.startPx);
      expect(fit.overflow).toBe(false);
      expect(fit.lines.length).toBeLessThanOrEqual(DASH_TEXT_PX.maxLines);
      for (const line of fit.lines) expect(measure(line, fit.fontPx)).toBeLessThanOrEqual(MAX);
      // Nothing is cut: every character is still there.
      expect(fit.lines.join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''));
    });
  }

  it('three lines at the floor, or two at the largest size, fit in the text\'s box, under the zone bar and inside the card', () => {
    // Lines stand 1.2 times their size apart (drawGoalLines); the bar ends 74 px down.
    expect(3 * DASH_TEXT_PX.minPx * 1.2).toBeLessThanOrEqual(DASH_TEXT_BOX.h);
    expect(2 * DASH_TEXT_PX.startPx * 1.2).toBeLessThanOrEqual(DASH_TEXT_BOX.h);
    expect(DASH_TEXT_BOX.y).toBeGreaterThan(80);
    expect(DASH_TEXT_BOX.y + DASH_TEXT_BOX.h).toBeLessThanOrEqual(DASH.py - 8);
  });

  it('text past three lines at the floor is flagged, never cut or shrunk further', () => {
    const text = 'Seal the last district before the acid clock runs out — floss every alley and scrub every glowing ring on the way there and back!';
    const fit = fitDashText(text, MAX, measure, DASH_TEXT_PX);
    expect(fit.fontPx).toBe(DASH_TEXT_PX.minPx);
    expect(fit.overflow).toBe(true);
    expect(fit.lines.join(' ')).toBe(text);
  });

  it('a short line stays one line at the largest size', () => {
    expect(fitDashText('Clean!', MAX, measure, DASH_TEXT_PX)).toEqual({ fontPx: DASH_TEXT_PX.startPx, lines: ['Clean!'], overflow: false });
  });
});

describe('the dash gauges', () => {
  const session = (id: string) => {
    const s = new WorldSession(new EventBus());
    s.loadCartridge(PLAYABLE_CARTRIDGES[id], createDefaultSave(), id === 'pulp_rescue' ? 'PULP_RESCUE' : 'ARCADE');
    return s;
  };

  it('Surge, floss ready and its charge; no city meter in Toronto', () => {
    const s = session('world_1');
    expect(gaugeModel(s, 'ARCADE')).toEqual({ surge: 0, flossReady: true, flossCharge: 1, city: null });
    s.flossCooldown = FLOSS_COOLDOWN_SEC / 2;
    expect(gaugeModel(s, 'ARCADE')).toMatchObject({ flossReady: false, flossCharge: 0.5 });
  });

  it('the rescue countdown in Pulp Rescue (flat 90 s and VR 120 s)', () => {
    const flat = session('pulp_rescue');
    const g = gaugeModel(flat, 'PULP_RESCUE');
    expect(g.city?.kind).toBe('rescue');
    expect(g.city!.left).toBeCloseTo(1, 6);

    // F6: VR Pulp Rescue gauge divides by the session's 120 s rescueDurationSec (1 at start, 0.5 at 60 s).
    const vr = new WorldSession(new EventBus());
    vr.loadCartridge(vrCartridge(PLAYABLE_CARTRIDGES.pulp_rescue), createDefaultSave(), 'PULP_RESCUE');
    expect(gaugeModel(vr, 'PULP_RESCUE').city?.left).toBeCloseTo(1, 6);
    const idle = { moveX: 0, moveZ: 0, scrubHeld: false, aimWorldPos: null, fireFlossRequested: false, fireRinseRequested: false, fireDiscloseRequested: false };
    for (let i = 0; i < 60 * 60; i++) vr.step(1 / 60, idle);
    expect(gaugeModel(vr, 'PULP_RESCUE').city?.left).toBeCloseTo(0.5, 4);
  });
});

describe('the comfort numbers', () => {
  it('the vignette: none at rest, medium at Cruise, tight at Full', () => {
    expect(vignetteTarget(0, CAB_SPEED_MPS.cruise, CAB_SPEED_MPS.full)).toBe(0);
    expect(vignetteTarget(CAB_SPEED_MPS.cruise, CAB_SPEED_MPS.cruise, CAB_SPEED_MPS.full)).toBe(0.5);
    expect(vignetteTarget(CAB_SPEED_MPS.full, CAB_SPEED_MPS.cruise, CAB_SPEED_MPS.full)).toBe(1);
    expect(vignetteInnerDeg(0.5)).toBe(VIGNETTE_MEDIUM_DEG);
    expect(vignetteInnerDeg(1)).toBe(VIGNETTE_TIGHT_DEG);
  });

  it('the lean fade starts just past 0.4 m', () => {
    expect(leanFade(LEAN_FADE_START_M - 0.01)).toBe(0);
    expect(leanFade(LEAN_FADE_START_M + 0.01)).toBeGreaterThan(0);
    expect(leanFade(0.55)).toBe(1);
  });
});
