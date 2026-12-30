/**
 * The flight that opens a city's ending: like a bird, close round its landmarks (owner 2026-12-18: "start with a real
 * close-up of the cities", "snaking through them zigzag", "somewhat of a 360 for each building, maybe 270").
 *
 * Each landmark has a circle round it, and each circle touches the next: the camera goes most of the way round one,
 * crosses over where they touch, and goes round the next the other way, climbing past the rooftops and diving to skim the
 * water as it goes (a zig-zag up and down as well as side to side). It looks at the landmark, and ahead where it
 * crosses over. The rest of the city's 3D models stand round about, so there is city on every side. This is a city of
 * its own, in front of the skyline, with nothing drawn in it; the flight ends toward the skyline, where the show goes
 * on as before. The ship leads, and the lights come on as it arrives.
 *
 * The show's own clock does not move (FINALE_TIMES, shared with the VR edition): the flight starts `lead` seconds
 * before it. Without the models there is no flight and no lead.
 *
 * The checked twin of native-apple/Sources/MouthLifeCore/Config/FinaleTour.swift. Pure functions, no three.js.
 */
import type { Vec3 } from './finale3d';
import { smooth01, type FinaleNote } from './cityFinale';
import { tallness, type FinaleLens } from './finaleFraming';
import type { TourCity } from './finaleTourCities';

export { FINALE_TOURS, type TourCity, type TourScenery, type TourStop } from './finaleTourCities';

export const TOUR = {
  /** Seconds round each landmark, and how far round it goes (degrees). */
  perStop: 4.6,
  sweepDeg: 250,
  /** Less for the last, which leaves the others beside and behind the way out to the skyline. */
  lastSweepDeg: 190,
  /** Show time when the last circle ends and the flight goes on toward the skyline... */
  arcsEnd: 5.9,
  /** ...handing over to the hero shot between these times. */
  handOver: [5.2, 7],
  /** Where the last circle ends (world x and z), heading for the skyline. */
  exit: [20, 31],
  /** Its height there, and the height it looks at. */
  exitY: [4.6, 4.4],
  /** The share of a circle over which the camera turns to the landmark, and away from it again. */
  turnIn: 0.3,
  turnOut: 0.2,
  /** The share of a circle over which the ship comes in from where the circles touch, and goes out to there again. */
  crossing: 0.3,
  /** Everything is eased over this many seconds either side. */
  ease: 0.45,
  /** How far it leans into a turn (degrees). */
  bankDeg: 6,
  /** How bright the sky is as the flight starts and as it ends. */
  sky: [0.72, 1],
  /** The lens up and down, on a wide screen and on a phone held upright (degrees). */
  fov: [50, 66],
  /**
   * On a phone held upright the picture moves up by this share of its height between the landmarks, and by each
   * landmark's own `lift` round it: the low ones stood under an empty sky.
   */
  crossingLift: 0.1,
  /** A landmark lights up this long before the camera comes to it. */
  lightLead: 2.8,
  /** The ship: seconds ahead of the camera, its share of the circle's radius, below the camera, its size, and how low it may go. */
  ship: { ahead: 0.24, inward: 0.68, below: 0.75, scale: 0.34, lowest: 0.5 },
} as const;

const RAD = Math.PI / 180;

/** One landmark's circle: its middle, where the camera comes onto it (degrees round from +z to +x) and which way it goes. */
export interface TourCircle {
  x: number;
  z: number;
  radius: number;
  from: number;
  way: 1 | -1;
  /** How far round it goes (degrees). */
  sweep: number;
}

export interface TourPlan {
  readonly city: TourCity;
  readonly circles: readonly TourCircle[];
  /** Show time when the flight starts (negative). */
  readonly start: number;
  /** `[x, z, at]`: the show time when the lights come on at a place is `x * px + z * pz + at`. */
  readonly light: readonly [number, number, number];
}

/** How long before the show's own clock a flight round `stops` landmarks starts. */
export function tourLead(stops: number): number {
  return stops * TOUR.perStop - TOUR.arcsEnd;
}

