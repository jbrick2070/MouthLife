import { afterEach, describe, expect, it, vi } from 'vitest';
import { MusicSequencer } from '../src/engine/audio/MusicSequencer';
import { AUDIO_PREFS_KEY, DEFAULT_AUDIO_PREFS, loadAudioPrefs, saveAudioPrefs } from '../src/engine/audio/musicTheory';
import { SoundEngine } from '../src/engine/audio/SoundEngine';

interface FakeParam {
  value: number;
  writes: number[];
  setValueAtTime: ReturnType<typeof vi.fn>;
  linearRampToValueAtTime: ReturnType<typeof vi.fn>;
  exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  setTargetAtTime: ReturnType<typeof vi.fn>;
}

function makeParam(initial = 0): FakeParam {
  let cur = initial;
  const writes: number[] = [];
  const p: FakeParam = {
    get value() {
      return cur;
    },
    set value(v: number) {
      cur = v;
      writes.push(v);
    },
    writes,
    setValueAtTime: vi.fn((v: number) => {
      cur = v;
    }),
    linearRampToValueAtTime: vi.fn((v: number) => {
      cur = v;
    }),
    exponentialRampToValueAtTime: vi.fn((v: number) => {
      cur = v;
    }),
    setTargetAtTime: vi.fn((v: number) => {
      cur = v;
    }),
  };
  return p;
}

class FakeAudioContext {
  state: AudioContextState = 'running';
  currentTime = 1.0;
  sampleRate = 48000;
  destination = { connect: vi.fn() };
  gains: Array<{ gain: FakeParam; connect: ReturnType<typeof vi.fn> }> = [];
  panners: Array<{ pan: FakeParam; connect: ReturnType<typeof vi.fn> }> = [];
  oscillators: Array<{ start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }> = [];
  resume = vi.fn(async () => {
    this.state = 'running';
  });
  suspend = vi.fn(async () => {
    this.state = 'suspended';
  });
  addEventListener = vi.fn();

