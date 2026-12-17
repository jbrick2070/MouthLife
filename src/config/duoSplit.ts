import type { AppMode } from '../engine/types';

/**
 * Foldable / dual-screen layout math (twin of Swift `DuoSplit.swift` and `DuoHingeMouth.swift`).
 *
 * Turns a fold reported by Android's Jetpack WindowManager (`FoldingFeature`) or a browser's
 * Viewport Segments API into two pages with a clear band (`gutter`, at least 24 px) on each side of
 * the crease. Returns `null` on non-foldable screens, folded cover displays, or narrow split-screen
 * windows where either page would be smaller than 300 px.
 *
 * The first page (left when open like a book, upright top half in Tabletop) holds the 3D view; the
 * second page holds the companion view (the whole-mouth map in 2-Min Brush, Home's deck). A stage is
 * the exception (`duoSplitForStage`): in Tabletop it plays on the flat page under the thumbs while
 * the city map stands upright; open like a book it plays on the right page, or the left page when
 * Settings' Left-Handed switch is on. Finales and the ending play across one big screen (`null`).
 */

export type DuoAxis = 'sideBySide' | 'stacked';
export type DuoScenePage = 'first' | 'second';

export interface DuoRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface DuoSize {
  readonly width: number;
  readonly height: number;
}

export interface DuoSafeInsets {
  readonly top?: number;
  readonly right?: number;
  readonly bottom?: number;
  readonly left?: number;
}

export interface DuoSplit {
  readonly axis: DuoAxis;
  /** Fold centre line inside the safe-area box (x for `sideBySide`, y for `stacked`). */
  readonly fold: number;
  /** Clear untouchable band on each side of `fold`. */
  readonly gutter: number;
  /** Root box size inside the safe area. */
  readonly size: DuoSize;
  readonly safeTop: number;
  readonly safeTrailing: number;
  readonly safeBottom: number;
  readonly safeLeading: number;
  readonly scenePage: DuoScenePage;
  readonly firstRect: DuoRect;
  readonly secondRect: DuoRect;
  readonly sceneRect: DuoRect;
  readonly panelRect: DuoRect;
  /** Full-bleed viewport insets (px from outer screen edges) shrinking the 3D canvas to `sceneRect`. */
  readonly viewportTop: number;
  readonly viewportTrailing: number;
  readonly viewportBottom: number;
  readonly viewportLeading: number;
}

export const DUO_LEFT_HANDED_KEY = 'mouthlife.leftHanded';
export const DUO_FOLD_SEEN_KEY = 'mouthlife.duoFoldSeen';

export const DUO_MINIMUM_GUTTER = 24;
export const DUO_MINIMUM_PAGE = 300;

function buildDuoSplit(
  axis: DuoAxis,
  fold: number,
  gutter: number,
  size: DuoSize,
  safeTop: number,
  safeTrailing: number,
  safeBottom: number,
  safeLeading: number,
  scenePage: DuoScenePage
): DuoSplit {
  const firstRect: DuoRect =
    axis === 'sideBySide'
      ? { x: 0, y: 0, width: Math.max(0, fold - gutter), height: size.height }
      : { x: 0, y: 0, width: size.width, height: Math.max(0, fold - gutter) };

  const secondRect: DuoRect =
    axis === 'sideBySide'
      ? { x: fold + gutter, y: 0, width: Math.max(0, size.width - fold - gutter), height: size.height }
      : { x: 0, y: fold + gutter, width: size.width, height: Math.max(0, size.height - fold - gutter) };

  const sceneRect = scenePage === 'first' ? firstRect : secondRect;
  const panelRect = scenePage === 'first' ? secondRect : firstRect;

  const viewportTrailing =
    axis === 'sideBySide' && scenePage === 'first'
      ? size.width - (firstRect.x + firstRect.width) + safeTrailing
      : 0;
  const viewportBottom =
    axis === 'stacked' && scenePage === 'first'
      ? size.height - (firstRect.y + firstRect.height) + safeBottom
      : 0;
  const viewportTop =
    axis === 'stacked' && scenePage === 'second' ? secondRect.y + safeTop : 0;
  const viewportLeading =
    axis === 'sideBySide' && scenePage === 'second' ? secondRect.x + safeLeading : 0;

  return {
    axis,
    fold,
    gutter,
    size,
    safeTop,
    safeTrailing,
    safeBottom,
    safeLeading,
    scenePage,
    firstRect,
    secondRect,
    sceneRect,
    panelRect,
    viewportTop,
    viewportTrailing,
    viewportBottom,
    viewportLeading,
  };
}