/** The circles of a city's flight, each touching the next, turned and moved so that the last ends at `TOUR.exit`. */
export function tourPlan(city: TourCity): TourPlan {
  const raw: TourCircle[] = [];
  let x = 0;
  let z = 0;
  let from = 0;
  let way: 1 | -1 = city.firstWay;
  city.stops.forEach((stop, i) => {
    const sweep = i === city.stops.length - 1 ? TOUR.lastSweepDeg : TOUR.sweepDeg;
    raw.push({ x, z, radius: stop.radius, from, way, sweep });
    const out = from + way * sweep;
    const reach = stop.radius + (city.stops[i + 1]?.radius ?? 0);
    x += reach * Math.sin(out * RAD);
    z += reach * Math.cos(out * RAD);
    from = out + 180 * way;
    way = way === 1 ? -1 : 1;
  });
  // (x, z) is now where the last circle ends; there the camera heads along the circle
  const last = raw[raw.length - 1];
  const heading = last.from + last.way * (last.sweep + 90);
  const turn = 180 - heading;
  const s = Math.sin(turn * RAD);
  const c = Math.cos(turn * RAD);
  const circles = raw.map((o) => {
    const dx = o.x - x;
    const dz = o.z - z;
    return { ...o, x: TOUR.exit[0] + dx * c + dz * s, z: TOUR.exit[1] - dx * s + dz * c, from: o.from + turn };
  });
  const start = -tourLead(circles.length);
  // the lights: a straight front that moves from the first landmark to the last in step with the camera
  const a = circles[0];
  const b = circles[circles.length - 1];
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const perUnit = (TOUR.perStop * (circles.length - 1)) / Math.max(1e-6, dx * dx + dz * dz);
  const light: [number, number, number] = [dx * perUnit, dz * perUnit, 0];
  light[2] = start - TOUR.lightLead + 0.6 - (a.x * light[0] + a.z * light[1]);
  return { city, circles, start, light };
}

/** How a landmark is turned: its front to the middle of the camera's way round it (degrees). */
export function tourStopTurn(plan: TourPlan, i: number): number {
  const o = plan.circles[i];
  return o.from + (o.way * o.sweep) / 2;
}

/** The camera before easing: its place, the way it faces (degrees, unwrapped), its lean, and the heights. */
interface TourRaw {
  x: number;
  z: number;
  face: number;
  lean: number;
  y: number;
  lookY: number;
  /** How far ahead it looks. */
  reach: number;
  /** How far the picture moves up on a phone held upright, as a share of its height. */
  lift: number;
}

/**
 * `inward`: the share of the circle's radius (the ship flies inside the camera). Where two circles touch it is out on
 * the circle itself: that is the only place both have, and staying inside it jumped from one circle into the next.
 */
function tourRaw(plan: TourPlan, t: number, inward: number, out: TourRaw): TourRaw {
  const { circles, city } = plan;
  const n = circles.length;
  const along = (t - plan.start) / TOUR.perStop;
  const i = Math.min(n - 1, Math.max(0, Math.floor(along)));
  const u = along - i;
  const o = circles[i];
  const turned = o.from + o.way * o.sweep * Math.min(1, u);
  const edge = Math.min(i === 0 ? 1 : u / TOUR.crossing, (1 - u) / TOUR.crossing);
  const r = o.radius * mix(1, inward, smooth01(edge));
  const s = Math.sin(turned * RAD);
  const c = Math.cos(turned * RAD);
  out.x = o.x + r * s;
  out.z = o.z + r * c;
  const past = Math.max(0, u - 1);
  if (past > 0) {
    // the way out: straight on, at the speed it had
    const go = past * o.sweep * RAD * o.radius * o.way;
    out.x = o.x + o.radius * s + go * c;
    out.z = o.z + o.radius * c - go * s;
  }
  // 1: facing the landmark, 0: facing the way it flies. The first one is faced from the start.
  const toward = i === 0 ? 1 : Math.min(1, Math.max(0, u / TOUR.turnIn));
  const away = Math.min(1, Math.max(0, (1 - u) / TOUR.turnOut));
  const facing = Math.min(toward, away);
  out.face = turned + 90 * o.way * (1 + facing);
  out.lean = o.way * TOUR.bankDeg * facing;
  out.reach = o.radius;
  // the heights: at the start, the middle and the end of each circle
  const stop = city.stops[i];
  const next = city.stops[i + 1];
  const half = u < 0.5;
  const k = smooth01(half ? u * 2 : u * 2 - 1);
  const endY = next ? next.camY[0] : TOUR.exitY[0];
  const endLook = next ? (next.camY[0] + next.lookY) / 2 : TOUR.exitY[1];
  const startLook = i === 0 ? stop.lookY : (stop.camY[0] + stop.lookY) / 2;
  out.y = half ? mix(stop.camY[0], stop.camY[1], k) : mix(stop.camY[1], endY, k);
  out.lookY = half ? mix(startLook, stop.lookY, k) : mix(stop.lookY, endLook, k);
  const lift = stop.lift ?? 0;
  out.lift = half ? mix(i === 0 ? lift : TOUR.crossingLift, lift, k) : mix(lift, TOUR.crossingLift, k);
  return out;
}

