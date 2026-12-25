import {
  BrushQuadrant,
  BrushSurface,
  evaluateBrushPhase,
  isPatientRightQuadrant,
  isUpperQuadrant,
  type BrushQuadrantIdx,
  type BrushSurfaceIdx,
  type PacerStage,
} from '../../config/brushCoach';
import { BRUSH_ALONG_TOTAL_SEC } from '../../config/gameConfig';
import {
  archPoint,
  mixPoint,
  mouthAnglesIn,
  mouthArch,
  mouthContactIndex,
  mouthFlossGapsInOrder,
  mouthGaps,
  mouthTeeth,
  mouthToothOutline,
  mouthUnit,
  toothAt,
  toothAtSurfaceSecond,
  unitPoint,
  type MouthPoint,
  type MouthTooth,
} from '../../config/mouthMapGeometry';
import { uiTranslator } from '../../i18n/uiTranslator';

export interface DuoBrushState {
  elapsedSec: number;
  stage: PacerStage;
  awaitingStage: PacerStage | null;
  mouthwashDurationSec: number;
  paused: boolean;
  reducedMotion: boolean;
}

const SURFACE_FILL: Record<BrushSurfaceIdx, string> = {
  [BrushSurface.outerCheek]: '#38bdf8',
  [BrushSurface.chewingGrooves]: '#fbbf24',
  [BrushSurface.innerTongue]: '#2dd4bf',
};

function tracePolygon(ctx: CanvasRenderingContext2D, pts: readonly MouthPoint[]): void {
  if (!pts.length) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function traceSmoothLine(ctx: CanvasRenderingContext2D, pts: readonly MouthPoint[]): void {
  if (!pts.length) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length < 3) {
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    return;
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const to = i === pts.length - 2 ? pts[i + 1] : mixPoint(pts[i], pts[i + 1], 0.5);
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, to.x, to.y);
  }
}

/** Teeth already brushed: clean, solid ivory (the watches' `cleanTooth`). */
const CLEAN_TOOTH = 'rgb(199, 181, 158)';
const BRUSH_GOLD = '#fbbf24';
/** The handle's length past the head (times a tooth), and where its gold grip begins. */
const HANDLE = 1.15;
const GRIP_FROM = 0.42;

