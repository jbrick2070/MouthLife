import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AUDIO_PREFS_KEY, loadAudioPrefs, saveAudioPrefs, type AudioPrefs } from '../src/engine/audio/musicTheory';
import type { ScrubState } from '../src/engine/audio/SoundEngine';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { plaqueCityCartridge } from '../src/worlds/plaqueCityCartridge';
import {
  CabAudioController,
  QUEST_AUDIO_DEFAULTS,
  createQuestSoundEngine,
  type CabSound,
} from '../src/quest/cabAudio';
import { DEFAULT_GERM_APPROACH, GermApproachTracker, headRelativePan } from '../src/quest/germApproach';
import { headRightInCartridge } from '../src/quest/input/aim';
import { QuestInput, XR_BUTTON, type PadLike } from '../src/quest/input/QuestInput';
import { memoryStorage } from '../src/quest/save';
import { SessionLife } from '../src/quest/sessionLife';

function makeRecordingSound(): CabSound & {
  calls: Array<{ fn: string; args: unknown[] }>;
  scrubs: ScrubState[];
  pans: number[];
} {
  const calls: Array<{ fn: string; args: unknown[] }> = [];
  const scrubs: ScrubState[] = [];
  const pans: number[] = [];
  const prefs: AudioPrefs = { muted: false, musicVolume: 0.35, sfxVolume: 0.64 };
  const rec = (fn: string) => (...args: unknown[]) => {
    calls.push({ fn, args });
  };
  return {
    calls,
    scrubs,
    pans,
    unlockOnGesture: rec('unlockOnGesture'),
    setAppBackgrounded: rec('setAppBackgrounded'),
    setPaused: rec('setPaused'),
    setAmbientMode: rec('setAmbientMode'),
    setWorldContext: rec('setWorldContext'),
    setAcidTension: rec('setAcidTension'),
    setUrgency: rec('setUrgency'),
    updateScrub(state: ScrubState) {
      calls.push({ fn: 'updateScrub', args: [state] });
      scrubs.push({ ...state });
    },
    stopScrub: rec('stopScrub'),
    playSiteRestored: rec('playSiteRestored'),
    playDistrictSealed: rec('playDistrictSealed'),
    playFlossSnap: rec('playFlossSnap'),
    playIonRinseWave: rec('playIonRinseWave'),
    playSurgeReady: rec('playSurgeReady'),
    playDisclosePulse: rec('playDisclosePulse'),
    playMutansBoing: rec('playMutansBoing'),
    playMutansPop: rec('playMutansPop'),
    playGermApproach(pan: number) {
      calls.push({ fn: 'playGermApproach', args: [pan] });
      pans.push(pan);
    },
    playSalivaSpring: rec('playSalivaSpring'),
    playCrystalShatter: rec('playCrystalShatter'),
    playAcidSip: rec('playAcidSip'),
    playAcidWarn: rec('playAcidWarn'),
    playGumTender: rec('playGumTender'),
    playEpsDeflect: rec('playEpsDeflect'),
    playEpsCrack: rec('playEpsCrack'),
    playFluorapatiteInfuse: rec('playFluorapatiteInfuse'),
    playErosionWash: rec('playErosionWash'),
    playSynergyRankUp: rec('playSynergyRankUp'),
    playSmoothBaskSparkle: rec('playSmoothBaskSparkle'),
    playMissionEnd: rec('playMissionEnd'),
    isMuted: () => prefs.muted,
    setMuted: (m: boolean) => {
      prefs.muted = m;
    },
    getMusicVolume: () => prefs.musicVolume,
    setMusicVolume: (v: number) => {
      prefs.musicVolume = v;
    },
    getSfxVolume: () => prefs.sfxVolume,
    setSfxVolume: (v: number) => {
      prefs.sfxVolume = v;
    },
    getPrefs: () => ({ ...prefs }),
    getDebugInfo: () => ({ ctxState: 'running', bundledTracks: 0 }),
  };
}

interface FakeParam {
  value: number;
  setValueAtTime: ReturnType<typeof vi.fn>;
  linearRampToValueAtTime: ReturnType<typeof vi.fn>;
  exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  setTargetAtTime: ReturnType<typeof vi.fn>;
}

