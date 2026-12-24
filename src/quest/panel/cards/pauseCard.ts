// In-VR Pause card (Sprint C3), built on `panel/uiKit.ts`:
// - Offers Resume, Restart city (asks once before restarting), Cities, Settings, and Home (after H2).
// - Smallest text >= 32 px, body >= 38 px, title >= 60 px, buttons >= 96 px high with >= 16 px gaps,
//   WCAG >= 4.5:1 (or >= 7:1 in highContrast), and non-truncating fitText up to 1.4x across 10 languages.

import type { TextSizePref } from '../../comfortPrefs';
import { cityThemeForWorld } from '../../finale/cityThemes';
import { vrT } from '../../i18n/vrText';
import {
  DEFAULT_CONTROL_NAMES,
  formatDriveStick,
  formatTouchFooter,
  type ControlNames,
} from '../../input/controlLabels';
import {
  canvasTextMeasure,
  drawCardShell,
  drawFittedText,
  drawUiButton,
  drawUiPill,
  fitText,
  getUiPalette,
  layoutButtonStack,
  roundRect,
  UI_BUTTON,
  UI_CARD,
  UI_PILL_TWO_LINE_H,
  UI_TWO_LINE_H,
  UI_TYPE,
  type UiRect,
} from '../uiKit';

export type PauseActionId =
  | 'resume'
  | 'oneHanded'
  | 'skipTips'
  | 'restart'
  | 'cities'
  | 'settings'
  | 'home'
  | 'confirmRestart'
  | 'cancelRestart';

export interface PauseButtonSpec {
  readonly id: PauseActionId;
  readonly label: string;
  readonly variant?: 'primary' | 'secondary' | 'danger';
}

export interface BuildPauseButtonsOptions {
  readonly confirmRestart?: boolean;
  readonly homeAvailable?: boolean;
  /** Shown when one-handed mode is off and only a single controller is active (D1). */
  readonly oneHandedOffer?: boolean;
  /** Shown while the first-city VR coach is active (H4). */
  readonly skipTipsAvailable?: boolean;
}

export function buildPauseButtons(opts: BuildPauseButtonsOptions = {}): PauseButtonSpec[] {
  if (opts.confirmRestart) {
    return [
      { id: 'confirmRestart', label: 'Restart city', variant: 'primary' },
      { id: 'cancelRestart', label: 'Keep playing', variant: 'secondary' },
    ];
  }
  const items: PauseButtonSpec[] = [
    { id: 'resume', label: 'Resume', variant: 'primary' },
  ];
  if (opts.oneHandedOffer) {
    items.push({ id: 'oneHanded', label: 'One-handed play', variant: 'secondary' });
  }
  if (opts.skipTipsAvailable) {
    items.push({ id: 'skipTips', label: 'Skip tips', variant: 'secondary' });
  }
  items.push(
    { id: 'restart', label: 'Restart city', variant: 'secondary' },
    { id: 'cities', label: 'Cities', variant: 'secondary' },
    { id: 'settings', label: 'Settings', variant: 'secondary' },
  );
  if (opts.homeAvailable) {
    items.push({ id: 'home', label: 'Home', variant: 'secondary' });
  }
  return items;
}

/** Computes non-overlapping hit boxes (>= 96 px high, >= 16 px gaps) for the Pause card or Restart prompt. */
export function computePauseHitRects(buttonCount: number, confirmRestart = false): UiRect[] {
  const count = Math.max(1, buttonCount);
  const w = 1040;
  const x = Math.round((UI_CARD.px - w) * 0.5);
  if (confirmRestart) {
    return layoutButtonStack({ x, y: 540, w }, count, 128, 28);
  }
  const topY = count >= 7 ? 192 : count >= 6 ? 216 : 236;
  const rowHeight = count >= 7 ? 96 : count >= 6 ? 104 : count >= 5 ? 114 : 124;
  const gap = count >= 7 ? 16 : count >= 6 ? 18 : count >= 5 ? 22 : 26;
  return layoutButtonStack({ x, y: topY, w }, count, rowHeight, gap);
}

export interface PauseCardRenderInput {
  readonly cityId: string;
  readonly cityTitle: string;
  readonly buttons: readonly PauseButtonSpec[];
  readonly confirmRestart: boolean;
  readonly selectedIndex: number;
  readonly textSize: TextSizePref;
  readonly highContrast: boolean;
  readonly controlNames?: ControlNames;
}

