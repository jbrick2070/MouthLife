import { afterEach, describe, expect, it, vi } from 'vitest';
import { MusicSequencer } from '../src/engine/audio/MusicSequencer';
import { SoundEngine } from '../src/engine/audio/SoundEngine';
import { CabAudioController, createQuestSoundEngine } from '../src/quest/cabAudio';
import {
  cycleTurnMode,
  DEFAULT_COMFORT_PREFS,
  loadComfortPrefs,
  saveComfortPrefs,
  snapDegreesFor,
} from '../src/quest/comfortPrefs';
import { QuestHaptics } from '../src/quest/haptics';
import { smoothTurnInput, SNAP_REPEAT_SEC } from '../src/quest/input/mapping';
import { QuestInput, type PadLike } from '../src/quest/input/QuestInput';
import {
  buildSettingsRows,
  buildVictoryViewModel,
  CityTransition,
  OverlayInputGuard,
  VICTORY_ARM_SEC,
} from '../src/quest/panel/victoryModel';
import { CAB_EYE_BACK_M, CAB_EYE_FLOOR_M, CAB_EYE_HEIGHT_M, cabSeatEyeXZ } from '../src/quest/rig';
import type { QuestMissionReport } from '../src/quest/run';
import { memoryStorage, QUEST_KEY_PREFIX } from '../src/quest/save';
import { TUFT_BUZZ_HZ } from '../src/quest/scrubFeel';

// Regression & design tests for the Quest VR headset playtest fixes:
// 1. Audio: external XR-frame sequencer pump, grid-preserving stall catchup, node disconnect cleanup,
//    seal scrub ducking, and AudioContext resume recovery.
// 2. Controls & Comfort: smooth turn, snap hold-repeat + diagonal rejection, zero accidental mute,
//    persisted comfort preferences isolated under Quest's storage prefix.
// 3. Cockpit height (the help at the gaps has its own file, questCabAssists.test.ts).
// 4. Bristle frequency alias-freedom (72 Hz & 90 Hz) and safe controller haptics scheduling.
// 5. Victory screen view model (dynamic next city, campaign mastered, non-punitive Pulp Rescue),
//    release-gated accidental-dismiss guard, and smooth CityTransition fade lifecycle.

function makeFakeAudioContext() {
  const disconnected: unknown[] = [];
  const endedHooks: Array<() => void> = [];
  const makeParam = (initial = 0) => ({
    value: initial,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
  });
  const trackNode = <T extends Record<string, unknown>>(node: T) =>
    Object.assign(node, {
      connect: vi.fn(),
      disconnect: vi.fn(() => disconnected.push(node)),
    });
  const listeners = new Map<string, Array<() => void>>();

  const ctx = {
    state: 'running' as AudioContextState,
    currentTime: 0,
    sampleRate: 48000,
    baseLatency: 0.02,
    outputLatency: 0.04,
    destination: trackNode({ kind: 'dest' }),
    disconnected,
    endedHooks,
    gains: [] as Array<{ gain: ReturnType<typeof makeParam>; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }>,
    oscillators: [] as Array<{ onended?: (() => void) | null; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }>,
    resume: vi.fn(async () => {
      ctx.state = 'running';
    }),
    suspend: vi.fn(async () => {
      ctx.state = 'suspended';
    }),
    addEventListener: vi.fn((ev: string, fn: () => void) => {
      const arr = listeners.get(ev) ?? [];
      arr.push(fn);
      listeners.set(ev, arr);
    }),
    fire(ev: string) {
      for (const fn of listeners.get(ev) ?? []) fn();
    },
    createGain() {
      const g = trackNode({ gain: makeParam(1) });
      ctx.gains.push(g);
      return g;
    },
    createBiquadFilter() {
      return trackNode({ type: 'lowpass', frequency: makeParam(1000), Q: makeParam(1) });
    },
    createDynamicsCompressor() {
      return trackNode({
        threshold: makeParam(-14),
        knee: makeParam(20),
        ratio: makeParam(6),
        attack: makeParam(0.004),
        release: makeParam(0.2),
      });
    },
    createConvolver() {
      return trackNode({ buffer: null });
    },
    createDelay() {
      return trackNode({ delayTime: makeParam(0.32) });
    },
    createBuffer(channels: number, length: number, sampleRate: number) {
      const ch = Array.from({ length: channels }, () => new Float32Array(length));
      return { duration: length / sampleRate, getChannelData: (i: number) => ch[i] };
    },
    createBufferSource() {
      const s = trackNode({
        buffer: null,
        loop: false,
        start: vi.fn(),
        stop: vi.fn(),
        set onended(fn: (() => void) | null) {
          if (fn) endedHooks.push(fn);
        },
      });
      return s;
    },
    createOscillator() {
      const o = trackNode({
        type: 'sine',
        frequency: makeParam(440),
        start: vi.fn(),
        stop: vi.fn(),
        set onended(fn: (() => void) | null) {
          if (fn) endedHooks.push(fn);
        },
      });
      ctx.oscillators.push(o);
      return o;
    },
    createStereoPanner() {
      return trackNode({ pan: makeParam(0) });
    },
  };
  return ctx;
}

