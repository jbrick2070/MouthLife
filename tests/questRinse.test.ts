import { describe, expect, it } from 'vitest';
import { RINSE_WAVE_DURATION_SEC, SURGE_MAX } from '../src/config/gameConfig';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { QuestStage, type StageFrame } from '../src/quest/stage/QuestStage';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

describe('Fluoride Surge on the Quest street', () => {
  it('anchors only a successful pour at the firing heading and uses the existing wave and motion clocks', () => {
    const stage = new QuestStage();
    const { session, enamel } = stage.mount(PLAYABLE_CARTRIDGES.world_1, createDefaultSave());
    const u = enamel.material.uniforms;
    const seat = { ...session.probePos, heading: Math.PI / 2 };
    const frame: StageFrame = {
      nowSec: 1, frameDt: 1 / 60, view: 'cab', metresPerUnit: .8, reducedMotion: false,
      seat, eye: { ...session.probePos, y: session.probeY + 1.6 },
    };
    const pour = {
      moveX: 0, moveZ: 0, scrubHeld: false, fireFlossRequested: false,
      fireRinseRequested: true, fireDiscloseRequested: false, aimWorldPos: null,
    };
    try {
      stage.setCabView(true);
      session.setRunning(true);
      stage.update(frame);
      session.step(frame.frameDt, pour);
      stage.update(frame);
      expect(u.uRinseStrength.value).toBe(0);
      expect(u.uRinseCab.value.toArray()).toEqual([0, 0, 0]);

      session.surgeMeter = SURGE_MAX;
      session.step(frame.frameDt, pour);
      stage.update(frame);
      const anchor = u.uRinseCab.value;
      expect(anchor.x).toBeCloseTo(0);
      expect([anchor.y, anchor.z]).toEqual([1, .8]);
      expect(u.uRinseOrigin.value.toArray()).toEqual([seat.x, seat.z]);
      expect(u.uRinseStrength.value).toBe(RINSE_WAVE_DURATION_SEC);

      // Turning, pausing the simulation and enabling Reduce Motion mid-wave.
      seat.heading = Math.PI;
      frame.reducedMotion = true;
      frame.nowSec = 8;
      stage.update(frame);
      expect([anchor.y, anchor.z]).toEqual([1, .8]);
      expect(u.uRinseStrength.value).toBe(RINSE_WAVE_DURATION_SEC);
      expect(u.uMotionTime.value).toBe(0);
      const idle = { ...pour, fireRinseRequested: false };
      for (let i = 0; i <= 60 * RINSE_WAVE_DURATION_SEC; i++) session.step(frame.frameDt, idle);
      stage.update(frame);
      expect(u.uRinseStrength.value).toBe(0);

      // A subsequent pour at the table reuses the same material and centres on the probe.
      stage.setCabView(false);
      session.surgeMeter = SURGE_MAX;
      session.step(frame.frameDt, pour);
      stage.update({ ...frame, view: 'table', metresPerUnit: .02 });
      expect(u.uRinseCab.value).toBe(anchor);
      expect(anchor.toArray()).toEqual([0, 0, 0]);
      expect(u.uRinseStrength.value).toBe(RINSE_WAVE_DURATION_SEC);
    } finally {
      stage.dispose();
    }
  });
});
