// How the stage shaders are lit from the cab (docs/quest-cockpit.md §1), beside tableLook.ts. At street
// level the eye is a metre above the enamel, as close as the flat game's camera, so its own lighting
// rules nearly hold: HYDRA-1's headlamp (tableLook's headlampFor, the arcade placement) acts as the
// player's headlights, and the depth cue starts about 25 m out and thins the far city and the skyline
// as the flat game's arcade fog does (0.053 a unit, light halving every ~19 units). Pure numbers.

export { headlampFor } from './tableLook';

/** The depth cue starts this far from the eye, metres. */
export const COCKPIT_DEPTH_CUE_START_M = 25;
/** Past the start, light halves every this many metres (SceneManager's arcade 0.053 a unit at 1 m a unit). */
export const COCKPIT_DEPTH_CUE_HALF_M = 1 / 0.053;

/** `uDepthCue` for the cab at `metresPerUnit` (cartridge units: start distance, halvings per unit). */
export function cockpitDepthCue(
  metresPerUnit: number,
  out?: { start: number; density: number },
  hostId?: string,
): { start: number; density: number } {
  const start = COCKPIT_DEPTH_CUE_START_M / metresPerUnit;
  // Change only the far plane falloff, keeping the near 25 metres clear for gates and hands.
  const haze = hostId === 'geyser_reef' ? 0.064 : hostId === 'prism_vault' ? 0.042
    : hostId === 'lantern_canals' ? 0.058 : 1 / COCKPIT_DEPTH_CUE_HALF_M;
  const density = metresPerUnit * haze;
  if (out) {
    out.start = start;
    out.density = density;
    return out;
  }
  return { start, density };
}
