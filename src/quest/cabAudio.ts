// G4.1: The cab has a voice (Fable idea 1 + Astra idea 3).
// Thin Quest-side wrapper around the shared SoundEngine:
// - Uses Quest's prefixed storage (`mouthlife_quest_…`) with Quest starting defaults (master 0.6,
//   music 0.35, SFX 0.64) and synth music only (zero bundled recordings).
// - Enforces ONE live-run gate (`life.isPresenting && !life.isPaused`): pauses/suspends cleanly on
//   blur, hidden, exit, and refused re-entry; stops scrub, drops queued cues, and resets germ
//   approach history on every transition so nothing replays on return.
// - Collects `actuator:scrub` synchronously per sim step and feeds `updateScrub` on every active
//   scrub step (clean passes included, gated on real brush eligibility).
// - Routes approaching unstunned germs through `playGermApproach(pan)` panned against the viewer's
//   head right axis in cartridge space.

import type { EventBus } from '../engine/EventBus';
import type { AppMode } from '../engine/types';
import { SoundEngine, type ScrubState } from '../engine/audio/SoundEngine';
import {
  AUDIO_DEFAULTS_VERSION,
  AUDIO_PREFS_KEY,
  DEFAULT_AUDIO_PREFS,
  synergyRankIndex,
  type AudioPrefs,
} from '../engine/audio/musicTheory';
import type { StorageLike } from '../engine/persistence/SaveSystem';
import type { WorldSession } from '../engine/sim/WorldSession';
import { GermApproachTracker, type GermApproachConfig } from './germApproach';
import type { CaptionKind } from './panel/captions';
import type { PlacedSoundPool } from './placedSound';
import type { Vec3 } from './rig';
import { memoryStorage, pageStorage, prefixedStorage } from './save';
import type { MomentKind } from './stage/bursts';
import { isBrowserOnline, readStreamMusic, type StreamMusicConfig } from './streamMusic';
import { TUNING } from './tuning';

/** Starting Quest levels (g4-brief.md §8): master 0.6, music 0.35, SFX 0.64 (engine default, already below the 0.7 cap). */
export const QUEST_AUDIO_DEFAULTS = {
  masterGain: 0.6,
  musicVolume: 0.35,
  sfxVolume: Math.min(0.7, DEFAULT_AUDIO_PREFS.sfxVolume),
} as const;

/** Narrow interface over SoundEngine so vitest can pass a recorder or a real SoundEngine. */
export interface CabSound {
  unlockOnGesture(): void;
  setAppBackgrounded(backgrounded: boolean): void;
  setPaused(paused: boolean): void;
  setVoiceDucked?(ducked: boolean): void;
  setMusicWarmth?(level: number): void;
  playMomentCue?(kind: MomentKind): void;
  setAmbientMode(mode: AppMode): void;
  setWorldContext(worldId: string): void;
  setAcidTension(on: boolean): void;
  setUrgency(on: boolean): void;
  updateScrub(state: ScrubState): void;
  stopScrub(): void;
  playSiteRestored(): void;
  playDistrictSealed(): void;
  playFlossSnap(targetsHit: number, zipped: boolean, ribbon?: boolean): void;
  playIonRinseWave(buffered?: boolean): void;
  playSurgeReady(): void;
  playDisclosePulse(): void;
  playMutansBoing(): void;
  playMutansPop(): void;
  playGermApproach(pan: number): void;
  playSalivaSpring(): void;
  playCrystalShatter(): void;
  playAcidSip(): void;
  playAcidWarn(): void;
  playGumTender(): void;
  playEpsDeflect(): void;
  playEpsCrack(): void;
  playFluorapatiteInfuse(): void;
  playErosionWash(): void;
  playSynergyRankUp(rankIdx: number): void;
  playSmoothBaskSparkle(): void;
  playGlassHarpNote?(step: number): void;
  playMissionEnd(won: boolean): void;
  isMuted(): boolean;
  setMuted(muted: boolean): void;
  getMusicVolume(): number;
  setMusicVolume(v: number): void;
  getSfxVolume(): number;
  setSfxVolume(v: number): void;
  getPrefs(): AudioPrefs;
  getDebugInfo(): Record<string, unknown>;
  pumpSequencer?(): void;
  resumeIfNeeded?(): void;
  getAudioContext?(): AudioContext | null;
  getSfxBus?(): AudioNode | null;
  playAt?(dest: AudioNode, play: () => void, reverbScale?: number, delayScale?: number): void;
}

