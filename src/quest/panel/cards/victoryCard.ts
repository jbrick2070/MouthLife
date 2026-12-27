// Rebuilt 3-view Quest VR Victory Score Card (Sprint C2):
// - Three spacious views (`Result`, `Details`, `Did you know`) switched by stick left/right or page-dot tabs.
// - Identical 3-button bottom bar (`Main`, `Replay`, `More`) on every view, plus `More` short-list view.
// - Built on `uiKit.ts`: smallest text >= 32 px, body 38 px, title >= 60 px, buttons >= 96 px high with
//   >= 16 px gaps, WCAG >= 4.5:1 (or >= 7:1 in highContrast), and non-truncating `fitText` up to 1.4x.

import type { TextSizePref } from '../../comfortPrefs';
import { formatVrNumber, vrT } from '../../i18n/vrText';
import { type ControlNames, DEFAULT_CONTROL_NAMES, formatTouchFooter } from '../../input/controlLabels';
import {
  canvasTextMeasure,
  compositeOver,
  drawCardShell,
  drawFittedText,
  drawFivePointStar,
  drawUiButton,
  drawUiPill,
  ensureContrast,
  fitText,
  getUiPalette,
  layoutButtonRow,
  layoutButtonStack,
  PANEL_FONT,
  roundRect,
  UI_BUTTON,
  UI_CARD,
  UI_PILL_TWO_LINE_H,
  UI_THREE_LINE_H,
  UI_TWO_LINE_H,
  UI_TYPE,
  type UiPalette,
  type UiRect,
} from '../uiKit';
import {
  VICTORY_VIEWS,
  type VictoryViewId,
  type VictoryViewModel,
} from '../victoryModel';

export interface VictoryCardRenderInput {
  readonly vm: VictoryViewModel;
  readonly view: VictoryViewId;
  readonly moreOpen: boolean;
  readonly armProgress: number;
  readonly selectedIndex: number;
  readonly reveal01: number;
  readonly litStars: number;
  readonly hasTrophyBeside: boolean;
  readonly textSize: TextSizePref;
  readonly highContrast: boolean;
  readonly timerLine?: string | null;
  readonly controlNames?: ControlNames;
}

const VIEW_TAB_AREA: UiRect = { x: 60, y: 176, w: UI_CARD.px - 120, h: 96 };
const BODY_PANEL_RECT: UiRect = { x: 60, y: 292, w: UI_CARD.px - 120, h: 536 };
const ACTION_ROW_AREA: UiRect = { x: 60, y: 848, w: UI_CARD.px - 120, h: 112 };
const MORE_STACK_AREA = { x: 180, y: 214, w: UI_CARD.px - 360 } as const;
const HERO_BADGE_RECT: UiRect = { x: 60, y: 30, w: 500, h: UI_PILL_TWO_LINE_H };

/**
 * Computes all interactive hit boxes for the Victory card (`>= 96 px` high, `>= 16 px` gaps, zero overlap):
 * - When `moreOpen === false`: indices `0..2` are `[Main, Replay, More]`; indices `3..5` are the 3 page-dot tabs.
 * - When `moreOpen === true`: indices `0..vm.moreButtons.length - 1` are the stacked `More` options.
 */
export function computeVictoryHitRects(vm: VictoryViewModel, moreOpen: boolean): UiRect[] {
  const moreBtns = vm.moreButtons ?? [];
  if (moreOpen) {
    const count = Math.max(1, moreBtns.length);
    const rowH = count >= 5 ? 100 : 112;
    const gap = count >= 5 ? 18 : 22;
    return layoutButtonStack(MORE_STACK_AREA, count, rowH, gap);
  }
  const actions = layoutButtonRow(ACTION_ROW_AREA, vm.buttons.length, 20, [1.24, 1, 1]);
  const tabs = layoutButtonRow(VIEW_TAB_AREA, VICTORY_VIEWS.length, 20);
  return [...actions, ...tabs];
}

function viewTabLabel(view: VictoryViewId): string {
  if (view === 'result') return vrT('Result');
  if (view === 'details') return vrT('Details');
  return vrT('Did you know');
}