function makeParam(initial = 0): FakeParam {
  const p: FakeParam = {
    value: initial,
    setValueAtTime: vi.fn((v: number) => {
      p.value = v;
    }),
    linearRampToValueAtTime: vi.fn((v: number) => {
      p.value = v;
    }),
    exponentialRampToValueAtTime: vi.fn((v: number) => {
      p.value = v;
    }),
    setTargetAtTime: vi.fn((v: number) => {
      p.value = v;
    }),
  };
  return p;
}

class FakeAudioContext {
  state: AudioContextState = 'running';
  currentTime = 2.0;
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
    this.panners.push(p);
    return p;
  }
}

const EAST_RIGHT = { x: 1, y: 0, z: 0 };

describe('E3: the caption duck ends on frame time', () => {
  it('gives the music back while the sim clock stands still (Home)', () => {
    const ducked: boolean[] = [];
    const rec = Object.assign(makeRecordingSound(), { setVoiceDucked: (on: boolean) => ducked.push(on) });
    const ctrl = new CabAudioController(rec);
    ctrl.setLive(true);
    (ctrl as unknown as { emitCue(kind: string): void }).emitCue('germClose');
    expect(ducked).toEqual([true]);
    ctrl.pumpFrame(0.5);
    expect(ducked).toEqual([true]);
    for (let i = 0; i < 100; i++) ctrl.pumpFrame(0.02);
    expect(ducked).toEqual([true, false]);
  });
});

