import { describe, expect, it } from 'vitest';
import { evaluateBrushPhase } from '../src/config/brushCoach';
import { dailyRinsePoints } from '../src/config/rinseVisuals';
import { idleBrushCameraTarget } from '../src/engine/render/brushCamera';
import { RinseBackdrop } from '../src/engine/render/RinseBackdrop';

const rinse = (duration: number, left: number) => ({
  ...evaluateBrushPhase(165 + duration - left, 'mouthwashBonus', duration),
  paused: false, rinseSlosh: 1, rinseHandheld01: 1,
});

describe('rinse and the daily star', () => {
  it.each([30, 60])('uses only the last 4.5 seconds of a %is session for the drain', duration => {
    const scene = new RinseBackdrop();
    const u = scene.mesh.material.uniforms;
    for (const remaining of [duration, duration * 2 / 3, duration / 3, 4.5]) {
      scene.update(1 / 60, rinse(duration, remaining), 0, false);
      expect(scene.mesh.visible).toBe(true);
      expect(u.drain.value).toBeCloseTo(0);
      expect(u.shine.value).toBe(0);
    }
    scene.update(1 / 60, rinse(duration, 2.25), 0, false);
    expect(u.drain.value).toBeCloseTo(.5);
    const target = idleBrushCameraTarget();
    scene.frame(target, false);
    expect(target.upperJaw.offset.y).toBeGreaterThan(idleBrushCameraTarget().upperJaw.offset.y);
    scene.update(.1, null, 8, false);
    expect(u.drain.value).toBe(1);
    expect(u.points.value).toBe(8);
    expect(u.shine.value).toBeGreaterThan(0);
    scene.update(1, null, 8, false);
    expect(u.shine.value).toBe(1);
    scene.update(1, null, 0, false);
    expect(scene.mesh.visible).toBe(false);
    expect(u.shine.value).toBe(0);
  });

  it('holds on pause, even after a change of tilt, and clears on early exit', () => {
    const scene = new RinseBackdrop();
    const state = rinse(30, 2);
    scene.update(.3, state, 0, false);
    const u = scene.mesh.material.uniforms;
    const before = JSON.stringify(u);
    scene.update(4, { ...state, paused: true, rinseSlosh: -1 }, 0, false);
    expect(JSON.stringify(u)).toEqual(before);
    scene.update(.05, null, 0, false);
    expect(scene.mesh.visible).toBe(false);
    expect(u.drain.value).toBe(0);
    scene.update(.1, { ...state, stage: 'flossBonus' }, 0, false);
    expect(scene.mesh.visible).toBe(false);
    scene.update(.1, rinse(60, 59), 0, false);
    expect(u.time.value).toBe(.1);
  });

  it('keeps the image still through the countdown and shows a steady star under Reduce Motion', () => {
    const scene = new RinseBackdrop();
    scene.update(.1, rinse(60, 59), 0, true);
    const u = scene.mesh.material.uniforms;
    const before = JSON.stringify(u);
    scene.update(.1, { ...rinse(60, .1), rinseSlosh: -1 }, 0, true);
    expect(JSON.stringify(u)).toEqual(before);
    expect(u.drain.value).toBe(0);
    scene.update(.1, null, 6, true);
    expect(u.shine.value).toBe(1);
    const target = idleBrushCameraTarget();
    scene.frame(target, true);
    expect(target).toEqual(idleBrushCameraTarget());
  });

  it('varies the pattern across five local dates and keeps the same one all day', () => {
    const points = [0, 1, 2, 3, 4, 5].map(i => dailyRinsePoints(new Date(2026, 11, 30 + i)));
    expect(new Set(points).size).toBe(5);
    expect(points[0]).toBe(points[5]);
    expect(points[0]).toBe(dailyRinsePoints(new Date(2026, 11, 30, 23, 59, 59)));
  });

  it.each([60, 90, 120, 144])('paces a %i Hz touch screen while preserving non-rinse draws', hz => {
    const scene = new RinseBackdrop();
    scene.update(.1, rinse(60, 18), 0, false);
    const frames = Array.from({length: hz}, () => scene.shouldDraw(1/hz, true));
    expect(frames.filter(Boolean).length).toBe(60);
    expect(scene.shouldDraw(.003, false)).toBe(true);
    scene.update(.1, null, 0, false);
    expect(scene.shouldDraw(.003, true)).toBe(true);
  });

  it('absorbs jitter and does not replay the entrance after a change in Reduce Motion', () => {
    const scene = new RinseBackdrop();
    scene.update(1.5, rinse(60, 15), 0, false);
    const draws = Array.from({length: 120}, (_, i) => scene.shouldDraw(i%2 ? 1/150 : .01, true));
    expect(draws.filter(Boolean).length).toBe(60);
    scene.update(.016, rinse(60, 14), 0, true);
    scene.update(.016, rinse(60, 13), 0, false);
    expect(scene.mesh.material.uniforms.fill.value).toBe(1);
  });

  it('changes duration in the final seconds without snapping the jaws shut', () => {
    const scene = new RinseBackdrop();
    scene.update(.016, rinse(30, 2), 0, false);
    const u = scene.mesh.material.uniforms;
    const before = u.drain.value;
    scene.update(.016, rinse(60, 4), 0, false);
    expect(Math.abs(u.drain.value - before)).toBeLessThan(.05);
    for (let i = 1; i <= 120; i++) scene.update(1/60, rinse(60, 4-i/60), 0, false);
    expect(u.drain.value).toBeCloseTo(before);
  });
});