  createGain() {
    const node = { gain: makeParam(1), connect: vi.fn() };
    this.gains.push(node);
    return node;
  }
  createBiquadFilter() {
    return { type: 'lowpass', frequency: makeParam(1000), Q: makeParam(1), connect: vi.fn() };
  }
  createDynamicsCompressor() {
    return {
      threshold: makeParam(-14),
      knee: makeParam(20),
      ratio: makeParam(6),
      attack: makeParam(0.004),
      release: makeParam(0.2),
      connect: vi.fn(),
    };
  }
  createConvolver() {
    return { buffer: null, connect: vi.fn() };
  }
  createDelay() {
    return { delayTime: makeParam(0.32), connect: vi.fn() };
  }
  createBuffer(channels: number, length: number, sampleRate: number) {
    const ch = Array.from({ length: channels }, () => new Float32Array(length));
    return {
      duration: length / sampleRate,
      getChannelData: (i: number) => ch[i],
    };
  }
  createBufferSource() {
    return { buffer: null, loop: false, connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
  }
  createOscillator() {
    const o = { type: 'sine', frequency: makeParam(440), connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
    this.oscillators.push(o);
    return o;
  }
  createStereoPanner() {
    const p = { pan: makeParam(0), connect: vi.fn() };
    this.panners.push(p);
    return p;
  }
}

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

describe('SoundEngine web defaults and G4 narrow options', () => {
  const origWindow = globalThis.window;
  const origDocument = globalThis.document;
  const origLocalStorage = globalThis.localStorage;

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'document', { value: origDocument, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'localStorage', { value: origLocalStorage, configurable: true, writable: true });
  });

  function installFakeAudioEnv(docHidden = false) {
    const webStore = makeMemoryStorage();
    const contexts: FakeAudioContext[] = [];
    const Ctor = function (this: unknown) {
      const ctx = new FakeAudioContext();
      contexts.push(ctx);
      return ctx;
    } as unknown as typeof AudioContext;
    const listeners = new Map<string, Array<() => void>>();
    const doc = {
      visibilityState: docHidden ? 'hidden' : 'visible',
      addEventListener: (ev: string, fn: () => void) => {
        const arr = listeners.get(ev) ?? [];
        arr.push(fn);
        listeners.set(ev, arr);
      },
      fire: (ev: string) => {
        for (const fn of listeners.get(ev) ?? []) fn();
      },
    };
    const win = {
      AudioContext: Ctor,
      addEventListener: vi.fn(),
    };
    Object.defineProperty(globalThis, 'window', { value: win, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'document', { value: doc, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'localStorage', { value: webStore, configurable: true, writable: true });
    return { webStore, contexts, doc };
  }

  it('preserves default web constructor behavior (localStorage writes, 0.85 master, hidden document mutes)', () => {
    const { webStore, contexts, doc } = installFakeAudioEnv(false);
    const engine = new SoundEngine();
    expect(engine.getPrefs()).toEqual(DEFAULT_AUDIO_PREFS);
    engine.bindGlobalUnlockListeners();
    engine.unlockOnGesture();
    expect(contexts).toHaveLength(1);
    // Master gain uses default web ceiling 0.85.
    expect(contexts[0].gains[0].gain.value).toBeCloseTo(0.85, 4);

    // Default setters still persist to global localStorage.
    engine.setMusicVolume(0.42);
    engine.setSfxVolume(0.31);
    engine.setMuted(true);
    expect(loadAudioPrefs(webStore)).toEqual({ muted: true, musicVolume: 0.42, sfxVolume: 0.31 });

    // Default web behavior still hides audio when document becomes hidden.
    doc.visibilityState = 'hidden';
    doc.fire('visibilitychange');
    expect(engine.getDebugInfo().hidden).toBe(true);
    expect(contexts[0].suspend).toHaveBeenCalled();
  });

  it('retains injected storage for all writes without touching web localStorage', () => {
    const { webStore } = installFakeAudioEnv(false);
    saveAudioPrefs({ muted: false, musicVolume: 0.81, sfxVolume: 0.55 }, webStore);

    const questStore = makeMemoryStorage();
    const engine = new SoundEngine(questStore, { disableRecordings: true, ignoreDocumentHidden: true, masterGain: 0.6 });
    engine.setMusicVolume(0.25);
    engine.setSfxVolume(0.45);
    engine.setMuted(true);

    // Quest storage has the new values; web localStorage is completely unchanged.
    expect(loadAudioPrefs(questStore)).toEqual({ muted: true, musicVolume: 0.25, sfxVolume: 0.45 });
    expect(loadAudioPrefs(webStore)).toEqual({ muted: false, musicVolume: 0.81, sfxVolume: 0.55 });
    expect(questStore.map.has(AUDIO_PREFS_KEY)).toBe(true);
  });

  it('disableRecordings keeps bundledTracks at 0, ignoreDocumentHidden stays live under hidden document, and masterGain applies', () => {
    const { contexts, doc } = installFakeAudioEnv(true);
    const questStore = makeMemoryStorage();
    const engine = new SoundEngine(questStore, { disableRecordings: true, ignoreDocumentHidden: true, masterGain: 0.6 });
    engine.bindGlobalUnlockListeners();
    expect(engine.getDebugInfo().bundledTracks).toBe(0);
    // Even with document.visibilityState === 'hidden', ignoreDocumentHidden stays unhidden until appBackgrounded.
    expect(engine.getDebugInfo().hidden).toBe(false);
    engine.unlockOnGesture();
    expect(contexts[0].gains[0].gain.value).toBeCloseTo(0.6, 4);

    doc.fire('visibilitychange');
    expect(engine.getDebugInfo().hidden).toBe(false);

    // Explicit appBackgrounded suspends and blocks queued cues from resuming the context.
    engine.setAppBackgrounded(true);
    expect(engine.getDebugInfo().hidden).toBe(true);
    expect(contexts[0].suspend).toHaveBeenCalledTimes(1);
    const resumeCallsBefore = contexts[0].resume.mock.calls.length;
    const oscBefore = contexts[0].oscillators.length;
    engine.playDistrictSealed();
    engine.playGermApproach(-0.75);
    expect(contexts[0].resume.mock.calls.length).toBe(resumeCallsBefore);
    expect(contexts[0].oscillators.length).toBe(oscBefore);
  });

  it('playGermApproach creates a real StereoPannerNode with clamped signed pan on the SFX bus', () => {
    const { contexts } = installFakeAudioEnv(false);
    const engine = new SoundEngine(makeMemoryStorage(), { disableRecordings: true });
    engine.unlockOnGesture();
    const ctx = contexts[0];
    const pannersBefore = ctx.panners.length;
    const oscBefore = ctx.oscillators.length;

    engine.playGermApproach(-0.82);
    expect(ctx.panners.length).toBe(pannersBefore + 1);
    expect(ctx.panners[ctx.panners.length - 1].pan.value).toBeCloseTo(-0.82, 4);
    // Two-note marimba shuffle schedules oscillators (> 0).
    expect(ctx.oscillators.length).toBeGreaterThan(oscBefore);

    engine.playGermApproach(1.5);
    expect(ctx.panners[ctx.panners.length - 1].pan.value).toBe(1);

    engine.playGermApproach(0);
    expect(ctx.panners[ctx.panners.length - 1].pan.value).toBe(0);
  });

  it('preserves pre-G4 web behavior on hidden tabs (run, setMuted, musicBus init, idempotent setAppBackgrounded)', () => {
    const { contexts } = installFakeAudioEnv(true);
    const engine = new SoundEngine(makeMemoryStorage());
    engine.bindGlobalUnlockListeners();
    expect(engine.getDebugInfo().hidden).toBe(true);

    // On default web SoundEngine (ignoreDocumentHidden=false), unmuting still unlocks, musicBus starts at musicVolume * MUSIC_SCALE,
    // and SFX run() still reaches unlockOnGesture / oscillators rather than silently dropping under Quest's live gate.
    engine.setMuted(false);
    expect(contexts).toHaveLength(1);
    const ctx = contexts[0];
    // musicBus is created right after masterGain (gains[0] = masterGain, gains[1] = musicBus).
    // Its constructor assignment preserves pre-G4 web initialization (musicVolume * MUSIC_SCALE, not FLOOR).
    expect(ctx.gains[1].gain.writes[0]).toBeGreaterThan(0.01);

    const oscBefore = ctx.oscillators.length;
    engine.playDistrictSealed();
    expect(ctx.oscillators.length).toBeGreaterThan(oscBefore);

    // Repeating setAppBackgrounded(true) on web stays a strict no-op when appBackgrounded is already true.
    engine.setAppBackgrounded(true);
    const suspendsAfterFirst = ctx.suspend.mock.calls.length;
    ctx.state = 'running';
    engine.setAppBackgrounded(true);
    expect(ctx.suspend.mock.calls.length).toBe(suspendsAfterFirst);
  });

  it('a covered app never restarts the audio, and sound comes back with the app', () => {
    const { contexts } = installFakeAudioEnv(false);
    const engine = new SoundEngine(makeMemoryStorage(), { disableRecordings: true });
    engine.unlockOnGesture();
    const ctx = contexts[0];
    engine.setAppBackgrounded(true);
    expect(ctx.state).toBe('suspended');

    engine.unlockOnGesture();
    engine.playDistrictSealed(); // the brush's next chime, while its clock runs on
    expect(ctx.resume).not.toHaveBeenCalled();

    engine.setAppBackgrounded(false);
    expect(ctx.resume).toHaveBeenCalled();
    const oscBefore = ctx.oscillators.length;
    engine.playDistrictSealed();
    expect(ctx.oscillators.length).toBeGreaterThan(oscBefore);
  });

  it('a covered app makes no audio context at all', () => {
    const { contexts } = installFakeAudioEnv(false);
    const engine = new SoundEngine(makeMemoryStorage(), { disableRecordings: true });
    engine.setAppBackgrounded(true);
    engine.unlockOnGesture();
    expect(contexts).toHaveLength(0);
  });

  it('still unlocks the VR engine inside the Enter VR click, before the run opens it', () => {
    const { contexts } = installFakeAudioEnv(false);
    const engine = new SoundEngine(makeMemoryStorage(), { disableRecordings: true, ignoreDocumentHidden: true });
    engine.setAppBackgrounded(true);
    engine.unlockOnGesture();
    expect(contexts).toHaveLength(1);
  });

  /** The new oscillators' start times, relative to the moment the cue was asked for. */
  function cueStarts(ctx: FakeAudioContext, cue: () => void): number[] {
    const before = ctx.oscillators.length;
    cue();
    return ctx.oscillators.slice(before).map((o) => Math.round(((o.start.mock.calls[0]?.[0] as number) - ctx.currentTime) * 1000) / 1000);
  }

  it("keeps the flat game's zone-sealed chime and leaves the brush sound alone; only VR asks for the bold one", () => {
    const { contexts } = installFakeAudioEnv(false);
    const flat = new SoundEngine(makeMemoryStorage(), { disableRecordings: true });
    flat.unlockOnGesture();
    flat.setAmbientMode('ARCADE');
    const bold = new SoundEngine(makeMemoryStorage(), { disableRecordings: true, boldSealChime: true });
    bold.unlockOnGesture();
    const [flatCtx, boldCtx] = contexts;

    // Four bells 70 ms apart, then the chord 200 ms in, all offset by the cue's own scheduling lead.
    const flatTimes = [...new Set(cueStarts(flatCtx, () => flat.playDistrictSealed()))].sort((a, b) => a - b);
    expect(flatTimes).toHaveLength(5);
    expect(flatTimes.slice(1).map((at) => Math.round((at - flatTimes[0]) * 1000))).toEqual([70, 140, 200, 210]);
    const boldTimes = [...new Set(cueStarts(boldCtx, () => bold.playDistrictSealed()))];
    expect(boldTimes).toHaveLength(6);

    // Every brush update reaches the sound in the flat game, and a seal does not turn the brush down.
    const brush = { active: true, probeSpeed: 7, newlyCleaned: 0, cleanRatio: 0.5 };
    const targets = () => flatCtx.gains.flatMap((g) => g.gain.setTargetAtTime.mock.calls.map((c) => c[0] as number));
    const before = targets().length;
    flat.updateScrub(brush);
    const perUpdate = targets().length - before;
    expect(perUpdate).toBeGreaterThan(0);
    flat.updateScrub(brush);
    expect(targets().length).toBe(before + perUpdate * 2);
    flat.playDistrictSealed();
    flat.updateScrub(brush);
    expect(targets().slice(-perUpdate)).toContain(0.32 + 0.38);
  });

  it('resumes the flat song from the step it stopped at; VR drops the missed steps and keeps the beat', () => {
    const stepsAfterStall = (keepBeatAfterStall: boolean) => {
      const ctx = new FakeAudioContext();
      ctx.currentTime = 0;
      const played: Array<{ at: number; step: number }> = [];
      const node = { connect: vi.fn() } as unknown as AudioNode;
      const out = { ctx: ctx as unknown as AudioContext, dest: node, reverb: node, delay: node, noise: ctx.createBuffer(1, 4800, 48000) as unknown as AudioBuffer };
      const seq = new MusicSequencer(ctx as unknown as AudioContext, out, { externalPumpOnly: true, keepBeatAfterStall });
      const inner = seq as unknown as { gs: number; scheduleStep(at: number): void };
      inner.scheduleStep = (at) => void played.push({ at, step: inner.gs });
      seq.start();
      seq.tick();
      const last = played[played.length - 1];
      // A three-second stall, then frames as usual until something plays again.
      const heard = played.length;
      for (ctx.currentTime = 3; played.length === heard && ctx.currentTime < 6; ctx.currentTime += 0.02) seq.tick();
      return { last, next: played[heard], stepSec: seq.stepSec() };
    };

    const flat = stepsAfterStall(false);
    expect(flat.next.step).toBe(flat.last.step + 1);
    expect(flat.next.at).toBeCloseTo(3.05, 6);

    const vr = stepsAfterStall(true);
    expect(vr.next.step % 4).toBe(0);
    expect(vr.next.at).toBeGreaterThanOrEqual(3);
    expect((vr.next.at - vr.last.at) / vr.stepSec).toBeCloseTo(vr.next.step - vr.last.step, 6);
  });
});
