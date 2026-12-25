import {
  BrushQuadrant,
  isPatientRightQuadrant,
  isUpperQuadrant,
  type BrushQuadrantIdx,
} from './brushCoach';
import type { AABB2D, WorldCartridge } from '../engine/types';

/**
 * Pure geometry for the two-screen Duo companion views:
 * 1. Whole-mouth mirror dental chart (`MouthGeometry`, twin of Swift `WatchFaces.swift` & Kotlin
 *    `MouthGeometry.kt` / `Pictures.kt`): screen-right = patient right (`AGENTS.md` invariant 2),
 *    7 teeth per quadrant, 13 ordered floss gaps per arch (`0` right back molar ... `6` midline ...
 *    `12` left back molar), and the tooth pacer curve (`toothAtSurfaceSecond`).
 * 2. Top-down city map framing (`stageMapArea`, twin of Swift `StageMapView.area` in
 *    `ArcadeHudView.swift`): fitted to `playableMaskBoxes` with 1-unit margin, `+x` right, `+z` down.
 */

export interface MouthPoint {
  readonly x: number;
  readonly y: number;
}

export interface MouthTooth {
  readonly index: number;
  readonly edge: MouthPoint;
  readonly along: MouthPoint;
  readonly inward: MouthPoint;
  readonly length: number;
  readonly depth: number;
}

export interface MouthGap {
  readonly index: number;
  readonly outer: MouthPoint;
  readonly inner: MouthPoint;
}

export interface MouthArch {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
}

export const TEETH_PER_QUARTER = 7;

const TOOTH_LENGTHS = [1.0, 0.85, 0.9, 0.95, 0.95, 1.3, 1.3] as const;
const TOOTH_DEPTHS = [0.55, 0.6, 0.8, 0.88, 0.88, 0.82, 0.82] as const;
const TOOTH_LENGTHS_SUM = TOOTH_LENGTHS.reduce((a, b) => a + b, 0);