/**
 * Quest-prefixed storage for audio preferences: never reads or writes web keys, and supplies
 * Quest's starting defaults (music 0.35, SFX 0.64) until the player saves a preference.
 */
export function questAudioStorage(base: StorageLike | null = pageStorage()): StorageLike {
  const prefixed = prefixedStorage(base ?? memoryStorage());
  return {
    getItem: (key) => {
      const raw = prefixed.getItem(key);
      if (raw !== null || key !== AUDIO_PREFS_KEY) return raw;
      return JSON.stringify({
        muted: false,
        musicVolume: QUEST_AUDIO_DEFAULTS.musicVolume,
        sfxVolume: QUEST_AUDIO_DEFAULTS.sfxVolume,
        defaultsVersion: AUDIO_DEFAULTS_VERSION,
      });
    },
    setItem: (key, value) => prefixed.setItem(key, value),
    removeItem: (key) => prefixed.removeItem?.(key),
  };
}

/**
 * Builds the Quest page's single SoundEngine: Quest-prefixed storage, XR-pumped sequencer, and
 * optional online recording streaming when built for the website (`QUEST_STREAM_MUSIC`).
 * Every other VR build stays synth-only (`disableRecordings: true`).
 */
export function createQuestSoundEngine(
  baseStorage: StorageLike | null = pageStorage(),
  recordings: StreamMusicConfig | null = readStreamMusic(import.meta.env.QUEST_STREAM_MUSIC),
  isOnline: () => boolean = isBrowserOnline,
): SoundEngine {
  const hasRecordings = recordings !== null && recordings.files.length > 0;
  const engine = new SoundEngine(questAudioStorage(baseStorage), {
    disableRecordings: !hasRecordings,
    ...(hasRecordings
      ? {
          recordings: {
            baseUrl: recordings.baseUrl,
            files: recordings.files,
            isOnline,
          },
        }
      : {}),
    ignoreDocumentHidden: true,
    masterGain: QUEST_AUDIO_DEFAULTS.masterGain,
    latencyHint: 'playback',
    reverbDurationSec: 0.8,
    sequencerLookaheadSec: 0.3,
    externalSequencerPump: true,
    boldSealChime: true,
  });
  // Keep audio gated silent until a live XR run begins.
  engine.setAppBackgrounded(true);
  return engine;
}

export interface CabAudioCounters {
  scrubSteps: number;
  scrubDirtySteps: number;
  scrubCleanSteps: number;
  siteRestored: number;
  districtSealed: number;
  floss: number;
  rinse: number;
  surgeReady: number;
  disclose: number;
  mutansBumped: number;
  mutansPopped: number;
  germApproach: number;
  spring: number;
  crystal: number;
  acidSip: number;
  acidWarn: number;
  gumTender: number;
  epsDeflect: number;
  epsCrack: number;
  fluorapatite: number;
  erosion: number;
  synergyRank: number;
  beacon: number;
  missionEnd: number;
  lastGermPan: number | null;
}

function emptyCounters(): CabAudioCounters {
  return {
    scrubSteps: 0,
    scrubDirtySteps: 0,
    scrubCleanSteps: 0,
    siteRestored: 0,
    districtSealed: 0,
    floss: 0,
    rinse: 0,
    surgeReady: 0,
    disclose: 0,
    mutansBumped: 0,
    mutansPopped: 0,
    germApproach: 0,
    spring: 0,
    crystal: 0,
    acidSip: 0,
    acidWarn: 0,
    gumTender: 0,
    epsDeflect: 0,
    epsCrack: 0,
    fluorapatite: 0,
    erosion: 0,
    synergyRank: 0,
    beacon: 0,
    missionEnd: 0,
    lastGermPan: null,
  };
}

