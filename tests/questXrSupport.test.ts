import { describe, expect, it } from 'vitest';
import { TABLE } from '../src/quest/madeWorld';
import {
  ASSUMED_EYE_HEIGHT_M,
  buttonModel,
  describeError,
  detectSupport,
  hasUsableController,
  hasUsableInput,
  idleStatus,
  isUsableController,
  type InputSourceLike,
  referenceSpaceFor,
  sessionInit,
  type QuestMode,
} from '../src/quest/xrSupport';

// Quest slice Q0: which buttons the Quest page shows, and what it asks the browser for.

const fakeXR = (answers: Partial<Record<QuestMode, boolean | 'throw'>>) => ({
  isSessionSupported: async (mode: QuestMode) => {
    const a = answers[mode];
    if (a === 'throw') throw new DOMException('blocked', 'SecurityError');
    return a ?? false;
  },
});

describe('detectSupport', () => {
  it('reports nothing without navigator.xr', async () => {
    expect(await detectSupport(undefined)).toEqual({ vr: false, ar: false });
    expect(await detectSupport(null)).toEqual({ vr: false, ar: false });
  });

  it('asks for each mode separately', async () => {
    expect(await detectSupport(fakeXR({ 'immersive-vr': true }))).toEqual({ vr: true, ar: false });
    expect(await detectSupport(fakeXR({ 'immersive-vr': true, 'immersive-ar': true }))).toEqual({ vr: true, ar: true });
  });

  it('treats a refused query as unsupported without failing the other', async () => {
    expect(await detectSupport(fakeXR({ 'immersive-vr': true, 'immersive-ar': 'throw' }))).toEqual({ vr: true, ar: false });
  });
});

describe('buttonModel', () => {
  it('hides a button whose mode is unsupported', () => {
    const m = buttonModel({ vr: true, ar: false }, null);
    expect(m.vr).toEqual({ visible: true, enabled: true, label: 'Enter VR' });
    expect(m.ar.visible).toBe(false);
    expect(m.ar.enabled).toBe(false);
    const none = buttonModel({ vr: false, ar: false }, null);
    expect(none.vr.visible || none.ar.visible).toBe(false);
  });

  it('turns the presenting mode into its exit button and holds the other', () => {
    const vr = buttonModel({ vr: true, ar: true }, 'immersive-vr');
    expect(vr.vr).toEqual({ visible: true, enabled: true, label: 'Exit VR' });
    expect(vr.ar).toEqual({ visible: true, enabled: false, label: 'Passthrough' });
    const ar = buttonModel({ vr: true, ar: true }, 'immersive-ar');
    expect(ar.ar).toEqual({ visible: true, enabled: true, label: 'Exit passthrough' });
    expect(ar.vr.enabled).toBe(false);
  });

  it('disables both while a session is starting', () => {
    const m = buttonModel({ vr: true, ar: true }, null, true);
    expect(m.vr.enabled || m.ar.enabled).toBe(false);
    expect(m.vr.visible && m.ar.visible).toBe(true);
  });
});

describe('session options', () => {
  it('asks for a floor-level space, layers, and hand-tracking, all optional', () => {
    expect(sessionInit()).toEqual({ optionalFeatures: ['local-floor', 'layers', 'hand-tracking'] });
    expect(sessionInit().optionalFeatures).toContain('hand-tracking');
    expect(sessionInit().requiredFeatures).toBeUndefined();
  });

  it('falls back to a local space only when local-floor was not granted', () => {
    expect(referenceSpaceFor(undefined)).toEqual({ type: 'local-floor', rigHeight: 0 });
    expect(referenceSpaceFor(['local', 'local-floor', 'viewer'])).toEqual({ type: 'local-floor', rigHeight: 0 });
    expect(referenceSpaceFor(['local', 'viewer']).type).toBe('local');
  });

  it('on a local space, raises the rig by the assumed eye height so the table stands on the floor', () => {
    const local = referenceSpaceFor(['local', 'viewer']);
    expect(local.rigHeight).toBe(ASSUMED_EYE_HEIGHT_M);
    expect(ASSUMED_EYE_HEIGHT_M).toBeCloseTo(1.6);
    // A head at the local origin then sees the table top (0.74 m) below eye level, as when standing.
    expect(0 + local.rigHeight - TABLE.height).toBeGreaterThan(0.5);
  });
});