/** The toothbrush as points, shared by the drawing and by the fit below (twin of the watches' `BrushShape`). */
function brushShape(
  teeth: readonly MouthTooth[],
  u: number,
  surface: BrushSurfaceIdx,
  position: number
) {
  const p = Math.min(teeth.length - 1, Math.max(0, position));
  const i0 = Math.floor(p);
  const i1 = Math.min(teeth.length - 1, i0 + 1);
  const f = p - i0;
  const a = teeth[i0];
  const b = teeth[i1];
  const edge = mixPoint(a.edge, b.edge, f);
  const along = unitPoint(mixPoint(a.along, b.along, f));
  const inward = unitPoint(mixPoint(a.inward, b.inward, f));
  const depth = a.depth + (b.depth - a.depth) * f;
  const pt = (x: number, y: number): MouthPoint => ({
    x: edge.x + along.x * x + inward.x * y,
    y: edge.y + along.y * x + inward.y * y,
  });

  const s = teeth.reduce((acc, t) => acc + t.length, 0) / teeth.length;
  const headL = s * 1.45;
  const gap = u * 0.004;
  const bristles: [MouthPoint, MouthPoint][] = [];
  const tufts: MouthPoint[] = [];
  let top: number;
  let thick: number;
  let corner: number;
  let neckStart: MouthPoint;
  let handleEnd: MouthPoint;
  if (surface === BrushSurface.chewingGrooves) {
    thick = s * 0.62;
    const cy = depth / 2;
    top = cy - thick / 2;
    corner = thick * 0.4;
    neckStart = pt(-headL / 2, cy);
    handleEnd = pt(-headL / 2 - s * HANDLE, cy);
    for (const row of [-1, 1]) {
      for (let k = 0; k < 4; k++) tufts.push(pt((k - 1.5) * headL * 0.22, cy + row * thick * 0.22));
    }
  } else {
    const outside = surface === BrushSurface.outerCheek;
    thick = s * 0.42;
    const bristleL = s * 0.38;
    const sign = outside ? -1 : 1;
    const base = outside ? -gap : depth + gap;
    const y0 = base + sign * bristleL;
    const y1 = y0 + sign * thick;
    top = Math.min(y0, y1);
    corner = thick * 0.45;
    const mid = (y0 + y1) / 2;
    neckStart = pt(-headL / 2, mid);
    handleEnd = pt(-headL / 2 - s * HANDLE, mid + sign * s * 0.28);
    for (let k = 0; k < 4; k++) {
      const x = (k - 1.5) * headL * 0.24;
      bristles.push([pt(x, base), pt(x, y0)]);
    }
  }

  // the head, with rounded corners
  const head: MouthPoint[] = [];
  const turns: [number, number, number][] = [
    [headL / 2 - corner, top + corner, -Math.PI / 2],
    [headL / 2 - corner, top + thick - corner, 0],
    [-headL / 2 + corner, top + thick - corner, Math.PI / 2],
    [-headL / 2 + corner, top + corner, Math.PI],
  ];
  for (const [cx, cy, a0] of turns) {
    for (let k = 0; k <= 5; k++) {
      const angle = a0 + (Math.PI / 2) * (k / 5);
      head.push(pt(cx + Math.cos(angle) * corner, cy + Math.sin(angle) * corner));
    }
  }

  const neckW = s * 0.22;
  return {
    head,
    corners: [
      pt(-headL / 2, top),
      pt(headL / 2, top),
      pt(headL / 2, top + thick),
      pt(-headL / 2, top + thick),
    ],
    bristles,
    tufts,
    neckStart,
    gripStart: mixPoint(neckStart, handleEnd, GRIP_FROM),
    handleEnd,
    neckW,
    gripW: neckW * 1.12,
    bristleW: s * 0.15,
    tuftR: s * 0.085,
    rim: Math.max(1.2, u * 0.012) * 2,
  };
}

/**
 * How far the card's mouth is drawn in from its edges (1 = not at all), so the whole outside
 * toothbrush stays on the card at every tooth of every quarter.
 */
function brushFit(w: number, h: number, u: number): number {
  if (lastFit.w === w && lastFit.h === h) return lastFit.fit;
  let side = 0;
  let over = 0;
  const include = (p: MouthPoint, by: number) => {
    side = Math.max(side, by - p.x, p.x + by - w);
    over = Math.max(over, by - p.y, p.y + by - h);
  };
  for (const q of Object.values(BrushQuadrant)) {
    const teeth = mouthTeeth(q, w, h);
    for (let step = 0; step <= (teeth.length - 1) * 10; step++) {
      const brush = brushShape(teeth, u, BrushSurface.outerCheek, step / 10);
      for (const c of brush.corners) include(c, brush.rim);
      include(brush.handleEnd, brush.neckW / 2 + brush.rim);
    }
  }
  lastFit = { w, h, fit: Math.min(w / (w + 2 * side), h / (h + 2 * over)) };
  return lastFit.fit;
}
/** The card is drawn 15 times a second and hardly ever changes its size. */
let lastFit = { w: 0, h: 0, fit: 1 };

/**
 * The widest the mouth is drawn, times its height: on a flatter card (a foldable half open on a
 * table) the back molars would run into each other, so it keeps this shape in the card's middle.
 */
export const MAP_MAX_ASPECT = 2.4;

/**
 * Draws the 28-tooth whole-mouth mirror dental chart + toothbrush/floss/rinse pacer (twin of Swift
 * `BrushOverviewPanel` & Kotlin `MouthMap` / `MouthPacer` / `FlossPacer`). Screen-right = patient right.
 */