export function drawPauseCard(
  g: CanvasRenderingContext2D,
  input: PauseCardRenderInput,
): UiRect[] {
  const { cityId, cityTitle, buttons, confirmRestart, selectedIndex, textSize, highContrast } = input;
  const theme = cityThemeForWorld(cityId);
  const palette = getUiPalette(theme.accentCss, theme.accentSecondaryCss, highContrast);
  const measure = canvasTextMeasure(g);

  drawCardShell(g, palette, theme.accentSecondaryCss);

  // Header: title on left, city pill on right.
  // The pill holds a city name on two lines ("Emergency Pulp Rescue!" wraps in English).
  const pillRect: UiRect = { x: UI_CARD.px - 460, y: 42, w: 400, h: UI_PILL_TWO_LINE_H };
  drawUiPill(g, pillRect, vrT(cityTitle || theme.shortCity), palette, {
    variant: 'accent',
    textSize,
    baseFontPx: UI_TYPE.small,
  });

  const titleRect: UiRect = { x: 64, y: 36, w: UI_CARD.px - 560, h: 84 };
  const titleText = confirmRestart ? vrT('Restart city?') : vrT('Paused');
  const titleFit = fitText(
    titleText,
    titleRect,
    { sizePx: UI_TYPE.title, textSize, weight: 800 },
    measure,
  );
  drawFittedText(g, titleFit, titleRect, {
    align: 'left',
    vAlign: 'middle',
    color: palette.titleFg,
  });

  const subRect: UiRect = { x: 64, y: 126, w: UI_CARD.px - 128, h: 56 };
  const subText = confirmRestart
    ? vrT('Start this city over from the beginning?')
    : vrT('Run frozen — take a breather or adjust your cockpit.');
  const subFit = fitText(
    subText,
    subRect,
    { sizePx: UI_TYPE.small, textSize, weight: 600 },
    measure,
  );
  drawFittedText(g, subFit, subRect, {
    align: 'left',
    vAlign: 'middle',
    color: palette.accentSecondaryFg,
  });

  if (confirmRestart) {
    const promptBox: UiRect = { x: 248, y: 248, w: 1040, h: 240 };
    roundRect(g, promptBox.x, promptBox.y, promptBox.w, promptBox.h, UI_BUTTON.radius);
    g.fillStyle = palette.panelBg;
    g.fill();
    g.lineWidth = palette.highContrast ? 3.5 : 2.5;
    g.strokeStyle = palette.panelBorder;
    g.stroke();

    const bodyRect: UiRect = {
      x: promptBox.x + 36,
      y: promptBox.y + 24,
      w: promptBox.w - 72,
      h: promptBox.h - 48,
    };
    const bodyFit = fitText(
      vrT('Your saved cities and upgrades stay safe. Only your progress in this run resets.'),
      bodyRect,
      { sizePx: UI_TYPE.body, textSize, weight: 600, multiline: true },
      measure,
    );
    drawFittedText(g, bodyFit, bodyRect, {
      align: 'center',
      vAlign: 'middle',
      color: palette.bodyFg,
    });
  }

  const rects = computePauseHitRects(buttons.length, confirmRestart);
  for (let i = 0; i < buttons.length; i++) {
    const btn = buttons[i];
    drawUiButton(g, rects[i], palette, {
      label: vrT(btn.label),
      variant: btn.variant ?? (i === 0 ? 'primary' : 'secondary'),
      focused: i === selectedIndex,
      textSize,
      baseFontPx: UI_TYPE.button,
    });
  }

  const names = input.controlNames ?? DEFAULT_CONTROL_NAMES;
  const footerRect: UiRect = { x: 64, y: 984, w: UI_CARD.px - 128, h: UI_TWO_LINE_H };
  const footerText = formatTouchFooter(names) ?? (confirmRestart
    ? vrT('Point + Trigger or {0} to confirm   •   {1} to keep playing', names.confirm, names.back)
    : vrT(
        'Point + Trigger or {0} + {1} to choose   •   {2} to resume',
        formatDriveStick(names),
        names.confirm,
        names.back,
      ));
  const footerFit = fitText(
    footerText,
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
