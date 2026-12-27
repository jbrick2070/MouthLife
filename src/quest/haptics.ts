// Quest VR controller haptics (pure/safe wrapper over WebXR Gamepad hapticActuators).
// Zero per-frame heap allocations; never throws if actuators are missing or rejected by the browser.

export interface HapticActuatorLike {
  pulse?(value: number, duration: number): Promise<boolean> | void;
}

export interface VibrationActuatorLike {
  playEffect?(
    type: string,
    params: { duration: number; strongMagnitude: number; weakMagnitude: number },
  ): Promise<string> | void;
}

export interface HapticPadLike {
  readonly hapticActuators?: readonly HapticActuatorLike[] | null;
  readonly vibrationActuator?: VibrationActuatorLike | null;
}

export type HapticHand = 'left' | 'right' | 'both';

interface ScheduledPulse {
  active: boolean;
  delaySec: number;
  hand: HapticHand;
  strength: number;
  durationMs: number;
}

const QUEUE_CAP = 12;
const SCRUB_PULSE_INTERVAL_SEC = 0.095;
const SCRUB_PULSE_DURATION_MS = 105;
const ZIP_READY_COOLDOWN_SEC = 1.5;

function fireOnPad(pad: HapticPadLike | null, strength: number, durationMs: number): void {
  if (!pad) return;
  const s = Math.max(0, Math.min(1, strength));
  const d = Math.max(10, Math.min(500, Math.round(durationMs)));
  try {
    const act = pad.hapticActuators?.[0];
    if (act && typeof act.pulse === 'function') {
      const res = act.pulse(s, d);
      if (res && typeof (res as Promise<boolean>).catch === 'function') {
        (res as Promise<boolean>).catch(() => undefined);
      }
      return;
    }
    const vib = pad.vibrationActuator;
    if (vib && typeof vib.playEffect === 'function') {
      const res = vib.playEffect('dual-rumble', { duration: d, strongMagnitude: s, weakMagnitude: s * 0.7 });
      if (res && typeof (res as Promise<string>).catch === 'function') {
        (res as Promise<string>).catch(() => undefined);
      }
    }
  } catch {
    /* haptics unsupported or session ending */
  }
}

export class QuestHaptics {
  enabled = true;
  private readonly queue: ScheduledPulse[] = Array.from({ length: QUEUE_CAP }, () => ({
    active: false,
    delaySec: 0,
    hand: 'right',
    strength: 0,
    durationMs: 0,
  }));
  private scrubTimerSec = 0;
  private zipReadyCooldownSec = 0;
  private leftPad: HapticPadLike | null = null;
  private rightPad: HapticPadLike | null = null;

  /** Updates current controller pad references and advances scheduled multi-pulse haptic patterns. */
  frame(dt: number, left: HapticPadLike | null, right: HapticPadLike | null): void {
    this.leftPad = left;
    this.rightPad = right;
    if (this.zipReadyCooldownSec > 0) this.zipReadyCooldownSec = Math.max(0, this.zipReadyCooldownSec - Math.max(0, dt));
    if (!this.enabled) {
      this.clearQueue();
      return;
    }
    const step = Math.max(0, dt);
    for (let i = 0; i < QUEUE_CAP; i++) {
      const q = this.queue[i];
      if (!q.active) continue;
      q.delaySec -= step;
      if (q.delaySec <= 1e-6) {
        q.active = false;
        this.emitNow(q.hand, q.strength, q.durationMs);
      }
    }
  }

  /** Subtle tactile sonic vibration in the right hand while actively scrubbing (scaled by scrub bite). */
  updateScrub(dt: number, scrubbing: boolean, bite: number): void {
    if (!this.enabled || !scrubbing) {
      this.scrubTimerSec = 0;
      return;
    }
    this.scrubTimerSec -= Math.max(0, dt);
    if (this.scrubTimerSec <= 0) {
      this.scrubTimerSec = SCRUB_PULSE_INTERVAL_SEC;
      const b = Math.max(0, Math.min(1, bite));
      this.emitNow('right', 0.1 + b * 0.14, SCRUB_PULSE_DURATION_MS);
    }
  }

  /** G5: Distinct celebratory pattern on both controllers when a zone seals (calm steady pulse under Reduce Motion). */
  pulseZoneSeal(reducedMotion = false): void {
    if (!this.enabled) return;
    if (reducedMotion) {
      this.emitNow('both', 0.28, 180);
      return;
    }
    this.emitNow('both', 0.72, 65);
    this.enqueue(0.12, 'both', 0.72, 65);
    this.enqueue(0.24, 'both', 0.72, 65);
    this.enqueue(0.36, 'both', 0.38, 180);
  }

