import { describe, expect, it } from 'vitest';
import {
  DUO_LEFT_HANDED_KEY,
  DUO_FOLD_SEEN_KEY,
  duoSplitEquals,
  duoSplitForMode,
  duoSplitForStage,
  foldRectInSafeArea,
  foldsFromViewportSegments,
  HINGE_LIFT_AT_WIDE,
  HINGE_MOUTH_AWAY,
  HINGE_PITCH_AT_WIDE,
  hingeMouthEased,
  hingeMouthPose,
  hingeStatusFromAndroid,
  hingeUpperLift,
  hingeUpperPitchDegrees,
  makeDuoSplit,
} from '../src/config/duoSplit';
import {
  mouthContactIndex,
  mouthFlossGapsInOrder,
  mouthTeeth,
  mouthToothOutline,
  stageMapArea,
  TEETH_PER_QUARTER,
  toothAtSurfaceSecond,
} from '../src/config/mouthMapGeometry';
import { BrushQuadrant } from '../src/config/brushCoach';
import {
  clientToCanvasNdc,
  readCanvasViewport,
  rectOverlapsCanvas,
} from '../src/engine/canvasViewport';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';
import { FoldMonitor } from '../src/engine/foldMonitor';
import { drawWholeMouthMap, MAP_MAX_ASPECT } from '../src/ui/duo/DuoBrushOverview';
import { drawStageMap } from '../src/ui/duo/DuoStagePanel';
import { EventBus } from '../src/engine/EventBus';
import { SaveSystem } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';

