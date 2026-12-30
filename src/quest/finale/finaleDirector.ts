// Pure Quest VR Finale Director (no DOM, no three.js, no WebXR).
// Owns the shared 30 s City Finale and 72 s Grand Ending clock, VR comfort viewpoints (the flight or still
// views, with zero roll/pitch and strict speed/accel caps), procedural note cursor, haptic beat cues,
// and B-hold skip guard so gameplay buttons never skip the celebration accidentally.

import {
  ENDING_SQUEEZES,
  ENDING_TIMES,
  FINALE_EFFECT_VOICES,
  FINALE_TIMES,
  endingNotePlaysOverSong,
  endingNotes,
  finaleNotes,
  type FinaleNote,
  type MolarFinish,
} from '../../config/cityFinale';
import { tourNotes } from '../../config/finaleTour';
import type { CityFinalePlan } from '../../config/citySkylineGeometry';
import type { FinaleViewMode } from '../comfortPrefs';
import { QUEST_CAMPAIGN_WORLD_IDS, QUEST_FLIGHT_WORLD_IDS, type QuestMissionReport } from '../run';
import { RIDE_END_SEC, RIDE_STILLS, RING_FLIGHT, RidePath, ringTimes, CITY_RIDE } from './ridePath';
import { VR_TOUR_LEAD, VR_TOUR_START, VR_TOUR_STILLS } from './vrTour';

export type FinaleKind = 'city' | 'ending' | 'city+ending' | 'pulp' | 'none';
export type FinalePart = 'city' | 'ending' | 'done';
export type FinaleHapticCue =
  | 'emblemBurst'
  | 'meet'
  | 'slot'
  | 'climbHop'
  | 'summitHop'
  | 'ring'
  | 'endingSnap'
  | 'hugSqueeze';

export interface FinaleViewpoint {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** A still view of the city ride: the route time the eye stands at. */
  readonly rideT?: number;
}

export interface FinaleDirectorInput {
  /** Hold B (right secondary) to skip after arming. */
  bHeld: boolean;
  /** Tap X (left primary) to toggle the flight and the still views. */
  xHeld: boolean;
  /** Press A, a trigger or pinch to take off. */
  aHeld: boolean;
}

export interface FinaleFrameOut {
  part: FinalePart;
  /** Elapsed time inside the active part (0..30 for city, 0..72 for ending, 0..2.2 for pulp). */
  partT: number;
  /** Total elapsed time since finale start. */
  totalT: number;
  /** The city ride's route time the eye is at (the clock's own in the flight, a still view's otherwise). */
  rideT: number;
  /** True while the flight waits for the player to take off. */
  waiting: boolean;
  /** 0..1 comfort/transition veil opacity (Lookout blink fade or end fade). */
  fade: number;
  /** Active comfort mode ('lookouts' is forced under Reduce Motion). */
  viewMode: FinaleViewMode;
  /** True once Skip is unlocked (after 1.5 s in city, 1.0 s in ending). */
  skipReady: boolean;
  /** 0..1 progress ring for holding B to skip. */
  skipProgress: number;
  /** True on the exact frame the finale hands off to Victory Sanctuary (fires at most once). */
  justCompleted: boolean;
  /** True on the exact frame `city+ending` transitions from city to ending. */
  enteredEnding: boolean;
  /** True on the exact frame X toggled the flight and the still views. */
  viewModeChanged: boolean;
}

export const SKIP_HOLD_SEC = 0.5;
export const LOOKOUT_FADE_HALF_SEC = 0.25;
/** How long a part takes to open from black. */
export const PART_OPEN_SEC = 0.6;
export const FINALE_MAX_DT_SEC = 0.1;

/** Fixed sanctuary eye position (metres) for Act B Victory Showcase (horizon-level, facing −z). */
export const SANCTUARY_EYE: Readonly<FinaleViewpoint> = { id: 99, x: 0, y: 9.6, z: 16.5 };

/** Determines which finale plays for a completed Quest run (matches mobile src/main.ts trigger rules). */
export function pickFinaleKind(
  report: Pick<QuestMissionReport, 'mode' | 'worldId' | 'won' | 'justMastered'>,
): FinaleKind {
  if (report.mode === 'PULP_RESCUE') return 'pulp';
  if (report.mode === 'ARCADE' && report.won && QUEST_FLIGHT_WORLD_IDS.includes(report.worldId)) {
    return report.justMastered && QUEST_CAMPAIGN_WORLD_IDS.includes(report.worldId) ? 'city+ending' : 'city';
  }
  return 'none';
}