describe('Quest audio fixes: XR pump, stall step-skipping, cleanup, resume', () => {
  const origWindow = globalThis.window;

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true, writable: true });
  });

  it('MusicSequencer externalPumpOnly skips setInterval, preserves beat grid after a 2 s stall, and disconnects finished nodes', () => {
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
    const ctx = makeFakeAudioContext();
    const out = {
      ctx: ctx as unknown as AudioContext,
      dest: ctx.destination as unknown as AudioNode,
      reverb: ctx.destination as unknown as AudioNode,
      delay: ctx.destination as unknown as AudioNode,
      noise: ctx.createBuffer(1, 48000, 48000) as unknown as AudioBuffer,
    };

    const seq = new MusicSequencer(ctx as unknown as AudioContext, out, { lookaheadSec: 0.3, externalPumpOnly: true, keepBeatAfterStall: true });
    seq.setTheme('world_1');
    seq.start();
    expect(seq.isRunning()).toBe(true);
    expect(setIntervalSpy).not.toHaveBeenCalled();

    // Pumping advances steps ahead by 0.30 s lookahead without duplicating notes on rapid frames.
    seq.tick();
    const afterFirst = seq.stepsScheduled;
    expect(afterFirst).toBeGreaterThanOrEqual(2);
    seq.tick();
    expect(seq.stepsScheduled).toBe(afterFirst);

    // Simulate a 2.0 s main-thread stall: missed steps are skipped cleanly without flooding 16 steps.
    ctx.currentTime = 2.5;
    seq.tick();
    expect(seq.stepsScheduled - afterFirst).toBeLessThanOrEqual(4);

    // Firing onended disconnects every node created for finished voices.
    expect(ctx.endedHooks.length).toBeGreaterThan(0);
    for (const fn of ctx.endedHooks) fn();
    expect(ctx.disconnected.length).toBeGreaterThan(0);

    seq.stop();
    expect(seq.isRunning()).toBe(false);
  });

  it('Quest SoundEngine pumps via CabAudioController.pumpFrame and recovers a suspended context on resumeIfNeeded', () => {
    const ctx = makeFakeAudioContext();
    const ctorArgs: unknown[][] = [];
    const Ctor = function (this: unknown, ...args: unknown[]) {
      ctorArgs.push(args);
      return ctx;
    } as unknown as typeof AudioContext;
    Object.defineProperty(globalThis, 'window', { value: { AudioContext: Ctor, addEventListener: vi.fn() }, configurable: true, writable: true });

    const engine = createQuestSoundEngine(memoryStorage());
    const ctrl = new CabAudioController(engine);
    ctrl.unlockOnGesture();
    expect(ctorArgs[0]?.[0]).toEqual({ latencyHint: 'playback' });

    ctrl.setLive(true);
    const beforeSteps = engine.getDebugInfo().stepsScheduled as number;
    ctrl.pumpFrame();
    expect((engine.getDebugInfo().stepsScheduled as number)).toBeGreaterThan(beforeSteps);

    // Simulate OS suspending AudioContext while live -> resumeIfNeeded recovers it.
    ctx.state = 'suspended';
    const resumesBefore = ctx.resume.mock.calls.length;
    ctrl.resumeIfNeeded();
    expect(ctx.resume.mock.calls.length).toBe(resumesBefore + 1);

    // Scrub ducking on playDistrictSealed lowers scrub gain while scrubbing.
    engine.setAmbientMode('ARCADE');
    engine.updateScrub({ active: true, probeSpeed: 4, newlyCleaned: 2, cleanRatio: 0.5 });
    const scrubGainNode = ctx.gains.find((g) => g.gain.setTargetAtTime.mock.calls.some((c) => (c[0] as number) > 0.3));
    expect(scrubGainNode).toBeTruthy();
    engine.playDistrictSealed();
    const lastTarget = scrubGainNode!.gain.setTargetAtTime.mock.calls.at(-1)?.[0] as number;
    expect(lastTarget).toBeLessThan(0.2);

    // Default web SoundEngine still passes no latencyHint args to AudioContext.
    const web = new SoundEngine(memoryStorage());
    web.unlockOnGesture();
    expect(ctorArgs[1]).toEqual([]);
  });
});

