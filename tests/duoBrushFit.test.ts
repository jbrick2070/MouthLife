import { describe, expect, it } from 'vitest';
import { drawWholeMouthMap } from '../src/ui/duo/DuoBrushOverview';

/** A canvas that keeps where the ink lands: every path point, moved and scaled as the canvas would. */
function recordingCanvas() {
  let t = { k: 1, x: 0, y: 0 };
  const stack: (typeof t)[] = [];
  const points: { x: number; y: number; r: number; color: string }[] = [];
  const fills: string[] = [];
  const strokes: string[] = [];
  let path: { x: number; y: number }[] = [];
  const noop = () => {};
  const add = (x: number, y: number) => path.push({ x: t.x + x * t.k, y: t.y + y * t.k });
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    clearRect: noop,
    save: () => stack.push({ ...t }),
    restore: () => {
      t = stack.pop() ?? t;
    },
    translate: (x: number, y: number) => {
      t = { k: t.k, x: t.x + x * t.k, y: t.y + y * t.k };
    },
    scale: (k: number) => {
      t = { ...t, k: t.k * k };
    },
    clip: noop,
    setLineDash: noop,
    beginPath: () => {
      path = [];
    },
    closePath: noop,
    moveTo: add,
    lineTo: add,
    arc: add,
    ellipse: noop,
    bezierCurveTo: noop,
    quadraticCurveTo: noop,
    fill: () => {
      fills.push(String(ctx.fillStyle));
      for (const p of path) points.push({ ...p, r: 0, color: String(ctx.fillStyle) });
    },
    stroke: () => {
      strokes.push(String(ctx.strokeStyle));
      for (const p of path) {
        points.push({ ...p, r: (ctx.lineWidth * t.k) / 2, color: String(ctx.strokeStyle) });
      }
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, points, fills, strokes };
}

const brushing = (elapsedSec: number) => ({
  elapsedSec,
  stage: 'brushing' as const,
  awaitingStage: null,
  mouthwashDurationSec: 60,
  paused: false,
  reducedMotion: false,
});

describe('the folding-phone brushing overview', () => {
  it('keeps the whole toothbrush on the card, at every tooth of every quarter', () => {
    for (const [w, h] of [
      [440, 352],
      [400, 640],
      [600, 300],
    ]) {
      // the outside surface is the first ten seconds of each thirty-second quarter
      for (let quarter = 0; quarter < 4; quarter++) {
        for (let second = 0; second < 10; second++) {
          const card = recordingCanvas();
          drawWholeMouthMap(card.ctx, w, h, brushing(quarter * 30 + second + 0.5));
          // One check of the point farthest out: thousands of `expect` calls are what makes a test slow.
          let farthest = -Infinity;
          let color = '';
          for (const p of card.points) {
            const out = Math.max(p.r - p.x, p.x + p.r - w, p.r - p.y, p.y + p.r - h);
            if (out <= farthest) continue;
            farthest = out;
            color = p.color;
          }
          expect(card.points.length).toBeGreaterThan(0);
          expect(card.points.every((p) => Number.isFinite(p.x + p.y + p.r))).toBe(true);
          expect(farthest, `${w}x${h} at ${quarter * 30 + second} s (${color})`).toBeLessThan(0.5);
        }
      }
    }
  });

  it('shows brushed teeth as solid ivory, without a gold ring', () => {
    const card = recordingCanvas();
    drawWholeMouthMap(card.ctx, 440, 352, brushing(92));
    expect(card.fills.filter((f) => f === 'rgb(199, 181, 158)')).toHaveLength(21);
    expect(card.strokes).not.toContain('rgba(251, 191, 36, 0.92)');
  });
});
