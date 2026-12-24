import { readFileSync } from 'node:fs';
import { decodeProp } from '../src/quest/stage/propAssets';
import { join } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { plaqueCityCartridge } from '../src/worlds/plaqueCityCartridge';
import { EventBus } from '../src/engine/EventBus';
import {
  buildGhostGlove,
  computeCoachGhostPose,
  COACH_SUBKEY,
  COACH_VR_LINES,
  coachEventFor,
  formatCoachLine,
  GHOST_GLOVE_LEN_M,
  loadCoachDone,
  saveCoachDone,
  VrCoach,
  vrCoachApplies,
} from '../src/quest/coach';
import {
  controlNames,
  formatDriveStick,
  formatFirstRunPauseLine,
  formatZipGlidePrompt,
  formatZipReadyPrompt,
} from '../src/quest/input/controlLabels';
import { zipGuidanceFor } from '../src/quest/cockpit/unwedge';
import { buildPauseButtons, computePauseHitRects } from '../src/quest/panel/cards/pauseCard';
import { TUNING } from '../src/quest/tuning';
import { memoryStorage, QUEST_KEY_PREFIX } from '../src/quest/save';

describe('H4: First-city VR coach', () => {
  it('applies only to an unfinished, uncompleted world_1 ARCADE visit', () => {
    expect(vrCoachApplies('world_1', 'ARCADE', false, false)).toBe(true);
    expect(vrCoachApplies('world_1', 'ARCADE', true, false)).toBe(false);
    expect(vrCoachApplies('world_1', 'ARCADE', false, true)).toBe(false);
    expect(vrCoachApplies('world_1', 'PULP_RESCUE', false, false)).toBe(false);
    expect(vrCoachApplies('world_2', 'ARCADE', false, false)).toBe(false);
  });

  it('persists done state under the Quest prefix only and never throws when storage is null', () => {
    expect(loadCoachDone(null)).toBe(false);
    expect(() => saveCoachDone(true, null)).not.toThrow();

    const base = memoryStorage();
    expect(loadCoachDone(base)).toBe(false);
    saveCoachDone(true, base);
    expect(base.getItem(QUEST_KEY_PREFIX + COACH_SUBKEY)).toBe('1');
    expect(base.getItem(COACH_SUBKEY)).toBeNull();
    expect(loadCoachDone(base)).toBe(true);
    saveCoachDone(false, base);
    expect(loadCoachDone(base)).toBe(false);
  });

  it('leaves the coach available on the fresh save when a stale run finishes', () => {
    const base = memoryStorage();
    let current = false;
    const coach = new VrCoach(base, () => current);
    coach.mount(true);
    coach.finish();
    expect(loadCoachDone(base)).toBe(false);
    current = true;
    coach.reset();
    coach.mount(true);
    coach.finish();
    expect(loadCoachDone(base)).toBe(true);
  });

  it('advances from real EventBus events, finishes after seal + floss, and never returns on a second visit', () => {
    const base = memoryStorage();
    const bus = new EventBus();
    const coach = new VrCoach(base);
    coach.mount(vrCoachApplies('world_1', 'ARCADE', false, coach.isDone));

    bus.on('actuator:scrub', (p) => {
      const ev = coachEventFor('actuator:scrub', p);
      if (ev) coach.see(ev);
    });
    bus.on('site:restored', () => {
      const ev = coachEventFor('site:restored');
      if (ev) coach.see(ev);
    });
    bus.on('disclose:pulsed', () => {
      const ev = coachEventFor('disclose:pulsed');
      if (ev) coach.see(ev);
    });
    bus.on('rinse:surged', () => {
      const ev = coachEventFor('rinse:surged');
      if (ev) coach.see(ev);
    });
    bus.on('district:sealed', () => {
      const ev = coachEventFor('district:sealed');
      if (ev) coach.see(ev);
    });
    bus.on('floss:sliced', ({ zipped }) => {
      if (zipped) {
        const ev = coachEventFor('floss:sliced');
        if (ev) coach.see(ev);
      }
    });

    expect(coach.current({ surgeReady: false, nearGap: false })).toBe('sweep');
    bus.emit('actuator:scrub', { newlyCleaned: 2 } as never);
    expect(coach.current({ surgeReady: false, nearGap: false })).toBe('sweep');
    bus.emit('actuator:scrub', { newlyCleaned: 3 } as never);
    expect(coach.current({ surgeReady: false, nearGap: false })).toBe('helper');
    // Near a gap before seal prioritizes floss.
    expect(coach.current({ surgeReady: false, nearGap: true })).toBe('floss');
    bus.emit('site:restored', {} as never);
    expect(coach.current({ surgeReady: true, nearGap: false })).toBe('surge');
    expect(coach.current({ surgeReady: false, nearGap: false })).toBe('scan');
    bus.emit('disclose:pulsed', {} as never);
    expect(coach.current({ surgeReady: false, nearGap: false })).toBe('seal');
    bus.emit('district:sealed', { districtName: 'Bay' } as never);
    expect(coach.isActive).toBe(true);
    expect(coach.current({ surgeReady: false, nearGap: false })).toBeNull();
    expect(coach.current({ surgeReady: false, nearGap: true })).toBe('floss');
    // Slice without zipping does not finish the floss step.
    bus.emit('floss:sliced', { zipped: false } as never);
    expect(coach.isActive).toBe(true);
    // Zipping finishes the coach and persists completion.
    bus.emit('floss:sliced', { zipped: true } as never);
    expect(coach.isActive).toBe(false);
    expect(coach.isDone).toBe(true);
    expect(loadCoachDone(base)).toBe(true);

    // Second visit never activates the coach.
    const second = new VrCoach(base);
    second.mount(vrCoachApplies('world_1', 'ARCADE', false, second.isDone));
    expect(second.isActive).toBe(false);
    expect(second.current({ surgeReady: false, nearGap: false })).toBeNull();
  });

  it('can be skipped, persists skip, and shows a calm static ghost glove under Reduce Motion', () => {
    const base = memoryStorage();
    const coach = new VrCoach(base);
    coach.mount(true);

    for (const step of ['sweep', 'scan', 'surge', 'floss'] as const) {
      const a = { ...coach.ghost(step, 0.2, false)! };
      const b = { ...coach.ghost(step, 1.1, false)! };
      expect(a.visible).toBe(true);
      expect(a.step).toBe(step);
      expect(a.x !== b.x || a.y !== b.y || a.z !== b.z || a.rotX !== b.rotX || a.scale !== b.scale).toBe(true);

      const rmA = { ...coach.ghost(step, 0.2, true)! };
      const rmB = { ...coach.ghost(step, 1.1, true)! };
      expect(rmA.visible).toBe(true);
      expect([rmA.x, rmA.y, rmA.z, rmA.rotX, rmA.rotY, rmA.rotZ, rmA.scale]).toEqual([
        rmB.x,
        rmB.y,
        rmB.z,
        rmB.rotX,
        rmB.rotY,
        rmB.rotZ,
        rmB.scale,
      ]);
    }
    expect(coach.ghost('helper', 0.2, false)).toBeNull();
    expect(coach.ghost('seal', 0.2, false)).toBeNull();

    coach.skip();
    expect(coach.isActive).toBe(false);
    expect(loadCoachDone(base)).toBe(true);
  });

  it('builds a ~0.12 m ghost glove sharing D4 vertex-colour attributes', () => {
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
    const mesh = buildGhostGlove(mat);
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox!;
    const len = box.max.z - box.min.z;
    expect(len).toBeGreaterThan(GHOST_GLOVE_LEN_M - 0.025);
    expect(len).toBeLessThan(GHOST_GLOVE_LEN_M + 0.025);
    expect(mesh.geometry.getAttribute('position')).toBeDefined();
    expect(mesh.geometry.getAttribute('normal')).toBeDefined();
    expect(mesh.geometry.getAttribute('uv')).toBeDefined();
    expect(mesh.geometry.getAttribute('color')).toBeDefined();
    mesh.geometry.dispose();
    mat.dispose();
  });

  it('draws the ghost from the real glove model: hand-sized, white, fingers ahead, a right hand', () => {
    const bytes = readFileSync(join(__dirname, '../src/quest/assets/vr/vr_cab_glove.mlp'));
    const glove = decodeProp(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), 'vr_cab_glove');
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
    const mesh = buildGhostGlove(mat, glove);
    const geo = mesh.geometry;
    expect(geo.getAttribute('position').count).toBe(glove.vertexCount);
    geo.computeBoundingBox();
    const box = geo.boundingBox!;
    expect(box.max.z - box.min.z).toBeCloseTo(GHOST_GLOVE_LEN_M, 5);
    expect(box.max.z + box.min.z).toBeCloseTo(0, 5);
    expect(box.max.y + box.min.y).toBeCloseTo(0, 5);
    expect(geo.getAttribute('uv')).toBeDefined();
    expect(Array.from(geo.getAttribute('color').array).every((v) => v === 1)).toBe(true);
    // Not mirrored: the model is a right hand, the side the boxes' thumb is on.
    expect(geo.getAttribute('position').getX(0)).toBeCloseTo(glove.positions[0] * (GHOST_GLOVE_LEN_M / (glove.max[2] - glove.min[2])), 6);
    geo.dispose();
    mat.dispose();
  });

  it('switches controlLabels, zipGuidanceFor, and coach lines to "Quick pinch" for bare hands', () => {
    const ctrlR = controlNames({ hand: 'right', oneHanded: false, inputKind: 'controllers' });
    const handsR = controlNames({ hand: 'right', oneHanded: false, inputKind: 'hands' });
    const handsL = controlNames({ hand: 'left', oneHanded: false, inputKind: 'hands' });
    // Cached objects (zero allocations).
    expect(controlNames({ hand: 'right', oneHanded: false, inputKind: 'hands' })).toBe(handsR);
    expect(handsR).not.toBe(handsL);
    expect(handsR.floss).toBe('Quick pinch');
    expect(handsR.confirm).toBe('Quick pinch');
    expect(handsR.driveStick).toBe('Grab stick');
    expect(formatDriveStick(handsR)).toBe('Grab stick');
    expect(formatZipReadyPrompt(handsR)).toBe('Quick pinch to Floss Zip!');
    expect(formatZipReadyPrompt(ctrlR)).toBe('Press A to Floss Zip!');
    expect(formatZipGlidePrompt(handsR)).toBe('Quick pinch to glide into the gap');
    expect(formatZipGlidePrompt(ctrlR)).toBe('Press A to glide into the gap');
    expect(formatFirstRunPauseLine(handsR)).toContain('wrist or dash');

    // Bare-hand zip prompt never says "Press Quick pinch" or "Press A".
    const alley = plaqueCityCartridge.interdentalAlleys[0];
    const gHands = zipGuidanceFor(
      { x: alley.endpointA.x, z: alley.endpointA.z },
      0,
      plaqueCityCartridge.interdentalAlleys,
      [],
      0,
      false,
      false,
      handsR.floss,
    );
    expect(gHands?.prompt).toBe('Quick pinch to Floss Zip!');
    expect(gHands?.promptEnglish).toBe('Quick pinch to Floss Zip!');

    expect(formatCoachLine('floss', 'hands', handsR)).toContain('Quick pinch');
    expect(formatCoachLine('floss', 'controllers', ctrlR)).toContain('Press A');
    expect(COACH_VR_LINES.gaze.floss).toContain('Quick pinch');
  });

  it('adds Skip tips to the Pause card and keeps 7 buttons >= 96 px high above the footer', () => {
    const withTips = buildPauseButtons({ oneHandedOffer: true, skipTipsAvailable: true, homeAvailable: true });
    expect(withTips.map((b) => b.id)).toEqual(['resume', 'oneHanded', 'skipTips', 'restart', 'cities', 'settings', 'home']);
    const withoutTips = buildPauseButtons({ skipTipsAvailable: false });
    expect(withoutTips.some((b) => b.id === 'skipTips')).toBe(false);

    const rects = computePauseHitRects(withTips.length, false);
    expect(rects).toHaveLength(7);
    for (let i = 0; i < rects.length; i++) {
      expect(rects[i].h).toBeGreaterThanOrEqual(96);
      if (i > 0) expect(rects[i].y - (rects[i - 1].y + rects[i - 1].h)).toBeGreaterThanOrEqual(16);
    }
    const last = rects[rects.length - 1];
    expect(last.y + last.h).toBeLessThan(992);
  });
});