/**
 * Computes the two-page split for `folds` (in the safe-area coordinate space of `size`), or `null`
 * when no full-span fold leaves two pages at least `DUO_MINIMUM_PAGE` (300 px) long.
 */
export function makeDuoSplit(
  folds: readonly DuoRect[],
  size: DuoSize,
  safe: DuoSafeInsets = {}
): DuoSplit | null {
  if (!(size.width > 0 && size.height > 0)) return null;
  const safeTop = safe.top ?? 0;
  const safeTrailing = safe.right ?? 0;
  const safeBottom = safe.bottom ?? 0;
  const safeLeading = safe.left ?? 0;

  for (const frame of folds) {
    if (!Number.isFinite(frame.width) || !Number.isFinite(frame.height)) continue;
    if (!Number.isFinite(frame.x) || !Number.isFinite(frame.y)) continue;
    const tall = frame.height >= size.height * 0.9 && frame.width < size.width * 0.25;
    const wide = frame.width >= size.width * 0.9 && frame.height < size.height * 0.25;
    if (!tall && !wide) continue;
    const fold = tall ? frame.x + frame.width / 2 : frame.y + frame.height / 2;
    const gutter = Math.max(DUO_MINIMUM_GUTTER, (tall ? frame.width : frame.height) / 2);
    const length = tall ? size.width : size.height;
    if (fold - gutter < DUO_MINIMUM_PAGE || length - fold - gutter < DUO_MINIMUM_PAGE) continue;
    return buildDuoSplit(
      tall ? 'sideBySide' : 'stacked',
      fold,
      gutter,
      size,
      safeTop,
      safeTrailing,
      safeBottom,
      safeLeading,
      'first'
    );
  }
  return null;
}

/**
 * Places a stage's 3D city under the steering hand: flat page in Tabletop; right page in a Book (or
 * left page when `leftHanded` is true).
 */
export function duoSplitForStage(split: DuoSplit, leftHanded: boolean): DuoSplit {
  const page: DuoScenePage = split.axis === 'sideBySide' && leftHanded ? 'first' : 'second';
  if (page === split.scenePage) return split;
  return buildDuoSplit(
    split.axis,
    split.fold,
    split.gutter,
    split.size,
    split.safeTop,
    split.safeTrailing,
    split.safeBottom,
    split.safeLeading,
    page
  );
}

/**
 * Active split for the current game mode (`null` during finales/endings, Cosmic Intro, and Report).
 */
export function duoSplitForMode(
  folds: readonly DuoRect[],
  size: DuoSize,
  safe: DuoSafeInsets,
  mode: AppMode,
  finaleActive: boolean,
  leftHanded: boolean
): DuoSplit | null {
  if (finaleActive) return null;
  if (mode !== 'HUB' && mode !== 'BRUSH_ALONG' && mode !== 'ARCADE' && mode !== 'PULP_RESCUE') {
    return null;
  }
  const base = makeDuoSplit(folds, size, safe);
  if (!base) return null;
  return mode === 'ARCADE' || mode === 'PULP_RESCUE' ? duoSplitForStage(base, leftHanded) : base;
}

/** Structural signature so layout updates fire only when the split actually changes. */
export function duoSplitEquals(a: DuoSplit | null, b: DuoSplit | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.axis === b.axis &&
    a.scenePage === b.scenePage &&
    Math.abs(a.fold - b.fold) < 0.5 &&
    Math.abs(a.gutter - b.gutter) < 0.5 &&
    Math.abs(a.size.width - b.size.width) < 0.5 &&
    Math.abs(a.size.height - b.size.height) < 0.5 &&
    Math.abs(a.safeTop - b.safeTop) < 0.5 &&
    Math.abs(a.safeTrailing - b.safeTrailing) < 0.5 &&
    Math.abs(a.safeBottom - b.safeBottom) < 0.5 &&
    Math.abs(a.safeLeading - b.safeLeading) < 0.5
  );
}

/**
 * Converts outer-window fold bounds (as Android `FoldingFeature.bounds` or CSS Viewport Segments
 * report them) into the inner safe-area space expected by `makeDuoSplit`.
 */
export function foldRectInSafeArea(outerFold: DuoRect, safe: DuoSafeInsets): DuoRect {
  const left = safe.left ?? 0;
  const top = safe.top ?? 0;
  return {
    x: outerFold.x - left,
    y: outerFold.y - top,
    width: outerFold.width,
    height: outerFold.height,
  };
}

/**
 * Extracts a fold rectangle in outer-window coordinates from a browser's `visualViewport.segments`
 * array (W3C Viewport Segments API: two side-by-side or stacked `DOMRect`s on dual-screen / half-open
 * foldable browsers).
 */