describe('Comfort prefs, smooth turning, and snap ergonomics', () => {
  it('persists comfort preferences under Quest prefix and defaults to Gentle + Snap 30 + Haptics On', () => {
    const base = memoryStorage();
    expect(loadComfortPrefs(base)).toEqual(DEFAULT_COMFORT_PREFS);
    expect(DEFAULT_COMFORT_PREFS.speed).toBe('gentle');
    expect(DEFAULT_COMFORT_PREFS.turnMode).toBe('snap30');

    saveComfortPrefs({ ...DEFAULT_COMFORT_PREFS, turnMode: 'smooth', speed: 'cruise', haptics: false }, base);
    expect(loadComfortPrefs(base)).toEqual({
      ...DEFAULT_COMFORT_PREFS,
      turnMode: 'smooth',
      speed: 'cruise',
      haptics: false,
    });
    expect(base.keys().every((k) => k.startsWith(QUEST_KEY_PREFIX))).toBe(true);
    expect(cycleTurnMode('snap30')).toBe('snap45');
    expect(cycleTurnMode('snap45')).toBe('smooth');
    expect(cycleTurnMode('smooth')).toBe('snap30');
    expect(snapDegreesFor('snap45')).toBe(45);
    expect(snapDegreesFor('snap30')).toBe(30);
  });

  it('smoothTurnInput rejects vertical-dominant diagonals and scales clean horizontal input', () => {
    expect(smoothTurnInput(0, 0)).toBe(0);
    expect(smoothTurnInput(0.4, 0.8)).toBe(0);
    expect(smoothTurnInput(0.85, 0)).toBeGreaterThan(0.7);
    expect(smoothTurnInput(-0.85, 0.1)).toBeLessThan(-0.7);
  });

  it('QuestInput routes smoothTurn in smooth mode and snap hold-repeat in snap mode', () => {
    const pad = (x: number, y = 0): PadLike => ({
      axes: [0, 0, x, y],
      buttons: Array.from({ length: 7 }, () => ({ pressed: false, value: 0 })),
    });
    const input = new QuestInput();
    input.setView('cab');
    input.turnMode = 'smooth';
    input.sampleFrame({ left: pad(0), right: pad(0.8, 0), keys: null, head: null, boardCentre: { x: 32, y: 0, z: 16 }, aim: null, cabHeading: 0, dt: 0.016 });
    const smoothActs = input.takeViewActions();
    expect(smoothActs.snap).toBe(0);
    expect(smoothActs.smoothTurn).toBeGreaterThan(0.5);

    input.turnMode = 'snap30';
    // Re-center first to arm snap stick after switching from smooth mode.
    input.sampleFrame({ left: pad(0), right: pad(0, 0), keys: null, head: null, boardCentre: { x: 32, y: 0, z: 16 }, aim: null, cabHeading: 0, dt: 0.016 });
    input.takeViewActions();
    input.sampleFrame({ left: pad(0), right: pad(0.9, 0), keys: null, head: null, boardCentre: { x: 32, y: 0, z: 16 }, aim: null, cabHeading: 0, dt: 0.016 });
    expect(input.takeViewActions().snap).toBe(1);
    input.sampleFrame({ left: pad(0), right: pad(0.9, 0), keys: null, head: null, boardCentre: { x: 32, y: 0, z: 16 }, aim: null, cabHeading: 0, dt: SNAP_REPEAT_SEC + 0.02 });
    expect(input.takeViewActions().snap).toBe(1);
    // Momentary thumb drift onto a diagonal while still pushed right must NOT re-arm an instant snap burst.
    input.sampleFrame({ left: pad(0), right: pad(0.7, 0.55), keys: null, head: null, boardCentre: { x: 32, y: 0, z: 16 }, aim: null, cabHeading: 0, dt: 0.016 });
    expect(input.takeViewActions().snap).toBe(0);
    input.sampleFrame({ left: pad(0), right: pad(0.9, 0), keys: null, head: null, boardCentre: { x: 32, y: 0, z: 16 }, aim: null, cabHeading: 0, dt: 0.016 });
    expect(input.takeViewActions().snap).toBe(0);
  });
});