export interface CabAudioStepInput {
  dt: number;
  session: WorldSession;
  mode: AppMode;
  /** True when the brush was genuinely eligible to scrub on this step (held, running, not zipping). */
  brushEligible: boolean;
  /** Listener XZ position in cartridge space (head when available, else probe). */
  listenerPos: { readonly x: number; readonly z: number };
  /** Viewer's right axis in cartridge space (for head-relative germ pan). */
  headRight: Vec3;
  /** Optional plaque-removal bite in [0, 1] from ScrubFeel (E4 brush pitch depth). */
  bite?: number;
  /** Optional hand-brushing speed (units/sec, F1) combined with probeSpeed for brush sound. */
  brushSpeed?: number;
}

/**
 * Wires one mounted city's EventBus and fixed-step sim loop to a CabSound, guarded by one
 * live-run gate (`setLive`) and a head-relative germ approach tracker.
 */
export class CabAudioController {
  readonly sound: CabSound;
  readonly germTracker: GermApproachTracker;
  private live = false;
  private needsPark = false;
  private unsubs: Array<() => void> = [];
  private stepNewlyCleaned = 0;
  private lastSynergyRank = -1;
  private session: WorldSession | null = null;
  private placement: PlacedSoundPool | null = null;
  private mapPos:
    | ((p: { readonly x: number; readonly z: number }, out: { x: number; y: number; z: number }) => void)
    | null = null;
  private captionDuckRemaining = 0;
  private captionDuckActive = false;
  private patchNoteStep = 0;
  private readonly placedPosScratch = { x: 0, y: 0, z: 0 };
  private readonly districtCenterScratch = { x: 0, z: 0 };
  private readonly scrubScratch: ScrubState = {
    active: false,
    probeSpeed: 0,
    newlyCleaned: 0,
    cleanRatio: 0,
    brush: undefined,
    bite: undefined,
  };
  readonly counters: CabAudioCounters = emptyCounters();
  /** Optional caption callback fired beside the six meaningful sound cues while live (C6). */
  onCue?: (kind: CaptionKind, pan?: number) => void;
  /** Optional silence callback fired when live playback stops or detaches (C6). */
  onSilence?: () => void;

  constructor(sound: CabSound, germConfig?: Partial<GermApproachConfig>) {
    this.sound = sound;
    this.germTracker = new GermApproachTracker(germConfig);
    this.sound.setAppBackgrounded(true);
  }

  get isLive(): boolean {
    return this.live;
  }

  /**
   * Synchronously unlocks Web Audio inside the trusted Enter VR / Passthrough click before the first
   * `await`. Playback stays gated (`appBackgrounded = true`) until `setLive(true)` opens the gate;
   * marks `needsPark` so a refused entry immediately re-parks the unlocked context.
   */
  unlockOnGesture(): void {
    this.needsPark = true;
    this.sound.unlockOnGesture();
  }

  /** Attaches or clears the E2 3D placed-sound pool (null reverts to standard stereo SFX). */
  setPlacement(
    pool: PlacedSoundPool | null,
    mapPos?: (p: { readonly x: number; readonly z: number }, out: { x: number; y: number; z: number }) => void,
  ): void {
    this.placement = pool;
    this.mapPos = mapPos ?? null;
  }

  private playPlaced(
    pos: { readonly x: number; readonly z: number } | null | undefined,
    loudness01: number,
    durationSec: number,
    play: () => void,
  ): void {
    if (!this.placement || !pos) {
      play();
      return;
    }
    const out = this.placedPosScratch;
    if (this.mapPos) {
      this.mapPos(pos, out);
    } else {
      out.x = pos.x;
      out.y = 0;
      out.z = pos.z;
    }
    this.placement.place(out, loudness01, play, durationSec);
  }

