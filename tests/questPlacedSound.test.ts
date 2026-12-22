import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { SoundEngine } from '../src/engine/audio/SoundEngine';
import { CabAudioController, createQuestSoundEngine } from '../src/quest/cabAudio';
import { PLACED_HRTF_COUNT, PLACED_POOL_SIZE, PlacedSoundPool } from '../src/quest/placedSound';
import { memoryStorage } from '../src/quest/save';
import { resetTuning, TUNING } from '../src/quest/tuning';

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

interface FakePanner3D {
  panningModel: PanningModelType;
  distanceModel: DistanceModelType;
  refDistance: number;
  maxDistance: number;
  rolloffFactor: number;
  positionX: FakeParam;
  positionY: FakeParam;
  positionZ: FakeParam;
  connect: ReturnType<typeof vi.fn>;
  connectedInputs: unknown[];
}

class FakeAudioContext {
  state: AudioContextState = 'running';
  currentTime = 1.0;
  sampleRate = 48000;
  destination = { connect: vi.fn() };
  gains: Array<{ gain: FakeParam; connect: ReturnType<typeof vi.fn>; targets: unknown[] }> = [];
  stereoPanners: Array<{ pan: FakeParam; connect: ReturnType<typeof vi.fn> }> = [];
  panners3d: FakePanner3D[] = [];
  oscillators: Array<{ start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }> = [];
  listener = {
    positionX: makeParam(0),
    positionY: makeParam(0),
    positionZ: makeParam(0),
    forwardX: makeParam(0),
    forwardY: makeParam(0),
    forwardZ: makeParam(-1),
    upX: makeParam(0),
    upY: makeParam(1),
    upZ: makeParam(0),
  };
  private resumeWaiters: Array<() => void> = [];
  resume = vi.fn(() => {
    if (this.holdResume) {
      return new Promise<void>((res) => {
        this.resumeWaiters.push(() => {
          this.state = 'running';
          res();
        });
      });
    }
    this.state = 'running';
    return Promise.resolve();
  });
  suspend = vi.fn(async () => {
    this.state = 'suspended';
  });
  addEventListener = vi.fn();
  holdResume = false;
  allowPanner3d = true;

  flushResume() {
    const list = this.resumeWaiters.splice(0);
    for (const fn of list) fn();
  }

  createGain() {
    const targets: unknown[] = [];
    const node = {
      gain: makeParam(1),
      targets,
      connect: vi.fn((dest: unknown) => {
        targets.push(dest);
        if (dest && typeof dest === 'object' && 'connectedInputs' in dest) {
          (dest as FakePanner3D).connectedInputs.push(node);
        }
      }),
    };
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
    return { duration: length / sampleRate, getChannelData: (i: number) => ch[i] };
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
    this.stereoPanners.push(p);
    return p;
  }
  createPanner() {
    const p: FakePanner3D = {
      panningModel: 'equalpower',
      distanceModel: 'inverse',
      refDistance: 1,
      maxDistance: 10000,
      rolloffFactor: 1,
      positionX: makeParam(0),
      positionY: makeParam(0),
      positionZ: makeParam(0),
      connect: vi.fn(),
      connectedInputs: [],
    };
    this.panners3d.push(p);
    return p;
  }
}