export function foldsFromViewportSegments(segments: readonly DuoRect[] | null | undefined): DuoRect[] {
  if (!segments || segments.length !== 2) return [];
  const [s0, s1] = segments;
  if (!s0 || !s1) return [];
  // Side-by-side segments (vertical crease between them)
  const sameRow = Math.abs(s0.y - s1.y) <= 8 && Math.abs(s0.height - s1.height) <= 16;
  if (sameRow) {
    const [left, right] = s0.x <= s1.x ? [s0, s1] : [s1, s0];
    const foldX = left.x + left.width;
    const gap = right.x - foldX;
    if (gap >= -2) {
      return [{ x: foldX, y: Math.min(left.y, right.y), width: Math.max(0, gap), height: Math.max(left.height, right.height) }];
    }
  }
  // Stacked segments (horizontal crease between them)
  const sameCol = Math.abs(s0.x - s1.x) <= 8 && Math.abs(s0.width - s1.width) <= 16;
  if (sameCol) {
    const [top, bottom] = s0.y <= s1.y ? [s0, s1] : [s1, s0];
    const foldY = top.y + top.height;
    const gap = bottom.y - foldY;
    if (gap >= -2) {
      return [{ x: Math.min(top.x, bottom.x), y: foldY, width: Math.max(top.width, bottom.width), height: Math.max(0, gap) }];
    }
  }
  return [];
}

// ---- DuoHingeMouth (twin of Swift `DuoHingeMouth.swift`) ----

export type HingeStatus = 'closed' | 'partiallyOpen' | 'fullyOpen';

export interface HingeMouthPose {
  readonly open01: number;
  readonly upperOpacity: number;
}

export const HINGE_MOUTH_AWAY: HingeMouthPose = { open01: 1, upperOpacity: 0 };

export const HINGE_SHUT_ANGLE = 86;
export const HINGE_WIDE_ANGLE = 125;
export const HINGE_FADE_ANGLE = 150;
export const HINGE_GONE_ANGLE = 174;
export const HINGE_PITCH_AT_WIDE = 26;
export const HINGE_Y = 0.6;
export const HINGE_Z = -5.8;
export const HINGE_LIFT_AT_WIDE = 0.5;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function hingeMouthPose(
  status: HingeStatus | null,
  angleDegrees: number,
  reducedMotion: boolean
): HingeMouthPose {
  if (reducedMotion || status !== 'partiallyOpen' || !Number.isFinite(angleDegrees)) {
    return HINGE_MOUTH_AWAY;
  }
  const angle = Math.min(180, Math.max(0, angleDegrees));
  return {
    open01: smoothstep(HINGE_SHUT_ANGLE, HINGE_WIDE_ANGLE, angle),
    upperOpacity: 1 - smoothstep(HINGE_FADE_ANGLE, HINGE_GONE_ANGLE, angle),
  };
}

export function hingeUpperLift(pose: HingeMouthPose): number {
  return HINGE_LIFT_AT_WIDE * Math.min(1, Math.max(0, pose.open01));
}

export function hingeUpperPitchDegrees(pose: HingeMouthPose): number {
  return HINGE_PITCH_AT_WIDE * Math.min(1, Math.max(0, pose.open01));
}

export function hingeMouthEased(
  current: HingeMouthPose,
  target: HingeMouthPose,
  dt: number
): HingeMouthPose {
  const k = 1 - Math.exp(-12 * Math.max(0, Math.min(0.1, dt)));
  const from = current.upperOpacity < 0.01 ? target.open01 : current.open01;
  const to = target.upperOpacity < 0.01 ? from : target.open01;
  return {
    open01: from + (to - from) * k,
    upperOpacity: current.upperOpacity + (target.upperOpacity - current.upperOpacity) * k,
  };
}

/** Maps Android `TYPE_HINGE_ANGLE` + `FoldingFeature.State` into `HingeStatus`. */
export function hingeStatusFromAndroid(
  foldState: 'FLAT' | 'HALF_OPENED' | null,
  angleDegrees: number | null
): HingeStatus | null {
  if (foldState === 'HALF_OPENED') return 'partiallyOpen';
  if (foldState === 'FLAT') {
    if (angleDegrees !== null && Number.isFinite(angleDegrees) && angleDegrees < HINGE_GONE_ANGLE) {
      return angleDegrees < 30 ? 'closed' : 'partiallyOpen';
    }
    return 'fullyOpen';
  }
  if (angleDegrees !== null && Number.isFinite(angleDegrees)) {
    if (angleDegrees < 30) return 'closed';
    if (angleDegrees < HINGE_GONE_ANGLE) return 'partiallyOpen';
    return 'fullyOpen';
  }
  return null;
}