/** Comfort-framed horizon-level VR viewpoint for the City Finale (tour stills for t < 0, main stills for t >= 0). */
export function cityViewpointAt(t: number): FinaleViewpoint {
  if (t < 0 && VR_TOUR_STILLS.length > 0) {
    let idx = 0;
    while (idx + 1 < VR_TOUR_STILLS.length && t >= VR_TOUR_STILLS[idx + 1].from) idx++;
    return { id: idx - VR_TOUR_STILLS.length, x: 0, y: 0, z: 0, rideT: VR_TOUR_STILLS[idx].at };
  }
  let id = 0;
  while (id + 1 < RIDE_STILLS.length && t >= RIDE_STILLS[id + 1].from) id++;
  return { id, x: 0, y: 0, z: 0, rideT: RIDE_STILLS[id].at };
}

/** A note for every ring of teeth flown through, climbing the scale, and a soft landing chord. */
export function ringNotes(tonic: number): FinaleNote[] {
  const scale = [0, 2, 4, 7, 9];
  const times = ringTimes(new RidePath(CITY_RIDE), RING_FLIGHT.firstZ, RING_FLIGHT.count);
  const notes: FinaleNote[] = times.map((t, k) => ({ t, voice: 'bell', midi: tonic + 12 + 12 * Math.floor(k / 5) + scale[k % 5], dur: 0.6, vel: 0.42, pan: k % 2 ? 0.4 : -0.4 }));
  for (const iv of [0, 4, 7, 12]) notes.push({ t: RING_FLIGHT.end + 0.4, voice: 'pad', midi: tonic + iv, dur: 2.2, vel: 0.34, pan: 0 });
  notes.push({ t: RING_FLIGHT.end + 0.4, voice: 'sparkle', midi: tonic, dur: 0.9, vel: 0.4, pan: 0 });
  return notes;
}

/** The Grand Ending flies the same route at two thirds of its speed, and arrives as the molar opens its eyes. */
export const ENDING_RIDE_RATE = RIDE_END_SEC / ENDING_TIMES.face;
export function endingRideT(t: number): number {
  return Math.min(RIDE_END_SEC, t * ENDING_RIDE_RATE);
}

/** The Grand Ending's still views: the same places along the route, then the arrival. */
export function endingViewpointAt(t: number): FinaleViewpoint {
  const at = endingRideT(t);
  if (at >= RIDE_END_SEC) return { id: 20, x: 0, y: 0, z: 0, rideT: RIDE_END_SEC };
  const v = cityViewpointAt(at);
  return { ...v, id: v.id + 10 };
}

interface HapticBeat {
  readonly t: number;
  readonly cue: FinaleHapticCue;
}

const CITY_HAPTIC_BEATS: readonly HapticBeat[] = [
  { t: FINALE_TIMES.emblemBurst, cue: 'emblemBurst' },
  { t: FINALE_TIMES.meet, cue: 'meet' },
  { t: FINALE_TIMES.slot, cue: 'slot' },
  { t: FINALE_TIMES.climbHop, cue: 'climbHop' },
  { t: FINALE_TIMES.summitHop, cue: 'summitHop' },
  ...ringTimes(new RidePath(CITY_RIDE), RING_FLIGHT.firstZ, RING_FLIGHT.count).map((t) => ({ t, cue: 'ring' as const })),
];

const ENDING_HAPTIC_BEATS: readonly HapticBeat[] = [
  { t: ENDING_TIMES.snap, cue: 'endingSnap' },
  ...ringTimes(new RidePath(CITY_RIDE), RING_FLIGHT.firstZ, RING_FLIGHT.count).map((t) => ({ t: t / ENDING_RIDE_RATE, cue: 'ring' as const })),
  ...ENDING_SQUEEZES.map((t) => ({ t, cue: 'hugSqueeze' as const })),
];

export interface FinaleDirectorConfig {
  kind: FinaleKind;
  worldIndex: number;
  plan: CityFinalePlan | null;
  journeyFinish?: MolarFinish;
  /** All 5 campaign cities' finale plans (for Grand Ending procedural score). */
  allPlans?: readonly CityFinalePlan[];
  finishes: readonly MolarFinish[];
  reducedMotion: boolean;
  viewMode: FinaleViewMode;
  atTop: boolean;
  /** In a headset the flight waits for a press, so motion never starts by itself. */
  waitForLaunch?: boolean;
}