  private emitCue(kind: CaptionKind, pan?: number): void {
    this.onCue?.(kind, pan);
    const duckSec = TUNING.captionDuckSec.value;
    if (duckSec > 0) {
      if (duckSec > this.captionDuckRemaining) this.captionDuckRemaining = duckSec;
      if (!this.captionDuckActive) {
        this.captionDuckActive = true;
        this.sound.setVoiceDucked?.(true);
      }
    }
  }

  private clearCaptionDuck(): void {
    this.captionDuckRemaining = 0;
    if (this.captionDuckActive) {
      this.captionDuckActive = false;
      this.sound.setVoiceDucked?.(false);
    }
  }

  /**
   * Single live-run gate (`life.isPresenting && !life.isPaused`), idempotent on steady-state calls.
   * Every active transition (or post-unlock park on refused entry) stops scrub, discards pending
   * step cues, and resets germ approach history so nothing queued ever replays on return.
   */
  setLive(live: boolean): void {
    const changed = live !== this.live;
    this.live = live;
    if (!live) {
      if (!changed && !this.needsPark) return;
      this.needsPark = false;
      this.stepNewlyCleaned = 0;
      this.germTracker.reset();
      this.placement?.releaseAll();
      this.clearCaptionDuck();
      this.sound.stopScrub();
      this.sound.setPaused(true);
      this.sound.setAppBackgrounded(true);
      this.onSilence?.();
      return;
    }
    if (changed) {
      this.needsPark = true;
      this.stepNewlyCleaned = 0;
      this.germTracker.reset();
      this.sound.setPaused(false);
      this.sound.setAppBackgrounded(false);
    }
  }

  /**
   * Pumps the sequencer from the unthrottled XR render loop while live (eliminates background setInterval throttling).
   * The caption duck counts down here, on frame time: Home stops the sim's clock but not the music.
   */
  pumpFrame(dtSec = 0): void {
    if (!this.live) return;
    if (this.captionDuckActive && Number.isFinite(dtSec) && dtSec > 0) {
      this.captionDuckRemaining -= dtSec;
      if (this.captionDuckRemaining <= 0) this.clearCaptionDuck();
    }
    this.sound.pumpSequencer?.();
  }

  /** Recovers a transiently suspended AudioContext on user gesture / XR visibility return while live. */
  resumeIfNeeded(): void {
    if (!this.live) return;
    this.sound.resumeIfNeeded?.();
  }

  /** Detaches all event subscriptions from the previous city bus. */
  detach(): void {
    for (const off of this.unsubs) off();
    this.unsubs = [];
    this.session = null;
    this.stepNewlyCleaned = 0;
    this.lastSynergyRank = -1;
    this.germTracker.reset();
    this.placement?.releaseAll();
    this.clearCaptionDuck();
    this.sound.stopScrub();
    this.onSilence?.();
  }