describe('DuoSplit (twin of Swift DuoSplitTests)', () => {
  it('keeps the exact storage keys shared with native-apple', () => {
    expect(DUO_LEFT_HANDED_KEY).toBe('mouthlife.leftHanded');
    expect(DUO_FOLD_SEEN_KEY).toBe('mouthlife.duoFoldSeen');
  });

  it('splits a book fold side-by-side with a clear 24 px gutter', () => {
    const size = { width: 880, height: 620 };
    const split = makeDuoSplit([{ x: 470, y: 0, width: 0, height: 620 }], size, { right: 0 });
    expect(split).not.toBeNull();
    expect(split!.axis).toBe('sideBySide');
    expect(split!.firstRect).toEqual({ x: 0, y: 0, width: 446, height: 620 });
    expect(split!.secondRect).toEqual({ x: 494, y: 0, width: 386, height: 620 });
    expect(split!.viewportTrailing).toBe(434);
    expect(split!.viewportBottom).toBe(0);
  });

  it('stacks a Tabletop fold with the upright page first', () => {
    const size = { width: 640, height: 860 };
    const split = makeDuoSplit([{ x: 0, y: 420, width: 640, height: 20 }], size, { bottom: 20 });
    expect(split).not.toBeNull();
    expect(split!.axis).toBe('stacked');
    expect(split!.firstRect.y + split!.firstRect.height).toBe(430 - 24);
    expect(split!.secondRect.y).toBe(430 + 24);
    expect(split!.viewportBottom).toBe(860 - 406 + 20);
    expect(split!.viewportTrailing).toBe(0);
  });

  it('plays a Tabletop stage on the flat page under the thumbs', () => {
    const size = { width: 640, height: 860 };
    const split = makeDuoSplit([{ x: 0, y: 420, width: 640, height: 20 }], size, {
      bottom: 20,
      top: 44,
    })!;
    expect(split.scenePage).toBe('first');
    expect(split.sceneRect).toEqual(split.firstRect);
    expect(split.viewportTop).toBe(0);

    const stage = duoSplitForStage(split, false);
    expect(stage.scenePage).toBe('second');
    expect(stage.sceneRect).toEqual(split.secondRect);
    expect(stage.panelRect).toEqual(split.firstRect);
    expect(stage.viewportTop).toBe(430 + 24 + 44);
    expect(stage.viewportBottom).toBe(0);
    expect(stage.viewportTrailing).toBe(0);
    expect(stage.viewportLeading).toBe(0);
    // Tabletop has no left or right page: left-handed play is identical
    expect(duoSplitEquals(duoSplitForStage(split, true), stage)).toBe(true);
  });

  it('plays a Book stage on the right page, or the left page for a left-handed player', () => {
    const size = { width: 880, height: 620 };
    const split = makeDuoSplit([{ x: 470, y: 0, width: 0, height: 620 }], size, {
      right: 60,
      left: 0,
    })!;
    const right = duoSplitForStage(split, false);
    expect(right.scenePage).toBe('second');
    expect(right.sceneRect).toEqual({ x: 494, y: 0, width: 386, height: 620 });
    expect(right.panelRect).toEqual(split.firstRect);
    expect(right.viewportLeading).toBe(494);
    expect(right.viewportTrailing).toBe(0);
    expect(right.viewportTop).toBe(0);
    expect(right.viewportBottom).toBe(0);

    const left = duoSplitForStage(split, true);
    expect(duoSplitEquals(left, split)).toBe(true);
    expect(left.sceneRect).toEqual(split.firstRect);
    expect(left.viewportTrailing).toBe(880 - 446 + 60);
    expect(left.viewportLeading).toBe(0);
  });

  it('returns null without a usable fold or during finales and full-screen modes', () => {
    const size = { width: 880, height: 620 };
    expect(makeDuoSplit([], size)).toBeNull();
    // page under 300 px (Split View / narrow window)
    expect(makeDuoSplit([{ x: 250, y: 0, width: 0, height: 620 }], size)).toBeNull();
    // camera cutout (not a fold spanning the screen)
    expect(makeDuoSplit([{ x: 400, y: 0, width: 80, height: 40 }], size)).toBeNull();
    expect(makeDuoSplit([{ x: 470, y: 0, width: 0, height: 620 }], { width: 0, height: 0 })).toBeNull();

    const folds = [{ x: 470, y: 0, width: 0, height: 620 }];
    expect(duoSplitForMode(folds, size, {}, 'HUB', true, false)).toBeNull();
    expect(duoSplitForMode(folds, size, {}, 'COSMIC_INTRO', false, false)).toBeNull();
    expect(duoSplitForMode(folds, size, {}, 'REPORT', false, false)).toBeNull();
    expect(duoSplitForMode(folds, size, {}, 'ARCADE', false, false)?.scenePage).toBe('second');
    expect(duoSplitForMode(folds, size, {}, 'PULP_RESCUE', false, true)?.scenePage).toBe('first');
  });

  it('converts outer Viewport Segments and safe-area offsets cleanly', () => {
    const sideSegments = [
      { x: 0, y: 0, width: 450, height: 640 },
      { x: 470, y: 0, width: 450, height: 640 },
    ];
    expect(foldsFromViewportSegments(sideSegments)).toEqual([
      { x: 450, y: 0, width: 20, height: 640 },
    ]);
    const stackedSegments = [
      { x: 0, y: 0, width: 640, height: 420 },
      { x: 0, y: 420, width: 640, height: 420 },
    ];
    expect(foldsFromViewportSegments(stackedSegments)).toEqual([
      { x: 0, y: 420, width: 640, height: 0 },
    ]);
    expect(
      foldRectInSafeArea({ x: 460, y: 24, width: 0, height: 620 }, { left: 16, top: 24 })
    ).toEqual({ x: 444, y: 0, width: 0, height: 620 });
  });
});