/** How long the flight waits for take-off before the still views begin instead. */
export const LAUNCH_WAIT_SEC = 12;

export class FinaleDirector {
  readonly kind: FinaleKind;
  readonly worldIndex: number;
  readonly finishes: readonly MolarFinish[];
  readonly atTop: boolean;
  private reducedMotion: boolean;
  private viewMode: FinaleViewMode;

  private part: FinalePart;
  private partT = 0;
  /** Bonus flights play the core 30-second show, without a campaign landmark tour or ring lap. */
  private readonly cityStart: number;
  private totalT = 0;
  private paused = false;
  private completedEmitted = false;
  private waiting = false;
  private waitedSec = 0;
  private aSeenReleased = false;
  private rideT = 0;
  /** Time since this part came on screen (it runs while the flight waits). */
  private openSec = 0;

  private activeVpId = -1;

  // Lookout blink transition state (eye snaps strictly at fade === 1).
  private blinkPhase: 'idle' | 'out' | 'in' = 'idle';
  private blinkT = 0;
  private pendingVp: FinaleViewpoint | null = null;

  // Skip guard state (B must be seen released first, then held 0.5 s).
  private bSeenReleased = false;
  private skipHoldSec = 0;
  private prevXHeld = true;

  // Precomputed procedural note scores & cursors (zero per-frame allocations).
  private readonly cityTourNotes: readonly FinaleNote[];
  private readonly cityBaseNotes: readonly FinaleNote[];
  private readonly cityRingNotes: readonly FinaleNote[];
  private readonly endingBaseNotes: readonly FinaleNote[];
  private cityScore: readonly FinaleNote[];
  private endingScore: readonly FinaleNote[];
  private cityNoteIdx = 0;
  private endingNoteIdx = 0;
  private cityHapticIdx = 0;
  private endingHapticIdx = 0;

  private readonly frameOut: FinaleFrameOut = {
    part: 'done',
    partT: 0,
    totalT: 0,
    rideT: 0,
    waiting: false,
    fade: 0,
    viewMode: 'lookouts',
    skipReady: false,
    skipProgress: 0,
    justCompleted: false,
    enteredEnding: false,
    viewModeChanged: false,
  };

  constructor(cfg: FinaleDirectorConfig) {
    this.kind = cfg.kind;
    this.worldIndex = cfg.worldIndex;
    this.finishes = cfg.finishes;
    this.atTop = cfg.atTop;
    this.reducedMotion = cfg.reducedMotion;
    this.viewMode = cfg.reducedMotion ? 'lookouts' : cfg.viewMode;

    const hasCity = cfg.kind === 'city' || cfg.kind === 'city+ending';
    const hasEnding = cfg.kind === 'ending' || cfg.kind === 'city+ending';
    const allGold = cfg.finishes.length >= 5 && cfg.finishes.every((f) => f === 'pristine');
    this.waiting = (hasCity || hasEnding) && this.viewMode === 'ride' && cfg.waitForLaunch === true;
    this.cityStart = cfg.worldIndex >= QUEST_CAMPAIGN_WORLD_IDS.length ? 0 : VR_TOUR_START;
    this.cityTourNotes = hasCity && this.cityStart < 0 && cfg.plan ? tourNotes(cfg.plan.tonic, VR_TOUR_LEAD, cfg.reducedMotion) : [];
    // Score a bonus flight from its own medal. The first five slots still control the original ending.
    const scoreFinishes = [...cfg.finishes];
    if (cfg.journeyFinish && cfg.worldIndex >= QUEST_CAMPAIGN_WORLD_IDS.length) {
      scoreFinishes[cfg.worldIndex] = cfg.journeyFinish;
    }
    this.cityBaseNotes = hasCity && cfg.plan ? finaleNotes(cfg.plan, scoreFinishes, cfg.worldIndex, cfg.reducedMotion) : [];
    this.cityRingNotes = hasCity && this.cityStart < 0 && cfg.plan ? ringNotes(cfg.plan.tonic) : [];
    this.cityScore =
      hasCity && cfg.plan
        ? [...this.cityTourNotes, ...this.cityBaseNotes, ...this.cityRingNotes].sort((a, b) => a.t - b.t)
        : [];
    const endingPlans = cfg.allPlans && cfg.allPlans.length > 0 ? cfg.allPlans : cfg.plan ? [cfg.plan] : [];
    this.endingBaseNotes = hasEnding && endingPlans.length > 0 ? endingNotes(endingPlans, allGold) : [];
    this.endingScore = [...this.endingBaseNotes].sort((a, b) => a.t - b.t);

    if (cfg.kind === 'city' || cfg.kind === 'city+ending') {
      this.part = 'city';
      this.partT = this.cityStart;
      const vp = cityViewpointAt(this.cityStart);
      this.snapEye(vp);
    } else if (cfg.kind === 'ending') {
      this.part = 'ending';
      const vp = endingViewpointAt(0);
      this.snapEye(vp);
    } else {
      this.part = 'done';
      this.snapEye(SANCTUARY_EYE);
    }
  }