describe('G4.1 CabAudioController: real WorldSession scrub, events, and remount isolation', () => {
  it('distinguishes dirty vs clean scrub passes, silences on release/zip, sets mode+world, and detaches on remount', () => {
    const bus = new EventBus();
    const session = new WorldSession(bus);
    session.loadCartridge(plaqueCityCartridge, createDefaultSave(), 'ARCADE');
    session.setRunning(true);

    const rec = makeRecordingSound();
    const ctrl = new CabAudioController(rec);
    ctrl.attach(bus, session, 'ARCADE', plaqueCityCartridge.id);
    ctrl.setLive(true);

    expect(rec.calls.some((c) => c.fn === 'setAmbientMode' && c.args[0] === 'ARCADE')).toBe(true);
    expect(rec.calls.some((c) => c.fn === 'setWorldContext' && c.args[0] === plaqueCityCartridge.id)).toBe(true);

    const stepWith = (scrubHeld: boolean, moveX = 0.8) => {
      const cmd = {
        moveX,
        moveZ: 0,
        scrubHeld,
        aimWorldPos: null,
        fireFlossRequested: false,
        fireRinseRequested: false,
        fireDiscloseRequested: false,
      };
      ctrl.beginStep();
      session.step(1 / 60, cmd);
      const eligible = session.isRunning() && cmd.scrubHeld && session.probeZip === null;
      ctrl.afterStep({
        dt: 1 / 60,
        session,
        mode: 'ARCADE',
        brushEligible: eligible,
        listenerPos: session.probePos,
        headRight: EAST_RIGHT,
      });
    };

    // Dirty pass: drive while scrubbing over plaque.
    for (let i = 0; i < 45; i++) stepWith(true, 0.9);
    const dirtyScrubs = rec.scrubs.filter((s) => s.active && s.newlyCleaned > 0);
    expect(dirtyScrubs.length).toBeGreaterThanOrEqual(1);
    expect(ctrl.counters.scrubDirtySteps).toBeGreaterThanOrEqual(1);

    // Wipe the entire grid clean, then scrub across clean enamel: swish stays active, newlyCleaned === 0.
    rec.scrubs.length = 0;
    session.grid.density.fill(0);
    for (let i = 0; i < 20; i++) stepWith(true, 0.5);
    expect(rec.scrubs.length).toBe(20);
    expect(rec.scrubs.every((s) => s.active)).toBe(true);
    expect(rec.scrubs.every((s) => s.newlyCleaned === 0)).toBe(true);

    // Release trigger: updateScrub called with active === false.
    rec.scrubs.length = 0;
    stepWith(false, 0);
    expect(rec.scrubs).toHaveLength(1);
    expect(rec.scrubs[0].active).toBe(false);

    // Distinct cues for surge:ready vs rinse:surged and district:sealed.
    const surgeBefore = ctrl.counters.surgeReady;
    const rinseBefore = ctrl.counters.rinse;
    const sealBefore = ctrl.counters.districtSealed;
    const readyCallsBefore = rec.calls.filter((c) => c.fn === 'playSurgeReady').length;
    const rinseCallsBefore = rec.calls.filter((c) => c.fn === 'playIonRinseWave').length;
    const sealCallsBefore = rec.calls.filter((c) => c.fn === 'playDistrictSealed').length;
    bus.emit('surge:ready', {});
    bus.emit('rinse:surged', { origin: { x: 10, z: 10 }, cellsSealed: 12 });
    bus.emit('district:sealed', { districtIdx: 0, districtName: 'D1', worldCleanRatio: 0.35 });
    expect(ctrl.counters.surgeReady - surgeBefore).toBe(1);
    expect(ctrl.counters.rinse - rinseBefore).toBe(1);
    expect(ctrl.counters.districtSealed - sealBefore).toBe(1);
    expect(rec.calls.filter((c) => c.fn === 'playSurgeReady').length - readyCallsBefore).toBe(1);
    expect(rec.calls.filter((c) => c.fn === 'playIonRinseWave').length - rinseCallsBefore).toBe(1);
    expect(rec.calls.filter((c) => c.fn === 'playDistrictSealed').length - sealCallsBefore).toBe(1);

    // Remount on a new bus: emitting on the OLD bus must produce 0 calls.
    const bus2 = new EventBus();
    const session2 = new WorldSession(bus2);
    session2.loadCartridge(plaqueCityCartridge, createDefaultSave(), 'ARCADE');
    session2.setRunning(true);
    ctrl.attach(bus2, session2, 'ARCADE', plaqueCityCartridge.id);
    const beforeOldEmit = rec.calls.length;
    bus.emit('district:sealed', { districtIdx: 1, districtName: 'D2', worldCleanRatio: 0.7 });
    bus.emit('site:restored', { siteId: 's1', pos: { x: 10, z: 10 }, districtIdx: 0, surgeDelta: 10 });
    bus.emit('mutans:bumped', { pos: { x: 10, z: 10 } });
    expect(rec.calls.length).toBe(beforeOldEmit);
  });

  it('control: gated controller (setLive(false)) forwards zero cues and keeps scrub stopped', () => {
    const bus = new EventBus();
    const session = new WorldSession(bus);
    session.loadCartridge(plaqueCityCartridge, createDefaultSave(), 'ARCADE');
    session.setRunning(true);
    const rec = makeRecordingSound();
    const ctrl = new CabAudioController(rec);
    ctrl.attach(bus, session, 'ARCADE', plaqueCityCartridge.id);
    rec.calls.length = 0;

    bus.emit('district:sealed', { districtIdx: 0, districtName: 'D1', worldCleanRatio: 0.35 });
    bus.emit('floss:sliced', { from: { x: 0, z: 0 }, to: { x: 2, z: 0 }, targetsHit: 1, surgeDelta: 10, zipped: true, epsCellsCracked: 0 });
    ctrl.beginStep();
    session.step(1 / 60, { moveX: 1, moveZ: 0, scrubHeld: true, aimWorldPos: null, fireFlossRequested: false, fireRinseRequested: false, fireDiscloseRequested: false });
    ctrl.afterStep({ dt: 1 / 60, session, mode: 'ARCADE', brushEligible: true, listenerPos: session.probePos, headRight: EAST_RIGHT });

    expect(ctrl.counters.districtSealed).toBe(0);
    expect(ctrl.counters.floss).toBe(0);
    expect(ctrl.counters.scrubSteps).toBe(0);
    expect(rec.calls.filter((c) => c.fn.startsWith('play') || c.fn === 'updateScrub')).toHaveLength(0);
  });
});

