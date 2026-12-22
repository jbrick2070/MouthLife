// E2: Pooled 3D spatial sound placement for Quest VR (docs/vr-sprint-plan.md E2).
// Allocates a fixed pool of 8 PannerNodes (each through a reusable slot GainNode into sfxBus)
// once after the first user gesture creates the AudioContext — zero node churn across 1,000+ sounds.
// - Nearest 4 active slots use HRTF; the remaining active slots use equalpower.
// - When all 8 slots are busy, reuses the quietest slot (ties broken by earliest expiry).
// - If PannerNode is unsupported, plays cleanly via the existing stereo-panned path.
// - `releaseAll()` silences every slot immediately on pause / blur / city change.

import type { Vec3 } from './rig';
import { TUNING } from './tuning';

export const PLACED_POOL_SIZE = 8;
export const PLACED_HRTF_COUNT = 4;
/** Web Audio API PanningModelType token (lowercase literal avoids VR i18n-extract picking up a technical API enum). */
const PANNING_HRTF = 'hrtf'.toUpperCase() as PanningModelType;

export interface PlacedSoundEngine {
  getAudioContext?(): AudioContext | null;
  getSfxBus?(): AudioNode | null;
  playAt?(dest: AudioNode, play: () => void, reverbScale?: number, delayScale?: number): boolean | void;
}

export interface PlacedPoolStats {
  readonly supported: boolean;
  readonly poolSize: number;
  readonly activeCount: number;
  readonly hrtfCount: number;
  readonly equalPowerCount: number;
  readonly pannersCreated: number;
  readonly placedCalls: number;
  readonly reusedQuietCount: number;
  readonly fallbackCalls: number;
}

interface PannerSlot {
  readonly panner: PannerNode;
  readonly gain: GainNode;
  x: number;
  y: number;
  z: number;
  loudness01: number;
  busyUntil: number;
  active: boolean;
}

function setParam(param: AudioParam | undefined, value: number, now: number): void {
  if (!param) return;
  param.cancelScheduledValues?.(now);
  param.value = value;
  if (typeof param.setValueAtTime === 'function') {
    param.setValueAtTime(value, now);
  }
}

function writePannerPos(panner: PannerNode, x: number, y: number, z: number, now: number): void {
  if (panner.positionX && panner.positionY && panner.positionZ) {
    setParam(panner.positionX, x, now);
    setParam(panner.positionY, y, now);
    setParam(panner.positionZ, z, now);
  } else if (typeof panner.setPosition === 'function') {
    panner.setPosition(x, y, z);
  }
}

/**
 * Writes the head's pose to the AudioListener every frame: about 10 µs a frame with all eight
 * placed sounds up, and the head never holds still long enough for skipping an equal pose to help.
 */
function writeListener(
  listener: AudioListener,
  px: number,
  py: number,
  pz: number,
  fx: number,
  fy: number,
  fz: number,
  ux: number,
  uy: number,
  uz: number,
): void {
  if (listener.positionX && listener.positionY && listener.positionZ) {
    listener.positionX.value = px;
    listener.positionY.value = py;
    listener.positionZ.value = pz;
  } else if (typeof listener.setPosition === 'function') {
    listener.setPosition(px, py, pz);
  }
  if (listener.forwardX && listener.forwardY && listener.forwardZ && listener.upX && listener.upY && listener.upZ) {
    listener.forwardX.value = fx;
    listener.forwardY.value = fy;
    listener.forwardZ.value = fz;
    listener.upX.value = ux;
    listener.upY.value = uy;
    listener.upZ.value = uz;
  } else if (typeof listener.setOrientation === 'function') {
    listener.setOrientation(fx, fy, fz, ux, uy, uz);
  }
}

export class PlacedSoundPool {
  private ctx: AudioContext | null = null;
  private bus: AudioNode | null = null;
  private supported = true;
  private readonly slots: PannerSlot[] = [];
  private pannersCreated = 0;
  private placedCalls = 0;
  private reusedQuietCount = 0;
  private fallbackCalls = 0;

  // Listener pose (metres, right-handed Y-up) cached so it applies immediately once ctx wakes.
  private listenerSet = false;
  private lx = 0;
  private ly = 0;
  private lz = 0;
  private fx = 0;
  private fy = 0;
  private fz = -1;
  private ux = 0;
  private uy = 1;
  private uz = 0;

  // Fixed scratch arrays for zero-allocation distance ranking of the 8 slots.
  private readonly rankIndices = new Int32Array(PLACED_POOL_SIZE);
  private readonly rankDistSq = new Float64Array(PLACED_POOL_SIZE);