  /** G5: Grand celebratory swell on mission completion (calm gentle pulse under Reduce Motion). */
  pulseVictory(reducedMotion = false): void {
    if (!this.enabled) return;
    if (reducedMotion) {
      this.emitNow('both', 0.28, 220);
      return;
    }
    this.emitNow('both', 0.65, 90);
    this.enqueue(0.14, 'both', 0.8, 120);
    this.enqueue(0.32, 'both', 0.45, 220);
  }

  /** Crisp single tap on colony restoration. */
  pulseSiteRestored(): void {
    if (!this.enabled) return;
    this.emitNow('right', 0.42, 50);
  }

  /** Tactile snap on Floss slice or Floss Zip. */
  pulseFloss(zipped: boolean): void {
    if (!this.enabled) return;
    if (zipped) {
      this.emitNow('both', 0.52, 60);
    } else {
      this.emitNow('right', 0.3, 38);
    }
  }

  /** G5: Smooth wave on Fluoride Surge rinse (calm steady pulse under Reduce Motion). */
  pulseRinse(reducedMotion = false): void {
    if (!this.enabled) return;
    if (reducedMotion) {
      this.emitNow('both', 0.25, 160);
      return;
    }
    this.emitNow('both', 0.62, 140);
  }

  /** G5: Soft cool sweep on Dye Scan pulse (calm single pulse under Reduce Motion). */
  pulseDyeScan(reducedMotion = false): void {
    if (!this.enabled) return;
    if (reducedMotion) {
      this.emitNow('both', 0.2, 90);
      return;
    }
    this.emitNow('both', 0.34, 65);
    this.enqueue(0.11, 'both', 0.2, 90);
  }

  /** Light confirmation nudge when entering a zippable interdental alley mouth (cooldown-gated). */
  pulseZipReady(): void {
    if (!this.enabled || this.zipReadyCooldownSec > 0) return;
    this.zipReadyCooldownSec = ZIP_READY_COOLDOWN_SEC;
    this.emitNow('right', 0.24, 35);
  }

  /** Gentle double-pulse on both hands when landing in a new walking section after a Floss Zip crossing. */
  pulseCrossing(reducedMotion = false): void {
    if (!this.enabled) return;
    if (reducedMotion) {
      this.emitNow('both', 0.19, 42);
      return;
    }
    this.emitNow('both', 0.3, 25);
    this.enqueue(0.09, 'both', 0.3, 25);
  }

  /** Crisp UI confirmation tap (settings / victory button). */
  pulseUiTap(): void {
    if (!this.enabled) return;
    this.emitNow('right', 0.28, 30);
  }

  /** Gentle warm two-hand squeeze during the Starlight Sparkle's ending hug. */
  pulseHugSqueeze(): void {
    if (!this.enabled) return;
    this.emitNow('both', 0.28, 180);
  }

  /** Light haptic tick when scattering the Starlight Sparkle's stardust in the Victory Sanctuary. */
  pulseStardustTick(): void {
    if (!this.enabled) return;
    this.emitNow('right', 0.15, 20);
  }

  /** F2: light tactile tick on each completed hand brush stroke. */
  pulseStroke(): void {
    if (!this.enabled) return;
    this.emitNow('right', 0.18, 18);
  }

  /** F5: crisp single tactile pop when a dirty patch finishes cleaning. */
  pulsePatch(): void {
    if (!this.enabled) return;
    this.emitNow('right', 0.28, 28);
  }

  /** Clears queued pulses and resets timers on pause, exit, or city remount. */
  reset(): void {
    this.clearQueue();
    this.scrubTimerSec = 0;
    this.zipReadyCooldownSec = 0;
  }

  private clearQueue(): void {
    for (let i = 0; i < QUEUE_CAP; i++) this.queue[i].active = false;
  }

  private enqueue(delaySec: number, hand: HapticHand, strength: number, durationMs: number): void {
    for (let i = 0; i < QUEUE_CAP; i++) {
      const q = this.queue[i];
      if (!q.active) {
        q.active = true;
        q.delaySec = delaySec;
        q.hand = hand;
        q.strength = strength;
        q.durationMs = durationMs;
        return;
      }
    }
  }

  private emitNow(hand: HapticHand, strength: number, durationMs: number): void {
    if (hand === 'left' || hand === 'both') fireOnPad(this.leftPad, strength, durationMs);
    // In one-handed mode the drive and tool can be routed to the same actuator.
    if (hand === 'right' || (hand === 'both' && this.leftPad !== this.rightPad)) fireOnPad(this.rightPad, strength, durationMs);
  }
}