function drawPageDotTabs(
  g: CanvasRenderingContext2D,
  tabRects: readonly UiRect[],
  activeView: VictoryViewId,
  selectedIndex: number,
  actionCount: number,
  palette: UiPalette,
  textSize: TextSizePref,
): void {
  const measure = canvasTextMeasure(g);
  for (let i = 0; i < VICTORY_VIEWS.length; i++) {
    const v = VICTORY_VIEWS[i];
    const rect = tabRects[i];
    const active = v === activeView;
    const focused = selectedIndex === actionCount + i;

    const bg = active
      ? palette.accentPillBg
      : focused
        ? palette.secondaryFocusedBg
        : palette.secondaryBg;
    const border = focused
      ? palette.secondaryFocusedBorder
      : active
        ? palette.accentPillBorder
        : palette.secondaryBorder;
    const fg = active
      ? palette.accentPillFg
      : focused
        ? palette.secondaryFocusedFg
        : palette.secondaryFg;

    roundRect(g, rect.x, rect.y, rect.w, rect.h, UI_BUTTON.radius);
    g.fillStyle = bg;
    g.fill();
    g.lineWidth = focused ? UI_BUTTON.focusBorderPx : active ? 4 : UI_BUTTON.idleBorderPx;
    g.strokeStyle = border;
    g.stroke();

    // Crisp page indicator dot on the left of each tab.
    const dotX = rect.x + 36;
    const dotY = rect.y + rect.h * 0.5;
    g.beginPath();
    g.arc(dotX, dotY, active ? 11 : 7, 0, Math.PI * 2);
    g.fillStyle = active ? palette.accentPillFg : palette.mutedFg;
    g.fill();

    const textRect: UiRect = {
      x: rect.x + 62,
      y: rect.y + 6,
      w: rect.w - 86,
      h: rect.h - 12,
    };
    const fit = fitText(
      viewTabLabel(v),
      textRect,
      { sizePx: 36, floorPx: UI_TYPE.floor, textSize, weight: active ? 800 : 700 },
      measure,
    );
    drawFittedText(g, fit, textRect, { align: 'center', vAlign: 'middle', color: fg });
  }
}

function drawResultView(
  g: CanvasRenderingContext2D,
  input: VictoryCardRenderInput,
  palette: UiPalette,
): void {
  const { vm, reveal01, litStars, textSize } = input;
  const measure = canvasTextMeasure(g);
  const bx = BODY_PANEL_RECT.x;
  const by = BODY_PANEL_RECT.y;
  const bw = BODY_PANEL_RECT.w;
  const bh = BODY_PANEL_RECT.h;

  // Row 1: 5 large five-point stars landing one by one + Grade pill.
  const starY = by + 68;
  const starStartX = bx + 92;
  const starStep = 86;
  const litFill = vm.won ? '#facc15' : '#5eead4';
  const unlitFill = palette.highContrast ? 'rgba(148, 163, 184, 0.35)' : 'rgba(71, 85, 105, 0.48)';
  for (let i = 0; i < 5; i++) {
    const isLit = i < litStars;
    const isNewest = isLit && i === litStars - 1 && litStars < vm.starCount;
    const outerR = isNewest ? 38 : isLit ? 34 : 25;
    const innerR = outerR * 0.42;
    drawFivePointStar(
      g,
      starStartX + i * starStep,
      starY,
      outerR,
      innerR,
      isLit ? litFill : unlitFill,
      isLit ? '#fef9c3' : palette.innerRim,
      isLit ? 3 : 1.5,
    );
  }

  drawUiPill(
    g,
    { x: bx + bw - 488, y: by + 24, w: 444, h: 88 },
    vrT(vm.gradeLabel),
    palette,
    { variant: 'accent', textSize, baseFontPx: 40 },
  );

  // Row 2: Total Score hero + New Best / Campaign Mastered badge.
  const scoreLabelRect: UiRect = { x: bx + 56, y: by + 132, w: 620, h: 52 };
  const scoreLabelFit = fitText(
    vrT('TOTAL SCORE'),
    scoreLabelRect,
    { sizePx: UI_TYPE.small, textSize, weight: 800 },
    measure,
  );
  drawFittedText(g, scoreLabelFit, scoreLabelRect, {
    align: 'left',
    vAlign: 'middle',
    color: palette.mutedFg,
  });

  const shownTotal = formatVrNumber(Math.round(vm.totalScore * reveal01));
  const scoreNumRect: UiRect = { x: bx + 56, y: by + 188, w: 640, h: 112 };
  const scoreNumFit = fitText(
    shownTotal,
    scoreNumRect,
    { sizePx: UI_TYPE.hero, textSize, weight: 800 },
    measure,
  );
  drawFittedText(g, scoreNumFit, scoreNumRect, {
    align: 'left',
    vAlign: 'middle',
    color: palette.titleFg,
  });

  const badgeText = vm.newBest
    ? vrT('★ NEW BEST SCORE!')
    : vm.campaignMastered
      ? vrT('ALL 5 CITIES CLEAN — YOU DID IT!')
      : vm.sparkleSummary
        ? vrT(vm.sparkleSummary)
        : null;
  if (badgeText) {
    drawUiPill(
      g,
      { x: bx + 720, y: by + 182, w: bw - 764, h: 104 },
      badgeText,
      palette,
      { variant: vm.newBest ? 'accent' : 'neutral', textSize, baseFontPx: 34, leadingStar: !vm.newBest && vm.campaignMastered },
    );
  }

  // Divider hairline.
  g.strokeStyle = palette.innerRim;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(bx + 48, by + 324);
  g.lineTo(bx + bw - 48, by + 324);
  g.stroke();

  // Row 3: Single clear line of praise (never cut).
  const praiseRect: UiRect = { x: bx + 56, y: by + 344, w: bw - 112, h: bh - 368 };
  const praiseFit = fitText(
    vm.nextDestination ? [vrT(vm.subtitle), vrT(vm.nextDestination)].join('  •  ') : vrT(vm.subtitle),
    praiseRect,
    { sizePx: UI_TYPE.body, textSize, weight: 600, multiline: true },
    measure,
  );
  drawFittedText(g, praiseFit, praiseRect, {
    align: 'center',
    vAlign: 'middle',
    color: palette.bodyFg,
  });
}

