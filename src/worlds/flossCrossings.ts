import type { WorldCartridge } from '../engine/types';

/**
 * One centre per standard floss gap, so its bridge always runs across it.
 * Leave 3.3 units of wall open either side of the centre for the alley's
 * two flanking walls. The ends sit just beyond the faces of a 2.82u wall.
 */
export function flossCrossings(
  gaps: readonly [name: string, direction: 'east-west' | 'north-south', x: number, z: number][]
): Pick<WorldCartridge, 'interdentalAlleys' | 'biofilmBridges'> {
  const interdentalAlleys: WorldCartridge['interdentalAlleys'] = [];
  const biofilmBridges: WorldCartridge['biofilmBridges'] = [];
  for (const [name, direction, x, z] of gaps) {
    const eastWest = direction === 'east-west';
    const along = (d: number) => (eastWest ? { x: x + d, z } : { x, z: z + d });
    const across = (d: number) => (eastWest ? { x, z: z + d } : { x: x + d, z });
    const bridgeId = 'bridge_' + name;
    interdentalAlleys.push({
      id: 'alley_' + name,
      endpointA: along(-1.8),
      endpointB: along(1.8),
      width: 0.9,
      wallThickness: 2.95,
      bridgeId,
    });
    biofilmBridges.push({ id: bridgeId, a: across(-0.7), b: across(0.7), intact: true });
  }
  return { interdentalAlleys, biofilmBridges };
}