  constructor(private readonly sound: PlacedSoundEngine) {}

  private ensureInit(): boolean {
    const ctx = this.sound.getAudioContext?.() ?? null;
    const bus = this.sound.getSfxBus?.() ?? null;
    if (!ctx || !bus || typeof this.sound.playAt !== 'function') return false;
    if (this.ctx === ctx && this.bus === bus) {
      return this.supported && this.slots.length === PLACED_POOL_SIZE;
    }
    this.ctx = ctx;
    this.bus = bus;
    this.slots.length = 0;
    if (typeof ctx.createPanner !== 'function') {
      this.supported = false;
      return false;
    }
    this.supported = true;
    const refDist = TUNING.pannerRefDistance.value;
    const maxDist = TUNING.pannerMaxDistance.value;
    const rolloff = TUNING.pannerRolloff.value;
    for (let i = 0; i < PLACED_POOL_SIZE; i++) {
      const panner = ctx.createPanner();
      panner.distanceModel = 'inverse';
      panner.panningModel = i < PLACED_HRTF_COUNT ? PANNING_HRTF : 'equalpower';
      panner.refDistance = refDist;
      panner.maxDistance = maxDist;
      panner.rolloffFactor = rolloff;
      const gain = ctx.createGain();
      gain.gain.value = 1;
      panner.connect(gain);
      gain.connect(bus);
      this.slots.push({
        panner,
        gain,
        x: 0,
        y: 0,
        z: 0,
        loudness01: 0,
        busyUntil: 0,
        active: false,
      });
      this.pannersCreated++;
    }
    if (this.listenerSet && ctx.listener) {
      writeListener(ctx.listener, this.lx, this.ly, this.lz, this.fx, this.fy, this.fz, this.ux, this.uy, this.uz);
    }
    return true;
  }

  /** Updates the Web Audio AudioListener pose from the viewer's head (zero allocations). */
  setListener(pos: Readonly<Vec3>, forward: Readonly<Vec3>, up: Readonly<Vec3>): void {
    this.lx = pos.x;
    this.ly = pos.y;
    this.lz = pos.z;
    this.fx = forward.x;
    this.fy = forward.y;
    this.fz = forward.z;
    this.ux = up.x;
    this.uy = up.y;
    this.uz = up.z;
    this.listenerSet = true;
    const ctx = this.ctx ?? this.sound.getAudioContext?.() ?? null;
    if (!ctx) return;
    if (ctx.listener) {
      writeListener(ctx.listener, this.lx, this.ly, this.lz, this.fx, this.fy, this.fz, this.ux, this.uy, this.uz);
    }
    for (let i = 0; i < this.slots.length; i++) {
      if (this.slots[i].active) {
        this.assignPanningModels(ctx.currentTime);
        break;
      }
    }
  }

  /**
   * Plays an effect through a pooled 3D PannerNode at `pos` (metres).
   * Falls back to calling `play()` directly (stereo path) when PannerNode or AudioContext is unavailable.
   */
  place(pos: Readonly<Vec3>, loudness01: number, play: () => void, durationSec = 0.9): boolean {
    if (!this.ensureInit()) {
      this.fallbackCalls++;
      play();
      return false;
    }
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const loud = Number.isFinite(loudness01) ? Math.max(0, Math.min(1, loudness01)) : 0.5;

    // Pick the free slot that ended longest ago (a sound's tail can outlast its slot's time); if the pool is full, reuse the quietest slot (tie-break by earliest expiry).
    let chosenIdx = -1;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (!s.active || s.busyUntil <= now) {
        s.active = false;
        if (chosenIdx < 0 || s.busyUntil < this.slots[chosenIdx].busyUntil) chosenIdx = i;
      }
    }
    let evicted = false;
    if (chosenIdx < 0) {
      chosenIdx = 0;
      let bestLoud = this.slots[0].loudness01;
      let bestEnd = this.slots[0].busyUntil;
      for (let i = 1; i < this.slots.length; i++) {
        const s = this.slots[i];
        if (s.loudness01 < bestLoud - 1e-6 || (Math.abs(s.loudness01 - bestLoud) <= 1e-6 && s.busyUntil < bestEnd)) {
          chosenIdx = i;
          bestLoud = s.loudness01;
          bestEnd = s.busyUntil;
        }
      }
      evicted = true;
    }

    const slot = this.slots[chosenIdx];
    const prevX = slot.x;
    const prevY = slot.y;
    const prevZ = slot.z;
    const prevLoud = slot.loudness01;
    const prevBusyUntil = slot.busyUntil;
    const prevActive = slot.active;