describe('G4.1 GermApproachTracker: approach, head-yaw pan, retreat, stun, competing germs, cooldown, re-arm', () => {
  it('reverses stereo pan sign when head yaw reverses while cab and germ stay fixed (with absolute head-right sign checks)', () => {
    const listener = { x: 20, z: 16 };
    const germWest = { x: 17, z: 16 };

    // Absolute headRightInCartridge orientation checks:
    // 1. Identity rig + identity viewer (facing -Z) -> right is +X (1, 0, 0).
    const identity = new THREE.Matrix4().identity();
    const rightId = headRightInCartridge(identity.elements, identity.elements);
    expect(rightId.x).toBeCloseTo(1, 6);
    expect(rightId.y).toBeCloseTo(0, 6);
    expect(rightId.z).toBeCloseTo(0, 6);

    // 2. Identity rig + viewer rotated +90 deg CCW around Y (facing west -X) -> right is north (0, 0, -1).
    const viewerWest = new THREE.Matrix4().makeRotationY(Math.PI / 2);
    const rightWest = headRightInCartridge(identity.elements, viewerWest.elements);
    expect(rightWest.x).toBeCloseTo(0, 6);
    expect(rightWest.y).toBeCloseTo(0, 6);
    expect(rightWest.z).toBeCloseTo(-1, 6);

    // 3. Identity rig + viewer rotated 180 deg (facing south +Z) -> right is west (-1, 0, 0).
    const viewerSouth = new THREE.Matrix4().makeRotationY(Math.PI);
    const rightSouth = headRightInCartridge(identity.elements, viewerSouth.elements);
    expect(rightSouth.x).toBeCloseTo(-1, 6);
    expect(rightSouth.z).toBeCloseTo(0, 6);

    // Drive pan reversal from the real headRightInCartridge vectors:
    // Facing north (-Z, right = +X) -> west germ is left (-1); facing south (+Z, right = -X) -> west germ is right (+1).
    expect(headRelativePan(listener, germWest, rightId)).toBeCloseTo(-1, 6);
    expect(headRelativePan(listener, germWest, rightSouth)).toBeCloseTo(1, 6);

    // Rotated rig (90 deg CCW) with forward vs 180-deg reversed viewer pose.
    const rig = new THREE.Matrix4().makeRotationY(Math.PI / 2);
    const r1 = headRightInCartridge(rig.elements, identity.elements);
    const r2 = headRightInCartridge(rig.elements, viewerSouth.elements);
    expect(r1.z).toBeCloseTo(-1, 6);
    expect(r2.z).toBeCloseTo(1, 6);
  });

  it('covers approach, hysteresis retreat, stun re-arm, competing germs, and global cooldown', () => {
    const tracker = new GermApproachTracker({
      enterDist: 5.5,
      exitDist: 7.0,
      minClosingSpeed: 0.25,
      cooldownSec: 1.5,
    });
    const probe = { x: 20, z: 16 };

    // Frame 0: establish baseline distance (no phantom cue on first observation).
    expect(tracker.update(0.1, [{ id: 1, pos: { x: 15.0, z: 16 }, stunRemaining: 0 }], probe, probe, EAST_RIGHT)).toBeNull();

    // Frame 1: germ 1 closes from 5.0 -> 4.8 (closing speed 2.0 >= 0.25) -> triggers on left (-1).
    const c1 = tracker.update(0.1, [{ id: 1, pos: { x: 15.2, z: 16 }, stunRemaining: 0 }], probe, probe, EAST_RIGHT);
    expect(c1).not.toBeNull();
    expect(c1!.germId).toBe(1);
    expect(c1!.pan).toBeCloseTo(-1, 5);

    // Retreating to 6.0 (between enter 5.5 and exit 7.0) and closing again does NOT re-arm.
    tracker.update(1.6, [{ id: 1, pos: { x: 14.0, z: 16 }, stunRemaining: 0 }], probe, probe, EAST_RIGHT);
    expect(tracker.update(0.1, [{ id: 1, pos: { x: 14.8, z: 16 }, stunRemaining: 0 }], probe, probe, EAST_RIGHT)).toBeNull();

    // Retreat past exitDist (7.2 >= 7.0), then close back inside enterDist (5.0 <= 5.5) -> re-armed!
    expect(tracker.update(0.1, [{ id: 1, pos: { x: 12.8, z: 16 }, stunRemaining: 0 }], probe, probe, EAST_RIGHT)).toBeNull();
    const c2 = tracker.update(0.1, [{ id: 1, pos: { x: 15.0, z: 16 }, stunRemaining: 0 }], probe, probe, EAST_RIGHT);
    expect(c2?.germId).toBe(1);

    // Stunned germ never triggers, and recovers re-armed after cooldown.
    tracker.update(0.1, [{ id: 1, pos: { x: 16.0, z: 16 }, stunRemaining: 1.0 }], probe, probe, EAST_RIGHT);
    expect(tracker.update(0.1, [{ id: 1, pos: { x: 16.5, z: 16 }, stunRemaining: 0.9 }], probe, probe, EAST_RIGHT)).toBeNull();
    // Recovers after cooldown: first unstunned frame baselines, next closing frame fires!
    tracker.update(1.6, [{ id: 1, pos: { x: 16.0, z: 16 }, stunRemaining: 0 }], probe, probe, EAST_RIGHT);
    const c3 = tracker.update(0.1, [{ id: 1, pos: { x: 16.3, z: 16 }, stunRemaining: 0 }], probe, probe, EAST_RIGHT);
    expect(c3?.germId).toBe(1);

    // Competing germs: reset, both close simultaneously -> picks nearer germ (id 2 at dist 3.0 vs id 3 at dist 4.5).
    // Global cooldown suppresses id 3 until cooldown expires, then id 3 fires if still closing.
    tracker.reset();
    tracker.update(
      0.1,
      [
        { id: 3, pos: { x: 25.0, z: 16 }, stunRemaining: 0 },
        { id: 2, pos: { x: 16.5, z: 16 }, stunRemaining: 0 },
      ],
      probe,
      probe,
      EAST_RIGHT,
    );
    const comp1 = tracker.update(
      0.1,
      [
        { id: 3, pos: { x: 24.5, z: 16 }, stunRemaining: 0 },
        { id: 2, pos: { x: 17.0, z: 16 }, stunRemaining: 0 },
      ],
      probe,
      probe,
      EAST_RIGHT,
    );
    expect(comp1?.germId).toBe(2);
    expect(comp1?.pan).toBeCloseTo(-1, 5);

    // During cooldown, id 3 closing does NOT fire.
    const duringCd = tracker.update(
      0.5,
      [
        { id: 3, pos: { x: 24.0, z: 16 }, stunRemaining: 0 },
        { id: 2, pos: { x: 17.2, z: 16 }, stunRemaining: 0 },
      ],
      probe,
      probe,
      EAST_RIGHT,
    );
    expect(duringCd).toBeNull();

    // After cooldown expires, id 3 still closing fires on the right (+1)!
    const afterCd = tracker.update(
      1.1,
      [
        { id: 3, pos: { x: 23.0, z: 16 }, stunRemaining: 0 },
        { id: 2, pos: { x: 17.2, z: 16 }, stunRemaining: 0 },
      ],
      probe,
      probe,
      EAST_RIGHT,
    );
    expect(afterCd?.germId).toBe(3);
    expect(afterCd?.pan).toBeCloseTo(1, 5);
    expect(DEFAULT_GERM_APPROACH.exitDist).toBeGreaterThan(DEFAULT_GERM_APPROACH.enterDist);
  });
});