export function mixPoint(a: MouthPoint, b: MouthPoint, f: number): MouthPoint {
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

export function unitPoint(p: MouthPoint): MouthPoint {
  const len = Math.max(1e-9, Math.hypot(p.x, p.y));
  return { x: p.x / len, y: p.y / len };
}

export function toothAt(t: MouthTooth, x: number, y: number): MouthPoint {
  return {
    x: t.edge.x + t.along.x * x + t.inward.x * y,
    y: t.edge.y + t.along.y * x + t.inward.y * y,
  };
}

export function archNormal(arch: MouthArch, angle: number): MouthPoint {
  return unitPoint({ x: arch.ry * Math.cos(angle), y: arch.rx * Math.sin(angle) });
}

export function archPoint(arch: MouthArch, angle: number, out = 0): MouthPoint {
  const n = archNormal(arch, angle);
  return {
    x: arch.cx + Math.cos(angle) * arch.rx + n.x * out,
    y: arch.cy + Math.sin(angle) * arch.ry + n.y * out,
  };
}

export function mouthUnit(width: number, height: number): number {
  return Math.min(width, height * 1.15);
}

/** Screen-space angle range `[front, back]` for a quadrant (y down, screen-right = patient right). */
export function mouthAngles(q: BrushQuadrantIdx): [number, number] {
  switch (q) {
    case BrushQuadrant.upperRight:
      return [1.5 * Math.PI, 2.0 * Math.PI];
    case BrushQuadrant.upperLeft:
      return [1.5 * Math.PI, 1.0 * Math.PI];
    case BrushQuadrant.lowerLeft:
      return [0.5 * Math.PI, 1.0 * Math.PI];
    case BrushQuadrant.lowerRight:
      return [0.5 * Math.PI, 0.0];
  }
}

/**
 * The same on a mouth of this shape: on a flat one the rows end a little earlier at the back, so the
 * upper and lower back molars do not run into each other at the corners (twin of Swift
 * `MouthMap.angles(_:in:)` and Kotlin `MouthGeometry.angles`).
 */
export function mouthAnglesIn(q: BrushQuadrantIdx, width: number, height: number): [number, number] {
  const [front, back] = mouthAngles(q);
  const early = Math.min(Math.max((0.5 - height / Math.max(1, width)) * 1.25, 0), 0.16);
  return [front, back > front ? back - early : back + early];
}

export function mouthArch(upper: boolean, width: number, height: number): MouthArch {
  const half = mouthUnit(width, height) * 0.03;
  return {
    cx: width / 2,
    cy: height / 2 + (upper ? -half : half),
    rx: width * (upper ? 0.44 : 0.42),
    ry: height * 0.4,
  };
}

export function mouthTeeth(q: BrushQuadrantIdx, width: number, height: number): MouthTooth[] {
  const u = mouthUnit(width, height);
  const arch = mouthArch(isUpperQuadrant(q), width, height);
  const [front, back] = mouthAnglesIn(q, width, height);
  const n = 48;
  const pts: MouthPoint[] = [];
  for (let i = 0; i <= n; i++) {
    pts.push(archPoint(arch, front + ((back - front) * i) / n));
  }
  const acc = new Float64Array(n + 1);
  for (let k = 1; k <= n; k++) {
    acc[k] = acc[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y);
  }
  const gap = Math.max(0.8, u * 0.009);
  const scale = (acc[n] - gap * (TEETH_PER_QUARTER - 0.5)) / TOOTH_LENGTHS_SUM;
  const dir = back > front ? 1 : -1;
  let s = gap / 2;
  const out: MouthTooth[] = [];
  for (let i = 0; i < TEETH_PER_QUARTER; i++) {
    const len = TOOTH_LENGTHS[i] * scale;
    const mid = s + len / 2;
    s += len + gap;
    let k = 1;
    while (k < n && acc[k] < mid) k++;
    const f = (mid - acc[k - 1]) / Math.max(1e-9, acc[k] - acc[k - 1]);
    const a = front + ((back - front) * (k - 1 + f)) / n;
    const nrm = archNormal(arch, a);
    const tangent = unitPoint({
      x: -Math.sin(a) * arch.rx * dir,
      y: Math.cos(a) * arch.ry * dir,
    });
    out.push({
      index: i,
      edge: archPoint(arch, a),
      along: tangent,
      inward: { x: -nrm.x, y: -nrm.y },
      length: len,
      depth: len * TOOTH_DEPTHS[i],
    });
  }
  return out;
}

function roundedRectPoints(l: number, d: number, r: number): MouthPoint[] {
  const out: MouthPoint[] = [];
  const corners: Array<[number, number, number]> = [
    [l / 2 - r, r, -Math.PI / 2],
    [l / 2 - r, d - r, 0],
    [-l / 2 + r, d - r, Math.PI / 2],
    [-l / 2 + r, r, Math.PI],
  ];
  for (const [cx, cy, a0] of corners) {
    for (let k = 0; k <= 5; k++) {
      const a = a0 + (Math.PI / 2) * (k / 5);
      out.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
  }
  return out;
}

function quadCurve(from: MouthPoint, ctrl: MouthPoint, to: MouthPoint, out: MouthPoint[]): void {
  for (let k = 1; k <= 8; k++) {
    const t = k / 8;
    out.push(mixPoint(mixPoint(from, ctrl, t), mixPoint(ctrl, to, t), t));
  }
}

/** Tooth polygon in screen space: flat incisors, pointed canine, oval premolars, rounded molars. */
export function mouthToothOutline(t: MouthTooth): MouthPoint[] {
  const l = t.length;
  const d = t.depth;
  let local: MouthPoint[];
  if (t.index === 0 || t.index === 1) {
    local = roundedRectPoints(l, d, Math.min(l, d) * 0.4);
  } else if (t.index === 2) {
    local = [{ x: 0, y: 0 }];
    quadCurve({ x: 0, y: 0 }, { x: l * 0.42, y: d * 0.05 }, { x: l / 2, y: d * 0.6 }, local);
    quadCurve({ x: l / 2, y: d * 0.6 }, { x: l * 0.5, y: d }, { x: 0, y: d }, local);
    quadCurve({ x: 0, y: d }, { x: -l * 0.5, y: d }, { x: -l / 2, y: d * 0.6 }, local);
    quadCurve({ x: -l / 2, y: d * 0.6 }, { x: -l * 0.42, y: d * 0.05 }, { x: 0, y: 0 }, local);
  } else if (t.index === 3 || t.index === 4) {
    local = [];
    for (let k = 0; k < 24; k++) {
      const a = (2 * Math.PI * k) / 24;
      local.push({ x: (Math.cos(a) * l) / 2, y: d / 2 + (Math.sin(a) * d) / 2 });
    }
  } else {
    local = roundedRectPoints(l, d, Math.min(l, d) * 0.3);
  }
  return local.map((p) => toothAt(t, p.x, p.y));
}

export function mouthGaps(
  q: BrushQuadrantIdx,
  teeth: readonly MouthTooth[],
  arch: MouthArch,
  over: number
): MouthGap[] {
  const out: MouthGap[] = [];
  for (let i = 0; i < teeth.length - 1; i++) {
    const a = teeth[i];
    const b = teeth[i + 1];
    const edge = mixPoint(toothAt(a, a.length / 2, 0), toothAt(b, -b.length / 2, 0), 0.5);
    const inward = { x: (a.inward.x + b.inward.x) / 2, y: (a.inward.y + b.inward.y) / 2 };
    const deep = (a.depth + b.depth) / 2 + over;
    out.push({
      index: i,
      outer: { x: edge.x - inward.x * over, y: edge.y - inward.y * over },
      inner: { x: edge.x + inward.x * deep, y: edge.y + inward.y * deep },
    });
  }
  if (isPatientRightQuadrant(q) && teeth.length > 0) {
    const [front] = mouthAngles(q);
    const mid = archPoint(arch, front);
    const nrm = archNormal(arch, front);
    const deep = teeth[0].depth + over;
    out.push({
      index: -1,
      outer: { x: mid.x + nrm.x * over, y: mid.y + nrm.y * over },
      inner: { x: mid.x - nrm.x * deep, y: mid.y - nrm.y * deep },
    });
  }
  return out;
}

/** Floss contact index `0..12` across an arch (`0` right back molar, `6` midline, `12` left back molar). */
export function mouthContactIndex(gapIndex: number, patientRight: boolean): number {
  if (gapIndex < 0) return 6;
  return patientRight ? 5 - gapIndex : 7 + gapIndex;
}

export function mouthFlossGapsInOrder(upper: boolean, width: number, height: number): MouthGap[] {
  const u = mouthUnit(width, height);
  const over = Math.max(1.5, u * 0.014);
  const byContact = new Map<number, MouthGap>();
  const quads = upper
    ? [BrushQuadrant.upperRight, BrushQuadrant.upperLeft]
    : [BrushQuadrant.lowerLeft, BrushQuadrant.lowerRight];
  const arch = mouthArch(upper, width, height);
  for (const q of quads) {
    const right = isPatientRightQuadrant(q);
    for (const g of mouthGaps(q, mouthTeeth(q, width, height), arch, over)) {
      byContact.set(mouthContactIndex(g.index, right), g);
    }
  }
  const ordered: MouthGap[] = [];
  for (let i = 0; i <= 12; i++) {
    const g = byContact.get(i);
    if (g) ordered.push(g);
  }
  return ordered;
}

/** Tooth index `0..6` stepped once a second across each 10 s surface (`0..6`, then `5, 4, 3`). */
export function toothAtSurfaceSecond(surfaceElapsedSec: number): number {
  const k = Math.min(9, Math.max(0, Math.floor(surfaceElapsedSec)));
  return k < 7 ? k : 12 - k;
}

/** Playable bounding box of a city cartridge with a 1-unit margin (twin of Swift `StageMapView.area`). */
export function stageMapArea(cartridge: Pick<WorldCartridge, 'playableMaskBoxes' | 'worldWidth' | 'worldDepth'>): AABB2D {
  const boxes = cartridge.playableMaskBoxes;
  if (!boxes.length) {
    return {
      minX: 0,
      minZ: 0,
      maxX: Math.max(1, cartridge.worldWidth),
      maxZ: Math.max(1, cartridge.worldDepth),
    };
  }
  let minX = boxes[0].minX;
  let minZ = boxes[0].minZ;
  let maxX = boxes[0].maxX;
  let maxZ = boxes[0].maxZ;
  for (let i = 1; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.minX < minX) minX = b.minX;
    if (b.minZ < minZ) minZ = b.minZ;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxZ > maxZ) maxZ = b.maxZ;
  }
  return { minX: minX - 1, minZ: minZ - 1, maxX: maxX + 1, maxZ: maxZ + 1 };
}
