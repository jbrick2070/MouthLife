// In-VR Settings card (split from OverlayCard.ts in Sprint C2, upgraded to uiKit.ts; expanded to 4 tabs in C4):
// - Smallest text >= 32 px, title >= 60 px, every setting row >= 96 px high with >= 16 px gaps,
//   WCAG >= 4.5:1 (or >= 7:1 in highContrast), and non-truncating fitText up to 1.4x.

import type { TextSizePref } from '../../comfortPrefs';
import { vrT } from '../../i18n/vrText';
import {
  canvasTextMeasure,
  drawCardShell,
  drawFittedText,
  drawUiButton,
  fitText,
  getUiPalette,
  layoutButtonStack,
  UI_CARD,
  UI_TYPE,
  type UiRect,
} from '../uiKit';
import type { SettingsRowSpec } from '../victoryModel';

export interface SettingsCardRenderInput {
  readonly rows: readonly SettingsRowSpec[];
  readonly selectedIndex: number;
  readonly textSize: TextSizePref;
  readonly highContrast: boolean;
}

export function computeSettingsHitRects(rowCount: number): UiRect[] {
  const count = Math.max(1, rowCount);
  const rowH = count >= 7 ? 96 : count >= 6 ? 104 : 112;
  const gap = count >= 7 ? 16 : 18;
  const startY = count >= 7 ? 132 : 154;
  return layoutButtonStack({ x: 96, y: startY, w: UI_CARD.px - 192 }, count, rowH, gap);
}

export function drawSettingsCard(
  g: CanvasRenderingContext2D,
  input: SettingsCardRenderInput,
): UiRect[] {
  const { rows, selectedIndex, textSize, highContrast } = input;
  const palette = getUiPalette('#67e8f9', '#5eead4', highContrast);
  const measure = canvasTextMeasure(g);

  drawCardShell(g, palette, '#5eead4');

  const titleRect: UiRect = { x: 60, y: 28, w: UI_CARD.px - 120, h: 80 };
  const titleFit = fitText(
    vrT('Cities, Comfort & Sound'),
    titleRect,
    { sizePx: UI_TYPE.title, textSize, weight: 800 },
    measure,
  );
  drawFittedText(g, titleFit, titleRect, {
    align: 'center',
    vAlign: 'middle',
    color: palette.titleFg,
  });

  const rects = computeSettingsHitRects(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    drawUiButton(g, rects[i], palette, {
      label: vrT(row.label),
      value: row.primary ? undefined : vrT(row.value),
      variant: row.primary ? 'primary' : 'secondary',
      focused: i === selectedIndex,
      textSize,
      baseFontPx: UI_TYPE.button,
    });
  }

  const footerRect: UiRect = { x: 60, y: 1000, w: UI_CARD.px - 120, h: 56 };
  const footerFit = fitText(
    vrT('Point + Trigger or Left Stick + A   •   B to Resume'),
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
