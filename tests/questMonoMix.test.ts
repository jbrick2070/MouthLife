import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { SoundEngine } from '../src/engine/audio/SoundEngine';
import { CabAudioController, createQuestSoundEngine } from '../src/quest/cabAudio';
import { memoryStorage } from '../src/quest/save';
import { TUNING, resetTuning } from '../src/quest/tuning';

interface FakeParam {
  value: number;
  setValueAtTime: ReturnType<typeof vi.fn>;
  linearRampToValueAtTime: ReturnType<typeof vi.fn>;
  exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  setTargetAtTime: ReturnType<typeof vi.fn>;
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
  };
}

interface FakeGainNode {
  gain: FakeParam;
  channelCount: number;
  channelCountMode: ChannelCountMode;
  channelInterpretation: ChannelInterpretation;
  connectedTo: unknown[];
  connect: ReturnType<typeof vi.fn>;
}

class FakeAudioContext {
  state: AudioContextState = 'running';
  currentTime = 1.0;
  sampleRate = 48000;
  destination = { tag: 'destination' };
  gains: FakeGainNode[] = [];
  compressors: Array<{ connectedTo: unknown[]; connect: ReturnType<typeof vi.fn> }> = [];
  resume = vi.fn(async () => {
    this.state = 'running';
  });
  suspend = vi.fn(async () => {
    this.state = 'suspended';
  });
  addEventListener = vi.fn();

  createGain(): FakeGainNode {
    const connectedTo: unknown[] = [];
    const node: FakeGainNode = {
      gain: makeParam(1),
      channelCount: 2,
      channelCountMode: 'max',
      channelInterpretation: 'speakers',
      connectedTo,
      connect: vi.fn((dest: unknown) => {
        connectedTo.push(dest);
      }),
    };
    this.gains.push(node);
    return node;
  }

  createBiquadFilter() {
    return { type: 'lowpass', frequency: makeParam(1000), Q: makeParam(1), connect: vi.fn() };
  }