describe('DuoHingeMouth (twin of Swift DuoHingeMouthTests)', () => {
  it('only shows the upper jaw for a partly open hinge without Reduce Motion', () => {
    expect(hingeMouthPose(null, 90, false)).toEqual(HINGE_MOUTH_AWAY);
    expect(hingeMouthPose('closed', 0, false)).toEqual(HINGE_MOUTH_AWAY);
    expect(hingeMouthPose('fullyOpen', 180, false)).toEqual(HINGE_MOUTH_AWAY);
    expect(hingeMouthPose('partiallyOpen', 90, true)).toEqual(HINGE_MOUTH_AWAY);
    expect(hingeMouthPose('partiallyOpen', Number.NaN, false)).toEqual(HINGE_MOUTH_AWAY);
  });

  it('maps hinge angle smoothly from teeth shut (86°) to wide open (125°) and faded flat (174°)', () => {
    const shut = hingeMouthPose('partiallyOpen', 86, false);
    expect(shut.open01).toBe(0);
    expect(shut.upperOpacity).toBe(1);
    const half = hingeMouthPose('partiallyOpen', 105.5, false);
    expect(half.open01).toBeCloseTo(0.5, 9);
    const wide = hingeMouthPose('partiallyOpen', 130, false);
    expect(wide.open01).toBe(1);
    expect(hingeUpperLift(wide)).toBe(HINGE_LIFT_AT_WIDE);
    expect(hingeUpperPitchDegrees(wide)).toBe(HINGE_PITCH_AT_WIDE);
    expect(hingeUpperLift(shut)).toBe(0);
    expect(hingeUpperPitchDegrees(shut)).toBe(0);
    const flat = hingeMouthPose('partiallyOpen', 175, false);
    expect(flat.upperOpacity).toBe(0);
    const fading = hingeMouthPose('partiallyOpen', 161, false);
    expect(fading.upperOpacity).toBeGreaterThan(0);
    expect(fading.upperOpacity).toBeLessThan(1);
  });

  it('fades in at the target gap and fades out keeping its gap without overshoot', () => {
    const target = hingeMouthPose('partiallyOpen', 86, false);
    const first = hingeMouthEased(HINGE_MOUTH_AWAY, target, 1 / 120);
    expect(first.open01).toBe(0);
    expect(first.upperOpacity).toBeGreaterThan(0);
    expect(first.upperOpacity).toBeLessThan(1);

    let closing = { open01: 0, upperOpacity: 1 };
    for (let i = 0; i < 30; i++) closing = hingeMouthEased(closing, HINGE_MOUTH_AWAY, 1 / 120);
    expect(closing.open01).toBe(0);
    expect(closing.upperOpacity).toBeLessThan(1);

    let pose = HINGE_MOUTH_AWAY;
    const mid = { open01: 0.2, upperOpacity: 1 };
    for (let i = 0; i < 120; i++) pose = hingeMouthEased(pose, mid, 1 / 120);
    expect(pose.open01).toBeCloseTo(0.2, 3);
    expect(pose.upperOpacity).toBeCloseTo(1, 3);

    const jump = hingeMouthEased(HINGE_MOUTH_AWAY, mid, 5);
    expect(jump.open01).toBeGreaterThanOrEqual(0.2);
    expect(jump.upperOpacity).toBeLessThanOrEqual(1);

    expect(hingeStatusFromAndroid('HALF_OPENED', null)).toBe('partiallyOpen');
    expect(hingeStatusFromAndroid('FLAT', 180)).toBe('fullyOpen');
    expect(hingeStatusFromAndroid(null, 110)).toBe('partiallyOpen');
  });
});