  /**
   * Subscribes to a newly mounted city's bus, configures ambient mode + world context on the sound
   * engine, and detaches any prior city's listeners cleanly.
   */
  attach(bus: EventBus, session: WorldSession, mode: AppMode, worldId: string): void {
    this.detach();
    this.session = session;
    // Set world context before ambient mode so preloadOpeningMusic() picks this city's recording.
    this.sound.setWorldContext(worldId);
    this.sound.setAmbientMode(mode);
    this.lastSynergyRank = synergyRankIndex(session.scoring.getSynergyMultiplier());

    this.unsubs.push(
      bus.on('actuator:scrub', ({ newlyCleaned, acidWarn }) => {
        this.stepNewlyCleaned += newlyCleaned;
        if (acidWarn && this.live) {
          this.counters.acidWarn++;
          this.sound.playAcidWarn();
          this.emitCue('acidRising');
        }
      }),
      bus.on('site:restored', ({ pos }) => {
        if (!this.live) return;
        this.counters.siteRestored++;
        this.playPlaced(pos, 0.85, 0.9, () => this.sound.playSiteRestored());
        this.emitCue('helperAwake');
      }),
      bus.on('district:sealed', ({ districtIdx }) => {
        if (!this.live) return;
        this.counters.districtSealed++;
        const district = this.session?.cartridge.districts[districtIdx];
        let pos: { readonly x: number; readonly z: number } | null = null;
        if (district) {
          this.districtCenterScratch.x = (district.bounds.minX + district.bounds.maxX) * 0.5;
          this.districtCenterScratch.z = (district.bounds.minZ + district.bounds.maxZ) * 0.5;
          pos = this.districtCenterScratch;
        }
        this.playPlaced(pos, 1.0, 1.5, () => this.sound.playDistrictSealed());
        this.emitCue('zoneSealed');
      }),
      bus.on('floss:sliced', ({ to, targetsHit, zipped, epsCellsCracked }) => {
        if (!this.live) return;
        this.counters.floss++;
        // The snap comes from the far mouth. The placement bus falls back to centred audio in mono.
        const snap = () => this.sound.playFlossSnap(targetsHit + (epsCellsCracked > 0 ? 1 : 0), zipped, session.hasPtfeFlossUpgrade);
        if (zipped && session.hydraII) this.playPlaced(to, 0.85, 0.45, snap);
        else snap();
      }),
      bus.on('rinse:surged', () => {
        if (!this.live) return;
        this.counters.rinse++;
        this.sound.playIonRinseWave(session.hasBicarbRinseUpgrade);
      }),
      bus.on('surge:ready', () => {
        if (!this.live) return;
        this.counters.surgeReady++;
        this.sound.playSurgeReady();
        this.emitCue('surgeReady');
      }),
      bus.on('disclose:pulsed', () => {
        if (!this.live) return;
        this.counters.disclose++;
        this.sound.playDisclosePulse();
      }),
      bus.on('mutans:bumped', ({ pos }) => {
        if (!this.live) return;
        this.counters.mutansBumped++;
        this.playPlaced(pos, 0.65, 0.5, () => this.sound.playMutansBoing());
      }),
      bus.on('mutans:popped', ({ pos }) => {
        if (!this.live) return;
        this.counters.mutansPopped++;
        this.playPlaced(pos, 0.75, 0.35, () => this.sound.playMutansPop());
      }),
      bus.on('spring:triggered', ({ pos }) => {
        if (!this.live) return;
        this.counters.spring++;
        this.playPlaced(pos, 0.8, 0.8, () => this.sound.playSalivaSpring());
      }),
      bus.on('sucrose:shattered', ({ pos }) => {
        if (!this.live) return;
        this.counters.crystal++;
        this.playPlaced(pos, 0.6, 0.5, () => this.sound.playCrystalShatter());
      }),
      bus.on('stephan:sip', () => {
        if (!this.live) return;
        this.counters.acidSip++;
        this.sound.playAcidSip();
      }),
      bus.on('gum:tender', () => {
        if (!this.live) return;
        this.counters.gumTender++;
        this.sound.playGumTender();
        this.emitCue('gumSore');
      }),
      bus.on('eps:deflected', () => {
        if (!this.live) return;
        this.counters.epsDeflect++;
        this.sound.playEpsDeflect();
      }),
      bus.on('eps:cracked', () => {
        if (!this.live) return;
        this.counters.epsCrack++;
        this.sound.playEpsCrack();
      }),
      bus.on('fluorapatite:infused', () => {
        if (!this.live) return;
        this.counters.fluorapatite++;
        this.sound.playFluorapatiteInfuse();
      }),
      bus.on('erosion:wash', () => {
        if (!this.live) return;
        this.counters.erosion++;
        this.sound.playErosionWash();
      }),
      bus.on('beacon:collected', () => {
        if (!this.live) return;
        this.counters.beacon++;
        this.sound.playSmoothBaskSparkle();
      }),
      bus.on('mission:complete', ({ won }) => {
        this.sound.stopScrub();
        if (!this.live) return;
        this.counters.missionEnd++;
        this.sound.playMissionEnd(won);
      }),
    );
  }

