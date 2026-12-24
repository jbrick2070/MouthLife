// In-VR 4-Tab Settings card (Sprint C4: Play, Comfort, Sound, Access), built on `panel/uiKit.ts`:
// - At most 6 rows per tab; stick left/right or pointing at tab buttons switches tabs.
// - Smallest text >= 32 px, title >= 60 px, every tab button, Back button, and setting row >= 96 px
//   high with >= 16 px gaps, WCAG >= 4.5:1 (or >= 7:1 in highContrast), and non-truncating fitText up to 1.4x.

import type { TextSizePref } from '../../comfortPrefs';
import { vrT } from '../../i18n/vrText';
import { DEFAULT_CONTROL_NAMES, formatTouchFooter, type ControlNames } from '../../input/controlLabels';
import {
  canvasTextMeasure,
  drawCardShell,
  drawFittedText,
  drawUiButton,
  fitText,
  getUiPalette,
  layoutButtonRow,
  layoutButtonStack,
  UI_CARD,
  UI_TWO_LINE_H,
  UI_TYPE,
  type UiRect,
} from '../uiKit';
import { SETTINGS_TABS, type SettingsRowSpec, type SettingsTabId } from '../victoryModel';

export const SETTINGS_TAB_TITLES: Readonly<Record<SettingsTabId, string>> = {
  play: 'Play',
  comfort: 'Comfort',
  sound: 'Sound',
  access: 'Access',
};

const SETTINGS_BACK_RECT: UiRect = { x: UI_CARD.px - 400, y: 24, w: 336, h: 96 };
const SETTINGS_TAB_BAR_AREA: UiRect = { x: 64, y: 136, w: UI_CARD.px - 128, h: 96 };

export interface SettingsCardRenderInput {
  readonly tab?: SettingsTabId;
  readonly rows: readonly SettingsRowSpec[];
  readonly selectedIndex: number;
  readonly textSize: TextSizePref;
  readonly highContrast: boolean;
  readonly controlNames?: ControlNames;
}

/**
 * Computes all non-overlapping hit boxes (>= 96 px high, >= 16 px gaps) for the 4-tab Settings card:
 * - `0 .. rowCount - 1`: rows on the active tab (0..6 rows)
 * - `rowCount .. rowCount + 3`: the 4 tab buttons (`Play`, `Comfort`, `Sound`, `Access`)
 * - `rowCount + 4`: top-right `Back  [B]` button
 */
export function computeSettingsHitRects(rowCount: number): UiRect[] {
  const safeRows = Math.max(0, Math.min(6, rowCount));
  const rowH = safeRows >= 6 ? 98 : safeRows >= 5 ? 106 : safeRows >= 4 ? 114 : 120;
  const gap = safeRows >= 6 ? 18 : safeRows >= 5 ? 20 : 22;
  const rowRects =
    safeRows > 0
      ? layoutButtonStack({ x: 84, y: 250, w: UI_CARD.px - 168 }, safeRows, rowH, gap)
      : [];
  const tabRects = layoutButtonRow(SETTINGS_TAB_BAR_AREA, SETTINGS_TABS.length, 20);
  return [...rowRects, ...tabRects, SETTINGS_BACK_RECT];
}

export function drawSettingsCard(
  g: CanvasRenderingContext2D,
  input: SettingsCardRenderInput,
): UiRect[] {
  const tab: SettingsTabId = input.tab ?? 'play';
  const { rows, selectedIndex, textSize, highContrast } = input;
  const palette = getUiPalette('#67e8f9', '#5eead4', highContrast);
  const measure = canvasTextMeasure(g);

  drawCardShell(g, palette, '#5eead4');

  const titleRect: UiRect = { x: 64, y: 28, w: UI_CARD.px - 500, h: 88 };
  const titleFit = fitText(
    vrT('Settings'),
    titleRect,
    { sizePx: UI_TYPE.title, textSize, weight: 800 },
    measure,
  );
  drawFittedText(g, titleFit, titleRect, {
    align: 'left',
    vAlign: 'middle',
    color: palette.titleFg,
  });

  const visibleRows = rows.slice(0, 6);
  const rects = computeSettingsHitRects(visibleRows.length);
  const rowCount = visibleRows.length;

  // Draw active tab's setting rows (0 .. rowCount - 1).
  for (let i = 0; i < rowCount; i++) {
    const row = visibleRows[i];
    drawUiButton(g, rects[i], palette, {
      label: vrT(row.label),
      value: row.primary || !row.value ? undefined : vrT(row.value),
      variant: row.primary ? 'primary' : 'secondary',
      focused: i === selectedIndex,
      textSize,
      baseFontPx: UI_TYPE.button,
    });
  }

  // Draw 4 tab buttons (rowCount .. rowCount + 3).
  for (let t = 0; t < SETTINGS_TABS.length; t++) {
    const tabId = SETTINGS_TABS[t];
    const slotIdx = rowCount + t;
    const isActive = tabId === tab;
    drawUiButton(g, rects[slotIdx], palette, {
      label: vrT(SETTINGS_TAB_TITLES[tabId]),
      variant: isActive ? 'primary' : 'secondary',
      focused: selectedIndex === slotIdx,
      textSize,
      baseFontPx: UI_TYPE.body,
    });
  }

  const names = input.controlNames ?? DEFAULT_CONTROL_NAMES;

  // Draw top-right Back button (rowCount + 4).
  const backIdx = rowCount + SETTINGS_TABS.length;
  drawUiButton(g, rects[backIdx], palette, {
    label: vrT('Back  [{0}]', names.back),
    variant: 'secondary',
    focused: selectedIndex === backIdx,
    textSize,
    baseFontPx: UI_TYPE.body,
  });

  const footerRect: UiRect = { x: 60, y: 988, w: UI_CARD.px - 120, h: UI_TWO_LINE_H };
  const footerFit = fitText(
    formatTouchFooter(names) ??
      vrT('Stick Left / Right: Tab   •   Point + Trigger or Stick + {0}: Change   •   {1}: Back', names.confirm, names.back),
    footerRect,
    { sizePx: UI_TYPE.small, textSize, weight: 600 },
    measure,
  );
  drawFittedText(g, footerFit, footerRect, {
    align: 'center',
    vAlign: 'middle',
    color: palette.mutedFg,
  });

  return rects;
}
