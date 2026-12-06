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
export function depthCueFor(eye: Vec3, board: Box3Like, metresPerUnit: number): { start: number; density: number } {
  let far = 0;
  for (const x of [board.min.x, board.max.x]) {
    for (const y of [board.min.y, board.max.y]) {
      for (const z of [board.min.z, board.max.z]) {
        far = Math.max(far, Math.hypot(x - eye.x, y - eye.y, z - eye.z));
      }
    }
  }
  return { start: far + DEPTH_CUE_MARGIN_M / metresPerUnit, density: metresPerUnit / DEPTH_CUE_HALF_M };
}

/** How far below the board the parked lamp sits: far past its 3.4-unit range, so it lights nothing. */
export const PARKED_LAMP_DEPTH = 1000;

/**
 * `uHeadlamp` for the table view. The lamp is HYDRA-1's (w = 1: the flat game's arcade placement, a
 * 3.4-unit range in cartridge units). w is not a brightness: at w = 0 the lamp moves onto the camera
 * and its range stretches to 22 units, and on the giant's eye, 40 to 100 units from the board, it
 * would only be a faint blue wash that shifts with the player's head. The city's relief comes from
 * the dive look's key and fill lights (`uDiveLook`), which are directions and so do not care about
 * scale.
 *
 * Until HYDRA-1 is drawn and drives (Q2), the lamp is parked far below the board so it paints no
 * fixed hot spot at the spawn.
 * TODO(Q2): return the flat game's placement from the live probe instead, as SceneManager's
 * updateOralLighting does: [probe.x + cos(facing) * 0.95, probeY + 1.35, probe.z + sin(facing) * 0.95, 1].
 */
export function headlampFor(probe: { x: number; z: number }, probeY: number): [number, number, number, number] {
  return [probe.x, probeY - PARKED_LAMP_DEPTH, probe.z, 1];
}
