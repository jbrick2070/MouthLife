// What the Quest's world panel shows (docs/quest-plan.md §2: "the zone bar and one goal line"), from
// the shared pure HUD helpers, exactly as the flat HUD builds them (TelemetryHudOverlay refreshZoneBar
// and the goal line in refreshStats, src/ui/TelemetryHudOverlay.ts 1387-1410 and 1607-1625). The goal
// line uses the lines without key hints (`keys: false`, AGENTS.md §10): the controller has no keys to
// name. Left out: the new player's first-city coach, whose one-time flag lives in the web's hint
// storage (a Quest version comes with Home, Q9). Pure, so vitest can check it.

import { DISTRICT_SEAL_CLEAN_RATIO, FLOSS_COOLDOWN_SEC, STEPHAN_RECOVERY_SEC, SURGE_MAX } from '../../config/gameConfig';
import type { WorldSession } from '../../engine/sim/WorldSession';
import { computeObjectiveBreadcrumb, vaultGoal, zoneBarModel, zoneIndexAt, type ObjectiveInput, type ZoneBarSegment } from '../../ui/hudHelpers';

export interface PanelSegment extends ZoneBarSegment {
  /** Share of the bar's width: as wide as its zone (AGENTS.md §10). */
  width: number;
}

export type PanelAccent = 'default' | 'gold' | 'zip';

export interface PanelModel {
  segments: PanelSegment[];
  /** The goal line, translated. */
  goal: string;
  /** The goal line in English (what the translation was looked up from). */
  goalEnglish: string;
  /** Optional card border accent: gold during zone-seal celebrations, zip teal near interdental gaps. */
  accent?: PanelAccent;
  /** F5: rounded clean percentage (0..100) for the zone HYDRA-1 is currently in. */
  zoneClean?: { pct: number };
}

/** The goal line's input, as TelemetryHudOverlay builds it. */
export function objectiveInput(session: WorldSession, mode: 'ARCADE' | 'PULP_RESCUE'): ObjectiveInput {
  const sealed = session.sealedDistricts;
  const districts = session.cartridge.districts;
  return {
    mode,
    worldCleanRatio: session.grid.getWorldCleanRatio(),
    districtClean: districts.map((_d, i) => session.grid.getDistrictCleanRatio(i)),
    sealed: districts.map((_d, i) => Boolean(sealed[i])),
    sitesLeftOpen: session.sites.filter((s) => !s.restored && !sealed[s.districtIdx]).length,
    domesRemaining: session.hasEpsDomes() && session.grid.getEpsArmorRemainingRatio() > 0,
    vaultGoal: vaultGoal(session),
    surgeReady: session.surgeMeter >= SURGE_MAX,
    acidLockSec: session.hasStephanClock() ? session.chemistry.getStephanTimerSec() : 0,
    rescueRemainingSec: mode === 'PULP_RESCUE' ? session.getRemainingRescueSec() : undefined,
  };
}

export function panelModel(session: WorldSession, mode: 'ARCADE' | 'PULP_RESCUE', t: (english: string) => string): PanelModel {
  const districts = session.cartridge.districts;
  const here = zoneIndexAt(session.probePos.x, session.probePos.z, districts);
  const bar = zoneBarModel(
    districts.map((_d, i) => session.grid.getDistrictCleanRatio(i)),
    districts.map((_d, i) => Boolean(session.sealedDistricts[i])),
    here,
    DISTRICT_SEAL_CLEAN_RATIO,
  );
  const spans = districts.map((d) => Math.max(0, d.bounds.maxX - d.bounds.minX));
  const total = spans.reduce((a, b) => a + b, 0) || 1;
  const goalEnglish = computeObjectiveBreadcrumb(objectiveInput(session, mode), false);
  const model: PanelModel = {
    segments: bar.map((seg, i) => ({ ...seg, width: spans[i] / total })),
    goal: t(goalEnglish),
    goalEnglish,
  };
  if (here >= 0 && here < districts.length) {
    model.zoneClean = {
      pct: Math.min(100, Math.max(0, Math.round(session.grid.getDistrictCleanRatio(here) * 100))),
    };
  }
  return model;
}

export interface TextFit {
  fontPx: number;
  lines: string[];
}

/**
 * Fits the goal line into `maxWidth` pixels: one line, shrinking from `startPx` to `oneLineMinPx`;
 * failing that, two lines (broken at a space, or anywhere for scripts without spaces), shrinking to
 * `minPx`. Text is never cut. `measure(text, px)` gives a text's width at a size.
 */
export function fitGoalText(
  text: string,
  maxWidth: number,
  measure: (text: string, px: number) => number,
  { startPx = 52, oneLineMinPx = 34, minPx = 18 } = {},
): TextFit {
  for (let px = startPx; px >= oneLineMinPx; px -= 2) {
    if (measure(text, px) <= maxWidth) return { fontPx: px, lines: [text] };
  }
  const halves = splitInTwo(text, (s) => measure(s, oneLineMinPx));
  for (let px = oneLineMinPx; px > minPx; px -= 2) {
    if (halves.every((h) => measure(h, px) <= maxWidth)) return { fontPx: px, lines: halves };
  }
  return { fontPx: minPx, lines: halves };
}

