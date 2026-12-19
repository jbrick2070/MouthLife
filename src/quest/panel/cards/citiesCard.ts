// In-VR All-Cities selector card (split from OverlayCard.ts in Sprint C2, upgraded to uiKit.ts):
// - Smallest text >= 32 px, titles >= 60 px, every interactive tile and Back button >= 96 px high
//   with >= 16 px gaps, WCAG >= 4.5:1 (or >= 7:1 in highContrast), and non-truncating fitText up to 1.4x.

import type { TextSizePref } from '../../comfortPrefs';
import { vrT } from '../../i18n/vrText';
import {
  DEFAULT_CONTROL_NAMES,
  formatDriveStick,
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
  roundRect,
  UI_BUTTON,
  UI_CARD,
  UI_TYPE,
  type UiRect,
} from '../uiKit';
import type { CityPickerItem } from '../victoryModel';

export interface CitiesCardRenderInput {
  readonly items: readonly CityPickerItem[];
  readonly sparkleSummary: string;
  readonly selectedIndex: number;
  readonly textSize: TextSizePref;
  readonly highContrast: boolean;
  readonly controlNames?: ControlNames;
}

const BACK_BUTTON_RECT: UiRect = { x: UI_CARD.px - 420, y: 34, w: 360, h: 96 };

/** Computes all hit boxes for the All-Cities card (`0..items.length - 1` city tiles, `items.length` Back button). */
export function computeCitiesHitRects(itemCount: number): UiRect[] {
  const cols = 2;
  const rows = Math.max(1, Math.ceil(Math.max(1, itemCount) / cols));
  const padX = 60;
  const colGap = 28;
  const rowGap = 20;
  const gridTop = 166;
  const gridBottom = 992;
  const cardW = Math.floor((UI_CARD.px - padX * 2 - colGap) / cols);
  const cardH = Math.max(
    UI_BUTTON.minHeight,
    Math.min(264, Math.floor((gridBottom - gridTop - rowGap * (rows - 1)) / rows)),
  );
  const rects: UiRect[] = [];
  for (let i = 0; i < itemCount; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    rects.push({
      x: padX + col * (cardW + colGap),
      y: gridTop + row * (cardH + rowGap),
      w: cardW,
      h: cardH,
    });
  }
  rects.push(BACK_BUTTON_RECT);
  return rects;
}