export function drawWholeMouthMap(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: DuoBrushState
): void {
  ctx.clearRect(0, 0, w, h);
  if (w < 16 || h < 16) return;
  const mapW = Math.min(w, h * MAP_MAX_ASPECT);
  ctx.save();
  ctx.translate((w - mapW) / 2, 0);
  w = mapW;

  const shownStage: PacerStage = state.awaitingStage ?? state.stage;
  const evalElapsed = state.awaitingStage === null ? state.elapsedSec : 0;
  const phase = evaluateBrushPhase(evalElapsed, shownStage, state.mouthwashDurationSec);
  const u = mouthUnit(w, h);

  // the mouth and its pacer are drawn in from the edges, to leave the whole brush room
  const fit = brushFit(w, h, u);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(fit, fit);
  ctx.translate(-w / 2, -h / 2);

  // 1. Tongue silhouette in lower jaw
  const lower = mouthArch(false, w, h);
  const frontDepth = mouthTeeth(BrushQuadrant.lowerRight, w, h)[0].depth;
  const tipY = lower.cy + lower.ry - frontDepth - Math.max(2, u * 0.02);
  const baseY = lower.cy + lower.ry * 0.3;
  const bw = lower.rx * 0.38;
  const rise = tipY - baseY;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(lower.cx - bw, baseY);
  ctx.bezierCurveTo(
    lower.cx - bw,
    tipY - rise * 0.2,
    lower.cx - bw * 0.6,
    tipY,
    lower.cx,
    tipY
  );
  ctx.bezierCurveTo(
    lower.cx + bw * 0.6,
    tipY,
    lower.cx + bw,
    tipY - rise * 0.2,
    lower.cx + bw,
    baseY
  );
  ctx.quadraticCurveTo(lower.cx, baseY - rise * 0.35, lower.cx - bw, baseY);
  ctx.closePath();
  ctx.fillStyle = 'rgba(244, 114, 182, 0.26)';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(lower.cx, baseY + rise * 0.05);
  ctx.lineTo(lower.cx, tipY - rise * 0.35);
  ctx.strokeStyle = 'rgba(244, 114, 182, 0.38)';
  ctx.lineWidth = Math.max(1, u * 0.009);
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();

  // 2. Rinse water fill & wavy waterline
  if (shownStage === 'mouthwashBonus') {
    const cx = w / 2;
    const cy = h / 2;
    const rx = w * 0.42 - u * 0.1;
    const ry = h * 0.4 - u * 0.1;
    if (rx > 4 && ry > 4) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.clip();

      const level = cy - ry * 0.15;
      const amp = Math.max(1.2, u * 0.018);
      ctx.beginPath();
      for (let k = 0; k <= 32; k++) {
        const px = cx - rx + (2 * rx * k) / 32;
        const py = level + Math.sin((k / 32) * Math.PI * 5) * amp;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.lineTo(cx + rx, cy + ry);
      ctx.lineTo(cx - rx, cy + ry);
      ctx.closePath();
      ctx.fillStyle = 'rgba(192, 132, 252, 0.30)';
      ctx.fill();

      ctx.beginPath();
      for (let k = 0; k <= 32; k++) {
        const px = cx - rx + (2 * rx * k) / 32;
        const py = level + Math.sin((k / 32) * Math.PI * 5) * amp;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = Math.max(1.5, u * 0.018);
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }
  }

  // 3. Four dental quadrants
  const quarterDur = BRUSH_ALONG_TOTAL_SEC / 4;
  const inQuarter = evalElapsed % quarterDur;
  const nextQuad: number =
    shownStage === 'brushing' && inQuarter >= quarterDur - 3 && phase.quadrant < 3
      ? phase.quadrant + 1
      : -1;

  const quadrants: BrushQuadrantIdx[] = [
    BrushQuadrant.upperRight,
    BrushQuadrant.upperLeft,
    BrushQuadrant.lowerLeft,
    BrushQuadrant.lowerRight,
  ];
  const thin = Math.max(1, u * 0.009);
  const mark = Math.max(1.3, u * 0.013);

  for (const q of quadrants) {
    const arch = mouthArch(isUpperQuadrant(q), w, h);
    const teeth = mouthTeeth(q, w, h);
    const outlines = teeth.map(mouthToothOutline);
    const [front, back] = mouthAnglesIn(q, w, h);

    let fill = 'rgba(226, 232, 240, 0.24)';
    let lit = false;
    let activeSurface: BrushSurfaceIdx | null = null;
    let flossContact: number | null = null;

    if (shownStage === 'brushing') {
      if (q === phase.quadrant) {
        fill = SURFACE_FILL[phase.surface];
        lit = true;
        activeSurface = phase.surface;
      } else if ((phase.completedQuadrantsMask & (1 << q)) !== 0) {
        fill = CLEAN_TOOTH;
      }
    } else if (shownStage === 'flossBonus') {
      if (isUpperQuadrant(q) === phase.flossIsUpper) {
        fill = 'rgba(224, 242, 254, 0.42)';
        flossContact = phase.flossContactIndex;
      } else {
        fill = 'rgba(148, 163, 184, 0.14)';
      }
    }

    // Outer cheek band
    if (activeSurface === BrushSurface.outerCheek) {
      const off = Math.max(1.2, u * 0.013) + mark;
      ctx.save();
      ctx.beginPath();
      for (let k = 0; k <= 24; k++) {
        const p = archPoint(arch, front + ((back - front) * k) / 24, off);
        if (k === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = mark * 1.5;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }

    // Soft glow around active quadrant teeth
    if (activeSurface !== null) {
      for (const [glowW, alpha] of [
        [u * 0.048, 0.18],
        [u * 0.026, 0.3],
      ] as const) {
        ctx.save();
        ctx.strokeStyle = fill;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = glowW;
        ctx.lineJoin = 'round';
        for (const poly of outlines) {
          tracePolygon(ctx, poly);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Teeth fills (ivory once brushed), subtle gloss, and chewing grooves
    const shadowDy = Math.max(1, u * 0.009);
    for (let ti = 0; ti < teeth.length; ti++) {
      const t = teeth[ti];
      const poly = outlines[ti];

      ctx.save();
      ctx.translate(0, shadowDy);
      tracePolygon(ctx, poly);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.fill();
      ctx.restore();

      tracePolygon(ctx, poly);
      ctx.fillStyle = fill;
      ctx.fill();

      if (lit) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.lineWidth = thin;
        ctx.stroke();
      }

      if (activeSurface === BrushSurface.chewingGrooves) {
        drawChewingGroove(ctx, t, poly, u);
      }
    }

    // Inner tongue dashed line
    if (activeSurface === BrushSurface.innerTongue && teeth.length > 0) {
      const off = Math.max(1.2, u * 0.013) + mark / 2;
      const first = teeth[0];
      const last = teeth[teeth.length - 1];
      const pts: MouthPoint[] = [
        toothAt(first, -first.length / 2, first.depth + off),
        ...teeth.map((t) => toothAt(t, 0, t.depth + off)),
        toothAt(last, last.length / 2, last.depth + off),
      ];
      ctx.save();
      ctx.setLineDash([Math.max(3, u * 0.03), Math.max(1.8, u * 0.018)]);
      traceSmoothLine(ctx, pts);
      ctx.strokeStyle = '#2dd4bf';
      ctx.lineWidth = mark * 1.35;
      ctx.stroke();
      ctx.restore();
    }

    // Next-quadrant dashed preview outline
    if (q === nextQuad) {
      ctx.save();
      ctx.setLineDash([Math.max(2, u * 0.02), Math.max(1.5, u * 0.015)]);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
      ctx.lineWidth = thin * 1.3;
      ctx.lineJoin = 'round';
      for (const poly of outlines) {
        tracePolygon(ctx, poly);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Floss threads per gap
    if (flossContact !== null) {
      const threadW = Math.max(1.6, u * 0.018);
      const over = Math.max(1.5, u * 0.014);
      const right = isPatientRightQuadrant(q);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineWidth = threadW;
      for (const g of mouthGaps(q, teeth, arch, over)) {
        const k = mouthContactIndex(g.index, right);
        ctx.strokeStyle =
          k < flossContact
            ? '#fbbf24'
            : k === flossContact
              ? '#ffffff'
              : 'rgba(251, 191, 36, 0.32)';
        ctx.beginPath();
        ctx.moveTo(g.outer.x, g.outer.y);
        ctx.lineTo(g.inner.x, g.inner.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Rinse middle step: interdental droplets
    if (shownStage === 'mouthwashBonus' && phase.mouthwashStepIndex === 1) {
      const r = Math.max(1.2, u * 0.012);
      ctx.fillStyle = '#c084fc';
      for (const g of mouthGaps(q, teeth, arch, 0)) {
        const mid = mixPoint(g.outer, g.inner, 0.5);
        ctx.beginPath();
        ctx.arc(mid.x, mid.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 4. Moving toothbrush or Y-bow floss pick pacer (hidden while awaiting a Start card)
  if (state.awaitingStage === null) {
    if (state.stage === 'brushing') {
      const targetTooth = toothAtSurfaceSecond(phase.phaseElapsedSec);
      drawToothbrushPacer(ctx, w, h, u, phase.quadrant, phase.surface, targetTooth);
    } else if (state.stage === 'flossBonus') {
      drawFlossPickPacer(ctx, w, h, u, phase.flossIsUpper, phase.flossContactIndex);
    }
  }
  ctx.restore();
  ctx.restore();
}

function drawChewingGroove(
  ctx: CanvasRenderingContext2D,
  t: MouthTooth,
  poly: readonly MouthPoint[],
  u: number
): void {
  const l = t.length;
  const d = t.depth;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = Math.max(1, u * 0.009);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (t.index === 5 || t.index === 6) {
    const a = toothAt(t, -l * 0.25, d * 0.22);
    const b = toothAt(t, 0, d * 0.5);
    const c = toothAt(t, l * 0.25, d * 0.22);
    const e = toothAt(t, 0, d * 0.8);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(e.x, e.y);
    ctx.stroke();
  } else if (t.index === 3 || t.index === 4) {
    const a = toothAt(t, -l * 0.22, d * 0.5);
    const b = toothAt(t, l * 0.22, d * 0.5);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  } else {
    tracePolygon(ctx, poly);
    ctx.stroke();
  }
  ctx.restore();
}

function drawToothbrushPacer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  u: number,
  quadrant: BrushQuadrantIdx,
  surface: BrushSurfaceIdx,
  position: number
): void {
  const brush = brushShape(mouthTeeth(quadrant, w, h), u, surface, position);
  const { rim, neckW, gripW, bristleW } = brush;
  const chewing = surface === BrushSurface.chewingGrooves;
  const line = (from: MouthPoint, to: MouthPoint, color: string, width: number) => {
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // a dark rim first, then bristles, white neck, gold grip and head
  line(brush.neckStart, brush.gripStart, '#041320', neckW + rim);
  line(brush.gripStart, brush.handleEnd, '#041320', gripW + rim);
  for (const [from, to] of brush.bristles) line(from, to, '#041320', bristleW + rim);
  for (const [from, to] of brush.bristles) line(from, to, '#5eead4', bristleW);
  line(brush.neckStart, brush.gripStart, '#ffffff', neckW);
  line(brush.gripStart, brush.handleEnd, BRUSH_GOLD, gripW);

  tracePolygon(ctx, brush.head);
  if (chewing) {
    // a see-through head, so the grooves still show between the tufts
    ctx.fillStyle = 'rgba(4, 19, 32, 0.45)';
    ctx.fill();
    ctx.strokeStyle = '#041320';
    ctx.lineWidth = rim;
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1.2, u * 0.012);
    ctx.stroke();
    ctx.fillStyle = '#5eead4';
    for (const tuft of brush.tufts) {
      ctx.beginPath();
      ctx.arc(tuft.x, tuft.y, brush.tuftR, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.strokeStyle = '#041320';
    ctx.lineWidth = rim;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }
  ctx.restore();
}

function drawFlossPickPacer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  u: number,
  upper: boolean,
  position: number
): void {
  const gaps = mouthFlossGapsInOrder(upper, w, h);
  if (gaps.length !== 13) return;
  const p = Math.min(12, Math.max(0, position));
  const i0 = Math.floor(p);
  const i1 = Math.min(12, i0 + 1);
  const f = p - i0;
  const outer = mixPoint(gaps[i0].outer, gaps[i1].outer, f);
  const inner = mixPoint(gaps[i0].inner, gaps[i1].inner, f);
  const dir = unitPoint({ x: inner.x - outer.x, y: inner.y - outer.y });
  const handleEnd = { x: inner.x + dir.x * u * 0.13, y: inner.y + dir.y * u * 0.13 };
  const r = Math.max(1.6, u * 0.02);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(inner.x, inner.y);
  ctx.lineTo(handleEnd.x, handleEnd.y);
  ctx.strokeStyle = '#041320';
  ctx.lineWidth = u * 0.05;
  ctx.stroke();
  ctx.strokeStyle = '#e879f9';
  ctx.lineWidth = u * 0.032;
  ctx.stroke();

  for (const pt of [outer, inner]) {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r + u * 0.008, 0, Math.PI * 2);
    ctx.fillStyle = '#041320';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#e879f9';
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Touch-inert whole-mouth companion card on the Duo's second page during 2-Min Brush.
 */
export class DuoBrushOverview {
  readonly root: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly quartersEl: HTMLElement;
  private readonly pillEls: HTMLElement[] = [];
  private lastTitleKey = '';

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'duo-brush-overview glass-card';
    this.root.setAttribute('aria-hidden', 'true');

    this.titleEl = document.createElement('div');
    this.titleEl.className = 'duo-brush-title';

    const mapWrap = document.createElement('div');
    mapWrap.className = 'duo-brush-map-wrap';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'duo-brush-canvas';
    mapWrap.appendChild(this.canvas);

    this.quartersEl = document.createElement('div');
    this.quartersEl.className = 'duo-quarter-row';
    for (let q = 0; q < 4; q++) {
      const pill = document.createElement('span');
      pill.className = 'duo-quarter-pill';
      pill.textContent = String(q + 1);
      this.quartersEl.appendChild(pill);
      this.pillEls.push(pill);
    }

    this.root.append(this.titleEl, mapWrap, this.quartersEl);
  }

  update(state: DuoBrushState): void {
    const shownStage = state.awaitingStage ?? state.stage;
    const titleKey =
      shownStage === 'brushing' ? 'Brushing' : shownStage === 'flossBonus' ? 'Floss' : 'Rinse';
    const translated = uiTranslator.t(titleKey);
    if (translated !== this.lastTitleKey) {
      this.titleEl.textContent = translated;
      this.lastTitleKey = translated;
    }

    const evalElapsed = state.awaitingStage === null ? state.elapsedSec : 0;
    const phase = evaluateBrushPhase(evalElapsed, shownStage, state.mouthwashDurationSec);
    this.quartersEl.hidden = shownStage !== 'brushing';
    if (shownStage === 'brushing') {
      for (let q = 0; q < 4; q++) {
        const done = (phase.completedQuadrantsMask & (1 << q)) !== 0;
        const active = q === phase.quadrant;
        const pill = this.pillEls[q];
        pill.classList.toggle('is-done', done);
        pill.classList.toggle('is-active', active);
      }
    }

    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const cssW = Math.max(180, Math.round(rect?.width || 280));
    const cssH = Math.max(144, Math.round(rect?.height || Math.round(cssW / 1.25)));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pxW = Math.round(cssW * dpr);
    const pxH = Math.round(cssH * dpr);
    if (this.canvas.width !== pxW || this.canvas.height !== pxH) {
      this.canvas.width = pxW;
      this.canvas.height = pxH;
    }
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);
    drawWholeMouthMap(ctx, cssW, cssH, state);
    ctx.restore();
  }
}