describe('G4.1 Real SoundEngine integration: live-run gate, hidden-doc XR, real StereoPannerNode, and storage reload isolation', () => {
  const origWindow = globalThis.window;
  const origDocument = globalThis.document;
  const origLocalStorage = globalThis.localStorage;

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'document', { value: origDocument, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'localStorage', { value: origLocalStorage, configurable: true, writable: true });
  });

  function installFakeAudio(docHidden = false) {
    const store = memoryStorage();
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
    const win = { AudioContext: Ctor, addEventListener: vi.fn() };
    Object.defineProperty(globalThis, 'window', { value: win, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'document', { value: doc, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'localStorage', { value: store, configurable: true, writable: true });
    return { store, contexts, doc };
  }

  it('persists mute + both volumes under Quest prefix across reload while leaving pre-existing web prefs untouched', () => {
    const { store } = installFakeAudio(false);
    // Pre-existing web preferences under the unprefixed key.
    saveAudioPrefs({ muted: false, musicVolume: 0.77, sfxVolume: 0.52 }, store);

    const engine1 = createQuestSoundEngine(store);
    expect(engine1.getPrefs()).toEqual({
      muted: false,
      musicVolume: QUEST_AUDIO_DEFAULTS.musicVolume,
      sfxVolume: QUEST_AUDIO_DEFAULTS.sfxVolume,
    });
    expect(engine1.getDebugInfo().bundledTracks).toBe(0);

    // Mutate mute + both volumes on Quest.
    engine1.setMusicVolume(0.22);
    engine1.setSfxVolume(0.41);
    engine1.setMuted(true);

    // Simulate reload: construct a brand-new Quest SoundEngine over the same backing store.
    const engine2 = createQuestSoundEngine(store);
    expect(engine2.getPrefs()).toEqual({ muted: true, musicVolume: 0.22, sfxVolume: 0.41 });

    // Pre-existing web preferences must remain untouched byte-for-byte.
    expect(loadAudioPrefs(store)).toEqual({ muted: false, musicVolume: 0.77, sfxVolume: 0.52 });
    expect(store.keys().filter((k) => k.endsWith(AUDIO_PREFS_KEY)).sort()).toEqual([
      AUDIO_PREFS_KEY,
      `mouthlife_quest_${AUDIO_PREFS_KEY}`,
    ]);
  });

  it('enforces one live-run gate through unlock, refused entry, visible XR with hidden doc, blur, exit, and real StereoPannerNode pan swap', () => {
    const { store, contexts, doc } = installFakeAudio(true); // document reports hidden!
    const engine = createQuestSoundEngine(store);
    engine.bindGlobalUnlockListeners();
    const ctrl = new CabAudioController(engine);
    const life = new SessionLife();
    const syncLive = () => ctrl.setLive(life.isPresenting && !life.isPaused);

    const bus = new EventBus();
    const session = new WorldSession(bus);
    session.loadCartridge(plaqueCityCartridge, createDefaultSave(), 'ARCADE');
    session.setRunning(true);
    ctrl.attach(bus, session, 'ARCADE', plaqueCityCartridge.id);

    // Before Enter VR click: AudioContext is uninitialized.
    expect(engine.getDebugInfo().ctxState).toBe('uninitialized');
    expect(contexts).toHaveLength(0);

    // Enter VR click unlocks synchronously before first await, but stays gated silent.
    ctrl.unlockOnGesture();
    life.onStartRequest();
    syncLive();
    expect(contexts).toHaveLength(1);
    expect(engine.getDebugInfo().hidden).toBe(true);
    expect(engine.getDebugInfo().sequencerRunning).toBe(false);

    // Refused requestSession: suspends context once, then repeated idle setLive(false) is strictly idempotent.
    life.onStartFailed();
    syncLive();
    const suspendsAfterRefusal = contexts[0].suspend.mock.calls.length;
    expect(suspendsAfterRefusal).toBe(1);
    expect(engine.getDebugInfo().hidden).toBe(true);
    syncLive();
    syncLive();
    expect(contexts[0].suspend.mock.calls.length).toBe(suspendsAfterRefusal);

    // Successful entry + visible posed frame while document.visibilityState === 'hidden':
    ctrl.unlockOnGesture();
    life.onStartRequest();
    syncLive();
    life.onSessionCreated('visible');
    life.onSessionReady();
    syncLive();
    expect(ctrl.isLive).toBe(false); // still awaiting pose!
    life.onPresentingFrame(true);
    syncLive();
    expect(ctrl.isLive).toBe(true);
    doc.fire('visibilitychange'); // document still 'hidden' — XR stays live!
    expect(engine.getDebugInfo().hidden).toBe(false);

    // Real StereoPannerNode check: two identical germ approaches with cab fixed & head yaw reversed!
    const ctx = contexts[0];
    const probe = { x: session.probePos.x, z: session.probePos.z };
    const placeGerm = (x: number) => {
      session.mutans.length = 0;
      session.mutans.push({
        id: 42,
        pos: { x, z: probe.z },
        vel: { x: 0, z: 0 },
        hopPhase: 0,
        hp: 2,
        stunRemaining: 0,
        acidDropCooldown: 5,
        parentSucroseId: 's',
      });
    };
    // Head facing north -> real headRightInCartridge(identity, identity) = +X -> west germ gives negative pan.
    const rigMat = new THREE.Matrix4().identity();
    const headNorth = headRightInCartridge(rigMat.elements, new THREE.Matrix4().identity().elements);
    placeGerm(probe.x - 4.2);
    ctrl.afterStep({ dt: 0.1, session, mode: 'ARCADE', brushEligible: false, listenerPos: probe, headRight: headNorth });
    placeGerm(probe.x - 3.6);
    const pannersBefore1 = ctx.panners.length;
    ctrl.afterStep({ dt: 0.1, session, mode: 'ARCADE', brushEligible: false, listenerPos: probe, headRight: headNorth });
    expect(ctx.panners.length).toBe(pannersBefore1 + 1);
    const panNorth = ctx.panners[ctx.panners.length - 1].pan.value;
    expect(panNorth).toBeLessThan(-0.9);

    // Pause (blur) resets germ history and suspends without replaying cues emitted while blurred.
    life.onVisibilityChange('visible-blurred');
    syncLive();
    expect(ctrl.isLive).toBe(false);
    const oscBeforeBlur = ctx.oscillators.length;
    bus.emit('district:sealed', { districtIdx: 0, districtName: 'D1', worldCleanRatio: 0.4 });
    expect(ctx.oscillators.length).toBe(oscBeforeBlur);

    // Return to visible -> no queued cue replays!
    life.onVisibilityChange('visible');
    syncLive();
    expect(ctrl.isLive).toBe(false);
    life.onPresentingFrame(true);
    syncLive();
    expect(ctrl.isLive).toBe(true);
    expect(ctx.oscillators.length).toBe(oscBeforeBlur);

    // Same west germ approach with head yaw reversed 180° (right = -X) -> positive pan on real StereoPannerNode!
    placeGerm(probe.x - 4.2);
    ctrl.afterStep({ dt: 0.1, session, mode: 'ARCADE', brushEligible: false, listenerPos: probe, headRight: { x: -1, y: 0, z: 0 } });
    placeGerm(probe.x - 3.6);
    const pannersBefore2 = ctx.panners.length;
    ctrl.afterStep({ dt: 0.1, session, mode: 'ARCADE', brushEligible: false, listenerPos: probe, headRight: { x: -1, y: 0, z: 0 } });
    expect(ctx.panners.length).toBe(pannersBefore2 + 1);
    const panSouth = ctx.panners[ctx.panners.length - 1].pan.value;
    expect(panSouth).toBeGreaterThan(0.9);
    expect(Math.sign(panNorth)).toBe(-Math.sign(panSouth));

    // Session end parks audio cleanly.
    life.onSessionEnd();
    syncLive();
    expect(ctrl.isLive).toBe(false);
    expect(engine.getDebugInfo().hidden).toBe(true);
  });

  it('thumbstick clicks never accidentally mute; holding centered left stick click opens in-VR Settings', () => {
    const pad = (down: number[] = [], stick: [number, number] = [0, 0]): PadLike => ({
      axes: [0, 0, stick[0], stick[1]],
      buttons: Array.from({ length: 7 }, (_v, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })),
    });
    const input = new QuestInput();
    const base = { left: pad(), right: pad(), keys: null, head: { x: 32, y: 20, z: 60 }, boardCentre: { x: 32, y: 0, z: 16 }, aim: null, dt: 0.1 };
    input.sampleFrame(base);
    expect(input.takeViewActions()).toMatchObject({ menu: false });

    // Clicking either thumbstick (even while pushing sideways to turn) opens nothing
    // (smoke.mjs also checks, in VR, that it never mutes).
    input.sampleFrame({ ...base, right: pad([XR_BUTTON.thumbstick], [0.9, 0]) });
    expect(input.takeViewActions()).toMatchObject({ map: false, menu: false });
    input.sampleFrame({ ...base, left: pad([XR_BUTTON.thumbstick], [0.5, -0.5]) });
    expect(input.takeViewActions()).toMatchObject({ menu: false });

    // Holding left thumbstick click while centered for >= 0.65 s opens Settings once without firing sim actions.
    let menuOpened = 0;
    for (let i = 0; i < 10; i++) {
      input.sampleFrame({ ...base, left: pad([XR_BUTTON.thumbstick], [0, 0]) });
      const acts = input.takeViewActions();
      if (acts.menu) menuOpened++;
    }
    expect(menuOpened).toBe(1);
    expect(input.command()).toMatchObject({
      scrubHeld: false,
      fireFlossRequested: false,
      fireRinseRequested: false,
      fireDiscloseRequested: false,
    });
  });

  it('Sprint 06: main.ts guards cityWon cue and victory haptics behind run.report.won', () => {
    const mainSrc = readFileSync(join(process.cwd(), 'src/quest/main.ts'), 'utf8');
    expect(mainSrc).toContain('session.overdriveActive, onReportReady);');
    const idx = mainSrc.indexOf('function onReportReady(): void {');
    expect(idx).toBeGreaterThan(0);
    const block = mainSrc.slice(idx, mainSrc.indexOf("\n  city.bus.on(", idx));
    expect(block).toMatch(/if \(run\.report\.saveFailed\) \{\s*saveWriteFailed = true;\s*refreshSaveNotice\(\);/);
    expect(block).toContain('if (run.report.won)');
    expect(block.indexOf('if (run.report.won)')).toBeLessThan(block.indexOf("cabAudio.playMomentCue('cityWon')"));
    expect(block.indexOf('if (run.report.won)')).toBeLessThan(block.indexOf('haptics.pulseVictory('));
  });
});
