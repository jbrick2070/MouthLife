/**
 * The lit way up the finale's mountain, laid on the rock. Straight bars between the ledges ran through the crystal
 * columns, and the path showed as floating pieces.
 */
import { mountainColumns, type MountainColumn, type Vec3 } from '../../../config/finale3d';

export const CLIMB_PATH = {
  /** The ribbon's half thickness (stage units), and how far its middle stands off the rock. */
  radius: 0.016,
  clear: 0.022,
  /** Pieces along one stretch between two ledges. */
  steps: 24,
} as const;

/** How far forward the columns reach at stage point (x, y): the front of the rock as it is drawn. */
export function columnFront(columns: readonly MountainColumn[], x: number, y: number): number {
  let front = 0;
  for (const c of columns) {
    // a hexagon standing with a corner toward the viewer
    const dx = Math.abs(x - c.x);
    if (dx > c.radius * 0.866 || y > c.top) continue;
    front = Math.max(front, c.z + c.radius - dx * 0.577);
  }
  return front;
}

/** The points of one stretch, from ledge `a` to ledge `b`, just in front of the rock all the way. */
export function climbStretch(a: Readonly<Vec3>, b: Readonly<Vec3>, columns: readonly MountainColumn[] = mountainColumns()): Vec3[] {
  const { steps, clear } = CLIMB_PATH;
  const rock: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const k = i / steps;
    const x = a[0] + (b[0] - a[0]) * k;
    const y = a[1] + (b[1] - a[1]) * k;
    // the ribbon's own width: what stands just beside or below it counts too
    let z = 0;
    for (const dx of [-clear, 0, clear]) z = Math.max(z, columnFront(columns, x + dx, y - clear));
    rock.push(z + clear);
  }
  const eased = rock.map((z, i) => {
    const before = rock[Math.max(0, i - 1)];
    const after = rock[Math.min(steps, i + 1)];
    // eased over the steps of the rock, never back into it
    return Math.max(z, (before + z + after) / 3);
  });
  return eased.map((z, i) => {
    const k = i / steps;
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, z] as Vec3;
  });
}
