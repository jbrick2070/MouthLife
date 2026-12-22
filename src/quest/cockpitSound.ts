// E4: Procedural cockpit sound — quiet speed-following engine hum and tactile button tick.
// Built on E2's shared AudioContext and sfxBus (automatically off with effects volume and mute).
// Allocates its five audio nodes ONCE after the first gesture (humOsc -> humLp -> humGain -> sfxBus;
// tickOsc -> tickGain -> sfxBus) and zero nodes per tick or per frame across long sessions.

import { CAB_SPEED_MPS } from './input/mapping';
import { TUNING } from './tuning';

export interface CockpitSoundEngine {
  getAudioContext?(): AudioContext | null;
  getSfxBus?(): AudioNode | null;
  isMuted?(): boolean;
  getPrefs?(): { readonly muted: boolean; readonly sfxVolume: number };
}

export interface CockpitSoundStats {
  readonly initialized: boolean;
  readonly nodesCreated: number;
  readonly ticksPlayed: number;
  readonly humActive: boolean;
  readonly disposed: boolean;
}

const HUM_PARAM_INTERVAL_SEC = 0.04; // <= 25 Hz param writes when speed changes
const HUM_SPEED_EPS = 0.015;

export class CockpitSound {
  private ctx: AudioContext | null = null;
  private bus: AudioNode | null = null;
  private humOsc: OscillatorNode | null = null;
  private humLp: BiquadFilterNode | null = null;
  private humGain: GainNode | null = null;
  private tickOsc: OscillatorNode | null = null;
  private tickGain: GainNode | null = null;

  private live = false;
  private humAllowed = true;
  private disposed = false;
  private humActive = false;
  private lastSpeedMps = 0;
  private lastSpeed01 = -1;
  private lastHumParamTime = -1;
  private nodesCreated = 0;
  private ticksPlayed = 0;

  constructor(
    private readonly sound: CockpitSoundEngine,
    private readonly fullSpeedMps: number = CAB_SPEED_MPS.full,
  ) {}

  private isSilenced(): boolean {
    if (this.sound.isMuted?.()) return true;
    const prefs = this.sound.getPrefs?.();
    if (prefs && (prefs.muted || prefs.sfxVolume <= 0.001)) return true;
    return false;
  }

  private ensureInit(): boolean {
    if (this.disposed) return false;
    const ctx = this.sound.getAudioContext?.() ?? null;
    const bus = this.sound.getSfxBus?.() ?? null;
    if (!ctx || !bus) return false;
    if (this.ctx === ctx && this.bus === bus && this.humGain && this.tickGain) return true;

    this.teardownNodes();
    this.ctx = ctx;
    this.bus = bus;

    // 1. Engine hum voice (made once, zero allocations thereafter).
    const humOsc = ctx.createOscillator();
    humOsc.type = 'triangle';
    humOsc.frequency.value = TUNING.cockpitHumBaseHz.value;
    const humLp = ctx.createBiquadFilter();
    humLp.type = 'lowpass';
    humLp.frequency.value = 180;
    humLp.Q.value = 0.7;
    const humGain = ctx.createGain();
    humGain.gain.value = 0;
    humOsc.connect(humLp);
    humLp.connect(humGain);
    humGain.connect(bus);
    humOsc.start();

    // 2. Tactile button tick voice (made once, re-enveloped in place with zero nodes per tick).
    const tickOsc = ctx.createOscillator();
    tickOsc.type = 'sine';
    tickOsc.frequency.value = TUNING.cockpitTickHz.value;
    const tickGain = ctx.createGain();
    tickGain.gain.value = 0;
    tickOsc.connect(tickGain);
    tickGain.connect(bus);
    tickOsc.start();

    this.humOsc = humOsc;
    this.humLp = humLp;
    this.humGain = humGain;
    this.tickOsc = tickOsc;
    this.tickGain = tickGain;
    this.nodesCreated += 5;
    this.humActive = false;
    this.lastSpeed01 = -1;
    this.lastHumParamTime = -1;
    return true;
  }

  /** Fades the hum out within about 0.1 s; `hard` also cuts it at once, so none is left to play after a suspend. */
  private silenceHum(now: number, hard = true): void {
    if (!this.humGain) {
      this.humActive = false;
      return;
    }
    this.humGain.gain.cancelScheduledValues?.(now);
    this.humGain.gain.setTargetAtTime(0, now, 0.03);
    if (hard) this.humGain.gain.value = 0;
    this.humActive = false;
    this.lastSpeed01 = -1;
    this.lastHumParamTime = -1;
  }

  private silenceTickImmediate(now: number): void {
    if (!this.tickGain) return;
    this.tickGain.gain.cancelScheduledValues?.(now);
    this.tickGain.gain.setValueAtTime(0, now);
    this.tickGain.gain.value = 0;
  }

  /** Mirrors `cabAudio.setLive(on)`. When false, both engine hum and button ticks stay silent. */
  setLive(on: boolean): void {
    const next = Boolean(on);
    if (next === this.live) return;
    this.live = next;
    if (!next) {
      const now = this.ctx?.currentTime ?? 0;
      this.silenceHum(now);
      this.silenceTickImmediate(now);
    } else if (this.humAllowed && !this.disposed) {
      this.setSpeed(this.lastSpeedMps);
    }
  }