  createDynamicsCompressor() {
    const connectedTo: unknown[] = [];
    const comp = {
      threshold: makeParam(-14),
      knee: makeParam(20),
      ratio: makeParam(6),
      attack: makeParam(0.004),
      release: makeParam(0.2),
      connectedTo,
      connect: vi.fn((dest: unknown) => {
        connectedTo.push(dest);
      }),
    };
    this.compressors.push(comp);
    return comp;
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
    return { type: 'sine', frequency: makeParam(440), connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
  }

  createStereoPanner() {
    return { pan: makeParam(0), connect: vi.fn() };
  }
}

describe('E3: Mono downmix and captioned-event music ducking', () => {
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

  it('routes comp -> monoGain (last GainNode) -> destination, flips channelCount/channelCountMode, and defaults off', () => {
    const contexts = installEnv();
    const engine = new SoundEngine(memoryStorage(), { disableRecordings: true });
    expect(engine.getDebugInfo().mono).toBe(false);

    engine.unlockOnGesture();
    const ctx = contexts[0];
    const monoGain = ctx.gains[ctx.gains.length - 1];
    const comp = ctx.compressors[0];

    // Compressor connects to monoGain (the last created GainNode), which connects to destination.
    expect(comp.connectedTo).toEqual([monoGain]);
    expect(monoGain.connectedTo).toEqual([ctx.destination]);
    // Master and music bus keep gains[0] and gains[1].
    expect(ctx.gains[0]).not.toBe(monoGain);
    expect(ctx.gains[1]).not.toBe(monoGain);

    // Default stereo pass-through.
    expect(monoGain.channelCount).toBe(2);
    expect(monoGain.channelCountMode).toBe('max');
    expect(monoGain.channelInterpretation).toBe('speakers');

    // Toggle mono on -> single explicit speaker channel folds L+R equally to both ears.
    engine.setMono(true);
    expect(engine.getDebugInfo().mono).toBe(true);
    expect(monoGain.channelCount).toBe(1);
    expect(monoGain.channelCountMode).toBe('explicit');
    expect(monoGain.channelInterpretation).toBe('speakers');

    // Toggle mono back off -> stereo defaults restored.
    engine.setMono(false);
    expect(engine.getDebugInfo().mono).toBe(false);
    expect(monoGain.channelCount).toBe(2);
    expect(monoGain.channelCountMode).toBe('max');
  });

  it('remembers setMono(true) called before the audio graph is built', () => {
    const contexts = installEnv();
    const engine = createQuestSoundEngine(memoryStorage(), null);
    engine.setMono(true);
    expect(engine.getDebugInfo().mono).toBe(true);

    engine.unlockOnGesture();
    const ctx = contexts[0];
    const monoGain = ctx.gains[ctx.gains.length - 1];
    expect(monoGain.channelCount).toBe(1);
    expect(monoGain.channelCountMode).toBe('explicit');
  });

  it('ducks music via setVoiceDucked for captionDuckSec on captioned cues and un-ducks after timeout or pause', () => {
    installEnv();
    const engine = createQuestSoundEngine(memoryStorage(), null);
    const duckCalls: boolean[] = [];
    const origDuck = engine.setVoiceDucked.bind(engine);
    vi.spyOn(engine, 'setVoiceDucked').mockImplementation((b) => {
      duckCalls.push(b);
      origDuck(b);
    });

    const ctrl = new CabAudioController(engine);
    const bus = new EventBus();
    const fakeSession = {
      scoring: { getSynergyMultiplier: () => 1 },
      cartridge: {
        districts: [{ bounds: { minX: 4, maxX: 16, minZ: 6, maxZ: 14 } }],
      },
      probeSpeed: 2,
      probePos: { x: 10, z: 10 },
      grid: { getWorldCleanRatio: () => 0.4 },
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
    ctrl.unlockOnGesture();
    ctrl.setLive(true);

    // One frame of play: the duck counts down on the frame's time, then the sim steps.
    const step = (dt: number) => {
      ctrl.pumpFrame(dt);
      ctrl.beginStep();
      ctrl.afterStep({
        dt,
        session: fakeSession as never,
        mode: 'ARCADE',
        brushEligible: false,
        listenerPos: { x: 10, z: 10 },
        headRight: { x: 0, y: 0, z: 1 },
      });
    };

    // Uncaptioned event does not duck music.
    bus.emit('floss:sliced', {
      from: { x: 10, z: 10 },
      to: { x: 12, z: 10 },
      targetsHit: 1,
      surgeDelta: 5,
      zipped: false,
      epsCellsCracked: 0,
    });
    expect(duckCalls).toEqual([]);

    // Captioned event ducks music immediately and holds for TUNING.captionDuckSec.default (1.2 s).
    bus.emit('district:sealed', { districtIdx: 0, districtName: 'Zone 1', worldCleanRatio: 0.4 });
    expect(duckCalls).toEqual([true]);

    step(0.6);
    expect(duckCalls).toEqual([true]); // still ducked at 0.6 s

    // A second captioned cue refreshes the timer without duplicate true calls.
    bus.emit('surge:ready', {});
    expect(duckCalls).toEqual([true]);

    step(0.9);
    expect(duckCalls).toEqual([true]); // still ducked (0.3 s left from refreshed 1.2 s)

    step(0.4);
    expect(duckCalls).toEqual([true, false]); // un-ducks cleanly once captionDuckSec elapses

    // Pause / setLive(false) immediately un-ducks if a cue was active.
    bus.emit('gum:tender', { pos: { x: 10, z: 10 }, warnings: 1 });
    expect(duckCalls).toEqual([true, false, true]);
    ctrl.setLive(false);
    expect(duckCalls).toEqual([true, false, true, false]);
    expect(TUNING.captionDuckSec.default).toBe(1.2);
  });
});