describe('E2: SoundEngine.playAt and PlacedSoundPool spatialization', () => {
  const origWindow = globalThis.window;
  const origDocument = globalThis.document;

  afterEach(() => {
    resetTuning();
    vi.restoreAllMocks();
    Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'document', { value: origDocument, configurable: true, writable: true });
  });

  function installEnv(opts: { allowPanner?: boolean; startSuspended?: boolean; holdResume?: boolean } = {}) {
    const contexts: FakeAudioContext[] = [];
    const Ctor = function (this: unknown) {
      const ctx = new FakeAudioContext();
      if (opts.startSuspended) ctx.state = 'suspended';
      if (opts.holdResume) ctx.holdResume = true;
      if (opts.allowPanner === false) {
        (ctx as unknown as { createPanner?: unknown }).createPanner = undefined;
      }
      contexts.push(ctx);
      return ctx;
    } as unknown as typeof AudioContext;
    Object.defineProperty(globalThis, 'window', {
      value: { AudioContext: Ctor, addEventListener: vi.fn() },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'document', {
      value: { visibilityState: 'visible', addEventListener: vi.fn() },
      configurable: true,
      writable: true,
    });
    return contexts;
  }

  it('exposes null ctx/sfxBus before first gesture and routes playAt into target with zero stereo pan even across suspended resume', async () => {
    const contexts = installEnv({ startSuspended: true, holdResume: true });
    const engine = new SoundEngine(memoryStorage(), { disableRecordings: true });
    expect(engine.getAudioContext()).toBeNull();
    expect(engine.getSfxBus()).toBeNull();

    engine.unlockOnGesture();
    const ctx = contexts[0];
    expect(engine.getAudioContext()).toBe(ctx);
    expect(engine.getSfxBus()).not.toBeNull();
    // gains[0] is still masterGain, gains[1] is still musicBus!
    expect(ctx.gains[0].gain.value).toBeCloseTo(0.85, 4);

    // Suspended case: request a placed sound while AudioContext is suspended.
    ctx.state = 'suspended';
    const targetPanner = ctx.createPanner();
    const stereoBefore = ctx.stereoPanners.length;
    engine.playAt(targetPanner as unknown as AudioNode, () => {
      engine.playGermApproach(-0.9);
      engine.playSiteRestored();
    });
    // playAt has returned and cleared placedDest, yet resume has not resolved yet.
    expect(targetPanner.connectedInputs.length).toBe(0);

    // Once context resumes asynchronously, both cues land in targetPanner with ZERO stereo panners created!
    ctx.flushResume();
    await Promise.resolve();
    await Promise.resolve();
    expect(targetPanner.connectedInputs.length).toBeGreaterThan(0);
    expect(ctx.stereoPanners.length).toBe(stereoBefore);

    // Subsequent unplaced playGermApproach still creates a StereoPannerNode (flat/fallback behavior unchanged).
    engine.playGermApproach(0.75);
    expect(ctx.stereoPanners.length).toBe(stereoBefore + 1);
  });

  it('reuses 8 pooled panners across 1,000 sounds, assigns nearest 4 HRTF + rest equalpower, and evicts quietest when full', () => {
    const contexts = installEnv();
    const engine = createQuestSoundEngine(memoryStorage(), null);
    engine.unlockOnGesture();
    engine.setAppBackgrounded(false);
    const ctx = contexts[0];
    const pool = new PlacedSoundPool(engine);
    pool.setListener({ x: 0, y: 1.3, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });

    // Fill all 8 slots at distinct distances and loudness levels (unthrottled effects so all 8 schedule).
    const dists = [2, 12, 4, 20, 6, 30, 8, 40];
    const louds = [0.9, 0.8, 0.2, 0.7, 0.9, 0.6, 0.5, 0.85];
    for (let i = 0; i < 8; i++) {
      expect(pool.place({ x: dists[i], y: 1.3, z: 0 }, louds[i], () => engine.playSiteRestored(), 2.0)).toBe(true);
    }
    const sFull = pool.stats();
    expect(sFull.poolSize).toBe(PLACED_POOL_SIZE);
    expect(sFull.pannersCreated).toBe(PLACED_POOL_SIZE);
    expect(sFull.activeCount).toBe(8);
    expect(sFull.hrtfCount).toBe(PLACED_HRTF_COUNT);
    expect(sFull.equalPowerCount).toBe(4);
    expect(sFull.reusedQuietCount).toBe(0);
    // Verify the 4 nearest slots (indices 0, 2, 4, 6 -> dists 2, 4, 6, 8) got HRTF!
    expect(ctx.panners3d[0].panningModel).toBe('HRTF');
    expect(ctx.panners3d[2].panningModel).toBe('HRTF');
    expect(ctx.panners3d[4].panningModel).toBe('HRTF');
    expect(ctx.panners3d[6].panningModel).toBe('HRTF');
    expect(ctx.panners3d[1].panningModel).toBe('equalpower');
    expect(ctx.panners3d[3].panningModel).toBe('equalpower');
    expect(ctx.panners3d[5].panningModel).toBe('equalpower');
    expect(ctx.panners3d[7].panningModel).toBe('equalpower');

    // A throttled effect (second mutans boing inside 0.3 s) does NOT evict an active slot or change its position!
    engine.playMutansBoing(); // primes the 0.3 s throttle outside the pool
    expect(pool.place({ x: 99, y: 1.3, z: 99 }, 0.99, () => engine.playMutansBoing(), 2.0)).toBe(false);
    expect(pool.stats().reusedQuietCount).toBe(0);
    expect(ctx.panners3d[2].positionX.value).toBe(4);

    // 9th simultaneous sound evicts slot 2 (the quietest at loudness 0.2) without creating any new PannerNode!
    expect(pool.place({ x: 1, y: 1.3, z: 0 }, 0.95, () => engine.playSiteRestored(), 2.0)).toBe(true);
    expect(pool.stats().reusedQuietCount).toBe(1);
    expect(ctx.panners3d.length).toBe(PLACED_POOL_SIZE);
    expect(ctx.panners3d[2].positionX.value).toBe(1);

    // 1,000 more sounds across advancing time: zero new PannerNodes created!
    const pannersBefore = ctx.panners3d.length;
    for (let k = 0; k < 1000; k++) {
      ctx.currentTime += 0.07;
      pool.place({ x: (k % 20) - 10, y: 1.3, z: (k % 7) - 3 }, 0.5 + (k % 5) * 0.1, () => engine.playMutansPop(), 0.2);
    }
    expect(ctx.panners3d.length).toBe(pannersBefore);
    expect(pool.stats().pannersCreated).toBe(PLACED_POOL_SIZE);
    expect(pool.stats().placedCalls).toBe(1009);
    // Start values from TUNING applied to every panner.
    expect(ctx.panners3d[0].refDistance).toBe(TUNING.pannerRefDistance.default);
    expect(ctx.panners3d[0].maxDistance).toBe(TUNING.pannerMaxDistance.default);
    expect(ctx.panners3d[0].rolloffFactor).toBe(TUNING.pannerRolloff.default);
  });

  it('gives a new sound the slot that ended longest ago, so a tail still ringing in slot 0 is not moved', () => {
    const contexts = installEnv();
    const engine = createQuestSoundEngine(memoryStorage(), null);
    engine.unlockOnGesture();
    engine.setAppBackgrounded(false);
    const ctx = contexts[0];
    const pool = new PlacedSoundPool(engine);
    pool.setListener({ x: 0, y: 1.3, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    const place = (x: number): boolean => pool.place({ x, y: 1.3, z: 0 }, 0.8, () => engine.playSiteRestored(), 0.2);
    expect(place(5)).toBe(true);
    ctx.currentTime += 0.3; // slot 0's time is up, its tail may still be heard
    expect(place(9)).toBe(true);
    expect(ctx.panners3d[0].positionX.value).toBe(5);
    expect(ctx.panners3d[1].positionX.value).toBe(9);
  });

  it('tracks listener orientation after a 180 deg turn, silences on releaseAll, and falls back when PannerNode is absent', () => {
    const contexts = installEnv();
    const engine = createQuestSoundEngine(memoryStorage(), null);
    engine.unlockOnGesture();
    engine.setAppBackgrounded(false);
    const ctx = contexts[0];
    const pool = new PlacedSoundPool(engine);

    // Source fixed at South (0, 1.3, +4). Facing East (+X): source is to the right (+1).
    pool.setListener({ x: 0, y: 1.3, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    pool.place({ x: 0, y: 1.3, z: 4 }, 0.8, () => engine.playSalivaSpring(), 2.0);
    const rightDot = () => {
      const L = ctx.listener;
      const rx = L.forwardY.value * L.upZ.value - L.forwardZ.value * L.upY.value;
      const rz = L.forwardX.value * L.upY.value - L.forwardY.value * L.upX.value;
      return (ctx.panners3d[0].positionX.value - L.positionX.value) * rx + (ctx.panners3d[0].positionZ.value - L.positionZ.value) * rz;
    };
    expect(rightDot()).toBeGreaterThan(0);

    // Turn 180 deg to face West (-X): same world source is now to the left (< 0)!
    pool.setListener({ x: 0, y: 1.3, z: 0 }, { x: -1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    expect(rightDot()).toBeLessThan(0);

    // Pause / releaseAll immediately frees all slots and zeroes their gains.
    pool.releaseAll();
    expect(pool.stats().activeCount).toBe(0);

    // Without PannerNode support, falls back cleanly to standard stereo path.
    const noPannerCtxs = installEnv({ allowPanner: false });
    const fbEngine = createQuestSoundEngine(memoryStorage(), null);
    fbEngine.unlockOnGesture();
    fbEngine.setAppBackgrounded(false);
    const fbPool = new PlacedSoundPool(fbEngine);
    const stereoBefore = noPannerCtxs[0].stereoPanners.length;
    expect(fbPool.place({ x: 5, y: 1, z: 2 }, 0.7, () => fbEngine.playGermApproach(-0.8))).toBe(false);
    expect(fbPool.stats().fallbackCalls).toBe(1);
    expect(noPannerCtxs[0].stereoPanners.length).toBe(stereoBefore + 1);
  });

  it('CabAudioController places germs, helpers, zone seals, sugar, and springs — never brush or music', () => {
    const contexts = installEnv();
    const engine = createQuestSoundEngine(memoryStorage(), null);
    const pool = new PlacedSoundPool(engine);
    const ctrl = new CabAudioController(engine);
    ctrl.setPlacement(pool);

    const bus = new EventBus();
    const fakeSession = {
      scoring: { getSynergyMultiplier: () => 1 },
      cartridge: {
        districts: [{ bounds: { minX: 10, maxX: 20, minZ: 4, maxZ: 12 } }],
      },
      probeSpeed: 4,
      probePos: { x: 10, z: 10 },
      grid: { getWorldCleanRatio: () => 0.3 },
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
    const ctx = contexts[0];

    // Brush step does NOT use placed pool.
    ctrl.beginStep();
    ctrl.afterStep({
      dt: 1 / 60,
      session: fakeSession as never,
      mode: 'ARCADE',
      brushEligible: true,
      listenerPos: { x: 10, z: 10 },
      headRight: { x: 0, y: 0, z: 1 },
    });
    expect(pool.stats().placedCalls).toBe(0);

    // Emit all 5 placed categories (helpers, zone seal, germ bump+pop, sugar, spring).
    bus.emit('site:restored', { siteId: 's1', pos: { x: 12, z: 8 }, districtIdx: 0, surgeDelta: 10 });
    bus.emit('district:sealed', { districtIdx: 0, districtName: 'D1', worldCleanRatio: 0.4 });
    bus.emit('mutans:bumped', { pos: { x: 14, z: 9 } });
    bus.emit('mutans:popped', { pos: { x: 15, z: 10 }, via: 'brush' });
    bus.emit('sucrose:shattered', { crystalId: 'c1', pos: { x: 16, z: 11 }, via: 'floss' });
    bus.emit('spring:triggered', { pos: { x: 17, z: 12 } });
    expect(pool.stats().placedCalls).toBe(6);
    // Zone seal landed at the district bounds midpoint (15, 8).
    expect(ctx.panners3d[1].positionX.value).toBeCloseTo(15, 4);
    expect(ctx.panners3d[1].positionZ.value).toBeCloseTo(8, 4);

    // Pause / setLive(false) releases all active slots immediately.
    ctrl.setLive(false);
    expect(pool.stats().activeCount).toBe(0);
  });
});