function mix(a: number, b: number, k: number): number {
  return a + (b - a) * k;
}

const EASE_STEPS = 12;

/** Where the camera is at show time `t`, what it looks at, its lean (degrees) and its lens on this screen. */
export interface TourShot {
  pos: Vec3;
  target: Vec3;
  roll: number;
  fov: number;
}

export function tourShot(
  plan: TourPlan,
  t: number,
  aspect: number,
  reducedMotion: boolean,
  out: TourShot = { pos: [0, 0, 0], target: [0, 0, 0], roll: 0, fov: 0 }
): TourShot {
  const at = reducedMotion ? tourStill(plan, t) : t;
  const e = tourEased(plan, at, 1);
  out.pos[0] = e.x;
  out.pos[1] = e.y;
  out.pos[2] = e.z;
  out.target[0] = e.x + e.reach * Math.sin(e.face * RAD);
  out.target[1] = e.lookY;
  out.target[2] = e.z + e.reach * Math.cos(e.face * RAD);
  out.roll = reducedMotion ? 0 : e.lean;
  const tall = tallness(aspect);
  out.fov = mix(TOUR.fov[0], TOUR.fov[1], tall);
  out.target[1] -= e.lift * tall * 2 * Math.tan((out.fov * RAD) / 2) * e.reach;
  return out;
}

/** The flight, eased: the mean of moments round about. */
function tourEased(plan: TourPlan, t: number, inward: number): TourRaw {
  const sum: TourRaw = { x: 0, z: 0, face: 0, lean: 0, y: 0, lookY: 0, reach: 0, lift: 0 };
  const raw: TourRaw = { x: 0, z: 0, face: 0, lean: 0, y: 0, lookY: 0, reach: 0, lift: 0 };
  let total = 0;
  for (let k = -EASE_STEPS; k <= EASE_STEPS; k++) {
    const w = EASE_STEPS + 1 - Math.abs(k);
    tourRaw(plan, t + (k / EASE_STEPS) * TOUR.ease, inward, raw);
    sum.x += raw.x * w;
    sum.z += raw.z * w;
    sum.face += raw.face * w;
    sum.lean += raw.lean * w;
    sum.y += raw.y * w;
    sum.lookY += raw.lookY * w;
    sum.reach += raw.reach * w;
    sum.lift += raw.lift * w;
    total += w;
  }
  sum.x /= total;
  sum.z /= total;
  sum.face /= total;
  sum.lean /= total;
  sum.y /= total;
  sum.lookY /= total;
  sum.reach /= total;
  sum.lift /= total;
  return sum;
}

/** Under Reduce Motion the camera does not fly: it cuts, from one side of each landmark to the other. */
const TOUR_STILLS = [0.36, 0.64] as const;
export function tourStill(plan: TourPlan, t: number): number {
  const along = Math.max(0, (t - plan.start) / TOUR.perStop);
  const i = Math.min(plan.circles.length - 1, Math.floor(along));
  return plan.start + (i + TOUR_STILLS[along - i < 0.5 ? 0 : 1]) * TOUR.perStop;
}

/** How much of the camera is still the flight's: 1 until it hands over to the hero shot, then 0. */
export function tourShare(t: number, reducedMotion: boolean): number {
  const [from, to] = TOUR.handOver;
  if (reducedMotion) return t < from ? 1 : 0;
  return 1 - smooth01((t - from) / (to - from));
}