  get isDone(): boolean {
    return this.part === 'done';
  }

  get currentPart(): FinalePart {
    return this.part;
  }

  /** Where the flight is on its route now. */
  private get routeT(): number {
    return this.part === 'ending' ? endingRideT(this.partT) : this.partT;
  }

  /** The flight runs on through the rings of teeth; the still views end with the show. */
  private get cityEnd(): number {
    return this.currentViewMode === 'ride' && this.cityStart < 0 ? RIDE_END_SEC : FINALE_TIMES.end;
  }

  get currentViewMode(): FinaleViewMode {
    return this.reducedMotion ? 'lookouts' : this.viewMode;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.skipHoldSec = 0;
    }
  }

  /** Marks A, B and X as held and not yet released while a headset system menu is up (A4). */
  suspend(): void {
    this.aSeenReleased = false;
    this.bSeenReleased = false;
    this.skipHoldSec = 0;
    this.prevXHeld = true;
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) {
      this.viewMode = 'lookouts';
      this.waiting = false;
    }
  }

  /**
   * E1: Switches the procedural score when recorded songs carry the city and/or ending parts.
   * With a song: drops synth instrument notes while keeping sound effects, ring chimes, and
   * whatever `endingNotePlaysOverSong` allows (effects + the 60..72 s music-box lullaby).
   */
  useSongs(songs: { readonly city: boolean; readonly ending: boolean }): void {
    const cityNotes = songs.city
      ? this.cityBaseNotes.filter((n) => FINALE_EFFECT_VOICES.includes(n.voice))
      : this.cityBaseNotes;
    // Opening tour notes play during [-12.5, 0) before the 30 s recorded city song starts at t = 0.
    this.cityScore = [...this.cityTourNotes, ...cityNotes, ...this.cityRingNotes].sort((a, b) => a.t - b.t);
    this.endingScore = (
      songs.ending
        ? this.endingBaseNotes.filter((n) => endingNotePlaysOverSong(n))
        : [...this.endingBaseNotes]
    ).sort((a, b) => a.t - b.t);
    this.cityNoteIdx =
      this.part === 'city'
        ? this.firstNoteIndex(this.cityScore, this.partT, this.partT <= this.cityStart)
        : this.part === 'ending' || this.part === 'done'
          ? this.cityScore.length
          : 0;
    this.endingNoteIdx =
      this.part === 'ending'
        ? this.firstNoteIndex(this.endingScore, this.partT, this.partT <= 0)
        : this.part === 'done'
          ? this.endingScore.length
          : 0;
  }

  private firstNoteIndex(score: readonly FinaleNote[], t: number, initial: boolean): number {
    if (initial || score.length === 0) return 0;
    let idx = 0;
    while (idx < score.length && score[idx].t <= t) idx++;
    return idx;
  }

  private snapEye(vp: FinaleViewpoint): void {
    this.rideT = vp.rideT ?? 0;
    this.activeVpId = vp.id;
    this.blinkPhase = 'idle';
    this.blinkT = 0;
    this.pendingVp = null;
  }

  private targetViewpoint(): FinaleViewpoint {
    if (this.part === 'city') return cityViewpointAt(this.partT);
    if (this.part === 'ending') return endingViewpointAt(this.partT);
    return SANCTUARY_EYE;
  }

  private enterEnding(): void {
    this.part = 'ending';
    this.partT = 0;
    this.openSec = 0;
    this.cityNoteIdx = this.cityScore.length;
    this.cityHapticIdx = CITY_HAPTIC_BEATS.length;
    this.endingNoteIdx = 0;
    this.endingHapticIdx = 0;
    this.bSeenReleased = false;
    this.skipHoldSec = 0;
    this.snapEye(endingViewpointAt(0));
  }

  private finish(out: FinaleFrameOut): void {
    this.part = 'done';
    this.cityNoteIdx = this.cityScore.length;
    this.endingNoteIdx = this.endingScore.length;
    this.cityHapticIdx = CITY_HAPTIC_BEATS.length;
    this.endingHapticIdx = ENDING_HAPTIC_BEATS.length;
    if (!this.completedEmitted) {
      this.completedEmitted = true;
      out.justCompleted = true;
    }
  }

  /**
   * Advances the finale by `rawDt` seconds, filling `notesOut` and `hapticsOut` in place (zero
   * allocations) and returning the reused frame state object.
   */
  step(
    rawDt: number,
    input: FinaleDirectorInput,
    notesOut: FinaleNote[],
    hapticsOut: FinaleHapticCue[],
  ): FinaleFrameOut {
    notesOut.length = 0;
    hapticsOut.length = 0;
    const out = this.frameOut;
    out.justCompleted = false;
    out.enteredEnding = false;
    out.viewModeChanged = false;

    if (this.part === 'done') {
      if (!this.completedEmitted) {
        this.completedEmitted = true;
        out.justCompleted = true;
      }
      return this.fillOut(out, 0, false);
    }

    // The flight waits at its start until the player takes off (a fresh press, not one still held).
    if (!input.aHeld) this.aSeenReleased = true;
    else if (this.waiting && this.aSeenReleased && !this.paused) this.waiting = false;
    // Nobody is ever stuck at the start: without a press the still views begin by themselves.
    if (this.waiting && !this.paused) {
      this.waitedSec += Math.min(FINALE_MAX_DT_SEC, Math.max(0, rawDt));
      if (this.waitedSec >= LAUNCH_WAIT_SEC) {
        this.waiting = false;
        this.viewMode = 'lookouts';
        this.rideT = this.routeT;
      }
    }

    if (!this.paused) this.openSec += Math.min(FINALE_MAX_DT_SEC, Math.max(0, rawDt));
    const heldDt = this.paused ? 0 : Math.min(FINALE_MAX_DT_SEC, Math.max(0, rawDt));

    // X toggles the flight and the still views (disabled under Reduce Motion).
    if (!this.paused && !this.reducedMotion && this.blinkPhase === 'idle' && input.xHeld && !this.prevXHeld) {
      this.viewMode = this.viewMode === 'lookouts' ? 'ride' : 'lookouts';
      // Choosing the still views starts them; turning back to the flight mid-show joins it behind a blink.
      this.waiting = false;
      this.blinkPhase = 'out';
      this.blinkT = 0;
      if (this.viewMode === 'lookouts') this.rideT = this.routeT;
      out.viewModeChanged = true;
    }
    this.prevXHeld = input.xHeld;

    const dt = this.waiting ? 0 : heldDt;

    // Advance timeline and emit notes / haptics cleanly.
    if (dt > 0) {
      this.partT += dt;
      this.totalT += dt;
      this.collectAudioAndHaptics(notesOut, hapticsOut);
    }

    // Check natural part completion.
    if (this.part === 'city' && this.partT >= this.cityEnd) {
      if (this.kind === 'city+ending') {
        this.enterEnding();
        out.enteredEnding = true;
      } else {
        this.finish(out);
        return this.fillOut(out, 1, false);
      }
    } else if (this.part === 'ending' && this.partT >= ENDING_TIMES.end) {
      this.finish(out);
      return this.fillOut(out, 1, false);
    }

    // Skip handling: B must be released first, then held 0.5 s after skipAfter from part start.
    const skipReady =
      this.part === 'city'
        ? this.partT >= this.cityStart + FINALE_TIMES.skipAfter
        : this.partT >= ENDING_TIMES.skipAfter;

    if (!input.bHeld) {
      this.bSeenReleased = true;
      this.skipHoldSec = 0;
    } else if (!this.paused && skipReady && this.bSeenReleased) {
      this.skipHoldSec += dt;
      if (this.skipHoldSec >= SKIP_HOLD_SEC) {
        if (this.kind === 'city+ending' && this.part === 'city') {
          this.enterEnding();
          out.enteredEnding = true;
        } else {
          this.finish(out);
          return this.fillOut(out, 0, false);
        }
      }
    }

    // Update horizon-level comfort viewpoint.
    const fade = this.updateEye(dt);
    return this.fillOut(out, fade, skipReady);
  }

  private collectAudioAndHaptics(notesOut: FinaleNote[], hapticsOut: FinaleHapticCue[]): void {
    const t = this.partT;
    if (this.part === 'city') {
      while (this.cityNoteIdx < this.cityScore.length && this.cityScore[this.cityNoteIdx].t <= t) {
        const n = this.cityScore[this.cityNoteIdx++];
        if (t - n.t <= 0.25) notesOut.push(n);
      }
      while (this.cityHapticIdx < CITY_HAPTIC_BEATS.length && CITY_HAPTIC_BEATS[this.cityHapticIdx].t <= t) {
        const beat = CITY_HAPTIC_BEATS[this.cityHapticIdx++];
        if (beat.cue === 'summitHop' && !this.atTop) continue;
        // a bonus flight ends before the ring lap: its rings have no chimes, so no buzz either
        if (beat.cue === 'ring' && this.cityStart >= 0) continue;
        if (t - beat.t <= 0.25) hapticsOut.push(beat.cue);
      }
    } else if (this.part === 'ending') {
      while (this.endingNoteIdx < this.endingScore.length && this.endingScore[this.endingNoteIdx].t <= t) {
        const n = this.endingScore[this.endingNoteIdx++];
        if (t - n.t <= 0.25) notesOut.push(n);
      }
      while (this.endingHapticIdx < ENDING_HAPTIC_BEATS.length && ENDING_HAPTIC_BEATS[this.endingHapticIdx].t <= t) {
        const beat = ENDING_HAPTIC_BEATS[this.endingHapticIdx++];
        if (t - beat.t <= 0.25) hapticsOut.push(beat.cue);
      }
    }
  }

  private updateEye(dt: number): number {
    const vp = this.targetViewpoint();
    let blinkFade = 0;
    const flying = this.currentViewMode === 'ride';

    if (this.currentViewMode === 'lookouts' || (flying && this.blinkPhase !== 'idle')) {
      // Lookouts: eye ONLY changes while completely hidden behind a blink fade (fade === 1).
      if (this.blinkPhase === 'idle') {
        if (vp.id !== this.activeVpId && !flying) {
          this.pendingVp = vp;
          this.blinkPhase = 'out';
          this.blinkT = 0;
        }
      } else if (this.blinkPhase === 'out') {
        this.pendingVp = vp;
        this.blinkT += dt;
        blinkFade = Math.min(1, this.blinkT / LOOKOUT_FADE_HALF_SEC);
        if (this.blinkT >= LOOKOUT_FADE_HALF_SEC) {
          const target = this.pendingVp ?? vp;
          this.rideT = flying ? this.routeT : (target.rideT ?? 0);
          this.activeVpId = target.id;
          this.blinkPhase = 'in';
          this.blinkT = 0;
          blinkFade = 1;
        }
      } else if (this.blinkPhase === 'in') {
        this.blinkT += dt;
        blinkFade = Math.max(0, 1 - this.blinkT / LOOKOUT_FADE_HALF_SEC);
        if (this.blinkT >= LOOKOUT_FADE_HALF_SEC) {
          this.blinkPhase = 'idle';
          this.blinkT = 0;
          this.pendingVp = null;
          blinkFade = 0;
        }
      }
      if (flying && this.blinkPhase === 'in') this.rideT = this.routeT;
    } else if (flying) {
      this.rideT = this.routeT;
      this.activeVpId = vp.id;
    }

    // End-of-part gentle fade veil (matches mobile).
    let endFade = 0;
    if (this.part === 'city' && this.partT > this.cityEnd - 0.5) {
      endFade = Math.min(1, Math.max(0, (this.partT - (this.cityEnd - 0.5)) / 0.5));
    } else if (this.part === 'ending' && this.partT > ENDING_TIMES.end - 0.6) {
      endFade = Math.min(1, Math.max(0, (this.partT - (ENDING_TIMES.end - 0.6)) / 0.6));
    }
    // Every part opens out of the dark it was cut to.
    const startFade = Math.max(0, 1 - this.openSec / PART_OPEN_SEC);
    return Math.max(blinkFade, endFade, startFade);
  }

  private fillOut(out: FinaleFrameOut, fade: number, skipReady: boolean): FinaleFrameOut {
    out.part = this.part;
    out.partT = this.partT;
    out.totalT = this.totalT;
    out.rideT = this.rideT;
    out.waiting = this.waiting;
    out.fade = fade;
    out.viewMode = this.currentViewMode;
    out.skipReady = skipReady;
    out.skipProgress = skipReady ? Math.min(1, this.skipHoldSec / SKIP_HOLD_SEC) : 0;
    return out;
  }
}