function drawDetailsView(
  g: CanvasRenderingContext2D,
  input: VictoryCardRenderInput,
  palette: UiPalette,
): void {
  const { vm, reveal01, textSize } = input;
  const measure = canvasTextMeasure(g);
  const bx = BODY_PANEL_RECT.x;
  const by = BODY_PANEL_RECT.y;
  const bw = BODY_PANEL_RECT.w;

  const pad = 28;
  const gap = 22;
  const cellW = Math.floor((bw - pad * 2 - gap) * 0.5);
  const cellH = 166;
  const cellBg = palette.highContrast ? 'rgba(6, 16, 34, 0.98)' : 'rgba(14, 34, 64, 0.94)';
  const cellBgRgb = compositeOver(cellBg, palette.panelBgRgb);

  for (let i = 0; i < vm.pillars.length; i++) {
    const p = vm.pillars[i];
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cx = bx + pad + col * (cellW + gap);
    const cy = by + 22 + row * (cellH + gap);

    roundRect(g, cx, cy, cellW, cellH, 22);
    g.fillStyle = cellBg;
    g.fill();
    g.lineWidth = 2.5;
    g.strokeStyle = palette.panelBorder;
    g.stroke();

    const accentColor = ensureContrast(p.accent, [cellBgRgb], palette.minContrast);
    roundRect(g, cx + 22, cy + 16, 56, 6, 3);
    g.fillStyle = accentColor;
    g.fill();

    const labelRect: UiRect = { x: cx + 24, y: cy + 28, w: cellW - 48, h: 74 };
    const labelFit = fitText(
      vrT(p.label),
      labelRect,
      { sizePx: 34, textSize, weight: 700 },
      measure,
    );
    drawFittedText(g, labelFit, labelRect, { align: 'left', vAlign: 'middle', color: palette.bodyFg });

    const shownVal = formatVrNumber(Math.round(p.value * reveal01));
    const valRect: UiRect = { x: cx + 24, y: cy + 104, w: cellW - 48, h: 52 };
    const valFit = fitText(shownVal, valRect, { sizePx: 46, textSize, weight: 800 }, measure);
    drawFittedText(g, valFit, valRect, { align: 'left', vAlign: 'middle', color: accentColor });
  }

  // Bottom summary strip: Time, Clean %, Ions, and Upgrade earned.
  const stripY = by + 22 + cellH * 2 + gap * 2;
  const stripH = BODY_PANEL_RECT.h - (stripY - by) - 20;
  const stripX = bx + pad;
  const stripW = bw - pad * 2;
  roundRect(g, stripX, stripY, stripW, stripH, 22);
  g.fillStyle = cellBg;
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = palette.shellBorder;
  g.stroke();

  const flowTail = (vm.longestFlow ?? 0) > 0 ? `  •  ${vrT('Flow {0}', vm.longestFlow ?? 0)}` : '';
  const statsLine = `${vrT('{0} Clean  •  {1}', vm.cleanText, vm.timeText)}  •  ${vm.ionsText}${flowTail}`;
  if (vm.upgradesText) {
    // Three upgrade names take three lines in the longer languages, so the names get the wider
    // share and both boxes the height of three lines; the stats wrap beside them.
    const boxY = stripY + (stripH - UI_THREE_LINE_H) * 0.5;
    const leftRect: UiRect = { x: stripX + 24, y: boxY, w: Math.floor(stripW * 0.36), h: UI_THREE_LINE_H };
    const rightRect: UiRect = {
      x: stripX + 24 + Math.floor(stripW * 0.38),
      y: boxY,
      w: Math.floor(stripW * 0.62) - 48,
      h: UI_THREE_LINE_H,
    };
    const leftFit = fitText(statsLine, leftRect, { sizePx: 34, textSize, weight: 800 }, measure);
    drawFittedText(g, leftFit, leftRect, { align: 'left', vAlign: 'middle', color: palette.titleFg });

    const upgFit = fitText(
      vrT(vm.upgradesText),
      rightRect,
      { sizePx: 34, textSize, weight: 800 },
      measure,
    );
    const upgColor = ensureContrast('#fde047', [cellBgRgb], palette.minContrast);
    drawFittedText(g, upgFit, rightRect, { align: 'right', vAlign: 'middle', color: upgColor });
  } else {
    const fullRect: UiRect = { x: stripX + 28, y: stripY + 10, w: stripW - 56, h: stripH - 20 };
    const fullFit = fitText(statsLine, fullRect, { sizePx: 38, textSize, weight: 800 }, measure);
    drawFittedText(g, fullFit, fullRect, { align: 'center', vAlign: 'middle', color: palette.titleFg });
  }
}