  /** Call immediately BEFORE `session.step(dt, cmd)` so this step collects its own scrub count. */
  beginStep(): void {
    this.stepNewlyCleaned = 0;
  }

  /**
   * Call immediately AFTER `session.step(dt, cmd)`.
   * Feeds `updateScrub` on every active eligible scrub step (clean passes included), updates
   * synergy/urgency/acid tension, and checks for head-relative approaching germs.
   * Returns `newlyCleaned` for this step so G4.2 (`ScrubFeel`) can share the exact same read.
   */
  afterStep(s: CabAudioStepInput): number {
    const newlyCleaned = s.brushEligible ? this.stepNewlyCleaned : 0;
    if (!this.live) {
      this.sound.stopScrub();
      return newlyCleaned;
    }

    const active = s.brushEligible;
    const scrub = this.scrubScratch;
    scrub.active = active;
    scrub.probeSpeed = Math.max(s.session.probeSpeed, s.brushSpeed ?? 0);
    scrub.newlyCleaned = newlyCleaned;
    scrub.cleanRatio = s.session.grid.getWorldCleanRatio();
    scrub.brush = s.session.hasHydroSonicUpgrade ? 'hydro-sonic' : s.session.hasBassUpgrade ? 'bass' : undefined;
    scrub.bite = s.bite !== undefined ? s.bite * TUNING.brushBiteDepth.value : undefined;
    this.sound.updateScrub(scrub);
    if (active) {
      this.counters.scrubSteps++;
      if (newlyCleaned > 0) this.counters.scrubDirtySteps++;
      else this.counters.scrubCleanSteps++;
    }

    const rank = synergyRankIndex(s.session.scoring.getSynergyMultiplier());
    if (rank > this.lastSynergyRank && rank >= 0) {
      this.counters.synergyRank++;
      this.sound.playSynergyRankUp(rank);
    }
    this.lastSynergyRank = rank;

    this.sound.setUrgency(s.mode === 'PULP_RESCUE' && s.session.getRemainingRescueSec() <= 20);
    this.sound.setAcidTension(
      s.mode === 'ARCADE' && s.session.hasStephanClock() && s.session.chemistry.getStephanTimerSec() > 0,
    );

    const approach = this.germTracker.update(s.dt, s.session.mutans, s.session.probePos, s.listenerPos, s.headRight);
    if (approach) {
      this.counters.germApproach++;
      this.counters.lastGermPan = approach.pan;
      this.playPlaced(approach.pos, 0.7, 0.7, () => this.sound.playGermApproach(approach.pan));
      this.emitCue('germClose', approach.pan);
    }
    return newlyCleaned;
  }

  /** G5: Plays one distinct subtle cue for each signature moment only while live. */
  playMomentCue(kind: MomentKind): void {
    if (!this.live) return;
    if (this.sound.playMomentCue) {
      this.sound.playMomentCue(kind);
      return;
    }
    const note = kind === 'cityWon' ? 7 : kind === 'zoneSeal' ? 5 : kind === 'dyeScan' ? 3 : 2;
    this.sound.playGlassHarpNote?.(note);
  }

  /** I3: Opens/closes the music filter gently with Flow warmth (0 when not live). */
  setFlowWarmth(level: number): void {
    const v = this.live ? Math.max(0, Math.min(1, Number.isFinite(level) ? level : 0)) : 0;
    this.sound.setMusicWarmth?.(v);
  }

  /** F5: Plays one distinct rising glass-harp chime when a dirty plaque patch finishes cleaning. */
  playPatchDone(pos?: { readonly x: number; readonly z: number }): void {
    if (!this.live || !this.sound.playGlassHarpNote) return;
    const step = this.patchNoteStep;
    this.patchNoteStep = (this.patchNoteStep + 1) % 8;
    const play = () => this.sound.playGlassHarpNote?.(step);
    if (pos) {
      this.playPlaced(pos, 0.55, 0.45, play);
    } else {
      play();
    }
  }

  resetCounters(): void {
    Object.assign(this.counters, emptyCounters());
    this.patchNoteStep = 0;
  }
}
