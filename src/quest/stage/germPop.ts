// A germ that has just been popped, in the cab. The game takes it off the street at once, so its model used
// to be gone from one frame to the next. Here its body stays for a quarter of a second: it swells, squashes
// flat and bursts into drops of jelly. Only the drawing: the score, the street and the other germs know
// nothing of it, and it throws no shadow. germLook.ts draws it with the light germ model.
import { MAX_MUTANS_GLOBAL } from '../../config/gameConfig';
import type { EntityBatchRenderer } from '../../engine/render/EntityBatchRenderer';
import { germBurst } from './bursts';

/** At most this many bodies at once (a sealed zone can pop a whole street of germs): the ones nearest the eye. */
export const GERM_POP_CAP = 4;
/** Seconds into a pop when the germ is at its biggest, when the drops fly, when it lies flat, and when it is gone. */
export const GERM_POP = { swollen: 0.08, burst: 0.12, flat: 0.15, gone: 0.26 } as const;
/** Under Reduce Motion a popped germ only shrinks away, in this time (seconds). */
export const GERM_POP_STILL_SEC = 0.2;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A popping germ's shape, as shares of its living size, and how thin its jelly is stretched (0 to 1: light comes through). */
export interface GermPopShape {
  wide: number;
  high: number;
  deep: number;
  thin: number;
}

/** The shape `ageSec` after the pop. Its height is 0 once it is gone. */
export function germPopShape(ageSec: number, still: boolean, out: GermPopShape): GermPopShape {
  if (still) {
    out.wide = out.high = out.deep = 1 - smooth(0, GERM_POP_STILL_SEC, ageSec);
    out.thin = 0;
    return out;
  }
  const swell = smooth(0, GERM_POP.swollen, ageSec);
  const flat = smooth(GERM_POP.swollen, GERM_POP.flat, ageSec);
  const gone = smooth(GERM_POP.flat, GERM_POP.gone, ageSec);
  // Up like a balloon, then down to a third of its height; what is left when the drops have flown sinks away.
  out.high = (1 + 0.28 * swell) * (1 - 0.72 * flat) * (1 - gone);
  out.wide = (1 + 0.2 * swell + 0.22 * flat) * (1 - 0.45 * gone);
  // A germ is a wheel half as deep as it is wide: flat, it is nearly round.
  out.deep = (1 + 0.55 * swell + 0.75 * flat) * (1 - 0.45 * gone);
  out.thin = swell * (1 - flat);
  return out;
}

/** One body on its way out. */
export interface GermPopBody {
  live: boolean;
  /** Popped since the last drawn frame: that frame still shows it as it was. */
  fresh: boolean;
  burst: boolean;
  x: number;
  z: number;
  yaw: number;
  roll: number;
  age: number;
  /** How far from the eye it was popped (metres), and the way from the eye to it (a unit step). */
  distM: number;
  awayX: number;
  awayZ: number;
}

/** The drops of a germ that lost its body to a nearer one before it burst: where it stood. */
interface OwedDrops {
  x: number;
  z: number;
  awayX: number;
  awayZ: number;
}
/** Every germ in the street popped at once, but for the bodies that stay. */
const OWED_CAP = MAX_MUTANS_GLOBAL - GERM_POP_CAP;

/** The fixed pool of bodies. Allocates nothing after it is made. */
export class GermPops {
  /** Thrown at the next step: `take` promised these germs a body, so nothing else throws their drops. */
  private readonly owed: readonly OwedDrops[] = Array.from({ length: OWED_CAP }, () => ({ x: 0, z: 0, awayX: 0, awayZ: 0 }));
  private owedCount = 0;
  readonly bodies: readonly GermPopBody[] = Array.from({ length: GERM_POP_CAP }, () => ({ live: false, fresh: false, burst: false, x: 0, z: 0, yaw: 0, roll: 0, age: 0, distM: 0, awayX: 0, awayZ: 0 }));

  /**
   * Takes a popped germ's body, standing as it last stood. False if four nearer ones are still popping. With no
   * body free it takes the farthest one's, and that germ, if it had not burst yet, bursts at the next step.
   */
  take(x: number, z: number, yaw: number, roll: number, distM: number, awayX: number, awayZ: number): boolean {
    let slot: GermPopBody | null = null;
    for (let i = 0; i < GERM_POP_CAP; i++) {
      const b = this.bodies[i];
      if (!b.live) {
        slot = b;
        break;
      }
      if (b.distM > distM && (!slot || b.distM > slot.distM)) slot = b;
    }
    if (!slot) return false;
    if (slot.live && !slot.burst && this.owedCount < OWED_CAP) {
      const o = this.owed[this.owedCount++];
      o.x = slot.x;
      o.z = slot.z;
      o.awayX = slot.awayX;
      o.awayZ = slot.awayZ;
    }
    slot.live = true;
    slot.fresh = true;
    slot.burst = false;
    slot.x = x;
    slot.z = z;
    slot.yaw = yaw;
    slot.roll = roll;
    slot.age = 0;
    slot.distM = distM;
    slot.awayX = awayX;
    slot.awayZ = awayZ;
    return true;
  }

  /** Moves the pops on, before the sparks' own update, so the drops are drawn in the frame they fly. */
  step(dt: number, still: boolean, fx: EntityBatchRenderer, ground: (x: number, z: number) => number): void {
    // Under Reduce Motion the pop itself has thrown them (germLook.ts, popGerm).
    for (let i = 0; i < this.owedCount && !still; i++) {
      const o = this.owed[i];
      germBurst(fx, o.x, ground(o.x, o.z), o.z, o.awayX, o.awayZ);
    }
    this.owedCount = 0;
    for (let i = 0; i < GERM_POP_CAP; i++) {
      const b = this.bodies[i];
      if (!b.live) continue;
      if (b.fresh) {
        b.fresh = false;
        continue;
      }
      b.age += dt;
      if (!b.burst && !still && b.age >= GERM_POP.burst) {
        b.burst = true;
        germBurst(fx, b.x, ground(b.x, b.z), b.z, b.awayX, b.awayZ);
      }
      if (b.age >= (still ? GERM_POP_STILL_SEC : GERM_POP.gone)) b.live = false;
    }
  }

  clear(): void {
    this.owedCount = 0;
    for (let i = 0; i < GERM_POP_CAP; i++) this.bodies[i].live = false;
  }
}