function drawFactView(
  g: CanvasRenderingContext2D,
  input: VictoryCardRenderInput,
  palette: UiPalette,
): void {
  const { vm, hasTrophyBeside, textSize } = input;
  const measure = canvasTextMeasure(g);
  const bx = BODY_PANEL_RECT.x;
  const by = BODY_PANEL_RECT.y;
  const bw = BODY_PANEL_RECT.w;
  const bh = BODY_PANEL_RECT.h;

  // Top row: the badge pill (two lines) and the note's years and teeth beside it, which take three
  // lines in the longer languages. The pill sits level with the middle of that text.
  const metaRect: UiRect = { x: bx + 536, y: by + 10, w: bw - 572, h: UI_THREE_LINE_H };
  drawUiPill(
    g,
    { x: bx + 36, y: metaRect.y + (metaRect.h - UI_PILL_TWO_LINE_H) * 0.5, w: 480, h: UI_PILL_TWO_LINE_H },
    vrT(vm.lesson.badge),
    palette,
    { variant: 'accent', textSize, baseFontPx: UI_TYPE.small },
  );

  // Years and teeth are translated apart: the teeth badge can hold a bullet of its own.
  const { yearLabel, meta } = vm.lesson;
  const metaFit = fitText(
    yearLabel ? `${vrT(yearLabel)} • ${vrT(meta)}` : vrT(meta),
    metaRect,
    { sizePx: UI_TYPE.small, textSize, weight: 700 },
    measure,
  );
  drawFittedText(g, metaFit, metaRect, { align: 'right', vAlign: 'middle', color: palette.accentSecondaryFg });

  const titleRect: UiRect = { x: bx + 40, y: by + 116, w: bw - 80, h: 100 };
  const titleFit = fitText(
    vrT(vm.lesson.title),
    titleRect,
    { sizePx: 46, textSize, weight: 800 },
    measure,
  );
  drawFittedText(g, titleFit, titleRect, { align: 'left', vAlign: 'middle', color: palette.titleFg });

  // The tip under the lesson takes two lines in French.
  const tipY = by + bh - 20 - UI_TWO_LINE_H;
  const bodyBottom = hasTrophyBeside ? tipY - 6 : by + bh - 20;
  const bodyRect: UiRect = {
    x: bx + 40,
    y: by + 218,
    w: bw - 80,
    h: bodyBottom - (by + 218),
  };
  const bodyFit = fitText(
    vrT(vm.lesson.body),
    bodyRect,
    { sizePx: UI_TYPE.body, textSize, weight: 500, multiline: true },
    measure,
  );
  drawFittedText(g, bodyFit, bodyRect, { align: 'left', vAlign: 'top', color: palette.bodyFg });

  if (hasTrophyBeside) {
    const tipRect: UiRect = { x: bx + 40, y: tipY, w: bw - 80, h: UI_TWO_LINE_H };
    const tipFit = fitText(
      vrT('Tip: Point at the Starlight Sparkle beside you to scatter stardust!'),
      tipRect,
      { sizePx: UI_TYPE.small, textSize, weight: 600 },
      measure,
    );
    drawFittedText(g, tipFit, tipRect, { align: 'left', vAlign: 'middle', color: palette.mutedFg });
  }
}

