// E1: Recorded finale soundtrack coordinator for Quest VR flights (docs/vr-sprint-plan.md E1).
// Decides once at the start of a flight whether each part has a decoded song (`hasFinaleTrack`),
// starts the song at the director's exact `partT`, stops it on wait/pause/away/skip/done, and
// resumes from the director's frozen `partT` so song and picture never drift apart.
// When a city song (30 s) finishes before the flight ends (`RIDE_END_SEC` = 36 s), nothing loops
// and no second song starts; ring chimes and effects carry the rest.

import { ENDING_TIMES, FINALE_TIMES } from '../../config/cityFinale';
import type { FinaleKind, FinalePart } from './finaleDirector';

export interface FinaleSongSound {
  hasFinaleTrack?(index: number): boolean;
  playFinaleTrack?(index: number, offsetSec: number): void;
  stopFinaleTrack?(fadeSec?: number, keepSilence?: boolean): void;
}

export interface FinaleSongDecision {
  readonly city: boolean;
  readonly ending: boolean;
}

export interface FinaleSongSyncInput {
  readonly part: FinalePart;
  readonly partT: number;
  readonly waiting: boolean;
  readonly paused: boolean;
  readonly away: boolean;
}

export class FinaleSong {
  private cityIndex = -1;
  private songReady: FinaleSongDecision = { city: false, ending: false };
  private playingPart: 'city' | 'ending' | null = null;
  /** The game's music is silent for the city's song: in the opening tour, under the song and in the ride after it. */
  private silentForCity = false;

  constructor(private readonly sound: FinaleSongSound) {}

  get decision(): FinaleSongDecision {
    return this.songReady;
  }

  /**
   * Decides once, at the start of playback, which parts have a decoded recording ready.
   * `index` is the city's position in `QUEST_FLIGHT_WORLD_IDS`, or `-1` for an ending-only show.
   */
  decide(index: number, kind?: FinaleKind): FinaleSongDecision {
    this.cityIndex = index;
    this.playingPart = null;
    const hasTrack = (i: number) => Boolean(this.sound.hasFinaleTrack?.(i));
    const wantsCity = kind ? kind === 'city' || kind === 'city+ending' : index >= 0;
    const wantsEnding = kind ? kind === 'ending' || kind === 'city+ending' : true;
    const city = wantsCity && index >= 0 && hasTrack(index);
    const ending = wantsEnding && hasTrack(-1);
    this.songReady = { city, ending };
    this.silentForCity = city;
    return this.songReady;
  }

  /**
   * Aligns recorded song playback with the director's current clock & pause/away state (zero allocations).
   */
  sync(state: Readonly<FinaleSongSyncInput>): void {
    // The 30 s city recording starts at t = 0. Only campaign flights have an opening tour ([-12.5, 0)).
    const beforeCitySong = state.part === 'city' && state.partT < 0;
    const wantPart: 'city' | 'ending' | null =
      state.part === 'done' || state.waiting || state.paused || state.away || beforeCitySong ? null : state.part;
    if (wantPart === null || !this.songReady[wantPart]) {
      if (this.playingPart !== null) {
        this.stop(state.part === 'done' ? 0.35 : 0.15);
      } else if (wantPart === 'ending' && this.silentForCity) {
        // No song is playing and the ending has none (a skip in the opening tour, or the ride past the city
        // song's end): the game's music comes back under it.
        this.silentForCity = false;
        this.sound.stopFinaleTrack?.(0.15);
      }
      return;
    }
    // Never start or continue a song past its own end (30 s city song during 30..36 s ring flight,
    // or 60 s ending song during 60..72 s music-box lullaby).
    const songLimit = wantPart === 'ending' ? ENDING_TIMES.songEnd : FINALE_TIMES.end;
    if (state.partT >= songLimit) {
      if (this.playingPart !== null) this.stop(0.25, true);
      return;
    }
    if (this.playingPart === wantPart) return;
    const trackIdx = wantPart === 'ending' ? -1 : this.cityIndex;
    this.playingPart = wantPart;
    this.silentForCity = wantPart === 'city';
    this.sound.playFinaleTrack?.(trackIdx, Math.max(0, state.partT));
  }

  /** Immediately stops any playing finale song (pause, headset off, skip, report, cutoff, or exit). */
  stop(fadeSec = 0.35, keepSilence = false): void {
    const wasPlaying = this.playingPart !== null;
    this.playingPart = null;
    if (wasPlaying) {
      if (!keepSilence) this.silentForCity = false;
      this.sound.stopFinaleTrack?.(fadeSec, keepSilence);
    }
  }
}