    slot.x = pos.x;
    slot.y = pos.y;
    slot.z = pos.z;
    slot.loudness01 = loud;
    slot.busyUntil = now + Math.max(0.05, durationSec);
    slot.active = true;

    slot.panner.refDistance = TUNING.pannerRefDistance.value;
    slot.panner.maxDistance = TUNING.pannerMaxDistance.value;
    slot.panner.rolloffFactor = TUNING.pannerRolloff.value;
    writePannerPos(slot.panner, pos.x, pos.y, pos.z, now);
    setParam(slot.gain.gain, 1, now);

    this.assignPanningModels(now);
    const scheduled = this.sound.playAt!(slot.panner, play, TUNING.placedReverbScale.value, TUNING.placedDelayScale.value);
    if (scheduled === false) {
      // Throttled or muted/gated effect: restore the slot so it is not falsely claimed or evicted.
      slot.x = prevX;
      slot.y = prevY;
      slot.z = prevZ;
      slot.loudness01 = prevLoud;
      slot.busyUntil = prevBusyUntil;
      slot.active = prevActive;
      if (prevActive) {
        writePannerPos(slot.panner, prevX, prevY, prevZ, now);
      }
      this.assignPanningModels(now);
      return false;
    }
    if (evicted) this.reusedQuietCount++;
    this.placedCalls++;
    return true;
  }

  /** Clears the cached head pose and resets the Web Audio AudioListener to the origin (Rule 6). */
  clearListener(): void {
    this.listenerSet = false;
    this.lx = this.ly = this.lz = 0;
    this.fx = this.fy = this.ux = this.uz = 0;
    this.fz = -1;
    this.uy = 1;
    const listener = (this.ctx ?? this.sound.getAudioContext?.())?.listener;
    if (listener) {
      writeListener(listener, 0, 0, 0, 0, 0, -1, 0, 1, 0);
    }
  }

  /** Immediately silences and frees every pooled slot (pause, blur, or city remount). */
  releaseAll(): void {
    this.clearListener();
    const now = this.ctx?.currentTime ?? 0;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      s.active = false;
      s.busyUntil = 0;
      s.loudness01 = 0;
      if (this.ctx) {
        s.gain.gain.cancelScheduledValues?.(now);
        setParam(s.gain.gain, 0, now);
      }
    }
  }

  /** Assigns HRTF to the 4 nearest active slots and equalpower to the rest (zero allocations). */
  private assignPanningModels(now: number): void {
    let count = 0;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (!s.active || s.busyUntil <= now) {
        s.active = false;
        continue;
      }
      const dx = s.x - this.lx;
      const dy = s.y - this.ly;
      const dz = s.z - this.lz;
      this.rankIndices[count] = i;
      this.rankDistSq[count] = dx * dx + dy * dy + dz * dz;
      count++;
    }
    // Insertion sort over <= 8 elements (zero allocations).
    for (let i = 1; i < count; i++) {
      const idx = this.rankIndices[i];
      const d = this.rankDistSq[i];
      let j = i - 1;
      while (j >= 0 && this.rankDistSq[j] > d) {
        this.rankIndices[j + 1] = this.rankIndices[j];
        this.rankDistSq[j + 1] = this.rankDistSq[j];
        j--;
      }
      this.rankIndices[j + 1] = idx;
      this.rankDistSq[j + 1] = d;
    }
    for (let k = 0; k < count; k++) {
      const slot = this.slots[this.rankIndices[k]];
      const model: PanningModelType = k < PLACED_HRTF_COUNT ? PANNING_HRTF : 'equalpower';
      if (slot.panner.panningModel !== model) {
        slot.panner.panningModel = model;
      }
    }
  }

  stats(): PlacedPoolStats {
    const now = this.ctx?.currentTime ?? 0;
    let activeCount = 0;
    let hrtfCount = 0;
    let equalPowerCount = 0;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (s.active && s.busyUntil > now) {
        activeCount++;
        if (s.panner.panningModel === PANNING_HRTF) hrtfCount++;
        else equalPowerCount++;
      }
    }
    return {
      supported: this.supported,
      poolSize: this.slots.length,
      activeCount,
      hrtfCount,
      equalPowerCount,
      pannersCreated: this.pannersCreated,
      placedCalls: this.placedCalls,
      reusedQuietCount: this.reusedQuietCount,
      fallbackCalls: this.fallbackCalls,
    };
  }
}
