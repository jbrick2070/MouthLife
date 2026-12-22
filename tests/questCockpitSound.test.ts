import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { SoundEngine } from '../src/engine/audio/SoundEngine';
import { CabAudioController, createQuestSoundEngine } from '../src/quest/cabAudio';
import { CockpitSound } from '../src/quest/cockpitSound';
import { CAB_SPEED_MPS } from '../src/quest/input/mapping';
import { memoryStorage } from '../src/quest/save';
import { TUNING, resetTuning } from '../src/quest/tuning';

interface FakeParam {
  value: number;
  setValueAtTime: ReturnType<typeof vi.fn>;
  linearRampToValueAtTime: ReturnType<typeof vi.fn>;
  exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  setTargetAtTime: ReturnType<typeof vi.fn>;
  cancelScheduledValues: ReturnType<typeof vi.fn>;
}

function makeParam(initial = 0): FakeParam {
  let cur = initial;
  return {
    get value() {
      return cur;
    },
    set value(v: number) {
      cur = v;
    },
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
    cancelScheduledValues: vi.fn(),
  };
}

class FakeAudioContext {
  state: AudioContextState = 'running';
  currentTime = 1.0;
  sampleRate = 48000;
  destination = { tag: 'destination' };
  gains: Array<{ gain: FakeParam; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }> = [];
  filters: Array<{
    type: BiquadFilterType;
    frequency: FakeParam;
    Q: FakeParam;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];
  oscillators: Array<{
    type: OscillatorType;
    frequency: FakeParam;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
  }> = [];
  totalNodesCreated = 0;

  resume = vi.fn(async () => {
    this.state = 'running';
  });
  suspend = vi.fn(async () => {
    this.state = 'suspended';
  });
  addEventListener = vi.fn();

  createGain() {
    this.totalNodesCreated++;
    const node = { gain: makeParam(1), connect: vi.fn(), disconnect: vi.fn() };
    this.gains.push(node);
    return node;
  }

