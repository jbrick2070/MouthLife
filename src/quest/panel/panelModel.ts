// What the Quest's world panel shows (docs/quest-plan.md §2: "the zone bar and one goal line"), from
// the shared pure HUD helpers, exactly as the flat HUD builds them (TelemetryHudOverlay refreshZoneBar
// and the goal line in refreshStats, src/ui/TelemetryHudOverlay.ts 1387-1410 and 1607-1625). The goal
// line uses the lines without key hints (`keys: false`, AGENTS.md §10): the controller has no keys to
// name. Left out: the new player's first-city coach, whose one-time flag lives in the web's hint
// storage (a Quest version comes with Home, Q9). Pure, so vitest can check it.

import { DISTRICT_SEAL_CLEAN_RATIO, SURGE_MAX } from '../../config/gameConfig';
import type { WorldSession } from '../../engine/sim/WorldSession';
import { computeObjectiveBreadcrumb, zoneBarModel, zoneIndexAt, type ObjectiveInput, type ZoneBarSegment } from '../../ui/hudHelpers';

export interface PanelSegment extends ZoneBarSegment {
  /** Share of the bar's width: as wide as its zone (AGENTS.md §10). */
  width: number;
}

export interface PanelModel {
  segments: PanelSegment[];
  /** The goal line, translated. */
  goal: string;
  /** The goal line in English (what the translation was looked up from). */
  goalEnglish: string;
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
  return {
    segments: bar.map((seg, i) => ({ ...seg, width: spans[i] / total })),
    goal: t(goalEnglish),
    goalEnglish,
  };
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

/** Splits text into two lines of about equal width: at the space nearest the middle, else mid-string. */
function splitInTwo(text: string, width: (s: string) => number): string[] {
  const chars = [...text];
  let best: [string, string] | null = null;
  let bestDiff = Infinity;
  const hasSpace = text.includes(' ');
  for (let i = 1; i < chars.length; i++) {
    if (hasSpace && chars[i] !== ' ') continue;
    const a = chars.slice(0, i).join('').trimEnd();
    const b = chars.slice(i).join('').trimStart();
    if (!a || !b) continue;
    const diff = Math.abs(width(a) - width(b));
    if (diff < bestDiff) {
      bestDiff = diff;
      best = [a, b];
    }
  }
  return best ?? [text];
}