describe('Cockpit elevation and setback', () => {
  it('raises eye height to 1.30 m (floor 1.05 m) and sets the eye 0.28 m back along -heading', () => {
    expect(CAB_EYE_HEIGHT_M).toBe(1.3);
    expect(CAB_EYE_FLOOR_M).toBe(1.05);
    expect(CAB_EYE_BACK_M).toBeCloseTo(0.28, 6);
    const eye = cabSeatEyeXZ({ x: 20, z: 10 }, 0, 1);
    expect(eye.x).toBeCloseTo(20 - CAB_EYE_BACK_M, 6);
    expect(eye.z).toBeCloseTo(10, 6);
  });
});

describe('Alias-free bristles and QuestHaptics', () => {
  it('TUFT_BUZZ_HZ divides 72 Hz and 90 Hz cleanly with zero strobe aliasing', () => {
    expect(72 % TUFT_BUZZ_HZ).toBe(0);
    expect(90 % TUFT_BUZZ_HZ).toBe(0);
  });

  it('QuestHaptics fires multi-pulse zone seal on both hands, respects enabled=false, and never throws', () => {
    const leftPulses: Array<[number, number]> = [];
    const rightPulses: Array<[number, number]> = [];
    const left = { hapticActuators: [{ pulse: (v: number, d: number) => void leftPulses.push([v, d]) }] };
    const right = { hapticActuators: [{ pulse: (v: number, d: number) => void rightPulses.push([v, d]) }] };

    const h = new QuestHaptics();
    h.frame(0.016, left, right);
    h.pulseZoneSeal();
    for (let i = 0; i < 30; i++) h.frame(0.02, left, right);
    expect(leftPulses.length).toBe(4);
    expect(rightPulses.length).toBe(4);

    h.enabled = false;
    h.pulseZoneSeal();
    h.updateScrub(0.2, true, 1);
    expect(leftPulses.length).toBe(4);
    expect(rightPulses.length).toBe(4);
  });
});

