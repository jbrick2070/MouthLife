/**
 * Lookahead Web Audio music sequencer: a ~45ms setInterval only *schedules* notes
 * 0.14s ahead on the audio clock — notes never play directly on timer ticks.
 */
import {
  THEMES,
  chordAtBar,
  generateStep,
  type ChordDef,
  type GenerateOptions,
  type ThemeDef,
  type ThemeId,
} from './musicTheory';
import { playDrum, playVoice, type VoiceOut } from './SynthVoices';

export const LOOKAHEAD_SEC = 0.14;
export const SCHEDULER_INTERVAL_MS = 45;

export interface MusicSequencerOptions {
  /** How far ahead (seconds) notes are scheduled on the Web Audio clock. Defaults to LOOKAHEAD_SEC (0.14). */
  lookaheadSec?: number;
  /** Skip `setInterval` and rely on an external render-loop caller (e.g. WebXR `XRSession.requestAnimationFrame`). */
  externalPumpOnly?: boolean;
  /**
   * After a stall, drop the missed steps and carry on in time with the beat that would have played
   * (VR, where a render hitch must not shift the song). Off, the song resumes from the step it stopped
   * at, as the flat editions and the native app do.
   */
  keepBeatAfterStall?: boolean;
}

export class MusicSequencer {
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private lookaheadSec: number;
  private externalPumpOnly: boolean;
  private readonly keepBeatAfterStall: boolean;
  private nextTime = 0;
  private gs = 0;
  theme: ThemeDef = THEMES.hub;
  opts: GenerateOptions = {};
  tempoScale = 1;
  currentChord: ChordDef = THEMES.hub.progressionA[0];
  stepsScheduled = 0;
  /** While a bundled recording plays, chords keep advancing (for in-key SFX) but no notes sound. */
  notesMuted = false;
  onTempo: ((stepSec: number) => void) | null = null;

  constructor(private readonly ctx: AudioContext, private readonly out: VoiceOut, options?: MusicSequencerOptions) {
    this.lookaheadSec =
      options?.lookaheadSec !== undefined && Number.isFinite(options.lookaheadSec) && options.lookaheadSec > 0
        ? options.lookaheadSec
        : LOOKAHEAD_SEC;
    this.externalPumpOnly = options?.externalPumpOnly === true;
    this.keepBeatAfterStall = options?.keepBeatAfterStall === true;
  }

  isRunning(): boolean {
    return this.running;
  }

  /** Switches between internal `setInterval` and external frame-loop pumping (idempotent). */
  setExternalPump(externalOnly: boolean, lookaheadSec?: number): void {
    if (lookaheadSec !== undefined && Number.isFinite(lookaheadSec) && lookaheadSec > 0) {
      this.lookaheadSec = lookaheadSec;
    }
    if (this.externalPumpOnly === externalOnly) return;
    this.externalPumpOnly = externalOnly;
    if (!this.running) return;
    if (externalOnly && this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    } else if (!externalOnly && this.timer === null) {
      this.timer = setInterval(() => this.tick(), SCHEDULER_INTERVAL_MS);
    }
  }

  stepSec(): number {
    return 60 / (this.theme.bpm * this.tempoScale) / 4;
  }

  setTheme(id: ThemeId): void {
    if (this.theme.id === id) return;
    this.theme = THEMES[id];
    this.gs = 0;
    this.currentChord = chordAtBar(this.theme, 0);
    this.onTempo?.(this.stepSec());
    // Re-align to "now" so the new theme starts promptly without overlapping backlog.
    this.nextTime = Math.max(this.nextTime, this.ctx.currentTime + 0.06);
  }

  setTempoScale(s: number): void {
    this.tempoScale = s;
    this.onTempo?.(this.stepSec());
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.nextTime = this.ctx.currentTime + 0.08; // never burst-schedule a backlog
    this.onTempo?.(this.stepSec());
    if (!this.externalPumpOnly) {
      this.timer = setInterval(() => this.tick(), SCHEDULER_INTERVAL_MS);
    }
  }

  stop(): void {
    this.running = false;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Moves past steps a stall swallowed without playing them late; a long stall lands on a whole beat. */
  private skipMissedSteps(now: number): void {
    const late = now - this.nextTime;
    if (late <= 0.12) return;
    const long = late > 0.25;
    const stepSec = this.stepSec();
    let missed = Math.ceil((late + (long ? 0.03 : 0.005)) / stepSec);
    if (long && missed > 2) missed += (4 - ((this.gs + missed) % 4)) % 4;
    this.nextTime += missed * stepSec;
    this.gs += missed;
  }

  /** Public so tests / XR frame loops / debug hooks can pump the scheduler deterministically. */
  tick(): void {
    if (!this.running) return;
    const now = this.ctx.currentTime;
    if (this.keepBeatAfterStall) this.skipMissedSteps(now);
    else if (this.nextTime < now - 0.25) this.nextTime = now + 0.05; // tab was throttled: skip, don't flood
    let guard = 0;
    while (this.nextTime < now + this.lookaheadSec && guard++ < 16) {
      this.scheduleStep(this.nextTime);
      this.nextTime += this.stepSec();
      this.gs++;
    }
  }

  private scheduleStep(t0: number): void {
    const stepSec = this.stepSec();
    const res = generateStep(this.theme, this.gs, this.opts);
    this.currentChord = res.chord;
    this.stepsScheduled++;
    if (this.notesMuted) return;
    const swing = res.step % 2 === 1 ? this.theme.swing * stepSec : 0;
    const base = t0 + swing;
    for (const n of res.notes) {
      const human = (Math.random() - 0.5) * 0.012;
      const t = Math.max(this.ctx.currentTime, base + human);
      const vel = Math.max(0.05, Math.min(1.2, n.vel * (0.94 + Math.random() * 0.12)));
      playVoice(this.out, n.voice, t, n.midi, n.durSteps * stepSec, vel, n.pan, n.send);
    }
    for (const d of res.drums) {
      playDrum(this.out, d.kind, Math.max(this.ctx.currentTime, base), d.vel * (0.9 + Math.random() * 0.2));
    }
  }
}