describe('MouthMap & StageMap pure geometry (AGENTS invariant 2 mirror alignment)', () => {
  it('places Q1/Q4 on screen-right and Q2/Q3 on screen-left with 7 teeth per quarter', () => {
    const w = 400;
    const h = 320;
    const q1 = mouthTeeth(BrushQuadrant.upperRight, w, h);
    const q2 = mouthTeeth(BrushQuadrant.upperLeft, w, h);
    const q3 = mouthTeeth(BrushQuadrant.lowerLeft, w, h);
    const q4 = mouthTeeth(BrushQuadrant.lowerRight, w, h);
    expect(q1).toHaveLength(TEETH_PER_QUARTER);
    expect(q2).toHaveLength(TEETH_PER_QUARTER);
    expect(q3).toHaveLength(TEETH_PER_QUARTER);
    expect(q4).toHaveLength(TEETH_PER_QUARTER);

    // Screen-right (> w/2) = patient right (Q1, Q4); screen-left (< w/2) = patient left (Q2, Q3)
    expect(q1[6].edge.x).toBeGreaterThan(w / 2);
    expect(q4[6].edge.x).toBeGreaterThan(w / 2);
    expect(q2[6].edge.x).toBeLessThan(w / 2);
    expect(q3[6].edge.x).toBeLessThan(w / 2);
    // Upper jaw above lower jaw (y down)
    expect(q1[0].edge.y).toBeLessThan(h / 2);
    expect(q4[0].edge.y).toBeGreaterThan(h / 2);
    // Every tooth outline closes with finite points
    for (const t of [...q1, ...q2, ...q3, ...q4]) {
      const poly = mouthToothOutline(t);
      expect(poly.length).toBeGreaterThanOrEqual(20);
      expect(poly.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    }
  });

  it('keeps the back molars apart on a card as flat as a half-open foldable gives it', () => {
    // [width, height] of the card: Pixel 9 Pro Fold and Pixel Fold lying half open, and flatter still
    for (const [w, h] of [[821, 234], [639, 229], [810, 215], [639, 243]]) {
      const drawn = Math.min(w, h * MAP_MAX_ASPECT);
      for (const [up, down] of [
        [BrushQuadrant.upperRight, BrushQuadrant.lowerRight],
        [BrushQuadrant.upperLeft, BrushQuadrant.lowerLeft],
      ]) {
        const upper = Math.max(...mouthToothOutline(mouthTeeth(up, drawn, h)[6]).map((p) => p.y));
        const lower = Math.min(...mouthToothOutline(mouthTeeth(down, drawn, h)[6]).map((p) => p.y));
        expect(lower - upper, `${w} x ${h}`).toBeGreaterThan(0);
      }
    }
  });

  it('draws the mouth no wider than that, in the middle of a flat card', () => {
    const moves: number[][] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (target, key: string) =>
        key in target ? target[key] : (...args: number[]) => {
          if (key === 'translate') moves.push(args);
          return { addColorStop: () => undefined };
        },
    }) as unknown as CanvasRenderingContext2D;
    const state = { elapsedSec: 14, stage: 'brushing' as const, awaitingStage: null, mouthwashDurationSec: 60, paused: false, reducedMotion: false };
    drawWholeMouthMap(ctx, 821, 234, state);
    expect(moves[0]).toEqual([(821 - 234 * MAP_MAX_ASPECT) / 2, 0]);
    moves.length = 0;
    drawWholeMouthMap(ctx, 360, 288, state);
    expect(moves[0]).toEqual([0, 0]);
  });

  it('orders all 13 floss contacts per arch from screen-right (0) across midline (6) to screen-left (12)', () => {
    for (const upper of [true, false]) {
      const gaps = mouthFlossGapsInOrder(upper, 400, 320);
      expect(gaps).toHaveLength(13);
      expect(gaps[0].outer.x).toBeGreaterThan(200);
      expect(gaps[6].outer.x).toBeCloseTo(200, 1);
      expect(gaps[12].outer.x).toBeLessThan(200);
    }
    expect(mouthContactIndex(-1, true)).toBe(6);
    expect(mouthContactIndex(5, true)).toBe(0);
    expect(mouthContactIndex(5, false)).toBe(12);
  });

  it('steps the toothbrush pacer front-to-back and partway back over 10 s, and fits every city map', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(toothAtSurfaceSecond)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 5, 4, 3,
    ]);
    for (const c of Object.values(PLAYABLE_CARTRIDGES)) {
      const area = stageMapArea(c);
      expect(area.maxX - area.minX).toBeGreaterThan(10);
      expect(area.maxZ - area.minZ).toBeGreaterThan(10);
    }
  });
});

describe('Canvas-relative sizing & raycast NDC (agy rule, docs/android-plan.md §4)', () => {
  it('maps pointer client coords to NDC inside a right-hand Book or bottom Tabletop canvas', () => {
    const rightPage = readCanvasViewport({
      getBoundingClientRect: () => ({ left: 494, top: 0, width: 386, height: 620 }),
    });
    expect(clientToCanvasNdc(494 + 193, 310, rightPage)).toEqual({ x: 0, y: 0 });
    expect(clientToCanvasNdc(494, 0, rightPage)).toEqual({ x: -1, y: 1 });

    // Falls back to window dimensions when headless/JSDOM reports 0x0
    const fallback = readCanvasViewport(
      { getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }) },
      { innerWidth: 800, innerHeight: 600 }
    );
    expect(fallback).toEqual({ left: 0, top: 0, width: 800, height: 600 });

    // Companion deck on the left page does not occlude the 3D canvas on the right page
    expect(
      rectOverlapsCanvas(
        { left: 12, top: 400, right: 440, bottom: 600, width: 428, height: 200 },
        { left: 494, top: 0, width: 386, height: 620 }
      )
    ).toBe(false);
    expect(
      rectOverlapsCanvas(
        { left: 510, top: 420, right: 860, bottom: 600, width: 350, height: 180 },
        { left: 494, top: 0, width: 386, height: 620 }
      )
    ).toBe(true);
  });
});