export function drawCitiesCard(
  g: CanvasRenderingContext2D,
  input: CitiesCardRenderInput,
): UiRect[] {
  const { items, sparkleSummary, selectedIndex, textSize, highContrast } = input;
  const palette = getUiPalette('#facc15', '#67e8f9', highContrast);
  const measure = canvasTextMeasure(g);

  drawCardShell(g, palette, '#67e8f9');

  const titleRect: UiRect = { x: 60, y: 30, w: UI_CARD.px - 500, h: 72 };
  const titleFit = fitText(
    vrT('Choose Any City'),
    titleRect,
    { sizePx: UI_TYPE.title, textSize, weight: 800 },
    measure,
  );
  drawFittedText(g, titleFit, titleRect, {
    align: 'left',
    vAlign: 'middle',
    color: palette.titleFg,
  });

  const subRect: UiRect = { x: 60, y: 106, w: UI_CARD.px - 500, h: 48 };
  const subFit = fitText(
    vrT(sparkleSummary),
    subRect,
    { sizePx: UI_TYPE.small, textSize, weight: 600 },
    measure,
  );
  drawFittedText(g, subFit, subRect, {
    align: 'left',
    vAlign: 'middle',
    color: palette.accentSecondaryFg,
  });

  const rects = computeCitiesHitRects(items.length);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const r = rects[i];
    const focused = i === selectedIndex;
    const itemPalette = getUiPalette(item.accentCss, item.secondaryCss, highContrast);

    roundRect(g, r.x, r.y, r.w, r.h, UI_BUTTON.radius);
    g.fillStyle = focused ? itemPalette.secondaryFocusedBg : itemPalette.secondaryBg;
    g.fill();
    g.lineWidth = focused ? UI_BUTTON.focusBorderPx : item.isCurrent ? 4 : UI_BUTTON.idleBorderPx;
    g.strokeStyle = focused
      ? itemPalette.secondaryFocusedBorder
      : item.isCurrent
        ? itemPalette.shellBorder
        : itemPalette.secondaryBorder;
    g.stroke();

    // Left vertical city theme stripe.
    const stripe = g.createLinearGradient(r.x, r.y + 18, r.x, r.y + r.h - 18);
    stripe.addColorStop(0, item.accentCss);
    stripe.addColorStop(1, item.secondaryCss);
    roundRect(g, r.x + 14, r.y + 18, 12, r.h - 36, 6);
    g.fillStyle = stripe;
    g.fill();

    // Top-right status pill.
    const pillW = 228;
    const pillH = 54;
    const pillX = r.x + r.w - pillW - 18;
    const pillY = r.y + 16;
    drawUiPill(
      g,
      { x: pillX, y: pillY, w: pillW, h: pillH },
      vrT(item.statusText),
      itemPalette,
      {
        variant: item.finish === 'pristine' || item.finish === 'clean' || item.statusText.startsWith('✓') ? 'accent' : 'neutral',
        textSize,
        baseFontPx: UI_TYPE.small,
        leadingStar: item.finish === 'pristine',
      },
    );

    // Slot label (e.g., CITY 2 • NEW ORLEANS).
    const campaignMatch = /^CITY (\d+) • /.exec(item.slotLabel);
    const slotText = campaignMatch
      ? vrT('CITY {0} • {1}', campaignMatch[1], vrT(item.shortCity)).toLocaleUpperCase()
      : /^BONUS • /.test(item.slotLabel)
        ? vrT('BONUS • {0}', vrT(item.shortCity)).toLocaleUpperCase()
        : vrT(item.slotLabel);
    const slotRect: UiRect = { x: r.x + 42, y: r.y + 16, w: r.w - pillW - 76, h: 54 };
    const slotFit = fitText(
      slotText,
      slotRect,
      { sizePx: UI_TYPE.small, textSize, weight: 800 },
      measure,
    );
    drawFittedText(g, slotFit, slotRect, {
      align: 'left',
      vAlign: 'middle',
      color: itemPalette.accentFg,
    });

    // City world name.
    const nameRect: UiRect = { x: r.x + 42, y: r.y + 78, w: r.w - 64, h: 88 };
    const nameFit = fitText(
      vrT(item.label),
      nameRect,
      { sizePx: UI_TYPE.button, textSize, weight: 800 },
      measure,
    );
    drawFittedText(g, nameFit, nameRect, {
      align: 'left',
      vAlign: 'middle',
      color: itemPalette.titleFg,
    });

    // Tagline + optional HERE badge.
    const hereSpace = item.isCurrent ? 168 : 0;
    const tagRect: UiRect = {
      x: r.x + 42,
      y: r.y + 172,
      w: r.w - 64 - hereSpace,
      h: Math.max(44, r.h - 186),
    };
    const tagFit = fitText(
      vrT(item.tagline),
      tagRect,
      { sizePx: UI_TYPE.small, textSize, weight: 600 },
      measure,
    );
    drawFittedText(g, tagFit, tagRect, {
      align: 'left',
      vAlign: 'middle',
      color: itemPalette.bodyFg,
    });

    if (item.isCurrent) {
      drawUiPill(
        g,
        { x: r.x + r.w - 166, y: r.y + r.h - 68, w: 148, h: 52 },
        vrT('HERE'),
        itemPalette,
        { variant: 'accent', textSize, baseFontPx: UI_TYPE.small },
      );
    }
  }

  const names = input.controlNames ?? DEFAULT_CONTROL_NAMES;

  // Top-right Back button (index = items.length).
  drawUiButton(g, BACK_BUTTON_RECT, palette, {
    label: vrT('Back  [{0}]', names.back),
    variant: 'secondary',
    focused: selectedIndex === items.length,
    textSize,
    baseFontPx: UI_TYPE.body,
  });

  const footerRect: UiRect = { x: 60, y: 1002, w: UI_CARD.px - 120, h: 56 };
  const footerFit = fitText(
    vrT(
      'Point + Trigger or {0} + {1} to travel   •   {2} to go Back',
      formatDriveStick(names),
      names.confirm,
      names.back,
    ),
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