describe('Victory screen model, input guard, and CityTransition', () => {
  const cities = [
    { id: 'world_1', label: 'Plaque City' },
    { id: 'world_2', label: 'Gumline Crescent' },
    { id: 'world_5', label: 'Station Aurora' },
    { id: 'pulp_rescue', label: 'Pulp Rescue' },
  ];

  const makeReport = (overrides: Partial<QuestMissionReport> = {}): QuestMissionReport => ({
    mode: 'ARCADE',
    worldId: 'world_1',
    won: true,
    breakdown: {
      restorationPts: 5000,
      techniquePts: 4500,
      ecologyPts: 2800,
      parTimePts: 2000,
      totalScore: 14300,
      grade: 'FLUORAPATITE_GOLD',
      cleanlinessPct: 97,
      sitesRestored: 10,
      sitesTotal: 10,
      elapsedSec: 162,
      ionsEarned: 120,
    },
    unlockedHistoryNoteId: null,
    bonusRescueIons: 0,
    newBest: true,
    nextWorldId: 'world_2',
    campaignMastered: false,
    justMastered: false,
    unlockedUpgradeNames: ['Bass Vibrator'],
    ...overrides,
  });

  it('offers Next city when nextWorldId exists, Try Pulp Rescue when campaign mastered, Try again on lost rescue, and Play Again when no next city exists', () => {
    const toronto = buildVictoryViewModel(makeReport(), cities[0], cities, true, true);
    expect(toronto.title).toBe('Plaque City Clear!');
    expect(toronto.gradeLabel).toBe('Fluoride Gold');
    expect(toronto.starCount).toBe(5);
    expect(toronto.buttons.map((b) => b.id)).toEqual(['primary', 'secondary', 'more']);
    expect(toronto.buttons[0]).toMatchObject({ label: 'Next city', action: { kind: 'city', cityId: 'world_2' } });
    expect(toronto.buttons[1]).toMatchObject({ label: 'Replay', action: { kind: 'replay' } });
    expect(toronto.buttons[2]).toMatchObject({ label: 'More', action: { kind: 'openMore' } });

    // Never assumes a next city exists when the list only has the current city; All cities is omitted from More.
    const solo = buildVictoryViewModel(makeReport({ nextWorldId: 'world_99' }), cities[0], [cities[0]], true, true);
    expect(solo.buttons.find((b) => b.id === 'primary')).toMatchObject({ label: 'Play Again', action: { kind: 'replay' } });
    expect(solo.moreButtons?.find((b) => b.id === 'cities')).toBeUndefined();
    expect(solo.moreButtons?.find((b) => b.id === 'view')).toMatchObject({ label: 'Map Room', action: { kind: 'toggleView' } });

    // Campaign mastered on world_5 -> offers Try Pulp Rescue.
    const mastered = buildVictoryViewModel(
      makeReport({ worldId: 'world_5', nextWorldId: null, campaignMastered: true }),
      cities[2],
      cities,
      true,
      true,
    );
    expect(mastered.title).toBe('All 5 Cities Cleared!');
    expect(mastered.buttons[0]).toMatchObject({ label: 'Try Pulp Rescue', action: { kind: 'city', cityId: 'pulp_rescue' } });

    // Non-punitive Pulp Rescue timeout stabilization copy + Try again primary button.
    const rescuedTimeout = buildVictoryViewModel(
      makeReport({ mode: 'PULP_RESCUE', worldId: 'pulp_rescue', won: false, nextWorldId: null, bonusRescueIons: 35 }),
      cities[3],
      cities,
      true,
      true,
    );
    expect(rescuedTimeout.title).toBe('Pulp Stabilized!');
    expect(rescuedTimeout.gradeLabel).toBe('Stabilized');
    expect(rescuedTimeout.ionsText).toBe('+35 F⁻');
    expect(rescuedTimeout.buttons[0]).toMatchObject({ label: 'Try again', action: { kind: 'replay' } });

    const rows = buildSettingsRows(DEFAULT_COMFORT_PREFS, true, 'Plaque City');
    expect(rows.map((r) => r.id)).toEqual([
      'hand',
      'oneHanded',
      'fullSpeed',
      'speed',
      'quality',
      'turn',
      'vignette',
      'glass',
      'ending',
      'seatHeight',
      'resetSeat',
      'musicVolume',
      'sfxVolume',
      'mono',
      'sound',
      'haptics',
      'musicSource',
      'textSize',
      'highContrast',
      'captions',
      'reach',
      'language',
    ]);
    expect(rows.find((r) => r.id === 'quality')?.value).toContain('next VR');
    expect(rows.find((r) => r.id === 'sound')?.value).toBe('Muted');
  });

  it('OverlayInputGuard blocks buttons during 1.0 s arm window and requires release before confirming', () => {
    const guard = new OverlayInputGuard();
    guard.open(VICTORY_ARM_SEC);

    // Held A and Trigger from gameplay across the entire arming window must never fire.
    for (let i = 0; i < 30; i++) {
      const p = guard.update(0.05, { a: true, b: false, y: false, trigger: true, stickY: 0 });
      expect(p.a).toBe(false);
      expect(p.trigger).toBe(false);
    }
    expect(guard.isArmed).toBe(true);

    // Release A, then press A afresh -> confirms cleanly once!
    expect(guard.update(0.02, { a: false, b: false, y: false, trigger: true, stickY: 0 }).a).toBe(false);
    expect(guard.update(0.02, { a: true, b: false, y: false, trigger: true, stickY: 0 })).toMatchObject({ a: true, trigger: false });
    expect(guard.update(0.02, { a: true, b: false, y: false, trigger: true, stickY: 0 }).a).toBe(false);
  });

  it('CityTransition fades out, emits target city on full black, then fades back in cleanly', () => {
    const tr = new CityTransition();
    expect(tr.start('world_2')).toBe(true);
    let mounted: string | null = null;
    for (let i = 0; i < 60; i++) {
      const hit = tr.frame(0.02);
      if (hit) {
        expect(tr.level).toBe(1);
        mounted = hit;
      }
    }
    expect(mounted).toBe('world_2');
    expect(tr.isActive).toBe(false);
    expect(tr.level).toBe(0);
  });
});