/**
 * Stable redraw key covering every field of `VictoryViewModel` drawn by `drawVictoryCard`,
 * `drawResultView`, `drawDetailsView`, and `drawFactView` (C7).
 */
export function victoryViewModelKey(vm: VictoryViewModel): string {
  const pillarsKey = vm.pillars.map((p) => `${p.label}=${p.value}:${p.accent}`).join('|');
  const mainBtnsKey = vm.buttons.map((b) => `${b.id}:${b.label}:${b.primary ? 1 : 0}`).join('|');
  const moreBtnsKey = (vm.moreButtons ?? []).map((b) => `${b.id}:${b.label}`).join('|');
  return [
    vm.title,
    vm.subtitle, vm.nextDestination,
    vm.heroBadge,
    vm.hostCityLabel,
    vm.themeAccent,
    vm.themeSecondary,
    vm.themeTagline,
    vm.won ? 1 : 0,
    vm.campaignMastered ? 1 : 0,
    vm.gradeLabel,
    vm.starCount,
    vm.totalScore,
    vm.scoreText,
    vm.cleanText,
    vm.timeText,
    vm.ionsText,
    vm.sparkleSummary,
    vm.newBest ? 1 : 0,
    vm.upgradesText ?? '',
    vm.longestFlow ?? 0,
    pillarsKey,
    `${vm.lesson.badge}|${vm.lesson.yearLabel ?? ''}|${vm.lesson.meta}|${vm.lesson.title}|${vm.lesson.body}`,
    mainBtnsKey,
    moreBtnsKey,
  ].join('\u001f');
}

