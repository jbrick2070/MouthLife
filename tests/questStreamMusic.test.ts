import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ENDING_TIMES,
  FINALE_EFFECT_VOICES,
  FINALE_HOST_IDS,
  FINALE_TIMES,
  endingNotePlaysOverSong,
  type FinaleNote,
} from '../src/config/cityFinale';
import { cityArtForHost } from '../src/config/citySkylines';
import { SoundEngine } from '../src/engine/audio/SoundEngine';
import { createQuestSoundEngine } from '../src/quest/cabAudio';
import { FinaleDirector, type FinaleHapticCue } from '../src/quest/finale/finaleDirector';
import { FinaleSession } from '../src/quest/finale/finaleSession';
import { FinaleSong, type FinaleSongSound } from '../src/quest/finale/finaleSong';
import { RIDE_END_SEC } from '../src/quest/finale/ridePath';
import { QUEST_CAMPAIGN_WORLD_IDS, QUEST_FLIGHT_WORLD_IDS, type QuestMissionReport } from '../src/quest/run';
import { memoryStorage } from '../src/quest/save';
import {
  musicSource,
  musicSourcePageLabel,
  musicSourceRowValue,
  readStreamMusic,
} from '../src/quest/streamMusic';

const journeySongs = [
  { worldId: 'world_6', index: 5, stem: 'geyser_reef' },
  { worldId: 'world_8', index: 6, stem: 'prism_vault' },
  { worldId: 'world_7', index: 7, stem: 'lantern_canals' },
];

const rideKitMock = vi.hoisted(() => ({ acquires: 0, releases: 0 }));

vi.mock('../src/quest/finale/rideKit', () => ({
  GRAND_RIDE: 'grand',
  loadCrystalFaces: async () => null,
  loadArrival: async () => null,
  loadRideKit: () => Promise.resolve({ picture: { close: () => undefined }, models: new Map() }),
  acquireRideKit: (city: string) => {
    rideKitMock.acquires++;
    return Promise.resolve({ city, picture: { close: () => undefined }, texture: new THREE.Texture(), models: new Map() });
  },
  releaseRideKit: () => {
    rideKitMock.releases++;
  },
  markRideKitTexturesDirty: () => undefined,
}));

vi.mock('../src/quest/finale/hostPortraits', () => ({
  loadHostPortraits: async () => ({ draw: () => false, dispose: () => undefined }),
}));

vi.mock('../src/quest/finale/RideWorld', () => ({
  RideWorld: class {
    readonly root = new THREE.Group();
    readonly pose = { x: 0, y: 3, z: 0, yaw: 0, speed: 9.5 };
    forgetTouch(): void {}
    step(): void {}
    celebrate(): void {}
    hug(): void {}
    poke(): boolean {
      return false;
    }
    dispose(): void {
      this.root.removeFromParent();
    }
  },
}));

