// How the stage shaders are lit for the table view (pure, so vitest can check it). The flat game
// tunes its depth cue and headlamp for a camera a few units from HYDRA-1; at the table the player's
// eye is 60 to 100 cartridge units from the board (one metre at about 64 units a metre), so the flat
// game's fog would swallow the whole city. Everything here is in cartridge units.

import type { Box3Like, Vec3 } from '../rig';

/** Shader detail on Quest: the flat game's medium tier (plaque relief on, the costliest taps off). */
export const TABLE_DETAIL = 1;
/** The depth cue starts this far (metres) beyond the board's farthest point from the eye. */
export const DEPTH_CUE_MARGIN_M = 0.1;
/** Past the start, light halves every this many metres (only scenery beyond the board is there). */
export const DEPTH_CUE_HALF_M = 0.5;

/**
 * `uDepthCue` for an eye at `eye` (cartridge units): the fog starts beyond the farthest corner of the
 * board's drawn box, so nothing on the board is ever dimmed, wherever the player stands or leans.
 */
export function depthCueFor(
  eye: Vec3,
  board: Box3Like,
  metresPerUnit: number,
  out?: { start: number; density: number },
): { start: number; density: number } {
  let far = 0;
  const x0 = board.min.x - eye.x;
  const x1 = board.max.x - eye.x;
  const y0 = board.min.y - eye.y;
  const y1 = board.max.y - eye.y;
  const z0 = board.min.z - eye.z;
  const z1 = board.max.z - eye.z;
  const dx = Math.abs(x0) > Math.abs(x1) ? x0 : x1;
  const dy = Math.abs(y0) > Math.abs(y1) ? y0 : y1;
  const dz = Math.abs(z0) > Math.abs(z1) ? z0 : z1;
  far = Math.hypot(dx, dy, dz);
  const start = far + DEPTH_CUE_MARGIN_M / metresPerUnit;
  const density = metresPerUnit / DEPTH_CUE_HALF_M;
  if (out) {
    out.start = start;
    out.density = density;
    return out;
  }
  return { start, density };
}

/**
 * `uHeadlamp` for the table view: HYDRA-1's own lamp, placed as SceneManager.updateOralLighting places
 * it in the flat game's arcade (lines 1050-1055): a little ahead of the probe and above it, with w = 1
 * (the arcade placement, a 3.4-unit range in cartridge units). w is not a brightness: at w = 0 the lamp
 * would move onto the camera, and on the giant's eye, 40 to 100 units from the board, it would only be
 * a faint wash that shifts with the player's head. The rest of the city's relief comes from the dive
 * look's key and fill lights (`uDiveLook`), which are directions and so do not care about scale.
 */
export function headlampFor(
  probe: { x: number; z: number },
  probeY: number,
  facingRad: number,
  out?: [number, number, number, number],
): [number, number, number, number] {
  const x = probe.x + Math.cos(facingRad) * 0.95;
  const y = probeY + 1.35;
  const z = probe.z + Math.sin(facingRad) * 0.95;
  if (out) {
    out[0] = x;
    out[1] = y;
    out[2] = z;
    out[3] = 1;
    return out;
  }
  return [x, y, z, 1];
}
