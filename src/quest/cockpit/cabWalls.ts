// The walls HYDRA-1 collides with in a city, as the cab's helpers read them (pure: no DOM, no three.js).

import { buildAlleyWalls, buildGumWalls } from '../../engine/physics/CollisionSystem';
import type { AABB2D, WorldCartridge } from '../../engine/types';

/** The sim's own collision set (WorldSession.allCollisionWalls): contact walls, gap flanks and outer gum walls. */
export function solidCabWalls(cartridge: WorldCartridge): AABB2D[] {
  return [...cartridge.wallBoxes, ...buildAlleyWalls(cartridge), ...buildGumWalls(cartridge)];
}
