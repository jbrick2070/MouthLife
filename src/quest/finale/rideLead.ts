// The giant tooth, the prize of the ending's flight: it waits beside the route, then leads the way round
// the crystal mountain's shoulder and into the first ring of teeth, and is gone before the ship gets there.
// Pure numbers (no three.js).

import { smooth01 } from '../../config/cityFinale';
import { RidePath, type RidePose } from './ridePath';

/** Where it waits: the ship slows down here to look at it. `scale` is its height in metres. */
export const TOOTH = { x: 5.5, y: 20, z: -150, scale: 6.5 } as const;
/**
 * The way it leads, in ride seconds: 15 to 21 m ahead of the ship, in the middle of the view and just under
 * the title (FinalePlaques.ts), a little over the crystals; then through the first ring's middle.
 */
const WAY = new RidePath([
  { t: 20.4, x: TOOTH.x, y: TOOTH.y, z: TOOTH.z, yaw: 0 },
  { t: 21.5, x: 4.6, y: 19.2, z: -152.8, yaw: 0 },
  { t: 22.5, x: 3, y: 20.9, z: -159.5, yaw: 0 },
  { t: 23.5, x: 0.4, y: 24.9, z: -167, yaw: 0 },
  { t: 24.5, x: -3.4, y: 30, z: -174, yaw: 0 },
  { t: 25.3, x: -4.2, y: 34.6, z: -179.6, yaw: 0 },
  { t: 26, x: -2, y: 38.4, z: -184.6, yaw: 0 },
  { t: 26.6, x: 0.4, y: 40.2, z: -191, yaw: 0 },
  { t: 27.7, x: 2.2, y: 41.4, z: -210, yaw: 0 },
]);
/** Once in the rings it draws away and is gone (from, for). */
const FADE = { from: 26.2, over: 1.4 } as const;

export interface LeadPose extends RidePose {
  /** Its height in metres; 0 once it is gone. */
  size: number;
}

/** The tooth's place at `t` ride seconds, written into `out`. */
export function leadingTooth(t: number, out: LeadPose): LeadPose {
  WAY.at(t, out);
  out.size = TOOTH.scale * (1 - smooth01((t - FADE.from) / FADE.over));
  return out;
}