export function drawVictoryCard(
  g: CanvasRenderingContext2D,
  input: VictoryCardRenderInput,
): UiRect[] {
  const { vm, view, moreOpen, armProgress, selectedIndex, textSize, highContrast, timerLine } = input;
  const accent = vm.won ? vm.themeAccent : '#5eead4';
  const palette = getUiPalette(accent, vm.themeSecondary, highContrast);
  const measure = canvasTextMeasure(g);

  drawCardShell(g, palette, vm.themeSecondary);

  // Header: hero status pill + city tagline + big city title (>= 60 px). The pill and the tagline
  // beside it each hold two lines at the 32 px floor ("✓ ALL 5 ARCHES RESTORED" wraps in English);
  // the title below keeps at least its 64 px.
  drawUiPill(
    g,
    HERO_BADGE_RECT,
    vrT(vm.heroBadge),
    palette,
    { variant: 'accent', textSize, baseFontPx: UI_TYPE.small },
  );

  const translatedTagline = vrT(vm.themeTagline);
  const cityBanner = vm.hostCityLabel
    ? `${vrT(vm.hostCityLabel)}  •  ${translatedTagline}`
    : translatedTagline;
  if (cityBanner) {
    const bannerRect: UiRect = {
      x: HERO_BADGE_RECT.x + HERO_BADGE_RECT.w + 20,
      y: HERO_BADGE_RECT.y,
      w: UI_CARD.px - 640,
      h: HERO_BADGE_RECT.h,
    };
    const bannerFit = fitText(
      cityBanner,
      bannerRect,
      { sizePx: UI_TYPE.small, textSize, weight: 700 },
      measure,
    );
    drawFittedText(g, bannerFit, bannerRect, {
      align: 'right',
      vAlign: 'middle',
      color: palette.accentSecondaryFg,
    });
  }

  const titleRect: UiRect = { x: 60, y: 108, w: UI_CARD.px - 120, h: 66 };
  const titleFit = fitText(
    vrT(vm.title),
    titleRect,
    { sizePx: UI_TYPE.title, textSize, weight: 800 },
    measure,
  );
  drawFittedText(g, titleFit, titleRect, {
    align: 'left',
    vAlign: 'middle',
    color: palette.titleFg,
  });

  const hitRects = computeVictoryHitRects(vm, moreOpen);

  const names = input.controlNames ?? DEFAULT_CONTROL_NAMES;
  if (moreOpen) {
    const moreBtns = vm.moreButtons ?? [];
    for (let i = 0; i < moreBtns.length; i++) {
      const b = moreBtns[i];
      drawUiButton(g, hitRects[i], palette, {
        label: vrT(b.label),
        variant: 'secondary',
        focused: i === selectedIndex,
        textSize,
        baseFontPx: UI_TYPE.button,
      });
    }

    const footerRect: UiRect = { x: 60, y: 984, w: UI_CARD.px - 120, h: 64 };
    const footerFit = fitText(
      formatTouchFooter(names) ?? vrT('{0} or Trigger to choose  •  {1} to go Back', names.confirm, names.back),
      footerRect,
      { sizePx: UI_TYPE.small, textSize, weight: 600 },
      measure,
    );
    drawFittedText(g, footerFit, footerRect, {
      align: 'center',
      vAlign: 'middle',
      color: palette.mutedFg,
    });
    return hitRects;
  }

  // Main 3-view card: top page-dot tabs, spacious middle body card, 3 bottom buttons.
  const actionRects = hitRects.slice(0, vm.buttons.length);
  const tabRects = hitRects.slice(vm.buttons.length);
  drawPageDotTabs(g, tabRects, view, selectedIndex, vm.buttons.length, palette, textSize);

  roundRect(g, BODY_PANEL_RECT.x, BODY_PANEL_RECT.y, BODY_PANEL_RECT.w, BODY_PANEL_RECT.h, 28);
  g.fillStyle = palette.panelBg;
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = palette.panelBorder;
  g.stroke();

  if (view === 'result') {
    drawResultView(g, input, palette);
  } else if (view === 'details') {
    drawDetailsView(g, input, palette);
  } else {
    drawFactView(g, input, palette);
  }

  for (let i = 0; i < vm.buttons.length; i++) {
    const b = vm.buttons[i];
    drawUiButton(g, actionRects[i], palette, {
      label: vrT(b.label),
      variant: b.primary ? 'primary' : 'secondary',
      focused: i === selectedIndex,
      armProgress: b.primary ? armProgress : 1,
      textSize,
      baseFontPx: UI_TYPE.body,
    });
  }

  const armed = armProgress >= 1 - 1e-4;
  const footerText = armed
    ? (formatTouchFooter(names) ?? vrT('Stick left/right changes view  •  {0} or Trigger selects', names.confirm))
    : vrT('Release buttons — ready in a moment…');
  if (timerLine) {
    const footerRect: UiRect = { x: 60, y: 966, w: UI_CARD.px - 120, h: 44 };
    const footerFit = fitText(footerText, footerRect, { sizePx: UI_TYPE.small, textSize: 1, weight: 600 }, measure);
    drawFittedText(g, footerFit, footerRect, {
      align: 'center',
      vAlign: 'middle',
      color: armed ? palette.mutedFg : palette.accentFg,
    });
    g.font = `600 ${UI_TYPE.floor}px ${PANEL_FONT}`;
    g.fillStyle = palette.accentSecondaryFg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(timerLine, UI_CARD.px * 0.5, 1034, UI_CARD.px - 120);
  } else {
    const footerRect: UiRect = { x: 60, y: 974, w: UI_CARD.px - 120, h: 72 };
    const footerFit = fitText(
      footerText,
      footerRect,
      { sizePx: UI_TYPE.small, textSize, weight: 600 },
      measure,
    );
    drawFittedText(g, footerFit, footerRect, {
      align: 'center',
      vAlign: 'middle',
      color: armed ? palette.mutedFg : palette.accentFg,
    });
  }

  return hitRects;
}
