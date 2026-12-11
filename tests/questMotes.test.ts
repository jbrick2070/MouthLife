import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AmbientMotes, BUBBLE, BUBBLE_SLOTS, drawnMotes, MOTE_BOX_M, MOTE_CAP, MOTE_DEG, MOTE_GLOW, MOTE_HEIGHT_M, MOTE_PX, setBubblesHiddenForTest, type MoteFrame } from '../src/quest/stage/ambientMotes';

// G3.3: the cab's ambient motes and fresh-clean bubbles (src/quest/stage/ambientMotes.ts): one draw of
// at most MOTE_CAP points round the eye, in the cab only, none under Reduce Motion or at the table.

const lamp = new THREE.Vector4(0, 0, 1, 0);
const frame = (o: Partial<MoteFrame> = {}): MoteFrame => ({ nowSec: 10, eye: { x: 20, y: 1.4, z: 16 }, groundY: 0, metresPerUnit: 1, cab: true, reducedMotion: false, ...o });

describe('G3.3 ambient motes', () => {
  it('is one draw of MOTE_CAP points (motes and bubble slots together), never culled', () => {
    const m = new AmbientMotes();
    expect(m.points.geometry.getAttribute('position').count).toBe(MOTE_CAP);
    expect(MOTE_CAP).toBeLessThanOrEqual(220);
    expect(BUBBLE_SLOTS).toBeLessThan(MOTE_CAP);
    expect(m.points.frustumCulled).toBe(false);
    expect(m.material.depthWrite).toBe(false);
    m.dispose();
  });

  it('is shown in the cab only, and not under Reduce Motion', () => {
    const m = new AmbientMotes();
    m.update(frame(), lamp);
    expect(m.points.visible).toBe(true);
    m.update(frame({ cab: false }), lamp);
    expect(m.points.visible).toBe(false);
    m.update(frame({ reducedMotion: true }), lamp);
    expect(m.points.visible).toBe(false);
    m.dispose();
  });

  it('keeps every mote in its box round the eye, between its heights, at its small size', () => {
    const m = new AmbientMotes();
    const f = frame();
    m.update(f, lamp);
    for (const t of [10, 37.5, 200]) {
      const pts = drawnMotes(m, f.eye, t).filter((p) => p.kind === 'mote');
      expect(pts.length).toBe(MOTE_CAP - BUBBLE_SLOTS);
      for (const p of pts) {
        expect(Math.abs(p.x - f.eye.x)).toBeLessThanOrEqual(MOTE_BOX_M / 2 + 1e-6);
        expect(Math.abs(p.z - f.eye.z)).toBeLessThanOrEqual(MOTE_BOX_M / 2 + 1e-6);
        expect(p.y).toBeGreaterThanOrEqual(MOTE_HEIGHT_M[0] - 1e-6);
        expect(p.y).toBeLessThanOrEqual(MOTE_HEIGHT_M[1] + 1e-6);
        expect(p.deg).toBeGreaterThanOrEqual(MOTE_DEG[0] - 1e-6);
        expect(p.deg).toBeLessThanOrEqual(MOTE_DEG[1] + 1e-6);
      }
    }
    // The point size is clamped in pixels too (the 7 px gate's margin), and motes brighten inside the headlamp lobes.
    expect(MOTE_PX[1]).toBeLessThanOrEqual(7);
    expect(m.material.vertexShader).toContain('clamp(');
    expect(m.material.vertexShader).toContain('poolAt(p.xz)');
    // Portable GLSL ES §8.2: no pow() on signed offsets inside poolAt.
    expect(m.material.vertexShader).not.toContain('pow(');
    expect(MOTE_GLOW.pool).toBeGreaterThan(MOTE_GLOW.base);
    m.dispose();
  });

  it('adds bubbles on a fresh clean inside the same cap, reusing its slots, and lets them go', () => {
    const m = new AmbientMotes();
    m.update(frame(), lamp);
    for (let k = 0; k < 20; k++) m.bubblesAt(20 + k * 0.1, 0, 17, 10, 1);
    const live = drawnMotes(m, { x: 20, z: 16 }, 10.5);
    expect(live.length).toBeLessThanOrEqual(MOTE_CAP);
    expect(live.filter((p) => p.kind === 'bubble').length).toBe(BUBBLE_SLOTS);
    // Gone once their life is over.
    expect(drawnMotes(m, { x: 20, z: 16 }, 10 + BUBBLE.lifeSec + 1).filter((p) => p.kind === 'bubble')).toHaveLength(0);
    // Not added where the motes are not shown (the table, Reduce Motion).
    m.update(frame({ reducedMotion: true }), lamp);
    m.bubblesAt(20, 0, 17, 30, 1);
    expect(drawnMotes(m, { x: 20, z: 16 }, 30.2).filter((p) => p.kind === 'bubble')).toHaveLength(0);
    // resetBubbles() clears prior-city bubbles immediately on city replacement.
    m.update(frame({ reducedMotion: false }), lamp);
    m.bubblesAt(20, 0, 17, 40, 1);
    expect(drawnMotes(m, { x: 20, z: 16 }, 40.3).filter((p) => p.kind === 'bubble').length).toBeGreaterThan(0);
    m.resetBubbles();
    expect(drawnMotes(m, { x: 20, z: 16 }, 40.3).filter((p) => p.kind === 'bubble')).toHaveLength(0);
    // Test-only bubble isolation hides only the bubble slots while keeping all ambient motes drawn at the same clock.
    m.bubblesAt(20, 0, 17, 50, 1);
    const beforeHide = drawnMotes(m, { x: 20, z: 16 }, 50.35);
    expect(beforeHide.filter((p) => p.kind === 'mote')).toHaveLength(MOTE_CAP - BUBBLE_SLOTS);
    expect(beforeHide.filter((p) => p.kind === 'bubble')).toHaveLength(BUBBLE.perPop);
    setBubblesHiddenForTest(m, true);
    const whileHidden = drawnMotes(m, { x: 20, z: 16 }, 50.35);
    expect(whileHidden.filter((p) => p.kind === 'mote')).toHaveLength(MOTE_CAP - BUBBLE_SLOTS);
    expect(whileHidden.filter((p) => p.kind === 'bubble')).toHaveLength(0);
    setBubblesHiddenForTest(m, false);
    const afterRestore = drawnMotes(m, { x: 20, z: 16 }, 50.35);
    expect(afterRestore.filter((p) => p.kind === 'bubble')).toHaveLength(BUBBLE.perPop);
    m.dispose();
  });
});