/** The way from one place to another: round from +z to +x, and up (radians). */
function facing(from: Readonly<Vec3>, to: Readonly<Vec3>): [number, number] {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  return [Math.atan2(dx, dz), Math.atan2(to[1] - from[1], Math.hypot(dx, dz))];
}

/**
 * The flight's shot handing over to the show's `lens`, in place: the places and the lenses mixed, and the way they face
 * turned from one to the other the short way round. `k`: how much is still the flight's (tourShare).
 */
export function tourHandOver(shot: TourShot, lens: Readonly<FinaleLens>, k: number): TourShot {
  const [yawA, pitchA] = facing(lens.pos, lens.target);
  const [yawB, pitchB] = facing(shot.pos, shot.target);
  let swing = yawB - yawA;
  swing -= Math.round(swing / (Math.PI * 2)) * Math.PI * 2;
  const yaw = yawA + swing * k;
  const pitch = mix(pitchA, pitchB, k);
  for (let i = 0; i < 3; i++) shot.pos[i] = mix(lens.pos[i], shot.pos[i], k);
  shot.target[0] = shot.pos[0] + Math.sin(yaw) * Math.cos(pitch);
  shot.target[1] = shot.pos[1] + Math.sin(pitch);
  shot.target[2] = shot.pos[2] + Math.cos(yaw) * Math.cos(pitch);
  shot.fov = mix(lens.fov, shot.fov, k);
  shot.roll *= k;
  return shot;
}

/** How bright the sky is over the flight (its own wave of light only comes with the show), or -1 once it is over. */
export function tourSky(plan: TourPlan, t: number): number {
  const [from, to] = TOUR.handOver;
  if (t >= to) return -1;
  return TOUR.sky[0] + (TOUR.sky[1] - TOUR.sky[0]) * smooth01((t - plan.start) / (from - plan.start));
}

/** The ship, ahead of the camera and inside its circle: its place, and the way it flies (degrees round from +z to +x). */
export function tourShip(plan: TourPlan, t: number): { pos: Vec3; heading: number } {
  const { ahead, inward, below, lowest } = TOUR.ship;
  const now = tourEased(plan, t + ahead, inward);
  const then = tourEased(plan, t + ahead + 0.1, inward);
  return {
    // levels off softly over the water
    pos: [now.x, lowest + Math.log1p(Math.exp((now.y - below - lowest) * 4)) / 4, now.z],
    heading: Math.atan2(then.x - now.x, then.z - now.z) / RAD,
  };
}

/** The chord under each landmark, in steps above the city's home note: home, sixth, fourth, fifth. */
const TOUR_CHORDS: readonly (readonly number[])[] = [
  [0, 7, 16],
  [-3, 4, 12],
  [-7, 5, 9],
  [-5, 7, 11],
];

/**
 * What is heard in the flight until the show's own music starts: a soft chord under each landmark, and a little run of
 * bells as its lights come on. `lead`: how long before the show's clock it starts.
 */
export function tourNotes(tonic: number, lead: number, reducedMotion: boolean): FinaleNote[] {
  const notes: FinaleNote[] = [];
  if (!reducedMotion) notes.push({ t: -lead + 0.1, voice: 'whoosh', midi: 0, dur: 1.6, vel: 0.5, pan: 0 });
  for (let i = 0; i * TOUR.perStop < lead; i++) {
    const at = -lead + i * TOUR.perStop;
    const chord = TOUR_CHORDS[i % TOUR_CHORDS.length];
    const left = Math.min(TOUR.perStop, -at);
    for (const [k, step] of chord.entries()) {
      notes.push({ t: at + 0.05, voice: 'pad', midi: tonic - 12 + step, dur: left + 0.3, vel: 0.26, pan: (k - 1) * 0.3 });
    }
    // the bells climb as the lights come on, a second before the camera is there
    for (let k = 0; k < 6; k++) {
      const t = at + 0.5 + k * 0.16;
      if (t < -0.1) notes.push({ t, voice: 'marimba', midi: tonic + 12 + chord[k % 3] + (k > 2 ? 12 : 0), dur: 0.5, vel: 0.3 + 0.03 * k, pan: (k - 2.5) * 0.16 });
    }
  }
  return notes.sort((a, b) => a.t - b.t);
}