  createBiquadFilter() {
    this.totalNodesCreated++;
    const node = {
      type: 'lowpass' as BiquadFilterType,
      frequency: makeParam(1000),
      Q: makeParam(1),
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
    this.filters.push(node);
    return node;
  }

  createDynamicsCompressor() {
    this.totalNodesCreated++;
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
    this.totalNodesCreated++;
    return { buffer: null, connect: vi.fn() };
  }

  createDelay() {
    this.totalNodesCreated++;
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
    this.totalNodesCreated++;
    return { buffer: null, loop: false, connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
  }

  createOscillator() {
    this.totalNodesCreated++;
    const o = {
      type: 'sine' as OscillatorType,
      frequency: makeParam(440),
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
    this.oscillators.push(o);
    return o;
  }

  createStereoPanner() {
    this.totalNodesCreated++;
    return { pan: makeParam(0), connect: vi.fn() };
  }
}

describe('E4: Cockpit sound (engine hum, button tick, and brush bite filter pitch)', () => {
  const origWindow = globalThis.window;
  const origDocument = globalThis.document;
  const origLocalStorage = globalThis.localStorage;

  afterEach(() => {
    resetTuning();
    vi.restoreAllMocks();
    if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window: unknown }).window = origWindow;
    if (origDocument === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document: unknown }).document = origDocument;
    if (origLocalStorage === undefined) delete (globalThis as { localStorage?: unknown }).localStorage;
    else (globalThis as { localStorage: unknown }).localStorage = origLocalStorage;
  });

  function installEnv(): FakeAudioContext[] {
    const contexts: FakeAudioContext[] = [];
    class Ctor extends FakeAudioContext {
      constructor() {
        super();
        contexts.push(this);
      }
    }
    (globalThis as unknown as { window: Record<string, unknown> }).window = {
      AudioContext: Ctor,
      setInterval: vi.fn(() => 1),
      clearInterval: vi.fn(),
    };
    (globalThis as unknown as { document: Record<string, unknown> }).document = {
      visibilityState: 'visible',
      addEventListener: vi.fn(),
    };
    (globalThis as unknown as { localStorage: unknown }).localStorage = memoryStorage();
    return contexts;
  }

  it('keeps exact same AudioNode count across 1,000 ticks and 10 minutes of 72 Hz emulated driving', () => {
    const contexts = installEnv();
    const engine = createQuestSoundEngine(memoryStorage(), null);
    engine.unlockOnGesture();
    engine.setAppBackgrounded(false);
    const ctx = contexts[0];

    const cockpit = new CockpitSound(engine);
    cockpit.setLive(true);
    // Idle hum initializes the 5 nodes once.
    cockpit.setSpeed(0);
    const nodesAfterInit = ctx.totalNodesCreated;
    expect(cockpit.stats().initialized).toBe(true);
    expect(cockpit.stats().nodesCreated).toBe(5);

    const humOsc = ctx.oscillators[ctx.oscillators.length - 2];
    const humGain = ctx.gains[ctx.gains.length - 2];
    const tickGain = ctx.gains[ctx.gains.length - 1];
    expect(humOsc.frequency.value).toBeCloseTo(TUNING.cockpitHumBaseHz.default, 4);
    expect(humGain.gain.value).toBeCloseTo(TUNING.cockpitHumMinGain.default, 5);

    // Full speed shifts hum up by cockpitHumSpanHz (55 -> 95 Hz) and gain to cockpitHumMaxGain (0.03).
    ctx.currentTime += 0.1;
    cockpit.setSpeed(CAB_SPEED_MPS.full);
    expect(humOsc.frequency.value).toBeCloseTo(
      TUNING.cockpitHumBaseHz.default + TUNING.cockpitHumSpanHz.default,
      4,
    );
    expect(humGain.gain.value).toBeCloseTo(TUNING.cockpitHumMaxGain.default, 5);

    // 1,000 button ticks: zero new AudioNodes created!
    for (let i = 0; i < 1000; i++) {
      ctx.currentTime += 0.03;
      cockpit.tick();
    }
    expect(ctx.totalNodesCreated).toBe(nodesAfterInit);
    expect(cockpit.stats().ticksPlayed).toBe(1000);
    expect(tickGain.gain.linearRampToValueAtTime).toHaveBeenCalledTimes(1000);

    // 10 minutes of 72 Hz play (43,200 frames) with varying speed: zero node leaks!
    const frames = 10 * 60 * 72;
    for (let f = 0; f < frames; f++) {
      ctx.currentTime += 1 / 72;
      const spd = ((f % 180) / 180) * CAB_SPEED_MPS.full;
      cockpit.setSpeed(spd);
    }
    expect(ctx.totalNodesCreated).toBe(nodesAfterInit);
    expect(cockpit.stats().nodesCreated).toBe(5);

    cockpit.dispose();
    expect(cockpit.stats().disposed).toBe(true);
    expect(humOsc.stop).toHaveBeenCalledTimes(1);
    expect(humGain.gain.value).toBe(0);
  });

  it('fades the hum when the ride no longer allows it, and cuts it at once when the cab pauses', () => {
    const contexts = installEnv();
    const engine = createQuestSoundEngine(memoryStorage(), null);
    engine.unlockOnGesture();
    engine.setAppBackgrounded(false);
    const cockpit = new CockpitSound(engine);
    const cutsWhen = (quiet: () => void): number => {
      cockpit.setLive(true);
      cockpit.setHumAllowed(true);
      cockpit.setSpeed(CAB_SPEED_MPS.cruise);
      expect(cockpit.stats().humActive).toBe(true);
      const cut = vi.spyOn((cockpit as unknown as { humGain: { gain: { value: number } } }).humGain.gain, 'value', 'set');
      quiet();
      const cuts = cut.mock.calls.length;
      cut.mockRestore();
      expect(cockpit.stats().humActive).toBe(false);
      return cuts;
    };
    expect(cutsWhen(() => cockpit.setHumAllowed(false))).toBe(0);
    expect(cutsWhen(() => cockpit.setLive(false))).toBe(1);
    // a fade would wait for the sound to come back, and be heard then
    expect(cutsWhen(() => {
      contexts[0].state = 'suspended';
      cockpit.setHumAllowed(false);
    })).toBe(1);
  });

  it('plays nothing while paused (setLive(false)), muted, or with effects volume at 0', () => {
    const contexts = installEnv();
    const engine = createQuestSoundEngine(memoryStorage(), null);
    engine.unlockOnGesture();
    engine.setAppBackgrounded(false);
    const ctx = contexts[0];

    const cockpit = new CockpitSound(engine);
    // Before setLive(true): paused -> neither setSpeed nor tick builds or triggers anything.
    cockpit.setSpeed(CAB_SPEED_MPS.full);
    cockpit.tick();
    expect(cockpit.stats().initialized).toBe(false);
    expect(cockpit.stats().ticksPlayed).toBe(0);

    // Go live, verify active, then pause -> hum silences immediately and ticks are suppressed.
    cockpit.setLive(true);
    cockpit.setSpeed(CAB_SPEED_MPS.cruise);
    const humGain = ctx.gains[ctx.gains.length - 2];
    expect(cockpit.stats().humActive).toBe(true);
    expect(humGain.gain.value).toBeGreaterThan(0);

    cockpit.setLive(false);
    expect(cockpit.stats().humActive).toBe(false);
    expect(humGain.gain.value).toBe(0);
    cockpit.setSpeed(CAB_SPEED_MPS.full);
    cockpit.tick();
    expect(cockpit.stats().humActive).toBe(false);
    expect(cockpit.stats().ticksPlayed).toBe(0);

    // Resume live, then drop effects volume to 0 -> hum silences and ticks are suppressed.
    cockpit.setLive(true);
    cockpit.setSpeed(CAB_SPEED_MPS.cruise);
    expect(cockpit.stats().humActive).toBe(true);
    engine.setSfxVolume(0);
    ctx.currentTime += 0.1;
    cockpit.setSpeed(CAB_SPEED_MPS.full);
    cockpit.tick();
    expect(cockpit.stats().humActive).toBe(false);
    expect(humGain.gain.value).toBe(0);
    expect(cockpit.stats().ticksPlayed).toBe(0);

    // Restore sfxVolume, mute -> also silent.
    engine.setSfxVolume(0.64);
    engine.setMuted(true);
    ctx.currentTime += 0.1;
    cockpit.setSpeed(CAB_SPEED_MPS.full);
    cockpit.tick();
    expect(cockpit.stats().humActive).toBe(false);
    expect(cockpit.stats().ticksPlayed).toBe(0);
  });

  it('raises the single brush bandpass filter up to +300 Hz from ScrubState.bite and leaves omitted bite unchanged', () => {
    const contexts = installEnv();
    const engine = new SoundEngine(memoryStorage(), { disableRecordings: true });
    engine.unlockOnGesture();
    engine.setAppBackgrounded(false);
    engine.setAmbientMode('ARCADE');
    const ctx = contexts[0];

    // Find the scrub bandpass filter (first bandpass filter built in buildScrubChain).
    const scrubBp = ctx.filters.find((f) => f.type === 'bandpass');
    expect(scrubBp).toBeDefined();

    // Without bite (flat web path): brushTone(1000) + speed01(0) + cleanRatio(0) = 1000 Hz.
    engine.updateScrub({ active: true, probeSpeed: 0, newlyCleaned: 0, cleanRatio: 0 });
    expect(scrubBp!.frequency.value).toBeCloseTo(1000, 3);

    // With bite = 1.0: raises the same single scrub filter by +300 Hz -> 1300 Hz (no new nodes!).
    // updateScrub also pops a micro-bubble blip at random (3 calls in 60 at rest), and a blip makes
    // nodes of its own: the dice are held high here so the count is the bite's alone.
    const dice = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const nodesBefore = ctx.totalNodesCreated;
    ctx.currentTime += 0.1;
    engine.updateScrub({ active: true, probeSpeed: 0, newlyCleaned: 0, cleanRatio: 0, bite: 1.0 });
    expect(scrubBp!.frequency.value).toBeCloseTo(1300, 3);
    expect(ctx.totalNodesCreated).toBe(nodesBefore);
    dice.mockRestore();

    // CabAudioController forwards bite scaled by TUNING.brushBiteDepth.
    const ctrl = new CabAudioController(engine);
    const bus = new EventBus();
    const fakeSession = {
      scoring: { getSynergyMultiplier: () => 1 },
      cartridge: { districts: [] },
      probeSpeed: 0,
      probePos: { x: 10, z: 10 },
      grid: { getWorldCleanRatio: () => 0 },
      mutans: [],
      hasHydroSonicUpgrade: false,
      hasBassUpgrade: false,
      hasPtfeFlossUpgrade: false,
      hasBicarbRinseUpgrade: false,
      hasStephanClock: () => false,
      getRemainingRescueSec: () => 120,
      chemistry: { getStephanTimerSec: () => 0 },
    };
    ctrl.attach(bus, fakeSession as never, 'ARCADE', 'world_1');
    ctrl.setLive(true);
    TUNING.brushBiteDepth.value = 0.5;
    ctx.currentTime += 0.1;
    ctrl.beginStep();
    ctrl.afterStep({
      dt: 1 / 60,
      session: fakeSession as never,
      mode: 'ARCADE',
      brushEligible: true,
      listenerPos: { x: 10, z: 10 },
      headRight: { x: 0, y: 0, z: 1 },
      bite: 1.0,
    });
    expect(scrubBp!.frequency.value).toBeCloseTo(1150, 3);
  });
});