/** Splits text into two lines of about equal width: at the space nearest the middle (preferring breaks after em-dash). */
function splitInTwo(text: string, width: (s: string) => number): string[] {
  const chars = [...text];
  let best: [string, string] | null = null;
  let bestScore = Infinity;
  const hasSpace = text.includes(' ');
  const fullW = width(text);
  for (let i = 1; i < chars.length; i++) {
    if (hasSpace && chars[i] !== ' ') continue;
    const a = chars.slice(0, i).join('').trimEnd();
    const b = chars.slice(i).join('').trimStart();
    if (!a || !b) continue;
    // Prefer keeping punctuation like an em-dash attached to the end of line 1 rather than leading line 2.
    const leadingDashPenalty = b.startsWith('—') || b.startsWith('–') ? fullW * 0.25 : 0;
    const score = Math.abs(width(a) - width(b)) + leadingDashPenalty;
    if (score < bestScore) {
      bestScore = score;
      best = [a, b];
    }
  }
  return best ?? [text];
}

export interface DashTextFit extends TextFit {
  /** True only if even the smallest size on `maxLines` lines could not fit (never expected). */
  overflow: boolean;
}

/**
 * Fits the goal line on the cab's dash, where text must stay at least `minPx` (the size that keeps the
 * Latin cap height at 14 mm and CJK glyphs at 18 mm there): at each size from `startPx` down to
 * `minPx`, tries one line first and then two balanced lines before stepping down (G4 larger goal text);
 * else wraps at `minPx` onto up to `maxLines` lines (at spaces, or anywhere for scripts without them
 * and for a word wider than the line). Text is never cut and never drawn below `minPx`.
 */
export function fitDashText(
  text: string,
  maxWidth: number,
  measure: (text: string, px: number) => number,
  { startPx = 68, minPx = 46, maxLines = 3 } = {},
): DashTextFit {
  for (let px = startPx; px >= minPx; px -= 2) {
    if (measure(text, px) <= maxWidth) return { fontPx: px, lines: [text], overflow: false };
    const halves = splitInTwo(text, (s) => measure(s, px));
    if (halves.length === 2 && halves.every((h) => measure(h, px) <= maxWidth)) {
      return { fontPx: px, lines: halves, overflow: false };
    }
  }
  const lines = wrapLines(text, maxWidth, (s) => measure(s, minPx));
  return { fontPx: minPx, lines, overflow: lines.length > maxLines || lines.some((l) => measure(l, minPx) > maxWidth) };
}

/** Greedy wrapping: whole words while they fit, characters for a word (or a spaceless script) that does not. */
function wrapLines(text: string, maxWidth: number, width: (s: string) => number): string[] {
  const hasSpace = text.includes(' ');
  const units = hasSpace ? text.split(/\s+/) : [...text];
  const lines: string[] = [];
  let line = '';
  const join = (a: string, b: string) => (a ? (hasSpace ? `${a} ${b}` : a + b) : b);
  for (const unit of units) {
    if (width(join(line, unit)) <= maxWidth) {
      line = join(line, unit);
      continue;
    }
    if (line) lines.push(line);
    line = '';
    // A unit wider than the line on its own is broken by characters.
    if (width(unit) > maxWidth) {
      for (const ch of unit) {
        if (line && width(line + ch) > maxWidth) {
          lines.push(line);
          line = '';
        }
        line += ch;
      }
    } else {
      line = unit;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** The dash's text-free gauges (docs/quest-cockpit.md §1). */
export interface GaugeModel {
  /** The Surge meter, 0..1 (full means B fires the Surge). */
  surge: number;
  /** Floss ready to fire, and how far its cooldown has come back (0..1). */
  flossReady: boolean;
  flossCharge: number;
  /** The city's own meter, if it has one: the acid clock (Tokyo) or the rescue countdown (Pulp Rescue), 0..1 left. */
  city: { kind: 'acid' | 'rescue'; left: number } | null;
}

export function gaugeModel(session: WorldSession, mode: 'ARCADE' | 'PULP_RESCUE'): GaugeModel {
  let city: GaugeModel['city'] = null;
  if (mode === 'PULP_RESCUE') city = { kind: 'rescue', left: session.getRemainingRescueSec() / session.rescueDurationSec };
  else if (session.hasStephanClock()) city = { kind: 'acid', left: Math.min(1, session.chemistry.getStephanTimerSec() / STEPHAN_RECOVERY_SEC) };
  return {
    surge: Math.min(1, Math.max(0, session.surgeMeter / SURGE_MAX)),
    flossReady: session.flossCooldown <= 0,
    flossCharge: Math.min(1, Math.max(0, 1 - session.flossCooldown / FLOSS_COOLDOWN_SEC)),
    city,
  };
}