describe('status wording', () => {
  it('names only the buttons that are shown', () => {
    expect(idleStatus({ vr: true, ar: true })).toContain('Enter VR or Passthrough');
    expect(idleStatus({ vr: true, ar: false })).not.toContain('Passthrough');
    expect(idleStatus({ vr: false, ar: true })).not.toContain('Enter VR');
    expect(idleStatus({ vr: false, ar: false })).toMatch(/^Preview only/);
    expect(idleStatus({ vr: false, ar: false }, false)).toMatch(/^Preview only.*WebXR/);
  });

  it('gives a short reason for a refused session', () => {
    expect(describeError(new DOMException('x', 'NotSupportedError'))).toMatch(/cannot open/);
    expect(describeError(new DOMException('x', 'SecurityError'))).toMatch(/did not allow/);
    expect(describeError(new Error('boom'))).toMatch(/went wrong/);
    expect(describeError('odd')).toMatch(/went wrong/);
  });
});

describe('usable controllers', () => {
  const touch = (handedness: string, mapping = 'xr-standard'): InputSourceLike => ({
    handedness,
    gamepad: { mapping },
    profiles: ['meta-quest-touch-plus', 'oculus-touch-v3', 'generic-trigger-squeeze-thumbstick'],
  });

  it('counts a left or right controller with an xr-standard gamepad', () => {
    expect(isUsableController(touch('left'))).toBe(true);
    expect(isUsableController(touch('right'))).toBe(true);
    expect(isUsableController({ handedness: 'right', gamepad: { mapping: 'xr-standard' } })).toBe(true);
  });

  it('does not count a source without a standard gamepad, a gaze or screen source, or a hand', () => {
    expect(isUsableController({ handedness: 'right', gamepad: null, profiles: ['generic-hand-select'] })).toBe(false);
    expect(isUsableController({ handedness: 'right' })).toBe(false);
    expect(isUsableController(touch('right', ''))).toBe(false);
    expect(isUsableController(touch('none'))).toBe(false);
    // A hand that a browser gives a gamepad for its pinch is still a hand.
    expect(isUsableController({ ...touch('left'), hand: {} })).toBe(false);
    expect(isUsableController({ handedness: 'left', gamepad: { mapping: 'xr-standard' }, profiles: ['generic-hand-select', 'generic-hand'] })).toBe(false);
    expect(isUsableController({ handedness: 'left', gamepad: { mapping: 'xr-standard' }, profiles: ['oculus-hand'] })).toBe(false);
  });

  it('needs one usable controller (one-handed play counts)', () => {
    expect(hasUsableController([])).toBe(false);
    expect(hasUsableController([{ handedness: 'left', profiles: ['generic-hand'] }, { handedness: 'right', profiles: ['generic-hand'] }])).toBe(false);
    expect(hasUsableController([{ handedness: 'left', profiles: ['generic-hand'] }, touch('right')])).toBe(true);
    expect(hasUsableController([touch('left')])).toBe(true);
    // D2: hasUsableInput accepts either a usable controller or any non-transient tracked hand.
    expect(hasUsableInput([])).toBe(false);
    expect(hasUsableInput([{ handedness: 'left', profiles: ['generic-hand'] }])).toBe(false);
    expect(hasUsableInput([{ handedness: 'right', hand: {}, profiles: ['generic-hand'] }])).toBe(true);
    expect(hasUsableInput([{ handedness: 'none', targetRayMode: 'transient-pointer', hand: {} }])).toBe(false);
    expect(hasUsableInput([touch('right')])).toBe(true);
  });
});