describe('the teaching glove in left-handed play', () => {
  const pose = (step: 'sweep' | 'scan' | 'surge' | 'floss', leftHanded: boolean) =>
    ({ ...computeCoachGhostPose(step, 0, true, { x: 0, y: 0, z: 0, rotX: 0, rotY: 0, rotZ: 0, scale: 1, mirrored: false, visible: false, step: null }, leftHanded) });

  it('leaves right-handed play where it was', () => {
    const at = (step: 'sweep' | 'scan' | 'surge' | 'floss') => {
      const p = pose(step, false);
      return [p.x, p.y, p.z, p.rotY, p.rotZ, p.mirrored];
    };
    expect(at('sweep')).toEqual([TUNING.coachGhostSweepX.value, TUNING.coachGhostSweepY.value, TUNING.coachGhostSweepZ.value, 0.8, 0, false]);
    expect(at('scan')).toEqual([-0.14, -0.27, TUNING.coachGhostDashZ.value + 0.02, 0.6, 0, false]);
    expect(at('surge')).toEqual([0.16, -0.27, TUNING.coachGhostDashZ.value + 0.02, 0, 0, false]);
    expect(at('floss')).toEqual([0.18, -0.24, -0.505, 0.7, -0.25, false]);
  });

  it('mirrors the glove, crosses the stick and lever cues over and leaves the dash cues on their side', () => {
    for (const step of ['sweep', 'scan', 'surge', 'floss'] as const) {
      const right = pose(step, false);
      const left = pose(step, true);
      expect(left.mirrored).toBe(true);
      expect(left.rotY).toBeCloseTo(-right.rotY, 10);
      expect(left.rotZ).toBeCloseTo(-right.rotZ, 10);
      expect([left.rotX, left.y, left.z, left.scale]).toEqual([right.rotX, right.y, right.z, right.scale]);
      expect(left.x).toBe(step === 'sweep' || step === 'floss' ? -right.x : right.x);
    }
  });
});