function makeParam(initial = 0) {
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

class FakeAudioElement {
  loop = false;
  preload = '';
  paused = true;
  error: unknown = null;
  private _src = '';
  readonly srcHistory: string[] = [];
  private readonly listeners = new Map<string, Array<() => void>>();

  get src() {
    return this._src;
  }
  set src(v: string) {
    this._src = v;
    this.srcHistory.push(v);
  }
  addEventListener(ev: string, fn: () => void) {
    const arr = this.listeners.get(ev) ?? [];
    arr.push(fn);
    this.listeners.set(ev, arr);
  }
  load = vi.fn();
  play = vi.fn(() => {
    this.paused = false;
    return Promise.resolve();
  });
  pause = vi.fn(() => {
    this.paused = true;
  });
}

class FakeAudioContext {
  state: AudioContextState = 'running';
  currentTime = 1.0;
  sampleRate = 48000;
  destination = { connect: vi.fn() };
  sources: Array<{ start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; buffer: unknown }> = [];
  resume = vi.fn(async () => {
    this.state = 'running';
  });
  suspend = vi.fn(async () => {
    this.state = 'suspended';
  });
  addEventListener = vi.fn();
  decodeAudioData = vi.fn(async () => ({ duration: 30.0 }));

  createGain() {
    return { gain: makeParam(1), connect: vi.fn() };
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
    const s = { buffer: null, loop: false, connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
    this.sources.push(s);
    return s;
  }
  createOscillator() {
    return { type: 'sine', frequency: makeParam(440), connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
  }
  createStereoPanner() {
    return { pan: makeParam(0), connect: vi.fn() };
  }
  createMediaElementSource() {
    return { connect: vi.fn() };
  }
}

describe('E1: readStreamMusic, musicSource, and SoundEngine recordings option', () => {
  const origWindow = globalThis.window;
  const origDocument = globalThis.document;
  const origAudio = globalThis.Audio;
  const origFetch = globalThis.fetch;

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'document', { value: origDocument, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'Audio', { value: origAudio, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'fetch', { value: origFetch, configurable: true, writable: true });
  });

  function installAudioMocks() {
    const audios: FakeAudioElement[] = [];
    const contexts: FakeAudioContext[] = [];
    const AudioMock = function (this: unknown) {
      const el = new FakeAudioElement();
      audios.push(el);
      return el;
    } as unknown as typeof Audio;
    const CtxMock = function (this: unknown) {
      const ctx = new FakeAudioContext();
      contexts.push(ctx);
      return ctx;
    } as unknown as typeof AudioContext;
    const fetchCalls: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      fetchCalls.push(String(url));
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => new ArrayBuffer(16),
      };
    });
    Object.defineProperty(globalThis, 'Audio', { value: AudioMock, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'fetch', { value: fetchMock, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'window', {
      value: {
        AudioContext: CtxMock,
        addEventListener: vi.fn(),
        setTimeout: globalThis.setTimeout.bind(globalThis),
      },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'document', {
      value: { visibilityState: 'visible', addEventListener: vi.fn() },
      configurable: true,
      writable: true,
    });
    return { audios, contexts, fetchCalls, fetchMock };
  }

  it('parses QUEST_STREAM_MUSIC safely and maps online/offline status to exact E1 labels', () => {
    expect(readStreamMusic(undefined)).toBeNull();
    expect(readStreamMusic('')).toBeNull();
    expect(readStreamMusic('{broken')).toBeNull();
    expect(readStreamMusic(JSON.stringify({ baseUrl: '', files: ['toronto.m4a'] }))).toBeNull();
    expect(readStreamMusic(JSON.stringify({ baseUrl: '../music/', files: [] }))).toBeNull();

    const cfg = readStreamMusic(JSON.stringify({ baseUrl: '../music/', files: ['toronto.m4a', 'finale_toronto.m4a'] }));
    expect(cfg).toEqual({ baseUrl: '../music/', files: ['toronto.m4a', 'finale_toronto.m4a'] });

    expect(musicSource(null, true)).toBe('offline');
    expect(musicSource(cfg, false)).toBe('offline');
    expect(musicSource(cfg, true)).toBe('songs');
    expect(musicSourcePageLabel('songs')).toBe('Music: songs');
    expect(musicSourcePageLabel('offline')).toBe('Music: built-in (offline)');
    expect(musicSourceRowValue('songs')).toBe('Songs');
    expect(musicSourceRowValue('offline')).toBe('Built-in (offline)');
  });

  it('uses recordings.baseUrl in opening preload, MusicTrackDeck, and finale fetch, and requests zero songs while offline', async () => {
    const { audios, fetchCalls } = installAudioMocks();
    let online = false;
    const recordings = {
      baseUrl: '../music/',
      files: ['toronto.m4a', 'new_orleans.m4a', 'finale_toronto.m4a', 'finale_new_orleans.m4a', 'finale_ending.m4a'],
    };

    const engine = createQuestSoundEngine(memoryStorage(), recordings, () => online);
    engine.setWorldContext('world_1');
    engine.setAmbientMode('ARCADE');
    engine.preloadFinaleTrack(0);

    // Offline before gesture: zero Audio elements or fetches requested.
    expect(audios.length).toBe(0);
    expect(fetchCalls).toEqual([]);

    // Offline unlock + live session: still zero song requests to ../music/ (only inline data: silent WAV unlock).
    engine.unlockOnGesture();
    engine.setAppBackgrounded(false);
    const prepOffline = await engine.prepareFinaleTrack(0, 500);
    expect(prepOffline).toBe(false);
    expect(engine.hasFinaleTrack(0)).toBe(false);
    expect(fetchCalls).toEqual([]);
    const nonSilentUrlsOffline = audios.flatMap((a) => a.srcHistory).filter((u) => !u.startsWith('data:'));
    expect(nonSilentUrlsOffline).toEqual([]);
    expect(engine.getDebugInfo().recordedTrack).toBeNull();

    // Network returns: next city gets both its streaming track and its finale track from ../music/!
    online = true;
    engine.onConnectionChanged();
    expect(engine.getDebugInfo().recordedTrack).toBe('toronto.m4a');
    engine.setWorldContext('world_2');
    expect(engine.getDebugInfo().recordedTrack).toBe('new_orleans.m4a');
    const deckUrls = audios.flatMap((a) => a.srcHistory).filter((u) => u.includes('new_orleans.m4a'));
    expect(deckUrls).toEqual(['../music/new_orleans.m4a']);

    const prepOnline = await engine.prepareFinaleTrack(1, 500);
    expect(prepOnline).toBe(true);
    expect(engine.hasFinaleTrack(1)).toBe(true);
    expect(fetchCalls).toEqual(['../music/finale_new_orleans.m4a']);
  });

  it.each(journeySongs)('streams the $worldId dive and its matching flight only when online', async ({ worldId, index, stem }) => {
    const { audios, fetchCalls } = installAudioMocks();
    const files = journeySongs.flatMap((city) => [`${city.stem}.m4a`, `finale_${city.stem}.m4a`]);
    let online = false;
    const engine = createQuestSoundEngine(memoryStorage(), { baseUrl: '../music/', files }, () => online);
    const flightIndex = QUEST_FLIGHT_WORLD_IDS.indexOf(worldId);
    expect(flightIndex).toBe(index);
    engine.setWorldContext(worldId);
    engine.setAmbientMode('ARCADE');
    engine.preloadFinaleTrack(flightIndex);
    engine.unlockOnGesture();
    engine.setAppBackgrounded(false);
    expect(await engine.prepareFinaleTrack(flightIndex, 500)).toBe(false);
    expect(engine.getDebugInfo().recordedTrack).toBeNull();
    expect(fetchCalls).toEqual([]);
    expect(audios.flatMap((audio) => audio.srcHistory).filter((url) => !url.startsWith('data:'))).toEqual([]);

    online = true;
    engine.onConnectionChanged();
    expect(engine.getDebugInfo().recordedTrack).toBe(`${stem}.m4a`);
    engine.preloadFinaleTrack(flightIndex);
    expect(await engine.prepareFinaleTrack(flightIndex, 500)).toBe(true);
    expect(fetchCalls).toEqual([`../music/finale_${stem}.m4a`]);
  });

  it('preloads opening track from recordings.baseUrl when online and stays synth-only when recordings is null', () => {
    const { audios } = installAudioMocks();
    const synthOnly = createQuestSoundEngine(memoryStorage(), null, () => true);
    synthOnly.setWorldContext('world_1');
    synthOnly.setAmbientMode('ARCADE');
    expect(synthOnly.getDebugInfo().bundledTracks).toBe(0);
    expect(audios.length).toBe(0);

    const streaming = new SoundEngine(memoryStorage(), {
      recordings: { baseUrl: '../music/', files: ['toronto.m4a', 'new_orleans.m4a'], isOnline: () => true },
    });
    streaming.setWorldContext('world_2');
    streaming.setAmbientMode('ARCADE');
    expect(audios.length).toBe(1);
    expect(audios[0].srcHistory).toEqual(['../music/new_orleans.m4a']);
  });
});

describe('E1: FinaleDirector.useSongs, FinaleSong pause/resume sync, and FinaleSession integration', () => {
  const torontoPlan = cityArtForHost(FINALE_HOST_IDS[0])!.finale!;
  const allPlans = FINALE_HOST_IDS.map((id) => cityArtForHost(id)!.finale!);
  const allPristine = ['pristine', 'pristine', 'pristine', 'pristine', 'pristine'] as const;

  it('FinaleDirector.useSongs drops synth instrument notes under recorded songs while keeping effects, ring chimes, and lullaby', () => {
    const dir = new FinaleDirector({
      kind: 'city+ending',
      worldIndex: 0,
      plan: torontoPlan,
      allPlans,
      finishes: allPristine,
      reducedMotion: false,
      viewMode: 'ride',
      atTop: true,
      waitForLaunch: false,
    });
    dir.useSongs({ city: true, ending: true });

    const cityNotes: FinaleNote[] = [];
    const endingNotesCollected: FinaleNote[] = [];
    const notesOut: FinaleNote[] = [];
    const hapticsOut: FinaleHapticCue[] = [];
    const neutral = { bHeld: false, xHeld: false, aHeld: false };

    let sawEnding = false;
    for (let step = 0; step < 1500; step++) {
      const f = dir.step(0.1, neutral, notesOut, hapticsOut);
      if (f.enteredEnding) sawEnding = true;
      if (!sawEnding) cityNotes.push(...notesOut);
      else endingNotesCollected.push(...notesOut);
      if (f.justCompleted) break;
    }

    expect(sawEnding).toBe(true);
    // Opening tour (-12.5..0 s): tourNotes play before the 30 s recorded song starts at t = 0.
    const tourCity = cityNotes.filter((n) => n.t < 0);
    expect(tourCity.length).toBeGreaterThan(0);
    // City song window (0..28 s before ring flight): zero synth melody notes; only FINALE_EFFECT_VOICES!
    const preRingCity = cityNotes.filter((n) => n.t >= 0 && n.t < 28);
    expect(preRingCity.length).toBeGreaterThan(0);
    expect(preRingCity.every((n) => FINALE_EFFECT_VOICES.includes(n.voice))).toBe(true);
    // Ring flight (28..36 s, after the 30 s song ends): ring bells and landing chimes carry the rest!
    const ringFlightNotes = cityNotes.filter((n) => n.t >= 28 && n.t <= RIDE_END_SEC);
    expect(ringFlightNotes.some((n) => n.voice === 'bell')).toBe(true);

    // Ending part: every note emitted satisfies endingNotePlaysOverSong (effects + 60..72 s music-box lullaby).
    expect(endingNotesCollected.length).toBeGreaterThan(0);
    expect(endingNotesCollected.every((n) => endingNotePlaysOverSong(n))).toBe(true);
    expect(endingNotesCollected.some((n) => n.t >= ENDING_TIMES.songEnd && n.voice === 'celesta')).toBe(true);
  });

  it('FinaleSong pauses for 10 s and resumes at the exact frozen flight clock, never loops past 30 s song end', () => {
    const played: Array<{ index: number; offsetSec: number }> = [];
    const stops: number[] = [];
    const sound: FinaleSongSound = {
      hasFinaleTrack: (idx) => idx === 0 || idx === -1,
      playFinaleTrack: (index, offsetSec) => played.push({ index, offsetSec }),
      stopFinaleTrack: (fadeSec = 0.6) => stops.push(fadeSec),
    };

    const dir = new FinaleDirector({
      kind: 'city',
      worldIndex: 0,
      plan: torontoPlan,
      allPlans,
      finishes: allPristine,
      reducedMotion: false,
      viewMode: 'ride',
      atTop: false,
      waitForLaunch: true,
    });
    const song = new FinaleSong(sound);
    expect(song.decide(0, 'city')).toEqual({ city: true, ending: false });
    dir.useSongs(song.decision);

    const notesOut: FinaleNote[] = [];
    const hapticsOut: FinaleHapticCue[] = [];

    // While waiting for launch: song does not start.
    const fWait = dir.step(0.1, { aHeld: false, bHeld: false, xHeld: false }, notesOut, hapticsOut);
    song.sync({ part: fWait.part, partT: fWait.partT, waiting: fWait.waiting, paused: false, away: false });
    expect(played.length).toBe(0);

    // Take off with A, fly through the 12.5 s opening tour (recorded song waits until t = 0!)
    // and 5.0 s into the city song -> song starts once right at t = 0.0 s.
    let lastF = fWait;
    for (let i = 0; i < 120; i++) {
      lastF = dir.step(0.1, { aHeld: i === 0, bHeld: false, xHeld: false }, notesOut, hapticsOut);
      song.sync({ part: lastF.part, partT: lastF.partT, waiting: lastF.waiting, paused: false, away: false });
    }
    expect(lastF.partT).toBeLessThan(0);
    expect(played.length).toBe(0);
    for (let i = 0; i < 55; i++) {
      lastF = dir.step(0.1, { aHeld: false, bHeld: false, xHeld: false }, notesOut, hapticsOut);
      song.sync({ part: lastF.part, partT: lastF.partT, waiting: lastF.waiting, paused: false, away: false });
    }
    expect(played.length).toBe(1);
    expect(played[0].index).toBe(0);
    expect(played[0].offsetSec).toBeGreaterThanOrEqual(0);
    expect(played[0].offsetSec).toBeLessThanOrEqual(0.11);
    const frozenT = lastF.partT;
    expect(frozenT).toBeCloseTo(5.0, 2);

    // Pause for 10.0 s (100 frames at 0.1 s): song stops once and partT stays frozen.
    dir.setPaused(true);
    for (let i = 0; i < 100; i++) {
      lastF = dir.step(0.1, { aHeld: false, bHeld: false, xHeld: false }, notesOut, hapticsOut);
      song.sync({ part: lastF.part, partT: lastF.partT, waiting: lastF.waiting, paused: true, away: false });
    }
    expect(stops.length).toBe(1);
    expect(lastF.partT).toBeCloseTo(frozenT, 6);

    // Resume: song restarts from the exact frozen flight clock (5.1 s after first resumed 0.1 s step), in step with picture!
    dir.setPaused(false);
    lastF = dir.step(0.1, { aHeld: false, bHeld: false, xHeld: false }, notesOut, hapticsOut);
    song.sync({ part: lastF.part, partT: lastF.partT, waiting: lastF.waiting, paused: false, away: false });
    expect(played.length).toBe(2);
    expect(played[1].index).toBe(0);
    expect(played[1].offsetSec).toBeCloseTo(frozenT + 0.1, 3);

    // Fly through 30 s song end all the way to 32 s, then pause & resume past FINALE_TIMES.end (30 s):
    // nothing loops and no second song starts!
    while (lastF.partT < 32.0) {
      lastF = dir.step(0.1, { aHeld: false, bHeld: false, xHeld: false }, notesOut, hapticsOut);
      song.sync({ part: lastF.part, partT: lastF.partT, waiting: lastF.waiting, paused: false, away: false });
    }
    expect(FINALE_TIMES.end).toBe(30);
    expect(RIDE_END_SEC).toBe(36);
    expect(played.length).toBe(2);

    dir.setPaused(true);
    song.sync({ part: lastF.part, partT: lastF.partT, waiting: false, paused: true, away: false });
    dir.setPaused(false);
    lastF = dir.step(0.1, { aHeld: false, bHeld: false, xHeld: false }, notesOut, hapticsOut);
    song.sync({ part: lastF.part, partT: lastF.partT, waiting: false, paused: false, away: false });
    expect(played.length).toBe(2);
  });

  const flights = [{ worldId: 'world_1', index: 0 }, ...journeySongs];
  it.each(flights)('prepares, plays and resumes the $worldId song on its flight clock', async ({ worldId, index }) => {
    const savedDoc = globalThis.document;
    const savedWin = globalThis.window;
    const noopCtx = new Proxy(
      { measureText: (s: string) => ({ width: s.length * 10 }), createLinearGradient: () => ({ addColorStop: () => undefined }) },
      { get: (t, k) => (k in t ? (t as Record<PropertyKey, unknown>)[k] : () => undefined) },
    );
    Object.defineProperty(globalThis, 'document', {
      value: { createElement: (tag: string) => (tag === 'canvas' ? { width: 0, height: 0, getContext: () => noopCtx } : {}) },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'window', {
      value: { innerWidth: 1280, innerHeight: 720 },
      configurable: true,
      writable: true,
    });
    try {
      const gameplayScene = new THREE.Scene();
      const rig = new THREE.Group();
      const room = new THREE.Group();
      const cabFrame = new THREE.Group();
      const comfortOverlay = new THREE.Object3D();
      gameplayScene.add(rig, comfortOverlay);
      const xrCamera = new THREE.PerspectiveCamera();

      const duckCalls: Array<[boolean, boolean?]> = [];
      const prepared: number[] = [];
      const played: Array<{ idx: number; off: number }> = [];
      const stopped: number[] = [];
      const notesPlayed: FinaleNote[] = [];

      let ready = true;
      const soundEngine = {
        setFinaleDucked: (b: boolean, ownSong?: boolean) => duckCalls.push([b, ownSong]),
        playFinaleNotes: (notes: readonly FinaleNote[]) => notesPlayed.push(...notes),
        hasFinaleTrack: (idx: number) => ready && idx === index,
        prepareFinaleTrack: (idx: number) => {
          prepared.push(idx);
          return Promise.resolve(ready && idx === index);
        },
        playFinaleTrack: (idx: number, off: number) => played.push({ idx, off }),
        stopFinaleTrack: (fade = 0.6) => stopped.push(fade),
        getDebugInfo: () => ({ bundledTracks: 1 }),
      };

      rideKitMock.acquires = 0;
      rideKitMock.releases = 0;
      const session = new FinaleSession({
        renderer: {
          capabilities: { getMaxAnisotropy: () => 4 },
          compile: () => new Set(),
          compileAsync: () => Promise.resolve(),
          xr: { isPresenting: false, getCamera: () => xrCamera },
        } as unknown as THREE.WebGLRenderer,
        gameplayScene,
        rig,
        room,
        cabFrame,
        comfortOverlay,
        xrCamera,
        overlayCard: { hide: () => undefined, attachToSanctuary: () => undefined, hitTest: () => null } as never,
        soundEngine: soundEngine as never,
        cabAudio: {} as never,
        haptics: {
          pulseUiTap: () => undefined,
          pulseStardustTick: () => undefined,
          pulseHugSqueeze: () => undefined,
          pulseVictory: () => undefined,
          pulseZoneSeal: () => undefined,
          pulseSiteRestored: () => undefined,
        } as never,
        isReducedMotion: () => false,
        isPassthrough: () => false,
        onEnterSanctuary: () => undefined,
        onExitSanctuary: () => undefined,
      });

      const report: QuestMissionReport = {
        mode: 'ARCADE',
        worldId,
        won: true,
        unlockedHistoryNoteId: null,
        breakdown: {
          restorationPts: 5000,
          techniquePts: 4200,
          ecologyPts: 2600,
          parTimePts: 1900,
          totalScore: 13700,
          grade: 'FLUORAPATITE_GOLD',
          cleanlinessPct: 100,
          sitesRestored: 10,
          sitesTotal: 10,
          elapsedSec: 110,
          ionsEarned: 120,
        },
        bonusRescueIons: 0,
        newBest: true,
        nextWorldId: 'world_2',
        campaignMastered: false,
        justMastered: false,
        unlockedUpgradeNames: [],
      };

      const tour = QUEST_CAMPAIGN_WORLD_IDS.includes(worldId);
      const finishes = tour ? (['pristine', 'empty', 'empty', 'empty', 'empty'] as const) : allPristine;
      session.begin({ report, finishes });
      expect(prepared).toEqual([index]);

      // Let async rideKit + compileAsync + prepareFinaleTrack resolve, then finish curtain.
      await new Promise((r) => setTimeout(r, 20));
      session.step({ dt: 2.0, presenting: false, viewer: null, bHeld: false, xHeld: false, aHeld: false, ray: null });
      expect(session.stage).toBe('playing');
      // its own song, so the city's music stops at once and not when the song starts
      expect(duckCalls).toEqual([[true, true]]);

      // Bonus flights start the recording immediately. The campaign first plays its 12.5 s tour.
      expect(played.length).toBe(tour ? 0 : 1);
      for (let i = 0; i < (tour ? 155 : 30); i++) {
        session.step({ dt: 0.1, presenting: false, viewer: null, bHeld: false, xHeld: false, aHeld: false, ray: null });
      }
      expect(played.length).toBe(1);
      expect(played[0].idx).toBe(index);
      expect(notesPlayed.some((n) => n.t < 0)).toBe(tour);
      expect(notesPlayed.filter((n) => n.t >= 0).every((n) => FINALE_EFFECT_VOICES.includes(n.voice))).toBe(true);

      // Pause immediately stops the song (even before the next frame, e.g. headset taken off).
      // Stepping for 10 s while paused keeps partT frozen and never restarts the song.
      session.setPaused(true);
      expect(stopped.length).toBe(1);
      for (let i = 0; i < 100; i++) {
        session.step({ dt: 0.1, presenting: false, viewer: null, bHeld: false, xHeld: false, aHeld: false, ray: null });
      }
      expect(played.length).toBe(1);

      // Resume at the same song time whether or not this flight began with a tour.
      session.setPaused(false);
      session.step({ dt: 0.1, presenting: false, viewer: null, bHeld: false, xHeld: false, aHeld: false, ray: null });
      expect(played.length).toBe(2);
      expect(played[1].idx).toBe(index);
      expect(played[1].off).toBeCloseTo(3.2, 2);

      if (!tour) {
        // Skip stops the recording. A replay with an evicted track retries it and can fall back to synth.
        const frame = { dt: 0.1, presenting: false, viewer: null, bHeld: true, xHeld: false, aHeld: false, ray: null };
        for (let i = 0; i < 5; i++) session.step(frame);
        expect(session.stage).toBe('sanctuary');
        expect(stopped.length).toBe(2);
        expect(duckCalls.at(-1)![0]).toBe(false);
        ready = false;
        notesPlayed.length = 0;
        session.begin({ report, finishes, forceKind: 'city' });
        expect(prepared).toEqual([index, index]);
        await new Promise((r) => setTimeout(r, 0));
        frame.bHeld = false;
        for (let i = 0; i < 60; i++) session.step(frame);
        expect(session.stage).toBe('playing');
        expect(played.length).toBe(2);
        expect(notesPlayed.some((n) => !FINALE_EFFECT_VOICES.includes(n.voice))).toBe(true);
      }

      // Exit leaves no song playing, turns ducking off, and releases the shared kit.
      session.exit();
      expect(stopped.length).toBe(2);
      expect(duckCalls[duckCalls.length - 1][0]).toBe(false);
      expect(rideKitMock.acquires).toBe(1);
      expect(rideKitMock.releases).toBe(1);
    } finally {
      Object.defineProperty(globalThis, 'document', { value: savedDoc, configurable: true, writable: true });
      Object.defineProperty(globalThis, 'window', { value: savedWin, configurable: true, writable: true });
    }
  });
});