  /** Enables or silences only the engine hum (e.g. off on cards, table view, or flights while UI ticks remain active). */
  setHumAllowed(allowed: boolean): void {
    const next = Boolean(allowed);
    if (next === this.humAllowed) return;
    this.humAllowed = next;
    if (!next) {
      this.silenceHum(this.ctx?.currentTime ?? 0, !this.live || this.ctx?.state !== 'running');
    }
  }

  /** Updates engine hum pitch and quiet level from current cab ground speed (m/s). Zero allocations. */
  setSpeed(mps: number): void {
    const safeSpeed = Number.isFinite(mps) && mps > 0 ? mps : 0;
    this.lastSpeedMps = safeSpeed;
    if (this.disposed || !this.live || !this.humAllowed || this.isSilenced()) {
      if (this.humActive) {
        this.silenceHum(this.ctx?.currentTime ?? 0);
      }
      return;
    }
    if (!this.ensureInit()) return;
    const ctx = this.ctx!;
    if (ctx.state !== 'running') {
      if (this.humActive) this.silenceHum(ctx.currentTime);
      return;
    }

    const now = ctx.currentTime;
    const denom = Math.max(0.5, this.fullSpeedMps);
    const speed01 = Math.max(0, Math.min(1, safeSpeed / denom));
    const changedEnough =
      !this.humActive ||
      Math.abs(speed01 - this.lastSpeed01) >= HUM_SPEED_EPS;
    const intervalReady =
      !this.humActive ||
      this.lastHumParamTime < 0 ||
      now - this.lastHumParamTime >= HUM_PARAM_INTERVAL_SEC;

    if (!changedEnough || !intervalReady) return;

    this.humActive = true;
    this.lastSpeed01 = speed01;
    this.lastHumParamTime = now;

    const baseHz = TUNING.cockpitHumBaseHz.value;
    const spanHz = TUNING.cockpitHumSpanHz.value;
    const minGain = TUNING.cockpitHumMinGain.value;
    const maxGain = Math.max(minGain, TUNING.cockpitHumMaxGain.value);
    const targetHz = baseHz + spanHz * speed01;
    const targetGain = minGain + (maxGain - minGain) * speed01;

    this.humOsc!.frequency.cancelScheduledValues?.(now);
    this.humOsc!.frequency.setTargetAtTime(targetHz, now, 0.06);
    this.humGain!.gain.cancelScheduledValues?.(now);
    this.humGain!.gain.setTargetAtTime(targetGain, now, 0.06);
  }

  /** Plays a short soft tactile click on UI / dash / wrist buttons using the pre-built tick voice (0 nodes). */
  tick(): void {
    if (this.disposed || !this.live || this.isSilenced()) return;
    if (!this.ensureInit()) return;
    const ctx = this.ctx!;
    if (ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const hz = TUNING.cockpitTickHz.value;
    const durSec = Math.max(0.008, TUNING.cockpitTickMs.value / 1000);
    const peak = TUNING.cockpitTickGain.value;
    if (peak <= 0.0001) return;

    const attackSec = Math.min(0.003, durSec * 0.25);
    this.tickOsc!.frequency.cancelScheduledValues?.(now);
    this.tickOsc!.frequency.setValueAtTime(hz, now);
    this.tickOsc!.frequency.exponentialRampToValueAtTime(Math.max(80, hz * 0.72), now + durSec);

    const g = this.tickGain!.gain;
    g.cancelScheduledValues?.(now);
    g.setValueAtTime(0, now);
    g.linearRampToValueAtTime(peak, now + attackSec);
    g.exponentialRampToValueAtTime(0.0001, now + durSec);
    g.setValueAtTime(0, now + durSec + 0.002);
    this.ticksPlayed++;
  }

  private teardownNodes(): void {
    const safeStop = (o: OscillatorNode | null) => {
      if (!o) return;
      try {
        o.stop();
      } catch {
        /* already stopped */
      }
      try {
        (o as { disconnect?: () => void }).disconnect?.();
      } catch {
        /* already disconnected */
      }
    };
    const safeDisconnect = (n: AudioNode | null) => {
      if (!n) return;
      try {
        (n as { disconnect?: () => void }).disconnect?.();
      } catch {
        /* already disconnected */
      }
    };
    safeStop(this.humOsc);
    safeDisconnect(this.humLp);
    safeDisconnect(this.humGain);
    safeStop(this.tickOsc);
    safeDisconnect(this.tickGain);
    this.humOsc = null;
    this.humLp = null;
    this.humGain = null;
    this.tickOsc = null;
    this.tickGain = null;
    this.ctx = null;
    this.bus = null;
    this.humActive = false;
  }

  /** Permanently silences, stops, and disconnects all cockpit sound nodes. */
  dispose(): void {
    this.disposed = true;
    this.live = false;
    this.humAllowed = false;
    const now = this.ctx?.currentTime ?? 0;
    this.silenceHum(now);
    this.silenceTickImmediate(now);
    this.teardownNodes();
  }

  stats(): CockpitSoundStats {
    return {
      initialized: this.humGain !== null && this.tickGain !== null,
      nodesCreated: this.nodesCreated,
      ticksPlayed: this.ticksPlayed,
      humActive: this.humActive,
      disposed: this.disposed,
    };
  }
}
