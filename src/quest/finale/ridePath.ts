// The VR ending ride's route (pure: no DOM, no three.js, no WebXR). The player sits in HYDRA-1 and
// flies over dark water, between the city's buildings, up over the roofs, through the city's sign, up
// the crystal mountain and down the tunnel of rings of teeth to the next city.
//
// The route is a list of places with times. Smooth cubic curves (continuous speed and acceleration)
// join them, starting and ending at rest. The view only ever turns left and right: it never tips or
// rolls. RIDE_COMFORT holds the limits, and tests/questRidePath.test.ts samples the whole route
// against them.

export interface RidePose {
  x: number;
  y: number;
  z: number;
  /** Radians about +y; 0 faces -z, positive turns left. */
  yaw: number;
  /** Metres a second, for the comfort vignette. */
  speed: number;
}

export interface RideKey {
  /** Seconds on the ending's shared clock (FINALE_TIMES up to 28 s, then the VR ring flight). */
  readonly t: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Degrees; positive turns left. */
  readonly yaw: number;
}

/** The most the ride may ever do (metres and seconds; yaw in degrees a second). */
export const RIDE_COMFORT = { maxSpeed: 12.5, maxAccel: 3.6, maxYawRate: 15, maxRingsPerSec: 3 } as const;

/** The flight down the rings of teeth, after the shared show's last moment at 28 s. */
export const RING_FLIGHT = { firstZ: -188, count: 12, start: 28, end: 33.5, arrive: 36, spacing: 5, radius: 4 } as const;

/** How long the city ending lasts: the flight runs on through the rings, the still views end with the show. */
export const RIDE_END_SEC = RING_FLIGHT.arrive;

/** The still views' places along the route, as the route's own times: where the eye stands from `from` seconds on. */
export const RIDE_STILLS: readonly { from: number; at: number }[] = [
  { from: 0, at: 1.5 },
  { from: 5, at: 7.2 },
  { from: 9, at: 10 },
  { from: 13.5, at: 15.5 },
  { from: 21.4, at: 22 },
  { from: 25.8, at: 27 },
];

/** When the route passes each ring of teeth (seconds). */
export function ringTimes(path: RidePath, firstZ: number, count: number): number[] {
  const at: RidePose = { x: 0, y: 0, z: 0, yaw: 0, speed: 0 };
  return Array.from({ length: count }, (_, k) => {
    const z = firstZ - k * RING_FLIGHT.spacing;
    let lo = 20;
    let hi = path.duration;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (path.at(mid, at).z > z) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  });
}

/** Every city's route: through the city's great gate (about 5.5 s), past its tallest landmark (about 8 s), then up. */
export const CITY_RIDE: readonly RideKey[] = [
  { t: 0, x: 0, y: 3, z: 0, yaw: 0 },
  { t: 2.5, x: 0, y: 3.6, z: -9.5, yaw: 0 },
  { t: 5.5, x: 1, y: 11, z: -37.2, yaw: -6 },
  { t: 8, x: 3, y: 13, z: -60.9, yaw: -2 },
  { t: 10.5, x: 3, y: 19, z: -83, yaw: 6 },
  { t: 13.5, x: 0, y: 24, z: -106, yaw: 0 },
  { t: 16.5, x: 0, y: 23.5, z: -124, yaw: 0 },
  { t: 19.5, x: 0.1, y: 22, z: -134, yaw: 0 },
  { t: 22, x: -2.7, y: 22.3, z: -141, yaw: -8 },
  { t: 24, x: -7.6, y: 29.3, z: -152, yaw: -28 },
  { t: 26, x: -4.5, y: 38.8, z: -165.5, yaw: -12 },
  { t: 28, x: 0.2, y: 43, z: -186.4, yaw: 0 },
  { t: 30.75, x: 2.5, y: 41.9, z: -218, yaw: 4 },
  { t: 33.5, x: 0.5, y: 41.1, z: -249.2, yaw: 0 },
  { t: 36, x: 0, y: 41, z: -260, yaw: 0 },
];

/** Second derivatives of the C2 cubic through (t, v) that starts and ends at rest. */
function restingSpline(t: readonly number[], v: readonly number[]): Float64Array {
  const n = t.length;
  const diag = new Float64Array(n);
  const upper = new Float64Array(n);
  const rhs = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const before = i > 0 ? t[i] - t[i - 1] : 0;
    const after = i < n - 1 ? t[i + 1] - t[i] : 0;
    const slopeIn = i > 0 ? (v[i] - v[i - 1]) / before : 0;
    const slopeOut = i < n - 1 ? (v[i + 1] - v[i]) / after : 0;
    diag[i] = 2 * (before + after);
    upper[i] = after;
    rhs[i] = 6 * (slopeOut - slopeIn);
    if (i > 0) {
      const m = before / diag[i - 1];
      diag[i] -= m * upper[i - 1];
      rhs[i] -= m * rhs[i - 1];
    }
  }
  const out = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) out[i] = (rhs[i] - (i < n - 1 ? upper[i] * out[i + 1] : 0)) / diag[i];
  return out;
}

const AXES = ['x', 'y', 'z', 'yaw'] as const;

export class RidePath {
  readonly start: number;
  readonly duration: number;
  private readonly times: number[];
  private readonly values: number[][];
  private readonly bends: Float64Array[];

  constructor(keys: readonly RideKey[]) {
    if (keys.length < 2) throw new Error('ride: a route needs at least two places');
    this.times = keys.map((k) => k.t);
    for (let i = 1; i < keys.length; i++) if (!(this.times[i] > this.times[i - 1])) throw new Error(`ride: place ${i} is not later than the one before`);
    this.start = this.times[0];
    this.duration = this.times[keys.length - 1];
    this.values = AXES.map((a) => keys.map((k) => (a === 'yaw' ? (k.yaw * Math.PI) / 180 : k[a])));
    this.bends = this.values.map((v) => restingSpline(this.times, v));
  }

  /** The pose at `t` seconds (held at either end), written into `out` so a frame allocates nothing. */
  at(t: number, out: RidePose): RidePose {
    const ts = this.times;
    const time = Math.min(this.duration, Math.max(ts[0], t));
    let i = 0;
    while (i < ts.length - 2 && time > ts[i + 1]) i++;
    const h = ts[i + 1] - ts[i];
    const b = (time - ts[i]) / h;
    const a = 1 - b;
    let speedSq = 0;
    for (let k = 0; k < AXES.length; k++) {
      const v = this.values[k];
      const m = this.bends[k];
      out[AXES[k]] = a * v[i] + b * v[i + 1] + (((a * a * a - a) * m[i] + (b * b * b - b) * m[i + 1]) * h * h) / 6;
      if (k < 3) {
        const d = (v[i + 1] - v[i]) / h + (((1 - 3 * a * a) * m[i] + (3 * b * b - 1) * m[i + 1]) * h) / 6;
        speedSq += d * d;
      }
    }
    out.speed = Math.sqrt(speedSq);
    return out;
  }

  /** The moment the route reaches `z` (it only ever goes toward -z). */
  timeAtZ(z: number): number {
    const at: RidePose = { x: 0, y: 0, z: 0, yaw: 0, speed: 0 };
    let lo = this.start;
    let hi = this.duration;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (this.at(mid, at).z > z) lo = mid;
      else hi = mid;
    }
    return hi;
  }
}