function makeMockCanvas2D(): { ctx: CanvasRenderingContext2D; calls: string[] } {
  const calls: string[] = [];
  const noop = () => {};
  const ctx = {
    clearRect: () => calls.push('clearRect'),
    save: noop,
    restore: noop,
    scale: noop,
    translate: noop,
    clip: noop,
    setLineDash: noop,
    beginPath: () => calls.push('beginPath'),
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arcTo: noop,
    arc: () => calls.push('arc'),
    ellipse: () => calls.push('ellipse'),
    bezierCurveTo: noop,
    quadraticCurveTo: noop,
    fillRect: () => calls.push('fillRect'),
    fill: () => calls.push('fill'),
    stroke: () => calls.push('stroke'),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

describe('FoldMonitor & 2D Duo companion renderers (StageMap & WholeMouthMap)', () => {
  it('detects browser Viewport Segments, marks foldSeen, swaps stage pages for Left-Handed, and collapses for finales', () => {
    const listeners: Array<() => void> = [];
    const fakeWin = {
      innerWidth: 900,
      innerHeight: 640,
      location: { search: '' },
      visualViewport: {
        segments: [
          { x: 0, y: 0, width: 440, height: 640 },
          { x: 460, y: 0, width: 440, height: 640 },
        ],
        addEventListener: (_t: string, fn: () => void) => listeners.push(fn),
        removeEventListener: () => {},
      },
      addEventListener: (_t: string, fn: () => void) => listeners.push(fn),
      removeEventListener: () => {},
      getComputedStyle: () => ({
        paddingTop: '0px',
        paddingRight: '0px',
        paddingBottom: '0px',
        paddingLeft: '0px',
      }),
    } as unknown as Window;

    const monitor = new FoldMonitor(fakeWin);
    monitor.setContext('ARCADE', false, false);
    monitor.recompute();

    const rightHanded = monitor.getSplit();
    expect(rightHanded).not.toBeNull();
    expect(rightHanded!.axis).toBe('sideBySide');
    expect(rightHanded!.scenePage).toBe('second');

    monitor.setLeftHanded(true);
    expect(monitor.getSplit()!.scenePage).toBe('first');

    // Finales play across one big full screen
    monitor.setContext('ARCADE', true, false);
    expect(monitor.getSplit()).toBeNull();
    monitor.dispose();
  });

  it('draws WholeMouthMap across brushing, floss, rinse, and awaiting-Start states without error', () => {
    const { ctx, calls } = makeMockCanvas2D();
    for (const state of [
      { elapsedSec: 14, stage: 'brushing' as const, awaitingStage: null, mouthwashDurationSec: 60, paused: false, reducedMotion: false },
      { elapsedSec: 120, stage: 'brushing' as const, awaitingStage: 'flossBonus' as const, mouthwashDurationSec: 60, paused: true, reducedMotion: false },
      { elapsedSec: 138, stage: 'flossBonus' as const, awaitingStage: null, mouthwashDurationSec: 60, paused: false, reducedMotion: false },
      { elapsedSec: 185, stage: 'mouthwashBonus' as const, awaitingStage: null, mouthwashDurationSec: 60, paused: false, reducedMotion: true },
    ]) {
      drawWholeMouthMap(ctx, 360, 288, state);
    }
    expect(calls.filter((c) => c === 'clearRect')).toHaveLength(4);
    expect(calls.includes('ellipse')).toBe(true);
    expect(calls.includes('fill')).toBe(true);
    expect(calls.includes('stroke')).toBe(true);
  });

  it('draws StageMap across every city cartridge including sealed districts and active Scan rings', () => {
    const bus = new EventBus();
    const save = new SaveSystem(bus).load(0);
    const session = new WorldSession(bus);
    const { ctx, calls } = makeMockCanvas2D();
    for (const cartridge of Object.values(PLAYABLE_CARTRIDGES)) {
      session.loadCartridge(cartridge, save, cartridge.id === 'pulp_rescue' ? 'PULP_RESCUE' : 'ARCADE');
      if (session.sealedDistricts.length > 0) session.sealedDistricts[0] = true;
      session.discloseActiveRemaining = 1.5;
      session.discloseOrigin = { x: session.probePos.x, z: session.probePos.z };
      drawStageMap(ctx, 340, 200, session);
    }
    expect(calls.filter((c) => c === 'clearRect')).toHaveLength(
      Object.keys(PLAYABLE_CARTRIDGES).length
    );
    expect(calls.includes('fillRect')).toBe(true);
    expect(calls.includes('arc')).toBe(true);
  });
});
